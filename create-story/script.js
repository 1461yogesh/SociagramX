// Render optional text into a still image. The original local file stays intact.
(() => {
    const input = document.querySelector(".main-column input[type=file]");
    const caption = document.getElementById("story-caption");
    const canvas = document.getElementById("story-preview");
    const context = canvas.getContext("2d");
    let current = null;
    let bitmap = null;
    let decoding = null;
    function render() {
        const text = caption.value.trim();
        canvas.hidden = !bitmap || !text;
        const original = input.closest(".form-field").querySelector(".media-preview");
        if (original) original.hidden = !canvas.hidden;
        if (canvas.hidden) return;
        const scale = Math.min(1, 1920 / Math.max(bitmap.width, bitmap.height));
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        const { width, height } = canvas;
        context.drawImage(bitmap, 0, 0, width, height);
        const fontSize = Math.max(1, Math.min(width / 21, height / 12));
        context.font = "600 " + fontSize + "px system-ui";
        const lines = [];
        let line = "";
        for (const char of Array.from(text)) {
            if (line && context.measureText(line + char).width > width * .88) {
                lines.push(line);
                line = "";
            }
            line += char;
        }
        lines.push(line);
        const step = fontSize * 1.32;
        const area = Math.min(height, (lines.length + .8) * step);
        context.fillStyle = "rgba(12,10,22,.76)";
        context.fillRect(0, height - area, width, area);
        context.fillStyle = "white";
        context.textAlign = "center";
        context.textBaseline = "middle";
        lines.forEach((value, index) => context.fillText(value, width / 2,
            height - area + (index + .9) * area / (lines.length + .8), width * .9));
    }
    input.addEventListener("change", () => {
        const file = current = input.files[0];
        bitmap?.close();
        bitmap = null;
        caption.value = "";
        caption.disabled = true;
        caption.placeholder = "Choose a JPG, PNG or WebP photo first";
        render();
        if (!file || !["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 50 * 1024 * 1024) return;
        decoding = createImageBitmap(file).then(image => {
            if (current !== file) return image.close();
            bitmap = image;
            caption.disabled = false;
            caption.placeholder = "Add text to your photo";
        }).catch(() => {
            if (current === file) caption.placeholder = "Photo preview unavailable";
        });
    });
    caption.addEventListener("input", render);
    window.SgxStoryPhoto = {
        async prepare(file) {
            if (!caption.value.trim()) return file;
            await decoding;
            if (file !== current || !bitmap) throw new Error("Choose your photo again.");
            render();
            const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
            if (!blob) throw new Error("Couldn’t prepare this photo. Please retry.");
            return new File([blob], "story.png", { type: "image/png" });
        }
    };
    window.addEventListener("pagehide", () => bitmap?.close(), { once: true });
})();
