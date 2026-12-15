(() => {
  const button = document.getElementById("run-checks");
  const results = document.getElementById("diagnostic-results");

  function addResult(label, status, detail) {
    const row = document.createElement("div");
    row.className = "diagnostic-row";
    const state = document.createElement("span");
    state.className = `diagnostic-status ${status === "PASS" ? "status-pass" : status === "WARN" ? "status-warn" : status === "INFO" ? "muted" : "status-fail"}`;
    state.textContent = status;
    const body = document.createElement("div");
    body.className = "diagnostic-detail";
    const heading = document.createElement("strong");
    heading.textContent = label;
    const description = document.createElement("div");
    description.textContent = detail;
    body.append(heading, description);
    row.append(state, body);
    results.append(row);
  }

  button?.addEventListener("click", async () => {
    results.replaceChildren();
    button.disabled = true;
    button.textContent = "Checking…";
    try {
      const config = window.SOCIOGRAMX_CONFIG;
      if (!config || config.DEMO_MODE || !window.socioSupabase) {
        addResult("Supabase client", "FAIL", "Client is not initialized. Add the publishable/anon key in js/config.js locally; never use a service-role key.");
        return;
      }
      addResult("Supabase client", "PASS", "Client initialized for the configured project URL.");

      const db = window.socioSupabase;
      const { data: sessionData, error: sessionError } = await db.auth.getSession();
      if (sessionError) addResult("Auth session", "FAIL", sessionError.message);
      else addResult("Auth session", sessionData?.session ? "PASS" : "WARN", sessionData?.session ? "A session is present. Token values are not displayed." : "No active session. Sign in to test user-scoped RLS.");

      const user = sessionData?.session?.user;
      if (!user || sessionError) {
        addResult("Account checks", "WARN", "Sign in and retry to check account access.");
        return;
      }
      if (user) {
        const profile = await db.from("profiles").select("id,is_private").eq("id", user.id).maybeSingle();
        addResult("Account profile", profile.data ? "PASS" : "FAIL",
          profile.data ? "A profile exists for this account." : "Check profile creation and read policies.");
        const privacy = await db.rpc("sgx_is_private_profile", { target_user_id: user.id });
        const matches = typeof privacy.data === "boolean" && privacy.data === profile.data?.is_private;
        addResult("Follow privacy function", matches ? "PASS" : "WARN",
          matches ? "The function matches your profile setting. Test request approval separately."
            : "Privacy function missing or inconsistent. A missing function permits fallback only for profiles with a readable explicit visibility setting. Check server enforcement separately.");
      }
      const tables = ["profiles", "posts", "reels", "stories", "story_views", "likes", "comments", "hashtags", "post_hashtags", "follows", "messages", "bookmarks", "notifications", "reports", "blocks", "reposts"];
      for (const table of tables) {
        try {
          const { error } = await db.from(table).select("*", { head: true }).limit(1);
          if (error) addResult(`Table: ${table}`, "FAIL", `${error.code ? `${error.code}: ` : ""}${error.message}`);
          else addResult(`Table: ${table}`, "PASS", "Read probe succeeded under the current session and RLS policies.");
        } catch (error) {
          addResult(`Table: ${table}`, "FAIL", error.message || "Request failed.");
        }
      }

      for (const name of ["media", "message-media"]) {
        const chat = name === "message-media";
        const label = chat ? "Message attachments" : "Storage bucket: media";
        try {
          const {data, error} = await db.storage.getBucket(name);
          if (error || data?.id !== name || typeof data.public !== "boolean") {
            addResult(label, "WARN", "This session cannot verify bucket settings. Metadata access may be restricted. " +
              (chat ? "Attachments stay disabled until private storage is confirmed." : "File uploads were not tested."));
          } else if (data.public) {
            addResult(label, chat ? "FAIL" : "WARN", chat
              ? "Public bucket detected. Attachments disabled."
              : "Anyone with a public file URL can open it. Changing profile privacy cannot revoke existing links.");
          } else if (chat) {
            addResult(label, "PASS", "Private flag confirmed. Participant permissions still require a separate test.");
          } else {
            const ready = await db.rpc("sgx304_ready");
            const ok = !ready.error && ready.data === true;
            addResult(label, ok ? "PASS" : "WARN", ok
              ? "Private bucket and signed media policy detected. Run the write test to verify a file."
              : "Private bucket detected. Verify the V3.0.4 policies before uploading.");
          }
        } catch {
          addResult(label, "WARN", "Storage check interrupted. Check connectivity and retry.");
        }
      }
      addResult("Write operations", "INFO", "Write results appear separately below. Run the write test to check database changes and file cleanup.");
    } catch {
      addResult("Connection", "FAIL", "Checks stopped early. Verify connectivity and retry.");
    } finally {
      button.disabled = false;
      button.textContent = "Run checks";
    }
  });
})();
