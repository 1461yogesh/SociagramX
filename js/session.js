// Run after config, before feature modules. RLS remains authoritative for every request.
(() => {
    const root = new URL("../", document.currentScript.src);
    const login = new URL("login/", root);
    const lock = () => document.documentElement.setAttribute("data-verifying", "");
    const reveal = () => document.documentElement.removeAttribute("data-verifying");
    const leave = () => {
        lock();
        location.replace(login.href);
        return null;
    };
    function bounded(request) {
        let timer;
        const timeout = new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error("Authentication timed out")), 15000);
        });
        return Promise.race([request, timeout]).finally(() => clearTimeout(timer));
    }
    function identity(session) {
        try {
            const payload = session.access_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
            const claims = JSON.parse(atob(payload));
            return claims.sub === session.user.id && typeof claims.session_id === "string"
                && claims.session_id ? claims.session_id : null;
        } catch { return null; }
    }
    function unavailable(message) {
        const panel = document.createElement("main");
        panel.className = "content-card session-error";
        const heading = document.createElement("h1");
        heading.textContent = "Can’t open SociagramX";
        const detail = document.createElement("p");
        detail.textContent = message;
        const retry = document.createElement("button");
        retry.className = "btn";
        retry.textContent = "Try again";
        retry.onclick = () => location.reload();
        const signIn = document.createElement("a");
        signIn.href = login.href + "?reauth=1";
        signIn.textContent = "Sign in again";
        panel.append(heading, detail, retry, " ", signIn);
        document.body.replaceChildren(panel);
        reveal();
        return null;
    }
    window.sgxSession = (async () => {
        const auth = window.socioSupabase?.auth;
        if (!auth) return leave();
        try {
            const { data, error } = await bounded(auth.getSession());
            if (error) throw error;
            const session = data?.session;
            if (!session) return leave();
            const id = identity(session);
            if (!id) return unavailable("This session is incomplete. Please sign in again.");
            // Validate the token with Auth before trusting its local session identifier.
            const verified = await bounded(auth.getUser(session.access_token));
            if (verified.error) throw verified.error;
            if (verified.data?.user?.id !== session.user.id) return leave();
            const latest = await bounded(auth.getSession());
            if (latest.error) throw latest.error;
            if (!latest.data?.session) return leave();
            if (identity(latest.data.session) !== id || latest.data.session.user.id !== session.user.id) {
                location.reload();
                return null;
            }
            let active = true;
            window.sgxActiveAccount = () => active ? session.user.id : null;
            auth.onAuthStateChange((event, next) => {
                if (!active) return;
                if (!next || event === "SIGNED_OUT") {
                    active = false;
                    try { sessionStorage.removeItem("sx-post-draft:" + session.user.id); } catch {}
                    leave();
                }
                else if (identity(next) !== id || next.user.id !== session.user.id) {
                    active = false;
                    try { sessionStorage.removeItem("sx-post-draft:" + session.user.id); } catch {}
                    lock();
                    location.reload();
                }
            });
            addEventListener("pagehide", lock);
            addEventListener("pageshow", event => {
                if (event.persisted) location.reload();
            });
            if (!active) return null;
            reveal();
            return session.user.id;
        } catch {
            return unavailable("We couldn’t verify your session. Check your connection and retry, or sign in again.");
        }
    })();
})();
