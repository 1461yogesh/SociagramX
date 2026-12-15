document.addEventListener("DOMContentLoaded", async () => {
    const userId = await window.sgxSession;
    if (!userId) return;
    const api = window.SocioAPI;
    const { escapeHTML: esc, safeMediaURL, toast } = window.SocioUtils;
    const list = document.querySelector("[data-request-list]");
    const search = document.querySelector("[data-request-search]");
    const count = document.querySelector("[data-request-count]");
    const busy = new Set();
    let requests = [];
    let revision = 0;
    let loaded = false;

    function render() {
        const term = search.value.trim().toLowerCase().replace(/^@/, "");
        const rows = requests.filter(row => !term || [row.profiles?.username, row.profiles?.full_name]
            .some(value => String(value || "").toLowerCase().includes(term)));
        count.textContent = rows.length + (rows.length === 1 ? " request" : " requests");
        if (!rows.length) {
            list.innerHTML = term ? "<p>No matching requests. Try another name.</p>"
                : '<div class="relationship-empty"><h2>No pending requests</h2><p>New follow requests will appear here.</p></div>';
            return;
        }
        list.innerHTML = rows.map(row => {
            const person = row.profiles || {};
            const name = person.full_name || person.username || "Member";
            const avatar = safeMediaURL(person.avatar_url) || "../assets/avatars/default.svg";
            const disabled = busy.has(row.follower_id) ? "disabled" : "";
            return `<article class="person-row relationship-person" data-request="${esc(row.follower_id)}">
                <a class="relationship-person-link" href="../profile/?id=${encodeURIComponent(row.follower_id)}">
                    <img class="avatar" src="${esc(avatar)}" alt="" loading="lazy">
                    <span class="person-info"><strong>${esc(name)}</strong>
                    <span class="person-handle">@${esc(person.username || "member")}</span>
                    <span class="person-bio">Requested ${esc(new Date(row.created_at).toLocaleDateString())}</span></span>
                </a>
                <div class="relationship-actions">
                    <button class="btn small" data-approve ${disabled}>Accept</button>
                    <button class="btn secondary small" data-decline ${disabled}>Decline</button>
                </div>
            </article>`;
        }).join("");
    }

    async function refresh() {
        const seq = ++revision;
        try {
            const next = await api.getFollowRequests();
            if (seq !== revision) return;
            if (loaded && JSON.stringify(next) === JSON.stringify(requests)) return;
            loaded = true;
            requests = next;
            render();
        } catch {
            if (seq !== revision) return;
            count.textContent = "Refresh failed";
            if (!loaded) list.innerHTML = '<p>Couldn’t load requests.</p><button class="btn" data-retry>Retry</button>';
        }
    }
    search.addEventListener("input", () => { if (loaded) render(); });
    list.addEventListener("click", async event => {
        if (event.target.closest("[data-retry]")) return refresh();
        const button = event.target.closest("[data-approve],[data-decline]");
        const id = button?.closest("[data-request]")?.dataset.request;
        if (!id || busy.has(id)) return;
        busy.add(id);
        render();
        try {
            const approve = button.hasAttribute("data-approve");
            if (approve) await api.approveFollowRequest(id);
            else await api.declineFollowRequest(id);
            revision++;
            requests = requests.filter(row => row.follower_id !== id);
            toast(approve ? "Follow request accepted." : "Follow request declined.");
        } catch (error) {
            toast(error.message || "Couldn’t update this request.", "error");
            void refresh();
        } finally {
            busy.delete(id);
            render();
        }
    });
    const monitor = window.SgxLiveRefresh.create({
        db: window.socioSupabase, userId, channelName: "requests-" + userId,
        filters: [{ event: "*", schema: "public", table: "follows", filter: "following_id=eq." + userId }],
        onRefresh: refresh
    });
    window.addEventListener("pagehide", () => monitor.dispose(), { once: true });
    await refresh();
});
