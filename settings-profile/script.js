/**
 * Profile editor enhancements.
 * Shared loading and Supabase writes remain in js/app.js / js/api.js.
 */
(() => {
    const form = document.querySelector("form[data-profile-edit-form]");
    if (!form) return;

    const avatarInput = form.elements.namedItem("avatar_url");
    const coverInput = form.elements.namedItem("cover_url");
    const nameInput = form.elements.namedItem("full_name");

    function makePreview(label, kind) {
        const preview = document.createElement("div");
        preview.className = `profile-edit-preview profile-edit-preview-${kind}`;
        preview.setAttribute("aria-live", "polite");
        preview.style.cssText = kind === "avatar"
            ? "display:flex;align-items:center;gap:12px;margin-top:10px;"
            : "display:grid;gap:8px;margin-top:10px;";
        const caption = document.createElement("span");
        caption.className = "muted tiny";
        caption.textContent = label;
        preview.append(caption);
        return preview;
    }

    const avatarPreview = makePreview("Avatar preview", "avatar");
    const coverPreview = makePreview("Cover preview", "cover");
    avatarInput?.closest(".form-field")?.append(avatarPreview);
    coverInput?.closest(".form-field")?.append(coverPreview);

    function updateImagePreview(input, container, kind) {
        if (!input || !container) return;
        container.querySelectorAll("img, .preview-empty").forEach(node => node.remove());
        const rawUrl = input.value.trim();
        if (!rawUrl) {
            const empty = document.createElement("span");
            empty.className = "preview-empty muted tiny";
            empty.textContent = "No image URL set";
            container.append(empty);
            return;
        }

        let parsed;
        try {
            parsed = new URL(rawUrl);
        } catch {
            const invalid = document.createElement("span");
            invalid.className = "preview-empty muted tiny";
            invalid.textContent = "Enter a valid HTTPS image URL to preview it.";
            container.append(invalid);
            return;
        }
        if (parsed.protocol !== "https:") {
            const invalid = document.createElement("span");
            invalid.className = "preview-empty muted tiny";
            invalid.textContent = "Image URLs must use HTTPS.";
            container.append(invalid);
            return;
        }

        const image = document.createElement("img");
        image.src = parsed.href;
        image.alt = kind === "avatar" ? "Avatar preview" : "Cover image preview";
        image.loading = "lazy";
        image.style.cssText = kind === "avatar"
            ? "width:64px;height:64px;border-radius:50%;object-fit:cover;border:1px solid var(--border, #ddd);"
            : "width:100%;max-width:420px;height:110px;border-radius:12px;object-fit:cover;border:1px solid var(--border, #ddd);";
        image.addEventListener("error", () => {
            image.remove();
            const failed = document.createElement("span");
            failed.className = "preview-empty muted tiny";
            failed.textContent = "This image could not be loaded. Check the URL and permissions.";
            container.append(failed);
        }, { once: true });
        container.append(image);
    }

    avatarInput?.addEventListener("input", () => updateImagePreview(avatarInput, avatarPreview, "avatar"));
    coverInput?.addEventListener("input", () => updateImagePreview(coverInput, coverPreview, "cover"));
    updateImagePreview(avatarInput, avatarPreview, "avatar");
    updateImagePreview(coverInput, coverPreview, "cover");

    // Keep username entry predictable while preserving the accepted characters.
    const usernameInput = form.elements.namedItem("username");
    usernameInput?.addEventListener("blur", () => {
        usernameInput.value = usernameInput.value.trim().replace(/^@+/, "");
    });

    nameInput?.setAttribute("aria-describedby", "profile-name-help");
    if (nameInput && !document.getElementById("profile-name-help")) {
        const help = document.createElement("small");
        help.id = "profile-name-help";
        help.className = "muted tiny";
        help.textContent = "Your display name appears on your profile and posts.";
        nameInput.closest(".form-field")?.append(help);
    }
})();

(() => {
    const form = document.querySelector("[data-profile-edit-form]");
    const status = form.querySelector("[data-profile-status]");
    form.addEventListener("profile-loaded", event => {
        const locked = event.detail.is_private !== false;
        status.textContent = locked
            ? "Uploads are off because the media bucket is public. You can still set an HTTPS image URL."
            : "Choose a public image up to 10 MB or paste an HTTPS link. A selected file replaces the link.";
        for (const kind of ["avatar", "cover"]) {
            const file = form.elements[kind + "_file"];
            const url = form.elements[kind + "_url"];
            const preview = form.querySelector(".profile-edit-preview-" + kind);
            file.disabled = locked;
            let blob = null;
            function release() {
                if (blob) URL.revokeObjectURL(blob);
                blob = null;
            }
            file.addEventListener("change", () => {
                release();
                const chosen = file.files[0];
                url.disabled = false;
                preview.querySelector("button")?.remove();
                if (!chosen) return url.dispatchEvent(new Event("input"));
                try { window.SocioUtils.validateUpload(chosen, "post"); }
                catch (error) {
                    file.value = "";
                    url.dispatchEvent(new Event("input"));
                    return window.SocioUtils.toast(error.message, "error");
                }
                url.disabled = true;
                blob = URL.createObjectURL(chosen);
                const image = document.createElement("img");
                image.alt = "Selected " + kind;
                image.src = blob;
                image.style.cssText = "max-width:100%;max-height:150px;object-fit:cover;border-radius:12px";
                const clear = document.createElement("button");
                clear.type = "button";
                clear.textContent = "Undo selection";
                clear.className = "btn secondary small";
                clear.onclick = () => {
                    file.value = "";
                    clear.remove();
                    file.dispatchEvent(new Event("change"));
                };
                preview.replaceChildren(image, clear);
            });
            url.dispatchEvent(new Event("input"));
            window.addEventListener("pagehide", release, { once: true });
        }
    });
})();
