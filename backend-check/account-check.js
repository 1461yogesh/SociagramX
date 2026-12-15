(() => {
  const byId = id => document.getElementById(id);
  const input = byId("access-name");
  const output = byId("access-results");
  const run = byId("access-run");
  const save = byId("access-save");
  const reports = [];
  let lastPair;
  const line = (status,message) => {
    const p = document.createElement("p");
    const badge = document.createElement("strong");
    badge.className = status === "INFO" ? "muted" : "status-" + status.toLowerCase();
    badge.textContent = status;
    p.append(badge," · " + message);
    output.append(p);
  };
  async function query(request) {
    const {data,error} = await request;
    if (error || !Array.isArray(data)) throw Error();
    return data;
  }
  async function readFile(db,bucket,path) {
    const origin = window.SOCIOGRAMX_CONFIG.SUPABASE_URL.replace(/\/$/,"");
    const {data,error} = await db.storage.from(bucket).createSignedUrl(path,60);
    if (error || !data?.signedUrl?.startsWith(origin+"/storage/v1/object/sign/"+bucket+"/"+path+"?token=")) return false;
    const response = await fetch(data.signedUrl,{
      headers:{Range:"bytes=0-0"}, redirect:"error", referrerPolicy:"no-referrer",
      credentials:"omit",cache:"no-store"
    });
    if (![200,206].includes(response.status) || !response.body) {
      await response.body?.cancel();
      return false;
    }
    const reader = response.body.getReader();
    try { return Boolean((await reader.read()).value?.length); }
    finally { await reader.cancel(); }
  }
  async function check(db,viewer,owner) {
    const self = viewer===owner.id;
    const block = await db.rpc("sgx304_blocked",{counterpart:owner.id});
    if (block.error || typeof block.data!=="boolean") throw Error();
    const blocked = block.data;
    const follow = self ? [] : await query(db.from("follows").select("status")
      .eq("following_id",owner.id).eq("follower_id",viewer).limit(1));
    const accepted = follow[0]?.status==="accepted";
    const state = self ? "Owner" : blocked ? "Blocked" : accepted ? "Approved follower" :
      follow[0]?.status==="pending" ? "Pending request" : "No approved follow";
    const visible = !blocked && (self || accepted || !owner.is_private);
    line("INFO",state + " · " + (owner.is_private ? "Private profile" : "Public profile"));
    if (!owner.is_private) line("WARN","Use a private test profile to check approval.");
    const origin = window.SOCIOGRAMX_CONFIG.SUPABASE_URL.replace(/\/$/,"");
    const prefix = origin + "/storage/v1/object/public/media/";
    for (const table of ["posts","reels","stories"]) {
      const field = table==="reels" ? "video_url" : "media_url";
      try {
        let q = db.from(table).select("id," + field).eq("user_id",owner.id);
        if (table==="stories") q = q.gt("expires_at",new Date().toISOString());
        const rows = await query(q.order("created_at",{ascending:false}).limit(12));
        if (!visible) {
          line(rows.length ? "FAIL" : "INFO",table + (rows.length
            ? " visible despite restriction." : " hidden. Compare with the owner's baseline to confirm items exist."));
          continue;
        }
        if (!rows.length) {
          line("WARN",table + " — no visible sample. Compare with the owner.");
          continue;
        }
        line("PASS",table + " visible.");
        const file = rows.find(row=>row[field]?.startsWith(prefix+owner.id+"/"+table+"/"));
        const path = file?.[field]?.slice(prefix.length);
        if (!path || !/^[a-f0-9-]{36}\/(posts|reels|stories)\/[a-z0-9_.-]+$/i.test(path)) {
          line("WARN",table+" — no standard file among the latest 12 items.");
          continue;
        }
        const ok = await readFile(db,"media",path);
        line(ok?"PASS":"WARN",table+(ok?" — signed file readable.":" — signed file unavailable."));
      } catch { line("WARN",table+" check incomplete. Retry or check permissions."); }
    }
    if (self) return;
    try {
      const rows = await query(db.from("messages").select("media_url")
        .eq("sender_id",owner.id).eq("receiver_id",viewer).not("media_url","is",null)
        .order("created_at",{ascending:false}).limit(1));
      if (blocked) {
        line(rows.length?"FAIL":"INFO",rows.length?"Blocked attachment row visible.":"No incoming attachment row visible while blocked.");
        return;
      }
      const path = rows[0]?.media_url;
      if (!path?.startsWith(owner.id+"/"+viewer+"/") || !/^[a-f0-9-]{36}\.[a-z0-9]+$/i.test(path.split("/").slice(2).join("/"))) {
        line("WARN","No standard incoming attachment to check.");
        return;
      }
      const ok = await readFile(db,"message-media",path);
      line(ok?"PASS":"WARN",ok?"Incoming attachment readable.":"Attachment unavailable.");
    } catch { line("WARN","Attachment check incomplete."); }
  }
  byId("access-form").onsubmit = async event => {
    event.preventDefault();
    if (run.disabled) return;
    run.disabled = input.disabled = save.disabled = true;
    run.textContent = "Checking…";
    output.replaceChildren();
    try {
      const db = window.socioSupabase;
      const session = await db.auth.getUser();
      const viewer = session.data?.user?.id;
      if (!viewer || session.error) throw Error();
      const name = input.value.trim().replace(/^@/,"");
      if (input.value.trim() && !/^[a-z0-9_]{3,30}$/i.test(name)) {
        line("WARN","Enter an exact username."); return;
      }
      const profiles = await query(db.from("profiles").select("id,is_private")
        .eq(name?"username":"id",name||viewer).limit(1));
      const owner = profiles[0];
      if (!owner || typeof owner.is_private!=="boolean") {
        line("WARN","Profile unavailable. Check the exact username."); return;
      }
      const pair = viewer+"/"+owner.id;
      if (pair!==lastPair) reports.length=0;
      lastPair=pair;
      await check(db,viewer,owner);
      if ((await db.auth.getUser()).data?.user?.id!==viewer) throw Error();
      reports.push(new Date().toISOString()+"\n"+output.innerText);
      save.disabled=false;
    } catch {
      output.replaceChildren();
      line("WARN","Check interrupted. Verify your session and the V3.0.4 setup.");
    } finally {
      run.disabled = input.disabled = false;
      run.textContent = "Check access";
    }
  };
  save.onclick = () => {
    const a=document.createElement("a");
    a.download="SociagramX-access.txt";
    a.href=URL.createObjectURL(new Blob(["SociagramX 3.0.5 · Read-only samples\n",reports.join("\n\n")],{type:"text/plain"}));
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),5000);
  };
})();
