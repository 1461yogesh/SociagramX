/**
 * Shared Supabase authentication/session handling for SociagramX.
 */
(() => {
    const supabaseClient = () => window.socioSupabase;
    const recoveryCallbackAtLoad = (() => {
        const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
        const search = new URLSearchParams(window.location.search);
        return hash.get("type") === "recovery" || search.has("code");
    })();

    const paths = {
        login: "../login/",
        dashboard: "../dashboard/index.html",
        signup: "../signup/"
    };

    const getBasePath = () => {
        const parts = window.location.pathname.split("/").filter(Boolean);
        const page = parts[parts.length - 1] || "";
        if (page.endsWith(".html")) parts.pop();
        if (parts.length && parts[parts.length - 1] !== "") parts.pop();
        return "/" + (parts.length ? parts.join("/") + "/" : "");
    };

    const showMessage = (message, type = "error") => {
        const notice = document.getElementById("notice");
        if (!notice) return;
        notice.textContent = message;
        notice.classList.add("show");
        notice.dataset.type = type;
        notice.setAttribute("role", "status");
    };

    const readCaptchaToken = () => {
        const response = document.querySelector('[name="cf-turnstile-response"]');
        return response?.value || window.socioTurnstileToken || null;
    };

    const getCaptchaToken = () => {
        const token = readCaptchaToken();
        if (!window.SOCIOGRAMX_CONFIG?.TURNSTILE_SITE_KEY ||
            window.SOCIOGRAMX_CONFIG.TURNSTILE_SITE_KEY.includes("YOUR_CLOUDFLARE")) {
            throw new Error("Turnstile is not configured. Add the Cloudflare site key in js/config.js before using authentication.");
        }
        if (!token) {
            throw new Error("Please complete the bot-protection check.");
        }
        return token;
    };

    const initCaptcha = () => {
        const container = document.getElementById("captcha-widget");
        const key = window.SOCIOGRAMX_CONFIG?.TURNSTILE_SITE_KEY;
        if (!container || !key || key.includes("YOUR_CLOUDFLARE")) {
            if (container) {
                container.innerHTML = '<p class="tiny muted">CAPTCHA setup required: add your Turnstile site key in js/config.js.</p>';
            }
            return;
        }

        const render = () => {
            if (!window.turnstile || container.dataset.rendered) return;
            container.dataset.rendered = "true";
            window.socioTurnstileWidgetId = window.turnstile.render(container, {
                sitekey: key,
                callback: token => { window.socioTurnstileToken = token; },
                "expired-callback": () => { window.socioTurnstileToken = null; },
                "error-callback": () => {
                    window.socioTurnstileToken = null;
                    showMessage("CAPTCHA could not load. Refresh and try again.");
                }
            });
        };
        let attempts = 0;
        const waitForTurnstile = () => {
            if (window.turnstile) return render();
            if (attempts++ < 50) window.setTimeout(waitForTurnstile, 200);
            else if (supabaseClient()) showMessage("Verification could not load. Check your connection and refresh.");
        };
        waitForTurnstile();
    };

    const handleAuthForm = async event => {
        event.preventDefault();
        const form = event.currentTarget;
        const kind = form.dataset.authForm;
        if (form.getAttribute("aria-busy") === "true") return;
        const client = supabaseClient();

        if (!client) {
            showMessage("Supabase is not configured yet. Add your project URL and publishable key in js/config.js.", "error");
            return;
        }

        form.setAttribute("aria-busy", "true");
        const submitButton = form.querySelector('button[type="submit"], button:not([type])');
        if (submitButton) {
            submitButton.disabled = true;
            submitButton.dataset.originalText = submitButton.textContent;
            submitButton.textContent = "Please wait…";
        }

        try {
            let result;
            const email = document.getElementById("email")?.value.trim();
            const password = document.getElementById("password")?.value;
            const captchaToken = kind === "update-password" ? null : getCaptchaToken();

            if (kind === "login") {
                result = await client.auth.signInWithPassword({
                    email,
                    password,
                    options: captchaToken ? { captchaToken } : undefined
                });
                if (result.error) throw result.error;
                window.location.href = "../dashboard/index.html";
                return;
            }

            if (kind === "signup") {
                const fullName = document.getElementById("full-name")?.value.trim();
                const username = document.getElementById("username")?.value.trim().toLowerCase();

                if (!fullName || fullName.length > 100) throw new Error("Enter a name of up to 100 characters.");
                if (!/^[a-z0-9_]{3,30}$/.test(username || "")) {
                    throw new Error("Username must be 3–30 characters using letters, numbers, or underscores.");
                }

                const { data: existing, error: usernameError } = await client
                    .from("profiles")
                    .select("id")
                    .eq("username", username)
                    .maybeSingle();

                if (usernameError && usernameError.code !== "42501") throw usernameError;
                if (existing) throw new Error("That username is already taken. Please choose another.");

                result = await client.auth.signUp({
                    email,
                    password,
                    options: {
                        captchaToken: captchaToken || undefined,
                        data: { full_name: fullName, username },
                        emailRedirectTo: new URL("../dashboard/index.html", window.location.href).href
                    }
                });
                if (result.error) throw result.error;

                showMessage(
                    result.data.session
                        ? "Account created! Taking you to SociagramX…"
                        : "Account created. Check your email to confirm your address before signing in.",
                    "success"
                );
                if (result.data.session) {
                    window.setTimeout(() => { window.location.href = "../dashboard/index.html"; }, 900);
                }
                return;
            }

            if (kind === "forgot-password") {
                result = await client.auth.resetPasswordForEmail(email, {
                    redirectTo: new URL("../update-password/", window.location.href).href,
                    captchaToken: captchaToken || undefined
                });
                if (result.error) throw result.error;
                showMessage("If an account exists for that email, a password reset link will be sent.", "success");
                return;
            }

            if (kind === "update-password") {
                if (!isRecoveryCallback()) {
                    throw new Error("Open the password-reset link from your email, or request a new one.");
                }
                if (typeof password !== "string" || password.length < 8) {
                    throw new Error("Your password must be at least 8 characters long.");
                }
                const { data: currentSession, error: sessionError } = await client.auth.getSession();
                if (sessionError) throw sessionError;
                if (!currentSession?.session) {
                    throw new Error("Your password-reset session is missing or expired. Request a new reset link.");
                }
                const confirmation = document.getElementById("confirm-password")?.value;
                if (confirmation !== undefined && confirmation !== password) {
                    throw new Error("Your password and confirmation do not match.");
                }
                result = await client.auth.updateUser({ password });
                if (result.error) throw result.error;
                const signedOut = await client.auth.signOut({ scope: "local" });
                if (signedOut.error) {
                    showMessage("Password updated. Please sign out from Settings before signing in again.", "success");
                    return;
                }
                showMessage("Password updated. Redirecting to sign in…", "success");
                window.setTimeout(() => { window.location.href = "../login/"; }, 1200);
            }
        } catch (error) {
            showMessage(error?.message || "Authentication failed. Please try again.");
            if (window.turnstile && window.socioTurnstileWidgetId !== undefined) {
                window.turnstile.reset(window.socioTurnstileWidgetId);
            }
            window.socioTurnstileToken = null;
        } finally {
            form.removeAttribute("aria-busy");
            if (submitButton) {
                submitButton.disabled = false;
                submitButton.textContent = submitButton.dataset.originalText || "Continue";
            }
        }
    };

    const handleGoogleLogin = async () => {
        const client = supabaseClient();
        if (!client) {
            showMessage("Add your Supabase URL and publishable key in js/config.js first.");
            return;
        }
        try {
            const { error } = await client.auth.signInWithOAuth({
                provider: "google",
                options: {
                    redirectTo: new URL("../dashboard/index.html", window.location.href).href,
                    queryParams: { access_type: "offline", prompt: "consent" }
                }
            });
            if (error) throw error;
        } catch (error) {
            showMessage(error?.message || "Google sign-in failed.");
        }
    };


    const handleLogout = async button => {
        const client = supabaseClient();
        if (!client) {
            showMessage("Supabase is not configured. Please check js/config.js.");
            return;
        }

        const originalText = button.textContent;
        button.disabled = true;
        button.textContent = "Signing out…";

        try {
            const { error } = await client.auth.signOut({ scope: "local" });
            if (error) throw error;
            const page = document.body.dataset.page || "";
            window.location.replace(page === "home" ? "login/" : "../login/");
        } catch (error) {
            console.error("SociagramX sign-out failed.", error);
            button.disabled = false;
            button.textContent = originalText;
            showMessage(error?.message || "Could not sign out. Please try again.");
        }
    };

    const isRecoveryCallback = () => recoveryCallbackAtLoad;

    const initSession = async () => {
        const client = supabaseClient();
        const page = document.body.dataset.page || "";
        const publicPages = ["login", "signup", "forgot-password", "update-password", "legal/privacy", "legal/terms"];
        if (window.sgxSession) return;
        const requiresSession = !publicPages.includes(page);
        const isRecoveryPage = page === "update-password";

        if (!client) {
            if (publicPages.includes(page)) {
                showMessage(!window.supabase ? "The sign-in service failed to load. Check your connection and reload." : "Setup required. Use Local Supabase setup on the login page or restore the publishable key in js/config.js.");
            }
            return;
        }

        try {
            const { data, error } = await client.auth.getSession();
            if (error) throw error;
            const session = data?.session || null;

            if (isRecoveryPage) {
                if (!session || !isRecoveryCallback()) {
                    showMessage("This password-reset link is invalid or expired. Request a new one.");
                    const form = document.getElementById("auth-form");
                    if (form) {
                        form.querySelectorAll("input, button").forEach(control => { control.disabled = true; });
                    }
                    window.setTimeout(() => { window.location.href = "../forgot-password/"; }, 2200);
                    return;
                }
            } else if (requiresSession && !session) {
                window.location.replace(page === "home" ? "login/" : "../login/");
                return;
            } else if (session && ["login", "signup"].includes(page) && !new URLSearchParams(location.search).has("reauth")) {
                window.location.replace("../dashboard/index.html");
                return;
            }

            const { data: subscription } = client.auth.onAuthStateChange((event, nextSession) => {
                if (event === "SIGNED_OUT" && !publicPages.includes(page)) {
                    window.location.replace(page === "home" ? "login/" : "../login/");
                    return;
                }
                if (requiresSession && !nextSession) {
                    window.location.replace(page === "home" ? "login/" : "../login/");
                }
                if (isRecoveryPage && event === "PASSWORD_RECOVERY" && !nextSession) {
                    window.location.replace("../forgot-password/");
                }
            });
            window.addEventListener("pagehide", () => subscription?.subscription?.unsubscribe(), { once: true });
        } catch (error) {
            console.error("SociagramX session initialization failed.", error);
            if (requiresSession) {
                window.location.replace(page === "home" ? "login/" : "../login/");
            } else if (isRecoveryPage) {
                showMessage("We couldn't verify this reset link. Request a new password-reset link.");
                const form = document.getElementById("auth-form");
                if (form) form.querySelectorAll("input, button").forEach(control => { control.disabled = true; });
            }
        }
    };

    document.addEventListener("DOMContentLoaded", () => {
        document.getElementById("auth-form")?.addEventListener("submit", handleAuthForm);
        document.getElementById("google-login")?.addEventListener("click", handleGoogleLogin);
        document.querySelectorAll("[data-logout]").forEach(button => {
            button.addEventListener("click", () => handleLogout(button));
        });
        initCaptcha();
        initSession();
    });

    window.SocioAuth = { showMessage };
})();
