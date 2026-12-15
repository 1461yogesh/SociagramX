/**
 * SociagramX Supabase client.
 *
 * Replace the two placeholders with values from Supabase > Project Settings > API.
 * The publishable/anon key is safe for browser use when Row Level Security is enabled.
 * NEVER put a service_role key in frontend code.
 */
(() => {
    const config = window.SOCIOGRAMX_CONFIG = {
        SUPABASE_URL: "https://lmrjtfotscgeowydlyjg.supabase.co",
        SUPABASE_ANON_KEY: "sb_publishable_Cm3zYaSWYbDWbxQbyt_eWg_4MxeOQIz",
        TURNSTILE_SITE_KEY: "0x4AAAAAAFaOoPdWiz-95oPY",
        DEMO_MODE: false
    };

    // Optional local setup for the placeholder distribution. Never accept a privileged key.
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
    const project = new URL(config.SUPABASE_URL).hostname.split(".")[0];
    const keyName = "sgx.public." + project;
    function allowed(value) {
        if (/^sb_publishable_[A-Za-z0-9_-]{16,}$/.test(value)) return true;
        try {
            const parts = value.split(".");
            if (parts.length !== 3) return false;
            const claims = JSON.parse(atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")));
            return claims.role === "anon" && claims.ref === project;
        } catch { return false; }
    }
    if (local && config.SUPABASE_ANON_KEY.includes("YOUR_SUPABASE")) {
        let saved;
        try { saved = localStorage.getItem(keyName); } catch {}
        if (saved && allowed(saved)) config.SUPABASE_ANON_KEY = saved;
        if (document.body?.dataset.page === "login") {
            const panel = document.createElement("details");
            panel.open = !saved;
            panel.className = "local-setup";
            panel.innerHTML = `<summary>Local Supabase setup</summary>
                <form><label for="local-key">Project publishable key</label>
                <p class="tiny muted">Use the public browser key for ${project}. It stays on this browser origin. Never enter a secret or service-role key.</p>
                <input id="local-key" type="password" required autocomplete="off" placeholder="sb_publishable_…">
                <button class="btn small" type="submit">Connect project</button>
                <button type="button" class="btn secondary small" data-clear-key>Clear local key</button>
                <p role="status"></p></form>`;
            document.getElementById("notice")?.after(panel);
            const status = panel.querySelector('[role="status"]');
            const input = panel.querySelector("input");
            panel.querySelector("form").onsubmit = event => {
                event.preventDefault();
                const key = input.value.trim();
                input.value = "";
                if (!allowed(key)) {
                    status.textContent = "Use a publishable key or this project’s legacy anon key.";
                    return;
                }
                try { localStorage.setItem(keyName, key); location.reload(); }
                catch { status.textContent = "Browser storage is unavailable. Configure js/config.js locally."; }
            };
            panel.querySelector("[data-clear-key]").onclick = () => {
                try { localStorage.removeItem(keyName); location.reload(); }
                catch { status.textContent = "Browser storage is unavailable."; }
            };
        }
    }

    const isConfigured =
        config.SUPABASE_URL.startsWith("https://") &&
        !config.SUPABASE_URL.includes("YOUR_PROJECT_REF") &&
        config.SUPABASE_ANON_KEY &&
        allowed(config.SUPABASE_ANON_KEY);

    if (window.supabase && isConfigured) {
        window.socioSupabase = window.supabase.createClient(
            config.SUPABASE_URL,
            config.SUPABASE_ANON_KEY,
            {
                auth: {
                    persistSession: true,
                    autoRefreshToken: true,
                    detectSessionInUrl: true
                }
            }
        );
    } else {
        config.DEMO_MODE = true;
        console.info("SociagramX: add Supabase project credentials in js/config.js to enable live authentication.");
    }
})();
