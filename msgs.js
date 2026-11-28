/* DSS - رسايل الإدارة (2.4)
   - المدير يكتب رسالة ويبعتها لكل المشرفين / مشرف / مشرفين موقع ← توصل إشعار بلوجو DSS
   - الرسالة بتتحفظ عند المشرف في "📬 رسايل الإدارة" (لو الإشعار ضاع أو الموبايل كان مقفول، أو آيفون)
   - المدير بيشوف مين قرا ومين لسه */
(() => {
  "use strict";
  const D = window.DSS, A = () => window.DSSAdmin;
  const $ = (id) => document.getElementById(id);
  const { esc, toast } = D;
  const fmtAt = (iso) => new Date(iso).toLocaleString("ar-EG", { weekday: "long", day: "numeric", month: "numeric", hour: "numeric", minute: "2-digit" });
  const Cap = window.Capacitor, isNative = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());

  /* ---------- المشرف ---------- */
  const MK = "dss2.msgs", RK = "dss2.msgRead";
  const msgs = () => D.store.get(MK, []);
  const readPend = () => D.store.get(RK, []);
  function unread() { const rp = new Set(readPend()); return msgs().filter((m) => !m.read && !rp.has(m.id)).length; }
  // بيتنادي من app.js بعد كل sync
  function onSync(list) {
    if (!Array.isArray(list)) return;
    const before = new Set(msgs().map((m) => m.id));
    D.store.set(MK, list);
    const rp = readPend().filter((id) => list.some((m) => m.id === id && !m.read)); D.store.set(RK, rp);
    renderHome(); if (!$("scr-msgs").hidden) renderSup(); else popUnread();
  }
  // رسالة لسه متقرتش = تظهر في نافذة أول ما المشرف يفتح التطبيق (لو الإشعار ضاع أو آيفون)
  function popUnread() {
    if ($("msgDlg").open || document.hidden) return;
    const rp = new Set(readPend());
    const m = msgs().filter((x) => !x.read && !rp.has(x.id)).sort((a, b) => a.id - b.id)[0];
    if (!m) return;
    $("msgDlgAt").textContent = fmtAt(m.at);
    $("msgDlgText").innerHTML = esc(m.text).replace(/\n/g, "<br>");
    $("msgDlg").dataset.id = m.id;
    $("msgDlg").showModal();
  }
  $("msgDlgOk").addEventListener("click", () => {
    const id = +$("msgDlg").dataset.id; $("msgDlg").close();
    D.store.set(RK, [...new Set([...readPend(), id])]); D.syncSoon(800); renderHome();
    setTimeout(popUnread, 300);
  });
  function renderHome() {
    const b = $("goMsgs"), p = D.store.get("dss2.profile", null);
    b.hidden = !(p && p.signed && p.srv);
    const n = unread();
    $("msgsSub").textContent = n ? `${n} رسالة جديدة` : msgs().length ? `${msgs().length} رسالة` : "مفيش رسايل لسه";
    b.classList.toggle("has-new", n > 0);
  }
  function renderSup() {
    const list = msgs(), rp = new Set(readPend());
    $("msgsBody").innerHTML = list.length ? list.map((m) => `<div class="card msg${m.read || rp.has(m.id) ? "" : " new"}"><small>${esc(fmtAt(m.at))}</small><p>${esc(m.text).replace(/\n/g, "<br>")}</p></div>`).join("")
      : `<p class="empty">مفيش رسايل من الإدارة لسه.</p>`;
  }
  function openSup() {
    D.show("msgs", "📬 رسايل الإدارة");
    renderSup();
    // كل الرسايل اللي اتعرضت = اتقرت (بتوصل للمدير مع أول sync)
    const ids = msgs().filter((m) => !m.read).map((m) => m.id);
    if (ids.length) { D.store.set(RK, [...new Set([...readPend(), ...ids])]); D.syncSoon(800); }
    setTimeout(renderSup, 1500);
  }

  // إشعارات موبايل المشرف (Firebase): التوكن بيطلع للسيرفر مع الـ sync
  let pushInit = false;
  async function setupSupPush() {
    const P = isNative && Cap.Plugins.PushNotifications;
    if (pushInit) return;
    const p = D.store.get("dss2.profile", null);
    if (!P || !p || !p.srv || localStorage.getItem("dss2.admin.auth")) return; // موبايل المدير ليه إشعاراته من لوحة المدير
    pushInit = true;
    try {
      await P.createChannel({ id: "dss_msgs", name: "رسايل الإدارة", description: "رسايل المدير وتسليم العهدة", importance: 4, visibility: 1, vibration: true }).catch(() => {});
      P.addListener("registration", ({ value }) => { if (value && value !== localStorage.getItem("dss2.supPush")) { localStorage.setItem("dss2.supPush", value); localStorage.removeItem("dss2.supPushSent"); D.syncSoon(300); } });
      P.addListener("pushNotificationReceived", (n) => { toast(`${n.title || ""} ${n.body || ""}`); D.syncSoon(200); if (n.data?.kind === "ohda" && window.DSSOhda) window.DSSOhda.home(); });
      P.addListener("pushNotificationActionPerformed", (a) => { D.go(a?.notification?.data?.kind === "ohda" ? "#ohda" : "#msgs"); });
      let perm = await P.checkPermissions();
      if (perm.receive === "prompt") perm = await P.requestPermissions();
      if (perm.receive === "granted") await P.register();
    } catch (e) { console.warn("sup push", e); }
  }
  // بيانات بتطلع مع الـ sync: توكن الإشعارات (لو جديد) + الرسايل اللي اتقرت
  function syncExtra() {
    const x = {}, t = localStorage.getItem("dss2.supPush");
    if (t && localStorage.getItem("dss2.supPushSent") !== t) x.push = t;
    const r = readPend(); if (r.length) x.read = r;
    return x;
  }
  function syncDone(sent) { if (sent.push) localStorage.setItem("dss2.supPushSent", sent.push); }
  const hasExtra = () => Object.keys(syncExtra()).length > 0;

  /* ---------- المدير ---------- */
  let aData = { msgs: [], reads: [], pushSids: [] };
  const supsAll = () => A().srvSups().length ? A().srvSups().map((s) => ({ sid: s.sid, name: s.name, sites: s.sites || [], active: s.active })) : A().sups().map((s) => ({ sid: s.supId, name: s.name, sites: s.sites, active: true }));
  function fillTarget() {
    const k = $("amKind").value, sel = $("amTo");
    const ss = supsAll().filter((s) => s.active !== false);
    sel.hidden = k === "all" || k === "owner";
    if (k === "sid") sel.innerHTML = ss.map((s) => `<option value="${esc(s.sid)}">${esc(s.name)} (${esc(s.sid)})</option>`).join("");
    if (k === "site") sel.innerHTML = [...new Set(ss.flatMap((s) => s.sites))].map((x) => `<option>${esc(x)}</option>`).join("");
  }
  function renderAdmin() {
    const names = new Map(supsAll().map((s) => [s.sid, s.name]));
    const push = new Set(aData.pushSids);
    $("amInfo").textContent = `🔔 الإشعارات شغالة عند ${push.size} مشرف من ${supsAll().filter((s) => s.active !== false).length} (الباقي هيشوف الرسالة لما يفتح التطبيق).`;
    $("amList").innerHTML = aData.msgs.map((m) => {
      const rd = new Set(aData.reads.filter((r) => r.mid === m.id).map((r) => r.sid));
      const no = (m.sids || []).filter((s) => !rd.has(s));
      return `<div class="card msg"><small>${esc(fmtAt(m.at))} • ${esc(m.label || "")}</small><p>${esc(m.text).replace(/\n/g, "<br>")}</p>
        <small class="${no.length ? "warn-t" : "ok-t"}">👁 قراها ${rd.size} من ${(m.sids || []).length}${no.length ? ` • لسه: ${no.map((s) => esc(names.get(s) || s)).join("، ")}` : " ✅"}</small></div>`;
    }).join("") || `<p class="empty">لسه مبعتش رسايل.</p>`;
  }
  async function aLoad() {
    const res = await A().adminCall("msg_list", {});
    if (res.ok) { aData = res.data; renderAdmin(); } else toast(res.error === "offline" ? "محتاج نت" : "مقدرتش أجيب الرسايل: " + res.error, true);
  }
  async function openAdmin() {
    if (!A().sessionOk()) { D.go("#admin", true); return; }
    A().touch();
    D.show("amsgs", "📢 رسايل للمشرفين");
    fillTarget(); renderAdmin(); aLoad();
  }
  $("amKind").addEventListener("change", fillTarget);
  $("amForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const text = $("amText").value.trim();
    if (!text) { toast("اكتب الرسالة", true); return; }
    const kind = $("amKind").value, v = $("amTo").value;
    const who = kind === "all" ? "كل المشرفين" : kind === "owner" ? "صاحب الشركة" : $("amTo").selectedOptions[0]?.textContent || v;
    if (!confirm(`تبعت الرسالة دي لـ ${who}؟\n\n${text}`)) return;
    const res = await A().adminCall("msg_send", { text, kind, v });
    if (!res.ok) { toast(res.error === "no_targets" ? "مفيش مشرفين متفعّلين في الاختيار ده" : res.error === "offline" ? "محتاج نت" : "مقدرتش أبعت: " + res.error, true); return; }
    $("amText").value = ""; toast(kind === "owner" ? (res.data.push ? "👔 اتبعتت لصاحب الشركة (إشعار + في لوحته)" : "👔 اتبعتت لصاحب الشركة — هتظهرله في لوحته (الإشعارات لسه متفعّلتش عنده)") : `📢 اتبعتت لـ ${res.data.n} مشرف`); aLoad();
  });

  $("goMsgs").addEventListener("click", () => D.go("#msgs"));
  $("goAMsgs").addEventListener("click", () => D.go("#amsgs"));
  window.DSSMsgs = {
    route(h) { if (h === "msgs") { openSup(); return true; } if (h === "amsgs") { openAdmin(); return true; } return false; },
    onSync, renderHome, syncExtra, syncDone, hasExtra, setupSupPush,
  };
})();
