/** Existing conversation page, connected to the same Supabase messages API as Inbox. */
document.addEventListener("DOMContentLoaded", async () => {
    if (window.sgxSession && !(await window.sgxSession)) return;
    const api = window.SocioAPI;
    const db = window.socioSupabase;
    const stream = document.getElementById("chat-stream");
    const form = document.getElementById("chat-form");
    const input = document.getElementById("chat-input");
    const name = document.querySelector("[data-chat-name]");
    const handle = document.querySelector("[data-chat-handle]");
    const avatar = document.querySelector("[data-chat-participant] img.avatar");
    if (!api || !stream || !form) return;
    const escapeHTML = value => window.SocioUtils.escapeHTML(String(value ?? ""));
    const safeMediaURL = value => escapeHTML(window.SocioUtils.safeMediaURL(value));
    const otherId = new URLSearchParams(location.search).get("to");
    if (!otherId || !/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(otherId)) {
        stream.innerHTML = '<p class="muted">Choose a conversation from <a href="../messages/">Messages</a>.</p>';
        form.hidden = true;
        return;
    }
    let selfId;
    try {
        selfId = (await api.currentUser()).id;
        if (selfId === otherId) throw new Error("Choose another person to message.");
        const profile = await api.getProfile(otherId);
        name.textContent = profile?.full_name || profile?.username || "Account";
        handle.textContent = profile?.username ? `@${profile.username}` : "Conversation";
        if (avatar) avatar.src = window.SocioUtils.safeMediaURL(profile?.avatar_url) || "../assets/avatars/default.svg";
    } catch (error) {
        stream.textContent = error.message || "Conversation unavailable.";
        form.hidden = true;
        return;
    }
    let lastMarkup = null;
    let refreshing = false;
    let loadedMessages = [];
    const search = document.createElement("input");
    search.type = "search";
    search.maxLength = 100;
    search.placeholder = "Search the latest 100 messages…";
    search.setAttribute("aria-label", "Search recent conversation messages");
    search.style.width = "100%";
    stream.before(search);
    const renderMessages = messages => {
        const filtered = messages.filter(row => window.SocioUtils.messageMatches(row, search.value));
        return filtered.length ? filtered.map(row =>
            `<div class="chat-bubble ${row.sender_id === selfId ? "mine" : ""}">${escapeHTML(row.content || "")}${safeMediaURL(row.media_url) ? `<p><a target="_blank" rel="noopener noreferrer" href="${safeMediaURL(row.media_url)}">Open private attachment</a></p>` : (row.media_url || row.attachmentUnavailable) ? '<p class="muted tiny">Attachment unavailable</p>' : ""}${row.sender_id === selfId ? `<small class="muted tiny">${row.is_read ? "Seen" : "Sent"}</small>` : ""}</div>`
        ).join("") : `<p class="muted">${search.value.trim() ? "No matching text in the latest messages." : "No messages yet. Say hello."}</p>`;
    };
    function acknowledge() {
        const visible = () => !document.hidden && !search.value.trim() && stream.isConnected;
        if (visible()) void api.markMessagesRead(otherId, loadedMessages.filter(m => !m.is_read && m.receiver_id === selfId), visible)
            .catch(() => console.warn("Read receipt unavailable."));
    }
    search.addEventListener("input", () => {
        const markup = renderMessages(loadedMessages);
        stream.innerHTML = markup;
        lastMarkup = markup;
        acknowledge();
    });
    async function refresh() {
        if (refreshing || document.visibilityState !== "visible") return;
        refreshing = true;
        try {
            const messages = await api.getMessages(otherId, { limit: 100, markRead:false });
            loadedMessages = messages;
            const markup = renderMessages(messages);
            if (markup !== lastMarkup) {
                const wasAtBottom = stream.scrollHeight - stream.scrollTop - stream.clientHeight < 80;
                stream.innerHTML = markup;
                lastMarkup = markup;
                if (wasAtBottom && !search.value.trim()) stream.scrollTop = stream.scrollHeight;
            }
            acknowledge();
        } catch (error) {
            if (lastMarkup === null) stream.textContent = error.message || "Couldn't load conversation.";
        } finally { refreshing = false; }
    }
    form.addEventListener("submit", async event => {
        event.preventDefault();
        const original = input.value;
        const text = original.trim();
        if (!text) return;
        const button = form.querySelector("button");
        if (button?.disabled) return;
        if (button) button.disabled = true;
        try {
            await api.sendMessage({ receiverId: otherId, content: text });
            if (input.value === original) input.value = "";
            await refresh();
        } catch (error) {
            if (window.SocioUtils?.toast) window.SocioUtils.toast(error.message || "Couldn't send message.", "error");
        } finally { if (button) button.disabled = false; }
    });
    await refresh();
    if (window.SgxLiveRefresh?.create) {
        const monitor = window.SgxLiveRefresh.create({
            db, userId: selfId, channelName: `sgx-chat-${selfId}-${otherId}`,
            filters: [
                { event: "*", schema: "public", table: "messages", filter: `sender_id=eq.${selfId}` },
                { event: "*", schema: "public", table: "messages", filter: `receiver_id=eq.${selfId}` }
            ],
            localKinds: ["message", "message-read"], onRefresh: refresh
        });
        window.addEventListener("pagehide", () => monitor.dispose(), { once: true });
    } else {
        const timer = window.setInterval(refresh, 30000);
        document.addEventListener("visibilitychange", refresh);
        window.addEventListener("focus", refresh);
        let channel = null;
        if (db?.channel) {
            try {
                channel = db.channel(`sgx-chat-${selfId}-${otherId}`)
                    .on("postgres_changes", { event: "*", schema: "public", table: "messages", filter: `sender_id=eq.${selfId}` }, refresh)
                    .on("postgres_changes", { event: "*", schema: "public", table: "messages", filter: `receiver_id=eq.${selfId}` }, refresh)
                    .subscribe();
            } catch (error) { console.warn("Chat Realtime unavailable; using refresh fallback:", error); }
        }
        window.addEventListener("pagehide", () => {
            clearInterval(timer);
            document.removeEventListener("visibilitychange", refresh);
            window.removeEventListener("focus", refresh);
            if (channel) db?.removeChannel(channel);
        }, { once: true });
    }
});
