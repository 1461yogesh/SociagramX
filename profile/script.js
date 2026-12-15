/**
 * Profile page enhancements. Profile data and posts are loaded by js/app.js.
 */
document.addEventListener("DOMContentLoaded", () => {
    const grid = document.getElementById("feed-posts");
    if (!grid) return;

    // A stale or removed public image should not leave a broken-image icon in the grid.
    grid.addEventListener("error", event => {
        const image = event.target;
        if (!(image instanceof HTMLImageElement) || !image.matches(".profile-grid-item img")) return;
        const tile = image.closest(".profile-grid-item");
        if (!tile || tile.dataset.imageFallback === "true") return;
        tile.dataset.imageFallback = "true";
        const fallback = document.createElement("div");
        fallback.className = "profile-grid-text";
        fallback.textContent = image.alt || "Post media unavailable";
        image.replaceWith(fallback);
    }, true);
});
