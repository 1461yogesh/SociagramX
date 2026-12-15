/**
 * Small shared helpers. Never insert user content with innerHTML without escaping.
 */
window.SocioUtils = {
    toast(message, type = "info") {
        let region = document.getElementById("sx-toast-region");

        if (!region) {
            region = document.createElement("div");
            region.id = "sx-toast-region";
            region.setAttribute("role", "status");
            region.setAttribute("aria-live", "polite");
            Object.assign(region.style, {
                position: "fixed",
                right: "1rem",
                bottom: "1rem",
                zIndex: "99999",
                display: "grid",
                gap: ".5rem",
                maxWidth: "min(26rem, calc(100vw - 2rem))"
            });
            document.body.append(region);
        }

        const toast = document.createElement("div");
        toast.textContent = String(message ?? "");
        toast.dataset.type = type;
        Object.assign(toast.style, {
            padding: ".85rem 1rem",
            borderRadius: ".75rem",
            background: type === "error" ? "#991b1b" : "#18181b",
            color: "#fff",
            boxShadow: "0 8px 28px rgb(0 0 0 / 20%)",
            font: "500 14px/1.45 system-ui, sans-serif"
        });
        region.append(toast);
        window.setTimeout(() => toast.remove(), 3500);
    },
    // Escape HTML attributes separately from URL protocol validation. A correctly
    // escaped javascript: URL is still unsafe as an HTML href.
    safeMediaURL(value) {
        const raw = String(value || "").trim();
        if (!raw) return "";
        try {
            const url = new URL(raw, window.location.href);
            if (url.protocol !== "https:" && url.protocol !== "http:") return "";
            if (/(^|\.)(dicebear\.com|pravatar\.cc)$/i.test(url.hostname)) return "";
            return url.href;
        } catch { return ""; }
    },
    escapeHTML(value = "") {
        return String(value).replace(/[&<>"']/g, character => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        })[character]);
    },

    // Groups existing notifications for presentation; does not create new notifications.
    groupNotificationDays(items, now = new Date()) {
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
        const yesterday = today - 86400000;
        const groups = new Map();
        for (const item of items || []) {
            const time = new Date(item.created_at).getTime();
            const label = time >= today ? "Today" : time >= yesterday ? "Yesterday" : "Earlier";
            if (!groups.has(label)) groups.set(label, []);
            groups.get(label).push(item);
        }
        return [...groups.entries()].map(([label, rows]) => ({ label, items: rows }));
    },

    // A reported target must be a SociagramX post/profile URL on this origin.
    // Accepts a relative URL or absolute URL, including installations in subpaths.
    parseReportTarget(raw, baseURL = window.location.href) {
        const value = String(raw || '').trim();
        if (!value) throw new Error("Add a post or profile link to report.");
        let target, base;
        try { base = new URL(baseURL); target = new URL(value, base); }
        catch { throw new Error("Enter a valid SociagramX post or profile URL."); }
        const id = target.searchParams.get('id');
        const scope = base.pathname.replace(/\/report\/(?:index\.html)?$/i, '/');
        if (target.origin !== base.origin || !target.pathname.startsWith(scope) ||
            !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id || ''))
            throw new Error("Use a valid SociagramX post or profile link containing its ID.");
        if (/\/post\/(?:index\.html)?$/i.test(target.pathname)) return { postId: id, reportedUserId: null };
        if (/\/profile\/(?:index\.html)?$/i.test(target.pathname)) return { postId: null, reportedUserId: id };
        throw new Error("Reports support post and profile links only.");
    },

    // Search only the messages currently loaded from the allowed Supabase conversation.
    messageMatches(message, query) {
        const term = String(query || "").trim().toLocaleLowerCase();
        return !term || String(message?.content || "").toLocaleLowerCase().includes(term);
    },

    // Fail fast before upload; Supabase Storage does not expose byte-progress in this client.
    validateUpload(file, kind) {
        const allowed = {
            post: { "image/jpeg": true, "image/png": true, "image/webp": true, "image/gif": true },
            reel: { "video/mp4": true, "video/webm": true },
            story: { "image/jpeg": true, "image/png": true, "image/webp": true, "image/gif": true,
                "video/mp4": true, "video/webm": true }
        };
        const limits = { post: 10, reel: 100, story: 50 };
        if (!allowed[kind] || !file) throw new Error("Choose a valid media file.");
        if (!allowed[kind][file.type]) throw new Error(kind === "reel"
            ? "Use an MP4 or WebM video."
            : "Use JPG, PNG, WebP or GIF images" + (kind === "story" ? ", or MP4/WebM video." : "."));
        if (!Number.isFinite(file.size) || file.size <= 0 || file.size > limits[kind] * 1024 * 1024)
            throw new Error(`File must be larger than zero and at most ${limits[kind]} MB.`);
        return { kind, sizeMb: (file.size / (1024 * 1024)).toFixed(1), video: file.type.startsWith("video/") };
    },

    formatDate(value) {
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) return "";
        return new Intl.DateTimeFormat(undefined, {
            dateStyle: "medium",
            timeStyle: "short"
        }).format(date);
    },

    relativeTime(value) {
        const date = new Date(value);
        const seconds = Math.round((date.getTime() - Date.now()) / 1000);
        const units = [
            ["year", 31536000],
            ["month", 2592000],
            ["week", 604800],
            ["day", 86400],
            ["hour", 3600],
            ["minute", 60],
            ["second", 1]
        ];
        const formatter = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
        for (const [unit, size] of units) {
            if (Math.abs(seconds) >= size || unit === "second") {
                return formatter.format(Math.round(seconds / size), unit);
            }
        }
    }
};
