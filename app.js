/* DSS - حضور | تسجيل الحضور والأعمال اليومية - يعمل بدون إنترنت */
(() => {
  "use strict";

  /* ---------- ثوابت ---------- */
  const COMPANY_AR = "داينامك سوليوشن سيستمز";
  const COMPANY_EN = "Dynamic Solution Systems";
  // نفس قوايم ملف النظام المالي (شيت القوائم)
  const DEFAULT_PROJECTS = ["بلايا غزالة", "بلايا راس الحكمة", "موقع ماڤي", "موقع نيو جيزة", "موقع حسن علام", "المقر - عام", "السخنة", "ديستريكت ٥"];
  const DEPTS = ["ميكانيكا", "كهرباء", "عام", "صيانة", "فاير", "صاج", "سباكة"];
  const JOBS = ["فني", "مساعد", "مشرف", "سائق", "مخزن", "براد", "لحام", "حجار", "نحات"];
  const MAINT = "صيانة"; // القسم الوحيد اللي شغال ورديات
  // أنواع التقارير: الأقسام العادية (حضور + سهرة) — الصيانة (وردية صبح + وردية ليل)
  const TYPES = {
    att:   { tab: "☀ الحضور",       title: "كشف الحضور اليومي", late: [9, 30],  lock: [1, 0] },
    ot:    { tab: "🌙 السهرة",       title: "كشف السهرة",        late: null,     lock: [1, 8] },
    day:   { tab: "☀ وردية الصبح",  title: "كشف وردية الصبح",   late: [9, 30],  lock: [1, 0] },
    night: { tab: "🌙 وردية الليل", title: "كشف وردية الليل",   late: [21, 30], lock: [1, 12] },
    bus:   { tab: "🚌 الأتوبيس",    title: "رحلات الأتوبيس",    late: null,     lock: [1, 12] },   // 2.7: مسؤول الأتوبيس بس (bus.js)
  };
  const typesFor = (dept) => (dept === MAINT ? ["day", "night"] : ["att", "ot"]);
  const STAFF = [
    { key: "engineer", en: "Engineer", ar: "مهندس" },
    { key: "supervisor", en: "Supervisor", ar: "مشرف" },
    { key: "technician", en: "Technician", ar: "فني" },
    { key: "assistance", en: "Assistance", ar: "مساعد" },
  ];

  const $ = (id) => document.getElementById(id);
  const el = new Proxy({}, { get: (c, id) => c[id] || (c[id] = $(id)) });

  /* ---------- التخزين ---------- */
  const store = {
    get(key, fallback) { try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; } },
    set(key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); return true; }
      catch { toast("مساحة التخزين على الجهاز ممتلئة", true); return false; }
    },
  };
  const K = { reports: "dss2.reports", projects: "dss2.projects", settings: "dss2.settings", roster: (d) => "dss2.roster." + d };

  let reports = store.get(K.reports, {});
  const saveReports = () => store.set(K.reports, reports);
  const getSettings = () => store.get(K.settings, {});
  const setSettings = (patch) => store.set(K.settings, { ...getSettings(), ...patch });
  const getRoster = (dept) => store.get(K.roster(dept), []);
  const setRoster = (dept, list) => store.set(K.roster(dept), list);
  const customProjects = () => store.get(K.projects, []);

  /* ---------- أدوات ---------- */
  const localISO = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const parseISO = (iso) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d); };
  const dayNameOf = (iso) => (iso ? new Intl.DateTimeFormat("ar-EG", { weekday: "long" }).format(parseISO(iso)) : "");
  const monthOf = (iso) => new Intl.DateTimeFormat("ar-EG-u-nu-latn", { month: "long", year: "numeric" }).format(parseISO(iso));
  const fmtDate = (iso) => { const [y, m, d] = iso.split("-"); return `${d}/${m}/${y}`; };
  const fmtClock = (d) => { let h = d.getHours(); const s = h < 12 ? "ص" : "م"; h = h % 12 || 12; return `${h}:${String(d.getMinutes()).padStart(2, "0")} ${s}`; };
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const dash = (s) => (String(s ?? "").trim() ? esc(String(s).trim()) : "—");
  const norm = (s) => String(s || "").replace(/\s+/g, " ").trim();
  const typeOf = (r) => r.type || (r.dept === MAINT ? "day" : "att");
  // تقرير الحضور/وردية الصبح بيفضل بنفس الـ id القديم، والسهرة ووردية الليل ليهم لاحقة
  const reportId = (r) => typeOf(r) === "bus" ? `${r.date}|${r.project}|bus` : `${r.date}|${r.project}|${r.dept}` + (["ot", "night"].includes(typeOf(r)) ? "|" + typeOf(r) : "");
  const atTime = (iso, [dd, hh, mm = 0]) => { const d = parseISO(iso); d.setDate(d.getDate() + dd); d.setHours(hh, mm, 0, 0); return d.getTime(); };
  const lockTime = (r) => atTime(r.date, TYPES[typeOf(r)].lock);
  const isLate = (r) => { const l = TYPES[typeOf(r)].late; return !!(l && r.firstSentAt && r.firstSentAt > atTime(r.date, [0, ...l])); };
  // كود الفتح: بيتحسب من سر خاص بكل مشرف (جاي في ملف التفعيل) + التقرير — يشتغل من غير نت
  const fnv = (str) => { let h = 0x811c9dc5; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h >>> 0; };
  const unlockCode = (secret, id) => String(fnv(secret + "|" + id) % 1000000).padStart(6, "0");
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const num = (v) => { const n = parseFloat(String(v ?? "").replace(",", ".")); return isFinite(n) && n > 0 ? n : 0; };
  const fmtN = (n) => String(Math.round(n * 100) / 100);
  const otTotal = (r) => (r.people || []).reduce((a, p) => a + num(p.ot), 0);
  const isLegacy = (r) => !r.supId; // تقارير قبل التفعيل: للعرض بس
  const getProfile = () => store.get("dss2.profile", null);
  // الساعة "الفعلية": لو حد رجّع ساعة الموبايل لورا، التطبيق بيفضل شايف أحدث وقت شافه (فالقفل ميتفتحش)
  const MAXSEEN = "dss2.maxSeen";
  let clockBack = false;
  function nowEff() {
    const n = Date.now(), m = +localStorage.getItem(MAXSEEN) || 0;
    if (n > m) localStorage.setItem(MAXSEEN, String(n));
    else if (n < m - 10 * 60e3) clockBack = true;
    return Math.max(n, m);
  }
  const pendingUnlock = (r) => (store.get("dss2.unlocks", {})[reportId(r)] || 0) > nowEff();
  const isLocked = (r) => !isLegacy(r) && nowEff() >= lockTime(r) && !((r.unlockUntil || 0) > nowEff()) && !pendingUnlock(r);
  const isSigned = (p) => !!(p && p.signed);

  let toastTimer;
  function toast(msg, isErr = false) {
    el.toast.textContent = msg;
    el.toast.classList.toggle("err", isErr);
    el.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (el.toast.hidden = true), 2800);
  }

  /* ---------- نقل البيانات من الإصدار الأول ---------- */
  function migrateV1() {
    if (localStorage.getItem("dss2.migrated")) return;
    const old = store.get("dss.settings", {});
    if (old.supervisor || old.staff) setSettings({ supervisor: old.supervisor || "", staff: old.staff || {} });
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith("dss.roster.")) {
        const dept = key.slice(11);
        const list = store.get(key, []).map((x) => (typeof x === "string" ? { name: x, job: "" } : x));
        const merged = getRoster(dept);
        for (const p of list) if (!merged.some((m) => m.name === p.name)) merged.push({ name: p.name, job: p.job || "" });
        setRoster(dept, merged);
      } else if (key.startsWith("dss.sheet.")) {
        const [date, ...rest] = key.slice(10).split(".");
        const dept = rest.join(".");
        const sh = store.get(key, null);
        const people = (sh?.rows || []).filter((r) => r.status === "present" || (!r.status && (r.work || r.place)))
          .map((r) => ({ name: r.name, job: r.job || "", work: r.work || "", place: r.place || "" }));
        if (!people.length || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
        const rep = { date, project: sh.site || "غير محدد", dept, supervisor: sh.supervisor || old.supervisor || "", staff: sh.staff || old.staff || {}, people, updatedAt: sh.savedAt || Date.now() };
        if (!reports[reportId(rep)]) reports[reportId(rep)] = rep;
        if (sh.site && !DEFAULT_PROJECTS.includes(sh.site) && !customProjects().includes(sh.site)) store.set(K.projects, [...customProjects(), sh.site]);
      }
    }
    saveReports();
    localStorage.setItem("dss2.migrated", "1");
  }

  /* ---------- التنقل بين الشاشات ---------- */
  const SCREENS = ["home", "edit", "history", "view", "admin", "setup", "ohda", "aohda", "msgs", "amsgs", "mywk", "own", "bus"];
  let navDepth = 0;
  function go(hash, replace = false) {
    if (location.hash === hash) { route(); return; }
    if (replace) { history.replaceState(null, "", hash); route(); }
    else { navDepth++; location.hash = hash; }
  }
  function show(name, title) {
    SCREENS.forEach((s) => ($("scr-" + s).hidden = s !== name));
    el.appHeader.hidden = name === "home";
    el.hdrTitle.textContent = title || "";
    window.scrollTo(0, 0);
  }
  function route() {
    const h = decodeURIComponent(location.hash.slice(1));
    if (h.startsWith("t=")) return; // لينك من المدير: بيتعامل معاه hashToken
    if (window.DSSAdmin && window.DSSAdmin.route(h)) return;
    if (window.DSSOhda && window.DSSOhda.route(h)) return;
    if (window.DSSMsgs && window.DSSMsgs.route(h)) return;
    if (window.DSSWk && window.DSSWk.route(h)) return;
    if (window.DSSBus && window.DSSBus.route(h)) return;
    if (window.DSSOwner && window.DSSOwner.route(h)) return;
    if (h === "new" && getProfile()?.ohdaOnly) { go("#home", true); return; }
    if (h === "new") openEditor(null);
    else if (h.startsWith("edit/") && reports[h.slice(5)] && !isLegacy(reports[h.slice(5)])) openEditor(reports[h.slice(5)]);
    else if (h === "history") openHistory();
    else if (h.startsWith("view/") && reports[h.slice(5)]) openView(h.slice(5));
    else openHome();
  }
  window.addEventListener("hashchange", route);
  el.backBtn.addEventListener("click", () => {
    if (navDepth > 0) { navDepth--; history.back(); } else go("#home", true);
  });

  /* ---------- الشاشة الافتتاحية ---------- */
  function openHome() {
    show("home");
    const t = todayISO();
    el.todayLabel.textContent = `${dayNameOf(t)} ${fmtDate(t)}`;
    const n = Object.keys(reports).length;
    el.historyCount.textContent = n ? `${n} تقرير محفوظ` : "لسه مفيش تقارير";
    const pf = getProfile();
    el.activateCard.hidden = isSigned(pf);
    el.activateTitle.textContent = pf && !pf.signed ? "🔑 حسابك محتاج تفعيل جديد" : "🔑 التطبيق محتاج تفعيل";
    el.activateText.textContent = pf && !pf.signed
      ? "النسخة دي أأمن، والمدير هيبعتلك لينك تفعيل جديد على الواتساب. دوس عليه، أو انسخه ودوس الزرار ده."
      : "المدير هيبعتلك لينك تفعيل على الواتساب. دوس عليه، أو انسخه ودوس الزرار ده.";
    el.goNew.hidden = el.sendData.hidden = !isSigned(pf) || !!pf.ohdaOnly; // 💰 عهدة بس: من غير حضور
    el.goHistory.hidden = !!(pf && pf.ohdaOnly);
    if (clockBack) toast("⚠ ساعة الموبايل مش مظبوطة. ظبطها على الوقت الصح", true);
    el.reactivate.hidden = !pf;
    el.logoutSup.hidden = !pf;
    // رابط لوحة المدير بيختفي من موبايلات المشرفين (بيفضل ظاهر على الموبايل اللي اتجهّز كمدير)
    el.goAdmin.hidden = !!pf && !localStorage.getItem("dss2.admin.auth");
    el.homeWho.hidden = !pf;
    if (pf) el.homeWho.innerHTML = `👷 ${esc(pf.name)} • ${esc(pf.dept)}<small>${pf.sites.map(esc).join(" • ")}</small>`;
    renderSync(); syncSoon(800); checkAppUpdate();
    if (window.DSSOhda) window.DSSOhda.home();
    if (window.DSSMsgs) window.DSSMsgs.renderHome();
    if (window.DSSWk) window.DSSWk.home();
    if (window.DSSBus) window.DSSBus.home();
    if (window.DSSOwner && window.DSSOwner.home()) el.activateCard.hidden = true; // موبايل صاحب الشركة
    const ls = getSettings().lastDataSent;
    el.sendDataSub.textContent = ls ? `آخر إرسال: ${fmtDate(new Date(ls).toISOString().slice(0, 10))}` : "ابعت ملف تقاريرك على الواتساب";
  }
  el.goNew.addEventListener("click", () => go("#new"));

  // مدخل سري للوحة المدير: 5 دوسات ورا بعض على اللوجو في الشاشة الافتتاحية (خلال 3 ثواني)
  // (بيوصل لشاشة مفتاح المدير/الباسورد بس — الحماية زي ما هي)
  let logoTaps = [];
  document.querySelector(".home-logo").addEventListener("click", () => {
    const now = Date.now();
    logoTaps = logoTaps.filter((t) => now - t < 3000).concat(now);
    if (logoTaps.length >= 5) { logoTaps = []; go("#admin"); }
  });

  /* ---------- التفعيل وفتح التقارير: لينكات موقّعة من المدير ---------- */
  function openLinkDlg(kind) {
    el.linkTitle.textContent = kind === "unl" ? "🔓 لينك الفتح من المدير" : "🔑 لينك التفعيل من المدير";
    el.linkInput.value = "";
    el.linkDlg.showModal();
  }
  el.activateBtn.addEventListener("click", () => openLinkDlg("act"));
  el.reactivate.addEventListener("click", () => openLinkDlg("act"));
  el.linkCancel.addEventListener("click", () => el.linkDlg.close());
  el.linkPaste.addEventListener("click", async () => {
    try { el.linkInput.value = await navigator.clipboard.readText(); } catch { toast("دوس ضغطة طويلة في الخانة واختار لصق", true); el.linkInput.focus(); }
  });
  el.linkForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (await handleToken(el.linkInput.value)) el.linkDlg.close();
  });
  // ملفات التفعيل القديمة مبقتش مقبولة (كان ممكن تتعدّل)
  el.actFile.addEventListener("change", () => { el.actFile.value = ""; toast("ملفات التفعيل القديمة مبقتش مقبولة. اطلب لينك تفعيل من المدير", true); });

  /* ---------- الربط بالسيرفر: كل حفظ بيطلع لوحده، ولو مفيش نت بيستنى ---------- */
  const SRV_ERR = {
    offline: "مفيش نت دلوقتي. اتأكد من النت وجرّب تاني", bad_token: "⚠ اللينك ده متعدّل أو مش صادر من المدير", expired: "⏰ اللينك ده انتهى. اطلب لينك جديد من المدير",
    token_used: "اللينك ده اتستخدم قبل كده (على الموبايل ده أو موبايل تاني). اطلب لينك جديد من المدير", not_yours: "لينك الفتح ده مش لحسابك",
    other_device: "⛔ حسابك اتفعّل على موبايل تاني، فالموبايل ده اتقفل. كلم المدير", sup_inactive: "⛔ حسابك اتوقف من المدير. كلمه",
  };
  const pendingSync = () => Object.values(reports).filter((r) => r.supId && !isLegacy(r) && (r.syncedUpd || 0) < (r.updatedAt || 0) && !r.srvLocked);
  let syncing = false, syncTimer = null;
  const syncSoon = (ms = 1500) => { clearTimeout(syncTimer); syncTimer = setTimeout(syncNow, ms); };
  async function syncNow() {
    const p = getProfile();
    if (syncing || !p || !p.srv || p.srv.blocked || !window.DSSSec) return;
    const list = pendingSync().slice(0, 40);
    const extra = window.DSSMsgs ? window.DSSMsgs.syncExtra() : {};
    if (!list.length && !Object.keys(extra).length && Date.now() - (+localStorage.getItem("dss2.lastPing") || 0) < 10 * 60e3) { renderSync(); return; }
    localStorage.setItem("dss2.lastPing", String(Date.now()));
    syncing = true; renderSync();
    try {
      const snap = list.map((r) => ({ rid: reportId(r), upd: r.updatedAt, sent: (r.sentAt || 0) > (r.sentSynced || 0), sentAt: r.sentAt }));
      const res = await window.DSSSec.api("sync", { sid: p.supId, secret: p.srv.secret, dev: deviceId(), v: "2.7." + (window.DSSLive?.web || 0), profAt: p.profAt || 0, wkAt: (store.get("dss2.wk." + p.supId, null)?.at || 0), ...extra,
        reports: list.map((r, i) => ({ rid: snap[i].rid, date: r.date, project: r.project, dept: r.dept, type: typeOf(r), sent: snap[i].sent, data: r })) });
      if (!res.ok) {
        if (res.status === 403) { p.srv.blocked = res.error; store.set("dss2.profile", p); toast(SRV_ERR[res.error] || "⛔ السيرفر رفض الموبايل ده", true); }
        return;
      }
      for (const o of res.data.ok || []) {
        const r = reports[o.rid], s = snap.find((x) => x.rid === o.rid);
        if (!r || !s) continue;
        r.syncedUpd = s.upd; if (s.sent) r.sentSynced = s.sentAt;
        if (o.first_sent_at) r.srvSentAt = Date.parse(o.first_sent_at);
      }
      for (const o of res.data.rejected || []) { const r = reports[o.rid]; if (r && o.why !== "deleted") r.srvLocked = o.why; }
      // الإدارة فتحت تقرير من البرنامج («فتح اليوم»): بيتفتح هنا لوحده من غير لينك
      let opened = 0; const umap = store.get("dss2.unlocks", {});
      for (const u of res.data.unlocks || []) {
        const r = reports[u.rid]; if (!r || (r.unlockUntil || 0) >= u.until) continue;
        r.unlockUntil = u.until; r.unlockedAt = nowEff(); umap[u.rid] = u.until; opened++;
        if (r.srvLocked) { delete r.srvLocked; r.syncedUpd = 0; }
      }
      if (opened) { store.set("dss2.unlocks", umap); toast(`🔓 الإدارة فتحتلك ${opened} تقرير — اتبعت تاني لوحده، ولو عايز تعدّل فيه عدّل وابعت`); syncSoon(800); }
      // تقارير المدير مسحها: بتتمسح من هنا كمان (إلا لو اتعدّلت بعد المسح)
      let gone = 0;
      for (const d of res.data.deleted || []) { const r = reports[d.rid]; if (r && (r.updatedAt || 0) < d.at) { delete reports[d.rid]; gone++; } }
      if (gone) toast(`🗑 المدير مسح ${gone} تقرير`);
      if (res.data.cfg) { const st = getSettings(); if (st.rh !== res.data.cfg.rh) setSettings({ rh: res.data.cfg.rh }); }
      if (res.data.prof) await applyProf(res.data.prof);
      // أسامي العمال للسلفة من البرنامج (بتنزل لما تتغير بس)
      if (res.data.wk && Array.isArray(res.data.wk.list)) store.set("dss2.wk." + p.supId, { at: res.data.wk.at, list: res.data.wk.list });
      if (window.DSSMsgs) { window.DSSMsgs.syncDone(extra); window.DSSMsgs.onSync(res.data.msgs); }
      if (typeof res.data.bus === "boolean" && !!p.bus !== res.data.bus) { const q = getProfile(); q.bus = res.data.bus; store.set("dss2.profile", q); if (window.DSSBus) window.DSSBus.home(); if (res.data.bus) toast("🚌 الإدارة خلّتك مسؤول الأتوبيس — سجّل رحلاته من زرار «الأتوبيس»"); }
      if (typeof res.data.strict === "boolean" && !!p.strict !== res.data.strict) { const q = getProfile(); q.strict = res.data.strict; store.set("dss2.profile", q); if (res.data.strict) toast("📸📍 المدير شغّل: الصورة والموقع بقوا إجباري مع كل تقرير حضور"); }
      // صور العمال للتقارير اللي وصلت (لو المشرف ملتزم بصورة + موقع، أو صوّر من نفسه)
      for (const o of res.data.ok || []) {
        const r = reports[o.rid];
        if (!r || !r.photo || !r.photoAt || r.photoUp === r.photoAt) continue;
        const data = await getPhoto(o.rid).catch(() => "");
        if (!data) continue;
        const up = await window.DSSSec.api("rphoto", { sid: p.supId, secret: p.srv.secret, dev: deviceId(), rid: o.rid, data }, 60000);
        if (up.ok) r.photoUp = r.photoAt;
      }
      scheduleReminders();
      saveReports();
      if (pendingSync().length && (res.data.ok || []).length) syncSoon(500);
    } finally { syncing = false; renderSync(); if (window.DSSBus) window.DSSBus.refresh(); }
  }
  const REJ_WHY = { locked: "اتقفل — اطلب فتح من الإدارة", not_allowed: "الموقع أو القسم مش ضمن مواقعك — كلّم الإدارة", future: "تاريخه لقدّام — صلّح التاريخ", bad: "بياناته ناقصة — افتحه وكمّله" };
  function renderSync() {
    const p = getProfile();
    if (!el.syncLine) return;
    el.syncLine.hidden = !(p && p.signed);
    if (!p || !p.signed) return;
    if (!p.srv) { el.syncLine.className = "sync-line wait"; el.syncLine.textContent = "🔗 اطلب من المدير لينك تفعيل جديد علشان تقاريرك توصل للإدارة أونلاين"; return; }
    const n = pendingSync().length, rej = Object.values(reports).filter((r) => r.srvLocked).length;
    el.syncLine.className = "sync-line " + (p.srv.blocked ? "bad" : n ? "wait" : "ok");
    el.syncLine.textContent = p.srv.blocked ? SRV_ERR[p.srv.blocked] || "⛔ الموبايل ده اتقفل من السيرفر"
      : syncing ? "⏳ بيبعت للإدارة…" : n ? `⏳ ${n} تقرير مستني نت علشان يوصل للإدارة` : "✅ كل التقارير وصلت للإدارة";
    if (rej && !p.srv.blocked) {
      const R = Object.values(reports).filter((r) => r.srvLocked).sort((a, b) => (a.date < b.date ? -1 : 1));
      el.syncLine.className = "sync-line bad";
      el.syncLine.textContent += " • " + R.slice(0, 3).map((r) => `⚠ تقرير ${fmtDate(r.date)} (${r.project}) ${REJ_WHY[r.srvLocked] || "السيرفر رفضه"}`).join(" • ") + (R.length > 3 ? ` • و${R.length - 3} كمان` : "");
    }
  }
  /* ---------- تذكير يومي للمشرف: لو لسه منزلش الحضور الساعة 9 (بيشتغل من غير نت) ---------- */
  async function scheduleReminders() {
    const LN = isNative && Cap.Plugins.LocalNotifications;
    const p = getProfile();
    if (!LN || !p || !p.srv) return;
    if (p.ohdaOnly) { try { const pend = await LN.getPending(); if (pend.notifications.length) await LN.cancel({ notifications: pend.notifications.map((n) => ({ id: n.id })) }); } catch {} return; } // مفيش تذكيرات حضور
    try {
      let perm = await LN.checkPermissions();
      if (perm.display === "prompt") perm = await LN.requestPermissions();
      if (perm.display !== "granted") return;
      await LN.createChannel({ id: "dss_remind", name: "تذكير الحضور", importance: 4, visibility: 1, vibration: true }).catch(() => {});
      const pend = await LN.getPending();
      if (pend.notifications.length) await LN.cancel({ notifications: pend.notifications.map((n) => ({ id: n.id })) });
      const rh = getSettings().rh || 9, now = new Date(), list = [];
      const hasAtt = (iso) => Object.values(reports).some((r) => r.date === iso && ["att", "day"].includes(typeOf(r)) && r.people.length);
      for (let i = 0; i < 7; i++) {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, rh, 0, 0);
        if (d <= now) continue;
        const iso = localISO(d);
        if (hasAtt(iso)) continue;
        list.push({ id: 900 + i, channelId: "dss_remind", smallIcon: "ic_stat_dss", largeIcon: "ic_dss_large", iconColor: "#18415D", schedule: { at: d, allowWhileIdle: true },
          title: "⏰ لسه منزلتش حضور النهارده", body: "سجّل حضور العمال وابعته دلوقتي. لو التقرير متسجلش، اليوم ممكن ميتحسبش للعمال." });
      }
      // 🌙 تذكير ثابت الساعة 8 بالليل بالسهرة (مش للصيانة — نظامهم ورديات)، ومبيجيش لو السهرة اتسجلت
      if (p.dept !== MAINT) for (let i = 0; i < 7; i++) {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, 20, 0, 0);
        if (d <= now) continue;
        const iso = localISO(d);
        if (Object.values(reports).some((r) => r.date === iso && typeOf(r) === "ot" && r.people.length)) continue;
        list.push({ id: 950 + i, channelId: "dss_remind", smallIcon: "ic_stat_dss", largeIcon: "ic_dss_large", iconColor: "#18415D", schedule: { at: d, allowWhileIdle: true },
          title: "🌙 متنساش تسجّل السهرة", body: "لو فيه عمال سهرانين النهارده، سجّل السهرة وساعاتها وابعتها.", extra: { go: "ot" } });
      }
      if (list.length) await LN.schedule({ notifications: list });
    } catch (e) { console.warn("reminders", e); }
  }
  window.addEventListener("online", () => syncSoon(300));
  setInterval(() => { if (pendingSync().length) syncNow(); }, 120000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) syncSoon(500); });

  // تحديث التطبيق نفسه (أندرويد): لو فيه نسخة أحدث، شريط «حدّث دلوقتي» بينزّلها بدوسة — من غير واتساب ولا Drive
  let updAt = 0;
  // التطبيق بيفتح أي لينك برّه في متصفح الموبايل، وهو اللي بينزّل الملف ويسأل «تثبيت»
  document.addEventListener("click", (e) => { const a = e.target.closest("#appUpdGo"); if (!a || !a.href) return; e.preventDefault(); location.href = a.href; });
  async function checkAppUpdate() {
    const C = window.Capacitor;
    if (!C?.isNativePlatform?.() || C.getPlatform?.() !== "android" || Date.now() - updAt < 30 * 60e3) return;
    updAt = Date.now();
    try {
      const cur = parseInt((await C.Plugins.App.getInfo()).build, 10) || 0;
      const r = await fetch(`${window.DSSSec.SITE}/apk.json?t=${Date.now()}`, { cache: "no-store" });
      if (!r.ok) return;
      const v = await r.json();
      el.appUpd.hidden = !(+v.code > cur);
      if (+v.code > cur) { el.appUpdTxt.textContent = `🆕 نسخة جديدة ${v.name || ""}${v.notes ? " — " + v.notes : ""}`; el.appUpdGo.href = window.DSSSec.APK; }
    } catch { updAt = 0; }
  }
  // المدير حدّث المواقع أو العمال من لوحته: بيوصلوا هنا مع المزامنة (موقّعين بمفتاحه) من غير لينك تفعيل جديد
  async function applyProf(tok) {
    const o = await window.DSSSec.readToken(tok), p = getProfile();
    if (!o || o.k !== "prof" || !p || o.sid !== p.supId || !Array.isArray(o.st) || !o.iat || o.iat <= (p.profAt || 0)) return;
    const W = (o.w || []).map((a) => ({ code: a[0], name: a[1], job: a[2], dept: a[3], site: a[4], label: a[5] || `${a[0]} - ${a[1]}` }));
    const newSites = o.st.filter((x) => !p.sites.includes(x)), had = new Set((p.workers || []).map((w) => w.code)), newW = W.filter((w) => !had.has(w.code));
    const q = { ...p, name: o.n, dept: o.dp, depts: o.ds || [o.dp], sites: o.st, ohdaOnly: !!o.oo, otMax: o.om || p.otMax || 6, workers: W, profAt: o.iat };
    store.set("dss2.profile", q);
    // العمال اللي كان كاتبهم بإيده وبقوا في السجل بأكوادهم: يتشالوا من «عمال جداد»
    const nk = "dss2.newWorkers." + q.supId, names = new Set(W.map((w) => w.name));
    store.set(nk, store.get(nk, []).filter((w) => !names.has(w.name)));
    const st = getSettings(); if (!q.sites.includes(st.project)) setSettings({ project: q.sites[0] || "" });
    setSettings({ supervisor: q.name, dept: q.dept });
    const parts = [];
    if (newSites.length) parts.push(`📍 مواقع جديدة: ${newSites.join("، ")}`);
    if (newW.length) parts.push(`👷 ${newW.length} عامل جديد`);
    toast(parts.length ? `✅ المدير حدّث بياناتك — ${parts.join(" • ")}` : "✅ المدير حدّث بياناتك");
    if (location.hash === "" || location.hash === "#home") openHome();
  }
  async function handleToken(text) {
    const S = window.DSSSec;
    if (!S || !S.extractToken(text)) { toast("ده مش لينك من المدير. انسخ اللينك كله زي ما هو", true); return false; }
    const o = await S.readToken(text);
    if (!o) { toast("⚠ اللينك ده متعدّل أو مش صادر من المدير", true); return false; }
    const used = store.get("dss2.usedTokens", []);
    if (o.j && used.includes(o.j)) { toast("اللينك ده اتستخدم قبل كده على الموبايل ده", true); return false; }
    if (!o.exp || nowEff() > o.exp) { toast("⏰ اللينك ده انتهى. اطلب لينك جديد من المدير", true); return false; }
    if (o.k === "act") {
      const old = getProfile();
      if (old && old.supId !== o.sid && !confirm(`الجهاز ده متفعّل باسم "${old.name}". تغيّره لـ "${o.n}"؟`)) return false;
      if (!confirm(o.oo ? `تفعيل حساب:\n${o.n}\n💰 العهدة بس\n\nتكمل؟` : `تفعيل حساب المشرف:\n${o.n}\nالقسم: ${o.dp}\nالمواقع: ${o.st.join("، ")}\n\nتكمل؟`)) return false;
      // التفعيل لازم يعدّي على السيرفر: بيتأكد إن اللينك متستخدمش على موبايل تاني، وبيدّي الموبايل ده سر خاص بيه
      el.busy.hidden = false;
      const res = await S.api("activate", { token: text, dev: deviceId() });
      el.busy.hidden = true;
      if (!res.ok) { toast(SRV_ERR[res.error] || "مقدرتش أفعّل دلوقتي. جرّب تاني", true); return false; }
      const prof = { ohdaOnly: !!o.oo, supId: o.sid, name: o.n, dept: o.dp, depts: o.ds || [o.dp], sites: o.st, otMax: o.om || 6, signed: true, v: 6, srv: { secret: res.data.secret }, jti: o.j, issuedAt: o.iat, profAt: o.iat, actAt: nowEff(),
        workers: (o.w || []).map((a) => ({ code: a[0], name: a[1], job: a[2], dept: a[3], site: a[4], label: a[5] || `${a[0]} - ${a[1]}` })) };
      store.set("dss2.profile", prof);
      if (res.data.cfg) setSettings({ rh: res.data.cfg.rh });
      // التقارير القديمة المقفولة اتبعتت قبل كده بالواتساب/الملفات: مش هتترفع
      for (const r of Object.values(reports)) if (isLocked(r) || isLegacy(r)) { r.syncedUpd = r.updatedAt || 0; r.preSrv = 1; }
      saveReports(); syncSoon(1000);
      setSettings({ supervisor: prof.name, dept: prof.dept, project: prof.sites.includes(getSettings().project) ? getSettings().project : prof.sites[0] || "" });
      store.set("dss2.usedTokens", [...used, o.j].slice(-300));
      toast(`✅ اتفعّل: ${prof.name} • ${prof.dept} • ${prof.workers.length} عامل`);
      localStorage.removeItem("dss2.supPushSent");
      if (window.DSSMsgs) window.DSSMsgs.setupSupPush();
      go("#home", true); openHome();
      return true;
    }
    if (o.k === "unl") {
      const p = getProfile();
      if (!isSigned(p) || p.supId !== o.sid) { toast("لينك الفتح ده مش لحسابك", true); return false; }
      if (p.srv) {
        el.busy.hidden = false;
        const res = await S.api("unlock", { sid: p.supId, secret: p.srv.secret, token: text });
        el.busy.hidden = true;
        if (!res.ok) { toast(SRV_ERR[res.error] || "مقدرتش أفتح التقرير دلوقتي. جرّب تاني", true); return false; }
      }
      const until = nowEff() + (o.h || 3) * 3600e3;
      const map = store.get("dss2.unlocks", {}); map[o.id] = until; store.set("dss2.unlocks", map);
      if (reports[o.id]) { reports[o.id].unlockUntil = until; reports[o.id].unlockedAt = nowEff(); delete reports[o.id].srvLocked; saveReports(); }
      store.set("dss2.usedTokens", [...used, o.j].slice(-300));
      const [d, site, , t] = o.id.split("|");
      toast(`🔓 اتفتح ${TYPES[t || (p.dept === MAINT ? "day" : "att")].title} • ${site} • ${fmtDate(d)} لمدة ${o.h || 3} ساعات`);
      if (reports[o.id]) go("#edit/" + encodeURIComponent(o.id), true);
      return true;
    }
    if (o.k === "own" && window.DSSOwner) return window.DSSOwner.activate(text, o);
    toast("لينك مش معروف", true);
    return false;
  }
  el.goHistory.addEventListener("click", () => go("#history"));

  /* ---------- شاشة إضافة / تعديل الحضور ---------- */
  let cur = null; // التقرير المفتوح
  let pf = null;  // بيانات التفعيل

  function fillSelect(sel, list, value) {
    const items = value && !list.includes(value) ? [...list, value] : list;
    sel.innerHTML = items.map((v) => `<option value="${esc(v)}" ${v === value ? "selected" : ""}>${esc(v)}</option>`).join("");
  }
  function defaultType(dept) {
    const h = new Date().getHours();
    if (dept === MAINT) return h >= 20 || h < 8 ? "night" : "day";
    return h >= 17 ? "ot" : "att";
  }

  function openEditor(rep) {
    pf = getProfile();
    if (!isSigned(pf)) { toast("فعّل التطبيق بلينك من المدير الأول", true); go("#home", true); return; }
    const s = getSettings();
    if (rep) cur = clone(rep);
    else {
      const type = defaultType(pf.dept);
      // وردية الليل قبل 8 الصبح = ليلة امبارح
      let date = todayISO();
      if (type === "night" && new Date().getHours() < 8) { const d = new Date(); d.setDate(d.getDate() - 1); date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }
      const draft = { date, type, project: pf.sites.includes(s.project) ? s.project : pf.sites[0], dept: pf.dept, ...(pf.depts && pf.depts.length > 1 ? { depts: pf.depts } : {}),
        supervisor: pf.name, supId: pf.supId, staff: clone(s.staff || {}), people: [] };
      cur = reports[reportId(draft)] ? clone(reports[reportId(draft)]) : draft;
    }
    cur.type = typeOf(cur);
    cur.staff = cur.staff || {};
    el.wSearch.value = "";
    el.newWForm.hidden = true;
    show("edit", rep ? "تعديل تقرير" : "إضافة حضور");
    fillEditorFields();
  }
  function fillEditorFields() {
    fillSelect(el.project, pf.sites, cur.project);
    el.project.disabled = pf.sites.length < 2;
    el.deptLbl.textContent = cur.dept;
    el.supLbl.textContent = cur.supervisor;
    el.date.value = cur.date;
    el.dayName.textContent = (cur.type === "night" ? "ليلة " : "") + dayNameOf(cur.date);
    el.typeSeg.innerHTML = typesFor(cur.dept).map((t) => `<button type="button" data-t="${t}" aria-pressed="${t === cur.type}">${TYPES[t].tab}</button>`).join("");
    el.newJobSel.innerHTML = `<option value="">— المهنة —</option>` + JOBS.map((j) => `<option>${esc(j)}</option>`).join("");
    el.newDeptSel.hidden = !isMulti();
    el.newDeptSel.innerHTML = `<option value="">— القسم —</option>` + curDepts().map((d) => `<option>${esc(d)}</option>`).join("");
    renderStaff();
    renderPeople();
  }

  function saveCur() {
    if (isLocked(cur)) return;
    cur.updatedAt = Date.now();
    cur.supId = pf.supId; cur.supervisor = pf.name; cur.dept = pf.dept;
    if (pf.depts && pf.depts.length > 1) cur.depts = pf.depts; else delete cur.depts;
    cur.dev = deviceId();
    if (clockBack) cur.clk = 1;
    if (pendingUnlock(cur) && !cur.unlockedAt) cur.unlockedAt = nowEff();
    const id = reportId(cur);
    if (cur.people.length && cur.project) reports[id] = clone(cur);
    else delete reports[id];
    saveReports();
    setSettings({ project: cur.project, staff: cur.staff });
    syncSoon(); scheduleReminders();
  }

  // تغيير التاريخ أو الموقع أو نوع التقرير = بنفتح التقرير ده (واللي قبله بيفضل محفوظ)
  function changeKey(field, value) {
    const oldId = reportId(cur);
    const next = { ...cur, [field]: value };
    const newId = reportId(next);
    if (newId === oldId) return;
    const wasSaved = !!reports[oldId];
    if (reports[newId] && !isLegacy(reports[newId])) {
      cur = clone(reports[newId]); cur.type = typeOf(cur); cur.staff = cur.staff || {};
      toast("اتفتح التقرير المحفوظ");
    } else if (wasSaved || field === "type") {
      cur = { ...clone(cur), [field]: value, people: [], sentAt: undefined, firstSentAt: undefined, unlockUntil: undefined, unlockedAt: undefined };
    } else {
      cur[field] = value;
      saveCur();
    }
    el.newWForm.hidden = true;
    fillEditorFields();
  }
  el.project.addEventListener("change", () => changeKey("project", el.project.value));
  el.date.addEventListener("change", () => {
    if (!el.date.value) el.date.value = cur.date;
    changeKey("date", el.date.value);
  });
  el.typeSeg.addEventListener("click", (e) => { const b = e.target.closest("[data-t]"); if (b) changeKey("type", b.dataset.t); });

  /* القفل: الفتح بلينك موقّع من المدير */
  el.unlockBtn.addEventListener("click", () => openLinkDlg("unl"));

  /* فريق D.S.S */
  function renderStaff() {
    const lk = isLocked(cur);
    el.staff.innerHTML = STAFF.map(({ key, en, ar }) => {
      const v = cur.staff[key] || {};
      return `
      <div class="staff-row" data-k="${key}">
        <div class="staff-role"><b dir="ltr">${en}</b><span>${ar}</span></div>
        <div class="staff-fields">
          <input type="text" data-sf="name" value="${esc(v.name)}" placeholder="الاسم" aria-label="اسم ${ar}" ${lk ? "disabled" : ""}>
          <input type="number" data-sf="count" value="${esc(v.count)}" placeholder="العدد" min="0" inputmode="numeric" aria-label="عدد ${ar}" ${lk ? "disabled" : ""}>
          <input type="text" data-sf="notes" value="${esc(v.notes)}" placeholder="ملاحظات" aria-label="ملاحظات ${ar}" class="staff-notes" ${lk ? "disabled" : ""}>
        </div>
      </div>`;
    }).join("");
    renderStaffSummary();
  }
  function renderStaffSummary() {
    const filled = STAFF.filter(({ key }) => cur.staff[key]?.name || cur.staff[key]?.count).length;
    el.dssSummary.textContent = filled ? `${filled} من 4 متسجلين` : "اضغط للتسجيل";
  }
  el.staff.addEventListener("input", (e) => {
    const f = e.target.dataset.sf;
    if (!f) return;
    const k = e.target.closest(".staff-row").dataset.k;
    cur.staff[k] = { ...(cur.staff[k] || {}), [f]: e.target.value };
    saveCur(); renderStaffSummary();
  });

  /* العمال */
  const pKey = (p) => p.code || "NEW:" + p.name;
  const newWorkersKey = () => "dss2.newWorkers." + (pf?.supId || "");
  const newWorkers = () => store.get(newWorkersKey(), []);
  const isOT = () => cur.type === "ot";
  // مشرف ماسك أكتر من قسم: كل عامل بيتسجل تحت قسمه، والتقرير بيطلع متقسم
  const curDepts = () => (cur.depts && cur.depts.length ? cur.depts : [cur.dept]);
  const isMulti = () => curDepts().length > 1;
  // تقرير الحضور بتاع نفس اليوم والموقع (مصدر أسامي السهرة)
  const attReport = () => reports[reportId({ ...cur, type: "att" })];
  function workerPool() {
    const inReport = new Set(cur.people.map(pKey));
    const q = norm(el.wSearch.value).toLowerCase();
    const match = (w) => !q || (w.name + " " + (w.code || "")).toLowerCase().includes(q);
    if (isOT()) {
      const att = attReport();
      const here = (att?.people || []).filter((p) => !inReport.has(pKey(p)) && match(p)).map((p) => ({ ...p, site: cur.project }));
      return { here, other: [], fresh: [], noAtt: !att };
    }
    const reg = pf.workers.filter((w) => !inReport.has(w.code) && match(w));
    const here = reg.filter((w) => w.site === cur.project).sort((a, b) => a.name.localeCompare(b.name, "ar"));
    const other = reg.filter((w) => w.site !== cur.project).sort((a, b) => a.name.localeCompare(b.name, "ar"));
    const fresh = newWorkers().filter((w) => !inReport.has("NEW:" + w.name) && match(w));
    return { here, other, fresh };
  }
  const chip = (w, isNew) => `<button type="button" class="chip${isNew ? " new" : ""}" data-code="${esc(w.code || "")}" data-name="${esc(w.name)}">＋ ${esc(w.name)}<small>${isNew ? "جديد" : esc(w.code)}${w.job ? " • " + esc(w.job) : ""}${!isNew && w.site !== cur.project ? " • " + esc(w.site) : ""}${isMulti() && w.dept ? " • " + esc(w.dept) : ""}</small></button>`;
  function renderSuggestions() {
    const { here, other, fresh, noAtt } = workerPool();
    el.suggestHint.textContent = isOT() ? "اختار اللي سهروا من حضور النهارده:" : "دوس على العامل يتسجل حاضر:";
    el.suggest.innerHTML = fresh.map((w) => chip(w, true)).join("") + here.map((w) => chip(w, w.isNew)).join("") ||
      `<p class="hint">${noAtt ? "⚠ لسه متسجلش حضور النهارده للموقع ده. سجّل الحضور الأول وبعدين السهرة." : el.wSearch.value ? "مفيش عامل بالاسم ده." : isOT() ? "كل الحاضرين اتسجلوا في السهرة ✅" : "كل عمال الموقع اتسجلوا ✅"}</p>`;
    el.otherWrap.hidden = !other.length || !el.wSearch.value && other.length > 40;
    el.suggestOther.innerHTML = other.map((w) => chip(w)).join("");
    el.addAllSuggest.hidden = !here.length || !!el.wSearch.value || isOT();
    el.sameYest.hidden = isOT() || !!el.wSearch.value || !lastDayReport();
    el.addNewWorker.hidden = isOT();
  }
  el.wSearch.addEventListener("input", renderSuggestions);

  function addWorker(w, isNew) {
    if (cur.people.some((p) => pKey(p) === (isNew ? "NEW:" + w.name : w.code))) return false;
    const dept = curDepts().includes(w.dept) ? w.dept : curDepts()[0];
    cur.people.push({ code: isNew ? "" : w.code, label: isNew ? "" : w.label || "", name: w.name, job: w.job || "", ...(isMulti() ? { dept } : {}), isNew: !!isNew, work: "", place: isOT() ? "" : "", ot: "" });
    return true;
  }
  function onChip(e) {
    const c = e.target.closest(".chip");
    if (!c || isLocked(cur)) return;
    let w, isNew;
    if (isOT()) { w = (attReport()?.people || []).find((p) => (c.dataset.code ? p.code === c.dataset.code : p.name === c.dataset.name)); isNew = w && !w.code; }
    else { isNew = !c.dataset.code; w = isNew ? newWorkers().find((x) => x.name === c.dataset.name) : pf.workers.find((x) => x.code === c.dataset.code); }
    if (w && addWorker(w, isNew)) { saveCur(); renderPeople(); toast(isOT() ? `اتضاف ${w.name} للسهرة — اكتب ساعاته` : `اتسجل ${w.name} حاضر`); }
  }
  el.suggest.addEventListener("click", onChip);
  el.suggestOther.addEventListener("click", onChip);
  // 📋 نفس عمال امبارح: بيسجّل اللي حضروا آخر يوم في نفس الموقع/القسم/النوع، والمشرف يشيل اللي غاب
  function lastDayReport() {
    return Object.values(reports).filter((r) => r.project === cur.project && r.dept === cur.dept && typeOf(r) === cur.type && r.date < cur.date && (r.people || []).length && !isLegacy(r))
      .sort((a, b) => b.date.localeCompare(a.date))[0] || null;
  }
  el.sameYest.addEventListener("click", () => {
    if (isLocked(cur)) return;
    const y = lastDayReport();
    if (!y) { toast("مفيش يوم قبل كده متسجل للموقع ده", true); return; }
    let n = 0;
    for (const p of y.people) {
      const w = p.code ? pf.workers.find((x) => x.code === p.code) || p : p;
      if (addWorker({ ...w, dept: p.dept || w.dept }, !p.code)) n++;
    }
    saveCur(); renderPeople();
    toast(n ? `📋 اتسجل ${n} عامل من يوم ${fmtDate(y.date)} — شيل اللي غاب النهارده 🗑` : "كلهم متسجلين خلاص");
  });
  el.addAllSuggest.addEventListener("click", () => {
    if (isLocked(cur)) return;
    const { here } = workerPool();
    here.forEach((w) => addWorker(w, false));
    saveCur(); renderPeople();
    toast(`اتسجل ${here.length} حاضر`);
  });
  // عامل جديد: الاسم + المهنة من قايمة ثابتة
  el.addNewWorker.addEventListener("click", () => { el.newWForm.hidden = false; el.newWName.value = ""; el.newJobSel.value = ""; el.newDeptSel.value = ""; el.newWName.focus(); });
  el.newWCancel.addEventListener("click", () => { el.newWForm.hidden = true; });
  el.newWForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const name = norm(el.newWName.value), job = el.newJobSel.value;
    if (!name) { el.newWName.focus(); return; }
    if (!job) { toast("اختار المهنة", true); el.newJobSel.focus(); return; }
    const ndept = isMulti() ? el.newDeptSel.value : cur.dept;
    if (!ndept) { toast("اختار قسم العامل", true); el.newDeptSel.focus(); return; }
    if (pf.workers.some((w) => w.name === name)) { toast("العامل ده موجود في القايمة، دوّر عليه بالاسم", true); el.wSearch.value = name; el.newWForm.hidden = true; renderSuggestions(); return; }
    const list = newWorkers().filter((x) => x.name !== name);
    list.push({ name, job, dept: ndept });
    store.set(newWorkersKey(), list);
    if (addWorker({ name, job, dept: ndept }, true)) { saveCur(); renderPeople(); toast(`اتسجل ${name} حاضر • هيوصل للمدير "محتاج كود"`); }
    el.newWForm.hidden = true;
  });

  function renderPeople() {
    const lk = isLocked(cur), dis = lk ? "disabled" : "";
    el.lockBanner.hidden = !lk;
    if (lk) { const lt = new Date(lockTime(cur)); el.lockMsg.textContent = `التقرير ده اتقفل يوم ${fmtDate(localISO(lt))} الساعة ${lt.getHours() === 0 ? "12 بالليل" : fmtClock(lt)}. للعرض بس.`; }
    el.unlockedNote.hidden = !((cur.unlockUntil || 0) > nowEff() || pendingUnlock(cur));
    renderPhoto();
    el.scrEditBody.classList.toggle("is-locked", lk);
    el.people.innerHTML = cur.people.map((p, i) => `
      <article class="person${p.isNew ? " is-new" : ""}${isOT() ? " ot" : ""}" data-i="${i}">
        <div class="p-head">
          <span class="p-num">${i + 1}</span>
          <span class="p-name">${esc(p.name)}<small>${p.isNew ? "⚠ جديد – محتاج كود" : esc(p.code)}${p.job ? " • " + esc(p.job) : ""}${isMulti() && p.dept ? ` • <b class="p-dept">${esc(p.dept)}</b>` : ""}</small></span>
          <span class="p-ok">${isOT() ? "سهران" : "حاضر"}</span>
          ${lk ? "" : `<button type="button" class="p-del" aria-label="حذف ${esc(p.name)}">🗑</button>`}
        </div>
        <div class="p-fields">
          ${isOT() ? `<label><span>ساعات السهر</span><input type="number" data-f="ot" value="${esc(p.ot)}" min="0" max="${pf.otMax || 6}" step="0.5" inputmode="decimal" placeholder="0" ${dis}></label>` : ""}
          <label class="${isOT() ? "" : "full"}"><span>${isOT() ? "مكان السهرة" : "مكان العمل"}</span><input type="text" data-f="place" value="${esc(p.place)}" placeholder="مثال: الدور 3" ${dis}></label>
          <label class="full"><span>${isOT() ? "أعمال السهرة" : "الأعمال"}</span><input type="text" data-f="work" value="${esc(p.work)}" placeholder="${isOT() ? "الشغل اللي اتعمل في السهرة" : "الشغل اللي اتعمل النهارده"}" ${dis}></label>
          ${isOT() ? "" : `<div class="p-extra full">
            <label class="p-half"><input type="checkbox" data-f="half" ${p.half ? "checked" : ""} ${dis}> ½ نص يوم / إذن</label>
            <label class="p-ded"><span>خصم</span><select data-f="ded" ${dis}><option value="">مفيش</option><option value="0.5" ${p.ded == 0.5 ? "selected" : ""}>نص يوم</option><option value="1" ${p.ded == 1 ? "selected" : ""}>يوم</option></select></label>
            ${p.ded ? `<input type="text" data-f="dedWhy" value="${esc(p.dedWhy)}" placeholder="سبب الخصم (لازم)" class="full" ${dis}>` : ""}
          </div>`}
        </div>
      </article>`).join("");
    el.emptyPeople.hidden = cur.people.length > 0;
    el.emptyPeople.textContent = isOT() ? "لسه مفيش حد في السهرة. اختار من حضور النهارده." : "لسه مفيش حد. دوس على أسامي العمال اللي فوق علشان يتسجلوا حاضرين.";
    el.countBadge.textContent = cur.people.length;
    el.peopleTitle.textContent = TYPES[cur.type].title.replace("كشف ", "");
    renderSuggestions();
  }

  el.people.addEventListener("input", (e) => {
    const f = e.target.dataset.f;
    if (!f || isLocked(cur)) return;
    const p = cur.people[+e.target.closest(".person").dataset.i];
    if (f === "half") { if (e.target.checked) p.half = true; else delete p.half; }
    else if (f === "ded") { if (e.target.value) p.ded = +e.target.value; else { delete p.ded; delete p.dedWhy; } saveCur(); renderPeople(); return; }
    else p[f] = e.target.value;
    saveCur();
  });
  el.people.addEventListener("click", (e) => {
    if (!e.target.closest(".p-del") || isLocked(cur)) return;
    const i = +e.target.closest(".person").dataset.i;
    if (!confirm(`شيل "${cur.people[i].name}" من التقرير ده؟`)) return;
    cur.people.splice(i, 1);
    saveCur(); renderPeople();
  });

  function validate() {
    if (!cur.project) { toast("اختار الموقع", true); return false; }
    if (!cur.people.length) { toast("سجّل عامل واحد على الأقل", true); el.wSearch.focus(); return false; }
    if (strictOn() && (!cur.photo || !cur.geo)) { toast("📸📍 لازم تصوّر العمال من الكاميرا والموقع يتسجّل قبل الإرسال", true); el.photoCard.scrollIntoView({ behavior: "smooth" }); return false; }
    const noWhy = cur.people.filter((p) => p.ded && !norm(p.dedWhy));
    if (noWhy.length) { toast(`اكتب سبب الخصم لـ: ${noWhy.map((p) => p.name).join("، ")}`, true); return false; }
    if (isOT()) {
      const miss = cur.people.filter((p) => !num(p.ot));
      if (miss.length) { toast(`اكتب ساعات السهر لـ: ${miss.map((p) => p.name).join("، ")}`, true); return false; }
      const over = cur.people.filter((p) => num(p.ot) > (pf.otMax || 6));
      if (over.length) { toast(`أقصى سهر ${pf.otMax || 6} ساعات في اليوم: ${over.map((p) => p.name).join("، ")}`, true); return false; }
    }
    return true;
  }
  el.previewBtn.addEventListener("click", () => { if (validate()) { saveCur(); go("#view/" + encodeURIComponent(reportId(cur)), true); } });
  el.sendBtn.addEventListener("click", () => { if (validate()) { saveCur(); sendReport(reportId(cur)); } });

  /* ---------- الأيام السابقة ---------- */
  function openHistory() {
    show("history", "الأيام السابقة");
    const all = Object.values(reports).filter((r) => typeOf(r) !== "bus");
    const fp = el.fProject.value, fd = el.fDept.value;
    const projects = [...new Set([...(getProfile()?.sites || []), ...all.map((r) => r.project)])];
    const depts = [...new Set(all.map((r) => r.dept))];
    el.fProject.innerHTML = `<option value="">كل المشاريع</option>` + projects.map((p) => `<option ${p === fp ? "selected" : ""}>${esc(p)}</option>`).join("");
    el.fDept.innerHTML = `<option value="">كل الأقسام</option>` + depts.map((d) => `<option ${d === fd ? "selected" : ""}>${esc(d)}</option>`).join("");
    renderHistory();
  }
  function renderHistory() {
    const fp = el.fProject.value, fd = el.fDept.value;
    const list = Object.values(reports)
      .filter((r) => typeOf(r) !== "bus" && (!fp || r.project === fp) && (!fd || r.dept === fd))
      .sort((a, b) => b.date.localeCompare(a.date) || a.project.localeCompare(b.project, "ar") || a.dept.localeCompare(b.dept, "ar"));
    let month = "";
    el.historyList.innerHTML = list.map((r) => {
      const m = monthOf(r.date);
      const head = m !== month ? `<h3 class="month">${esc((month = m))}</h3>` : "";
      return head + `
        <button type="button" class="h-item" data-id="${esc(reportId(r))}">
          <div class="h-date"><b>${r.date.slice(8)}</b><small>${dayNameOf(r.date)}</small></div>
          <div class="h-main"><b>${esc(r.project)}</b><small><span class="t-badge t-${typeOf(r)}">${TYPES[typeOf(r)].tab}</span> ${esc(r.dept)}${isLocked(r) ? " • 🔒" : ""}${getProfile()?.srv && !isLegacy(r) ? (r.srvLocked ? ` • ⚠ ${REJ_WHY[r.srvLocked] || "مرفوض"}` : (r.syncedUpd || 0) >= (r.updatedAt || 0) ? " • ✅" : " • ⏳") : ""}</small>
            ${isLegacy(r) ? `<div class="h-legacy">قديم • للعرض بس</div>` : r.sentAt ? `<div class="h-sent">✓ اتبعت</div>` : ""}</div>
          <div class="h-count">${r.people.length}<small>حاضر</small></div>
        </button>`;
    }).join("");
    el.emptyHistory.hidden = list.length > 0;
    el.emptyHistory.textContent = Object.keys(reports).length ? "مفيش تقارير بالفلتر ده." : "مفيش تقارير محفوظة لسه.";
  }
  el.fProject.addEventListener("change", renderHistory);
  el.fDept.addEventListener("change", renderHistory);
  el.historyList.addEventListener("click", (e) => {
    const it = e.target.closest(".h-item");
    if (it) go("#view/" + encodeURIComponent(it.dataset.id));
  });

  /* ---------- صورة العمال (اختياري) — متخزنة في IndexedDB علشان حجمها ---------- */
  let photoDbP = null;
  const photoDb = () => photoDbP || (photoDbP = new Promise((res, rej) => { const q = indexedDB.open("dss-photos", 1); q.onupgradeneeded = () => q.result.createObjectStore("p"); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }));
  const photoTx = async (mode, fn) => { const db = await photoDb(); return new Promise((res, rej) => { const t = db.transaction("p", mode); const r = fn(t.objectStore("p")); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); }); };
  const getPhoto = (id) => photoTx("readonly", (s2) => s2.get(id)).then((v) => v || "");
  const putPhoto = (id, data) => photoTx("readwrite", (s2) => s2.put(data, id));
  const delPhoto = (id) => photoTx("readwrite", (s2) => s2.delete(id));
  const strictOn = () => !!(getProfile()?.strict) && cur && ["att", "day"].includes(cur.type);
  async function renderPhoto() {
    const show = cur && !isOT();
    el.photoCard.hidden = !show;
    if (!show) return;
    el.photoOpt.textContent = strictOn() ? "(إجباري — صورة من الكاميرا + الموقع)" : "(اختياري)";
    el.geoLine.hidden = !strictOn();
    el.geoLine.textContent = cur.geo ? `📍 الموقع اتسجّل (دقة ${Math.round(cur.geo.acc)} متر) ${fmtClock(new Date(cur.geo.at))}` : "📍 الموقع هيتسجّل لما تصوّر";
    const lk = isLocked(cur);
    const ph = await getPhoto(reportId(cur)).catch(() => "");
    el.photoPrev.hidden = !ph; if (ph) el.photoPrev.src = ph;
    el.photoBtn.hidden = lk; el.photoDel.hidden = lk || !ph;
    el.photoBtn.textContent = ph ? "📸 صوّر تاني" : "📸 صوّر العمال";
  }
  el.photoBtn.addEventListener("click", () => el.photoFile.click());
  // الموقع (GPS) وقت التصوير — للمشرف الملتزم بصورة + موقع بس
  const getGeo = () => new Promise((res) => {
    if (!navigator.geolocation) { res(null); return; }
    navigator.geolocation.getCurrentPosition((p) => res({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, at: Date.now() }), () => res(null), { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 });
  });
  el.photoFile.addEventListener("change", async () => {
    const f = el.photoFile.files[0]; el.photoFile.value = "";
    if (!f || isLocked(cur)) return;
    const strict = strictOn();
    // صورة من الكاميرا دلوقتي (مش من الاستوديو): لو الصورة أقدم من 3 دقايق مبتتقبلش
    if (strict && f.lastModified && nowEff() - f.lastModified > 3 * 60e3) { toast("لازم تصوّر العمال دلوقتي من الكاميرا (مش صورة قديمة من الاستوديو)", true); return; }
    try {
      el.busy.hidden = false;
      const geoP = strict ? getGeo() : Promise.resolve(null);
      const bmp = await createImageBitmap(f);
      const k = Math.min(1, 1100 / Math.max(bmp.width, bmp.height));
      const c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      const g = c.getContext("2d"); g.drawImage(bmp, 0, 0, c.width, c.height);
      // التاريخ والساعة على الصورة
      const now = new Date(nowEff()), stamp = `${fmtDate(localISO(now))} ${fmtClock(now)} • ${cur.project}`;
      const fs = Math.max(16, Math.round(c.width / 28));
      g.font = `bold ${fs}px Cairo, sans-serif`; g.textBaseline = "bottom"; g.direction = "rtl";
      const tw = g.measureText(stamp).width;
      g.fillStyle = "rgba(0,0,0,.55)"; g.fillRect(c.width - tw - fs, c.height - fs * 1.8, tw + fs, fs * 1.8);
      g.fillStyle = "#fff"; g.textAlign = "right"; g.fillText(stamp, c.width - fs / 2, c.height - fs * 0.35);
      await putPhoto(reportId(cur), c.toDataURL("image/jpeg", 0.72));
      cur.photo = 1; cur.photoAt = Date.now();
      if (strict) {
        const geo = await geoP;
        if (!geo) { el.busy.hidden = true; saveCur(); renderPhoto(); toast("📍 مقدرتش آخد الموقع. شغّل الـ GPS (الموقع) واسمح للتطبيق، وصوّر تاني", true); return; }
        cur.geo = geo;
      }
      saveCur(); renderPhoto(); toast(strict ? "📸📍 الصورة والموقع اتسجلوا" : "📸 الصورة اتضافت للتقرير");
    } catch { toast("مقدرتش أقرا الصورة", true); }
    finally { el.busy.hidden = true; }
  });
  el.photoDel.addEventListener("click", async () => {
    if (isLocked(cur) || !confirm("شيل صورة العمال من التقرير؟")) return;
    await delPhoto(reportId(cur)); delete cur.photo; delete cur.photoAt; delete cur.geo; saveCur(); renderPhoto();
  });

  /* ---------- عرض تقرير ---------- */
  let viewId = null;   // تقرير من تقارير الجهاز (قابل للتعديل)
  let viewRep = null;  // التقرير المعروض حالياً (من الجهاز أو من لوحة المدير)
  function openView(id) { viewId = id; showReport(reports[id], !isLegacy(reports[id])); if (isLegacy(reports[id])) viewId = id; }
  async function showReport(r, editable) {
    viewRep = r;
    if (!editable) viewId = null;
    show("view", `${r.project} • ${fmtDate(r.date)}`);
    el.editBtn.hidden = !editable;
    el.delBtn.hidden = !editable || !!r.firstSentAt || isLocked(r); // ممنوع المسح بعد الإرسال أو القفل
    el.viewActions.classList.toggle("three", editable);
    el.previewImg.removeAttribute("src");
    try {
      const canvas = await renderCanvas(r);
      if (viewRep === r) el.previewImg.src = canvas.toDataURL("image/jpeg", 0.9);
    } catch (err) { console.error(err); toast("مقدرتش أعرض التقرير", true); }
  }
  el.viewSendBtn.addEventListener("click", () => viewRep && sendReport(viewId || viewRep));
  el.editBtn.addEventListener("click", () => viewId && go("#edit/" + encodeURIComponent(viewId), true));
  el.delBtn.addEventListener("click", () => {
    const r = reports[viewId];
    if (!r || r.firstSentAt || isLocked(r)) { toast("التقرير ده اتبعت أو اتقفل، ومينفعش يتمسح", true); return; }
    if (!confirm(`حذف تقرير ${r.project} - ${r.dept} - ${fmtDate(r.date)} نهائياً؟`)) return;
    delete reports[viewId];
    saveReports();
    toast("التقرير اتحذف");
    go("#history", true);
  });

  /* ---------- صورة التقرير ---------- */
  function buildReport(r, extra = {}) {
    const now = new Date();
    const rds = r.depts && r.depts.length > 1 ? r.depts : null;
    const groups = rds ? rds.map((d) => [d, r.people.filter((p) => (p.dept || rds[0]) === d)]).filter(([, l]) => l.length) : [["", r.people]];
    const otOf = (list) => list.reduce((a, p) => a + num(p.ot), 0);
    const hasOt = typeOf(r) !== "ot" && otTotal(r) > 0; // تقارير 1.3 القديمة كان السهر جواها
    const staffTile = ({ key, en, ar }) => {
      const v = r.staff?.[key] || {};
      const name = norm(v.name) || (key === "supervisor" ? norm(r.supervisor) : "");
      return `<div><span class="r">${en} <small>(${ar})</small></span><span class="n">${dash(name)}</span>
        ${norm(v.count) ? `<span class="c">العدد: ${esc(v.count)}</span>` : ""}
        ${norm(v.notes) ? `<span class="nt">${esc(v.notes)}</span>` : ""}</div>`;
    };
    el.reportHost.innerHTML = `
    <div class="rp">
      <div class="rp-hd">
        <div class="lg"><img src="icons/logo.png" alt=""></div>
        <div class="co"><b>${COMPANY_AR}</b><span>${COMPANY_EN}</span></div>
        <div class="tt"><b>${TYPES[typeOf(r)].title}</b><span>${typeOf(r) === "night" ? "ليلة " : ""}${dayNameOf(r.date)} ${fmtDate(r.date)}${typeOf(r) === "night" ? " (8م – 8ص)" : typeOf(r) === "day" ? " (8ص – 8م)" : ""}</span></div>
      </div>
      <div class="rp-info">
        <div><small>المشروع</small><b>${esc(r.project)}</b></div>
        <div><small>القسم</small><b>${esc(r.dept)}</b></div>
        <div><small>المشرف</small><b>${esc(r.supervisor)}</b></div>
        <div class="cnt"><small>${typeOf(r) === "ot" ? "في السهرة" : "الحضور"}</small><b>${r.people.length}</b></div>
        ${otTotal(r) ? `<div class="cnt ot"><small>ساعات السهر</small><b>${fmtN(otTotal(r))}</b></div>` : ""}
      </div>
      <div class="rp-sec">
        <h3>فريق D.S.S</h3>
        <div class="rp-dss">${STAFF.map(staffTile).join("")}</div>
      </div>
      <div class="rp-sec">
        <h3>${typeOf(r) === "ot" ? "السهرة والأعمال" : "الحضور والأعمال"}</h3>
        ${groups.map(([d, list]) => `${d ? `<h4 class="rp-dept">قسم ${esc(d)} <span>${list.length} ${typeOf(r) === "ot" ? "في السهرة" : "حاضر"}${otOf(list) ? ` • ${fmtN(otOf(list))} ساعة سهر` : ""}</span></h4>` : ""}
        <table class="rp-tbl">
          <thead><tr><th class="c" style="width:46px">م</th><th style="width:210px">الاسم</th><th style="width:120px">المهنة</th>${typeOf(r) === "ot" || hasOt ? `<th class="c" style="width:80px">ساعات السهر</th>` : ""}<th>${typeOf(r) === "ot" ? "أعمال السهرة" : "الأعمال"}</th><th style="width:150px">${typeOf(r) === "ot" ? "مكان السهرة" : "مكان العمل"}</th></tr></thead>
          <tbody>${list.map((p, i) => `<tr>
            <td class="c no">${i + 1}</td><td class="nm">${esc(p.name)}${p.code ? `<small class="cd">${esc(p.code)}</small>` : p.isNew ? `<small class="cd nw">جديد</small>` : ""}${p.half ? `<small class="cd hf">½ نص يوم</small>` : ""}${p.ded ? `<small class="cd dd">خصم ${p.ded == 0.5 ? "نص يوم" : "يوم"}${p.dedWhy ? ": " + esc(p.dedWhy) : ""}</small>` : ""}</td>
            <td class="${norm(p.job) ? "" : "dim"}">${dash(p.job)}</td>
            ${typeOf(r) === "ot" || hasOt ? `<td class="c ${num(p.ot) ? "otc" : "dim"}">${num(p.ot) ? fmtN(num(p.ot)) : "—"}</td>` : ""}
            <td class="${norm(p.work) ? "" : "dim"}">${dash(p.work)}</td>
            <td class="${norm(p.place) ? "" : "dim"}">${dash(p.place)}</td></tr>`).join("")}
          </tbody>
        </table>`).join("")}
      </div>
      ${extra.photo ? `<div class="rp-sec"><h3>صورة العمال</h3><img class="rp-photo" src="${extra.photo}" alt=""></div>` : ""}
      <div class="rp-ft">${extra.qr ? `<div class="rp-qr"><img src="${extra.qr}" alt=""><span>بيانات التقرير<br>(للإدارة)</span></div>` : ""}<span>${typeOf(r) === "ot" ? "في السهرة" : "إجمالي الحضور"}: <b>${r.people.length}</b>${otTotal(r) ? ` • ساعات السهر: <b>${fmtN(otTotal(r))}</b>` : ""}</span><span>${r.firstSentAt ? `اتبعت أول مرة ${fmtDate(localISO(new Date(r.firstSentAt)))} الساعة ${fmtClock(new Date(r.firstSentAt))}` : `تم الإصدار ${fmtDate(todayISO())} الساعة ${fmtClock(now)}`}${r.unlockedAt ? " • اتعدّل بكود فتح" : ""}</span></div>
    </div>`;
    return el.reportHost.firstElementChild;
  }

  // QR جوه صورة التقرير: البيانات اللي تهم المرتبات (بتوصل للمدير مع الصورة كل يوم)
  async function makeQR(r) {
    if (!window.qrcode || !window.DSSSec || isLegacy(r)) return "";
    const data = { v: 1, k: typeOf(r), d: r.date, s: r.project, p: r.dept, u: r.supId, n: r.supervisor, x: r.dev || "", f: r.firstSentAt || 0, c: r.clk ? 1 : 0, t: r.updatedAt || 0,
      w: (r.people || []).map((p) => { const a = [p.code || "N:" + p.name, num(p.ot) || 0]; if (r.depts && r.depts.length > 1) a.push(Math.max(0, r.depts.indexOf(p.dept))); return a; }),
      ...(r.depts && r.depts.length > 1 ? { ds: r.depts } : {}) };
    const q = window.qrcode(0, "M");
    q.addData(await window.DSSSec.packQR(data));
    q.make();
    return q.createDataURL(6, 3);
  }
  async function renderCanvas(r, opts = {}) {
    if (!window.html2canvas) throw new Error("html2canvas not loaded");
    const id = reportId(r);
    const extra = { qr: await makeQR(r).catch(() => ""), photo: opts.noPhoto ? "" : await getPhoto(id).catch(() => "") };
    const node = buildReport(r, extra);
    await Promise.all([...node.querySelectorAll("img")].map((img) => (img.complete ? 0 : new Promise((res) => { img.onload = img.onerror = res; }))));
    if (document.fonts?.ready) await document.fonts.ready;
    try { return await window.html2canvas(node, { scale: 2, backgroundColor: "#ffffff", logging: false }); }
    finally { el.reportHost.innerHTML = ""; }
  }

  /* ---------- المشاركة (متصفح + تطبيق أندرويد) ---------- */
  const Cap = window.Capacitor;
  const isNative = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
  const blobToBase64 = (blob) => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(",")[1]); fr.onerror = rej; fr.readAsDataURL(blob); });

  async function shareFile(file, text) {   // ملف واحد أو كذا ملف مع بعض
    const files = [].concat(file);
    if (isNative) {
      const { Filesystem, Share } = Cap.Plugins;
      try {
        const uris = [];
        for (const f of files) uris.push((await Filesystem.writeFile({ path: f.name, data: await blobToBase64(f), directory: "CACHE" })).uri);
        await Share.share({ title: "كشف الحضور", text, files: uris, dialogTitle: "إرسال" });
        return "shared";
      } catch (err) { return /cancel/i.test(err?.message || "") ? "cancelled" : "unsupported"; }
    }
    if (navigator.canShare && navigator.canShare({ files })) {
      try { await navigator.share({ files, title: "كشف الحضور", text }); return "shared"; }
      catch (err) { return err.name === "AbortError" ? "cancelled" : "retry"; }
    }
    return "unsupported";
  }
  // مشاركة نص (لينك تفعيل/فتح) على الواتساب
  async function shareText(text) {
    if (isNative && Cap.Plugins.Share) {
      try { await Cap.Plugins.Share.share({ text, dialogTitle: "إرسال" }); return "shared"; }
      catch (e) { if (/cancel/i.test(e?.message || "")) return "cancelled"; }
    } else if (navigator.share) {
      try { await navigator.share({ text }); return "shared"; }
      catch (e) { if (e.name === "AbortError") return "cancelled"; }
    }
    try { await navigator.clipboard.writeText(text); toast("✅ اتنسخ. الصقه في محادثة المشرف على الواتساب"); }
    catch { prompt("انسخ الرسالة دي وابعتها للمشرف:", text); }
    return "copied";
  }
  async function saveFile(file) {
    if (Array.isArray(file)) { for (const f of file) { await saveFile(f); await new Promise((r) => setTimeout(r, 350)); } return; }
    if (isNative) {
      try {
        await Cap.Plugins.Filesystem.writeFile({ path: "DSS/" + file.name, data: await blobToBase64(file), directory: "DOCUMENTS", recursive: true });
        toast("اتحفظ في Documents/DSS");
      } catch { toast("مقدرتش أحفظ الملف", true); }
      return;
    }
    const url = URL.createObjectURL(file);
    const a = document.createElement("a");
    a.href = url; a.download = file.name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast("الملف اتنزل على الجهاز");
  }

  let pending = null;
  const markSent = (id) => { if (reports[id]) { reports[id].sentAt = nowEff(); reports[id].firstSentAt = reports[id].firstSentAt || nowEff(); if (clockBack) reports[id].clk = 1; if (!isLocked(reports[id])) reports[id].updatedAt = Date.now(); saveReports(); syncSoon(200); } };
  async function sendReport(idOrReport) {
    const id = typeof idOrReport === "string" ? idOrReport : null;
    const r = id ? reports[id] : idOrReport;
    if (!r) return;
    el.busy.hidden = false;
    if (id && reports[id] && !reports[id].firstSentAt && !isLocked(reports[id])) { reports[id].firstSentAt = nowEff(); if (clockBack) reports[id].clk = 1; saveReports(); }
    try {
      const canvas = await renderCanvas(id ? reports[id] : r);
      const blob = await new Promise((res) => canvas.toBlob(res, "image/png"));
      const file = new File([blob], `DSS_${r.date}_${Date.now().toString().slice(-5)}.png`, { type: "image/png" });
      const text = `${TYPES[typeOf(r)].title} - ${r.project} - ${r.dept} - ${typeOf(r) === "night" ? "ليلة " : ""}${dayNameOf(r.date)} ${fmtDate(r.date)} (${r.people.length} ${typeOf(r) === "ot" ? "في السهرة" : "حاضر"})`;
      el.busy.hidden = true;
      const res = await shareFile(file, text);
      if (res === "shared") markSent(id);
      else if (res === "unsupported") { await saveFile(file); markSent(id); }
      else if (res === "retry") { pending = { file, text, id }; el.readyDlg.showModal(); }
    } catch (err) {
      console.error(err);
      toast("حصلت مشكلة في تجهيز الصورة، جرب تاني", true);
    } finally { el.busy.hidden = true; }
  }
  el.dlgShare.addEventListener("click", async () => {
    if (!pending) return;
    const res = await shareFile(pending.file, pending.text);
    if (res === "unsupported" || res === "retry") await saveFile(pending.file);
    if (res !== "cancelled") markSent(pending.id);
    el.readyDlg.close();
  });
  el.dlgDownload.addEventListener("click", () => { if (pending) { saveFile(pending.file); markSent(pending.id); } el.readyDlg.close(); });
  el.dlgClose.addEventListener("click", () => el.readyDlg.close());

  /* ---------- النسخة الاحتياطية ---------- */
  el.exportBtn.addEventListener("click", async () => {
    const data = { app: "DSS-Hodoor", version: 3, exportedAt: new Date().toISOString(), reports, profile: getProfile(), settings: getSettings() };
    const file = new File([JSON.stringify(data)], `DSS_Backup_${todayISO()}.json`, { type: "application/json" });
    const res = await shareFile(file, `نسخة احتياطية - ${Object.keys(reports).length} تقرير`);
    if (res === "unsupported" || res === "retry") await saveFile(file);
  });
  el.importBtn.addEventListener("click", () => el.importFile.click());
  el.importFile.addEventListener("change", async () => {
    const f = el.importFile.files[0];
    el.importFile.value = "";
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (data.app !== "DSS-Hodoor" || typeof data.reports !== "object") throw new Error("bad file");
      const n = Object.keys(data.reports).length;
      if (!confirm(`الملف فيه ${n} تقرير. أدمجه مع التقارير اللي على الجهاز؟`)) return;
      let added = 0;
      for (const [id, r] of Object.entries(data.reports)) {
        if (!reports[id] || (r.updatedAt || 0) > (reports[id].updatedAt || 0)) { reports[id] = r; added++; }
      }
      saveReports();
      if (data.profile && !getProfile()) store.set("dss2.profile", data.profile);
      toast(`تم استرجاع ${added} تقرير`);
      openHistory();
    } catch { toast("الملف ده مش نسخة احتياطية صحيحة", true); }
  });

  /* ---------- إرسال بيانات المشرف للإدارة ---------- */
  function deviceId() {
    let id = localStorage.getItem("dss2.deviceId");
    if (!id) { id = Math.random().toString(36).slice(2, 8).toUpperCase(); localStorage.setItem("dss2.deviceId", id); }
    return id;
  }
  el.sendData.addEventListener("click", async () => {
    const p = getProfile();
    if (!p) { toast("فعّل التطبيق الأول", true); return; }
    const mine = Object.fromEntries(Object.entries(reports).filter(([, r]) => r.supId === p.supId));
    const list = Object.values(mine);
    if (!list.length) { toast("لسه مفيش تقارير تتبعت", true); return; }
    const dates = list.map((r) => r.date).sort();
    const data = { app: "DSS-Hodoor", kind: "supervisor-data", version: 3, deviceId: deviceId(), supId: p.supId, supervisor: p.name, dept: p.dept,
      exportedAt: new Date().toISOString(), reports: mine };
    const file = new File([JSON.stringify(data)], `DSS_Data_${p.supId}_${todayISO()}.json`, { type: "application/json" });
    const text = `بيانات المشرف ${p.name} (${p.supId}) - ${list.length} تقرير (من ${fmtDate(dates[0])} لـ ${fmtDate(dates[dates.length - 1])})`;
    const res = await shareFile(file, text);
    if (res === "unsupported" || res === "retry") await saveFile(file);
    if (res !== "cancelled") { setSettings({ lastDataSent: Date.now() }); openHome(); toast("الملف جاهز يتبعت للإدارة ✅"); }
  });

  /* ---------- خروج من حساب المشرف (للمدير بس) ----------
     1) تأكيد المدير  2) ملف بيانات المشرف بيتبعت/يتحفظ الأول  3) بعدها تقاريره وتفعيله بيتمسحوا من الموبايل */
  el.logoutSup.addEventListener("click", async () => {
    const p = getProfile();
    if (!p) return;
    if (!confirm(`خروج من حساب المشرف "${p.name}" (${p.dept}) على الموبايل ده؟\nهيتطلّع ملف بتقاريره الأول، وبعدها تقاريره وتفعيله هيتمسحوا من الموبايل.`)) return;
    if (!(await window.DSSAdmin.verifyAdmin("خروج من حساب المشرف"))) return;
    const mine = Object.fromEntries(Object.entries(reports).filter(([, r]) => r.supId === p.supId));
    const n = Object.keys(mine).length;
    if (n) {
      const dates = Object.values(mine).map((r) => r.date).sort();
      const data = { app: "DSS-Hodoor", kind: "supervisor-data", version: 3, deviceId: deviceId(), supId: p.supId, supervisor: p.name, dept: p.dept,
        exportedAt: new Date().toISOString(), reason: "logout", reports: mine };
      const file = new File([JSON.stringify(data)], `DSS_Data_${p.supId}_final_${todayISO()}.json`, { type: "application/json" });
      toast("ابعت الملف ده لنفسك (أو احفظه) قبل الخروج");
      const res = await shareFile(file, `آخر بيانات المشرف ${p.name} (${p.supId}) قبل الخروج - ${n} تقرير (من ${fmtDate(dates[0])} لـ ${fmtDate(dates[dates.length - 1])})`);
      if (res === "cancelled") { toast("الخروج اتلغى: لازم الملف يتبعت أو يتحفظ الأول", true); return; }
      if (res === "unsupported" || res === "retry") await saveFile(file);
    }
    for (const id of Object.keys(mine)) delete reports[id];
    saveReports();
    localStorage.removeItem("dss2.profile");
    localStorage.removeItem("dss2.newWorkers." + p.supId);
    localStorage.removeItem("dss2.ohda");
    ["dss2.msgs", "dss2.msgRead", "dss2.supPushSent"].forEach((k) => localStorage.removeItem(k));
    const st = getSettings(); delete st.project; delete st.staff; delete st.lastDataSent; delete st.supervisor; delete st.dept;
    store.set(K.settings, st);
    toast(`✅ خرجت من حساب ${p.name}${n ? ` (${n} تقرير اتبعت واتمسح)` : ""}`);
    openHome();
  });

  // أدوات مشتركة مع لوحة المدير (admin.js)
  window.DSS = { store, toast, go, show, syncSoon, getProfile, esc, dash, norm, fmtDate, dayNameOf, todayISO, parseISO, monthOf, reportId,
    shareFile, saveFile, shareReady: (file, text) => { pending = { file, text }; el.readyDlg.showModal(); }, shareText, showReport, deviceId, nowEff, DEPTS, DEFAULT_PROJECTS, isLegacy, TYPES, MAINT, typeOf, typesFor, isLate, unlockCode,
    get reports() { return reports; }, getSettings, saveReports, isLocked };

  /* ---------- البداية ---------- */
  if ("serviceWorker" in navigator && location.protocol !== "file:" && !isNative) {
    window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden && !$("scr-home").hidden) openHome(); });

  /* ---------- رسالة تسطيب التطبيق ---------- */
  const standalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (!isNative && !standalone && isIOS && !localStorage.getItem("dss2.iosHintClosed")) el.iosInstall.hidden = false;
  el.iosInstallClose.addEventListener("click", () => { el.iosInstall.hidden = true; localStorage.setItem("dss2.iosHintClosed", "1"); });
  let installEvt = null;
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvt = e; el.androidInstall.hidden = false; });
  el.androidInstall.addEventListener("click", async () => {
    if (!installEvt) return;
    installEvt.prompt();
    await installEvt.userChoice.catch(() => {});
    installEvt = null; el.androidInstall.hidden = true;
  });
  window.addEventListener("appinstalled", () => { el.androidInstall.hidden = true; toast("التطبيق اتسطّب ✅"); });

  migrateV1();
  nowEff();
  // لينك تفعيل/فتح جاي من الواتساب: في التطبيق (dsshodoor://…) أو في نسخة الويب (#t=…)
  if (window.DSSMsgs) setTimeout(() => window.DSSMsgs.setupSupPush(), 2500);
  if (isNative && Cap.Plugins.LocalNotifications) { Cap.Plugins.LocalNotifications.addListener("localNotificationActionPerformed", () => go("#new")); setTimeout(scheduleReminders, 3000); }
  if (isNative && Cap.Plugins.App) {
    // زرار الرجوع بتاع الموبايل: يقفل أي نافذة مفتوحة ← يرجع للشاشة اللي قبلها ← ومن الشاشة الرئيسية يقفل التطبيق
    Cap.Plugins.App.addListener("backButton", () => {
      const dlg = [...document.querySelectorAll("dialog[open]")].pop();
      if (dlg) { if (dlg.id === "authDlg") $("authCancel").click(); else dlg.close(); return; }
      if (!$("scr-home").hidden) { Cap.Plugins.App.exitApp(); return; }
      el.backBtn.click();
    });
    Cap.Plugins.App.addListener("appUrlOpen", (e) => e && e.url && handleToken(decodeURIComponent(e.url)));
    Promise.resolve(Cap.Plugins.App.getLaunchUrl && Cap.Plugins.App.getLaunchUrl()).then((r) => r && r.url && setTimeout(() => handleToken(decodeURIComponent(r.url)), 500)).catch(() => {});
  }
  const hashToken = () => { if (!location.hash.startsWith("#t=")) return false; const t = decodeURIComponent(location.hash.slice(3)); history.replaceState(null, "", "#home"); setTimeout(() => handleToken(t), 400); return true; };
  window.addEventListener("hashchange", hashToken);
  hashToken();
  // بنستنى admin.js يتحمّل الأول علشان رابط لوحة المدير يشتغل
  // (السكريبتات المؤجلة بتشتغل والصفحة "interactive"، فلازم نستنى DOMContentLoaded مش "loading" بس)
  if (document.readyState !== "complete") document.addEventListener("DOMContentLoaded", route); else route();

  // للاختبار فقط
  window.__dss = { get reports() { return reports; }, get cur() { return cur; }, renderCanvas };
})();
