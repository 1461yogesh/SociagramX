(() => {
  const test = document.getElementById("write-check");
  const save = document.getElementById("save-report");
  const output = document.getElementById("write-results");
  const read = document.getElementById("diagnostic-results");
  const line = (label, state, text) => {
    const row = document.createElement("p");
    const badge = document.createElement("strong");
    badge.className = "status-" + state.toLowerCase();
    badge.textContent = state;
    row.append(badge, " · " + label + " — " + text);
    output.append(row);
  };
  const checks = ["post","like","comment","bookmark"];
  async function database(db) {
    try {
      const {data,error} = await db.rpc("sgx304_write_test");
      if (error || !data) throw Error();
      const done = data.ok === true && data.phase === "rollback";
      const index = done ? checks.length : checks.indexOf(data.phase);
      if (index < 0) throw Error();
      checks.forEach((name,i) => {
        if (i < index) line(name,"PASS","Inserted and read back.");
        else if (i === index) line(name,"FAIL","Write or read failed. Check table policies.");
        else line(name,"WARN","Skipped after earlier failure.");
      });
      line("Database cleanup","PASS","Test transaction rolled back.");
    } catch {
      line("Database","FAIL","No confirmed result. Check the V3.0.4 SQL installation and session.");
    }
  }
  async function storage(db,user) {
    const ready = await db.rpc("sgx304_ready");
    if (ready.error || ready.data !== true) {
      line("File test","WARN","Skipped until private media is configured.");
      return;
    }
    const file = crypto.randomUUID() + ".png";
    const path = user.id + "/diagnostics/" + file;
    const bucket = db.storage.from("media");
    const png = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="), c=>c.charCodeAt(0));
    let stage = "Upload";
    try {
      const upload = await bucket.upload(path,png,{contentType:"image/png",upsert:false,cacheControl:"0"});
      if (upload.error || upload.data?.path !== path) throw Error();
      line(stage,"PASS","Temporary PNG stored.");
      stage = "Signed download";
      const response = await bucket.createSignedUrls([path],60);
      const url = response.data?.[0]?.signedUrl;
      const base = window.SOCIOGRAMX_CONFIG.SUPABASE_URL.replace(/\/$/,"");
      if (response.error || !url?.startsWith(base+"/storage/v1/object/sign/media/"+path+"?token=")) throw Error();
      const fetched = await fetch(url,{cache:"no-store",redirect:"error",credentials:"omit",referrerPolicy:"no-referrer"});
      if (!fetched.ok) throw Error();
      const bytes = new Uint8Array(await fetched.arrayBuffer());
      if (bytes.length !== png.length || !png.every((v,i)=>bytes[i]===v)) throw Error();
      line(stage,"PASS","Downloaded bytes match the upload.");
    } catch {
      line(stage,"FAIL","Check storage access and network connectivity.");
    } finally {
      try {
        const removed = await bucket.remove([path]);
        if (removed.error || !removed.data?.some(item=>item.name===path)) throw Error();
        line("File cleanup","PASS","Storage confirmed deletion.");
      } catch {
        line("File cleanup","WARN","Unconfirmed. Check your own media folder under diagnostics for " + file);
      }
    }
  }
  test.onclick = async () => {
    if (test.disabled || !confirm("Run temporary writes under this account? Stay on this page for file cleanup.")) return;
    test.disabled = save.disabled = true;
    test.textContent = "Testing…";
    output.replaceChildren();
    try {
      const db = window.socioSupabase;
      const {data,error} = await db.auth.getUser();
      if (error || !data?.user?.id) throw Error();
      await database(db);
      await storage(db,data.user);
    } catch {
      line("Test interrupted","WARN","Check your connection and sign in again.");
    } finally {
      test.disabled = save.disabled = false;
      test.textContent = "Run write test";
    }
  };
  save.onclick = () => {
    const summary = Array.from(read.querySelectorAll(".diagnostic-row"),row =>
      row.querySelector("span").textContent+" · "+row.querySelector("strong").textContent);
    const report = ["SociagramX 3.0.4",new Date().toISOString(),...summary,
      output.innerText || "Write test not run", "Not tested here: cross-account access, reports, follow approval and chat delivery."];
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([report.join("\n")],{type:"text/plain"}));
    a.download = "SociagramX-health.txt";
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),5000);
  };
})();
