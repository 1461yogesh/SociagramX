/**
 * SociagramX data layer for the FIXED schema in supabase/schema.sql.
 * Uses only existing tables/columns. All writes rely on Supabase RLS.
 */
(() => {
    const client = () => window.socioSupabase;

    function requireClient() {
        const db = client();
        if (!db) {
            throw new Error("Supabase is not configured. Set the project URL and publishable/anon key in js/config.js.");
        }
        return db;
    }

    // Coalesce ONLY simultaneous auth lookups. Never persist a cached user across
    // login/logout or account-switch boundaries; Supabase remains the authority.
    let userRequest = null;
    async function requireUser() {
        if (!userRequest) {
            userRequest = (async () => {
                const db = requireClient();
                const { data, error } = await db.auth.getUser();
                if (error) throw error;
                if (!data.user) throw new Error("Please sign in to continue.");
                if (window.sgxActiveAccount && window.sgxActiveAccount() !== data.user.id) {
                    throw new Error("Your account changed. Reopen this page.");
                }
                return data.user;
            })();
            void userRequest.finally(() => { userRequest = null; }).catch(() => {});
        }
        return userRequest;
    }

    // A signing outage must not turn an already delivered message into a failed send.
    async function signAttachment(row, db) {
        try {
            const { data, error } = await db.storage.from("message-media")
                .createSignedUrl(row.media_url, 600);
            if (!error && /^https:\/\//i.test(data?.signedUrl || "")) {
                return { ...row, media_url:data.signedUrl };
            }
        } catch { /* Allow history and the delivery confirmation to render. */ }
        return { ...row, media_url:null, attachmentUnavailable:true };
    }

    function normalizePost(row, likedIds = new Set(), savedIds = new Set()) {
        const profile = row.profiles || {};
        return {
            id: row.id,
            userId: row.user_id,
            name: profile.full_name || profile.username || "SociagramX member",
            handle: profile.username || "member",
            avatar: profile.avatar_url || "",
            time: row.created_at ? new Date(row.created_at).toLocaleString() : "",
            text: row.content || "",
            image: row.media_url || "",
            likes: Number(row.likes_count || 0),
            comments: Number(row.comments_count || 0),
            liked: likedIds.has(row.id),
            saved: savedIds.has(row.id),
            createdAt: row.created_at
        };
    }

    async function excludeBlockedPosts(rows, userId) {
        if (!rows.length) return [];
        const db = client();
        const { data, error } = await db
            .from("blocks")
            .select("blocker_id, blocked_id")
            .or(`blocker_id.eq.${userId},blocked_id.eq.${userId}`);
        if (error) throw error;

        const excludedUserIds = new Set();
        (data || []).forEach(block => {
            // Exclude only the other party; blocking someone must never hide
            // the current user's own posts.
            if (block.blocker_id === userId) excludedUserIds.add(block.blocked_id);
            else if (block.blocked_id === userId) excludedUserIds.add(block.blocker_id);
        });
        return rows.filter(row => !excludedUserIds.has(row.user_id));
    }

    // Discovery ranks *only* records returned by Supabase's existing RLS policies.
    // Each timestamp/id keyset window is exhausted before requesting the next one;
    // this avoids skipping or repeating posts when ranking changes their display order.
    const POST_FIELDS = "id, user_id, content, media_url, likes_count, comments_count, reposts_count, created_at, profiles!posts_user_id_fkey(username, full_name, avatar_url)";
    const REEL_FIELDS = "id, user_id, video_url, caption, thumbnail_url, likes_count, comments_count, created_at, profiles!reels_user_id_fkey(username, full_name, avatar_url, is_private)";
    const followingCache = new Map();
    const activeMutations = new Set();
    const isUUID = value => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(value || ""));

    async function mutateOnce(key, execute) {
        if (activeMutations.has(key)) throw new Error("This action is already being processed.");
        activeMutations.add(key);
        try { return await execute(); }
        finally { activeMutations.delete(key); }
    }

    function publishChange(kind, detail = {}) {
        try { window.dispatchEvent(new CustomEvent("sgx:data-change", { detail: { kind, ...detail } })); }
        catch (error) { console.warn("Local update event unavailable:", error); }
    }

    async function myBlockedIds(userId) {
        const { data, error } = await requireClient().from("blocks")
            .select("blocked_id").eq("blocker_id", userId);
        if (error) throw error;
        return new Set((data || []).map(row => row.blocked_id));
    }

    // Bilateral blocks should be excluded from account discovery.
    async function restrictedAccountIds(userId) {
        const { data, error } = await requireClient().from("blocks")
            .select("blocker_id, blocked_id")
            .or(`blocker_id.eq.${userId},blocked_id.eq.${userId}`);
        if (error) throw error;
        return new Set((data || []).map(row =>
            row.blocker_id === userId ? row.blocked_id : row.blocker_id));
    }

    async function acceptedFollowing(userId) {
        const cached = followingCache.get(userId);
        if (cached && Date.now() - cached.at < 30000) return cached.promise;
        const promise = (async () => {
            const { data, error } = await requireClient().from("follows")
                .select("following_id").eq("follower_id", userId).eq("status", "accepted");
            if (error) throw error;
            return new Set((data || []).map(row => row.following_id));
        })();
        followingCache.set(userId, { promise, at: Date.now() });
        try { return await promise; }
        catch (error) {
            followingCache.delete(userId);
            // Recommendations should not break an otherwise available feed.
            console.warn("SociagramX: following preferences unavailable; showing accessible content.", error);
            return new Set();
        }
    }

    function recommendationKey(userId) { return `sgx:hide-content:${userId}`; }

    function getHiddenContent(userId) {
        try {
            const stored = JSON.parse(window.localStorage.getItem(recommendationKey(userId)) || "[]");
            return new Set(Array.isArray(stored) ? stored.filter(isUUID).slice(-500) : []);
        } catch { return new Set(); }
    }

    function dismissRecommendation(userId, contentId) {
        if (!isUUID(contentId)) throw new Error("Invalid content ID.");
        const ids = getHiddenContent(userId);
        ids.add(contentId);
        try { window.localStorage.setItem(recommendationKey(userId), JSON.stringify([...ids].slice(-500))); }
        catch { throw new Error("Could not save this preference in your browser."); }
        publishChange("dismiss", { contentId });
    }

    function hiddenAuthorsKey(userId) { return `sgx:hide-author:${userId}`; }

    function getHiddenAuthors(userId) {
        try {
            const stored = JSON.parse(window.localStorage.getItem(hiddenAuthorsKey(userId)) || "[]");
            return new Set(Array.isArray(stored) ? stored.filter(isUUID).slice(-150) : []);
        } catch { return new Set(); }
    }

    function hideAuthor(userId, authorId) {
        if (!isUUID(authorId) || authorId === userId) throw new Error("Choose another account to see less from.");
        const hidden = getHiddenAuthors(userId);
        hidden.add(authorId);
        try { window.localStorage.setItem(hiddenAuthorsKey(userId), JSON.stringify([...hidden].slice(-150))); }
        catch { throw new Error("Could not save this preference in your browser."); }
        publishChange("dismiss-author", { userId: authorId });
    }

    function clampPageLimit(value, fallback = 18) {
        return Math.min(Math.max(Math.floor(Number(value) || fallback), 1), 30);
    }

    function applyKeyset(query, before, column = "id") {
        if (!before) return query;
        // The cursor comes from the last database row of a previous page.
        if (typeof before === "string") {
            const time = new Date(before);
            if (!Number.isFinite(time.getTime())) throw new Error("Invalid feed cursor.");
            return query.lt("created_at", time.toISOString());
        }
        const time = new Date(before.createdAt);
        const id = String(before.id || "");
        if (!Number.isFinite(time.getTime()) || !/^[0-9a-f-]{36}$/i.test(id)) {
            throw new Error("Invalid feed cursor.");
        }
        // PostgreSQL timestamps can differ below millisecond precision.
        const raw = String(before.createdAt);
        const stamp = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:\d\d)$/.test(raw)
            ? raw : time.toISOString();
        return query.or(`created_at.lt.${stamp},and(created_at.eq.${stamp},${column}.lt.${id})`);
    }

    function pageCursor(rows) {
        const last = rows[rows.length - 1];
        return last ? { createdAt: last.created_at, id: last.id } : null;
    }

    function rankWindow(rows, { mode, userId, following }) {
        const now = Date.now();
        const taste = window.SXDiscovery?.load(userId);
        if (taste?.recent) return rows.slice();
        const ranked = rows.map((row, index) => {
            const ageHours = Math.max(0, (now - new Date(row.created_at).getTime()) / 3600000) || 0;
            const recent = Math.exp(-ageHours / (mode === "dashboard" ? 72 : 120));
            const likes = Math.log1p(Math.max(0, Number(row.likes_count) || 0));
            const comments = Math.log1p(Math.max(0, Number(row.comments_count) || 0));
            const reposts = Math.log1p(Math.max(0, Number(row.reposts_count) || 0));
            const followed = following.has(row.user_id);
            const own = row.user_id === userId;
            let score;
            if (mode === "dashboard") {
                // Home: people you follow first; relevant community posts fill the rest.
                score = (followed ? 12 : 0) + (own ? 7 : 0)
                    + 5 * recent + 0.6 * likes + 0.9 * comments + 0.4 * reposts;
            } else if (mode === "reels") {
                score = 5 * recent + 1.3 * likes + 1.6 * comments
                    + (followed ? 2 : 0) - (own ? 0.5 : 0);
            } else {
                // Explore: discovery and engagement, not a second Following feed.
                score = 4 * recent + 1.2 * likes + 1.6 * comments + 0.8 * reposts
                    - (followed ? 0.8 : 0) - (own ? 0.8 : 0);
            }
            if (taste && !own) score += window.SXDiscovery.boost(taste, row.content || row.caption);
            return { row, score, index };
        }).sort((a, b) => b.score - a.score || a.index - b.index);

        // Avoid repeated posts/reels from the same author in adjacent slots where possible.
        const remaining = ranked.slice();
        const output = [];
        while (remaining.length) {
            const recentAuthors = output.slice(-2).map(item => item.user_id);
            let nextIndex = remaining.findIndex(item => !recentAuthors.includes(item.row.user_id));
            if (nextIndex < 0) nextIndex = 0;
            output.push(remaining.splice(nextIndex, 1)[0].row);
        }
        return output;
    }

    async function assertPublicMediaAllowed(userId) {
        const db = requireClient();
        const { data, error } = await db.from("profiles")
            .select("is_private").eq("id", userId).single();
        if (error) throw error;
        if (data?.is_private === false) return;
        if (data?.is_private === true && db.rpc) {
            const ready = await db.rpc("sgx304_ready");
            if (!ready.error && ready.data === true) return;
        }
        throw new Error("Private accounts require verified signed storage. The public media bucket cannot protect these files.");
    }

    async function confirmUploadOwner(db, userId, path) {
        try {
            const current = await requireUser();
            if (current.id !== userId) throw new Error("Account changed during upload.");
            await assertPublicMediaAllowed(userId);
        } catch (error) {
            try {
                const result = await db.storage.from("media").remove([path]);
                if (result.error || !result.data?.length) throw new Error();
            } catch {
                throw new Error("Publishing stopped. Removal of the new public file could not be confirmed. Check Storage before retrying.");
            }
            throw error;
        }
    }

    const allowedImages = new Map([
        ["image/jpeg", "jpg"], ["image/png", "png"],
        ["image/webp", "webp"], ["image/gif", "gif"]
    ]);

    async function uploadPostMedia(file, userId, folder = "posts") {
        if (!file) return null;
        if (!file.size || !allowedImages.has(file.type)) {
            throw new Error("Choose a JPG, PNG, WebP or GIF image. SVG files are not supported.");
        }
        await assertPublicMediaAllowed(userId);
        const maxBytes = 10 * 1024 * 1024;
        if (file.size > maxBytes) throw new Error("Images must be 10 MB or smaller.");

        const db = requireClient();
        const path = `${userId}/${folder}/${crypto.randomUUID()}.${allowedImages.get(file.type)}`;
        const { error: uploadError } = await db.storage.from("media").upload(path, file, {
            cacheControl: "3600",
            upsert: false,
            contentType: file.type
        });
        if (uploadError) throw uploadError;

        await confirmUploadOwner(db, userId, path);
        const { data } = db.storage.from("media").getPublicUrl(path);
        return data.publicUrl;
    }

    async function privateAttachmentsAvailable() {
        try {
            const { data, error } = await requireClient().storage.getBucket("message-media");
            return !error && data?.public === false && data.id === "message-media";
        } catch { return false; }
    }

    async function followPrivacy(db, target) {
        const result = await db.rpc("sgx_is_private_profile", { target_user_id: target });
        if (!result.error && typeof result.data === "boolean") return result.data;
        // Only a missing optional function permits fallback. Permission and transport
        // failures are not evidence that the target is public.
        if (["PGRST202", "42883"].includes(result.error?.code)) {
            const profile = await db.from("profiles").select("id, is_private").eq("id", target).maybeSingle();
            if (!profile.error && profile.data?.id === target && typeof profile.data.is_private === "boolean") {
                return profile.data.is_private;
            }
        }
        throw new Error("Can’t verify this account’s visibility. No follow was sent.");
    }

    // Resolve the same public profile once for simultaneous page/sidebar requests.
    // Nothing persists after settlement, so profile edits are not hidden by stale cache.
    const profileRequests = new Map();

    window.SocioAPI = {
        privateAttachmentsAvailable,
        preference(userId, name) {
            try { return window.localStorage.getItem("sgx:" + userId + ":" + name) !== "false"; }
            catch { return true; }
        },
        async currentUser() {
            return requireUser();
        },

        async getProfile(userId) {
            const key = String(userId || "");
            if (!isUUID(key)) throw new Error("Invalid profile ID.");
            if (!profileRequests.has(key)) {
                const pending = (async () => {
                    const { data, error } = await requireClient()
                        .from("profiles")
                        .select("id, username, full_name, avatar_url, bio, cover_url, is_private, followers_count, following_count, posts_count, created_at")
                        .eq("id", key)
                        .maybeSingle();
                    if (error) throw error;
                    return data;
                })();
                profileRequests.set(key, pending);
                void pending.finally(() => {
                    if (profileRequests.get(key) === pending) profileRequests.delete(key);
                }).catch(() => {});
            }
            return profileRequests.get(key);
        },

        async getPost(postId) {
            const db = requireClient();
            const user = await requireUser();
            if (!isUUID(postId)) return null;
            const { data, error } = await db.from("posts")
                .select("id, user_id, content, media_url, likes_count, comments_count, reposts_count, created_at, profiles!posts_user_id_fkey(username, full_name, avatar_url)")
                .eq("id", postId).maybeSingle();
            if (error) throw error;
            if (!data) return null;
            const visibleRows = await excludeBlockedPosts([data], user.id);
            if (!visibleRows.length) return null;
            return (await this._decoratePosts(visibleRows, user.id))[0];
        },

        async getFeedPage({ page = "dashboard", limit = 18, before = null } = {}) {
            if (!["dashboard", "explore", "following"].includes(page)) {
                throw new Error("Discovery pages support Home, Following and Explore only.");
            }
            const db = requireClient();
            const user = await requireUser();
            const size = clampPageLimit(limit);
            const followingPromise = acceptedFollowing(user.id);
            let query = db.from("posts").select(POST_FIELDS)
                .order("created_at", { ascending: false })
                .order("id", { ascending: false })
                .limit(size);
            if (page === "following") {
                // Only this view needs to wait for its account list before the query.
                const followed = await followingPromise;
                query = query.in("user_id", [...new Set([...followed, user.id])]);
            }
            query = applyKeyset(query, before);
            const [{ data, error }, following] = await Promise.all([query, followingPromise]);
            if (error) throw error;
            const rows = data || [];
            const visible = await excludeBlockedPosts(rows, user.id);
            const hidden = getHiddenContent(user.id);
            const authors = getHiddenAuthors(user.id);
            const ranked = rankWindow(visible.filter(row => !hidden.has(row.id) && !authors.has(row.user_id)),
                { mode: page === "following" ? "dashboard" : page, userId: user.id, following });
            return {
                items: await this._decoratePosts(ranked, user.id),
                nextCursor: pageCursor(rows),
                hasMore: rows.length === size
            };
        },

        async getReelPage({ limit = 12, before = null } = {}) {
            const db = requireClient();
            const user = await requireUser();
            const size = clampPageLimit(limit, 12);
            const query = applyKeyset(db.from("reels").select(REEL_FIELDS)
                .order("created_at", { ascending: false })
                .order("id", { ascending: false })
                .limit(size), before);
            const [{ data, error }, followed, blocked] = await Promise.all([
                query, acceptedFollowing(user.id), myBlockedIds(user.id)
            ]);
            if (error) throw error;
            const rows = data || [];
            // Privacy must be checked using is_private, NOT the existence of the joined
            // profile (private profiles are readable too). The fixed backend Reels RLS
            // must still be hardened before claiming server-side privacy protection.
            const hidden = getHiddenContent(user.id);
            const authors = getHiddenAuthors(user.id);
            const viewable = rows.filter(row => !hidden.has(row.id) && !authors.has(row.user_id) && !blocked.has(row.user_id) &&
                (row.user_id === user.id || followed.has(row.user_id) || row.profiles?.is_private === false));
            const ranked = rankWindow(viewable, { mode: "reels", userId: user.id, following: followed });
            const ids = ranked.map(row => row.id);
            let liked = new Set();
            if (ids.length) {
                const result = await db.from("likes").select("reel_id")
                    .eq("user_id", user.id).in("reel_id", ids);
                if (result.error) throw result.error;
                liked = new Set((result.data || []).map(row => row.reel_id));
            }
            return {
                items: ranked.map(row => ({ ...row, liked: liked.has(row.id) })),
                nextCursor: pageCursor(rows),
                hasMore: rows.length === size
            };
        },

        async getCollectionPage({ page, userId = null, before = null }) {
            if (!["profile", "bookmarks"].includes(page)) throw new Error("Invalid collection.");
            const db = requireClient();
            const user = await requireUser();
            const saved = page === "bookmarks";
            const key = saved ? "post_id" : "id";
            const query = saved
                ? db.from("bookmarks").select("post_id, created_at").eq("user_id", user.id)
                : db.from("posts").select(POST_FIELDS).eq("user_id", userId || user.id);
            const result = await applyKeyset(query, before, key)
                .order("created_at", { ascending: false }).order(key, { ascending: false }).limit(31);
            if (result.error) throw result.error;
            const rows = (result.data || []).slice(0, 30);
            const last = rows[rows.length - 1];
            let records = rows;
            if (saved && rows.length) {
                const fetched = await db.from("posts").select(POST_FIELDS).in("id", rows.map(row => row.post_id));
                if (fetched.error) throw fetched.error;
                const byId = new Map(fetched.data.map(post => [post.id, post]));
                records = rows.map(row => byId.get(row.post_id)).filter(Boolean);
            }
            const visible = await excludeBlockedPosts(records, user.id);
            return {
                items: await this._decoratePosts(visible, user.id),
                nextCursor: last ? { id: last[key], createdAt: last.created_at } : null,
                hasMore: result.data?.length > 30
            };
        },

        async getFeed({ limit = 20, before = null, page = "dashboard", userId = null } = {}) {
            const db = requireClient();
            const user = await requireUser();
            const boundedLimit = Math.min(Math.max(Number(limit) || 20, 1), 50);

            if (page === "dashboard" || page === "explore") {
                const result = await this.getFeedPage({ page, limit: boundedLimit, before });
                return result.items;
            }

            if (page === "bookmarks") {
                const { data: bookmarks, error: bookmarkError } = await db
                    .from("bookmarks")
                    .select("post_id, created_at")
                    .eq("user_id", user.id)
                    .order("created_at", { ascending: false })
                    .limit(boundedLimit);
                if (bookmarkError) throw bookmarkError;
                const ids = (bookmarks || []).map(item => item.post_id);
                if (!ids.length) return [];
                const { data, error } = await db
                    .from("posts")
                    .select("id, user_id, content, media_url, likes_count, comments_count, reposts_count, created_at, profiles!posts_user_id_fkey(username, full_name, avatar_url)")
                    .in("id", ids)
                    .order("created_at", { ascending: false });
                if (error) throw error;
                const visibleRows = await excludeBlockedPosts(data || [], user.id);
                return await this._decoratePosts(visibleRows, user.id);
            }

            let query = db
                .from("posts")
                .select("id, user_id, content, media_url, likes_count, comments_count, reposts_count, created_at, profiles!posts_user_id_fkey(username, full_name, avatar_url)")
                .order("created_at", { ascending: false })
                .limit(boundedLimit);
            if (page === "profile") query = query.eq("user_id", userId || user.id);
            if (before) query = query.lt("created_at", before);

            const { data, error } = await query;
            if (error) throw error;
            const visibleRows = await excludeBlockedPosts(data || [], user.id);
            return await this._decoratePosts(visibleRows, user.id);
        },

        async _decoratePosts(rows, userId) {
            if (!rows.length) return [];
            const db = requireClient();
            const ids = rows.map(row => row.id);
            const [likesResult, bookmarksResult, repostsResult] = await Promise.all([
                db.from("likes").select("post_id").eq("user_id", userId).in("post_id", ids),
                db.from("bookmarks").select("post_id").eq("user_id", userId).in("post_id", ids),
                db.from("reposts").select("post_id").eq("user_id", userId).in("post_id", ids)
            ]);
            if (likesResult.error) throw likesResult.error;
            if (bookmarksResult.error) throw bookmarksResult.error;
            if (repostsResult.error) throw repostsResult.error;
            const liked = new Set((likesResult.data || []).map(row => row.post_id));
            const saved = new Set((bookmarksResult.data || []).map(row => row.post_id));
            const reposted = new Set((repostsResult.data || []).map(row => row.post_id));
            return rows.map(row => ({ ...normalizePost(row, liked, saved),
                reposted: reposted.has(row.id), reposts: Number(row.reposts_count || 0) }));
        },

        async dismissContent(contentId) {
            const user = await requireUser();
            dismissRecommendation(user.id, contentId);
            return true;
        },

        async dismissAuthor(authorId) {
            const user = await requireUser();
            hideAuthor(user.id, authorId);
            return true;
        },

        async clearHiddenRecommendations() {
            const user = await requireUser();
            try {
                window.localStorage.removeItem(recommendationKey(user.id));
                window.localStorage.removeItem(hiddenAuthorsKey(user.id));
            } catch (error) { throw new Error("This browser could not reset your local discovery preferences."); }
            publishChange("discovery-reset");
            return true;
        },

        async createPost({ content = "", file = null, mediaUrl = null } = {}) {
            const db = requireClient();
            const user = await requireUser();
            const trimmed = String(content || "").trim();
            if (trimmed.length > 2000) throw new Error("Posts are limited to 2,000 characters.");
            if (mediaUrl) throw new Error("External media URLs are not accepted for publishing; upload your own image.");
            if (!trimmed && !file && !mediaUrl) {
                throw new Error("Add text or choose an image before publishing.");
            }

            let uploadedUrl = mediaUrl;
            if (file) uploadedUrl = await uploadPostMedia(file, user.id);

            const { data, error } = await db
                .from("posts")
                .insert({
                    user_id: user.id,
                    content: trimmed || null,
                    media_url: uploadedUrl || null
                })
                .select("id, user_id, content, media_url, likes_count, comments_count, reposts_count, created_at")
                .single();

            if (error) {
                // Best-effort cleanup avoids orphaned media if the row insert is rejected.
                if (file && uploadedUrl) {
                    try {
                        const marker = "/media/";
                        const index = uploadedUrl.indexOf(marker);
                        if (index >= 0) await db.storage.from("media").remove([decodeURIComponent(uploadedUrl.slice(index + marker.length))]);
                    } catch (cleanupError) {
                        console.warn("SociagramX: uploaded media cleanup failed.", cleanupError);
                    }
                }
                throw error;
            }
            // Index up to 20 distinct hashtags using the schema's existing tables.
            // Publishing is still successful if tagging fails; surface a clear warning.
            const names = [...new Set([...trimmed.matchAll(/(?:^|\s)#([a-zA-Z0-9_]{1,50})\b/g)]
                .map(match => match[1].toLowerCase()))].slice(0, 20);
            if (names.length) {
                try {
                    const savedTags = await db.from("hashtags").upsert(
                        names.map(name => ({ name })), { onConflict: "name", ignoreDuplicates: true });
                    if (savedTags.error) throw savedTags.error;
                    const tags = await db.from("hashtags").select("id, name").in("name", names);
                    if (tags.error) throw tags.error;
                    const links = await db.from("post_hashtags").upsert(
                        (tags.data || []).map(tag => ({ post_id: data.id, hashtag_id: tag.id })),
                        { onConflict: "post_id,hashtag_id", ignoreDuplicates: true }
                    );
                    if (links.error) throw links.error;
                } catch (tagError) {
                    console.warn("Post published but hashtag indexing failed:", tagError);
                    data.hashtagWarning = "Post published, but hashtag indexing is temporarily unavailable.";
                }
            }
            publishChange("post", { postId: data.id });
            return data;
        },

        async editPost(postId, content) {
            if (!isUUID(postId)) throw new Error("Invalid post ID.");
            const value = String(content || "").trim();
            if (value.length > 2000) throw new Error("Posts are limited to 2,000 characters.");
            const user = await requireUser();
            return mutateOnce(`post-edit:${user.id}:${postId}`, async () => {
                const db = requireClient();
                const { data: before, error: findError } = await db.from("posts")
                    .select("id, media_url, content").eq("id", postId).eq("user_id", user.id).maybeSingle();
                if (findError) throw findError;
                if (!before) throw new Error("This is not your post or it is no longer available.");
                if (!value && !before.media_url) throw new Error("A post requires text or media.");
                // Fixed schema allows insertion of hashtag links but not their deletion.
                // Do not leave stale trending associations after a caption edit.
                const tags = text => [...new Set([...String(text || "").matchAll(/(?:^|\s)#([a-zA-Z0-9_]{1,50})\b/g)]
                    .map(match => match[1].toLowerCase()))].sort().join(",");
                if (tags(before.content) !== tags(value)) {
                    throw new Error("Hashtags cannot be changed when editing a post under the current database policies. Edit the other caption text instead.");
                }
                const { data, error } = await db.from("posts").update({ content: value || null })
                    .eq("id", postId).eq("user_id", user.id).select("id, content").single();
                if (error) throw error;
                publishChange("post-edit", { postId });
                return data;
            });
        },

        async deletePost(postId) {
            if (!isUUID(postId)) throw new Error("Invalid post ID.");
            const user = await requireUser();
            return mutateOnce(`post-delete:${user.id}:${postId}`, async () => {
                const { data, error } = await requireClient().from("posts")
                    .delete().eq("id", postId).eq("user_id", user.id).select("id");
                if (error) throw error;
                if (!data?.length) throw new Error("This post was not found or cannot be deleted.");
                // Do not delete media from a public bucket: it may be referenced elsewhere.
                publishChange("post-delete", { postId });
                return true;
            });
        },

        async toggleRepost(postId) {
            if (!isUUID(postId)) throw new Error("Invalid post ID.");
            const user = await requireUser();
            return mutateOnce(`repost:${user.id}:${postId}`, async () => {
                const db = requireClient();
                const found = await db.from("posts").select("id").eq("id", postId).maybeSingle();
                if (found.error) throw found.error;
                if (!found.data) throw new Error("Post unavailable.");
                const existing = await db.from("reposts").select("id")
                    .eq("post_id", postId).eq("user_id", user.id).maybeSingle();
                if (existing.error) throw existing.error;
                if (existing.data) {
                    const removed = await db.from("reposts").delete().eq("id", existing.data.id).eq("user_id", user.id);
                    if (removed.error) throw removed.error;
                    publishChange("repost", { postId, reposted: false });
                    return false;
                }
                const created = await db.from("reposts").insert({ user_id: user.id, post_id: postId });
                if (created.error) throw created.error;
                publishChange("repost", { postId, reposted: true });
                return true;
            });
        },

        async toggleLike({ postId = null, reelId = null } = {}) {
            if ((!postId && !reelId) || (postId && reelId)) throw new Error("Provide exactly one postId or reelId.");
            const target = postId || reelId;
            if (!isUUID(target)) throw new Error("Invalid content ID.");
            const user = await requireUser();
            return mutateOnce(`like:${user.id}:${target}`, async () => {
                const db = requireClient();
                let query = db.from("likes").select("id").eq("user_id", user.id);
                query = postId ? query.eq("post_id", postId) : query.eq("reel_id", reelId);
                const { data: existing, error: lookupError } = await query.maybeSingle();
                if (lookupError) throw lookupError;
                if (existing) {
                    const { error } = await db.from("likes").delete().eq("id", existing.id).eq("user_id", user.id);
                    if (error) throw error;
                    publishChange("like", { postId, reelId, liked: false });
                    return false;
                }
                const { error } = await db.from("likes").insert({ user_id: user.id, post_id: postId, reel_id: reelId });
                if (error) throw error;
                publishChange("like", { postId, reelId, liked: true });
                return true;
            });
        },

        async toggleBookmark(postId) {
            if (!isUUID(postId)) throw new Error("Invalid post ID.");
            const user = await requireUser();
            return mutateOnce(`bookmark:${user.id}:${postId}`, async () => {
                const db = requireClient();
                const { data: existing, error: lookupError } = await db.from("bookmarks")
                    .select("user_id, post_id").eq("user_id", user.id).eq("post_id", postId).maybeSingle();
                if (lookupError) throw lookupError;
                if (existing) {
                    const { error } = await db.from("bookmarks").delete()
                        .eq("user_id", user.id).eq("post_id", postId);
                    if (error) throw error;
                    publishChange("bookmark", { postId, saved: false });
                    return false;
                }
                const { error } = await db.from("bookmarks").insert({ user_id: user.id, post_id: postId });
                if (error) throw error;
                publishChange("bookmark", { postId, saved: true });
                return true;
            });
        },

        async storyAudience(storyId) {
            const user = await requireUser();
            const result = await requireClient().from("story_views")
                .select("viewer_id", {count:"exact", head:true})
                .eq("story_id", storyId).neq("viewer_id", user.id);
            if (result.error) throw result.error;
            return result.count;
        },

        async markStoryViewed(storyId) {
            if (!isUUID(storyId)) throw new Error("Invalid story ID.");
            const user = await requireUser();
            return mutateOnce(`story:${user.id}:${storyId}`, async () => {
                const { error } = await requireClient().from("story_views")
                    .upsert({ story_id: storyId, viewer_id: user.id }, { onConflict: "story_id,viewer_id", ignoreDuplicates: true });
                if (error) throw error;
                publishChange("story-view", { storyId });
            });
        },

        async getFollowSuggestions({ limit = 3 } = {}) {
            const db = requireClient();
            const user = await requireUser();
            const boundedLimit = Math.min(Math.max(Number(limit) || 3, 1), 12);

            // Follow and block lookups do not depend on one another. Fetch both
            // concurrently to reduce the suggestion panel's initial-load latency.
            const [{ data: myFollows, error: followsError }, { data: blockRows, error: blocksError }] = await Promise.all([
                db.from("follows").select("following_id").eq("follower_id", user.id),
                db.from("blocks").select("blocker_id, blocked_id")
                    .or(`blocker_id.eq.${user.id},blocked_id.eq.${user.id}`)
            ]);
            if (followsError) throw followsError;
            if (blocksError) throw blocksError;
            const excludedIds = new Set([user.id, ...(myFollows || []).map(row => row.following_id)]);
            // Only relationships visible under the fixed blocks RLS can be
            // filtered client-side. The backend must enforce both directions.
            (blockRows || []).forEach(row => {
                excludedIds.add(row.blocker_id);
                excludedIds.add(row.blocked_id);
            });

            const { data: profiles, error: profilesError } = await db
                .from("profiles")
                .select("id, username, full_name, avatar_url, bio, followers_count, is_private")
                .order("followers_count", { ascending: false })
                .limit(50);
            if (profilesError) throw profilesError;

            return (profiles || [])
                .filter(profile => !excludedIds.has(profile.id))
                .slice(0, boundedLimit);
        },

        async getTrendingTopics({ hours = 24, limit = 5 } = {}) {
            const db = requireClient();
            await requireUser();
            const since = new Date(Date.now() - Math.max(1, Number(hours) || 24) * 60 * 60 * 1000).toISOString();
            // Aggregate actual hashtag usage on recent posts. No demo counts or schema changes.
            const { data, error } = await db.from("posts")
                .select("id, created_at, post_hashtags(hashtags(name))")
                .gte("created_at", since)
                .order("created_at", { ascending: false })
                .limit(1000);
            if (error) throw error;
            const counts = new Map();
            (data || []).forEach(post => {
                (post.post_hashtags || []).forEach(link => {
                    const raw = link?.hashtags?.name;
                    if (!raw) return;
                    const name = String(raw).replace(/^#/, "").trim();
                    if (!name) return;
                    const key = name.toLocaleLowerCase();
                    const item = counts.get(key) || { name, count: 0 };
                    item.count += 1;
                    counts.set(key, item);
                });
            });
            return [...counts.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
                .slice(0, Math.min(Math.max(Number(limit) || 5, 1), 20));
        },

        async getStories({ limit = 30, storyId = null } = {}) {
            if (storyId && !isUUID(storyId)) return [];
            const db = requireClient();
            const user = await requireUser();
            let query = db.from("stories")
                .select("id, user_id, media_url, created_at, expires_at, profiles!stories_user_id_fkey(username, full_name, avatar_url, is_private)")
                .gt("expires_at", new Date().toISOString());
            if (storyId) query = query.eq("id", storyId);
            const [{ data, error }, following, blocked] = await Promise.all([
                query.order("created_at", { ascending: false })
                    .limit(storyId ? 1 : Math.min(Math.max(Number(limit) || 30, 1), 100)),
                acceptedFollowing(user.id),
                myBlockedIds(user.id)
            ]);
            if (error) throw error;
            const rows = (data || []).filter(row => !blocked.has(row.user_id) &&
                (row.user_id === user.id || following.has(row.user_id) || row.profiles?.is_private === false));
            const ids = rows.map(row => row.id);
            let viewed = new Set();
            if (ids.length) {
                const result = await db.from("story_views")
                    .select("story_id").eq("viewer_id", user.id).in("story_id", ids);
                if (result.error) throw result.error;
                viewed = new Set((result.data || []).map(row => row.story_id));
            }
            // Show unviewed, followed-account stories first. Only records passing RLS appear.
            return rows.map(row => ({ ...row, viewed: viewed.has(row.id) }))
                .sort((a, b) => Number(a.viewed) - Number(b.viewed)
                    || Number(following.has(b.user_id)) - Number(following.has(a.user_id))
                    || new Date(b.created_at) - new Date(a.created_at));
        },

        async createStory(file) {
            const db = requireClient();
            const user = await requireUser();
            if (!file) throw new Error("Choose an image or video for your story.");
            const mediaTypes = new Map([...allowedImages, ["video/mp4", "mp4"], ["video/webm", "webm"]]);
            if (!mediaTypes.has(file.type)) {
                throw new Error("Stories support JPG, PNG, WebP, GIF, MP4 and WebM files.");
            }
            if (!file.size || file.size > 50 * 1024 * 1024) throw new Error("Story media must be 50 MB or smaller.");
            await assertPublicMediaAllowed(user.id);
            const path = `${user.id}/stories/${crypto.randomUUID()}.${mediaTypes.get(file.type)}`;
            const { error: uploadError } = await db.storage.from("media").upload(path, file, {
                cacheControl: "3600", upsert: false, contentType: file.type
            });
            if (uploadError) throw uploadError;
            await confirmUploadOwner(db, user.id, path);
            const { data: urlData } = db.storage.from("media").getPublicUrl(path);
            const { data, error } = await db.from("stories").insert({
                user_id: user.id,
                media_url: urlData.publicUrl
            }).select().single();
            if (error) {
                try { await db.storage.from("media").remove([path]); }
                catch (cleanupError) { console.warn("Story upload cleanup failed:", cleanupError); }
                throw error;
            }
            publishChange("story", { storyId: data.id });
            return data;
        },

        async deleteStory(storyId) {
            if (!isUUID(storyId)) throw new Error("Invalid story ID.");
            const user = await requireUser();
            const { data, error } = await requireClient().from("stories").delete()
                .eq("id", storyId).eq("user_id", user.id).select("id");
            if (error) throw error;
            if (!data?.length) throw new Error("Story not found or deletion not allowed.");
            publishChange("story-delete", { storyId });
            return true;
        },

        async getComments(postId = null, options = {}) {
            return (await this.commentPage(postId, options)).items;
        },

        async commentPage(postId, { limit = 50, reelId = null, before = null } = {}) {
            const db = requireClient();
            const user = await requireUser();
            if (Boolean(postId) === Boolean(reelId) || !isUUID(postId || reelId)) {
                throw new Error("Select exactly one valid post or reel.");
            }
            const size = Math.max(1, Math.min(100, Math.floor(Number(limit) || 50)));
            let query = db.from("comments")
                .select("id, user_id, post_id, reel_id, content, parent_id, created_at, profiles!comments_user_id_fkey(username, full_name, avatar_url)");
            query = postId ? query.eq("post_id", postId) : query.eq("reel_id", reelId);
            const [page, blocked] = await Promise.all([
                applyKeyset(query, before).order("created_at", { ascending: false })
                    .order("id", { ascending: false }).limit(size + 1),
                myBlockedIds(user.id)
            ]);
            if (page.error) throw page.error;
            const rows = (page.data || []).slice(0, size);
            return {
                items: rows.filter(row => !blocked.has(row.user_id)).reverse(),
                nextCursor: page.data?.length > size ? pageCursor(rows) : null
            };
        },

        async addComment({ postId = null, reelId = null, content, parentId = null }) {
            const user = await requireUser();
            const text = String(content || "").trim();
            if (Boolean(postId) === Boolean(reelId) || !isUUID(postId || reelId)) throw new Error("Select a post or reel to comment on.");
            if (!text || text.length > 5000) throw new Error("Comments must be 1–5,000 characters.");
            if (parentId && !isUUID(parentId)) throw new Error("Invalid parent comment.");
            if (parentId) {
                const target = await requireClient().from("comments").select("id, post_id, reel_id")
                    .eq("id", parentId).maybeSingle();
                if (target.error) throw target.error;
                if (!target.data || target.data.post_id !== postId || target.data.reel_id !== reelId)
                    throw new Error("Reply must belong to the same post or reel.");
            }
            return mutateOnce(`comment:${user.id}:${postId || reelId}`, async () => {
                const { data, error } = await requireClient().from("comments").insert({
                    user_id: user.id, post_id: postId, reel_id: reelId, parent_id: parentId, content: text
                }).select("id, user_id, post_id, reel_id, content, parent_id, created_at").single();
                if (error) throw error;
                publishChange("comment", { postId, reelId });
                return data;
            });
        },

        async deleteComment(commentId) {
            if (!isUUID(commentId)) throw new Error("Invalid comment ID.");
            const user = await requireUser();
            return mutateOnce(`comment-delete:${user.id}:${commentId}`, async () => {
                const { data, error } = await requireClient().from("comments").delete()
                    .eq("id", commentId).eq("user_id", user.id)
                    .select("id, post_id, reel_id");
                if (error) throw error;
                if (!data?.length) throw new Error("Comment not found or cannot be deleted.");
                publishChange("comment-delete", { postId: data[0].post_id, reelId: data[0].reel_id });
                return true;
            });
        },

        async getFollowers(profileId = null, { limit = 100 } = {}) {
            const db = requireClient();
            const user = await requireUser();
            const targetId = profileId || user.id;
            const boundedLimit = Math.min(Math.max(Number(limit) || 100, 1), 200);
            const { data, error } = await db.from("follows")
                .select("follower_id, following_id, status, created_at, profiles!follows_follower_id_fkey(id, username, full_name, avatar_url, bio, is_private)")
                .eq("following_id", targetId).eq("status", "accepted")
                .order("created_at", { ascending: false }).limit(boundedLimit);
            if (error) throw error;
            const rows = (data || []).filter(row => row.profiles && row.follower_id !== user.id ? true : Boolean(row.profiles));
            const statuses = await this.getFollowStatuses(rows.map(row => row.follower_id));
            return rows.map(row => ({ ...row.profiles, relationshipStatus: statuses[row.follower_id] || null, followedAt: row.created_at }));
        },

        async getFollowing(profileId = null, { limit = 100 } = {}) {
            const db = requireClient();
            const user = await requireUser();
            const targetId = profileId || user.id;
            const boundedLimit = Math.min(Math.max(Number(limit) || 100, 1), 200);
            const { data, error } = await db.from("follows")
                .select("follower_id, following_id, status, created_at, profiles!follows_following_id_fkey(id, username, full_name, avatar_url, bio, is_private)")
                .eq("follower_id", targetId)
                .order("created_at", { ascending: false }).limit(boundedLimit);
            if (error) throw error;
            const rows = (data || []).filter(row => row.profiles);
            const statuses = await this.getFollowStatuses(rows.map(row => row.following_id));
            return rows.map(row => ({ ...row.profiles, relationshipStatus: statuses[row.following_id] || null, followStatus: row.status || "accepted", followedAt: row.created_at }));
        },

        async removeFollower(followerId) {
            const db = requireClient();
            const user = await requireUser();
            if (!followerId || followerId === user.id) throw new Error("Invalid follower.");
            const { data, error } = await db.from("follows").delete()
                .eq("follower_id", followerId).eq("following_id", user.id).eq("status", "accepted").select("follower_id");
            if (error) throw error;
            if (!data?.length) throw new Error("Follower unavailable or already removed.");
            publishChange("follow-request", {followerId, removed:true});
        },

        async getFollowStatuses(targetUserIds = []) {
            const db = requireClient();
            const user = await requireUser();
            const ids = [...new Set((targetUserIds || []).map(id => String(id || "")).filter(id => id && id !== user.id))];
            if (!ids.length) return {};

            const { data, error } = await db.from("follows")
                .select("following_id, status")
                .eq("follower_id", user.id)
                .in("following_id", ids);
            if (error) throw error;

            return Object.fromEntries((data || []).map(row => [row.following_id, row.status || "accepted"]));
        },

        async toggleFollow(targetUserId, expectedStatus = undefined) {
            const db = requireClient();
            const user = await requireUser();
            if (!isUUID(targetUserId) || targetUserId === user.id) throw new Error("You cannot follow this account.");
            return mutateOnce(`follow:${user.id}:${targetUserId}`, async () => {
                const blocked = await myBlockedIds(user.id);
                if (blocked.has(targetUserId)) throw new Error("Unblock this account before following.");
                const { data: existing, error: lookupError } = await db.from("follows")
                    .select("follower_id, following_id, status")
                    .eq("follower_id", user.id).eq("following_id", targetUserId).maybeSingle();
                if (lookupError) throw lookupError;
                // A stale Follow button must never remove a relationship, or vice versa.
                if (expectedStatus !== undefined && (existing?.status || null) !== expectedStatus) {
                    followingCache.delete(user.id);
                    return { changedElsewhere:true, following:Boolean(existing), status:existing?.status || null };
                }
                if (existing) {
                    const { data: removed, error } = await db.from("follows").delete()
                        .eq("follower_id", user.id).eq("following_id", targetUserId).eq("status",existing.status).select("following_id");
                    if (error) throw error;
                    if (!removed?.length) throw new Error("Follow status changed. Refresh this profile.");
                    followingCache.delete(user.id);
                    publishChange("follow", { userId: targetUserId, following: false });
                    return false;
                }
                const isPrivate = await followPrivacy(db, targetUserId);
                const status = isPrivate ? "pending" : "accepted";
                const { error } = await db.from("follows").insert({ follower_id: user.id, following_id: targetUserId, status });
                if (error) throw error;
                followingCache.delete(user.id);
                publishChange("follow", { userId: targetUserId, following: true, status });
                return { following: true, status };
            });
        },

        async getFollowRequests() {
            const db = requireClient();
            const user = await requireUser();
            const { data, error } = await db.from("follows")
                .select("follower_id, following_id, status, created_at, profiles!follows_follower_id_fkey(id, username, full_name, avatar_url)")
                .eq("following_id", user.id).eq("status", "pending")
                .order("created_at", { ascending: false });
            if (error) throw error;
            return data || [];
        },

        async approveFollowRequest(followerId) {
            const db = requireClient();
            const user = await requireUser();
            const { data, error } = await db.from("follows").update({ status: "accepted" })
                .eq("follower_id", followerId).eq("following_id", user.id).eq("status", "pending").select("follower_id");
            if (error) throw error;
            if (!data?.length) throw new Error("Request unavailable or already handled. Refreshing the list.");
            followingCache.delete(followerId);
            publishChange("follow-request", { followerId, approved: true });
        },

        async declineFollowRequest(followerId) {
            const db = requireClient();
            const user = await requireUser();
            const { data, error } = await db.from("follows").delete()
                .eq("follower_id", followerId).eq("following_id", user.id).eq("status", "pending").select("follower_id");
            if (error) throw error;
            if (!data?.length) throw new Error("Request unavailable or already handled. Refreshing the list.");
            publishChange("follow-request", { followerId, approved: false });
        },

        async unreadCounts() {
            const user = await requireUser();
            const db = requireClient();
            const count = async table => {
                const result = await db.from(table).select("id", { count: "exact", head: true })
                    .eq("receiver_id", user.id).eq("is_read", false);
                if (result.error || !Number.isFinite(result.count)) return null;
                return result.count;
            };
            const [messages, notifications] = await Promise.all([count("messages"), count("notifications")]);
            return { messages, notifications };
        },

        async getNotifications({ limit = 50 } = {}) {
            const db = requireClient();
            const user = await requireUser();
            const { data, error } = await db.from("notifications")
                .select("id, receiver_id, sender_id, type, post_id, reel_id, is_read, created_at, profiles!notifications_sender_id_fkey(username, full_name, avatar_url)")
                .eq("receiver_id", user.id)
                .order("created_at", { ascending: false })
                .limit(Math.min(Math.max(Number(limit) || 50, 1), 100));
            if (error) throw error;
            return data || [];
        },

        async markNotificationsRead(ids = null) {
            const db = requireClient();
            const user = await requireUser();
            let query = db.from("notifications").update({ is_read: true }).eq("receiver_id", user.id).eq("is_read", false);
            if (ids !== null) {
                if (!Array.isArray(ids) || !ids.length) return;
                if (!ids.every(isUUID)) throw new Error("Invalid notification ID.");
                query = query.in("id", ids);
            }
            const { error } = await query;
            if (error) throw error;
            publishChange("notification-read");
        },

        async getReel(reelId) {
            if (!isUUID(reelId)) return null;
            const db = requireClient();
            const user = await requireUser();
            const [{ data, error }, following] = await Promise.all([
                db.from("reels").select(REEL_FIELDS).eq("id", reelId).maybeSingle(),
                acceptedFollowing(user.id)
            ]);
            if (error) throw error;
            if (!data) return null;
            const blocked = await myBlockedIds(user.id);
            if (blocked.has(data.user_id)) return null;
            if (data.user_id !== user.id && !following.has(data.user_id) && data.profiles?.is_private !== false) return null;
            const result = await db.from("likes").select("id")
                .eq("user_id", user.id).eq("reel_id", reelId).maybeSingle();
            if (result.error) throw result.error;
            return { ...data, liked: Boolean(result.data) };
        },

        async getReels({ limit = 30, before = null } = {}) {
            const result = await this.getReelPage({ limit, before });
            return result.items;
        },

        async createReel({ file, caption = "", thumbnailUrl = null } = {}) {
            const db = requireClient();
            const user = await requireUser();
            const allowedVideos = new Map([["video/mp4", "mp4"], ["video/webm", "webm"]]);
            if (!file || !allowedVideos.has(file.type)) throw new Error("Choose an MP4 or WebM video for your reel.");
            if (String(caption || "").length > 2000) throw new Error("Reel captions are limited to 2,000 characters.");
            if (!file.size || file.size > 50 * 1024 * 1024) throw new Error("Reel videos must be 50 MB or smaller.");
            await assertPublicMediaAllowed(user.id);
            const path = `${user.id}/reels/${crypto.randomUUID()}.${allowedVideos.get(file.type)}`;
            const { error: uploadError } = await db.storage.from("media").upload(path, file, {
                cacheControl: "3600", upsert: false, contentType: file.type
            });
            if (uploadError) throw uploadError;
            await confirmUploadOwner(db, user.id, path);
            const { data: urlData } = db.storage.from("media").getPublicUrl(path);
            const { data, error } = await db.from("reels").insert({
                user_id: user.id, video_url: urlData.publicUrl,
                caption: String(caption || "").trim() || null, thumbnail_url: thumbnailUrl
            }).select("id, user_id, video_url, caption, thumbnail_url, likes_count, comments_count, created_at").single();
            if (error) {
                try { await db.storage.from("media").remove([path]); } catch (cleanupError) { console.warn("Reel media cleanup failed.", cleanupError); }
                throw error;
            }
            publishChange("reel", { reelId: data.id });
            return data;
        },

        async deleteReel(reelId) {
            if (!isUUID(reelId)) throw new Error("Invalid reel ID.");
            const user = await requireUser();
            const { data, error } = await requireClient().from("reels").delete()
                .eq("id", reelId).eq("user_id", user.id).select("id");
            if (error) throw error;
            if (!data?.length) throw new Error("Reel not found or deletion not allowed.");
            publishChange("reel-delete", { reelId });
            return true;
        },

        async getBlockedAccounts() {
            const db = requireClient();
            const user = await requireUser();
            const { data, error } = await db.from("blocks").select("blocked_id, created_at")
                .eq("blocker_id", user.id).order("created_at", { ascending: false }).limit(100);
            if (error) throw error;
            const ids = (data || []).map(row => row.blocked_id);
            if (!ids.length) return [];
            const result = await db.from("profiles").select("id, username, full_name, avatar_url").in("id", ids);
            if (result.error) throw result.error;
            const profiles = new Map((result.data || []).map(row => [row.id, row]));
            return ids.map(id => ({ id, profile: profiles.get(id) || null }));
        },

        async blockAccount(targetId) {
            if (!isUUID(targetId)) throw new Error("Invalid account ID.");
            const user = await requireUser();
            if (targetId === user.id) throw new Error("You cannot block yourself.");
            return mutateOnce(`block:${user.id}:${targetId}`, async () => {
                const db = requireClient();
                const { error } = await db.from("blocks")
                    .upsert({ blocker_id: user.id, blocked_id: targetId },
                        { onConflict: "blocker_id,blocked_id", ignoreDuplicates: true });
                if (error) throw error;
                followingCache.delete(user.id);
                publishChange("block", { userId: targetId, blocked: true });
                return true;
            });
        },

        async unblockAccount(targetId) {
            if (!isUUID(targetId)) throw new Error("Invalid account ID.");
            const user = await requireUser();
            return mutateOnce(`unblock:${user.id}:${targetId}`, async () => {
                const { error } = await requireClient().from("blocks").delete()
                    .eq("blocker_id", user.id).eq("blocked_id", targetId);
                if (error) throw error;
                followingCache.delete(user.id);
                publishChange("block", { userId: targetId, blocked: false });
                return true;
            });
        },

        async saveProfileWithImages(changes, avatar, cover) {
            const user = await requireUser();
            const db = requireClient();
            if (changes?.isPrivate && (avatar || cover)) {
                throw new Error("Save the private setting separately. Profile uploads use public storage.");
            }
            const patch = { ...changes };
            const staged = [];
            try {
                for (const [field, file] of [["avatarUrl", avatar], ["coverUrl", cover]]) {
                    if (!file) continue;
                    const url = await uploadPostMedia(file, user.id, "profile");
                    patch[field] = url;
                    staged.push(user.id + "/profile/" + new URL(url).pathname.split("/").pop());
                }
                const current = await requireUser();
                if (current.id !== user.id) throw new Error("Account changed. Please reopen the profile editor.");
                return await this.updateProfile(patch, user.id);
            } catch (error) {
                // Avoid removing a referenced file after an ambiguous network failure.
                if (staged.length && (error.code || error instanceof Error && !/network|fetch|timeout/i.test(error.message))) {
                    try { await db.storage.from("media").remove(staged); } catch {}
                }
                throw error;
            }
        },

        async updateProfile({ username, fullName, bio, avatarUrl, coverUrl, isPrivate } = {}, expectedUserId = null) {
            const db = requireClient();
            const user = await requireUser();
            if (expectedUserId && expectedUserId !== user.id) throw new Error("Account changed.");
            const patch = {};
            if (username !== undefined) {
                const value = String(username).trim();
                if (!/^[a-zA-Z0-9_]{3,30}$/.test(value)) throw new Error("Username must be 3–30 letters, numbers, or underscores.");
                patch.username = value;
            }
            if (fullName !== undefined) {
                const value = String(fullName).trim();
                if (!value || value.length > 100) throw new Error("Display name must be 1–100 characters.");
                patch.full_name = value;
            }
            if (bio !== undefined) patch.bio = String(bio).trim().slice(0, 500);
            const validateImageUrl = value => {
                if (!value) return null;
                let parsed;
                try { parsed = new URL(String(value).trim()); } catch { throw new Error("Image URLs must be valid HTTPS URLs."); }
                if (parsed.pathname.includes("/storage/v1/object/sign/")) throw new Error("Use a permanent image address instead of a temporary signed link.");
                if (parsed.protocol !== "https:") throw new Error("Image URLs must use HTTPS.");
                return parsed.href;
            };
            if (avatarUrl !== undefined) patch.avatar_url = validateImageUrl(avatarUrl);
            if (coverUrl !== undefined) patch.cover_url = validateImageUrl(coverUrl);
            if (isPrivate !== undefined) patch.is_private = Boolean(isPrivate);
            if (!Object.keys(patch).length) throw new Error("No profile changes to save.");
            const { data, error } = await db.from("profiles").update(patch).eq("id", user.id)
                .select("id, username, full_name, avatar_url, bio, cover_url, is_private").single();
            if (error) throw error;
            return data;
        },

        async submitReport({ reportedUserId = null, postId = null, reason } = {}) {
            const db = requireClient();
            const user = await requireUser();
            const cleanReason = String(reason || "").trim();
            const targetCount = Number(Boolean(reportedUserId)) + Number(Boolean(postId));
            if (targetCount !== 1) throw new Error("Report exactly one post or account.");
            const id = postId || reportedUserId;
            if (!isUUID(id)) throw new Error("Invalid report target.");
            if (reportedUserId === user.id) throw new Error("You cannot report your own account.");
            if (!/^\[(spam|harassment|hate|impersonation|other)\](?: |$)/.test(cleanReason) || cleanReason.length > 2000)
                throw new Error("Choose a valid report reason (up to 2,000 characters).");
            return mutateOnce(`report:${user.id}:${id}`, async () => {
                // Best-effort duplicate check across tabs and devices via existing
                // own-reports SELECT policy; NOT a server-enforced submission quota.
                const column = postId ? "post_id" : "reported_user_id";
                const recent = await db.from("reports").select("id")
                    .eq("reporter_id", user.id).eq(column, id)
                    .gte("created_at", new Date(Date.now() - 86400000).toISOString()).limit(1);
                if (recent.error) throw recent.error;
                if (recent.data?.length) throw new Error("You already reported this target in the last 24 hours.");
                const { data, error } = await db.from("reports").insert({
                    reporter_id: user.id, reported_user_id: reportedUserId, post_id: postId,
                    reason: cleanReason, status: "pending"
                }).select("id, status, created_at").single();
                if (error) throw error;
                return data;
            });
        },

        // The fixed reports RLS permits a user to read only reports they submitted.
        // This is a personal history, not an administrator moderation queue.
        async listMyReports({ limit = 20 } = {}) {
            const user = await requireUser();
            const max = Math.min(Math.max(Math.floor(Number(limit) || 20), 1), 50);
            const { data, error } = await requireClient().from("reports")
                .select("id, reporter_id, reported_user_id, post_id, reason, status, created_at")
                .eq("reporter_id", user.id)
                .order("created_at", { ascending: false })
                .limit(max);
            if (error) throw error;
            // Defensive client check; RLS remains the real authorization boundary.
            return (data || []).filter(row => row.reporter_id === user.id);
        },

        // Phase 28: search only records visible under existing Supabase RLS.
        // This is bounded, text-based discovery; it does not impersonate a full-text index.
        async searchDiscovery(query, { limit = 24 } = {}) {
            const user = await requireUser();
            const db = requireClient();
            const raw = String(query || "").trim().slice(0, 60);
            const term = raw.replace(/^[@#]/, "").replace(/[%\\]/g, "").trim();
            if (term.length < 2) return { people: [], posts: [], hashtags: [] };
            const size = Math.min(Math.max(Number(limit) || 24, 1), 40);
            const [people, postResult, tagResult] = await Promise.all([
                this.searchProfiles(term, { limit: 15 }),
                db.from("posts").select(POST_FIELDS)
                    .ilike("content", `%${term.replace(/_/g, "\\_")}%`)
                    .order("created_at", { ascending: false }).limit(size),
                db.from("hashtags").select("id, name")
                    .ilike("name", `%${term.replace(/_/g, "\\_")}%`)
                    .order("name", { ascending: true }).limit(12)
            ]);
            if (postResult.error) throw postResult.error;
            if (tagResult.error) throw tagResult.error;
            const visible = await excludeBlockedPosts(postResult.data || [], user.id);
            const decorated = await this._decoratePosts(visible, user.id);
            const normalized = term.toLocaleLowerCase();
            decorated.sort((a, b) => {
                const aExact = String(a.text || "").toLocaleLowerCase().includes(`#${normalized}`) ? 2 : 0;
                const bExact = String(b.text || "").toLocaleLowerCase().includes(`#${normalized}`) ? 2 : 0;
                return bExact - aExact || Number(b.likes) - Number(a.likes)
                    || new Date(b.createdAt) - new Date(a.createdAt);
            });
            return { people, posts: decorated, hashtags: tagResult.data || [] };
        },

        async getHashtagPosts(tag, { limit = 40 } = {}) {
            const user = await requireUser();
            const db = requireClient();
            const name = String(tag || "").replace(/^#/, "").trim();
            if (!/^[a-zA-Z0-9_]{1,50}$/.test(name)) return [];
            const tagResult = await db.from("hashtags").select("id").eq("name", name.toLowerCase()).limit(1).maybeSingle();
            if (tagResult.error) throw tagResult.error;
            if (!tagResult.data?.id) return [];
            const { data: links, error: linksError } = await db.from("post_hashtags")
                .select("post_id").eq("hashtag_id", tagResult.data.id)
                .limit(Math.min(Math.max(Number(limit) || 40, 1), 80));
            if (linksError) throw linksError;
            const ids = [...new Set((links || []).map(row => row.post_id).filter(Boolean))];
            if (!ids.length) return [];
            const { data, error } = await db.from("posts").select(POST_FIELDS)
                .in("id", ids).order("created_at", { ascending: false }).limit(ids.length);
            if (error) throw error;
            const visible = await excludeBlockedPosts(data || [], user.id);
            return this._decoratePosts(visible, user.id);
        },

        // Phase 30: owner-only, bounded 30-day engagement sample.
        // Never fabricate impressions, reach, unique viewers or watch time.
        async getCreatorInsights({ days = 30, limit = 100 } = {}) {
            const user = await requireUser();
            const db = requireClient();
            const size = Math.min(Math.max(Math.floor(Number(limit) || 100), 1), 100);
            const since = new Date(Date.now() - Math.min(Math.max(Number(days) || 30, 1), 90) * 86400000).toISOString();
            const [postsResult, reelsResult] = await Promise.all([
                db.from("posts").select("id, content, likes_count, comments_count, reposts_count, created_at")
                    .eq("user_id", user.id).gte("created_at", since)
                    .order("created_at", { ascending: false }).limit(size),
                db.from("reels").select("id, caption, likes_count, comments_count, created_at")
                    .eq("user_id", user.id).gte("created_at", since)
                    .order("created_at", { ascending: false }).limit(size)
            ]);
            if (postsResult.error) throw postsResult.error;
            if (reelsResult.error) throw reelsResult.error;
            const posts = postsResult.data || [];
            const reels = reelsResult.data || [];
            const sum = (rows, key) => rows.reduce((total, row) => total + Math.max(0, Number(row[key]) || 0), 0);
            const topPosts = posts.slice().sort((a, b) =>
                (Number(b.likes_count) + Number(b.comments_count) + Number(b.reposts_count))
                - (Number(a.likes_count) + Number(a.comments_count) + Number(a.reposts_count)))
                .slice(0, 3).map(row => ({ id: row.id, text: String(row.content || "").slice(0, 90),
                    interactions: Math.max(0, Number(row.likes_count) || 0) + Math.max(0, Number(row.comments_count) || 0) + Math.max(0, Number(row.reposts_count) || 0) }));
            return {
                days: Math.min(Math.max(Number(days) || 30, 1), 90), limit: size, postsSampled: posts.length, reelsSampled: reels.length,
                limited: posts.length === size || reels.length === size,
                items: [
                    ...posts.map(row => ({...row, kind:"post"})),
                    ...reels.map(row => ({...row, kind:"reel"}))
                ],
                postLikes: sum(posts, "likes_count"), reelLikes: sum(reels, "likes_count"),
                postComments: sum(posts, "comments_count"), reelComments: sum(reels, "comments_count"),
                reposts: sum(posts, "reposts_count"), topPosts
            };
        },

        // Phase 31: visible accepted accounts followed by both the signed-in
        // user and target. Limited results, never a fabricated social graph.
        async getMutualConnections(targetId, { limit = 8 } = {}) {
            const user = await requireUser();
            if (!isUUID(targetId) || targetId === user.id) return [];
            const db = requireClient();
            const blocked = await restrictedAccountIds(user.id);
            if (blocked.has(targetId)) return [];
            const mine = await db.from("follows").select("following_id")
                .eq("follower_id", user.id).eq("status", "accepted").limit(300);
            if (mine.error) throw mine.error;
            const ids = [...new Set((mine.data || []).map(row => row.following_id))]
                .filter(id => id !== targetId && id !== user.id && !blocked.has(id));
            if (!ids.length) return [];
            const shared = await db.from("follows").select("following_id")
                .eq("follower_id", targetId).eq("status", "accepted")
                .in("following_id", ids).limit(Math.min(Math.max(Number(limit) || 8, 1), 20));
            if (shared.error) throw shared.error;
            const sharedIds = (shared.data || []).map(row => row.following_id);
            if (!sharedIds.length) return [];
            const { data, error } = await db.from("profiles")
                .select("id, username, full_name, avatar_url")
                .in("id", sharedIds);
            if (error) throw error;
            return (data || []).filter(profile => !blocked.has(profile.id));
        },

        async searchProfiles(query, { limit = 20 } = {}) {
            const db = requireClient();
            const user = await requireUser();
            const term = String(query || "").trim().replace(/[^a-zA-Z0-9_ -]/g, " ").slice(0, 60);
            if (!term) return [];
            const { data, error } = await db.from("profiles")
                .select("id, username, full_name, avatar_url, bio, is_private")
                .or(`username.ilike.%${term}%,full_name.ilike.%${term}%`)
                .order("username", { ascending: true })
                .limit(Math.min(Math.max(Number(limit) || 20, 1), 50));
            if (error) throw error;
            const blocked = await restrictedAccountIds(user.id);
            return (data || []).filter(row => row.id !== user.id && !blocked.has(row.id));
        },

        async findRecipientByHandle(handle) {
            const user = await requireUser();
            const username = String(handle || "").trim().replace(/^@/, "");
            if (!/^[a-zA-Z0-9_]{3,30}$/.test(username)) throw new Error("Enter an exact username, such as @jordan.");
            const { data, error } = await requireClient().from("profiles")
                .select("id, username, full_name").eq("username", username).maybeSingle();
            if (error) throw error;
            if (!data || data.id === user.id) throw new Error("Recipient not found.");
            const blocked = await myBlockedIds(user.id);
            if (blocked.has(data.id)) throw new Error("Unblock the recipient first.");
            return data;
        },

        async getConversations({ limit = 300 } = {}) {
            const db = requireClient();
            const user = await requireUser();
            // Fixed schema has no conversations table. Build an inbox from the most
            // recent readable messages, then group by participant in memory.
            const { data, error } = await db.from("messages")
                .select("id, sender_id, receiver_id, content, media_url, is_read, created_at")
                .or(`sender_id.eq.${user.id},receiver_id.eq.${user.id}`)
                .order("created_at", { ascending: false })
                .limit(Math.min(Math.max(Number(limit) || 300, 1), 500));
            if (error) throw error;
            const blocked = await myBlockedIds(user.id);
            const conversations = new Map();
            (data || []).forEach(row => {
                const otherId = row.sender_id === user.id ? row.receiver_id : row.sender_id;
                if (blocked.has(otherId)) return;
                const entry = conversations.get(otherId) || {
                    userId: otherId, lastMessage: row, unreadCount: 0
                };
                if (row.receiver_id === user.id && !row.is_read) entry.unreadCount += 1;
                conversations.set(otherId, entry);
            });
            const ids = [...conversations.keys()];
            if (ids.length) {
                const result = await db.from("profiles")
                    .select("id, username, full_name, avatar_url")
                    .in("id", ids);
                if (result.error) throw result.error;
                const byId = new Map((result.data || []).map(row => [row.id, row]));
                for (const entry of conversations.values()) entry.profile = byId.get(entry.userId) || null;
            }
            return [...conversations.values()];
        },

        async markMessagesRead(otherUserId, rows, stillOpen = () => true) {
            if (!rows.length || !stillOpen()) return;
            const user = await requireUser();
            if (!this.preference(user.id, "receipts") || !stillOpen()) return;
            const ids = rows.filter(row => row.receiver_id === user.id &&
                row.sender_id === otherUserId && !row.is_read).map(row => row.id);
            if (!ids.length || !stillOpen()) return;
            const { error } = await requireClient().from("messages").update({ is_read:true })
                .in("id", ids).eq("receiver_id", user.id).eq("sender_id", otherUserId).eq("is_read",false);
            if (error) throw error;
            publishChange("message-read", {otherUserId});
        },

        async getMessages(otherUserId, { limit = 100, before = null, markRead = true } = {}) {
            const db = requireClient();
            const user = await requireUser();
            if (!isUUID(otherUserId) || otherUserId === user.id) throw new Error("Choose another user to open a conversation.");
            const blocked = await myBlockedIds(user.id);
            if (blocked.has(otherUserId)) throw new Error("Messages with blocked accounts are unavailable.");
            const thread = db.from("messages")
                .select("id, sender_id, receiver_id, content, media_url, is_read, created_at")
                .or(`and(sender_id.eq.${user.id},receiver_id.eq.${otherUserId}),and(sender_id.eq.${otherUserId},receiver_id.eq.${user.id})`)
                .order("created_at", { ascending: false })
                .order("id", { ascending: false });
            const { data, error } = await applyKeyset(thread, before)
                .limit(Math.min(Math.max(Number(limit) || 100, 1), 200));
            if (error) throw error;
            const rows = (data || []).reverse(); // Most recent N, displayed chronologically.
            if (markRead) {
                try { await this.markMessagesRead(otherUserId, rows); }
                catch (error) { console.warn("Read receipt unavailable.", error); }
            }
            const canSign = rows.some(row => row.media_url) && await privateAttachmentsAvailable();
            return Promise.all(rows.map(async row => {
                if (!row.media_url) return row;
                const prefix = row.sender_id + "/" + row.receiver_id + "/";
                if (!canSign || !String(row.media_url).startsWith(prefix) ||
                    !/^[a-f0-9-]{36}\.(jpg|png|webp|gif|mp4|webm|pdf)$/i.test(row.media_url.slice(prefix.length))) {
                    return { ...row, media_url: null, attachmentUnavailable: true };
                }
                return signAttachment(row, db);
            }));
        },

        async sendMessage({ receiverId, content, file = null } = {}) {
            const db = requireClient();
            const user = await requireUser();
            const value = String(content || "").trim();
            if (!isUUID(receiverId) || receiverId === user.id || (!value && !file)) throw new Error("Choose a recipient and enter a message or attach media.");
            if (value.length > 5000) throw new Error("Messages must be 5,000 characters or fewer.");
            return mutateOnce(`message:${user.id}:${receiverId}`, async () => {
                const blocked = await myBlockedIds(user.id);
                if (blocked.has(receiverId)) throw new Error("Unblock this account before sending messages.");
                let mediaPath = null;
                if (file) {
                    if (!await privateAttachmentsAvailable()) {
                        throw new Error("Private file storage could not be confirmed. Remove the attachment to send text.");
                    }
                    const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "video/mp4", "video/webm", "application/pdf"]);
                    if (!allowedTypes.has(file.type)) throw new Error("Choose an image, MP4/WebM video, or PDF attachment.");
                    if (!file.size || file.size > 15 * 1024 * 1024) throw new Error("Message attachments must be 15 MB or smaller.");
                    // Never derive a served extension from an untrusted filename
                    // (e.g. an HTML file renamed with an image MIME type).
                    const extensions = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp",
                        "image/gif": "gif", "video/mp4": "mp4", "video/webm": "webm", "application/pdf": "pdf" };
                    mediaPath = `${user.id}/${receiverId}/${crypto.randomUUID()}.${extensions[file.type]}`;
                    // The message-media bucket must already exist and be PRIVATE;
                    // never fall back to the public post-media bucket.
                    const { error: uploadError } = await db.storage.from("message-media").upload(mediaPath, file, {
                        cacheControl: "600", upsert: false, contentType: file.type
                    });
                    if (uploadError) throw uploadError;
                }
                const { data, error } = await db.from("messages").insert({
                    sender_id: user.id, receiver_id: receiverId, content: value || null, media_url: mediaPath
                }).select("id, sender_id, receiver_id, content, media_url, is_read, created_at").single();
                if (error) {
                    if (mediaPath) {
                        try { await db.storage.from("message-media").remove([mediaPath]); }
                        catch (cleanupError) { console.warn("Private attachment cleanup failed.", cleanupError); }
                    }
                    throw error;
                }
                publishChange("message", { receiverId });
                return data.media_url ? signAttachment(data, db) : data;
            });
        },

        async signOut() {
            const { error } = await requireClient().auth.signOut({ scope: "local" });
            if (error) throw error;
            window.location.href = "../login/";
        }
    };

    // Database rows keep stable paths. Only read models get short-lived URLs.
    const project = window.SOCIOGRAMX_CONFIG?.SUPABASE_URL?.replace(/\/$/, "");
    if (!project) return;
    const prefix = project + "/storage/v1/object/public/media/";
    const signed = project + "/storage/v1/object/sign/media/";
    const fields = new Set(["avatar","image","avatar_url","cover_url","video_url","thumbnail_url","media_url"]);
    const api = window.SocioAPI;
    api.stableMedia = value => typeof value === "string" && value.startsWith(signed)
        ? prefix + value.slice(signed.length).split("?")[0] : value;
    function validPath(path) {
        return isUUID(path.split("/")[0]) && /^[a-f0-9-]+\/(posts|stories|reels|profile)\/[a-z0-9_.-]+$/i.test(path)
            && !path.endsWith("/..") && !path.endsWith("/.");
    }
    async function signPaths(paths) {
        const links = new Map();
        for (let i = 0; i < paths.length; i += 50) {
            const group = paths.slice(i, i + 50);
            try {
                const result = await requireClient().storage.from("media").createSignedUrls(group, 600);
                for (const item of result.data || []) {
                    if (!item.error && group.includes(item.path) &&
                        item.signedUrl?.startsWith(signed + item.path + "?token=")) {
                        links.set(item.path, item.signedUrl);
                    }
                }
            } catch { /* A failed batch must not hide text or other batches. */ }
        }
        return links;
    }
    async function resolveMedia(result) {
        const slots = new Map();
        const visited = new WeakSet();
        function visit(row) {
            if (!row || typeof row !== "object" || visited.has(row)) return;
            visited.add(row);
            for (const [key, value] of Object.entries(row)) {
                if (value && typeof value === "object") visit(value);
                if (!fields.has(key) || typeof value !== "string" || !value.startsWith(prefix)) continue;
                const path = value.slice(prefix.length).split("?")[0];
                if (!validPath(path)) continue;
                if (!slots.has(path)) slots.set(path, []);
                slots.get(path).push([row,key]);
            }
        }
        visit(result);
        if (!slots.size) return result;
        const links = await signPaths([...slots.keys()]);
        for (const [path, locations] of slots) {
            for (const [row,key] of locations) {
                if (!links.has(path) && (key === "avatar_url" || key === "cover_url")) {
                    Object.defineProperty(row,"original_" + key,{value:row[key],configurable:true});
                }
                row[key] = links.get(path) || "";
            }
        }
        return result;
    }
    for (const key of Object.keys(api)) {
        if (!/^(get|search|commentPage|storyAudience|findRecipient|listMy|createPost|createReel|createStory)/.test(key)) continue;
        const original = api[key];
        api[key] = async function (...args) {
            const rows = await original.apply(this,args);
            return resolveMedia(rows);
        };
    }
    // Lazy images and video requests can begin after the original link expires.
    if (typeof document !== "undefined" && document.addEventListener) {
        const retried = new WeakMap();
        document.addEventListener("error", async event => {
            const node = event.target;
            if (!["IMG","VIDEO"].includes(node?.tagName) || !node.src.startsWith(signed)) return;
            if (Date.now() - (retried.get(node) || 0) < 60000) return;
            const src = node.src;
            const path = src.slice(signed.length).split("?")[0];
            if (!validPath(path)) return;
            retried.set(node, Date.now());
            const fresh = (await signPaths([path])).get(path);
            if (fresh && node.isConnected && node.src === src) node.src = fresh;
        }, true);
    }
})();
