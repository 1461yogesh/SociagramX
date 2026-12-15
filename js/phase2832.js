/**
 * SociagramX Phase 30–31: creator insights and mutual connections.
 * Bounded reads from the existing schema; no fabricated metrics or new tables.
 * No persistent/private content is cached by this module.
 */
(() => {
    "use strict";
    document.addEventListener("DOMContentLoaded", async () => {
    if (window.sgxSession && !(await window.sgxSession)) return;
        if (document.body.dataset.page !== "profile") return;
        const api = window.SocioAPI;
        const utils = window.SocioUtils;
        const main = document.querySelector(".main-column");
        const grid = document.getElementById("feed-posts");
        if (!api || !main || !grid) return;
        const escapeHTML = text => utils.escapeHTML(String(text ?? ""));
        const panel = document.createElement("section");
        panel.className = "content-card";
        panel.setAttribute("aria-live", "polite");
        panel.innerHTML = '<p class="muted tiny">Loading social insights…</p>';
        main.insertBefore(panel, grid);

        const asNumber = value => Math.max(0, Number(value) || 0).toLocaleString();
        try {
            const current = await api.currentUser();
            const viewedId = new URLSearchParams(location.search).get("id") || current.id;
            if (viewedId !== current.id) {
                panel.innerHTML = '<h2>Shared connections</h2><p class="muted tiny">Checking accepted relationships visible to your account…</p>';
                const people = await api.getMutualConnections(viewedId, { limit: 8 });
                panel.innerHTML = `<h2>Shared connections</h2><p class="muted tiny">Up to eight accounts you both follow. Pending requests are excluded.</p>
                    ${people.length ? people.map(person => `<a class="person-row" href="../profile/?id=${encodeURIComponent(person.id)}" style="text-decoration:none;color:inherit">
                        <img class="avatar" alt="" loading="lazy" src="${escapeHTML(utils.safeMediaURL(person.avatar_url) || '../assets/avatars/default.svg')}">
                        <span><strong>${escapeHTML(person.full_name || person.username)}</strong><span class="muted tiny"> @${escapeHTML(person.username)}</span></span></a>`).join("")
                        : '<p class="muted tiny">No shared connections found in the visible relationship sample.</p>'}`;
                return;
            }

            panel.innerHTML = '<div class="section-top"><h2>Creator insights</h2><a class="btn small" href="../creator/">Dashboard</a><button class="btn secondary small" type="button" data-refresh-insights>Refresh</button></div><div data-insight-content><p class="muted tiny">Loading your recent engagement…</p></div>';
            const content = panel.querySelector("[data-insight-content]");
            const refreshButton = panel.querySelector("[data-refresh-insights]");
            let running = false;
            const load = async () => {
                if (running) return;
                running = true;
                refreshButton.disabled = true;
                content.textContent = "Loading your recent engagement…";
                try {
                    const info = await api.getCreatorInsights({ days: 30, limit: 100 });
                    content.innerHTML = `<p class="muted tiny">Last 30 days · up to 100 recent posts and 100 recent Reels. Counts reflect stored interactions, not reach or views.</p>
                        <div class="profile-stats" style="display:flex;flex-wrap:wrap;gap:12px">
                            <span><b>${asNumber(info.postsSampled)}</b> posts sampled</span>
                            <span><b>${asNumber(info.reelsSampled)}</b> Reels sampled</span>
                            <span><b>${asNumber(info.postLikes + info.reelLikes)}</b> likes</span>
                            <span><b>${asNumber(info.postComments + info.reelComments)}</b> comments</span>
                            <span><b>${asNumber(info.reposts)}</b> reposts</span>
                        </div>
                        ${info.limited ? '<p class="muted tiny">Your recent content exceeds the sampling limit; totals shown are partial.</p>' : ""}
                        <h3>Top recent posts by recorded interactions</h3>
                        ${info.topPosts.length ? info.topPosts.map(post => `<p><a href="../post/?id=${encodeURIComponent(post.id)}">${escapeHTML(post.text || "View post")}</a> · ${asNumber(post.interactions)} interactions</p>`).join("")
                            : '<p class="muted tiny">No posts recorded in this period.</p>'}`;
                } catch (error) {
                    content.textContent = error.message || "Creator insights are temporarily unavailable.";
                } finally {
                    running = false;
                    refreshButton.disabled = false;
                }
            };
            refreshButton.addEventListener("click", load);
            await load();
        } catch (error) {
            panel.textContent = error.message || "Social insights are currently unavailable.";
        }
    });
})();
