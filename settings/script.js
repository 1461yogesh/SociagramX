/** Live settings status and local appearance preferences. */
document.addEventListener("DOMContentLoaded", async () => {
    if (window.sgxSession && !(await window.sgxSession)) return;
    const text = document.querySelector("[data-backend-status-text]");
    const value = document.querySelector("[data-backend-status-value]");
    try {
        const db = window.socioSupabase;
        if (!db) throw new Error("Supabase configuration is incomplete. Add the publishable/anon key in js/config.js.");
        const { data, error } = await db.auth.getUser();
        if (error) throw error;
        if (!data.user) throw new Error("You are signed out. Sign in to use live account data.");
        if (text) text.textContent = `Signed in as ${data.user.email || "your account"}. Profile and supported features use Supabase.`;
        if (value) value.textContent = "Connected";
    } catch (error) {
        if (text) text.textContent = error.message || "Live account data is unavailable.";
        if (value) value.textContent = "Unavailable";
    }
});
