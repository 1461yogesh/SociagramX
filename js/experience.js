// Enhancements are scoped to a verified account. All writes stay in the shared API.
(() => {
    "use strict";
    const root = new URL("../", document.currentScript.src);
    document.addEventListener("DOMContentLoaded", async () => {
        const userId = await window.sgxSession;
        if (!userId || !window.SocioAPI) return;
        const api = window.SocioAPI;
        const utils = window.SocioUtils;
        const active = () => window.sgxActiveAccount?.() === userId;
        const matchesRoute = (anchor, route) => {
            const url = new URL(anchor.href);
            return url.origin === root.origin && url.pathname.replace(/index\.html$/, "") === root.pathname + route + "/";
        };
        const links = [...document.querySelectorAll(".mobile-nav a, .sidebar .nav-link[href], .top-actions a")];
        for (const link of links) {
            if (matchesRoute(link, document.body.dataset.page)) link.setAttribute("aria-current", "page");
        }
        const targets = ["messages","notifications"].map(route => ({
            route, label: route === "messages" ? "Messages" : "Alerts",
            nodes: links.filter(link => matchesRoute(link, route))
        }));
        async function refreshBadges() {
            if (!active() || document.hidden || !navigator.onLine) return;
            const counts = await api.unreadCounts();
            if (!active()) return;
            for (const {route, label, nodes} of targets) {
                const total = counts[route];
                if (total === null) continue;
                for (const anchor of nodes) {
                    let badge = anchor.querySelector(".unread-count");
                    anchor.setAttribute("aria-label", total ? label + ", " + total + " unread" : label);
                    if (!total) { badge?.remove(); continue; }
                    if (!badge) {
                        badge = document.createElement("sup");
                        badge.className = "unread-count";
                        badge.setAttribute("aria-hidden", "true");
                        anchor.classList.add("has-counter");
                        anchor.append(badge);
                    }
                    badge.textContent = total > 99 ? "99+" : String(total);
                }
            }
        }
        if (targets.some(item => item.nodes.length)) {
            const monitor = window.SgxLiveRefresh.create({
                db: window.socioSupabase, channelName: "sgx-badges-" + userId, userId,
                filters: targets.map(({route}) => ({
                    schema: "public", table: route, event: "*", filter: "receiver_id=eq." + userId
                })),
                localKinds: ["message-read", "notification-read", "block"],
                onRefresh: refreshBadges, intervalMs: 60000
            });
            monitor.schedule(true);
            window.addEventListener("pagehide", () => monitor.dispose(), {once:true});
        }

        const others = document.querySelector("[data-signout-others]");
        others?.addEventListener("click", async () => {
            if (!active() || others.disabled ||
                !confirm("Sign out your other sessions and keep this browser signed in?")) return;
            const status = document.querySelector("[data-session-result]");
            others.disabled = true;
            status.textContent = "Contacting account service…";
            try {
                const result = await window.socioSupabase.auth.signOut({ scope: "others" });
                if (result.error) throw result.error;
                status.textContent = "Other sessions signed out. Existing access tokens may work until they expire.";
            } catch {
                status.textContent = "Couldn’t sign out other sessions. Check your connection and retry.";
            } finally { others.disabled = false; }
        });

        document.addEventListener("error", event => {
            const image = event.target;
            if (!(image instanceof HTMLImageElement)) return;
            if (image.matches(".avatar") && !image.dataset.replaced) {
                image.dataset.replaced = "true";
                image.src = new URL("assets/avatars/default.svg", root).href;
            }
            if (!image.matches(".post-image")) return;
            const frame = image.closest(".photo-frame");
            if (!frame) return;
            frame.querySelector("[data-photo-open]").hidden = true;
            image.hidden = true;
            const retry = document.createElement("button");
            retry.type = "button";
            retry.className = "btn secondary small";
            retry.textContent = "Image unavailable · Retry";
            retry.onclick = () => {
                retry.remove();
                image.hidden = false;
                image.onload = () => { frame.querySelector("[data-photo-open]").hidden = false; };
                image.src = image.src;
            };
            frame.append(retry);
        }, true);

        // A second tap is like-only. Use the normal button so the count follows the server result.
        let previous = null;
        document.addEventListener("pointerup", event => {
            const image = event.target.closest?.(".post-image");
            if (!image || !event.isPrimary || event.button !== 0) { previous = null; return; }
            const now = performance.now();
            if (previous?.image === image && now - previous.time < 340 &&
                Math.hypot(previous.x - event.clientX, previous.y - event.clientY) < 30) {
                previous = null;
                const like = image.closest("[data-post]")?.querySelector("[data-like]");
                if (like && !like.disabled && like.getAttribute("aria-pressed") === "false") {
                    like.click();
                }
            } else {
                previous = {image, x:event.clientX, y:event.clientY, time:now};
            }
        });
        window.addEventListener("sgx:liked", event => {
            const frame = event.detail?.querySelector(".photo-frame");
            if (!frame || frame.querySelector(".like-heart")) return;
            const heart = document.createElement("span");
            heart.className = "like-heart";
            heart.setAttribute("aria-hidden", "true");
            heart.textContent = "♥";
            frame.append(heart);
            setTimeout(() => heart.remove(), 800);
        });

        const feed = document.getElementById("feed-posts") || document.getElementById("search-results");
        if (!feed) return;
        const dialog = document.createElement("dialog");
        dialog.className = "photo-viewer";
        dialog.setAttribute("aria-label", "Full photo");
        dialog.innerHTML = `<div class="viewer-toolbar">
            <span class="viewer-name"></span>
            <button type="button" aria-label="Zoom out" data-minus>−</button>
            <button type="button" aria-label="Reset zoom" data-reset>100%</button>
            <button type="button" aria-label="Zoom in" data-plus>+</button>
            <button type="button" aria-label="Close photo" data-close autofocus>×</button>
        </div><div class="viewer-scroll" tabindex="0"><img alt=""></div>`;
        document.body.append(dialog);
        const photo = dialog.querySelector("img");
        const viewport = dialog.querySelector(".viewer-scroll");
        let zoom = 1;
        function adjust(value) {
            zoom = Math.min(4, Math.max(1, value));
            dialog.querySelector("[data-reset]").textContent = Math.round(zoom * 100) + "%";
            dialog.querySelector("[data-minus]").disabled = zoom === 1;
            dialog.querySelector("[data-plus]").disabled = zoom === 4;
            if (!photo.naturalWidth || !viewport.clientWidth) return;
            const {naturalWidth:w, naturalHeight:h} = photo;
            const ratio = Math.min(viewport.clientWidth / w, viewport.clientHeight / h);
            photo.style.width = Math.floor(w * ratio * zoom) + "px";
            photo.style.height = Math.floor(h * ratio * zoom) + "px";
            viewport.scrollLeft = (viewport.scrollWidth - viewport.clientWidth) / 2;
            viewport.scrollTop = (viewport.scrollHeight - viewport.clientHeight) / 2;
        }
        photo.onload = () => adjust(zoom);
        photo.onerror = () => {
            if (dialog.open) { dialog.close(); utils.toast("Photo unavailable. Try again.", "error"); }
        };
        dialog.querySelector("[data-minus]").onclick = () => adjust(zoom - .5);
        dialog.querySelector("[data-plus]").onclick = () => adjust(zoom + .5);
        dialog.querySelector("[data-reset]").onclick = () => adjust(1);
        dialog.querySelector("[data-close]").onclick = () => dialog.close();
        dialog.addEventListener("keydown", event => {
            if (["+", "=", "-", "0"].includes(event.key) && !event.ctrlKey && !event.metaKey) {
                event.preventDefault();
                adjust(event.key === "0" ? 1 : zoom + (event.key === "-" ? -.5 : .5));
            }
        });
        dialog.addEventListener("close", () => {
            document.body.classList.remove("viewing-photo");
            photo.removeAttribute("src");
        });
        window.addEventListener("resize", () => { if (dialog.open) adjust(zoom); });
        feed.addEventListener("click", event => {
            const trigger = event.target.closest("[data-photo-open]");
            if (!trigger || !active()) return;
            const image = trigger.closest(".photo-frame").querySelector(".post-image");
            const source = utils.safeMediaURL(image.currentSrc || image.src);
            if (!source) return;
            if (!dialog.showModal) { window.open(source, "_blank", "noopener,noreferrer"); return; }
            dialog.querySelector(".viewer-name").textContent = image.alt;
            photo.alt = image.alt;
            photo.src = source;
            document.body.classList.add("viewing-photo");
            dialog.showModal();
            adjust(1);
        });
    });
})();
