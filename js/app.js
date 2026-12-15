/**
 * Shared SociagramX UI behavior. Feed and publishing use the fixed Supabase schema.
 */
document.addEventListener("DOMContentLoaded", async () => {
    if (window.sgxSession && !(await window.sgxSession)) return;
    const utils = window.SocioUtils;
    const api = window.SocioAPI;
    const page = document.body.dataset.page || "";
    const feed = document.getElementById("feed-posts");
    const escapeHTML = value => utils.escapeHTML(String(value ?? ""));
    const safeMediaURL = value => escapeHTML(utils.safeMediaURL(value));
    const defaultAvatar = "../assets/avatars/default.svg";
    const notify = (message, type = "info") => {
        if (typeof utils.toast === "function") utils.toast(message, type);
        else window.alert(message);
    };

    function setTheme(isDark) {
        document.body.classList.toggle("dark", isDark);
        document.querySelectorAll("[data-theme-switch]").forEach(input => { input.checked = isDark; });
        document.querySelectorAll("[data-theme]").forEach(button => button.setAttribute("aria-pressed", String(isDark)));
        try { localStorage.setItem("sx-dark", isDark ? "1" : "0"); } catch {}
    }

    let signedInUserId = window.sgxSession ? await window.sgxSession : null;
    if (!signedInUserId) {
        try { document.body.classList.toggle("dark", localStorage.getItem("sx-dark") === "1"); } catch {}
        document.querySelector("[data-theme]")?.addEventListener("click", () => setTheme(!document.body.classList.contains("dark")));
        return;
    }

    function renderCommentRows(comments) {
        return comments.length ? comments.map(comment => {
            const profile = comment.profiles || {};
            const author = escapeHTML(profile.full_name || profile.username || "Member");
            return `<div class="comment-row" data-comment-id="${escapeHTML(comment.id)}">
                <strong>${author}</strong><span class="muted tiny"> @${escapeHTML(profile.username || "member")}</span>
                <p>${escapeHTML(comment.content)}</p>
                <small class="muted">${comment.parent_id ? 'Reply · ' : ''}${escapeHTML(new Date(comment.created_at).toLocaleString())}</small>
                <button type="button" class="post-action" data-reply-comment="${escapeHTML(comment.id)}" data-reply-name="${author}">Reply</button>
                ${comment.user_id === signedInUserId ? `<button type="button" class="post-action" data-delete-comment="${escapeHTML(comment.id)}">Delete</button>` : ""}
            </div>`;
        }).join("") : '<p class="muted tiny">No comments yet. Start the conversation.</p>';
    }

    const commentState = new WeakMap();
    async function showComments(list, older = false) {
        const article = list.closest("[data-post], [data-reel]");
        const previous = commentState.get(list);
        const state = { cursor: older ? previous?.cursor : null, rows: older ? previous.rows : [] };
        commentState.set(list, state);
        try {
            const result = await api.commentPage(article.dataset.post || null, {
                reelId: article.dataset.reel || null, before: state.cursor, limit: 30
            });
            if (commentState.get(list) !== state || !list.isConnected) return;
            const ids = new Set(state.rows.map(row => row.id));
            state.rows = [...result.items.filter(row => !ids.has(row.id)), ...state.rows];
            state.cursor = result.nextCursor;
            const more = state.cursor
                ? '<button type="button" class="btn small secondary" data-older-comments>Earlier comments</button>' : "";
            list.innerHTML = more + (state.rows.length || !more ? renderCommentRows(state.rows) : "");
        } catch (error) {
            if (commentState.get(list) !== state) return;
            if (older) commentState.set(list, previous);
            throw error;
        }
    }

    function linkCaption(text) {
        return String(text || "").split(/((?:^|(?<=[^\w]))(?:#[a-zA-Z0-9_]+|@[a-zA-Z0-9_]{3,30}\b))/g)
            .map((part, index) => {
                if (!(index % 2)) return escapeHTML(part);
                const route = part.startsWith("#") ? "hashtag/?tag=" : "search/?q=";
                return `<a class="tag" href="../${route}${encodeURIComponent(part.slice(1))}">${escapeHTML(part)}</a>`;
            }).join("");
    }

    function renderPost(post) {
        const caption = linkCaption(post.text);
        const imageURL = safeMediaURL(post.image);
        const image = imageURL
            ? `<div class="photo-frame">
                <img class="post-image" src="${imageURL}" alt="Post by ${escapeHTML(post.name)}" loading="lazy" decoding="async">
                <button type="button" class="photo-open" aria-label="View full photo" data-photo-open>⛶</button>
               </div>`
            : "";
        const liked = Boolean(post.liked);
        const saved = Boolean(post.saved);
        const reposted = Boolean(post.reposted);
        const ownsPost = Boolean(signedInUserId && post.userId === signedInUserId);
        return `
            <article class="post-card" data-post="${escapeHTML(post.id)}">
                <div class="post-head">
                    <img class="avatar" src="${safeMediaURL(post.avatar) || defaultAvatar}" alt="" decoding="async">
                    <div>
                        <div class="post-author"><a href="../profile/?id=${encodeURIComponent(post.userId)}">${escapeHTML(post.name)}</a> <span class="muted tiny">· @${escapeHTML(post.handle)}</span></div>
                        <div class="post-meta">${escapeHTML(post.time)}</div>
                    </div>
                    <details class="post-options">
                        <summary aria-label="More post actions">•••</summary>
                        <div class="option-list">
                            <button class="post-action" data-share-dm title="Send this post link to a user">Send in a message</button>
                            ${!ownsPost ? `<a class="post-action" href="../report/?post=${encodeURIComponent(post.id)}" aria-label="Report this post">Report</a>` : ""}
                            <button class="post-action" data-not-interested title="Hide this post on your device">Not interested</button>
                            ${!ownsPost ? '<button class="post-action" data-see-less-author title="Hide this account from recommendations on this device">See less from author</button>' : ''}
                            ${ownsPost ? '<button class="post-action" data-edit-post>Edit</button><button class="post-action" data-delete-post>Delete</button>' : ''}
                        </div>
                    </details>
                </div>
                ${caption ? `<p class="post-caption">${caption}</p>` : ""}
                ${image}
                <div class="post-actions">
                    <button class="post-action ${liked ? "liked" : ""}" data-like aria-label="Like post" aria-pressed="${liked}">
                        ${window.sxStudio.icon('like')} <span>${Number(post.likes) || 0}</span>
                    </button>
                    <button class="post-action" data-comment aria-label="Open comments">
                        ${window.sxStudio.icon('comment')} <span>${Number(post.comments) || 0}</span>
                    </button>
                    <button class="post-action" data-share>${window.sxStudio.icon('share')} <span>Share</span></button>
                    <button class="post-action ${reposted ? "reposted" : ""}" data-repost aria-label="Repost" aria-pressed="${reposted}">${window.sxStudio.icon('repost')} <span>${Number(post.reposts || 0)}</span></button>
                    <button class="post-action save ${saved ? "saved" : ""}" data-save aria-pressed="${saved}">
                        ${window.sxStudio.icon('bookmarks')} <span>${saved ? "Saved" : "Save"}</span>
                    </button>
                </div>
                <div class="post-likes">${Number(post.likes).toLocaleString()} likes</div>
                <section class="post-comments" data-comments-panel hidden>
                    <div data-comments-list><p class="muted tiny">Open comments to load replies.</p></div>
                    <form data-comment-form>
                        <label class="sr-only" for="comment-${escapeHTML(post.id)}">Write a comment</label>
                        <textarea id="comment-${escapeHTML(post.id)}" name="comment" maxlength="5000" required placeholder="Write a thoughtful reply…"></textarea>
                        <button class="btn small" type="submit">Comment</button>
                    </form>
                </section>
            </article>`;
    }

    const discoveryFeed = page === "dashboard" || page === "explore";
    let feedMode = page;
    let feedRevision = 0;
    const feedPaging = {
        cursor: null,
        hasMore: false,
        loading: false,
        seen: new Set(),
        observer: null,
        sentinel: null
    };
    let posts = [];

    async function shareViaDirectMessage(url) {
        const answer = window.prompt("Send to which username? Enter their exact @username:");
        if (answer === null) return;
        const recipient = await api.findRecipientByHandle(answer);
        const agreed = window.confirm(`Send this link to @${recipient.username}?`);
        if (!agreed) return;
        await api.sendMessage({ receiverId: recipient.id, content: url });
        notify(`Shared with @${recipient.username}`);
    }

    function syncPostInteraction({ postId, liked, saved }) {
        const targets = posts.filter(item => String(item.id) === String(postId));
        for (const post of targets) {
            if (typeof liked === "boolean" && post.liked !== liked) {
                post.likes = Math.max(0, Number(post.likes || 0) + (liked ? 1 : -1));
                post.liked = liked;
            }
            if (typeof saved === "boolean") post.saved = saved;
        }
        // A post can occur in several sections; synchronize every rendered copy.
        document.querySelectorAll("[data-post]").forEach(article => {
            if (article.dataset.post !== String(postId)) return;
            const post = targets[0];
            if (!post) return;
            if (typeof liked === "boolean") {
                const like = article.querySelector("[data-like]");
                if (like) {
                    like.classList.toggle("liked", post.liked);
                    like.setAttribute("aria-pressed", String(post.liked));
                    const number = like.querySelector("span");
                    if (number) number.textContent = String(post.likes);
                }
                const count = article.querySelector(".post-likes");
                if (count) count.textContent = `${post.likes.toLocaleString()} likes`;
            }
            if (typeof saved === "boolean") {
                const save = article.querySelector("[data-save]");
                if (save) {
                    save.classList.toggle("saved", post.saved);
                    save.setAttribute("aria-pressed", String(post.saved));
                    save.innerHTML = `${window.sxStudio.icon('bookmarks')} <span>${post.saved ? "Saved" : "Save"}</span>`;
                }
            }
        });
    }

    function renderExplorePreview(items) {
        if (page !== "explore") return;
        const grid = document.querySelector(".grid-posts[data-live-explore-grid]");
        if (!grid) return;
        grid.innerHTML = items.length ? items.map(post => {
            const previewURL = safeMediaURL(post.image);
            const preview = previewURL
                ? `<img src="${previewURL}" alt="Post by ${escapeHTML(post.name)}" loading="lazy" decoding="async">`
                : `<div class="explore-text-tile">${escapeHTML(post.text || "Post")}</div>`;
            return `<a class="explore-post-tile" href="../post/?id=${encodeURIComponent(post.id)}" aria-label="Open post by ${escapeHTML(post.name)}">${preview}<span>♡ ${Number(post.likes || 0)} · ▢ ${Number(post.comments || 0)}</span></a>`;
        }).join("") : '<p class="muted">No community posts are available yet.</p>';
    }

    const pagedFeed = discoveryFeed || ["profile", "bookmarks"].includes(page);
    function updateFeedObserver() {
        if (!pagedFeed || !feed) return;
        if (!feedPaging.hasMore) {
            feedPaging.observer?.disconnect();
            feedPaging.observer = null;
            feedPaging.sentinel?.remove();
            feedPaging.sentinel = null;
            return;
        }
        if (!feedPaging.sentinel) {
            const sentinel = document.createElement("div");
            sentinel.className = "muted tiny";
            sentinel.setAttribute("role", "status");
            sentinel.setAttribute("aria-live", "polite");
            sentinel.style.minHeight = "1px";
            feed.insertAdjacentElement("afterend", sentinel);
            feedPaging.sentinel = sentinel;
        }
        if (!discoveryFeed || typeof IntersectionObserver === "undefined") {
            // Supported fallback for older browsers, without changing the layout.
            if (!feedPaging.sentinel.querySelector("button")) {
                feedPaging.sentinel.innerHTML = '<button class="btn secondary small" type="button" data-load-more-posts>Load more posts</button>';
            }
            return;
        }
        if (!feedPaging.observer) {
            feedPaging.observer = new IntersectionObserver(entries => {
                if (entries.some(entry => entry.isIntersecting) && !feedPaging.loading && feedPaging.hasMore) {
                    void loadPosts({ append: true });
                }
            }, { rootMargin: "450px" });
        }
        feedPaging.observer.disconnect();
        feedPaging.observer.observe(feedPaging.sentinel);
    }

    async function loadPosts({ append = false } = {}) {
        if (!feed || feedPaging.loading || page === "hashtag") return posts;
        if (append && (!pagedFeed || !feedPaging.hasMore)) return posts;
        feedPaging.loading = true;
        const revision = feedRevision;
        if (!append) {
            feedPaging.cursor = null;
            feedPaging.hasMore = false;
            feedPaging.seen.clear();
            posts = [];
            feed.innerHTML = '<section class="content-card feed-skeleton" role="status"><span class="sr-only">Loading posts…</span><i></i><i></i><i></i></section>';
        } else if (feedPaging.sentinel) {
            feedPaging.sentinel.textContent = "Loading more posts…";
        }
        try {
            const requestedPostId = page === "post" ? new URLSearchParams(location.search).get("id") : null;
            let batch;
            let nextCursor = null;
            let hasMore = false;
            if (page === "profile" || page === "bookmarks") {
                const result = await api.getCollectionPage({
                    page, userId: new URLSearchParams(location.search).get("id"),
                    before: append ? feedPaging.cursor : null
                });
                batch = result.items;
                nextCursor = result.nextCursor;
                hasMore = result.hasMore;
            } else if (page === "post" && !requestedPostId) {
                batch = [];
            } else if (requestedPostId) {
                const requestedPost = await api.getPost(requestedPostId);
                batch = requestedPost ? [requestedPost] : [];
            } else if (discoveryFeed) {
                const result = await api.getFeedPage({
                    page: feedMode,
                    limit: 18,
                    before: append ? feedPaging.cursor : null
                });
                batch = result.items;
                nextCursor = result.nextCursor;
                hasMore = Boolean(result.hasMore && nextCursor);
            } else {
                const profileId = page === "profile" ? new URLSearchParams(location.search).get("id") : null;
                batch = await api.getFeed({ page, limit: 30, userId: profileId });
            }
            if (revision !== feedRevision) return posts; // Ignore a stale response after feed switching.
            const incoming = batch.filter(post => {
                const id = String(post.id);
                if (feedPaging.seen.has(id)) return false;
                feedPaging.seen.add(id);
                return true;
            });
            if (append) posts.push(...incoming);
            else posts = incoming;

            if (page === "profile") {
                feed.classList.add("profile-post-grid");
                feed.innerHTML = posts.length
                    ? posts.map(post => `<a class="profile-grid-item" href="../post/?id=${encodeURIComponent(post.id)}" aria-label="Open post by ${escapeHTML(post.name)}">${safeMediaURL(post.image) ? `<img src="${safeMediaURL(post.image)}" alt="${escapeHTML(post.text || "Post image")}" loading="lazy">` : `<div class="profile-grid-text">${escapeHTML(post.text || "Post")}</div>`}<span class="profile-grid-overlay">♡ ${Number(post.likes || 0)}　▢ ${Number(post.comments || 0)}</span></a>`).join("")
                    : `<section class="content-card empty-state"><div class="empty-icon">▣</div><h2>No posts yet</h2><p>There are no visible posts on this profile.</p></section>`;
            } else if (page === "post" && !posts.length) {
                feed.innerHTML = '<section class="content-card"><h2>Post unavailable</h2><p>This link may be incomplete, private or deleted.</p><a href="../dashboard/">Back to feed</a></section>';
            } else if (append) {
                // Append without rebuilding existing cards, avoiding scroll jumps and action flicker.
                if (incoming.length) feed.querySelector(".empty-state")?.remove();
                if (incoming.length) feed.insertAdjacentHTML("beforeend", incoming.map(renderPost).join(""));
            } else {
                feed.innerHTML = posts.length
                    ? posts.map(renderPost).join("")
                    : `<section class="content-card empty-state"><div class="empty-icon">▣</div><h2>Nothing here just yet</h2><p>${feedMode === "following" ? "Follow some people to see their posts here, or publish your own." : page === "bookmarks" ? "Posts you save will appear here." : "Be the first to share something with your community."}</p><a class="btn" href="../create-post/">Create a post</a></section>`;
            }
            if (page === "post" && posts.length) feed.querySelector("[data-comment]")?.click();
            if (pagedFeed) {
                // Explore grid reuses the first result set instead of issuing a duplicate query.
                if (!append && discoveryFeed) renderExplorePreview(incoming);
                const oldCursor = feedPaging.cursor;
                feedPaging.cursor = nextCursor;
                feedPaging.hasMore = hasMore && (!oldCursor || nextCursor?.id !== oldCursor.id);
            }
            return posts;
        } catch (error) {
            if (revision !== feedRevision) return posts;
            console.error("SociagramX feed load failed:", error);
            if (append) {
                feedPaging.hasMore = false;
                feed.insertAdjacentHTML("beforeend", `<section class="content-card"><p class="muted">More posts are temporarily unavailable.</p><button class="btn secondary small" data-retry-feed>Retry loading more</button></section>`);
            } else {
                feed.innerHTML = `<section class="content-card empty-state"><h2>Couldn't load posts</h2><p>${escapeHTML(error.message || "Check your Supabase configuration and Row Level Security policies.")}</p><button class="btn" data-retry-feed>Try again</button></section>`;
                if (page === "explore") {
                    const grid = document.querySelector(".grid-posts[data-live-explore-grid]");
                    if (grid) grid.innerHTML = '<p class="muted">Couldn’t load community posts.</p>';
                }
            }
            return posts;
        } finally {
            if (revision === feedRevision) {
                feedPaging.loading = false;
                if (feedPaging.sentinel) feedPaging.sentinel.textContent = "";
                updateFeedObserver();
            }
        }
    }

    async function loadCurrentProfile() {
        if (!document.querySelector(".main-column [data-current-name], .main-column [data-current-avatar]")) return;
        try {
            const user = await api.currentUser();
            const requestedProfileId = page === "profile" ? new URLSearchParams(location.search).get("id") : null;
            const viewedUserId = requestedProfileId || user.id;
            const profile = await api.getProfile(viewedUserId);
            const profileRoot = page === "profile" ? (document.querySelector(".main-column .content-card") || document) : (document.querySelector(".main-column .composer") || document);
            const isOwnProfile = viewedUserId === user.id;
            if (page === "profile" && !profile) {
                profileRoot.textContent = "This profile is unavailable.";
                return;
            }
            const name = profile?.full_name || profile?.username || (isOwnProfile && user.email?.split("@")[0]) || "SociagramX member";
            const handle = profile?.username || "member";
            const avatar = utils.safeMediaURL(profile?.avatar_url) || defaultAvatar;
            profileRoot.querySelectorAll("[data-current-name]").forEach(node => node.textContent = name);
            profileRoot.querySelectorAll("[data-current-handle]").forEach(node => node.textContent = "@" + handle);
            profileRoot.querySelectorAll("[data-current-bio]").forEach(node => node.textContent = profile?.bio || "");
            profileRoot.querySelectorAll("[data-current-avatar]:not(.composer [data-current-avatar])").forEach(node => { node.src = avatar; node.alt = name; });
            profileRoot.querySelectorAll("[data-current-posts]").forEach(node => node.textContent = Number(profile?.posts_count || 0).toLocaleString());
            profileRoot.querySelectorAll("[data-current-followers]").forEach(node => node.textContent = Number(profile?.followers_count || 0).toLocaleString());
            profileRoot.querySelectorAll("[data-current-following]").forEach(node => node.textContent = Number(profile?.following_count || 0).toLocaleString());
            profileRoot.querySelectorAll("[data-current-cover]").forEach(node => {
                if (utils.safeMediaURL(profile?.cover_url)) node.style.backgroundImage = `linear-gradient(90deg, rgba(20,18,36,.15), rgba(20,18,36,.05)), url("${utils.safeMediaURL(profile.cover_url).replace(/["\\]/g, "")}")`;
            });
            if (page === "profile") {
                const editLinks = profileRoot.querySelectorAll('a[href*="settings-profile"]');
                editLinks.forEach(link => { link.hidden = !isOwnProfile; });
                const heading = document.querySelector(".main-column .page-heading h1");
                if (heading) heading.textContent = isOwnProfile ? "Your profile" : `${name}'s profile`;
                if (!isOwnProfile && heading && !document.querySelector("[data-block-profile]")) {
                    const summary = profileRoot.querySelector(".profile-summary");
                    const follow = document.createElement("button");
                    follow.type = "button";
                    follow.className = "btn small";
                    follow.dataset.followUser = viewedUserId;
                    follow.textContent = "Follow";
                    const message = document.createElement("a");
                    message.className = "btn secondary small";
                    message.href = "../messages/?to=" + encodeURIComponent(viewedUserId);
                    message.textContent = "Message";
                    summary?.append(follow, message);
                    void hydrateFollowButtons(profileRoot);
                    // The relationship management pages act on the signed-in account.
                    profileRoot.querySelectorAll(".profile-stats a").forEach(link => link.removeAttribute("href"));
                    profileRoot.querySelectorAll(".profile-tabs a[href]").forEach(link => link.hidden = true);
                    const subtitle = document.querySelector(".main-column .subheading");
                    if (subtitle) subtitle.textContent = profile.is_private ? "Private account" : "Community profile";
                    const block = document.createElement("button");
                    block.type = "button";
                    block.className = "btn secondary small";
                    block.dataset.blockProfile = viewedUserId;
                    block.textContent = "Block account";
                    block.addEventListener("click", async () => {
                        if (!confirm(`Block @${handle}? This hides their content and stops you interacting with them.`)) return;
                        block.disabled = true;
                        try { await api.blockAccount(viewedUserId); notify("Account blocked"); location.href = "../settings-privacy/"; }
                        catch (error) { notify(error.message || "Could not block account.", "error"); block.disabled = false; }
                    });
                    heading.parentNode?.append(block);
                    const report = document.createElement("a");
                    report.className = "btn secondary small";
                    report.href = `../report/?user=${encodeURIComponent(viewedUserId)}`;
                    report.textContent = "Report account";
                    heading.parentNode?.append(report);
                }
            }
            const prompt = document.querySelector(".composer-prompt");
            if (prompt && isOwnProfile) prompt.textContent = `What’s on your mind, ${name.split(" ")[0]}?`;
        } catch (error) {
            console.error("Could not load signed-in profile:", error);
            if (page === "profile") {
                const target = document.querySelector(".main-column .profile-summary")?.closest(".content-card");
                if (target) {
                    const retry = document.createElement("button");
                    retry.className = "btn secondary small";
                    retry.textContent = "Retry profile";
                    retry.onclick = () => location.reload();
                    target.replaceChildren("Profile unavailable. ", retry);
                }
            }
        }
    }

    async function loadDashboardStories() {
        const row = document.querySelector(".story-row");
        if (!row || page !== "dashboard") return;
        try {
            const stories = await api.getStories({ limit: 30 });
            const uniqueUsers = new Map();
            stories.forEach(story => {
                const profile = story.profiles || {};
                if (!uniqueUsers.has(story.user_id)) uniqueUsers.set(story.user_id, { story, profile });
            });
            const addStory = row.querySelector(".story.add")?.outerHTML || '<a class="story add" href="../create-story/"><div class="story-ring add">＋</div>Your story</a>';
            const storyLinks = [...uniqueUsers.values()].map(({ story, profile }) => {
                const name = profile.full_name || profile.username || "Member";
                const avatar = utils.safeMediaURL(profile.avatar_url) || defaultAvatar;
                return `<a class="story" href="../stories/?id=${encodeURIComponent(story.id)}" title="${story.viewed ? "Viewed" : "View"} ${escapeHTML(name)}'s story"><div class="story-ring ${story.viewed ? "is-viewed" : ""}"><img alt="${escapeHTML(name)}" src="${safeMediaURL(avatar) || defaultAvatar}" loading="lazy"></div>${escapeHTML(name.split(" ")[0])}</a>`;
            }).join("");
            row.innerHTML = addStory + (storyLinks || '<span class="muted tiny" data-stories-empty>No active stories yet.</span>');
        } catch (error) {
            console.error("SociagramX stories could not load:", error);
            row.querySelector("[data-stories-loading]")?.replaceWith(Object.assign(document.createElement("span"), { className: "muted tiny", textContent: "Stories are temporarily unavailable." }));
        }
    }

    async function hydrateFollowButtons(root = document) {
        const buttons = [...root.querySelectorAll("[data-follow-user]")];
        if (!buttons.length || !api?.getFollowStatuses) return;
        const ids = [...new Set(buttons.map(button => button.dataset.followUser).filter(Boolean))];
        try {
            const versions = new Map(buttons.map(b => [b, b.dataset.changeVersion]));
            const statuses = await api.getFollowStatuses(ids);
            buttons.forEach(button => {
                if (button.disabled || button.dataset.changeVersion !== versions.get(button)) return;
                const status = statuses[button.dataset.followUser];
                const following = Boolean(status);
                button.textContent = !following ? "Follow" : status === "pending" ? "Requested" : "Following";
                button.setAttribute("aria-pressed", String(following));
                button.dataset.followState = !following ? "not-following" : status === "pending" ? "pending" : "following";
                button.classList.toggle("is-following", following && status !== "pending");
                button.classList.toggle("is-pending", following && status === "pending");
            });
        } catch (error) {
            // Keep the default Follow state visible if the status lookup is blocked;
            // clicking still goes through the authoritative toggleFollow request.
            console.warn("Follow status could not be restored from Supabase:", error);
        }
    }

    function syncFollowButtons(userId, result) {
        const following = typeof result === "object" && result !== null
            ? Boolean(result.following)
            : Boolean(result);
        const status = typeof result === "object" && result !== null ? result.status : null;
        document.querySelectorAll("[data-follow-user]").forEach(button => {
            if (button.dataset.followUser !== String(userId)) return;
            button.dataset.changeVersion = String(Number(button.dataset.changeVersion || 0) + 1);
            button.textContent = !following ? "Follow" : status === "pending" ? "Requested" : "Following";
            button.setAttribute("aria-pressed", String(following));
            button.dataset.followState = !following ? "not-following" : status === "pending" ? "pending" : "following";
            button.classList.toggle("is-following", following && status !== "pending");
            button.classList.toggle("is-pending", following && status === "pending");
        });
    }

    // Listen to actual completed database writes (not speculative success).
    // The same follow state can appear in search results and the right panel.
    window.addEventListener("sgx:data-change", event => {
        const detail = event.detail || {};
        if (detail.kind === "follow" && detail.userId) syncFollowButtons(detail.userId,
            detail.following ? { following: true, status: detail.status } : false);
        if (detail.kind === "like" && detail.postId) syncPostInteraction({ postId: detail.postId, liked: detail.liked });
        if (detail.kind === "bookmark" && detail.postId) syncPostInteraction({ postId: detail.postId, saved: detail.saved });
    });

    // Use the same feed container and button styling; no changes to the dashboard HTML/CSS.
    if (page === "dashboard" && feed) {
        const toolbar = document.createElement("div");
        toolbar.className = "section-top";
        toolbar.setAttribute("aria-label", "Home feed view");
        toolbar.innerHTML = '<div class="sx-feed-tabs"><button class="btn small" type="button" data-home-feed="dashboard" aria-pressed="true">For you</button><button class="btn secondary small" type="button" data-home-feed="following" aria-pressed="false">Following</button></div>';
        feed.before(toolbar);
        toolbar.addEventListener("click", async event => {
            const button = event.target.closest("[data-home-feed]");
            if (!button || feedMode === button.dataset.homeFeed) return;
            feedMode = button.dataset.homeFeed;
            button.parentElement.classList.toggle("show-following", feedMode === "following");
            feedRevision++;
            // A previous request may still be running; invalidate it before the new one.
            feedPaging.loading = false;
            feedPaging.observer?.disconnect();
            toolbar.querySelectorAll("[data-home-feed]").forEach(item => {
                const active = item.dataset.homeFeed === feedMode;
                item.classList.toggle("secondary", !active);
                item.setAttribute("aria-pressed", String(active));
            });
            await loadPosts();
        });
    }

    // Independent page sections load concurrently; none can delay the first feed render.
    void Promise.allSettled([
        loadCurrentProfile(),
        loadDashboardStories(),
        loadPosts()
    ]);

    document.addEventListener("keydown", event => {
        if (event.key !== "Escape") return;
        const menu = document.querySelector(".post-options[open]");
        if (menu) {
            menu.open = false;
            menu.querySelector("summary").focus();
        }
    });
    document.addEventListener("click", async event => {
        const button = event.target.closest("button");
        document.querySelectorAll(".post-options[open]").forEach(menu => {
            if (!menu.contains(event.target) || button) menu.open = false;
        });
        if (!button || button.disabled || button.matches("[data-photo-open], .photo-frame button")) return;

        if (button.matches("[data-older-comments]")) {
            button.disabled = true;
            try { await showComments(button.parentElement, true); }
            catch { notify("Couldn’t load earlier comments. Try again.", "error"); }
            finally { button.disabled = false; }
            return;
        }
        if (button.matches("[data-cancel-reply]")) {
            const form = button.closest("form");
            delete form.dataset.parentId;
            form.elements.comment.placeholder = "Write a comment…";
            button.closest(".reply-context").remove();
            form.elements.comment.focus();
            return;
        }
        // Comment replies work for posts and reels and use the existing comments.parent_id.
        if (button.matches("[data-reply-comment]")) {
            const form = button.closest("[data-post], [data-reel]")?.querySelector("[data-comment-form], [data-reel-comment-form]");
            const field = form?.elements.comment;
            if (field) {
                form.dataset.parentId = button.dataset.replyComment;
                form.querySelector(".reply-context")?.remove();
                const context = document.createElement("div");
                context.className = "reply-context muted tiny";
                context.innerHTML = `<span>Replying to ${escapeHTML(button.dataset.replyName || "a comment")}</span>
                    <button type="button" class="btn small secondary" data-cancel-reply>Cancel reply</button>`;
                form.prepend(context);
                field.placeholder = `Reply to ${button.dataset.replyName || 'comment'}…`;
                field.focus();
            }
            return;
        }
        if (button.matches("[data-delete-comment]")) {
            const id = button.dataset.deleteComment;
            if (!confirm("Delete your comment?")) return;
            button.disabled = true;
            try {
                await api.deleteComment(id);
                const parent = button.closest("[data-post], [data-reel]");
                const reelId = parent?.dataset.reel;
                const postId = parent?.dataset.post;
                const container = parent?.querySelector("[data-comments-list], [data-reel-comments-list]");
                if (container) {
                    try {
                        await showComments(container);
                    } catch {
                        container.textContent = "Comment deleted. Reopen comments to refresh.";
                    }
                }
                const replyForm = parent.querySelector("form");
                if (replyForm?.dataset.parentId === id) replyForm.querySelector("[data-cancel-reply]")?.click();
                if (reelId) {
                    const count = parent.querySelector("[data-reel-comment] span");
                    if (count) count.textContent = String(Math.max(0, Number(count.textContent) - 1));
                }
                if (postId) {
                    const post = posts.find(row => row.id === postId);
                    if (post) {
                        post.comments = Math.max(0, Number(post.comments || 0) - 1);
                        const span = parent.querySelector("[data-comment] span");
                        if (span) span.textContent = String(post.comments);
                    }
                }
                notify("Comment deleted");
            } catch (error) { notify(error.message || "Couldn't delete comment.", "error"); }
            finally { button.disabled = false; }
            return;
        }
        if (button.matches("[data-theme], [data-theme-switch]")) {
            setTheme(!document.body.classList.contains("dark"));
            return;
        }
        if (button.matches("[data-retry-feed]")) {
            if (feedPaging.cursor) {
                feedPaging.hasMore = true;
                button.closest("section")?.remove();
                await loadPosts({ append: true });
            } else await loadPosts();
            return;
        }
        if (button.matches("[data-load-more-posts]")) {
            await loadPosts({ append: true });
            return;
        }
        if (button.matches("[data-sign-out]")) {
            try { await api.signOut(); } catch (error) { notify(error.message); }
            return;
        }
        if (button.matches("[data-follow-user]")) {
            button.disabled = true;
            try {
                const targetUserId = button.dataset.followUser;
                const expected = {following:"accepted", pending:"pending"}[button.dataset.followState] || null;
                const result = await api.toggleFollow(targetUserId, expected);
                syncFollowButtons(targetUserId, result);
                if (result?.changedElsewhere) {
                    notify("Follow status refreshed. No changes made.");
                } else if (result && typeof result === "object" && result.status === "pending") {
                    notify("Follow request sent.");
                } else if (result === false) {
                    notify(expected === "pending" ? "Follow request cancelled." : "You unfollowed this account.");
                } else {
                    notify("You are now following this account.");
                }
            } catch (error) { notify(error.message || "Couldn't update follow status."); }
            finally { button.disabled = false; }
            return;
        }

        const postElement = button.closest("[data-post]");
        if (!postElement) return;
        const postId = postElement.dataset.post;
        const post = posts.find(item => String(item.id) === String(postId));
        if (!post) return;

        button.disabled = true;
        try {
            if (button.matches("[data-like]")) {
                const liked = await api.toggleLike({ postId });
                window.SXDiscovery.record(signedInUserId, "like", postId, post.text, liked);
                syncPostInteraction({ postId, liked });
                if (liked) window.dispatchEvent(new CustomEvent("sgx:liked", { detail: postElement }));
            } else if (button.matches("[data-save]")) {
                const saved = await api.toggleBookmark(postId);
                if (page === "bookmarks" && !saved) {
                    posts = posts.filter(item => String(item.id) !== postId);
                    postElement.remove();
                    if (!posts.length && !feedPaging.hasMore) feed.textContent = "No saved posts.";
                }
                window.SXDiscovery.record(signedInUserId, "save", postId, post.text, saved);
                syncPostInteraction({ postId, saved });
                notify(saved ? "Post saved" : "Removed from saved posts");
            } else if (button.matches("[data-edit-post]")) {
                const caption = window.prompt("Edit post caption:", post.text || "");
                if (caption === null) return;
                const updated = await api.editPost(postId, caption);
                post.text = updated.content || "";
                const captionNode = postElement.querySelector(".post-caption");
                if (captionNode) {
                    captionNode.innerHTML = linkCaption(post.text);
                    if (!post.text) captionNode.remove();
                }
                else if (post.text) postElement.querySelector(".post-head")?.insertAdjacentHTML("afterend", `<p class="post-caption">${linkCaption(post.text)}</p>`);
                notify("Post updated");
            } else if (button.matches("[data-delete-post]")) {
                if (!window.confirm("Delete this post permanently?")) return;
                await api.deletePost(postId);
                posts = posts.filter(item => String(item.id) !== postId);
                document.querySelectorAll(`[data-post="${postId}"]`).forEach(node => node.remove());
                notify("Post deleted");
            } else if (button.matches("[data-repost]")) {
                const reposted = await api.toggleRepost(postId);
                post.reposted = reposted;
                post.reposts = Math.max(0, Number(post.reposts || 0) + (reposted ? 1 : -1));
                button.classList.toggle("reposted", reposted);
                button.setAttribute("aria-pressed", String(reposted));
                const count = button.querySelector("span");
                if (count) count.textContent = String(post.reposts);
                notify(reposted ? "Post reposted" : "Repost removed");
            } else if (button.matches("[data-not-interested]")) {
                await api.dismissContent(postId);
                posts = posts.filter(row => row.id !== postId);
                postElement.remove();
                notify("Hidden from recommendations on this device");
            } else if (button.matches("[data-see-less-author]")) {
                await api.dismissAuthor(post.userId);
                posts = posts.filter(row => row.userId !== post.userId);
                document.querySelectorAll("[data-post]").forEach(element => {
                    if (!posts.some(item => String(item.id) === element.dataset.post)) element.remove();
                });
                notify("This account is hidden from your recommendations on this browser.");
            } else if (button.matches("[data-share-dm]")) {
                await shareViaDirectMessage(new URL(`../post/?id=${encodeURIComponent(postId)}`, location.href).href);
            } else if (button.matches("[data-share]")) {
                const url = new URL(`../post/?id=${encodeURIComponent(postId)}`, location.href).href;
                if (navigator.share) await navigator.share({ title: "SociagramX", text: post.text, url });
                else if (navigator.clipboard) {
                    await navigator.clipboard.writeText(url);
                    notify("Post link copied");
                } else notify(url);
            } else if (button.matches("[data-comment]")) {
                const panel = postElement.querySelector("[data-comments-panel]");
                if (panel) {
                    panel.hidden = !panel.hidden;
                    if (!panel.hidden) {
                        const list = panel.querySelector("[data-comments-list]");
                        list.innerHTML = '<p class="muted tiny">Loading comments…</p>';
                        try {
                            await showComments(list);
                        } catch (error) { list.innerHTML = `<p>${escapeHTML(error.message || "Couldn't load comments.")}</p>`; }
                    }
                }
            }
        } catch (error) {
            console.error("SociagramX post action failed:", error);
            notify(error.message || "That action failed. Please try again.");
        } finally {
            button.disabled = false;
        }
    });

    document.addEventListener("submit", async event => {
        const form = event.target.closest("[data-comment-form]");
        if (!form) return;
        event.preventDefault();
        const article = form.closest("[data-post]");
        const textarea = form.elements.comment;
        const content = textarea?.value.trim() || "";
        if (!article || !content) return;
        const submit = form.querySelector('button[type="submit"]');
        if (submit?.disabled) return;
        if (submit) submit.disabled = true;
        try {
            await api.addComment({ postId: article.dataset.post, content, parentId: form.dataset.parentId || null });
            if (textarea?.value.trim() === content) textarea.value = "";
            textarea.placeholder = "Write a thoughtful reply…";
            delete form.dataset.parentId;
            form.querySelector(".reply-context")?.remove();
            const list = form.parentElement.querySelector("[data-comments-list]");
            try {
                await showComments(list);
            } catch {
                list.textContent = "Comment published. Reopen comments to refresh the list.";
            }
            const post = posts.find(item => String(item.id) === article.dataset.post);
            if (post) post.comments = Number(post.comments || 0) + 1;
            const count = article.querySelector("[data-comment] span");
            if (count && post) count.textContent = String(post.comments);
            notify("Comment added");
        } catch (error) { notify(error.message || "Couldn't add comment."); }
        finally { if (submit) submit.disabled = false; }
    });

    const search = document.getElementById("global-search");
    search?.addEventListener("keydown", event => {
        if (event.key === "Enter" && search.value.trim()) {
            location.href = `../search/?q=${encodeURIComponent(search.value.trim())}`;
        }
    });

    document.querySelectorAll("[data-demo-form]").forEach(form => {
        if (["settings-profile", "report", "create-reel", "create-story", "create-post"].includes(page)) return;
        form.addEventListener("submit", event => {
            event.preventDefault();
            notify("This control is not connected to a supported Supabase field yet. No changes were saved.", "error");
        });
    });

    window.addEventListener("pagehide", () => feedPaging.observer?.disconnect(), { once: true });

    try { setTheme(localStorage.getItem("sx-dark") === "1"); } catch {}
    document.querySelector("[data-theme-switch]")?.addEventListener("change", event => setTheme(event.target.checked));

    function prepareMediaPreview(form, kind) {
        const input = form?.querySelector('input[type="file"]');
        if (!input) return;
        const preview = document.createElement("div");
        preview.setAttribute("aria-live", "polite");
        preview.className = "muted tiny media-preview";
        input.closest(".form-field")?.append(preview);
        let blobURL = null;
        const clear = () => { if (blobURL) URL.revokeObjectURL(blobURL); blobURL = null; preview.replaceChildren(); };
        input.addEventListener("change", () => {
            clear();
            const file = input.files?.[0];
            if (!file) return;
            try {
                const info = utils.validateUpload(file, kind);
                const label = document.createElement("p");
                label.textContent = `${file.name} · ${info.sizeMb} MB · Ready to upload`;
                preview.append(label);
                blobURL = URL.createObjectURL(file);
                const media = document.createElement(info.video ? "video" : "img");
                media.src = blobURL;
                media.style.maxWidth = "min(100%, 360px)";
                media.style.maxHeight = "220px";
                media.style.borderRadius = "12px";
                if (info.video) { media.controls = true; media.preload = "metadata"; }
                else media.alt = "Selected media preview";
                preview.append(media);
            } catch (error) {
                input.value = "";
                const message = document.createElement("p");
                message.textContent = error.message;
                message.setAttribute("role", "alert");
                preview.append(message);
            }
        });
        window.addEventListener("pagehide", clear, { once: true });
    }

    if (page === "create-post") {
        const form = document.getElementById("create-post-form");
        prepareMediaPreview(form, "post");
        const editor = form?.elements.content;
        const draftKey = "sx-post-draft:" + signedInUserId;
        const clearDraft = () => { try { sessionStorage.removeItem(draftKey); } catch {} };
        if (editor && signedInUserId) {
            const hint = document.createElement("small");
            hint.className = "muted";
            editor.after(hint);
            try { editor.value = editor.value || sessionStorage.getItem(draftKey) || ""; } catch {}
            const saveDraft = () => {
                hint.textContent = editor.value.length + " / 2000";
                try {
                    if (editor.value) {
                        sessionStorage.setItem(draftKey, editor.value);
                        hint.textContent += " · Text saved in this tab. Reselect media after leaving.";
                    } else clearDraft();
                } catch { hint.textContent += " · Draft storage unavailable"; }
            };
            editor.addEventListener("input", saveDraft);
            saveDraft();
            window.socioSupabase.auth.onAuthStateChange(event => {
                if (event === "SIGNED_OUT") clearDraft();
            });
        }
        const status = document.createElement("p");
        status.className = "muted tiny";
        status.setAttribute("role", "status");
        form?.append(status);
        form?.addEventListener("submit", async event => {
            event.preventDefault();
            const submit = form.querySelector('[type="submit"], button:not([type])');
            if (submit?.disabled) return;
            if (submit) { submit.disabled = true; submit.dataset.label = submit.textContent; submit.textContent = "Publishing…"; }
            status.textContent = "Uploading media and publishing…";
            try {
                const content = form.elements.content?.value.trim() || "";
                const file = form.elements.media?.files?.[0] || null;
                if (file) utils.validateUpload(file, "post");
                const result = await api.createPost({ content, file });
                if (editor?.value.trim() === content) clearDraft();
                if (result.hashtagWarning) notify(result.hashtagWarning, "error");
                else notify("Post published");
                location.href = `../post/?id=${encodeURIComponent(result.id)}`;
            } catch (error) {
                console.error("SociagramX post creation failed:", error);
                notify(error.message || "Couldn't publish your post.");
            } finally {
                status.textContent = "";
                if (submit) { submit.disabled = false; submit.textContent = submit.dataset.label || "Publish post"; }
            }
        });
    }

    if (page === "create-story") {
        const form = document.querySelector(".main-column form");
        prepareMediaPreview(form, "story");
        form?.addEventListener("submit", async event => {
            const fileInput = form.querySelector('input[type="file"]');
            event.preventDefault();
            if (!fileInput || form.querySelector("button")?.disabled) return;
            try {
                const submit = form.querySelector('button[type="submit"], button:not([type])');
                if (submit) submit.disabled = true;
                try {
                    utils.validateUpload(fileInput.files?.[0], "story");
                    const source = fileInput.files[0];
                    const prepared = await window.SgxStoryPhoto.prepare(source);
                    if (source !== fileInput.files[0]) throw new Error("Photo changed. Review it before publishing.");
                    const created = await api.createStory(prepared);
                    notify("Story published");
                    location.href = `../stories/?id=${encodeURIComponent(created.id)}`;
                } finally { if (submit) submit.disabled = false; }
            } catch (error) {
                notify(error.message || "Couldn't publish your story.");
            }
        });
    }


    if (page === "stories") {
        const card = document.querySelector(".main-column .content-card");
        if (card) {
            card.innerHTML = '<p class="muted">Loading active stories…</p>';
            try {
                const stories = await api.getStories({ limit: 50 });
                const linkedStoryId = new URLSearchParams(location.search).get("id");
                if (linkedStoryId && !stories.some(story => story.id === linkedStoryId)) {
                    const linked = await api.getStories({ storyId:linkedStoryId, limit:1 }).catch(() => []);
                    if (linked[0]?.id === linkedStoryId) stories.unshift(linked[0]);
                }
                card.innerHTML = stories.length
                    ? `<div class="story-row" style="flex-wrap:wrap">${stories.map(story => {
                        const profile = story.profiles || {};
                        const name = profile.full_name || profile.username || "Member";
                        const media = safeMediaURL(story.media_url);
                        return `<a class="story" href="../stories/?id=${encodeURIComponent(story.id)}" data-story-id="${escapeHTML(story.id)}"><div class="story-ring ${story.viewed ? "is-viewed" : ""}"><img alt="" src="${safeMediaURL(profile.avatar_url) || defaultAvatar}"></div>${escapeHTML(name)}</a>`;
                    }).join("")}</div><div class="story-viewer" id="story-viewer" hidden></div><p class="muted tiny">Stories expire automatically after 24 hours.</p><a class="btn" href="../create-story/">＋ Create a story</a>`
                    : '<div class="empty-state"><h2>No active stories</h2><p>Share a moment that stays up for 24 hours.</p><a class="btn" href="../create-story/">＋ Create a story</a></div>';
                const storyLinks = [...card.querySelectorAll("[data-story-id]")];
                const viewer = card.querySelector("#story-viewer");
                let activeIndex = -1;
                const automatic = api.preference(signedInUserId, "advance") && !window.sxStudio.reduced();
                let expiryTimer;
                let release = () => {};
                function clearAdvance() {
                    clearTimeout(expiryTimer);
                    release();
                    release = () => {};
                }
                function bindPlayback(index) {
                    const video = viewer.querySelector("video");
                    const image = viewer.querySelector("img");
                    const meter = viewer.querySelector(".sx-timeline i");
                    const toggle = viewer.querySelector("[data-story-pause]");
                    const duration = 6500;
                    let left = duration;
                    let started = 0;
                    let timer;
                    let ready = false;
                    let paused = false;
                    let resumeVideo = false;
                    let live = true;
                    const story = stories[index];
                    let recording = false;
                    const recordView = () => {
                        if (!live || recording || document.hidden || story.viewed ||
                            (video ? video.paused || video.readyState < 2 : !image.naturalWidth)) return;
                        recording = true;
                        api.markStoryViewed(story.id).then(() => {
                            story.viewed = true;
                            storyLinks[index]?.querySelector(".story-ring")?.classList.add("is-viewed");
                        }).catch(() => { recording = false; });
                    };
                    (video || image).addEventListener(video ? "playing" : "load", recordView);
                    if (image?.complete) recordView();
                    const update = () => {
                        if (!live || !automatic || video) return;
                        if (timer != null) {
                            clearTimeout(timer);
                            timer = null;
                            left = Math.max(0, left - (performance.now() - started));
                        }
                        meter.style.transition = "none";
                        meter.style.transform = `scaleX(${1 - left / duration})`;
                        toggle.textContent = paused ? "Resume" : "Pause";
                        if (paused || document.hidden || !ready) return;
                        started = performance.now();
                        meter.getBoundingClientRect();
                        meter.style.transition = `transform ${left}ms linear`;
                        meter.style.transform = "scaleX(1)";
                        timer = setTimeout(() => openStory(index + 1), left);
                    };
                    const failed = () => {
                        if (!live) return;
                        clearTimeout(timer);
                        if (toggle) toggle.hidden = true;
                        meter.parentElement.hidden = true;
                        const retry = document.createElement("button");
                        retry.type = "button";
                        retry.className = "btn secondary small";
                        retry.textContent = "Story unavailable · Retry";
                        retry.onclick = () => openStory(index);
                        viewer.querySelector(".sx-stage").replaceChildren(retry);
                    };
                    (video || image).addEventListener("error", failed, {once:true});
                    if (video) {
                        video.ontimeupdate = () => {
                            if (video.duration > 0) meter.style.transform = `scaleX(${video.currentTime / video.duration})`;
                        };
                        video.onended = () => { if (live && automatic) openStory(index + 1); };
                        if (!window.sxStudio.reduced() && !document.hidden) video.play().catch(() => {});
                    } else if (automatic) {
                        toggle.onclick = () => { paused = !paused; update(); };
                        image.onload = () => { ready = true; update(); };
                        if (image.complete && image.naturalWidth) image.onload();
                    }
                    function visibility() {
                        recordView();
                        if (!video) return update();
                        if (document.hidden) {
                            resumeVideo = !video.paused;
                            video.pause();
                        } else if (resumeVideo) video.play().catch(() => {});
                    }
                    document.addEventListener("visibilitychange", visibility);
                    release = () => {
                        live = false;
                        clearTimeout(timer);
                        video?.pause();
                        document.removeEventListener("visibilitychange", visibility);
                    };
                }
                const closeStory = () => {
                    clearAdvance();
                    storyLinks[activeIndex]?.focus({preventScroll:true});
                    activeIndex = -1;
                    if (viewer) { viewer.hidden = true; viewer.replaceChildren(); }
                };
                const openStory = index => {
                    if (!viewer || index < 0 || index >= stories.length) { closeStory(); return; }
                    clearAdvance();
                    activeIndex = index;
                    const story = stories[index];
                    const remaining = Date.parse(story.expires_at) - Date.now();
                    if (remaining <= 0) {
                        closeStory();
                        notify("This story has expired.");
                        return;
                    }
                    if (Number.isFinite(remaining) && remaining <= 2147483647) expiryTimer = setTimeout(() => {
                        closeStory();
                        notify("This story has expired.");
                    }, remaining);
                    const safe = safeMediaURL(story.media_url);
                    viewer.hidden = false;
                    if (!safe) {
                        viewer.innerHTML = '<p class="muted">Story media is unavailable.</p><button class="btn secondary small" data-close-story>Close</button>';
                    } else {
                        const isVideo = /\.(mp4|webm)(\?|$)/i.test(story.media_url || "");
                        viewer.innerHTML = `<div class="section-top"><strong>Story ${index + 1} of ${stories.length}</strong>
                            ${automatic && !isVideo ? '<button class="btn secondary small" type="button" data-story-pause>Pause</button>' : ''}
                            <button class="btn secondary small" type="button" data-close-story>Close</button></div>
                            <div class="sx-timeline" ${automatic || isVideo ? "" : "hidden"} aria-hidden="true"><i></i></div>
                            <div class="sx-stage">${isVideo
                                ? `<video controls playsinline preload="metadata" style="max-width:100%;max-height:65vh" src="${safe}"></video>`
                                : `<img alt="Story ${index + 1}" style="max-width:100%;max-height:65vh" src="${safe}">`}</div>
                            <div class="section-top"><button class="btn secondary small" type="button" data-story-prev ${index === 0 ? "disabled" : ""}>Previous</button>
                            <button class="btn secondary small" type="button" data-story-next>${index === stories.length - 1 ? "Finish" : "Next"}</button></div>`;
                        bindPlayback(index);
                    }
                    viewer.querySelector("[data-close-story]")?.focus({preventScroll:true});
                    viewer.scrollIntoView({block:"nearest", behavior:window.sxStudio.reduced() ? "instant" : "smooth"});
                    if (story.user_id === signedInUserId) {
                        const remove = document.createElement("button");
                        remove.className = "btn secondary small";
                        remove.type = "button";
                        remove.textContent = "Delete story";
                        remove.addEventListener("click", async () => {
                            if (!confirm("Delete your story?")) return;
                            remove.disabled = true;
                            try { await api.deleteStory(story.id); location.reload(); }
                            catch (error) { notify(error.message || "Story deletion failed.", "error"); remove.disabled = false; }
                        });
                        viewer.append(remove);
                    }
                    window.SXMedia.story(viewer, story, signedInUserId, api, notify);
                };
                storyLinks.forEach((link, index) => link.addEventListener("click", event => {
                    event.preventDefault();
                    openStory(index);
                }));
                viewer?.addEventListener("click", event => {
                    if (event.target.closest("[data-close-story]")) closeStory();
                    if (event.target.closest("[data-story-prev]")) openStory(activeIndex - 1);
                    if (event.target.closest("[data-story-next]")) openStory(activeIndex + 1);
                });
                const onStoryKey = event => {
                    if (!viewer || viewer.hidden || event.target.closest("video,input,textarea,select")) return;
                    if (event.key === "Escape") closeStory();
                    else if (event.key === "ArrowLeft" && activeIndex > 0) openStory(activeIndex - 1);
                    else if (event.key === "ArrowRight") openStory(activeIndex + 1);
                };
                let swipe;
                viewer?.addEventListener("touchstart", event => {
                    const touch = event.touches[0];
                    const stage = event.target.closest(".sx-stage");
                    swipe = stage && event.touches.length === 1 &&
                        (!event.target.matches("video") || touch.clientY < event.target.getBoundingClientRect().bottom - 54)
                        ? { x:touch.clientX, y:touch.clientY, index:activeIndex } : null;
                }, {passive:true});
                viewer?.addEventListener("touchend", event => {
                    if (!swipe || swipe.index !== activeIndex) return;
                    const dx = event.changedTouches[0].clientX - swipe.x;
                    const dy = event.changedTouches[0].clientY - swipe.y;
                    swipe = null;
                    if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.6) return;
                    if (dx < 0 || activeIndex > 0) openStory(activeIndex + (dx < 0 ? 1 : -1));
                }, {passive:true});
                viewer?.addEventListener("touchcancel", () => { swipe = null; });
                document.addEventListener("keydown", onStoryKey);
                window.addEventListener("pagehide", () => {
                    closeStory();
                    document.removeEventListener("keydown", onStoryKey);
                }, { once: true });
                const linkedIndex = stories.findIndex(story => String(story.id) === linkedStoryId);
                if (linkedIndex >= 0) openStory(linkedIndex);
                else if (linkedStoryId) card.insertAdjacentHTML("afterbegin",
                    '<p role="status">This story has expired or is unavailable.</p>');
            } catch (error) {
                card.innerHTML = `<p>Couldn't load stories: ${escapeHTML(error.message)}</p>`;
            }
        }
    }

    if (page === "create-reel") {
        const form = document.querySelector("form[data-demo-form]");
        prepareMediaPreview(form, "reel");
        form?.addEventListener("submit", async event => {
            event.preventDefault();
            const file = form.querySelector('input[type="file"]')?.files?.[0];
            const caption = form.querySelector("textarea")?.value || "";
            const submit = form.querySelector('button[type="submit"], button:not([type])');
            if (submit?.disabled) return;
            if (submit) submit.disabled = true;
            try {
                utils.validateUpload(file, "reel");
                const created = await api.createReel({ file, caption });
                notify("Reel published");
                location.href = `../reels/?id=${encodeURIComponent(created.id)}`;
            } catch (error) { notify(error.message || "Couldn't publish reel."); }
            finally { if (submit) submit.disabled = false; }
        });
    }

    if (page === "reels") {
        const main = document.querySelector(".main-column");
        const initialStatus = main?.querySelector("[data-live-reels-status]");
        let reelCursor = null;
        let reelHasMore = false;
        let reelLoading = false;
        let reelObserver = null;
        window.SXMedia.reels(main);
        const loadedReels = new Map();
        const reelIds = new Set();
        const videoObserver = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(entries => {
            entries.forEach(entry => {
                const video = entry.target;
                if (!entry.isIntersecting) {
                    video.pause();
                    // Preserve a nearby video's metadata, not the entire feed.
                    if (video.preload === "auto") video.preload = "metadata";
                    return;
                }
                video.preload = "metadata";
                const next = video.closest("[data-reel]")?.nextElementSibling?.querySelector("video");
                if (next && next.preload === "none") next.preload = "metadata";
            });
        }, { threshold: 0.15, rootMargin: "180px 0px" });
        // Phase 25: user-controlled playback; never let multiple Reels play at once.
        const onReelPlay = event => {
            if (!event.target.matches?.('[data-reel] video')) return;
            main?.querySelectorAll('[data-reel] video').forEach(video => {
                if (video !== event.target && !video.paused) video.pause();
            });
        };
        const pauseReelsWhenHidden = () => {
            if (document.visibilityState === 'hidden') main?.querySelectorAll('[data-reel] video').forEach(video => video.pause());
        };
        main?.addEventListener('play', onReelPlay, true);
        document.addEventListener('visibilitychange', pauseReelsWhenHidden);

        function showReelEnd() {
            if (!reelIds.size && !reelSentinel) {
                main.insertAdjacentHTML("beforeend", '<section class="content-card empty-state"><h2>No more reels</h2><a class="btn" href="../create-reel/">Create a reel</a></section>');
            }
        }

        function renderReel(reel) {
            const profile = reel.profiles || {};
            return `<article class="reel-frame" data-reel="${escapeHTML(reel.id)}">${safeMediaURL(reel.video_url) ? `<video controls playsinline preload="none" src="${safeMediaURL(reel.video_url)}" poster="${safeMediaURL(reel.thumbnail_url)}" style="width:100%;max-height:75vh;object-fit:contain"></video>` : '<p class="muted">Reel media is unavailable.</p>'}<div class="reel-overlay"><b>@${escapeHTML(profile.username || "member")}</b><p>${escapeHTML(reel.caption || "")}</p></div><div class="reel-controls"><button data-reel-like class="${reel.liked ? "liked" : ""}" aria-pressed="${Boolean(reel.liked)}" aria-label="Like reel">${window.sxStudio.icon('like')} <span>${Number(reel.likes_count || 0)}</span></button><button data-reel-comment aria-label="Comment on reel">${window.sxStudio.icon('comment')} <span>${Number(reel.comments_count || 0)}</span></button><button data-reel-share aria-label="Share reel">↗</button><button data-reel-send-dm aria-label="Send reel by message">DM</button><button data-reel-hide aria-label="Not interested in this reel">×</button>${reel.user_id === signedInUserId ? '<button data-reel-delete aria-label="Delete your reel">Delete</button>' : ''}</div><section data-reel-comments-panel class="post-comments" hidden style="position:absolute;inset:12% 0 0;z-index:5;overflow:auto;padding:16px;background:var(--surface,#fff);color:var(--text,#18181b);border-radius:16px"><button class="btn secondary small" type="button" data-close-reel-comments aria-label="Close comments">Close comments</button><h3>Comments</h3><div data-reel-comments-list><p class="muted tiny">Open comments to load replies.</p></div><form data-reel-comment-form><label class="sr-only" for="reel-comment-${escapeHTML(reel.id)}">Reel comment</label><textarea id="reel-comment-${escapeHTML(reel.id)}" name="comment" maxlength="5000" required placeholder="Write a comment…"></textarea><button class="btn small" type="submit">Comment</button></form></section></article>`;
        }

        let reelSentinel = initialStatus;
        async function loadReelBatch({ append = false } = {}) {
            if (!reelSentinel || reelLoading || (append && !reelHasMore)) return;
            reelLoading = true;
            reelSentinel.hidden = false;
            reelSentinel.textContent = append ? "Loading more reels…" : "Loading reels…";
            try {
                const result = await api.getReelPage({ limit: 12, before: append ? reelCursor : null });
                const incoming = result.items.filter(reel => !reelIds.has(String(reel.id)));
                incoming.forEach(reel => { reelIds.add(String(reel.id)); loadedReels.set(String(reel.id), reel); });
                if (incoming.length) {
                    reelSentinel.insertAdjacentHTML("beforebegin", incoming.map(renderReel).join(""));
                    incoming.forEach(reel => {
                        const node = [...main.querySelectorAll("[data-reel]")].find(item => item.dataset.reel === String(reel.id));
                        const video = node?.querySelector("video");
                        if (video) videoObserver?.observe(video);
                    });
                }
                const oldCursor = reelCursor;
                reelCursor = result.nextCursor;
                reelHasMore = Boolean(result.hasMore && reelCursor && (!oldCursor || oldCursor.id !== reelCursor.id));
                if (!reelHasMore) {
                    reelObserver?.disconnect();
                    reelObserver = null;
                    if (!reelIds.size) {
                        reelSentinel.outerHTML = '<section class="content-card empty-state"><h2>No reels yet</h2><p>There are no published reels available yet.</p><a class="btn" href="../create-reel/">＋ Create a reel</a></section>';
                    } else reelSentinel.remove();
                    reelSentinel = null;
                } else {
                    reelSentinel.textContent = "";
                    reelSentinel.style.minHeight = "1px";
                    if (typeof IntersectionObserver === "undefined") {
                        reelSentinel.innerHTML = '<button class="btn secondary small" data-load-more-reels>Load more reels</button>';
                    } else {
                        if (!reelObserver) reelObserver = new IntersectionObserver(entries => {
                            if (entries.some(entry => entry.isIntersecting) && !reelLoading && reelHasMore) {
                                void loadReelBatch({ append: true });
                            }
                        }, { rootMargin: "450px" });
                        reelObserver.disconnect();
                        reelObserver.observe(reelSentinel);
                    }
                }
            } catch (error) {
                console.error("SociagramX reels load failed:", error);
                reelObserver?.disconnect();
                reelHasMore = false;
                reelSentinel.innerHTML = `<p class="muted">Couldn’t load reels: ${escapeHTML(error.message || "Please try again.")}</p><button class="btn secondary small" type="button" data-retry-reels>Try again</button>`;
            } finally { reelLoading = false; }
        }
        // A notification/share deep link should open the requested reel first.
        const linkedReelId = new URLSearchParams(location.search).get("id");
        if (linkedReelId && reelSentinel) {
            try {
                const linked = await api.getReel(linkedReelId);
                if (linked) {
                    reelIds.add(String(linked.id));
                    loadedReels.set(String(linked.id), linked);
                    reelSentinel.insertAdjacentHTML("beforebegin", renderReel(linked));
                    const linkedVideo = [...main.querySelectorAll("[data-reel] video")].at(-1);
                    if (linkedVideo) videoObserver?.observe(linkedVideo);
                } else {
                    reelSentinel.insertAdjacentHTML("beforebegin", '<p role="status">This reel is unavailable. Other visible reels are shown below.</p>');
                }
            } catch (error) { console.warn("Linked reel could not be loaded:", error); }
        }
        if (reelSentinel) void loadReelBatch();
        window.addEventListener("pagehide", () => {
            reelObserver?.disconnect();
            videoObserver?.disconnect();
            main?.removeEventListener('play', onReelPlay, true);
            document.removeEventListener('visibilitychange', pauseReelsWhenHidden);
            main?.querySelectorAll("video").forEach(video => video.pause());
        }, { once: true });
        main?.addEventListener("click", async event => {
            if (event.target.closest("[data-load-more-reels]")) await loadReelBatch({ append: true });
            if (event.target.closest("[data-retry-reels]")) {
                reelHasMore = true;
                await loadReelBatch({ append: reelIds.size > 0 });
            }
        });
        main?.addEventListener("click", async event => {
            const button = event.target.closest("[data-reel-like], [data-reel-comment], [data-reel-share], [data-reel-send-dm], [data-reel-hide], [data-reel-delete], [data-close-reel-comments]");
            if (!button) return;
            const reel = button.closest("[data-reel]");
            if (!reel) return;
            try {
                if (button.matches("[data-close-reel-comments]")) {
                    const panel = reel.querySelector("[data-reel-comments-panel]");
                    if (panel) panel.hidden = true;
                } else if (button.matches("[data-reel-like]")) {
                    button.disabled = true;
                    const liked = await api.toggleLike({ reelId: reel.dataset.reel });
                    const item = loadedReels.get(String(reel.dataset.reel));
                    if (item) {
                        item.likes_count = Math.max(0, Number(item.likes_count || 0) + (liked ? 1 : -1));
                        window.SXDiscovery.record(signedInUserId, "reel", item.id, item.caption, liked);
                        item.liked = liked;
                        const count = button.querySelector("span");
                        if (count) count.textContent = String(item.likes_count);
                    }
                    button.classList.toggle("liked", liked);
                    button.setAttribute("aria-pressed", String(liked));
                } else if (button.matches("[data-reel-comment]")) {
                    const panel = reel.querySelector("[data-reel-comments-panel]");
                    if (!panel) return;
                    panel.hidden = !panel.hidden;
                    if (!panel.hidden) {
                        reel.querySelector("video")?.pause();
                        const list = panel.querySelector("[data-reel-comments-list]");
                        list.innerHTML = '<p class="muted tiny">Loading reel comments…</p>';
                        try { await showComments(list); }
                        catch { list.textContent = "Close and reopen comments to retry."; }
                    }
                } else if (button.matches("[data-reel-delete]")) {
                    if (!confirm("Delete this reel permanently?")) return;
                    await api.deleteReel(reel.dataset.reel);
                    reelIds.delete(String(reel.dataset.reel));
                    loadedReels.delete(String(reel.dataset.reel));
                    reel.querySelector("video")?.pause();
                    const video = reel.querySelector("video");
                    if (video) videoObserver?.unobserve(video);
                    reel.remove();
                    showReelEnd();
                    notify("Reel deleted");
                } else if (button.matches("[data-reel-hide]")) {
                    await api.dismissContent(reel.dataset.reel);
                    reelIds.delete(String(reel.dataset.reel));
                    loadedReels.delete(String(reel.dataset.reel));
                    reel.querySelector("video")?.pause();
                    const video = reel.querySelector("video");
                    if (video) videoObserver?.unobserve(video);
                    reel.remove();
                    showReelEnd();
                    notify("Reel hidden on this device");
                } else if (button.matches("[data-reel-send-dm]")) {
                    await shareViaDirectMessage(new URL(`../reels/?id=${encodeURIComponent(reel.dataset.reel)}`, location.href).href);
                } else {
                    const shareUrl = new URL(`../reels/?id=${encodeURIComponent(reel.dataset.reel)}`, location.href).href;
                    if (navigator.share) await navigator.share({ title: "SociagramX reel", url: shareUrl });
                    else if (navigator.clipboard) { await navigator.clipboard.writeText(shareUrl); notify("Reel link copied"); }
                    else notify(shareUrl);
                }
            } catch (error) { notify(error.message || "Reel action failed."); }
            finally { button.disabled = false; }
        });
        main?.addEventListener("submit", async event => {
            const form = event.target.closest("[data-reel-comment-form]");
            if (!form) return;
            event.preventDefault();
            const frame = form.closest("[data-reel]");
            const content = form.elements.comment?.value.trim();
            if (!frame || !content) return;
            const submit = form.querySelector('[type="submit"]');
            if (submit?.disabled) return;
            if (submit) submit.disabled = true;
            try {
                await api.addComment({ reelId: frame.dataset.reel, content, parentId: form.dataset.parentId || null });
                if (form.elements.comment.value.trim() === content) form.elements.comment.value = "";
                form.elements.comment.placeholder = "Write a comment…";
                delete form.dataset.parentId;
                form.querySelector(".reply-context")?.remove();
                const list = frame.querySelector("[data-reel-comments-list]");
                try {
                    await showComments(list);
                } catch {
                    list.textContent = "Comment published. Reopen comments to refresh.";
                }
                const current = loadedReels.get(String(frame.dataset.reel));
                if (current) {
                    const count = frame.querySelector("[data-reel-comment] span");
                    current.comments_count = Number(count?.textContent || current.comments_count || 0) + 1;
                    if (count) count.textContent = String(current.comments_count);
                }
            } catch (error) { notify(error.message || "Couldn't add reel comment."); }
            finally { if (submit) submit.disabled = false; }
        });
    }

    if (page === "notifications") {
        const card = document.querySelector(".main-column .content-card");
        const db = window.socioSupabase;
        if (card) {
            let lastMarkup = null;
            let running = false;
            let requested = false;
            let lastChange = 0;
            let notificationFilter = "all";
            let recentNotifications = [];
            let loadWarning = "";
            let pendingRequests = [];
            const renderCached = () => {
                const unread = recentNotifications.filter(item => !item.is_read).length;
                const filtered = notificationFilter === "unread"
                    ? recentNotifications.filter(item => !item.is_read) : recentNotifications;
                const requestsMarkup = pendingRequests.length
                    ? `<section class="follow-requests"><div class="section-top"><h2>Follow requests</h2><span>${pendingRequests.length}</span></div>`
                        + pendingRequests.map(request => {
                            const profile = request.profiles || {};
                            const who = profile.full_name || profile.username || "Member";
                            return `<div class="notification-row" data-follow-request="${escapeHTML(request.follower_id)}"><img class="avatar" alt="" src="${safeMediaURL(profile.avatar_url) || defaultAvatar}"><p><strong>${escapeHTML(who)}</strong><small>@${escapeHTML(profile.username || "member")} · wants to follow you</small></p><button class="btn small" type="button" data-approve-follow="${escapeHTML(request.follower_id)}">Approve</button><button class="btn secondary small" type="button" data-decline-follow="${escapeHTML(request.follower_id)}">Decline</button></div>`;
                        }).join("") + '</section><hr>' : "";
                const warning = loadWarning ? `<p role="status">${loadWarning} <button class="btn small secondary" data-notification-retry>Retry</button></p>` : "";
                const markup = warning + requestsMarkup +
                    `<div class="section-top"><h2>Recent activity</h2><button class="btn secondary small" type="button" data-mark-all-read ${unread ? "" : "disabled"}>Mark all read</button></div>` +
                    `<div role="group" aria-label="Filter recent notifications" style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0 12px">` +
                    `<button type="button" class="btn ${notificationFilter === "all" ? "" : "secondary"} small" data-notification-filter="all" aria-pressed="${notificationFilter === "all"}">All (${recentNotifications.length})</button>` +
                    `<button type="button" class="btn ${notificationFilter === "unread" ? "" : "secondary"} small" data-notification-filter="unread" aria-pressed="${notificationFilter === "unread"}">Unread (${unread})</button></div>` +
                    (filtered.length ? utils.groupNotificationDays(filtered).map(group =>
                        `<section aria-label="${escapeHTML(group.label)}"><h3 class="muted tiny">${escapeHTML(group.label)}</h3>` +
                        group.items.map(item => {
                            const profile = item.profiles || {};
                            const who = profile.full_name || profile.username || "Member";
                            const descriptions = { like: item.reel_id ? "liked your reel" : "liked your post", comment: item.reel_id ? "commented on your reel" : "commented on your post", follow: "started following you", repost: "reposted your post", message: "sent you a message" };
                            const href = item.post_id ? `../post/?id=${encodeURIComponent(item.post_id)}`
                                : item.reel_id ? `../reels/?id=${encodeURIComponent(item.reel_id)}`
                                : item.type === "message" ? `../messages/?to=${encodeURIComponent(item.sender_id)}`
                                : `../profile/?id=${encodeURIComponent(item.sender_id)}`;
                            return `<div class="notification-row" data-notification="${escapeHTML(item.id)}" style="${item.is_read ? 'opacity:.7' : 'font-weight:600'}"><img class="avatar" alt="" src="${safeMediaURL(profile.avatar_url) || defaultAvatar}"><p><a href="${href}" data-notification-link="${escapeHTML(item.id)}">${escapeHTML(who)} ${escapeHTML(descriptions[item.type] || 'interacted with you')}</a><small>${escapeHTML(utils.formatDate(item.created_at))}</small></p><span aria-label="${item.is_read ? 'Read' : 'Unread'}">${item.is_read ? '✓' : '•'}</span></div>`;
                        }).join("") + '</section>'
                    ).join("") : `<p class="muted">${notificationFilter === "unread" ? "No unread notifications in your recent activity." : "No notifications yet."}</p>`) +
                    '<p class="muted tiny">Showing up to 75 recent notifications. Events appear when supported server-side triggers are installed.</p>';
                if (markup !== lastMarkup) { card.innerHTML = markup; lastMarkup = markup; }
            };
            const render = async ({ quiet = false } = {}) => {
                if (running) { requested = true; return; }
                running = true;
                if (!quiet && lastMarkup === null) card.innerHTML = '<p class="muted">Loading your activity…</p>';
                try {
                    const [items, requests] = await Promise.allSettled([
                        api.getNotifications({ limit: 75 }), api.getFollowRequests()
                    ]);
                    if (items.status === "rejected" && requests.status === "rejected") throw items.reason;
                    if (items.status === "fulfilled") recentNotifications = items.value;
                    if (requests.status === "fulfilled") pendingRequests = requests.value;
                    loadWarning = items.status === "rejected" ? "Activity could not refresh."
                        : requests.status === "rejected" ? "Follow requests could not refresh." : "";
                    renderCached();
                } catch (error) {
                    console.warn("Could not refresh notifications:", error);
                    if (lastMarkup !== null) { loadWarning = "Unable to refresh. Showing the last loaded activity."; renderCached(); }
                    if (lastMarkup === null) card.innerHTML = `<p>${escapeHTML(error.message || "Couldn't load notifications.")}</p><button type="button" class="btn secondary small" data-notification-retry>Try again</button>`;
                } finally {
                    running = false;
                    if (requested) { requested = false; void render({ quiet: true }); }
                }
            };
            await render();
            card.addEventListener("click", async event => {
                const retry = event.target.closest("[data-notification-retry]");
                if (retry) { await render(); return; }
                const filter = event.target.closest("[data-notification-filter]");
                if (filter) {
                    notificationFilter = filter.dataset.notificationFilter === "unread" ? "unread" : "all";
                    renderCached();
                    return;
                }
                const approve = event.target.closest("[data-approve-follow]");
                const decline = event.target.closest("[data-decline-follow]");
                const readAll = event.target.closest("[data-mark-all-read]");
                const notificationLink = event.target.closest("[data-notification-link]");
                if (notificationLink) {
                    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
                    event.preventDefault();
                    if (notificationLink.dataset.opening) return;
                    notificationLink.dataset.opening = "true";
                    const destination = notificationLink.href;
                    try {
                        await Promise.race([
                            api.markNotificationsRead([notificationLink.dataset.notificationLink]),
                            new Promise(resolve => setTimeout(resolve, 1500))
                        ]);
                    } catch { notify("The notification may still appear unread."); }
                    if (window.sgxActiveAccount?.() === signedInUserId) location.assign(destination);
                    return;
                }
                const button = approve || decline || readAll;
                if (!button || button.disabled) return;
                button.disabled = true;
                try {
                    if (approve || decline) {
                        button.closest("[data-follow-request]")?.querySelectorAll("button").forEach(item => item.disabled = true);
                    }
                    if (approve) await api.approveFollowRequest(approve.dataset.approveFollow);
                    else if (decline) await api.declineFollowRequest(decline.dataset.declineFollow);
                    else await api.markNotificationsRead();
                    lastMarkup = null;
                    await render({ quiet: true });
                } catch (error) { notify(error.message || "Couldn't update notifications."); }
                finally {
                    button.disabled = false;
                    button.closest("[data-follow-request]")?.querySelectorAll("button").forEach(item => item.disabled = false);
                }
            });
            // Phase 24: shared account-scoped refresh coordinator, with polling fallback.
            // Older standalone test harnesses can still exercise the legacy fallback.
            const me = await api.currentUser().catch(() => null);
            if (window.SgxLiveRefresh?.create && me?.id) {
                const monitor = window.SgxLiveRefresh.create({
                    db, userId: me.id, channelName: `sgx-alerts-${me.id}`,
                    filters: [
                        { event: "*", schema: "public", table: "notifications", filter: `receiver_id=eq.${me.id}` },
                        { event: "*", schema: "public", table: "follows", filter: `following_id=eq.${me.id}` }
                    ],
                    localKinds: ["notification-read", "follow", "follow-request", "like", "comment", "message"],
                    onRefresh: () => render({ quiet: true })
                });
                window.addEventListener("pagehide", () => monitor.dispose(), { once: true });
            } else {
                const schedule = () => {
                    if (document.visibilityState !== "visible") return;
                    if (Date.now() - lastChange < 750) return;
                    lastChange = Date.now();
                    void render({ quiet: true });
                };
                window.addEventListener("sgx:data-change", schedule);
                const interval = window.setInterval(schedule, 30000);
                document.addEventListener("visibilitychange", schedule);
                window.addEventListener("focus", schedule);
                let channel = null;
                try {
                    if (db?.channel && me?.id) channel = db.channel(`sgx-alerts-${me.id}`)
                        .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: `receiver_id=eq.${me.id}` }, schedule)
                        .on("postgres_changes", { event: "*", schema: "public", table: "follows", filter: `following_id=eq.${me.id}` }, schedule)
                        .subscribe();
                } catch (error) { console.warn("Alerts realtime unavailable, using refresh fallback:", error); }
                window.addEventListener("pagehide", () => {
                    clearInterval(interval);
                    if (channel) db?.removeChannel(channel);
                    window.removeEventListener("sgx:data-change", schedule);
                    window.removeEventListener("focus", schedule);
                    document.removeEventListener("visibilitychange", schedule);
                }, { once: true });
            }
        }
    }

    if (page === "messages") {
        const layout = document.querySelector(".message-layout");
        const db = window.socioSupabase;
        if (layout) {
            // Reuse the existing two-column message layout; no new navigation or CSS.
            layout.innerHTML = `
                <section class="message-list" style="min-width:0">
                    <h2>Inbox</h2>
                    <div id="message-conversations" aria-live="polite"><p class="muted tiny">Loading conversations…</p></div>
                    <h2>Find someone</h2>
                    <form id="message-search-form"><label class="sr-only" for="message-search">Search usernames</label><input id="message-search" name="query" placeholder="Search by name or username" required maxlength="60"><button class="btn small" type="submit">Search</button></form>
                    <div id="message-people" aria-live="polite"></div>
                </section>
                <section class="message-thread" style="min-width:0">
                    <h2 id="message-thread-title">Conversation</h2>
                    <label class="sr-only" for="message-thread-search">Search recent messages in this conversation</label>
                    <input id="message-thread-search" hidden type="search" maxlength="100" placeholder="Search loaded messages…" aria-label="Search loaded messages in this conversation">
                    <button type="button" class="btn secondary small" hidden id="older-messages">Load older messages</button>
                    <div id="message-thread-content" aria-live="polite"><p class="muted">Choose a conversation or find someone to start chatting.</p></div>
                    <form id="message-send-form" hidden><label class="sr-only" for="message-compose">Message</label><textarea id="message-compose" name="content" maxlength="5000" placeholder="Write a message…"></textarea><label for="message-attachment">Private attachment (15 MB max)</label><input id="message-attachment" name="attachment" type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,application/pdf"><button class="btn" type="submit">Send message</button></form>
                </section>`;
            const inbox = layout.querySelector("#message-conversations");
            const peopleBox = layout.querySelector("#message-people");
            const threadBox = layout.querySelector("#message-thread-content");
            const title = layout.querySelector("#message-thread-title");
            const sendForm = layout.querySelector("#message-send-form");
            const threadSearch = layout.querySelector("#message-thread-search");
            const picker = sendForm.elements.attachment;
            const pickerLabel = sendForm.querySelector('label[for="message-attachment"]');
            picker.disabled = true;
            picker.hidden = true;
            pickerLabel.textContent = "Checking private file storage…";
            const retryStorage = document.createElement("button");
            retryStorage.type = "button";
            retryStorage.className = "btn";
            retryStorage.textContent = "Retry attachment check";
            retryStorage.hidden = true;
            pickerLabel.after(retryStorage);
            pickerLabel.setAttribute("aria-live", "polite");
            async function checkStorage() {
                retryStorage.disabled = true;
                pickerLabel.textContent = "Checking private file storage…";
                const available = await api.privateAttachmentsAvailable();
                picker.hidden = picker.disabled = !available;
                retryStorage.hidden = available;
                retryStorage.disabled = false;
                pickerLabel.textContent = available ? "Private attachment · up to 15 MB"
                    : "Text only · Private file storage could not be verified.";
            }
            retryStorage.addEventListener("click", checkStorage);
            void checkStorage();
            const older = layout.querySelector("#older-messages");
            const drafts = new Map();
            const draftEdits = new Map();
            sendForm.elements.content.addEventListener("input", () => {
                const id = selectedPerson?.id;
                if (id) draftEdits.set(id, (draftEdits.get(id) || 0) + 1);
            });
            let historyLoaded = false;
            let activeThread = 0;
            let currentThreadMessages = [];
            function acknowledge(rows) {
                const generation = activeThread;
                const personId = selectedPerson?.id;
                const visible = () => generation === activeThread && selectedPerson?.id === personId &&
                    !document.hidden && threadBox.isConnected && !threadSearch.value.trim() &&
                    layout.querySelector("#stars-only")?.ariaPressed !== "true";
                if (!visible() || !personId) return;
                const unread = rows.filter(row => row.receiver_id === currentUserId && !row.is_read);
                if (unread.length) void api.markMessagesRead(personId, unread, visible)
                    .catch(() => console.warn("Could not mark messages read."));
            }
            older.addEventListener("click", async () => {
                const first = currentThreadMessages[0];
                if (!first || older.disabled) return;
                const generation = activeThread;
                older.disabled = true;
                try {
                    const rows = await api.getMessages(selectedPerson.id, {
                        limit: 100, markRead:false, before: { createdAt: first.created_at, id: first.id }
                    });
                    if (generation !== activeThread) return;
                    const loadedIds = new Set(currentThreadMessages.map(row => row.id));
                    historyLoaded = true;
                    older.hidden = rows.length < 100;
                    const offset = threadBox.scrollHeight - threadBox.scrollTop;
                    currentThreadMessages = [...rows.filter(row => !loadedIds.has(row.id)), ...currentThreadMessages];
                    threadBox.innerHTML = latestThreadMarkup = renderMessages(currentThreadMessages);
                    threadBox.scrollTop = threadBox.scrollHeight - offset;
                    acknowledge(rows);
                } catch (error) {
                    if (generation === activeThread) notify(error.message || "Couldn’t load earlier messages.");
                } finally {
                    if (generation === activeThread) older.disabled = false;
                }
            });
            let selectedPerson = null;
            let currentUserId = null;
            let latestInboxMarkup = null;
            let latestThreadMarkup = null;
            let conversationSequence = 0;
            let threadSequence = 0;
            let inboxBusy = false;
            let cachedConversations = [];
            let searchGeneration = 0;
            try { currentUserId = (await api.currentUser()).id; }
            catch (error) { inbox.innerHTML = `<p class="muted">${escapeHTML(error.message)}</p>`; }
            const extras = window.SXInbox(layout, currentUserId, notify);
            const renderMessages = messages => {
                const query = threadSearch?.value || "";
                const matches = messages.filter(message => utils.messageMatches(message, query) && extras.visible(message.id));
                return matches.length ? matches.map(message =>
                    `<div class="message-bubble ${message.sender_id === currentUserId ? "outgoing" : "incoming"}" data-message-id="${escapeHTML(message.id)}" style="padding:10px 12px;margin:8px 0;border-radius:12px;background:var(--surface, #f4f4f7)"><p>${escapeHTML(message.content || "")}</p>${safeMediaURL(message.media_url) ? `<a href="${safeMediaURL(message.media_url)}" target="_blank" rel="noopener noreferrer">Open private attachment</a>` : (message.media_url || message.attachmentUnavailable) ? '<small class="muted">Attachment unavailable or expired; reopen the conversation.</small>' : ""}${extras.actions(message.id)}<small class="muted">${escapeHTML(new Date(message.created_at).toLocaleString())}${message.sender_id === currentUserId ? ` · ${message.is_read ? "Seen" : "Sent"}` : ""}</small>${message.content ? `<button type="button" class="post-action" data-quote-message="${escapeHTML(message.id)}" title="Insert quoted text into a new message">Quote text</button>` : ""}</div>`).join("")
                    : `<p class="muted">${query.trim() || layout.querySelector("#stars-only")?.ariaPressed === "true" ? "No matches in loaded messages." : "No messages yet. Say hello."}</p>`;
            };
            threadSearch?.addEventListener("input", () => {
                if (!selectedPerson) return;
                const markup = renderMessages(currentThreadMessages);
                threadBox.innerHTML = markup;
                latestThreadMarkup = markup;
                acknowledge(currentThreadMessages);
            });
            function drawInbox() {
                    const conversations = extras.filter(cachedConversations);
                    const markup = conversations.length ? conversations.map(item => {
                        const profile = item.profile || {};
                        const name = profile.full_name || profile.username || "Account";
                        const preview = item.lastMessage.content || (item.lastMessage.media_url ? "Sent an attachment" : "Message");
                        return `<button type="button" class="message-preview" data-message-user="${escapeHTML(item.userId)}" style="width:100%;text-align:left;background:transparent;border:0;cursor:pointer"><img class="avatar" alt="" src="${safeMediaURL(profile.avatar_url) || defaultAvatar}"><span><b>${extras.pinned(item.userId) ? "Pinned · " : ""}${escapeHTML(name)}</b><span class="muted tiny">${escapeHTML(preview.slice(0, 90))}</span>${item.unreadCount ? `<small>${item.unreadCount} unread</small>` : ''}</span></button>`;
                    }).join("") : '<p class="muted tiny">No conversations here. Try another filter or search for someone.</p>';
                    if (markup !== latestInboxMarkup) { inbox.innerHTML = markup; latestInboxMarkup = markup; }
            }
            layout.addEventListener("sx-inbox", drawInbox);
            const loadInbox = async () => {
                if (!currentUserId || inboxBusy) return;
                inboxBusy = true;
                const seq = ++conversationSequence;
                try {
                    const conversations = await api.getConversations({ limit: 350 });
                    if (seq !== conversationSequence) return;
                    cachedConversations = conversations;
                    drawInbox();
                } catch (error) { console.warn("Inbox refresh failed:", error); if (latestInboxMarkup === null) inbox.innerHTML = `<p>${escapeHTML(error.message || 'Unable to load inbox.')}</p>`; }
                finally { inboxBusy = false; }
            };
            const loadThread = async ({ force = false } = {}) => {
                if (!selectedPerson) return;
                const personId = selectedPerson.id;
                const seq = ++threadSequence;
                try {
                    const messages = await api.getMessages(personId, { limit: 100, markRead:false });
                    if (seq !== threadSequence || selectedPerson?.id !== personId) return;
                    if (!historyLoaded) older.hidden = messages.length < 100;
                    const ids = new Set(messages.map(row => row.id));
                    currentThreadMessages = historyLoaded && messages.length === 100
                        ? [...currentThreadMessages.filter(row => !ids.has(row.id)), ...messages] : messages;
                    const markup = renderMessages(currentThreadMessages);
                    if (force || markup !== latestThreadMarkup) {
                        const atBottom = threadBox.scrollHeight - threadBox.scrollTop - threadBox.clientHeight < 80;
                        threadBox.innerHTML = markup;
                        latestThreadMarkup = markup;
                        if (force || atBottom) threadBox.scrollTop = threadBox.scrollHeight;
                    }
                    acknowledge(messages);
                } catch (error) { if (seq !== threadSequence || selectedPerson?.id !== personId) return; console.warn("Message refresh failed:", error); if (latestThreadMarkup === null) threadBox.innerHTML = `<p>${escapeHTML(error.message || "Couldn't load messages.")}</p>`; }
            };
            async function openConversation(personId, profile = null) {
                if (!personId || personId === currentUserId) return;
                const seq = ++threadSequence;
                if (selectedPerson?.id === personId) return loadThread({ force: true });
                if (selectedPerson) drafts.set(selectedPerson.id, sendForm.elements.content.value);
                sendForm.reset();
                sendForm.elements.content.value = drafts.get(personId) || "";
                activeThread++;
                historyLoaded = false;
                older.hidden = true;
                older.disabled = false;
                const match = cachedConversations.find(item => item.userId === personId);
                selectedPerson = { id: personId, name: profile?.full_name || profile?.username || match?.profile?.full_name || match?.profile?.username || "Account" };
                extras.open(personId);
                title.textContent = `Conversation with ${selectedPerson.name}`;
                if (matchMedia("(max-width: 740px)").matches) title.scrollIntoView({ block: "start" });
                sendForm.hidden = false;
                threadSearch.hidden = false;
                threadSearch.value = "";
                currentThreadMessages = [];
                threadBox.innerHTML = '<p class="muted">Loading messages…</p>';
                latestThreadMarkup = null;
                try {
                    // A profile may not be readable under RLS (for example, a private account).
                    if (!profile && !match?.profile) {
                        const fetched = await api.getProfile(personId).catch(() => null);
                        if (fetched && selectedPerson?.id === personId) {
                            selectedPerson.name = fetched.full_name || fetched.username || "Account";
                            title.textContent = `Conversation with ${selectedPerson.name}`;
                        }
                    }
                    if (seq === threadSequence) await loadThread({ force: true });
                } catch (error) { if (seq === threadSequence) threadBox.innerHTML = `<p>${escapeHTML(error.message || "Couldn't open conversation.")}</p>`; }
            }
            layout.querySelector("#message-search-form")?.addEventListener("submit", async event => {
                event.preventDefault();
                const searchId = ++searchGeneration;
                peopleBox.innerHTML = '<p class="muted">Searching…</p>';
                try {
                    const people = await api.searchProfiles(layout.querySelector("#message-search").value, { limit: 15 });
                    if (searchId !== searchGeneration) return;
                    peopleBox.innerHTML = people.length ? people.map(person => `<button type="button" class="person-row" data-message-user="${escapeHTML(person.id)}" style="width:100%;text-align:left"><img class="avatar" alt="" src="${safeMediaURL(person.avatar_url) || defaultAvatar}"><span><strong>${escapeHTML(person.full_name || person.username)}</strong><small class="muted"> @${escapeHTML(person.username)}</small></span></button>`).join("") : '<p class="muted">No matching profiles found.</p>';
                } catch (error) { if (searchId !== searchGeneration) return; peopleBox.innerHTML = `<p>${escapeHTML(error.message || "Search failed.")}</p>`; }
            });
            layout.addEventListener("click", async event => {
                const quote = event.target.closest("[data-quote-message]");
                if (quote && selectedPerson) {
                    const message = currentThreadMessages.find(item => item.id === quote.dataset.quoteMessage);
                    if (message?.content) {
                        const snippet = message.content.replace(/\s+/g, " ").slice(0, 160);
                        const composer = sendForm.elements.content;
                        const quoted = `> ${snippet}\n\n${composer.value}`;
                        if (quoted.length > 5000) return notify("Shorten the draft before quoting a message.");
                        composer.value = quoted;
                        composer.dispatchEvent(new Event("input"));
                        composer.focus();
                    }
                    return;
                }
                const button = event.target.closest("[data-message-user]");
                if (!button || button.disabled) return;
                button.disabled = true;
                try { await openConversation(button.dataset.messageUser); }
                finally { button.disabled = false; }
            });
            sendForm?.addEventListener("submit", async event => {
                event.preventDefault();
                if (!selectedPerson) return;
                const recipient = selectedPerson.id;
                const generation = activeThread;
                const textarea = sendForm.elements.content;
                const original = textarea.value;
                const edit = draftEdits.get(recipient);
                const content = textarea.value.trim();
                const attachmentInput = sendForm.elements.attachment;
                const file = attachmentInput?.files?.[0] || null;
                if (!content && !file) return;
                const submit = sendForm.querySelector('[type="submit"]');
                if (submit?.disabled) return;
                if (submit) submit.disabled = true;
                try {
                    await api.sendMessage({ receiverId: recipient, content, file });
                    if (draftEdits.get(recipient) === edit && drafts.get(recipient) === original) drafts.delete(recipient);
                    if (selectedPerson?.id === recipient) {
                        if (draftEdits.get(recipient) === edit && textarea.value === original) {
                            textarea.value = "";
                            textarea.dispatchEvent(new Event("input"));
                        }
                        if (generation === activeThread && attachmentInput?.files?.[0] === file && file) attachmentInput.value = "";
                        await loadThread({ force: true });
                    }
                    await loadInbox();
                } catch (error) { notify(error.message || "Couldn't send message."); }
                finally { if (submit) submit.disabled = false; }
            });
            await loadInbox();
            const initialId = new URLSearchParams(location.search).get("to");
            if (initialId && /^[0-9a-f-]{36}$/i.test(initialId) && initialId !== currentUserId) await openConversation(initialId);
            const refreshInboxAndThread = async () => {
                await loadInbox();
                if (selectedPerson) await loadThread();
            };
            if (window.SgxLiveRefresh?.create) {
                const monitor = window.SgxLiveRefresh.create({
                    db, userId: currentUserId, channelName: `sgx-inbox-${currentUserId}`,
                    filters: [
                        { event: "*", schema: "public", table: "messages", filter: `sender_id=eq.${currentUserId}` },
                        { event: "*", schema: "public", table: "messages", filter: `receiver_id=eq.${currentUserId}` }
                    ],
                    localKinds: ["message", "message-read"],
                    onRefresh: refreshInboxAndThread
                });
                window.addEventListener("pagehide", () => monitor.dispose(), { once: true });
            } else {
                let updateStamp = 0;
                const refresh = () => {
                    if (document.visibilityState !== "visible") return;
                    if (Date.now() - updateStamp < 750) return;
                    updateStamp = Date.now();
                    void refreshInboxAndThread();
                };
                const local = event => { if (["message", "message-read"].includes(event.detail?.kind)) refresh(); };
                window.addEventListener("sgx:data-change", local);
                const interval = window.setInterval(refresh, 30000);
                document.addEventListener("visibilitychange", refresh);
                window.addEventListener("focus", refresh);
                let channel = null;
                try {
                    if (db?.channel && currentUserId) channel = db.channel(`sgx-inbox-${currentUserId}`)
                        .on("postgres_changes", { event: "*", schema: "public", table: "messages", filter: `sender_id=eq.${currentUserId}` }, refresh)
                        .on("postgres_changes", { event: "*", schema: "public", table: "messages", filter: `receiver_id=eq.${currentUserId}` }, refresh)
                        .subscribe();
                } catch (error) { console.warn("Inbox Realtime unavailable, using refresh fallback:", error); }
                window.addEventListener("pagehide", () => {
                    clearInterval(interval);
                    if (channel) db?.removeChannel(channel);
                    window.removeEventListener("sgx:data-change", local);
                    window.removeEventListener("focus", refresh);
                    document.removeEventListener("visibilitychange", refresh);
                }, { once: true });
            }
        }
    }

    if (page === "settings-privacy") {
        // Preference lives in account-scoped browser storage, not the SQL schema.
        const main = document.querySelector(".main-column");
        if (main) {
            const preferences = document.createElement("section");
            preferences.className = "content-card";
            preferences.innerHTML = '<h2>Discovery preferences</h2><p class="muted tiny">“Not interested” and “See less from author” hide posts and Reels on this browser only. It does not change your Supabase account preferences or other devices.</p><button class="btn secondary small" type="button" data-reset-discovery>Reset hidden content</button><p class="muted tiny" role="status" data-discovery-reset-status></p>';
            main.append(preferences);
            preferences.querySelector("[data-reset-discovery]")?.addEventListener("click", async event => {
                const button = event.currentTarget;
                button.disabled = true;
                const status = preferences.querySelector("[data-discovery-reset-status]");
                try {
                    await api.clearHiddenRecommendations();
                    status.textContent = "Hidden posts and Reels will appear again when you reload Home, Explore or Reels.";
                } catch (error) { status.textContent = error.message || "Could not reset local preferences."; }
                finally { button.disabled = false; }
            });
        }
        const privateToggle = document.getElementById("private-toggle");
        const panel = privateToggle?.closest(".content-card");
        const status = document.createElement("p");
        status.className = "muted tiny";
        status.setAttribute("role", "status");
        privateToggle?.closest(".toggle-row")?.append(status);
        panel?.querySelectorAll("[data-preference]").forEach(input => {
            const key = input.dataset.preference;
            input.checked = api.preference(signedInUserId, key);
            input.addEventListener("change", () => {
                try {
                    localStorage.setItem("sgx:" + signedInUserId + ":" + key, String(input.checked));
                    notify("Preference saved on this browser.");
                } catch {
                    input.checked = !input.checked;
                    notify("Browser storage is unavailable.", "error");
                }
            });
        });
        const blockedHeader = [...(panel?.querySelectorAll("h2") || [])]
            .find(node => node.textContent?.includes("Blocked accounts"));
        const blockedList = blockedHeader?.nextElementSibling;
        async function loadBlocked() {
            if (!blockedList) return;
            blockedList.textContent = "Loading blocked accounts…";
            try {
                const blocked = await api.getBlockedAccounts();
                blockedList.innerHTML = blocked.length ? blocked.map(account => {
                    const name = account.profile?.full_name || account.profile?.username || "Blocked account";
                    return `<div class="person-row" data-blocked-account="${escapeHTML(account.id)}">
                        <span>${escapeHTML(name)}</span>
                        <button type="button" class="btn secondary small" data-unblock-user="${escapeHTML(account.id)}">Unblock</button>
                    </div>`;
                }).join("") : "You haven't blocked any accounts.";
            } catch (error) { blockedList.textContent = error.message || "Blocked accounts unavailable."; }
        }
        if (privateToggle) {
            privateToggle.disabled = true;
            try {
                const user = await api.currentUser();
                const profile = await api.getProfile(user.id);
                if (!profile) throw new Error("Profile unavailable. Reload to retry.");
                privateToggle.checked = Boolean(profile.is_private);
                privateToggle.disabled = false;
                status.textContent = "Private posts require approved followers. Check storage status in Connection checks. Previously shared copies cannot be recalled.";
            } catch (error) { status.textContent = error.message || "Could not load privacy settings."; }
            privateToggle.addEventListener("change", async () => {
                const requested = privateToggle.checked;
                if (requested && !confirm("Make this account private? Public storage links may still work. Previously issued signed links remain valid until expiry.")) {
                    privateToggle.checked = false;
                    return;
                }
                privateToggle.disabled = true;
                try {
                    await api.updateProfile({ isPrivate: requested });
                    status.textContent = requested ? "Private setting saved. Check storage protection in Connection checks." : "Public profile setting saved.";
                } catch (error) {
                    privateToggle.checked = !requested;
                    status.textContent = error.message || "Could not save privacy setting.";
                } finally { privateToggle.disabled = false; }
            });
        }
        blockedList?.addEventListener("click", async event => {
            const button = event.target.closest("[data-unblock-user]");
            if (!button) return;
            button.disabled = true;
            try { await api.unblockAccount(button.dataset.unblockUser); await loadBlocked(); }
            catch (error) { notify(error.message || "Unblock failed.", "error"); button.disabled = false; }
        });
        await loadBlocked();
    }

    if (page === "settings-profile") {
        const form = document.querySelector("form[data-profile-edit-form]");
        if (form) {
            const fields = Object.fromEntries(["full_name", "username", "bio", "avatar_url", "cover_url"].map(name => [name, form.elements.namedItem(name)]));
            const submit = form.querySelector('[type="submit"]');
            submit.disabled = true;
            form.addEventListener("submit", event => event.preventDefault());
            try {
                const user = await api.currentUser();
                const profile = await api.getProfile(user.id);
                if (profile) {
                    fields.full_name.value = profile.full_name || "";
                    fields.username.value = profile.username || "";
                    fields.bio.value = profile.bio || "";
                    fields.avatar_url.value = utils.safeMediaURL(profile.original_avatar_url || (api.stableMedia ? api.stableMedia(profile.avatar_url) : profile.avatar_url)) || "";
                    fields.cover_url.value = utils.safeMediaURL(profile.original_cover_url || (api.stableMedia ? api.stableMedia(profile.cover_url) : profile.cover_url)) || "";
                    form.dispatchEvent(new CustomEvent("profile-loaded", { detail: profile }));
                    submit.disabled = false;
                }
                else throw new Error("Profile unavailable. Reload to try again.");
            } catch (error) {
                form.querySelector("[data-profile-status]").textContent = error.message || "Couldn’t load your profile.";
                return;
            }
            form.addEventListener("submit", async event => {
                event.preventDefault();
                if (form.dataset.saving || !form.reportValidity()) return;
                if (submit) { submit.disabled = true; submit.dataset.originalText = submit.textContent; submit.textContent = "Saving…"; }
                try {
                    form.dataset.saving = "1";
                    await api.saveProfileWithImages({
                        fullName: fields.full_name.value, username: fields.username.value,
                        bio: fields.bio.value, avatarUrl: fields.avatar_url.value,
                        coverUrl: fields.cover_url.value
                    }, form.elements.avatar_file.files[0], form.elements.cover_file.files[0]);
                    notify("Profile saved successfully");
                    location.href = "../profile/";
                } catch (error) { notify(error.message || "Couldn't save your profile."); }
                finally { delete form.dataset.saving; if (submit) { submit.disabled = false; submit.textContent = submit.dataset.originalText || "Save changes"; } }
            });
        }
    }

    if (page === "report") {
        const form = document.querySelector("form[data-demo-form]");
        if (form) {
            const fields = form.querySelectorAll("select, input, textarea");
            const reason = fields[0], targetField = fields[1], detailsField = fields[2];
            const query = new URLSearchParams(location.search);
            const presetPost = query.get("post"), presetUser = query.get("user");
            if (targetField && ((presetPost && !presetUser) || (presetUser && !presetPost))) {
                const resource = presetPost ? "post" : "profile";
                const id = presetPost || presetUser;
                if (/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))
                    targetField.value = new URL(`../${resource}/?id=${encodeURIComponent(id)}`, location.href).href;
            }
            const status = document.createElement("p");
            status.className = "muted tiny";
            status.setAttribute("role", "status");
            form.append(status);
            form.addEventListener("submit", async event => {
                event.preventDefault();
                const submit = form.querySelector('[type="submit"], button:not([type])');
                if (submit?.disabled) return;
                const description = detailsField?.value.trim() || "";
                status.textContent = "";
                try {
                    const target = utils.parseReportTarget(targetField?.value || "");
                    const category = String(reason?.value || "").trim();
                    if (!category) throw new Error("Choose a reason for this report.");
                    if (description.length > 1800) throw new Error("Additional details must be 1,800 characters or fewer.");
                    if (category === "other" && !description) throw new Error("Explain the concern when choosing Other.");
                    if (submit) submit.disabled = true;
                    await api.submitReport({ ...target, reason: `[${category}]${description ? ` ${description}` : ""}` });
                    status.textContent = "Report received and marked pending. This does not mean moderation has occurred.";
                    form.reset();
                    window.dispatchEvent(new CustomEvent("sgx:report-submitted"));
                } catch (error) {
                    status.textContent = error.message || "Report could not be submitted.";
                    notify(status.textContent, "error");
                } finally { if (submit) submit.disabled = false; }
            });
        }
    }

    if (page === "search") {
        const input = document.getElementById("search-query");
        const results = document.getElementById("search-results");
        const form = document.getElementById("search-form");
        const user = await api.currentUser().catch(() => null);
        const historyKey = user ? `sgx:recent-searches:${user.id}` : null;
        let requestSerial = 0;
        let pendingTimer = null;
        const readRecent = () => {
            if (!historyKey) return [];
            try { return JSON.parse(localStorage.getItem(historyKey) || "[]")
                .filter(value => typeof value === "string" && value.length <= 60).slice(0, 8); }
            catch { return []; }
        };
        const saveRecent = term => {
            if (!historyKey || term.length < 2) return;
            try { localStorage.setItem(historyKey, JSON.stringify([term, ...readRecent()
                .filter(value => value.toLowerCase() !== term.toLowerCase())].slice(0, 8))); }
            catch { /* Browser storage may be unavailable. */ }
        };
        const showRecent = () => {
            if (!results) return;
            posts = [];
            const recent = readRecent();
            results.innerHTML = `<section class="content-card"><div class="section-top"><h2>Recent searches</h2>
                <button type="button" class="btn secondary small" data-clear-recent ${recent.length ? "" : "disabled"}>Clear</button></div>
                ${recent.length ? recent.map(item => `<a class="post-action" style="display:inline-block;margin:5px" href="?q=${encodeURIComponent(item)}">${escapeHTML(item)}</a>`).join("")
                    : '<p class="muted">Search for people, posts or #hashtags. Your recent search terms are stored only in this browser.</p>'}</section>`;
        };
        const runSearch = async (raw, { committed = false } = {}) => {
            if (!results) return;
            const term = String(raw || "").trim().slice(0, 60);
            const serial = ++requestSerial;
            if (committed) {
                saveRecent(term);
                const url = new URL(location.href);
                if (term) url.searchParams.set("q", term);
                else url.searchParams.delete("q");
                history.replaceState(null, "", url);
            }
            if (term.length < 2) {
                if (!term) showRecent();
                else results.innerHTML = '<section class="content-card"><p class="muted">Enter at least two characters to search.</p></section>';
                return;
            }
            results.innerHTML = '<section class="content-card"><p class="muted" role="status">Searching visible accounts, posts and hashtags…</p></section>';
            try {
                const discovery = await api.searchDiscovery(term, { limit: 30 });
                if (serial !== requestSerial) return;
                const people = discovery.people;
                const tags = discovery.hashtags;
                posts = discovery.posts;
                const peopleMarkup = `<section class="content-card"><h2>People</h2><div class="people-list">${people.length
                    ? people.map(person => `<div class="person-row"><a href="../profile/?id=${encodeURIComponent(person.id)}" class="person-row" style="flex:1;text-decoration:none;color:inherit"><img class="avatar" alt="" src="${safeMediaURL(person.avatar_url) || defaultAvatar}" loading="lazy"><span class="person-info"><strong>${escapeHTML(person.full_name || person.username)}</strong><span class="muted">@${escapeHTML(person.username)}</span></span></a><button class="btn secondary small" type="button" data-follow-user="${escapeHTML(person.id)}" data-follow-state="not-following" aria-pressed="false">Follow</button><a class="btn secondary small" href="../messages/?to=${encodeURIComponent(person.id)}">Message</a></div>`).join("")
                    : '<p class="muted tiny">No matching accounts.</p>'}</div></section>`;
                const tagMarkup = `<section class="content-card"><h2>Hashtags</h2><div>${tags.length
                    ? tags.map(tag => `<a class="post-action" style="display:inline-block;margin:6px" href="../hashtag/?tag=${encodeURIComponent(tag.name)}">#${escapeHTML(tag.name)}</a>`).join("")
                    : '<p class="muted tiny">No matching hashtags.</p>'}</div></section>`;
                const postMarkup = `<section class="content-card"><h2>Posts</h2><p class="muted tiny">Matching posts that your account is allowed to view.</p></section>`
                    + (posts.length ? posts.map(renderPost).join("")
                        : '<section class="content-card"><p class="muted">No matching posts.</p></section>');
                results.innerHTML = peopleMarkup + tagMarkup + postMarkup;
                await hydrateFollowButtons(results);
            } catch (error) {
                if (serial !== requestSerial) return;
                posts = [];
                results.innerHTML = `<section class="content-card"><p>${escapeHTML(error.message || "Search is temporarily unavailable.")}</p><button class="btn secondary small" type="button" data-search-retry>Try again</button></section>`;
            }
        };
        const query = new URLSearchParams(location.search).get("q") || "";
        if (input) input.value = query;
        if (query) void runSearch(query);
        else showRecent();
        form?.addEventListener("submit", event => {
            event.preventDefault();
            clearTimeout(pendingTimer);
            void runSearch(input?.value, { committed: true });
        });
        input?.addEventListener("input", () => {
            requestSerial++;
            clearTimeout(pendingTimer);
            pendingTimer = setTimeout(() => void runSearch(input.value), 420);
        });
        results?.addEventListener("click", event => {
            if (event.target.closest("[data-clear-recent]")) {
                requestSerial++;
                clearTimeout(pendingTimer);
                try { if (historyKey) localStorage.removeItem(historyKey); } catch { /* no local storage */ }
                showRecent();
            }
            if (event.target.closest("[data-search-retry]")) void runSearch(input?.value);
        });
        window.addEventListener("pagehide", () => clearTimeout(pendingTimer), { once: true });
    }

    if (page === "hashtag") {
        const tag = new URLSearchParams(location.search).get("tag") || "";
        const cleanTag = String(tag).replace(/^#/, "").trim();
        const heading = document.querySelector(".main-column .page-heading h1");
        const subheading = document.querySelector(".main-column .subheading");
        const info = document.querySelector(".main-column .content-card h2");
        const blurb = document.querySelector(".main-column .content-card .muted");
        if (heading) heading.textContent = cleanTag ? `#${cleanTag}` : "Hashtag";
        if (info) info.textContent = cleanTag ? `#${cleanTag}` : "Topic";
        if (subheading) subheading.textContent = cleanTag ? `Posts tagged #${cleanTag}` : "Select a hashtag from Search or Trending Topics.";
        if (blurb) blurb.textContent = "Showing posts from Supabase that this account is permitted to view.";
        if (feed) {
            feed.innerHTML = '<section class="content-card"><p class="muted" role="status">Loading tagged posts…</p></section>';
            try {
                const found = await api.getHashtagPosts(cleanTag, { limit: 50 });
                posts = found;
                feed.innerHTML = found.length ? found.map(renderPost).join("")
                    : '<section class="content-card empty-state"><h2>No matching posts</h2><p>No accessible posts were found for this hashtag.</p><a href="../search/" class="btn secondary">Search again</a></section>';
            } catch (error) {
                feed.innerHTML = `<section class="content-card"><p>${escapeHTML(error.message || "Unable to load this hashtag.")}</p></section>`;
            }
        }
    }

});
