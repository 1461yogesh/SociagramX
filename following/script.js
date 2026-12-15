/* Live Supabase following list. */
(() => {
    const escapeHTML = value => String(value ?? "").replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;", "'":"&#39;"}[char]));
    document.addEventListener("DOMContentLoaded", async () => {
    if (window.sgxSession && !(await window.sgxSession)) return;
        const api = window.SocioAPI;
        const list = document.querySelector("[data-people-list]");
        const search = document.querySelector("[data-people-search]");
        const count = document.querySelector("[data-people-count]");
        const toast = message => { if (window.SocioUtils?.toast) window.SocioUtils.toast(message); else console.info(message); };
        if (!list || !api) return;
        let people = [];
        const isFollowingPage = "following" === "following";
        function render() {
            const term = String(search?.value || "").trim().toLowerCase();
            const filtered = people.filter(person => [person.full_name, person.username, person.bio].some(value => String(value || "").toLowerCase().includes(term)));
            if (count) count.textContent = `${filtered.length} ${filtered.length === 1 ? "person" : "people"}`;
            if (!filtered.length) {
                list.innerHTML = `<div class="relationship-empty"><div class="empty-icon">◎</div><h2>${term ? "No matches" : (isFollowingPage ? "Not following anyone yet" : "No followers yet")}</h2><p>${term ? "Try another name or username." : (isFollowingPage ? "Explore SociagramX to find people and creators." : "When people follow you, they will appear here.")}</p>${!term && isFollowingPage ? '<a class="btn" href="../explore/">Discover people</a>' : ""}</div>`;
                return;
            }
            list.innerHTML = filtered.map(person => {
                const name = person.full_name || person.username || "SociagramX member";
                const avatar = window.SocioUtils?.safeMediaURL(person.avatar_url) || "../assets/avatars/default.svg";
                const status = person.relationshipStatus;
                let action = "";
                if (isFollowingPage) {
                    action = person.followStatus === "pending"
                        ? `<button class="btn secondary small" data-cancel-follow="${escapeHTML(person.id)}">Requested · Cancel</button>`
                        : `<button class="btn secondary small" data-unfollow="${escapeHTML(person.id)}">Following · Unfollow</button>`;
                } else if (!status) {
                    action = `<button class="btn small" data-follow-back="${escapeHTML(person.id)}">Follow back</button>`;
                } else if (status === "pending") {
                    action = `<button class="btn secondary small" data-cancel-follow="${escapeHTML(person.id)}">Requested · Cancel</button>`;
                } else {
                    action = `<button class="btn secondary small" data-unfollow="${escapeHTML(person.id)}">Following</button>`;
                }
                return `<article class="person-row relationship-person" data-person="${escapeHTML(person.id)}"><a class="relationship-person-link" href="../profile/?id=${encodeURIComponent(person.id)}"><img class="avatar" src="${escapeHTML(avatar)}" alt="" loading="lazy"><span class="person-info"><strong>${escapeHTML(name)}</strong><span class="person-handle">@${escapeHTML(person.username || "member")}</span><span class="person-bio">${escapeHTML(person.bio || "")}</span></span></a><div class="relationship-actions">${action}<a class="btn secondary small" href="../profile/?id=${encodeURIComponent(person.id)}">View</a></div></article>`;
            }).join("");
        }
        async function load() {
            list.innerHTML = '<p class="muted">Loading people from Supabase…</p>';
            try {
                await api.currentUser();
                people = isFollowingPage ? await api.getFollowing(null, {limit: 200}) : await api.getFollowers(null, {limit: 200});
                render();
            } catch (error) {
                list.innerHTML = `<div class="relationship-empty"><h2>Couldn’t load people</h2><p>${escapeHTML(error.message || "Check your connection and Supabase policies, then retry.")}</p><button class="btn" type="button" data-retry-people>Try again</button></div>`;
                if (count) count.textContent = "Unavailable";
            }
        }
        search?.addEventListener("input", render);
        list.addEventListener("click", async event => {
            const button = event.target.closest("button[data-follow-back],button[data-unfollow],button[data-cancel-follow],button[data-retry-people]");
            if (!button) return;
            if (button.hasAttribute("data-retry-people")) { await load(); return; }
            const targetId = button.dataset.followBack || button.dataset.unfollow || button.dataset.cancelFollow;
            if (!targetId) return;
            button.disabled = true;
            try {
                const expected = button.dataset.followBack ? null : button.dataset.cancelFollow ? "pending" : "accepted";
                const result = await api.toggleFollow(targetId, expected);
                if (result?.changedElsewhere) toast("Follow status refreshed. No changes made.");
                else if (result?.status === "pending") toast("Follow request sent.");
                else if (result?.following) toast("You are now following this account.");
                else toast(expected === "pending" ? "Follow request cancelled." : "You unfollowed this account.");
                await load();
            } catch (error) {
                button.disabled = false;
                toast(error.message || "Couldn’t update follow status.");
            }
        });
        await load();
    });
})();
