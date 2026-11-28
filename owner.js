/* DSS - لوحة صاحب الشركة (2.4) — آيفون / نسخة الويب
   - بيدخل بلينك موقّع من المدير (👔 لينك صاحب الشركة) + رقم سري على الموبايل
   - يشوف: الحضور (يوم بيوم + المدة) • كارت العامل • العهد وأرصدتها • التمويل بتاعه
   - يكتب: تمويل بس (لعهدة مشرف ← بتظهر عنده على طول وتتطابق مع استلامه، أو لأي حساب تاني)
   - من غير تكلفة اليوميات */
(() => {
  "use strict";
  const D = window.DSS, S = () => window.DSSSec, O = () => window.DSSOhda;
  const $ = (id) => document.getElementById(id);
  const { esc, toast, fmtDate, todayISO, dayNameOf } = D;
  const OK = "dss2.owner", DK = "dss2.owner.data";
  const me = () => D.store.get(OK, null);
  const num = (v) => { const n = parseFloat(String(v ?? "").replace(",", ".")); return isFinite(n) && n > 0 ? n : 0; };
  const f2 = (n) => String(Math.round(n * 100) / 100);
  // نفس أسامي "الحساب" في القوائم (علشان سطور التمويل تتلزق في دفتر الحركة من غير ما "مراجعة" تعترض)
  const OTHER = ["عهدة 22", "عهدة 23", "عهدة درويش", "عهدة محمد سلامة", "عثمان", "رامي - كهرباء", "عماد عبد الونيس - سباكة", "يحيى - فاير", "جلال عادل - كهرباء", "مصطفى ياسين - سباكة", "علي القماش - سباكة", "المقاول محمد فتحي", "اتوبيس فتوح", "ربع نقل - محمد درويش", "ربع نقل - احمد شحاته", "فواتير درويش بسيوني", "لايت للتصنيع والصناعات الكهربائية"];
  let data = D.store.get(DK, null), tab = "att", day = todayISO(), ohSid = null, wq = "";

  /* ---------- 🔔 إشعارات الآيفون (Web Push) ---------- */
  const VAPID = "BEHufiDFJVJKtQQelVTD4Mh8esmdclE4twmPRU1WKxTaKBLU1o9315onUbMB2KQHQVjJ8XA8zlK4uDnvEaXjqM4";
  const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  function pushState() {
    if (window.Capacitor?.isNativePlatform?.()) return "native";
    if (!pushSupported()) return /iphone|ipad/i.test(navigator.userAgent) && !isStandalone() ? "addhome" : "unsupported";
    return Notification.permission === "granted" && localStorage.getItem("dss2.own.push") ? "on" : Notification.permission === "denied" ? "denied" : "off";
  }
  function pushLine() {
    const st = pushState();
    return st === "on" ? `<p class="hint">🔔 الإشعارات شغالة على الموبايل ده</p>`
      : st === "off" ? `<button type="button" class="btn btn-primary btn-block" id="owPush">🔔 فعّل الإشعارات على الموبايل ده</button>`
      : st === "denied" ? `<p class="oh-warn">🔕 الإشعارات مقفولة. افتح الإعدادات ← الإشعارات ← DSS حضور ← سماح.</p>`
      : st === "addhome" ? `<p class="oh-warn">🔔 علشان الإشعارات: افتح من Safari ← زرار المشاركة ⬆ ← "إضافة إلى الشاشة الرئيسية"، وافتح التطبيق من الأيقونة.</p>` : "";
  }
  async function enablePush() {
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { toast("لازم تسمح بالإشعارات", true); render(); return; }
      const reg = await navigator.serviceWorker.ready;
      const key = Uint8Array.from(atob(VAPID.replace(/-/g, "+").replace(/_/g, "/") + "==".slice(0, (4 - (VAPID.length % 4)) % 4)), (c) => c.charCodeAt(0));
      const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }));
      const res = await S().api("own", { oid: me().oid, secret: me().secret, a: "push_sub", x: { sub: sub.toJSON() } });
      if (!res.ok) { toast("مقدرتش أفعّل الإشعارات: " + res.error, true); return; }
      localStorage.setItem("dss2.own.push", "1"); toast("🔔 الإشعارات اتفعّلت — هيوصلك إشعار تجربة"); render();
    } catch (e) { console.error(e); toast("الموبايل ده مش بيدعم الإشعارات (لازم iOS 16.4 أو أحدث، والتطبيق متضاف على الشاشة الرئيسية)", true); }
  }

  /* ---------- التفعيل (من handleToken في app.js) ---------- */
  async function activate(text, o) {
    if (!confirm(`تفعيل لوحة صاحب الشركة على الموبايل ده:\n${o.n}\n\nتكمل؟`)) return false;
    const res = await S().api("own_act", { token: text, dev: D.deviceId() });
    if (!res.ok) { toast(res.error === "token_used" ? "اللينك ده اتستخدم قبل كده. اطلب لينك جديد" : res.error === "expired" ? "اللينك انتهى" : "مقدرتش أفعّل: " + res.error, true); return false; }
    const pin = await newPin(); if (!pin) return false;
    D.store.set(OK, { ...res.data, pin });
    toast("✅ لوحة صاحب الشركة اتفعّلت"); sessionStorage.setItem("dss2.own.ok", String(Date.now()));
    D.go("#own", true); return true;
  }
  /* رقم سري للوحة (4 أرقام أو أكتر) — متخزن متشفر */
  const hashPin = async (p) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("DSS-OWN|" + p)))].map((b) => b.toString(16).padStart(2, "0")).join("");
  async function newPin() {
    for (;;) {
      const a = prompt("اعمل رقم سري للوحة (4 أرقام أو أكتر):"); if (a === null) return null;
      if (!/^\d{4,}$/.test(a)) { toast("الرقم السري 4 أرقام أو أكتر", true); continue; }
      if (prompt("اكتبه تاني للتأكيد:") !== a) { toast("مش متطابق", true); continue; }
      return hashPin(a);
    }
  }
  async function unlock() {
    if (Date.now() - (+sessionStorage.getItem("dss2.own.ok") || 0) < 10 * 60e3) { sessionStorage.setItem("dss2.own.ok", String(Date.now())); return true; }
    const p = prompt("🔒 الرقم السري للوحة صاحب الشركة:"); if (p === null) return false;
    if ((await hashPin(p)) !== me().pin) { toast("الرقم السري غلط", true); return false; }
    sessionStorage.setItem("dss2.own.ok", String(Date.now())); return true;
  }

  async function pull(silent) {
    const m = me(); if (!m) return;
    $("owInfo").textContent = "⏳ بيحدّث…";
    const res = await S().api("own", { oid: m.oid, secret: m.secret, a: "pull", x: {} }, 45000);
    if (!res.ok) {
      $("owInfo").textContent = res.offline ? "⚠ مفيش نت — بيعرض آخر بيانات نزلت" : "⚠ " + res.error;
      if (res.status === 403) { toast("⛔ الموبايل ده اتقفل من المدير", true); }
      return;
    }
    data = { ...res.data, at: Date.now() }; D.store.set(DK, data);
    $("owInfo").textContent = `آخر تحديث: ${new Date(data.at).toLocaleString("ar-EG", { day: "numeric", month: "numeric", hour: "numeric", minute: "2-digit" })}`;
    if (!silent) toast("✅ اتحدّث");
    render();
  }
  const supName = (sid) => data?.sups?.find((s) => s.sid === sid)?.name || sid;
  const att = (r) => ["att", "day"].includes(r.type);

  function render() {
    document.querySelectorAll("#owTabs [data-t]").forEach((b) => b.setAttribute("aria-selected", b.dataset.t === tab));
    if (!data) { $("owBody").innerHTML = `<p class="empty">⏳ بيحمّل البيانات…</p>`; return; }
    if (tab === "att") return renderAtt();
    if (tab === "card") return renderCard();
    if (tab === "ohda") return renderOhda();
    return renderFund();
  }
  function renderAtt() {
    const reps = data.reports.filter((r) => r.date === day);
    const sites = [...new Set(reps.map((r) => r.project))].sort((a, b) => a.localeCompare(b, "ar"));
    const done = new Set(reps.filter(att).map((r) => r.sid)), all = data.sups.filter((s) => s.active && !s.ohda_only);
    const totP = new Set(reps.filter(att).flatMap((r) => r.people.map((p) => p.code || p.name))).size;
    const ms = (data.msgs || []).slice(0, 3);
    $("owBody").innerHTML = `${pushLine()}
      ${ms.length ? `<div class="card"><h2 class="card-title">📬 رسايل الإدارة</h2>${ms.map((m) => `<div class="msg"><small>${esc(new Date(m.at).toLocaleString("ar-EG", { day: "numeric", month: "numeric", hour: "numeric", minute: "2-digit" }))}</small><p>${esc(m.text)}</p></div>`).join("")}</div>` : ""}
      <div class="card"><label class="field"><span>اليوم</span><input type="date" id="owDay" value="${day}" max="${todayISO()}"></label>
        <div class="oh-mini"><span>حاضر <b>${totP}</b></span><span>سجّلوا <b>${done.size}</b> من ${all.length} مشرف</span></div>
        ${all.length > done.size ? `<p class="hint">لسه مسجّلوش: ${all.filter((s) => !done.has(s.sid)).map((s) => esc(s.name)).join("، ")}</p>` : ""}</div>
      ${sites.map((site) => { const rs = reps.filter((r) => r.project === site);
        return `<details class="card ow-site"><summary><b>${esc(site)}</b><span>${new Set(rs.filter(att).flatMap((r) => r.people.map((p) => p.code || p.name))).size} حاضر${rs.some((r) => r.type === "ot") ? ` • ${f2(rs.filter((r) => r.type === "ot").flatMap((r) => r.people).reduce((a, p) => a + num(p.ot), 0))} س سهر` : ""}</span></summary>
          ${rs.map((r) => `<div class="ow-rep"><small>${D.TYPES[r.type]?.tab || r.type} • ${esc(r.dept)} • ${esc(supName(r.sid))}</small>
            <div>${r.people.map((p) => `<span class="ow-p">${esc(p.name)}${num(p.ot) ? ` <b>${f2(num(p.ot))}س</b>` : ""}${p.half ? " ½" : ""}${p.ded ? ` <i class="dedv">خصم ${f2(num(p.ded))}</i>` : ""}</span>`).join("")}</div></div>`).join("")}</details>`; }).join("") || `<p class="empty">مفيش حضور متسجل يوم ${fmtDate(day)}.</p>`}`;
  }
  function renderCard() {
    const W = new Map();
    for (const r of data.reports) for (const p of r.people) {
      const k = p.code || "N:" + p.name;
      if (!W.has(k)) W.set(k, { k, name: p.name, code: p.code, job: p.job, lines: [] });
      W.get(k).lines.push({ r, p });
    }
    const q = wq.trim();
    const hits = q ? [...W.values()].filter((w) => (w.name + " " + (w.code || "")).includes(q)).slice(0, 30) : [];
    $("owBody").innerHTML = `<div class="card"><input type="search" id="owQ" value="${esc(wq)}" placeholder="🔍 اسم العامل أو الكود" class="card-sel"><p class="hint">آخر 40 يوم.</p></div>
      ${hits.map((w) => { const days = new Map(); let ot = 0, ded = 0;
        for (const { r, p } of w.lines) { if (att(r)) days.set(r.date, Math.min(2, (days.get(r.date) || 0) + (p.half ? 0.5 : 1))); ot += num(p.ot); ded += att(r) ? num(p.ded) : 0; }
        return `<details class="card"><summary><b>${esc(w.name)}</b> <small>${esc(w.code || "جديد")}${w.job ? " • " + esc(w.job) : ""}</small><div class="oh-mini"><span>أيام <b>${f2([...days.values()].reduce((a, b) => a + b, 0))}</b></span><span>سهر <b>${f2(ot)}</b></span>${ded ? `<span class="neg">خصم <b>${f2(ded)}</b></span>` : ""}</div></summary>
          <table class="sm wk-t">${w.lines.sort((a, b) => b.r.date.localeCompare(a.r.date)).map(({ r, p }) => `<tr><td>${+r.date.slice(8)}/${+r.date.slice(5, 7)} <small>${dayNameOf(r.date)}</small></td><td>${D.TYPES[r.type]?.tab || ""}${num(p.ot) ? " " + f2(num(p.ot)) + "س" : ""}${p.half ? " ½" : ""}${p.ded ? ` <i class="dedv">خصم</i>` : ""}</td><td>${esc(r.project)}</td><td><small>${esc(supName(r.sid))}</small></td></tr>`).join("")}</table></details>`; }).join("") || (q ? `<p class="empty">مفيش عامل بالاسم ده.</p>` : "")}`;
    const inp = $("owQ"); inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length);
  }
  const cyclesOf = (sid) => data.cycles.filter((c) => c.sid === sid).sort((a, b) => a.no - b.no);
  function renderOhda() {
    const X = O();
    if (!ohSid) {
      $("owBody").innerHTML = data.cfgs.filter((c) => c.enabled).map((cfg) => {
        const cs = cyclesOf(cfg.sid), cy = cs.find((c) => !c.closed_at) || cs[cs.length - 1];
        const s = cy ? X.statement(cy, data.moves.filter((m) => m.sid === cfg.sid), true) : null;
        return `<button type="button" class="oh-sup" data-sid="${esc(cfg.sid)}"><div class="oh-title"><b>${esc(cfg.acct)}</b><small>${esc(supName(cfg.sid))}</small></div>
          ${s ? `<small>عهدة رقم ${cy.no} • ${cy.closed_at ? "مقفولة" : "مفتوحة من " + fmtDate(cy.opened)}</small><div class="oh-mini"><span>استلم <b>${X.money(s.tin)}</b></span><span>صرف <b>${X.money(s.tout)}</b></span><span class="${s.left < 0 ? "neg" : ""}">الباقي <b>${X.money(s.left)}</b></span></div>` : ""}</button>`;
      }).join("") || `<p class="empty">مفيش عهد لسه.</p>`;
      return;
    }
    const cfg = data.cfgs.find((c) => c.sid === ohSid), cs = cyclesOf(ohSid), cy = cs.find((c) => c.no === +($("owCy")?.value || 0)) || cs.find((c) => !c.closed_at) || cs[cs.length - 1];
    const s = X.statement(cy, data.moves.filter((m) => m.sid === ohSid), true);
    $("owBody").innerHTML = `<button type="button" class="btn btn-ghost btn-block" id="owBack">→ كل العهد</button>
      <div class="card oh-head"><div class="oh-title"><b>${esc(cfg.acct)}</b><small>${esc(supName(ohSid))}</small></div>
        <select id="owCy">${cs.slice().reverse().map((c) => `<option value="${c.no}" ${c.no === cy.no ? "selected" : ""}>${esc(X.cycleLabel(c))}</option>`).join("")}</select>${X.sumHTML(s)}</div>
      <div class="card">${X.tableHTML(s, { admin: true })}</div>`;
  }
  function myFunds() {
    const a = data.moves.filter((m) => m.src === "own" && !m.deleted).map((m) => ({ id: m.id, sid: m.sid, date: m.date, amount: m.amount, to: data.cfgs.find((c) => c.sid === m.sid)?.acct || m.sid, note: m.note, pay: m.pay, exported: m.exported, match: m.match_id }));
    const b = (data.owner || []).map((m) => ({ id: m.id, sid: "", date: m.date, amount: m.amount, to: m.acct, note: m.note, pay: m.pay, exported: m.exported }));
    return [...a, ...b].sort((x, y) => y.date.localeCompare(x.date));
  }
  function renderFund() {
    const X = O(), list = myFunds(), tot = list.reduce((a, m) => a + +m.amount, 0);
    $("owBody").innerHTML = `
      <form class="card" id="owForm" autocomplete="off"><h2 class="card-title">💼 تمويل جديد</h2>
        <div class="row2"><label class="field"><span>التاريخ</span><input type="date" id="owFDate" value="${todayISO()}" max="${todayISO()}"></label>
          <label class="field"><span>المبلغ</span><input type="text" id="owFAmt" inputmode="decimal"></label></div>
        <label class="field"><span>لمين</span><select id="owFTo">${data.cfgs.filter((c) => c.enabled).map((c) => `<option value="S:${esc(c.sid)}">${esc(c.acct)} (${esc(supName(c.sid))})</option>`).join("")}<option value="O:">حساب تاني…</option></select></label>
        <label class="field" id="owFAcctL" hidden><span>اسم الحساب</span><input type="text" id="owFAcct" list="owAccts" placeholder="مقاول / مورد / عهدة 22 …"><datalist id="owAccts">${OTHER.map((x) => `<option>${esc(x)}</option>`).join("")}</datalist></label>
        <div class="row2"><label class="field"><span>طريقة الدفع</span><select id="owFPay">${X.PAYS.map((p) => `<option>${esc(p)}</option>`).join("")}</select></label>
          <label class="field"><span>البيان</span><input type="text" id="owFNote" placeholder="اختياري"></label></div>
        <button type="submit" class="btn btn-primary btn-block">حفظ</button>
        <p class="hint">التمويل لعهدة مشرف بيظهر عنده على طول، ولو هو كمان سجّل إنه استلم نفس المبلغ مش هيتحسب مرتين.</p></form>
      <div class="card"><h2 class="card-title">اللي طلّعته <small class="opt">الإجمالي ${X.money(tot)}</small></h2>
        ${list.map((m) => `<div class="ow-f"><div><b>${X.money(m.amount)}</b> ← ${esc(m.to)}<small>${fmtDate(m.date)}${m.pay ? " • " + esc(m.pay) : ""}${m.note ? " • " + esc(m.note) : ""}${m.match ? " • ✓ المشرف أكّد الاستلام" : ""}${m.exported ? " • 📒 اتسجل في الدفتر" : ""}</small></div>
          ${m.exported ? "" : `<button type="button" class="oh-ib" data-del="${esc(m.id)}" data-sid="${esc(m.sid)}">🗑</button>`}</div>`).join("") || `<p class="empty">لسه مسجّلتش تمويل.</p>`}</div>`;
  }
  $("owBody").addEventListener("change", (e) => {
    if (e.target.id === "owDay") { day = e.target.value || todayISO(); render(); }
    if (e.target.id === "owCy") renderOhda();
    if (e.target.id === "owFTo") $("owFAcctL").hidden = e.target.value !== "O:";
  });
  $("owBody").addEventListener("input", (e) => { if (e.target.id === "owQ") { wq = e.target.value; renderCard(); } });
  $("owBody").addEventListener("click", async (e) => {
    if (e.target.id === "owPush") { enablePush(); return; }
    const sup = e.target.closest(".oh-sup"); if (sup) { ohSid = sup.dataset.sid; renderOhda(); return; }
    if (e.target.id === "owBack") { ohSid = null; renderOhda(); return; }
    const del = e.target.closest("[data-del]");
    if (del) {
      if (!confirm("تمسح التمويل ده؟")) return;
      const res = await S().api("own", { oid: me().oid, secret: me().secret, a: "unfund", x: { id: del.dataset.del, sid: del.dataset.sid || undefined } });
      if (res.ok) { toast("🗑 اتمسح"); pull(true); } else toast(res.error === "closed" ? "العهدة دي اتقفلت — مينفعش يتمسح" : res.error === "offline" ? "محتاج نت" : "مقدرتش: " + res.error, true);
    }
  });
  $("owBody").addEventListener("submit", async (e) => {
    if (e.target.id !== "owForm") return;
    e.preventDefault();
    const amount = Math.round(parseFloat(String($("owFAmt").value).replace(/,/g, "")) * 100) / 100;
    if (!(amount > 0)) { toast("اكتب المبلغ", true); return; }
    const to = $("owFTo").value, sid = to.startsWith("S:") ? to.slice(2) : "", acct = D.norm($("owFAcct").value);
    if (!sid && !acct) { toast("اكتب اسم الحساب", true); return; }
    const res = await S().api("own", { oid: me().oid, secret: me().secret, a: "fund", x: { id: S().b64u(crypto.getRandomValues(new Uint8Array(9))), sid: sid || undefined, acct, date: $("owFDate").value, amount, pay: $("owFPay").value, note: D.norm($("owFNote").value) } });
    if (!res.ok) { toast(res.error === "offline" ? "محتاج نت علشان التمويل يوصل" : "مقدرتش: " + res.error, true); return; }
    toast(`✅ اتسجّل تمويل ${O().money(amount)}${sid ? " — ظهر عند المشرف" : ""}`); pull(true);
  });
  document.getElementById("owTabs").addEventListener("click", (e) => { const b = e.target.closest("[data-t]"); if (b) { tab = b.dataset.t; ohSid = null; render(); } });
  $("owSync").addEventListener("click", () => pull(false));

  async function open() {
    if (!me()) { D.go("#home", true); return; }
    D.show("home");
    if (!(await unlock())) { D.go("#home", true); return; }
    D.show("own", "👔 " + (me().name || "صاحب الشركة"));
    render(); pull(true);
  }
  $("goOwn").addEventListener("click", () => D.go("#own"));
  window.DSSOwner = {
    activate,
    route(h) { if (h === "own") { open(); return true; } return false; },
    home() { $("goOwn").hidden = !me(); return !!me(); },
  };
})();
