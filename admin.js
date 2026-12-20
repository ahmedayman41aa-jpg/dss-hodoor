/* DSS - لوحة المدير: سجل العمال + المشرفين والتفعيل + تجميع البيانات بالمدد + Excel للسراكي */
(() => {
  "use strict";
  const D = window.DSS;
  const $ = (id) => document.getElementById(id);
  const { esc, fmtDate, dayNameOf, todayISO, toast } = D;
  const num = (v) => { const n = parseFloat(String(v ?? "").replace(",", ".")); return isFinite(n) && n > 0 ? n : 0; };
  const fmtN = (n) => String(Math.round(n * 100) / 100);
  const pad = (n) => String(n).padStart(2, "0");
  const isoOf = (y, m0, d) => { const t = new Date(y, m0, d); return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`; };
  const addDays = (iso, k) => { const [y, m, d] = iso.split("-").map(Number); return isoOf(y, m - 1, d + k); };
  const diffDays = (a, b) => Math.round((Date.UTC(...b.split("-").map((v, i) => (i === 1 ? v - 1 : +v))) - Date.UTC(...a.split("-").map((v, i) => (i === 1 ? v - 1 : +v)))) / 864e5);
  const dm = (iso) => `${+iso.slice(8)}/${+iso.slice(5, 7)}`;
  const serialToISO = (n) => new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 864e5).toISOString().slice(0, 10);
  // أسامي الشهور زي ملف النظام المالي بالظبط
  const MONTHS = ["يناير", "فبراير", "مارس", "ابريل", "مايو", "يونيو", "يوليو", "اغسطس", "سبتمبر", "اكتوبر", "نوفمبر", "ديسمبر"];
  const N_DAYS = 16;

  /* ---------- قاعدة بيانات المدير (IndexedDB) ---------- */
  const DB = "dss-admin", ST = "reports";
  let dbp = null;
  const idb = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB, 2);
    r.onupgradeneeded = () => {
      if (!r.result.objectStoreNames.contains(ST)) r.result.createObjectStore(ST, { keyPath: "key" });
      if (!r.result.objectStoreNames.contains("keys")) r.result.createObjectStore("keys");
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
  const tx = async (mode, fn) => {
    const db = await idb();
    return new Promise((res, rej) => {
      const t = db.transaction(ST, mode);
      const out = fn(t.objectStore(ST));
      t.oncomplete = () => res(out && out.result !== undefined ? out.result : undefined);
      t.onerror = () => rej(t.error);
    });
  };
  const dbAll = () => tx("readonly", (s) => s.getAll());
  const dbPut = (items) => tx("readwrite", (s) => { items.forEach((i) => s.put(i)); });
  const dbClear = () => tx("readwrite", (s) => s.clear());
  const keyTx = async (mode, fn) => { const db = await idb(); return new Promise((res, rej) => { const t = db.transaction("keys", mode); const r = fn(t.objectStore("keys")); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); }); };

  const SRC_KEY = "dss2.admin.sources", REG_KEY = "dss2.admin.register", SUPS_KEY = "dss2.admin.sups", MAP_KEY = "dss2.admin.codemap";
  const sources = () => D.store.get(SRC_KEY, {});
  let REG, MAP;
  const reg = () => (REG === undefined ? (REG = D.store.get(REG_KEY, null)) : REG);
  const sups = () => D.store.get(SUPS_KEY, []);
  const codeMap = () => MAP || (MAP = D.store.get(MAP_KEY, {}));
  const supDepts = (s) => s.depts || [s.dept];
  const markDirty = () => { localStorage.setItem("dss2.admin.dirty", String(Date.now())); autoBackupSoon(); };
  // 💾 نسخة احتياطية أوتوماتيك على السيرفر بعد كل تغيير (إعدادات لوحة المدير، متشفرة بمفتاح المدير)
  let abT = null;
  const autoBackupSoon = () => { clearTimeout(abT); abT = setTimeout(() => autoBackup().catch(() => {}), 4000); };
  async function autoBackup() {
    const key = await keyTx("readonly", (st) => st.get("backup")).catch(() => null);
    if (!key || !D.store.get("dss2.admin.signkey", null)) return;
    const ls = {};
    for (const k of Object.keys(localStorage)) if (k.startsWith("dss2.admin.") && !/\.(auth|signkey|dirty|ohda|srvsince|srvat|srvsups|pushtok)$/.test(k)) ls[k] = localStorage.getItem(k);
    const file = await window.DSSSec.encryptBackup(key, { ls, idb: [], at: new Date().toISOString(), auto: true });
    const res = await adminCall("backup_put", { file });
    if (res.ok) { localStorage.removeItem("dss2.admin.dirty"); localStorage.setItem("dss2.admin.autobk", String(Date.now())); if (!$("scr-setup").hidden) renderSetup(); }
  }
  const otMax = () => +D.store.get("dss2.admin.otmax", 6) || 6;
  const DUP_KEY = "dss2.admin.dupres";
  const dupRes = () => D.store.get(DUP_KEY, {});
  // 🚚 السواقين باليومية: بيتشالوا من "للسراكي" وليهم شيت لوحدهم (ذهاب + سهرة ÷ 9)
  const DRV_KEY = "dss2.admin.drivers";
  const drivers = () => D.store.get(DRV_KEY, [{ code: "W047", sheet: "ربع نقل - محمد درويش" }]);
  const isDriver = (code) => !!code && drivers().some((d) => d.code === code);
  // 💸 السلف على العمال: مصروفات بند "سلف" من العهد (آخر نسخة نزلت في شاشة العهد)
  const advances = (start, end) => (D.store.get("dss2.admin.ohda", { moves: [] }).moves || [])
    .filter((m) => m.kind === "out" && m.item === "سلف" && m.wcode && !m.deleted && !m.rejected && m.date >= start && m.date <= end);
  const sitesList = () => reg()?.sites?.length ? reg().sites : D.DEFAULT_PROJECTS;
  const deptsList = () => reg()?.depts?.length ? reg().depts : D.DEPTS;

  /* ---------- حماية لوحة المدير ----------
     1) مفتاح المدير: من غيره أي موبايل مش هيقدر يجهّز لوحة المدير أصلاً (التطبيق فيه بصمة المفتاح بس، مش المفتاح)
     2) باسورد قوي (PBKDF2) + بصمة الصباع/الوش على أندرويد
     3) 5 محاولات غلط = قفل 15 دقيقة (وبتزيد) • قفل تلقائي بعد 5 دقايق أو أول ما تخرج من التطبيق
     4) نسيت الباسورد = مفتاح المدير بس (من غير مسح البيانات) */
  const MASTER = { salt: "DSS-ADMIN-MASTER-v1", iter: 150000, hash: "17a6e6bb32d3b34f1e7ff0d647276bac52192ef68d5d1749dc66a13a3d305d52" };
  const AUTH_KEY = "dss2.admin.auth", OLD_PASS_KEY = "dss2.admin.pass", SESSION = "dss2.admin.ok";
  const IDLE_MS = 5 * 60 * 1000;
  const getAuth = () => D.store.get(AUTH_KEY, null);
  const setAuth = (a) => D.store.set(AUTH_KEY, a);
  const hex = (buf) => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, "0")).join("");
  async function pbkdf2(pass, salt, iter) {
    const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(pass), "PBKDF2", false, ["deriveBits"]);
    return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations: iter }, k, 256));
  }
  const normKey = (k) => String(k || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const checkMaster = async (k) => (await pbkdf2(normKey(k), MASTER.salt, MASTER.iter)) === MASTER.hash;

  // بصمة الصباع / الوش (تطبيق الأندرويد بس)
  const Bio = window.Capacitor?.isNativePlatform?.() ? window.Capacitor.Plugins?.NativeBiometric : null;
  async function bioAvailable() { try { return !!(Bio && (await Bio.isAvailable({ useFallback: false })).isAvailable); } catch { return false; } }
  async function bioVerify(reason) {
    try { await Bio.verifyIdentity({ reason, title: "لوحة المدير - DSS", subtitle: reason, description: "", negativeButtonText: "استخدم الباسورد", useFallback: false, maxAttempts: 3 }); return true; }
    catch { return false; }
  }

  // شاشة إدخال سرية (الباسورد مبيظهرش وانت بتكتبه)
  function askSecret({ title, msg = "", placeholder = "", forgot = false, ok = "دخول" }) {
    return new Promise((res) => {
      const dlg = $("authDlg");
      $("authTitle").textContent = title; $("authMsg").textContent = msg;
      $("authInput").value = ""; $("authInput").placeholder = placeholder;
      $("authOk").textContent = ok; $("authForgot").hidden = !forgot;
      const done = (v) => { dlg.close(); cleanup(); res(v); };
      const onOk = (e) => { e.preventDefault(); done($("authInput").value); };
      const onCancel = () => done(null);
      const onForgot = () => done("__forgot__");
      const cleanup = () => { $("authForm").removeEventListener("submit", onOk); $("authCancel").removeEventListener("click", onCancel); $("authForgot").removeEventListener("click", onForgot); dlg.removeEventListener("cancel", onCancel); };
      $("authForm").addEventListener("submit", onOk); $("authCancel").addEventListener("click", onCancel); $("authForgot").addEventListener("click", onForgot); dlg.addEventListener("cancel", onCancel);
      dlg.showModal(); setTimeout(() => $("authInput").focus(), 50);
    });
  }
  const strongEnough = (p) => p.length >= 6 && /[0-9]/.test(p) && /[^0-9\s]/.test(p);

  async function chooseNewPassword(first) {
    for (;;) {
      const p1 = await askSecret({ title: first ? "اعمل باسورد للوحة المدير" : "الباسورد الجديد", msg: "6 حروف على الأقل، فيهم حروف وأرقام.", placeholder: "الباسورد", ok: "التالي" });
      if (p1 === null) return false;
      if (!strongEnough(p1)) { toast("الباسورد لازم 6 حروف على الأقل، فيهم حروف وأرقام", true); continue; }
      const p2 = await askSecret({ title: "اكتب الباسورد تاني للتأكيد", placeholder: "الباسورد", ok: "حفظ" });
      if (p2 === null) return false;
      if (p2 !== p1) { toast("الباسورد مش متطابق، جرّب تاني", true); continue; }
      const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
      const a = { ...(getAuth() || {}), salt, iter: 150000, hash: await pbkdf2(p1, salt, 150000), fails: 0, lockUntil: 0, setAt: Date.now() };
      if (await bioAvailable()) a.bio = await bioVerify("فعّل البصمة لفتح لوحة المدير");
      setAuth(a);
      localStorage.removeItem(OLD_PASS_KEY);
      toast(a.bio ? "✅ الباسورد اتحفظ والبصمة اتفعّلت" : "✅ الباسورد اتحفظ");
      return true;
    }
  }
  async function askMaster(why) {
    const k = await askSecret({ title: "🔑 مفتاح المدير", msg: why, placeholder: "XXXX-XXXX-XXXX-XXXX", ok: "تأكيد" });
    if (k === null) return false;
    if (!(await checkMaster(k))) { toast("مفتاح المدير غلط", true); return false; }
    return k;
  }
  // مفاتيح موبايل المدير: مفتاح التوقيع (للينكات) + مفتاح النسخة الاحتياطية — بيتفكّوا بمفتاح المدير مرة واحدة
  async function setupKeys(master) {
    try {
      D.store.set("dss2.admin.signkey", await window.DSSSec.unlockSigningKey(master));
      const bk = await window.DSSSec.deriveBackupKey(master);
      await keyTx("readwrite", (st) => st.put(bk, "backup"));
      return true;
    } catch (e) { console.error(e); toast("مقدرتش أجهّز مفاتيح التوقيع", true); return false; }
  }
  async function getSignKey() {
    let k = D.store.get("dss2.admin.signkey", null);
    if (k) return k;
    const m = await askMaster("علشان تعمل لينكات موقّعة على الموبايل ده، اكتب مفتاح المدير (مرة واحدة بس).");
    if (!m || !(await setupKeys(m))) return null;
    return D.store.get("dss2.admin.signkey", null);
  }
  async function getBackupKey() {
    let k = await keyTx("readonly", (st) => st.get("backup")).catch(() => null);
    if (k) return k;
    const m = await askMaster("علشان تعمل نسخة احتياطية على الموبايل ده، اكتب مفتاح المدير (مرة واحدة بس).");
    if (!m || !(await setupKeys(m))) return null;
    return keyTx("readonly", (st) => st.get("backup"));
  }
  const randId = () => window.DSSSec.b64u(crypto.getRandomValues(new Uint8Array(9)));
  const lockedFor = (a) => Math.max(0, (a.lockUntil || 0) - Date.now());
  async function passwordLogin(reason) {
    for (;;) {
      const a = getAuth();
      const wait = lockedFor(a);
      if (wait) { toast(`🔒 محاولات غلط كتير. استنى ${Math.ceil(wait / 60000)} دقيقة`, true); return false; }
      const p = await askSecret({ title: "🔒 باسورد لوحة المدير", msg: reason || "", placeholder: "الباسورد", forgot: true });
      if (p === null) return false;
      if (p === "__forgot__") {
        const m = await askMaster("علشان تعمل باسورد جديد، اكتب مفتاح المدير.");
        if (!m) return false;
        const ok = await chooseNewPassword(false);
        if (ok) await setupKeys(m);
        return ok;
      }
      if ((await pbkdf2(p, a.salt, a.iter)) === a.hash) { setAuth({ ...a, fails: 0, lockUntil: 0 }); return true; }
      const fails = (a.fails || 0) + 1;
      const lock = fails % 5 === 0 ? Date.now() + 15 * 60000 * 2 ** (fails / 5 - 1) : a.lockUntil;
      setAuth({ ...a, fails, lockUntil: lock });
      toast(fails % 5 === 0 ? `🔒 ${fails} محاولات غلط. اللوحة اتقفلت ${15 * 2 ** (fails / 5 - 1)} دقيقة` : `الباسورد غلط (فاضل ${5 - (fails % 5)} محاولات)`, true);
      if (fails % 5 === 0) return false;
    }
  }
  // تأكيد الهوية: البصمة الأول (لو متفعّلة) وبعدين الباسورد
  async function verifyOwner(reason) {
    const a = getAuth();
    if (!a) return false;
    if (lockedFor(a)) { toast(`🔒 اللوحة مقفولة ${Math.ceil(lockedFor(a) / 60000)} دقيقة`, true); return false; }
    if (a.bio && (await bioAvailable()) && (await bioVerify(reason))) return true;
    return passwordLogin(reason);
  }
  const sessionOk = () => Date.now() - (+sessionStorage.getItem(SESSION) || 0) < IDLE_MS;
  const touch = () => sessionStorage.setItem(SESSION, String(Date.now()));
  const lockNow = () => sessionStorage.removeItem(SESSION);
  async function unlock() {
    if (sessionOk()) { touch(); return true; }
    D.show("home"); // متسيبش أي بيانات ظاهرة ورا شاشة الباسورد
    if (!getAuth()) {
      // أول مرة على الموبايل ده: لازم مفتاح المدير
      const m = await askMaster("أول مرة تفتح لوحة المدير على الموبايل ده. اكتب مفتاح المدير (معاك انت بس).");
      if (!m) return false;
      if (!(await chooseNewPassword(true))) return false;
      await setupKeys(m);
      touch(); return true;
    }
    if (await verifyOwner("افتح لوحة المدير")) { touch(); return true; }
    return false;
  }
  // قفل تلقائي: 5 دقايق من غير استخدام، أو أول ما التطبيق يروح للخلفية
  const onAdminScreen = () => ["scr-admin", "scr-setup", "scr-aohda"].some((id) => !$(id).hidden) || location.hash.startsWith("#aview/");
  ["pointerdown", "keydown", "scroll"].forEach((ev) => document.addEventListener(ev, () => { if (onAdminScreen() && sessionOk()) touch(); }, { passive: true }));
  setInterval(() => { if (onAdminScreen() && !sessionOk()) { lockNow(); toast("🔒 لوحة المدير اتقفلت تلقائي"); D.go("#home", true); } }, 15000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) return;
    lockNow();
    if (onAdminScreen()) { D.show("home"); history.replaceState(null, "", "#home"); }
  });

  /* ---------- سجل العمال من ملف النظام المالي ---------- */
  async function importRegister(file) {
    const X = window.XLSX;
    if (!X) throw new Error("xlsx");
    const wb = X.read(await file.arrayBuffer(), { type: "array", sheets: ["سجل العمال", "القوائم"], cellFormula: false, cellHTML: false, cellStyles: false });
    const ws = wb.Sheets["سجل العمال"];
    if (!ws) throw new Error("مفيش شيت اسمه سجل العمال في الملف");
    const rows = X.utils.sheet_to_json(ws, { header: 1, defval: "", raw: true });
    const hi = rows.findIndex((r) => r.includes("الكود") && r.includes("الاسم"));
    if (hi < 0) throw new Error("مش لاقي عناوين شيت سجل العمال");
    const H = rows[hi], ix = (n) => H.indexOf(n);
    const s = (r, n) => (ix(n) >= 0 ? String(r[ix(n)] ?? "").trim() : "");
    const workers = [];
    let left = 0;
    for (const r of rows.slice(hi + 1)) {
      const code = s(r, "الكود"), name = s(r, "الاسم");
      if (!code || !name) continue;
      if (s(r, "الحالة") !== "شغال") { left++; continue; }
      workers.push({ code, name, job: s(r, "المهنة"), dept: s(r, "القسم"), site: s(r, "الموقع الحالي"), label: s(r, "للاختيار") || `${code} - ${name}` });
    }
    // القوائم: المواقع + الأقسام + المدد
    const sites = [], depts = [], periods = [];
    const lw = wb.Sheets["القوائم"];
    if (lw) {
      const L = X.utils.sheet_to_json(lw, { header: 1, defval: "", raw: true });
      const li = L.findIndex((r) => r.includes("المواقع") && r.includes("الأقسام"));
      if (li >= 0) {
        const cS = L[li].indexOf("المواقع"), cD = L[li].indexOf("الأقسام"), cP = L[li].indexOf("مدة الساركي");
        for (let i = li + 1; i < L.length; i++) {
          const v = String(L[i][cS] ?? "").trim(); if (v && v !== "غير محدد" && !sites.includes(v)) sites.push(v);
          const d = String(L[i][cD] ?? "").trim(); if (d && !depts.includes(d)) depts.push(d);
          if (cP >= 0) {
            const pn = String(L[i][cP] ?? "").trim(), from = L[i][cP + 1], to = L[i][cP + 2];
            if (pn && typeof from === "number") periods.push({ name: pn, from: serialToISO(from), to: typeof to === "number" ? serialToISO(to) : "" });
          }
        }
      }
    }
    periods.sort((a, b) => a.from.localeCompare(b.from));
    const data = { workers, sites, depts, periods, left, fileName: file.name, importedAt: new Date().toISOString() };
    D.store.set(REG_KEY, data);
    REG = data;
    return data;
  }

  /* ---------- المدد (من ملف النظام المالي، أو محسوبة بنفس القاعدة) ---------- */
  // من 1/1/2027: من 1 لـ 15 ومن 16 لآخر الشهر، والثانية ديسمبر 2026 من 21 لـ 31 (قرار أحمد 20/12/2026)
  function periodOf(iso) {
    const [y, m, d] = iso.split("-").map(Number);
    if (iso >= "2027-01-01") return d <= 15 ? { start: isoOf(y, m - 1, 1), end: isoOf(y, m - 1, 15), y, m, half: 1 } : { start: isoOf(y, m - 1, 16), end: isoOf(y, m, 0), y, m, half: 2 };
    if (iso >= "2026-12-21") return { start: "2026-12-21", end: "2026-12-31", y: 2026, m: 12, half: 2 };
    if (d >= 6 && d <= 20) return { start: isoOf(y, m - 1, 6), end: isoOf(y, m - 1, 20), y, m, half: 1 };
    if (d >= 21) return { start: isoOf(y, m - 1, 21), end: isoOf(y, m, 5), y, m, half: 2 };
    return periodOf(isoOf(y, m - 2, 21));
  }
  const computedName = (p) => `${p.half === 1 ? "الأولى" : "الثانية"} ${MONTHS[p.m - 1]} ${p.y}`;
  // الأيام الفعلية للمدة: من "من" لحد اليوم اللي قبل بداية المدة اللي بعدها (زي أعمدة يوم 1..16 في السراكي)
  function periodList() {
    const today = todayISO();
    const minDate = cache.reduce((a, x) => (x.rep.date < a ? x.rep.date : a), today);
    const list = [];
    const rp = reg()?.periods || [];
    rp.forEach((p, i) => {
      const next = rp[i + 1];
      const end = next ? addDays(next.from, -1) : periodOf(p.from).end;
      list.push({ name: p.name, start: p.from, end: diffDays(p.from, end) >= N_DAYS ? addDays(p.from, N_DAYS - 1) : end });
    });
    // أي مدة مش موجودة في الملف بتتحسب بنفس القاعدة
    let p = periodOf(today);
    for (let i = 0; i < 120; i++) {
      if (!list.some((x) => x.start === p.start)) list.push({ name: computedName(p), start: p.start, end: p.end });
      if (p.start <= minDate) break;
      p = periodOf(addDays(p.start, -1));
    }
    return list.filter((x) => x.start <= today && x.end >= minDate).sort((a, b) => b.start.localeCompare(a.start));
  }
  function daysBetween(a, b) {
    const out = [];
    for (let d = a; d <= b && out.length < 400; d = addDays(d, 1)) out.push(d);
    return out;
  }

  /* ---------- البيانات المجمّعة ---------- */
  let cache = []; // [{key, src, rep}] — تقارير متفعّلة بس (فيها كود المشرف)
  let periods = [];
  let anyQR = false;
  async function loadAll() {
    const imported = await dbAll();
    const map = new Map(imported.filter((x) => x.rep?.supId && !x.key.startsWith("QR:")).map((x) => [x.key, x]));
    for (const [id, r] of Object.entries(D.reports)) if (r.supId) map.set("SUP:" + r.supId + "|" + id, { key: "SUP:" + r.supId + "|" + id, src: "SUP:" + r.supId, rep: r });
    // الصور (QR) هي المرجع: لو ملف البيانات مختلف عنها، الصورة هي اللي بتتحسب وبيظهر تنبيه
    const qrs = imported.filter((x) => x.key.startsWith("QR:"));
    anyQR = qrs.length > 0;
    for (const q of qrs) {
      const fk = "SUP:" + q.rep.supId + "|" + q.id;
      const f = map.get(fk);
      const byCode = new Map((f?.rep.people || []).map((p) => [p.code || "N:" + p.name, p]));
      const people = q.rep.people.map((qp) => {
        const k = qp.code || "N:" + qp.name, fp = byCode.get(k) || {};
        const w = qp.code ? reg()?.workers.find((x) => x.code === qp.code) : null;
        return { ...fp, code: qp.code || "", name: fp.name || w?.name || qp.name || qp.code, job: fp.job || w?.job || "", dept: qp.dept || fp.dept || w?.dept, isNew: !qp.code, ot: qp.ot || "" };
      });
      let mismatch = null;
      if (f) {
        const fs = new Map((f.rep.people || []).map((p) => [p.code || "N:" + p.name, num(p.ot)]));
        const qs = new Map(q.rep.people.map((p) => [p.code || "N:" + p.name, num(p.ot)]));
        const diffs = [];
        for (const [k, h] of qs) if (!fs.has(k)) diffs.push(`${k} في الصورة بس`); else if (fs.get(k) !== h) diffs.push(`${k}: سهر ${fs.get(k)} في الملف و${h} في الصورة`);
        for (const k of fs.keys()) if (!qs.has(k)) diffs.push(`${k} في الملف بس`);
        if (diffs.length) mismatch = diffs;
      }
      const base = f ? f.rep : { ...q.rep, qrOnly: true, staff: {} };
      map.set(fk, { key: fk, src: "SUP:" + q.rep.supId, rep: { ...base, people, hasQR: true, mismatch } });
    }
    // تقرير مشرف ماسك أكتر من قسم: بيتقسم هنا لتقرير لكل قسم (الحسابات والسراكي زي ما هي)
    cache = [...map.values()].flatMap((x) => {
      const ds = x.rep.depts;
      if (!ds || ds.length < 2) return [x];
      return ds.map((d) => ({ ...x, key: x.key + "#" + d, rep: { ...x.rep, dept: d, combinedDept: x.rep.dept, people: (x.rep.people || []).filter((p) => (p.dept || ds[0]) === d) } }))
        .filter((y) => y.rep.people.length);
    });
    return cache;
  }
  // 🔗 العامل الجديد (من غير كود) بيتربط بكوده لوحده لو اسمه موجود في سجل العمال (بنفس الاسم بالظبط بعد توحيد الحروف)
  const normName = (s) => String(s || "").replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/[ًٌٍَُِّْـ]/g, "").replace(/\s+/g, " ").trim();
  let byNameIdx = null, byNameFor = null;
  function regCodeByName(name) {
    const r = reg(); if (!r) return "";
    if (byNameFor !== r) { byNameFor = r; byNameIdx = new Map(); for (const w of r.workers) { const k = normName(w.name); byNameIdx.set(k, byNameIdx.has(k) ? null : w.code); } }
    return byNameIdx.get(normName(name)) || ""; // null = اسمين متشابهين بالظبط ← لازم تختار بإيدك
  }
  const autoCode = (p) => p.code || codeMap()[p.name] || regCodeByName(p.name);
  const wKey = (p) => autoCode(p) || "NEW:" + p.name;
  function wInfo(p) {
    const code = autoCode(p) || "";
    const w = code ? reg()?.workers.find((x) => x.code === code) : null;
    return { code, label: code ? (w?.label || p.label || `${code} - ${p.name}`) : `جديد - ${p.name}`, name: w?.name || p.name, job: w?.job || p.job || "", isNew: !code };
  }

  /* ---------- الحالة والفلاتر ---------- */
  let tab = "workers", cardKey = "";
  const range = () => {
    const v = $("aPeriod").value;
    if (v === "custom") {
      let a = $("aFrom").value || todayISO(), b = $("aTo").value || a;
      if (b < a) [a, b] = [b, a];
      return { start: a, end: b, name: "", label: `من ${fmtDate(a)} إلى ${fmtDate(b)}` };
    }
    const p = periods[+v] || periods[0] || { start: todayISO(), end: todayISO(), name: "" };
    return { ...p, label: `${p.name} (${dm(p.start)} – ${dm(p.end)})` };
  };
  function filtered() {
    const { start, end } = range();
    const fp = $("aProject").value, fd = $("aDept").value, fs = $("aSup").value;
    return cache.filter(({ rep: r }) => r.date >= start && r.date <= end && (!fp || r.project === fp) && (!fd || r.dept === fd) && (!fs || r.supId === fs));
  }
  function fillFilters() {
    const opts = (id, all, list) => {
      const v = $(id).value;
      $(id).innerHTML = `<option value="">${all}</option>` + list.map(([val, txt]) => `<option value="${esc(val)}" ${val === v ? "selected" : ""}>${esc(txt)}</option>`).join("");
    };
    const reps = cache.map((x) => x.rep);
    opts("aProject", "كل المواقع", [...new Set([...sitesList(), ...reps.map((r) => r.project)])].map((x) => [x, x]));
    opts("aDept", "كل الأقسام", [...new Set([...deptsList(), ...reps.map((r) => r.dept)])].map((x) => [x, x]));
    const supMap = new Map(); reps.forEach((r) => supMap.set(r.supId, r.supervisor)); sups().forEach((s) => supMap.set(s.supId, s.name));
    opts("aSup", "كل المشرفين", [...supMap.entries()].map(([id, n]) => [id, `${n} (${id})`]));
    const pv = $("aPeriod").value, pvName = periods[+pv]?.name;
    periods = periodList();
    $("aPeriod").innerHTML = periods.map((p, i) => `<option value="${i}">${esc(p.name)}: من ${dm(p.start)} لـ ${dm(p.end)}</option>`).join("") + `<option value="custom">📅 من تاريخ لتاريخ…</option>`;
    const keep = pv === "custom" ? "custom" : periods.findIndex((p) => p.name === pvName);
    $("aPeriod").value = keep === "custom" ? "custom" : String(keep >= 0 ? keep : 0);
  }

  /* ---------- الحسابات ---------- */
  // خانة اليوم: الحضور = 1 • الصيانة = عدد الورديات (صبح + ليل = 2) • السهرة بتزوّد ساعات السهر بس
  function compute(list) {
    const { start, end } = range();
    const days = daysBetween(start, end);
    const rows = new Map(); const groups = new Map(); const fresh = new Map();
    let ot = 0;
    const getRow = (r, p) => {
      const k = wKey(p), info = wInfo(p);
      if (info.isNew) fresh.set(p.name, { name: p.name, job: p.job, dept: r.dept, site: r.project });
      const rk = `${r.project}|${r.dept}|${k}`;
      if (!rows.has(rk)) rows.set(rk, { ...info, key: k, project: r.project, dept: r.dept, days: {}, nDays: 0, ot: 0, ded: 0, deds: [], sups: new Set(), supIds: new Set() });
      const row = rows.get(rk);
      row.sups.add(r.supervisor); row.supIds.add(r.supId);
      return row;
    };
    for (const { rep: r } of list) {
      const t = D.typeOf(r);
      for (const p of r.people || []) {
        const row = getRow(r, p);
        const d = row.days[r.date] || (row.days[r.date] = { n: 0, ot: 0, types: [], w: {} });
        // نص يوم (إذن) = 0.5 • الخصم بيتحسب لوحده (عمود "خصم" في السراكي)
        if (t !== "ot" && !d.types.includes(t)) { d.types.push(t); d.w[t] = p.half ? 0.5 : 1; d.n = Math.min(2, Object.values(d.w).reduce((a, x) => a + x, 0)); if (p.half) d.half = true; }
        if (t !== "ot" && num(p.ded)) { d.ded = (d.ded || 0) + num(p.ded); row.ded += num(p.ded); row.deds.push({ date: r.date, n: num(p.ded), why: p.dedWhy || "" }); }
        const h = num(p.ot); // السهرة (أو السهر القديم جوه تقرير الحضور في الإصدار 1.3)
        if (h) { d.ot += h; row.ot += h; ot += h; }
      }
    }
    // عامل متسجل في أكتر من موقع/قسم في نفس اليوم (ونفس نوع الوردية) = تكرار لازم تختار يتحسب فين
    const res = dupRes(), byWD = new Map(), conflicts = [], otOver = [];
    for (const [rk, row] of rows) for (const [dt, d] of Object.entries(row.days)) {
      if (d.ot > otMax()) otOver.push({ name: row.name, code: row.code, date: dt, ot: d.ot });
      if (!d.n) continue;
      const k = row.key + "|" + dt;
      if (!byWD.has(k)) byWD.set(k, []);
      byWD.get(k).push({ rk, row, d });
    }
    for (const [k, list] of byWD) {
      if (list.length < 2) continue;
      const types = list.flatMap((x) => x.d.types);
      if (new Set(types).size === types.length) continue; // صيانة: صبح في موقع وليل في موقع تاني = مش تكرار
      const keep = res[k];
      if (keep && list.some((x) => x.rk === keep)) { for (const x of list) if (x.rk !== keep) { x.d.n = 0; x.d.types = []; x.d.w = {}; } }
      else conflicts.push({ k, name: list[0].row.name, code: list[0].row.code, date: k.split("|").pop(), options: list.map((x) => ({ rk: x.rk, label: `${x.row.project} • ${x.row.dept}` })) });
    }
    const workers = new Map();
    for (const row of rows.values()) {
      row.nDays = Object.values(row.days).reduce((a, d) => a + d.n, 0);
      const g = `${row.project}|${row.dept}`;
      if (!groups.has(g)) groups.set(g, { project: row.project, dept: row.dept, people: new Set(), days: 0, ot: 0 });
      const gg = groups.get(g); gg.people.add(row.key); gg.days += row.nDays; gg.ot += row.ot;
      if (!workers.has(row.key)) workers.set(row.key, { ...row, places: new Set(), byDate: {}, ot: 0, ded: 0 });
      const w = workers.get(row.key);
      w.places.add(`${row.project} • ${row.dept}`); w.ot += row.ot; w.ded += row.ded;
      for (const [dt, d] of Object.entries(row.days)) w.byDate[dt] = Math.max(w.byDate[dt] || 0, d.n);
    }
    const sortAr = (a, b) => a.project.localeCompare(b.project, "ar") || a.dept.localeCompare(b.dept, "ar");
    const wl = [...workers.values()].map((w) => ({ ...w, nDays: Object.values(w.byDate).reduce((a, n) => a + n, 0), where: [...w.places].join(" / ") }))
      .sort((a, b) => a.label.localeCompare(b.label, "ar"));
    return {
      days, ot, nPeople: workers.size, nReports: list.length, fresh: [...fresh.values()],
      personDays: wl.reduce((a, w) => a + w.nDays, 0),
      late: list.filter((x) => D.isLate(x.rep)).length, unlocked: list.filter((x) => x.rep.unlockedAt).length,
      conflicts, otOver,
      mismatch: list.filter((x) => x.rep.mismatch), qrOnly: list.filter((x) => x.rep.qrOnly).length,
      noQR: anyQR ? list.filter((x) => !x.rep.hasQR).length : 0, clk: list.filter((x) => x.rep.clk).length,
      multiDev: (() => { const m = new Map(); for (const { rep: r } of list) if (r.dev) { if (!m.has(r.supId)) m.set(r.supId, { name: r.supervisor, devs: new Set() }); m.get(r.supId).devs.add(r.dev); } return [...m.values()].filter((x) => x.devs.size > 1); })(),
      rows: [...rows.values()].sort((a, b) => sortAr(a, b) || a.label.localeCompare(b.label, "ar")),
      groups: [...groups.values()].sort(sortAr),
      workers: wl,
    };
  }
  const cellIcon = (d, dept) => (dept === D.MAINT ? d.types.map((t) => (t === "night" ? "🌙" : "☀")).sort().join("") || "" : d.n ? (d.half ? "½" : "✔") : "") + (d.ded ? `−${fmtN(d.ded)}` : "");

  /* ---------- العرض ---------- */
  const nameCell = (w) => `<b>${esc(w.name)}</b><small>${w.isNew ? `<span class="needcode">⚠ محتاج كود</span>` : `<span class="code">${esc(w.code)}</span>`}${w.job ? " • " + esc(w.job) : ""}</small>`;
  function renderWarn(c) { // eslint-disable-line
    const r = reg();
    const parts = [];
    if (!r) parts.push(`⚠ لسه مستوردتش سجل العمال من ملف النظام المالي. دوس "⚙ المشرفين والعمال والتفعيل".`);
    const td = todayISO(), R0 = range();
    const attSups = sups().filter((s) => !s.ohdaOnly);
    if (td >= R0.start && td <= R0.end && attSups.length) {
      const done = new Set(cache.filter(({ rep: r }) => r.date === td && ["att", "day"].includes(D.typeOf(r))).map(({ rep: r }) => r.supId));
      const left = attSups.filter((s) => !done.has(s.supId));
      parts.push(`📋 النهارده: <b>${attSups.length - left.length}</b> من ${attSups.length} مشرف سجّلوا الحضور${left.length ? ` • لسه: ${left.map((s) => esc(s.name)).join("، ")}` : " ✅"}`);
    }
    if (c.conflicts.length) parts.push(`⛔ ${c.conflicts.length} عامل متسجل في أكتر من مكان في نفس اليوم. اختار يتحسب فين (التصدير مقفول لحد ما تختار):` +
      c.conflicts.map((x) => `<div class="map-row"><span>${esc(x.name)} <small>(${esc(x.code || "جديد")} • ${fmtDate(x.date)})</small></span><select data-dup="${esc(x.k)}"><option value="">— يتحسب فين؟ —</option>${x.options.map((o) => `<option value="${esc(o.rk)}">${esc(o.label)}</option>`).join("")}</select></div>`).join(""));
    if (c.mismatch.length) parts.push(`⚠ ${c.mismatch.length} تقرير ملف البيانات بتاعه <b>مش مطابق للصورة</b> اللي اتبعتت (اتحسب حسب الصورة):` +
      c.mismatch.slice(0, 6).map((x) => `<div class="mm">${esc(x.rep.supervisor)} • ${esc(x.rep.project)} • ${fmtDate(x.rep.date)}: ${x.rep.mismatch.slice(0, 3).map(esc).join(" • ")}</div>`).join(""));
    if (c.multiDev.length) parts.push(`⚠ مشرف بعت بيانات من <b>أكتر من موبايل</b>: ${c.multiDev.map((x) => `${esc(x.name)} (${x.devs.size} موبايلات)`).join("، ")}. اتأكد إن محدش تاني بيستخدم حسابه.`);
    if (c.clk) parts.push(`⏰ ${c.clk} تقرير اتعمل وساعة الموبايل كانت مرجّعة لورا. راجعهم.`);
    if (c.otOver.length) parts.push(`⚠ سهر أكتر من ${otMax()} ساعات في اليوم: ${c.otOver.slice(0, 5).map((x) => `${esc(x.name)} ${fmtDate(x.date)} (${fmtN(x.ot)})`).join("، ")}`);
    if (c.noQR) parts.push(`📷 ${c.noQR} تقرير ملهوش صورة متستوردة (ممكن الصورة متبعتتش في الجروب).`);
    if (c.qrOnly) parts.push(`ℹ ${c.qrOnly} تقرير جه من الصور بس (من غير ملف بيانات) — اتحسب عادي، بس من غير الأعمال ومكان العمل.`);
    if (c.late || c.unlocked) parts.push(`ℹ في المدة دي: ${c.late ? `${c.late} تقرير اتبعت متأخر ⏰` : ""}${c.late && c.unlocked ? " • " : ""}${c.unlocked ? `${c.unlocked} تقرير اتعدّل بكود فتح 🔓` : ""} (شوف تبويب "التقارير").`);
    if (c.fresh.length) {
      const opts = (r?.workers || []).slice().sort((a, b) => a.label.localeCompare(b.label, "ar")).map((w) => `<option value="${esc(w.code)}">${esc(w.label)}</option>`).join("");
      parts.push(`⚠ ${c.fresh.length} عامل جديد محتاج كود. ضيفه في "سجل العمال" في ملفك، واستورد السجل تاني، واربطه بالكود هنا:` +
        c.fresh.map((f) => `<div class="map-row"><span>${esc(f.name)} <small>(${esc(f.site)} • ${esc(f.dept)})</small></span><select data-map="${esc(f.name)}"><option value="">— اختار الكود —</option>${opts}</select></div>`).join(""));
    }
    const dirty = localStorage.getItem("dss2.admin.dirty");
    $("bkBanner").hidden = !dirty;
    $("aWarn").hidden = !parts.length;
    $("aWarn").innerHTML = parts.join("<hr>");
  }
  function render() {
    $("aCustom").hidden = $("aPeriod").value !== "custom";
    const list = filtered();
    const c = compute(list);
    renderWarn(c);
    $("aStats").innerHTML = `
      <div><b>${c.nReports}</b><span>تقرير</span></div>
      <div><b>${c.nPeople}</b><span>عامل</span></div>
      <div class="ok"><b>${c.personDays}</b><span>يومية</span></div>
      <div class="warn"><b>${fmtN(c.ot)}</b><span>ساعة سهر</span></div>`;
    document.querySelectorAll(".tabs [data-tab]").forEach((b) => b.setAttribute("aria-selected", b.dataset.tab === tab));
    if (!list.length) { $("aBody").innerHTML = `<p class="empty">مفيش بيانات في المدة دي. استورد ملفات المشرفين من الزرار اللي تحت.</p>`; renderSources(); return; }

    if (tab === "workers") {
      const tDays = c.workers.reduce((a, w) => a + w.nDays, 0);
      $("aBody").innerHTML = `<div class="mx-wrap"><table class="sm wk"><tr><th>م</th><th>العامل</th><th>الموقع / القسم</th><th>أيام</th><th>سهر</th><th>خصم</th></tr>
        ${c.workers.map((w, i) => `<tr><td class="no">${i + 1}</td><td class="nm">${nameCell(w)}</td>
          <td class="wh">${esc(w.where)}</td><td><b>${fmtN(w.nDays)}</b></td><td class="${w.ot ? "otv" : ""}">${w.ot ? fmtN(w.ot) : "—"}</td><td class="${w.ded ? "dedv" : ""}">${w.ded ? fmtN(w.ded) : "—"}</td></tr>`).join("")}
        <tr class="grand"><td></td><td>الإجمالي (${c.workers.length} عامل)</td><td></td><td>${fmtN(tDays)}</td><td>${fmtN(c.ot)}</td><td>${fmtN(c.workers.reduce((a, w) => a + w.ded, 0))}</td></tr></table></div>
        <p class="hint">أيام = عدد الأيام اللي العامل حضرها في المدة (لو اتسجل في موقعين في نفس اليوم، اليوم بيتحسب مرة واحدة).</p>`;
    } else if (tab === "card") {
      // 🪪 كارت العامل: كل أيامه في المدة — فين، مع مين، السهر، نص يوم، الخصم
      const opts = c.workers.map((w) => `<option value="${esc(w.key)}" ${w.key === cardKey ? "selected" : ""}>${esc(w.label)}</option>`).join("");
      let html = `<select id="cardSel" class="card-sel"><option value="">— اختار العامل (أو اكتب اسمه) —</option>${opts}</select>`;
      const w = c.workers.find((x) => x.key === cardKey);
      if (w) {
        const lines = [];
        for (const { rep: r } of list) for (const p of r.people || []) if (wKey(p) === w.key) lines.push({ r, p });
        lines.sort((a, b) => a.r.date.localeCompare(b.r.date) || D.typeOf(a.r).localeCompare(D.typeOf(b.r)));
        const adv = advances(range().start, range().end).filter((m) => m.wcode === w.code);
        html += `<div class="card wcard"><b>${esc(w.name)}</b> <small>${w.isNew ? "⚠ محتاج كود" : esc(w.code)}${w.job ? " • " + esc(w.job) : ""}</small>
          <div class="oh-mini"><span>أيام <b>${fmtN(w.nDays)}</b></span><span>سهر <b>${fmtN(w.ot)}</b></span><span class="${w.ded ? "neg" : ""}">خصم <b>${fmtN(w.ded || 0)}</b></span>${adv.length ? `<span class="neg">💸 سلف <b>${fmtN(adv.reduce((a, m) => a + +m.amount, 0))} ج</b></span>` : ""}</div>
          ${adv.length ? `<small>${adv.map((m) => `💸 ${dm(m.date)}: ${fmtN(+m.amount)} ج`).join(" • ")}</small>` : ""}</div>
          <div class="mx-wrap"><table class="sm"><tr><th>اليوم</th><th>التقرير</th><th>الموقع • القسم</th><th>المشرف</th><th>ملاحظة</th></tr>
          ${lines.map(({ r, p }) => `<tr><td>${dm(r.date)} <small>${dayNameOf(r.date)}</small></td><td>${D.TYPES[D.typeOf(r)].tab}${num(p.ot) ? ` <b>${fmtN(num(p.ot))} س</b>` : ""}</td><td>${esc(r.project)} • ${esc(r.dept)}</td><td>${esc(r.supervisor || "")}</td>
            <td>${p.half ? "½ نص يوم " : ""}${p.ded ? `<span class="dedv">خصم ${fmtN(num(p.ded))}${p.dedWhy ? ": " + esc(p.dedWhy) : ""}</span> ` : ""}${esc(p.work || "")}</td></tr>`).join("")}</table></div>`;
      } else html += `<p class="hint">اختار عامل علشان تشوف كل أيامه في المدة دي: فين اشتغل، ومع أنهي مشرف، والسهر، ونص اليوم، والخصم.</p>`;
      $("aBody").innerHTML = html;
    } else if (tab === "matrix") {
      let lastG = "";
      const head = `<tr><th class="nm">العامل</th>${c.days.map((d) => `<th><b>${+d.slice(8)}</b><small>${dayNameOf(d).replace("ال", "").slice(0, 3)}</small></th>`).join("")}<th class="tot">أيام</th><th class="tot">سهر</th></tr>`;
      const body = c.rows.map((r) => {
        const g = `${r.project}|${r.dept}`;
        const gh = g !== lastG ? `<tr class="grp"><td class="nm">${esc(r.project)} • ${esc(r.dept)}</td><td colspan="${c.days.length + 2}"></td></tr>` : "";
        lastG = g;
        return gh + `<tr><td class="nm">${nameCell(r)}</td>${c.days.map((d) => { const x = r.days[d]; return x
          ? `<td class="on${x.n === 2 ? " dbl" : ""}">${cellIcon(x, r.dept) || "—"}${x.ot ? `<small dir="ltr">+${fmtN(x.ot)}</small>` : ""}</td>` : `<td></td>`; }).join("")}<td class="tot">${r.nDays}</td><td class="tot">${r.ot ? fmtN(r.ot) : "—"}</td></tr>`;
      }).join("");
      $("aBody").innerHTML = `<div class="mx-wrap"><table class="mx">${head}${body}</table></div><p class="hint">✔ = حاضر • ½ = نص يوم • −1 / −0.5 = خصم • ☀ وردية صبح • 🌙 وردية ليل (الصيانة) • الرقم الصغير = ساعات السهر.</p>`;
    } else if (tab === "summary") {
      let html = "", lastP = null, pDays = 0, pOt = 0;
      const flush = () => { if (lastP !== null) html += `<tr class="sub"><td colspan="2">إجمالي ${esc(lastP)}</td><td>—</td><td>${pDays}</td><td>${fmtN(pOt)}</td></tr>`; };
      for (const g of c.groups) {
        if (g.project !== lastP) { flush(); lastP = g.project; pDays = 0; pOt = 0; }
        pDays += g.days; pOt += g.ot;
        html += `<tr><td>${esc(g.project)}</td><td>${esc(g.dept)}</td><td>${g.people.size}</td><td><b>${g.days}</b></td><td>${g.ot ? fmtN(g.ot) : "—"}</td></tr>`;
      }
      flush();
      html += `<tr class="grand"><td colspan="2">الإجمالي الكلي</td><td>${c.nPeople}</td><td>${c.personDays}</td><td>${fmtN(c.ot)}</td></tr>`;
      $("aBody").innerHTML = `<div class="mx-wrap"><table class="sm"><tr><th>الموقع</th><th>القسم</th><th>عمال</th><th>يوميات</th><th>ساعات سهر</th></tr>${html}</table></div>`;
    } else {
      const items = list.slice().sort((a, b) => b.rep.date.localeCompare(a.rep.date) || a.rep.project.localeCompare(b.rep.project, "ar"));
      $("aBody").innerHTML = items.map(({ key, rep: r }) => `
        <button type="button" class="h-item" data-key="${esc(key)}">
          <div class="h-date"><b>${r.date.slice(8)}</b><small>${dayNameOf(r.date)}</small></div>
          <div class="h-main"><b>${esc(r.project)}</b><small><span class="t-badge t-${D.typeOf(r)}">${D.TYPES[D.typeOf(r)].tab}</span> ${esc(r.dept)} • ${esc(r.supervisor || "")}</small>
            <div>${D.isLate(r) ? `<span class="badge-late">⏰ متأخر</span> ` : ""}${r.unlockedAt ? `<span class="badge-unl">🔓 اتفتح بلينك</span> ` : ""}${r.mismatch ? `<span class="badge-unl">⚠ مش مطابق للصورة</span> ` : ""}${r.qrOnly ? `<span class="badge-late">📷 من الصورة بس</span> ` : ""}${anyQR && !r.hasQR ? `<span class="badge-late">📷 مفيش صورة</span> ` : ""}${r.clk ? `<span class="badge-unl">⏰ الساعة مرجّعة</span>` : ""}${r.strictMiss ? `<span class="badge-late">⚠ من غير صورة/موقع</span> ` : ""}${r.geoDist > 500 ? `<span class="badge-late" data-geo="${esc(key)}">📍 بعيد ${r.geoDist >= 1000 ? fmtN(r.geoDist / 1000) + " كم" : r.geoDist + " م"} عن الموقع</span> ` : r.geo ? `<span class="badge-ok">📍 في الموقع</span> ` : ""}${r.photo && r.srv ? `<span class="badge-unl" data-rph="${esc(key)}">📸 الصورة</span>` : ""}</div></div>
          <div class="h-count">${(r.people || []).length}<small>حاضر</small></div>
          <span class="h-del" data-del="${esc(key)}" role="button" aria-label="مسح التقرير">🗑</span>
        </button>`).join("");
    }
    renderSources();
  }

  function renderSources() {
    const bySrc = new Map();
    for (const x of cache) {
      const s = bySrc.get(x.rep.supId) || { n: 0, last: "", sup: x.rep.supervisor };
      s.n++; if (x.rep.date > s.last) s.last = x.rep.date;
      bySrc.set(x.rep.supId, s);
    }
    const meta = sources();
    $("aSources").innerHTML = bySrc.size ? [...bySrc.entries()].map(([id, s]) => `
      <div class="src"><b>${esc(s.sup)} <small class="sup-id">${esc(id)}</small></b>
        <small>${s.n} تقرير • آخر يوم متسجل: ${fmtDate(s.last)}${meta["SUP:" + id]?.lastImport ? ` • آخر استيراد: ${fmtDate(meta["SUP:" + id].lastImport.slice(0, 10))}` : ""}</small></div>`).join("")
      : `<p class="hint">لسه مفيش ملفات مستوردة.</p>`;
  }

  /* ---------- استيراد ملفات المشرفين ---------- */
  async function importFiles(files) {
    let added = 0, updated = 0, bad = 0, legacy = 0, onSrv = 0;
    const existing = new Map((await dbAll()).map((x) => [x.key, x]));
    const meta = sources();
    const toPut = [];
    for (const f of files) {
      try {
        const data = JSON.parse(await f.text());
        if (data.app !== "DSS-Hodoor" || typeof data.reports !== "object") throw 0;
        for (const [id, r] of Object.entries(data.reports)) {
          if (!r || !r.date || !Array.isArray(r.people)) continue;
          if (!r.supId) { legacy++; continue; } // تقارير قبل التفعيل: مش بتدخل
          const src = "SUP:" + r.supId, key = src + "|" + id;
          const old = existing.get(key);
          if (old && old.rep.srv) { onSrv++; continue; } // اللي على السيرفر هو المرجع
          if (old && (old.rep.updatedAt || 0) >= (r.updatedAt || 0)) continue;
          old ? updated++ : added++;
          const item = { key, src, rep: r };
          existing.set(key, item); toPut.push(item);
          meta[src] = { supervisor: r.supervisor, lastImport: new Date().toISOString() };
        }
      } catch { bad++; }
    }
    if (toPut.length) { await dbPut(toPut); markDirty(); }
    D.store.set(SRC_KEY, meta);
    await loadAll(); fillFilters(); render();
    toast(`${added} تقرير جديد${updated ? ` و${updated} اتحدّث` : ""}${legacy ? ` • ${legacy} قديم (قبل التفعيل) اتساب` : ""}${onSrv ? ` • ${onSrv} موجود على السيرفر أصلاً` : ""}${bad ? ` • ${bad} ملف مش صالح` : ""}`, !!bad && !added && !updated);
  }

  /* ---------- السيرفر: التقارير بتنزل أونلاين (طلبات موقّعة بمفتاح المدير) ---------- */
  const SRV_SUPS = "dss2.admin.srvsups", SRV_SINCE = "dss2.admin.srvsince", SRV_AT = "dss2.admin.srvat";
  const srvSups = () => D.store.get(SRV_SUPS, []);
  const fmtAt = (ms) => new Date(ms).toLocaleString("ar-EG", { day: "numeric", month: "numeric", hour: "numeric", minute: "2-digit" });
  async function adminCall(a, x = {}) {
    const jwk = await getSignKey(); if (!jwk) return { ok: false, error: "nokey" };
    const token = await window.DSSSec.makeToken({ k: "adm", a, x, iat: Date.now(), j: randId() }, jwk);
    return window.DSSSec.api("admin", { token }, 45000);
  }
  /* ---------- إشعارات موبايل المدير (Firebase) ---------- */
  const PUSH_KEY = "dss2.admin.pushtok";
  const PN = () => window.Capacitor?.isNativePlatform?.() && window.Capacitor.Plugins?.PushNotifications;
  let pushInit = false;
  async function setupPush(interactive) {
    const P = PN();
    if (!P) { if (interactive) toast("الإشعارات بتشتغل على تطبيق الأندرويد بس", true); return; }
    if (!pushInit) {
      pushInit = true;
      try { await P.createChannel({ id: "dss_reports", name: "تقارير المشرفين", description: "إشعار لما مشرف يبعت تقرير", importance: 4, visibility: 1, vibration: true }); } catch {}
      P.addListener("registration", async ({ value }) => {
        if (!value || value === localStorage.getItem(PUSH_KEY)) { renderPush(); return; }
        const res = await adminCall("push", { token: value });
        if (res.ok) { localStorage.setItem(PUSH_KEY, value); toast("🔔 الإشعارات اتفعّلت على الموبايل ده"); }
        else toast("مقدرتش أسجّل الإشعارات: " + res.error, true);
        renderPush();
    $("rhIn").value = D.store.get("dss2.admin.rh", 9);
      });
      P.addListener("registrationError", () => { toast("مقدرتش أفعّل الإشعارات", true); });
      P.addListener("pushNotificationReceived", (n) => { toast(`🔔 ${n.title || ""} ${n.body || ""}`); if (!$("scr-admin").hidden) serverPull(true); });
      P.addListener("pushNotificationActionPerformed", () => { D.go("#admin"); });
    }
    let perm = await P.checkPermissions();
    if (perm.receive !== "granted" && (interactive || perm.receive === "prompt")) perm = await P.requestPermissions();
    if (perm.receive !== "granted") { if (interactive) toast("لازم تسمح بالإشعارات من إعدادات الموبايل", true); renderPush(); return; }
    await P.register();
  }
  function renderPush() {
    const el = $("pushStatus"); if (!el) return;
    el.textContent = !PN() ? "الإشعارات بتشتغل على تطبيق الأندرويد بتاع المدير بس." : localStorage.getItem(PUSH_KEY) ? "🔔 الإشعارات شغالة على الموبايل ده" : "🔕 الإشعارات لسه متفعّلتش على الموبايل ده";
  }
  let pulling = false;
  async function serverPull(silent) {
    if (pulling || !window.DSSSec?.api) return;
    pulling = true; $("aSyncBtn").disabled = true; $("aSyncInfo").textContent = "⏳ بينزّل من السيرفر…";
    try {
      const since = localStorage.getItem(SRV_SINCE);
      const res = await adminCall("pull", since ? { since } : {});
      if (!res.ok) {
        const msg = res.error === "offline" ? "مفيش نت، أو السيرفر مش متاح دلوقتي" : res.error === "clock" ? "ساعة الجهاز ده مش مظبوطة. ظبطها وجرّب تاني" : res.error === "nokey" ? "لازم مفتاح المدير" : "السيرفر رفض الطلب (" + res.error + ")";
        $("aSyncInfo").textContent = "⚠ " + msg; if (!silent) toast(msg, true); return;
      }
      const { reports: rows = [], sups: ss = [], odev = [] } = res.data;
      D.store.set(SRV_SUPS, ss); D.store.set("dss2.admin.odev", odev.sort((a, b) => String(a.at).localeCompare(String(b.at))));
      const names = new Map(ss.map((x) => [x.sid, x.name]));
      const items = rows.map((w) => ({ key: "SUP:" + w.sid + "|" + w.rid, src: "SRV:" + w.sid,
        rep: { ...w.data, supId: w.sid, supervisor: names.get(w.sid) || w.data.supervisor, date: w.date, project: w.project, dept: w.dept, type: w.type,
          firstSentAt: w.first_sent_at ? Date.parse(w.first_sent_at) : 0, unlockedAt: w.unlocked_at ? Date.parse(w.unlocked_at) : undefined, dev: w.dev,
          srv: { first: w.first_at, at: w.server_at, sent: w.sent_at } } }));
      if (items.length) { await dbPut(items); markDirty(); }
      const maxAt = rows.reduce((m, w) => (w.server_at > m ? w.server_at : m), since || "");
      if (maxAt) localStorage.setItem(SRV_SINCE, maxAt);
      localStorage.setItem(SRV_AT, String(Date.now()));
      await loadAll(); fillFilters(); render();
      if (!silent || items.length) toast(items.length ? `🔄 ${items.length} تقرير نزل من السيرفر` : "✅ مفيش جديد على السيرفر");
    } finally {
      pulling = false; $("aSyncBtn").disabled = false;
      const at = +localStorage.getItem(SRV_AT) || 0;
      if (!/⚠/.test($("aSyncInfo").textContent) || at > Date.now() - 5000) $("aSyncInfo").textContent = at ? `آخر تحديث: ${fmtAt(at)}` : "";
    }
  }

  /* ---------- استيراد من صور الواتساب (QR جوه صورة التقرير) ---------- */
  async function decodeQR(file) {
    const bmp = await createImageBitmap(file);
    const W = bmp.width, H = bmp.height;
    // الـ QR تحت على الشمال: بندوّر هناك الأول (أسرع وأدق)، وبعدين في الصورة كلها
    const tries = [[0, H * 0.55, W * 0.5, H * 0.45, 900], [0, H * 0.4, W * 0.6, H * 0.6, 1300], [0, 0, W, H, 1800]];
    for (const [sx, sy, sw, sh, max] of tries) {
      const k = Math.min(2, max / Math.max(sw, sh));
      const c = document.createElement("canvas"); c.width = Math.round(sw * k); c.height = Math.round(sh * k);
      const g = c.getContext("2d", { willReadFrequently: true });
      g.imageSmoothingEnabled = false;
      g.drawImage(bmp, sx, sy, sw, sh, 0, 0, c.width, c.height);
      const d = g.getImageData(0, 0, c.width, c.height);
      const q = window.jsQR(d.data, c.width, c.height, { inversionAttempts: "dontInvert" });
      if (q && q.data) return q.data;
    }
    return null;
  }
  async function importImages(files) {
    if (!window.jsQR) { toast("مكتبة قراية الصور لسه بتحمّل", true); return; }
    $("busy").hidden = false;
    let ok = 0, upd = 0, bad = 0, dup = 0;
    try {
      const existing = new Map((await dbAll()).map((x) => [x.key, x]));
      const toPut = [];
      for (const f of files) {
        try {
          const txt = await decodeQR(f);
          const o = txt && (await window.DSSSec.unpackQR(txt));
          if (!o || !o.u || !o.d) { bad++; continue; }
          const id = D.reportId({ date: o.d, project: o.s, dept: o.p, type: o.k });
          const key = "QR:" + o.u + "|" + id;
          const rep = { date: o.d, type: o.k, project: o.s, dept: o.p, supId: o.u, supervisor: o.n || "", dev: o.x || "", firstSentAt: o.f || 0, clk: o.c ? 1 : 0, updatedAt: o.t || 0, ...(o.ds ? { depts: o.ds } : {}),
            people: (o.w || []).map(([c, h, di]) => ({ ...(String(c).startsWith("N:") ? { name: String(c).slice(2) } : { code: c }), ot: h || "", ...(o.ds ? { dept: o.ds[di || 0] } : {}) })) };
          const old = existing.get(key);
          if (old && (old.rep.updatedAt || 0) >= rep.updatedAt) { dup++; continue; } // نفس الصورة أو أقدم من اللي عندنا
          old ? upd++ : ok++;
          const item = { key, id, src: "QR:" + o.u, rep };
          existing.set(key, item); toPut.push(item);
        } catch { bad++; }
      }
      if (toPut.length) { await dbPut(toPut); markDirty(); }
    } finally { $("busy").hidden = true; }
    await loadAll(); fillFilters(); render();
    toast(`📷 ${ok} صورة اتقرت${upd ? ` و${upd} اتحدّثت` : ""}${dup ? ` • ${dup} مكررة` : ""}${bad ? ` • ${bad} صورة مفيهاش بيانات (أو متقريتش)` : ""}`, !!bad && !ok && !upd && !dup);
  }

  /* ---------- النسخة الاحتياطية للوحة المدير (متشفرة بمفتاح المدير) ---------- */
  async function makeBackup() {
    if (!(await verifyOwner("نسخة احتياطية"))) return;
    const key = await getBackupKey();
    if (!key) return;
    const ls = {};
    for (const k of Object.keys(localStorage)) if (k.startsWith("dss2.admin.") && !/\.(auth|signkey|dirty)$/.test(k)) ls[k] = localStorage.getItem(k);
    const data = { ls, idb: await dbAll(), at: new Date().toISOString() };
    const file = new File([JSON.stringify(await window.DSSSec.encryptBackup(key, data))], `DSS_Admin_Backup_${todayISO()}.json`, { type: "application/json" });
    const res = await D.shareFile(file, `نسخة احتياطية للوحة المدير (${data.idb.length} سجل) — متشفرة بمفتاح المدير`);
    if (res === "unsupported" || res === "retry") await D.saveFile(file);
    if (res !== "cancelled") { localStorage.removeItem("dss2.admin.dirty"); toast("💾 النسخة الاحتياطية اتعملت ✅"); render(); renderSetup(); }
  }
  async function restoreBackup(f, fromSrv) {
    let file;
    if (fromSrv) file = fromSrv;
    else try { file = JSON.parse(await f.text()); if (file.kind !== "admin-backup") throw 0; } catch { toast("الملف ده مش نسخة احتياطية للوحة المدير", true); return; }
    const m = await askMaster("علشان ترجّع النسخة الاحتياطية، اكتب مفتاح المدير.");
    if (!m) return;
    let data;
    try { data = await window.DSSSec.decryptBackup(m, file); } catch { toast("مقدرتش أفتح النسخة (المفتاح غلط أو الملف بايظ)", true); return; }
    if (!confirm(data.auto ? `النسخة الأوتوماتيك دي من ${fmtDate(String(data.at).slice(0, 10))} (المشرفين وسجل العمال والإعدادات — التقارير بتنزل من السيرفر).\nهترجّعها بدل الإعدادات الحالية؟` : `النسخة دي من ${fmtDate(String(data.at).slice(0, 10))} وفيها ${data.idb.length} سجل.\nهترجّعها بدل البيانات الحالية في لوحة المدير؟`)) return;
    for (const [k, v] of Object.entries(data.ls)) localStorage.setItem(k, v);
    if (!data.auto) { await dbClear(); if (data.idb.length) await dbPut(data.idb); }
    REG = undefined; MAP = undefined;
    await setupKeys(m);
    localStorage.removeItem("dss2.admin.dirty");
    toast("♻ النسخة الاحتياطية رجعت ✅");
    renderSetup();
  }

  /* ---------- Excel (أول شيت = للسراكي) ---------- */
  async function exportExcel() {
    const X = window.XLSX;
    if (!X) { toast("مكتبة الإكسيل لسه بتحمّل", true); return; }
    const list = filtered();
    if (!list.length) { toast("مفيش بيانات في المدة دي", true); return; }
    const c = compute(list);
    const R = range();
    // السلف بتيجي من العهد: نحدّثها من السيرفر الأول (لو فيه نت)
    try { const o = await adminCall("ohda_pull", {}); if (o.ok) D.store.set("dss2.admin.ohda", { cfgs: o.data.cfgs, cycles: o.data.cycles, moves: o.data.moves, owner: o.data.owner || [], at: Date.now() }); } catch {}
    // حماية ملف السراكي: كل المشرفين مع بعض، ومفيش تكرار من غير قرار
    if (R.name && $("aSup").value) { toast("شيت \"للسراكي\" لازم يطلع لكل المشرفين مع بعض. اختار \"كل المشرفين\" وصدّر تاني", true); return; }
    if (c.conflicts.length) { toast(`فيه ${c.conflicts.length} عامل متسجل في أكتر من مكان في نفس اليوم. اختار يتحسب فين الأول (فوق)`, true); window.scrollTo({ top: 0, behavior: "smooth" }); return; }
    if (R.name) {
      const fp = $("aProject").value, fd = $("aDept").value;
      const sent = new Set(cache.filter(({ rep: r }) => r.date >= R.start && r.date <= R.end).map(({ rep: r }) => r.supId));
      const missing = sups().filter((s) => !s.ohdaOnly && (!fd || supDepts(s).includes(fd)) && (!fp || s.sites.includes(fp)) && !sent.has(s.supId));
      if (missing.length && !confirm(`⚠ المشرفين دول لسه مبعتوش أي بيانات في المدة دي:\n${missing.map((s) => `• ${s.name} (${s.dept})`).join("\n")}\n\nلو صدّرت دلوقتي ولزقت، ولما يبعتوا لازم تصدّر "الكل" تاني وتلزق.\nتكمل؟`)) return;
    }
    const fl = [$("aProject").value || "كل المواقع", $("aDept").value || "كل الأقسام", $("aSup").selectedOptions[0]?.textContent || "كل المشرفين"].join(" • ");
    const wb = X.utils.book_new();
    const add = (aoa, name, cols) => { const ws = X.utils.aoa_to_sheet(aoa); ws["!cols"] = cols.map((w) => ({ wch: w })); X.utils.book_append_sheet(wb, ws, name); };

    // للسراكي: نفس أعمدة شيت "استيراد التطبيق" (A..AM)، من سطر 2
    if (R.name) {
      const now = new Date();
      const batch = Number(`${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}${pad(now.getHours())}${pad(now.getMinutes())}`);
      const head = ["المدة", "الموقع", "القسم", "العامل"];
      for (let d = 1; d <= N_DAYS; d++) head.push(`يوم ${d}`, `سهر ${d}`);
      head.push("المشرف", "كود المشرف", "رقم الدفعة"); // ⚠ لحد AM بس: AN في "استيراد التطبيق" = الحالة (معادلة)
      const sar = [head];
      for (const r of c.rows) {
        if (isDriver(r.code)) continue; // السواقين باليومية ليهم شيت لوحدهم (شيت "السواقين")
        if (!r.nDays && !r.ot && !r.ded) continue; // سطر اتلغى بسبب اختيار مكان التكرار
        const cells = [];
        for (let d = 0; d < N_DAYS; d++) {
          const day = addDays(R.start, d);
          const x = day <= R.end ? r.days[day] : null;
          cells.push(x && x.n ? x.n : null, x && x.ot ? x.ot : null);
        }
        sar.push([R.name, r.project, r.dept, r.label, ...cells, [...r.sups].join(" / "), [...r.supIds].join(" / "), batch]);
      }
      add(sar, "للسراكي", [22, 16, 10, 40, ...Array(2 * N_DAYS).fill(5), 18, 10, 14]);
      // ✂ الخصم: شيت لوحده (نفس مفاتيح سطر السراكي: المدة + الموقع + القسم + العامل)
      const dr = c.rows.filter((r) => r.ded && !isDriver(r.code));
      if (dr.length) add([["خصم الأيام على العمال (من المشرفين) — دوّر على سطر العامل في شيت السراكي بنفس المدة والموقع والقسم"], [],
        ["المدة", "الموقع", "القسم", "العامل", "خصم (أيام)", "التفاصيل والسبب", "المشرف"],
        ...dr.map((r) => [R.name, r.project, r.dept, r.label, r.ded, r.deds.map((x) => `${dm(x.date)}: ${fmtN(x.n)}${x.why ? " - " + x.why : ""}`).join(" • "), [...r.sups].join(" / ")])], "الخصم", [22, 16, 10, 40, 10, 50, 18]);
    } else {
      toast("ملحوظة: \"من تاريخ لتاريخ\" مش مدة من مدد السراكي، فشيت \"للسراكي\" مش هيطلع", true);
    }

    // 🚚 السواقين: جدول يوم بيوم لكل سواق — ذهاب (1 لو حاضر) + سهرة = الساعات ÷ 9
    if (drivers().length) {
      const dv = [["السواقين باليومية (متشالين من شيت للسراكي)"], [`المدة: ${R.label}`], []];
      for (const d of drivers()) {
        const rs = c.rows.filter((r) => r.code === d.code);
        const name = rs[0]?.name || reg()?.workers.find((w) => w.code === d.code)?.name || d.code;
        // شيت السواق في الملف المالي: صف لكل يوم من 6/12/2025 (صف 9)
        const rowNo = 9 + diffDays("2025-12-06", R.start);
        dv.push([`🚚 ${name} (${d.code}) — الزق "ذهاب" و"سهرة" في شيت (${d.sheet}) عند صف يوم ${fmtDate(R.start)} (صف ${rowNo}) في العمودين B:C — لصق قيم`]);
        dv.push(["اليوم", "ذهاب", "سهرة (÷9)", "ساعات السهر", "الموقع"]);
        let tb = 0, tc = 0;
        for (const day of c.days) {
          const xs = rs.map((r) => ({ r, x: r.days[day] })).filter((y) => y.x);
          const b = Math.min(1, xs.reduce((a, y) => a + (y.x.n || 0), 0)), h = xs.reduce((a, y) => a + (y.x.ot || 0), 0), cc = Math.round((h / 9) * 100) / 100;
          tb += b; tc += cc;
          dv.push([`${dm(day)} ${dayNameOf(day)}`, b || null, cc || null, h || null, xs.map((y) => y.r.project).join(" / ")]);
        }
        dv.push(["الإجمالي", tb, Math.round(tc * 100) / 100], []);
      }
      add(dv, "السواقين", [16, 8, 10, 12, 22]);
    }
    // 💸 السلف في المدة دي (من العهد) — بنفس خانات شيت السراكي: سلف 1 / سلف 2 / سلف 3 (BF:BH)
    const adv = advances(R.start, R.end);
    if (adv.length) {
      const byW = new Map();
      for (const m of adv.slice().sort((a, b) => a.date.localeCompare(b.date))) { const x = byW.get(m.wcode) || { code: m.wcode, name: m.wname, list: [] }; x.list.push(m); byW.set(m.wcode, x); }
      const out = [[`السلف على العمال - ${R.name || R.label} (من العهد)`], ["لكل عامل: دوّر على سطره في شيت السراكي (نفس المدة والموقع والقسم) وانسخ سلف 1 و2 و3 في BF:BH — لو أكتر من 3 سلف، الزيادة بتتجمع في سلف 3"], [],
        ["المدة", "الموقع", "القسم", "العامل", "سلف 1", "سلف 2", "سلف 3", "الإجمالي", "التفاصيل (التاريخ: المبلغ • من عهدة مين)"]];
      for (const x of [...byW.values()].sort((a, b) => a.name.localeCompare(b.name, "ar"))) {
        // السطر بتاعه في السراكي = الموقع والقسم اللي ليه فيهم أكتر أيام في المدة
        const rs = c.rows.filter((r) => r.code === x.code).sort((a, b) => b.nDays - a.nDays);
        const lab = rs[0]?.label || reg()?.workers.find((w) => w.code === x.code)?.label || `${x.code} - ${x.name}`;
        const a = x.list.map((m) => +m.amount), s3 = [a[0] || null, a[1] || null, a.length > 2 ? a.slice(2).reduce((p, q) => p + q, 0) : null];
        out.push([R.name || "", rs[0]?.project || "⚠ مالوش حضور في المدة", rs[0]?.dept || "", lab, ...s3, a.reduce((p, q) => p + q, 0),
          x.list.map((m) => `${dm(m.date)}: ${fmtN(+m.amount)} • ${D.store.get("dss2.admin.ohda", { cfgs: [] }).cfgs.find((c2) => c2.sid === m.sid)?.acct || m.sid}`).join(" | ")]);
      }
      out.push([], ["", "", "", "الإجمالي", "", "", "", adv.reduce((p, m) => p + +m.amount, 0)]);
      add(out, "السلف", [22, 16, 10, 40, 9, 9, 9, 11, 50]);
    }
    const wk = [[`إجمالي العمال - ${R.label}`], [fl], [], ["م", "الكود", "الاسم", "المهنة", "الموقع / القسم", "إجمالي الأيام", "إجمالي ساعات السهر", "خصم (أيام)"]];
    c.workers.forEach((w, i) => wk.push([i + 1, w.code || "محتاج كود", w.name, w.job, w.where, w.nDays, w.ot, w.ded || null]));
    wk.push([], ["", "", `الإجمالي (${c.workers.length} عامل)`, "", "", c.workers.reduce((a, w) => a + w.nDays, 0), c.ot]);
    add(wk, "إجمالي العمال", [5, 10, 26, 12, 30, 14, 18]);

    const mx = [[`الكشف اليومي - ${R.label}`], [fl], [],
      ["م", "الكود", "الاسم", "المهنة", "الموقع", "القسم", ...c.days.map((d) => `${dm(d)} ${dayNameOf(d)}`), "إجمالي الأيام", "ساعات السهر"]];
    c.rows.forEach((r, i) => mx.push([i + 1, r.code || "محتاج كود", r.name, r.job, r.project, r.dept,
      ...c.days.map((d) => { const x = r.days[d]; return x ? `${cellIcon(x, r.dept)}${x.ot ? ` +${fmtN(x.ot)}` : ""}` : ""; }), r.nDays, r.ot]));
    mx.push([], ["", "", "الإجمالي", "", "", "", ...c.days.map((d) => c.rows.reduce((a, r) => a + (r.days[d]?.n || 0), 0)), c.rows.reduce((a, r) => a + r.nDays, 0), c.ot]);
    add(mx, "الكشف اليومي", [5, 9, 24, 12, 16, 10, ...c.days.map(() => 11), 12, 12]);

    const sm = [[`ملخص المواقع والأقسام - ${R.label}`], [fl], [], ["الموقع", "القسم", "عدد العمال", "اليوميات", "ساعات السهر"]];
    let lastP = null, pd = 0, po = 0;
    const flush = () => { if (lastP !== null) sm.push([`إجمالي ${lastP}`, "", "", pd, po]); };
    for (const g of c.groups) {
      if (g.project !== lastP) { flush(); lastP = g.project; pd = 0; po = 0; }
      pd += g.days; po += g.ot;
      sm.push([g.project, g.dept, g.people.size, g.days, g.ot]);
    }
    flush(); sm.push([], ["الإجمالي الكلي", "", c.nPeople, c.personDays, c.ot]);
    add(sm, "المواقع والأقسام", [24, 14, 14, 12, 12]);

    const dt = [["التاريخ", "اليوم", "التقرير", "الموقع", "القسم", "المشرف", "الكود", "الاسم", "المهنة", "الأعمال", "مكان العمل", "ساعات السهر", "وقت الإرسال", "ملاحظة"]];
    list.slice().sort((a, b) => a.rep.date.localeCompare(b.rep.date) || a.rep.project.localeCompare(b.rep.project, "ar"))
      .forEach(({ rep: r }) => (r.people || []).forEach((p) => { const i = wInfo(p);
        const sent = r.firstSentAt ? new Date(r.firstSentAt) : null;
        dt.push([fmtDate(r.date), dayNameOf(r.date), D.TYPES[D.typeOf(r)].title.replace("كشف ", ""), r.project, r.dept, r.supervisor || "", i.code || "محتاج كود", i.name, i.job, p.work || "", p.place || "", num(p.ot),
          sent ? `${pad(sent.getDate())}/${pad(sent.getMonth() + 1)} ${pad(sent.getHours())}:${pad(sent.getMinutes())}` : "", [D.isLate(r) ? "متأخر" : "", r.unlockedAt ? "اتفتح بكود" : ""].filter(Boolean).join(" • ")]); }));
    add(dt, "التفاصيل", [12, 10, 14, 16, 10, 16, 9, 24, 12, 34, 18, 12, 13, 16]);

    wb.Workbook = { Views: [{ RTL: true }] };
    const out = X.write(wb, { type: "array", bookType: "xlsx" });
    const file = new File([out], `DSS_${R.name ? R.start : R.start}_${R.end}.xlsx`, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const res = await D.shareFile(file, `كشف الحضور - ${R.label}`);
    if (res === "unsupported" || res === "retry") await D.saveFile(file);
  }

  /* ---------- شاشة المشرفين والعمال والتفعيل ---------- */
  let editingSup = null;
  const newSecret = () => Array.from(crypto.getRandomValues ? crypto.getRandomValues(new Uint32Array(3)) : [Date.now(), Math.random() * 1e9, 7]).map((n) => Math.floor(n).toString(36)).join("");
  // المشرفين القدام (من الإصدار 1.3) ملهمش سر: بنعمله ونحفظه
  function ensureSecret(supId) {
    const list = sups(); const x = list.find((s) => s.supId === supId);
    if (x && !x.secret) { x.secret = newSecret(); D.store.set(SUPS_KEY, list); }
    return x;
  }
  function parseDay(t) {
    t = String(t || "").trim().replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
    if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
    const m = t.match(/^(\d{1,2})[\/\-.](\d{1,2})(?:[\/\-.](\d{2,4}))?$/);
    if (!m) return null;
    const y = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : new Date().getFullYear();
    return isoOf(y, +m[2] - 1, +m[1]);
  }
  // لينك فتح موقّع لتقرير مقفول (مشرف/يوم/موقع/تقرير) — المشرف يدوس عليه، والتقرير يتفتح 3 ساعات
  async function makeUnlockLink(s) {
    if (!(await verifyOwner("تأكيد إصدار لينك فتح"))) return;
    const yest = addDays(todayISO(), -1);
    const date = parseDay(prompt(`لينك فتح لـ ${s.name}\nاكتب تاريخ التقرير (يوم/شهر):`, `${+yest.slice(8)}/${+yest.slice(5, 7)}`));
    if (!date) { toast("التاريخ مش مفهوم، اكتبه كده: 10/11", true); return; }
    let site = s.sites[0];
    if (s.sites.length > 1) {
      const i = parseInt(prompt("أنهي موقع؟ اكتب الرقم:\n" + s.sites.map((x, k) => `${k + 1}) ${x}`).join("\n"), "1"), 10);
      if (!(i >= 1 && i <= s.sites.length)) return;
      site = s.sites[i - 1];
    }
    const types = D.typesFor(s.dept);
    const ti = parseInt(prompt("أنهي تقرير؟ اكتب الرقم:\n" + types.map((t, k) => `${k + 1}) ${D.TYPES[t].title}`).join("\n"), "1"), 10);
    if (!(ti >= 1 && ti <= types.length)) return;
    const jwk = await getSignKey(); if (!jwk) return;
    const now = Date.now();
    const id = D.reportId({ date, project: site, dept: s.dept, type: types[ti - 1] });
    const tok = await window.DSSSec.makeToken({ k: "unl", sid: s.supId, id, h: 3, iat: now, exp: now + 48 * 3600e3, j: randId() }, jwk);
    await D.shareText(`🔓 لينك فتح تقرير (DSS حضور)\n${D.TYPES[types[ti - 1]].title} • ${site} • ${fmtDate(date)}\nللمشرف: ${s.name}\nدوس على اللينك والتقرير هيتفتح 3 ساعات (اللينك صالح يومين):\n${window.DSSSec.linkFor(tok)}`);
  }
  // لينك تفعيل موقّع: صالح 24 ساعة، وفيه اسم المشرف وقسمه ومواقعه وعماله
  // بيانات المشرف اللي بتروح للموبايل: في لينك التفعيل، أو مع المزامنة لما المدير يحدّث السجل أو المواقع
  // النسخة 2.5 وأحدث بتستلم المواقع والعمال لوحدها
  function verOk(v) { return !!v && parseFloat(v.app_ver || "0") >= 2.7; }
  function supData(s, r = reg()) {
    const w = (r?.workers || []).filter((x) => supDepts(s).includes(x.dept)).map((x) => { const a = [x.code, x.name, x.job, x.dept, x.site]; if (x.label && x.label !== `${x.code} - ${x.name}`) a.push(x.label); return a; });
    return { sid: s.supId, n: s.name, dp: s.dept, ...(supDepts(s).length > 1 ? { ds: supDepts(s) } : {}), st: s.sites, w: s.ohdaOnly ? [] : w, om: otMax(), ...(s.ohdaOnly ? { oo: 1 } : {}) };
  }
  // المواقع والعمال الجداد بيوصلوا لموبايلات المشرفين المتفعّلين لوحدهم مع المزامنة الجاية — من غير لينك تفعيل
  async function pushProfiles(only) {
    const act = srvSups().filter((x) => x.active), on = new Set(act.map((x) => x.sid));
    const list = sups().filter((s) => on.has(s.supId) && (!only || s.supId === only));
    if (!list.length) return;
    const ready = list.filter((s) => verOk(act.find((x) => x.sid === s.supId))).length, old = list.length - ready;
    const jwk = await getSignKey(); if (!jwk) return;
    const now = Date.now(), toks = [];
    for (const s of list) toks.push(await window.DSSSec.makeToken({ k: "prof", ...supData(s), iat: now }, jwk));
    const res = await adminCall("sup_prof", { list: toks });
    if (res.ok) toast(ready ? `📲 التحديث هيوصل لـ ${ready} مشرف لوحده أول ما يفتحوا التطبيق${old ? ` • ${old} لسه على نسخة قديمة: محتاجين يسطّبوا 2.5 مرة واحدة` : ""}` : `📲 اتحفظ — هيوصل للمشرفين أول ما يسطّبوا 2.5 (${old} لسه على نسخة قديمة)`);
    else toast("التحديث متبعتش للمشرفين (النت؟). هيتبعت تاني لما تستورد أو تعدّل", true);
  }
  async function makeActivationLink(s) {
    if (!(await verifyOwner("تأكيد إصدار لينك تفعيل"))) return;
    const r = reg();
    if (!r && !s.ohdaOnly && !confirm("لسه مستوردتش سجل العمال، فالمشرف مش هيلاقي أسامي عمال (هيقدر يضيف \"عامل جديد\" بس). تكمل؟")) return;
    const jwk = await getSignKey(); if (!jwk) return;
    const now = Date.now();
    const tok = await window.DSSSec.makeToken({ k: "act", ...supData(s, r), iat: now, exp: now + 24 * 3600e3, j: randId() }, jwk);
    const list = sups(); const me = list.find((x) => x.supId === s.supId); me.lastLinkAt = now; D.store.set(SUPS_KEY, list);
    await D.shareText(`🔑 تفعيل تطبيق DSS حضور\nالمشرف: ${s.name} (${s.dept})\n${s.ohdaOnly ? "💰 العهدة بس" : "المواقع: " + s.sites.join("، ")}\nدوس على اللينك وهو هيفتح التطبيق ويفعّل حسابك (صالح 24 ساعة):\n${window.DSSSec.linkFor(tok)}\n\n📥 لو التطبيق مش متسطّب عندك (أندرويد)، نزّله الأول من هنا وبعدين دوس على اللينك اللي فوق:\n${window.DSSSec.APK}`);
  }
  function renderSetup() {
    const r = reg();
    $("setupBk").hidden = !localStorage.getItem("dss2.admin.dirty");
    const ab = +localStorage.getItem("dss2.admin.autobk") || 0;
    $("autoBkInfo").textContent = ab ? `💾 آخر نسخة أوتوماتيك على السيرفر: ${fmtAt(ab)}` : "💾 النسخة الأوتوماتيك هتتعمل على السيرفر مع أول تغيير.";
    $("otMaxIn").value = otMax();
    renderDrivers();
    renderPush();
    $("regStatus").innerHTML = r
      ? `✅ <b>${r.workers.length}</b> عامل شغال • <b>${r.sites.length}</b> موقع • <b>${r.depts.length}</b> قسم • <b>${r.periods.length}</b> مدة<br><small>من ملف: ${esc(r.fileName)} • ${fmtDate(r.importedAt.slice(0, 10))}</small>`
      : `لسه مستوردتش سجل العمال.`;
    const list = sups();
    $("supCount").textContent = list.length;
    { const ss = srvSups().filter((x) => x.active), up = ss.filter((x) => verOk(x)).length; $("verInfo").textContent = ss.length ? `📲 حدّثوا لـ 2.5: ${up} من ${ss.length} مشرف${up < ss.length ? " — اللي لسه قديم مكتوب جنب اسمه ⚠" : " ✅"}` : ""; }
    $("supList").innerHTML = list.map((s) => {
      const n = (r?.workers || []).filter((w) => supDepts(s).includes(w.dept)).length;
      return `<div class="sup" data-id="${esc(s.supId)}">
        <div class="sup-h"><b>${esc(s.name)}</b><span class="sup-id">${esc(s.supId)}</span></div>
        <small>${s.ohdaOnly ? "💰 عهدة بس (من غير حضور)" : `${esc(s.dept)} • ${s.sites.map(esc).join(" • ")} • ${n} عامل في القسم`}</small>
        ${(() => { const v = srvSups().find((x) => x.sid === s.supId); return `<small class="srv-st">${v && v.active ? (verOk(v) ? `<b class="ok-t">✅ محدّث ${esc(v.app_ver)}</b> • ` : `<b class="warn-t">⚠ لسه على نسخة قديمة${v.app_ver ? " " + esc(v.app_ver) : ""}</b> • `) : ""}${!v ? "⚪ لسه متفعّلش أونلاين" : !v.active ? "⛔ موقوف من السيرفر" : `🟢 متربط بالسيرفر${v.last_seen ? ` • آخر ظهور ${fmtAt(Date.parse(v.last_seen))}` : ""}${(() => { const od = D.store.get("dss2.admin.odev", []).filter((e) => e.sid === s.supId); return od.length ? ` • <b class="dedv">⚠ موبايل تاني حاول يبعت ${od.length} مرة (آخرها ${fmtAt(Date.parse(od[od.length - 1].at))})</b>` : (v.devices_seen || []).length > 1 && v.activated_at ? ` • 📱 اتفعّل على موبايل جديد ${fmtAt(Date.parse(v.activated_at))}` : ""; })()}`}</small>`; })()}
        <div class="sup-actions">
          <button type="button" class="btn btn-primary" data-act="file">🔗 لينك التفعيل</button>
          <button type="button" class="btn btn-ghost" data-act="unlock">🔓 لينك فتح</button>
          <button type="button" class="btn ${srvSups().find((x) => x.sid === s.supId)?.strict ? "btn-primary" : "btn-ghost"}" data-act="strict" title="صورة + موقع إجباري">📸📍</button>
          <button type="button" class="btn ${srvSups().find((x) => x.sid === s.supId)?.bus ? "btn-primary" : "btn-ghost"}" data-act="bus" title="مسؤول الأتوبيس: يسجل رحلاته">🚌</button>
          <button type="button" class="btn btn-ghost" data-act="edit">✏</button>
          <button type="button" class="btn btn-danger-ghost" data-act="deact" title="إيقاف من السيرفر">⛔</button>
          <button type="button" class="btn btn-danger-ghost" data-act="del">🗑</button>
        </div></div>`;
    }).join("") || `<p class="hint">لسه مفيش مشرفين.</p>`;
  }
  function renderDrivers() {
    const ws = (reg()?.workers || []).slice().sort((a, b) => a.label.localeCompare(b.label, "ar"));
    $("drvList").innerHTML = drivers().map((d, i) => {
      const w = ws.find((x) => x.code === d.code);
      return `<div class="drv" data-i="${i}"><b>🚚 ${esc(w ? w.label : d.code)}</b><small>شيته: ${esc(d.sheet)}</small><button type="button" class="btn btn-danger-ghost" data-drvdel="${i}">🗑</button></div>`;
    }).join("") || `<p class="hint">مفيش سواقين باليومية.</p>`;
    $("drvCode").innerHTML = `<option value="">— اختار السواق من سجل العمال —</option>` + ws.filter((w) => !isDriver(w.code)).map((w) => `<option value="${esc(w.code)}">${esc(w.label)}</option>`).join("");
  }
  $("ownLink").addEventListener("click", async () => {
    if (!(await verifyOwner("تأكيد إصدار لينك صاحب الشركة"))) return;
    const n = prompt("اسم صاحب الشركة:", D.store.get("dss2.admin.ownname", "م أحمد فتحي")); if (!n) return;
    D.store.set("dss2.admin.ownname", n);
    const jwk = await getSignKey(); if (!jwk) return;
    const now = Date.now();
    const tok = await window.DSSSec.makeToken({ k: "own", n, iat: now, exp: now + 24 * 3600e3, j: randId() }, jwk);
    await D.shareText(`👔 لوحة صاحب الشركة (DSS حضور)\n${n}\nعلى الآيفون (بالترتيب ده):\n1) افتح ${window.DSSSec.SITE}/ من Safari ← زرار المشاركة ⬆ ← "إضافة إلى الشاشة الرئيسية"\n2) افتح التطبيق من الأيقونة اللي اتعملت ← "تفعيل التطبيق"\n3) انسخ اللينك ده والصقه ← تأكيد (صالح 24 ساعة):\n${window.DSSSec.linkFor(tok)}\n4) دوس "🔔 فعّل الإشعارات"`);
  });
  $("ownOff").addEventListener("click", async () => {
    if (!confirm("قفل موبايل صاحب الشركة؟ (هيحتاج لينك جديد)") || !(await verifyOwner("قفل موبايل صاحب الشركة"))) return;
    const res = await adminCall("owner_off", {}); toast(res.ok ? "⛔ اتقفل" : "مقدرتش: " + res.error, !res.ok);
  });
  $("drvAdd").addEventListener("click", () => {
    const code = $("drvCode").value, sheet = D.norm($("drvSheet").value);
    if (!code) { toast("اختار السواق", true); return; }
    if (!sheet) { toast("اكتب اسم الشيت بتاعه في الملف المالي (زي: ربع نقل - احمد شحاته)", true); return; }
    D.store.set(DRV_KEY, [...drivers(), { code, sheet }]); markDirty(); $("drvSheet").value = ""; renderDrivers(); toast("✅ اتضاف — هيتشال من للسراكي ويطلع في شيت السواقين");
  });
  $("drvList").addEventListener("click", (e) => {
    const b = e.target.closest("[data-drvdel]"); if (!b || !confirm("تشيله من السواقين باليومية؟ (هيرجع يتحسب في للسراكي)")) return;
    D.store.set(DRV_KEY, drivers().filter((_, i) => i !== +b.dataset.drvdel)); markDirty(); renderDrivers();
  });
  function openSupForm(s) {
    editingSup = s || null;
    $("supFormTitle").textContent = s ? `تعديل ${s.name}` : "مشرف جديد";
    $("sfName").value = s?.name || "";
    const cur = s ? supDepts(s) : [];
    $("sfDept").innerHTML = deptsList().map((d) => `<label><input type="checkbox" value="${esc(d)}" ${cur.includes(d) ? "checked" : ""}> ${esc(d)}</label>`).join("");
    $("sfSites").innerHTML = sitesList().map((x) => `<label><input type="checkbox" value="${esc(x)}" ${s?.sites.includes(x) ? "checked" : ""}> ${esc(x)}</label>`).join("");
    $("sfOhda").checked = !!s?.ohdaOnly;
    $("supForm").hidden = false; $("supAdd").hidden = true;
    $("sfName").focus();
  }
  function closeSupForm() { $("supForm").hidden = true; $("supAdd").hidden = false; editingSup = null; }
  $("sfDept").addEventListener("change", (e) => {
    const box = $("sfDept"), m = e.target.value === D.MAINT;
    if (!e.target.checked) return;
    box.querySelectorAll("input").forEach((i) => { if (m ? i.value !== D.MAINT : i.value === D.MAINT) i.checked = false; });
  });
  $("supAdd").addEventListener("click", () => openSupForm(null));
  $("sfCancel").addEventListener("click", closeSupForm);
  $("supForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const name = D.norm($("sfName").value);
    const depts = [...$("sfDept").querySelectorAll("input:checked")].map((i) => i.value);
    const ohdaOnly = $("sfOhda").checked; // 💰 عهدة بس: من غير حضور (مفيش قسم ولا مواقع ولا تذكيرات)
    if (!depts.length && !ohdaOnly) { toast("اختار قسم واحد على الأقل", true); return; }
    if (depts.length > 1 && depts.includes(D.MAINT)) { toast("الصيانة لازم تبقى لوحدها (نظامها ورديات)", true); return; }
    const dept = ohdaOnly && !depts.length ? "عهدة بس" : depts.join(" + ");
    const sites = [...$("sfSites").querySelectorAll("input:checked")].map((i) => i.value);
    if (!name) { toast("اكتب اسم المشرف", true); return; }
    if (!sites.length && !ohdaOnly) { toast("اختار موقع واحد على الأقل", true); return; }
    const list = sups();
    if (editingSup) Object.assign(list.find((x) => x.supId === editingSup.supId), { name, dept, depts, sites, ohdaOnly });
    else {
      const next = list.reduce((m, x) => Math.max(m, parseInt(x.supId.slice(1)) || 0), 0) + 1;
      list.push({ supId: "S" + pad(next), name, dept, depts, sites, ohdaOnly, secret: newSecret() });
    }
    D.store.set(SUPS_KEY, list); markDirty();
    const wasEdit = editingSup;
    closeSupForm(); renderSetup();
    if (wasEdit && srvSups().some((x) => x.sid === wasEdit.supId && x.active)) { toast("اتعدّل ✅"); pushProfiles(wasEdit.supId); }
    else toast(wasEdit ? "اتعدّل ✅ ابعتله لينك تفعيل (لسه متفعّلش أونلاين)" : "اتضاف ✅ دوس \"🔗 لينك التفعيل\" وابعتهوله");
  });
  $("supList").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const s = sups().find((x) => x.supId === b.closest(".sup").dataset.id);
    if (b.dataset.act === "edit") openSupForm(s);
    else if (b.dataset.act === "unlock") makeUnlockLink(s);
    else if (b.dataset.act === "strict") {
      const ss = srvSups(), v = ss.find((x) => x.sid === s.supId);
      if (!v) { toast("المشرف لازم يتفعّل أونلاين الأول", true); return; }
      const on = !v.strict;
      if (!confirm(on ? `تشغيل "📸📍 صورة + موقع إجباري" لـ ${s.name}؟\nمش هيقدر يبعت تقرير الحضور غير لما يصوّر العمال من الكاميرا والـ GPS يسجّل مكانه. أول تقرير من كل موقع بيسجّل مكانه، والأبعد من 500 متر بيظهرلك بعلامة ⚠.` : `إيقاف "صورة + موقع إجباري" لـ ${s.name}؟`)) return;
      const res = await adminCall("sup_strict", { sid: s.supId, on });
      if (!res.ok) { toast(res.error === "offline" ? "محتاج نت" : "مقدرتش: " + res.error, true); return; }
      v.strict = on; D.store.set(SRV_SUPS, ss); renderSetup(); toast(on ? `📸📍 اتشغّل لـ ${s.name} — هيوصله مع أول اتصال بالنت` : "اتوقف");
    }
    else if (b.dataset.act === "bus") {
      const ss = srvSups(), v = ss.find((x) => x.sid === s.supId);
      if (!v) { toast("المشرف لازم يتفعّل أونلاين الأول", true); return; }
      const on = !v.bus;
      if (!confirm(on ? `${s.name} يبقى مسؤول الأتوبيس؟\nهيظهرله زرار «🚌 الأتوبيس» يسجل فيه رحلات الذهاب والعودة لكل موقع كل يوم، وبتوصل البرنامج لوحدها.` : `إلغاء «مسؤول الأتوبيس» من ${s.name}؟`)) return;
      const res = await adminCall("sup_bus", { sid: s.supId, on });
      if (!res.ok) { toast(res.error === "offline" ? "محتاج نت" : "مقدرتش: " + res.error, true); return; }
      v.bus = on; D.store.set(SRV_SUPS, ss); renderSetup(); toast(on ? `🚌 ${s.name} بقى مسؤول الأتوبيس — هيوصله مع أول اتصال بالنت` : "اتلغى");
    }
    else if (b.dataset.act === "deact") {
      if (!confirm(`إيقاف ${s.name} من السيرفر؟\nموبايله هيتمنع يبعت أي تقارير لحد ما تبعتله لينك تفعيل جديد.`)) return;
      if (!(await verifyOwner("تأكيد إيقاف مشرف"))) return;
      const res = await adminCall("deactivate", { sid: s.supId });
      if (!res.ok) { toast(res.error === "offline" ? "محتاج نت" : "مقدرتش أوقفه: " + res.error, true); return; }
      const ss = srvSups(); const v = ss.find((x) => x.sid === s.supId); if (v) { v.active = false; D.store.set(SRV_SUPS, ss); }
      toast(`⛔ ${s.name} اتوقف`); renderSetup();
    }
    else if (b.dataset.act === "del") {
      if (!confirm(`حذف المشرف ${s.name}؟ (تقاريره اللي اتستوردت قبل كده مش هتتمسح)`)) return;
      if (!(await verifyOwner("تأكيد حذف مشرف"))) return;
      D.store.set(SUPS_KEY, sups().filter((x) => x.supId !== s.supId)); markDirty(); renderSetup();
    } else makeActivationLink(s);
  });
  $("regImport").addEventListener("click", () => $("regFile").click());
  $("otMaxIn").addEventListener("change", () => { const v = Math.max(1, Math.min(16, +$("otMaxIn").value || 6)); D.store.set("dss2.admin.otmax", v); $("otMaxIn").value = v; markDirty(); toast(`✅ أقصى سهر: ${v} ساعات (ابعت للمشرفين لينكات تفعيل جديدة علشان يوصلهم)`); });
  ["bkNow", "bkNow2", "bkNow3"].forEach((id) => $(id).addEventListener("click", makeBackup));
  $("bkRestore").addEventListener("click", () => $("bkFile").click());
  $("bkSrv").addEventListener("click", async () => {
    const res = await adminCall("backup_get", {});
    if (!res.ok) { toast(res.error === "offline" ? "محتاج نت" : "مقدرتش: " + res.error, true); return; }
    if (!res.data.file) { toast("مفيش نسخة على السيرفر لسه", true); return; }
    await restoreBackup(null, res.data.file);
  });
  $("bkFile").addEventListener("change", async () => { const f = $("bkFile").files[0]; $("bkFile").value = ""; if (f) await restoreBackup(f); });
  $("aImgBtn").addEventListener("click", () => $("aImgs").click());
  $("aSyncBtn").addEventListener("click", () => serverPull(false));
  $("pushOn").addEventListener("click", () => setupPush(true));
  $("rhIn").addEventListener("change", async () => {
    const v = Math.min(23, Math.max(5, parseInt($("rhIn").value, 10) || 9)); $("rhIn").value = v;
    const res = await adminCall("settings", { rh: v });
    if (res.ok) { D.store.set("dss2.admin.rh", v); toast(`✅ التذكير بقى الساعة ${v} — هيوصل للمشرفين مع أول اتصال بالنت`); } else toast("مقدرتش أحفظه: " + res.error, true);
  });
  $("freshStart").addEventListener("click", async () => {
    if (!confirm("🧹 بداية جديدة\n\nهيتمسح كل حاجة: كل التقارير (على السيرفر وعندك)، والمشرفين، وسجل العمال، والملفات والصور المستوردة، والإعدادات.\nهيفضل بس: باسورد لوحة المدير ومفتاحها والإشعارات.\n\nموبايلات المشرفين اللي اتفعّلت هتتقفل، ولازم تبعتلهم لينكات تفعيل جديدة.\n\nتكمل؟")) return;
    const m = await askMaster("علشان تمسح كل حاجة وتبدأ من جديد، اكتب مفتاح المدير.");
    if (!m) return;
    if (prompt('اكتب كلمة "مسح" علشان تأكد:') !== "مسح") { toast("اتلغى", true); return; }
    const res = await adminCall("wipe", { confirm: "WIPE-ALL" });
    if (!res.ok) { toast(res.error === "offline" ? "محتاج نت علشان يتمسح من السيرفر" : "مقدرتش أمسح السيرفر: " + res.error, true); return; }
    await dbClear();
    const keep = new Set(["dss2.admin.auth", "dss2.admin.signkey", PUSH_KEY, "dss2.deviceId", "dss2.maxSeen"]);
    for (const k of Object.keys(localStorage)) if (k.startsWith("dss2.") && !keep.has(k)) localStorage.removeItem(k);
    toast("🧹 خلاص، التطبيق بقى جديد. ابدأ باستيراد سجل العمال وإضافة المشرفين");
    setTimeout(() => location.reload(), 1500);
  });
  $("pushTest").addEventListener("click", async () => {
    const res = await adminCall("testpush");
    toast(res.ok ? "اتبعت إشعار تجربة — لو موصلش خلال دقيقة، يبقى مفتاح Firebase لسه متحطش في السيرفر" : "مقدرتش: " + res.error, !res.ok);
  });
  $("aImgs").addEventListener("change", async () => { const fs = [...$("aImgs").files]; $("aImgs").value = ""; if (fs.length) await importImages(fs); });
  $("regFile").addEventListener("change", async () => {
    const f = $("regFile").files[0]; $("regFile").value = "";
    if (!f) return;
    $("busy").hidden = false;
    try {
      const r = await importRegister(f); markDirty();
      // العمال الجداد اللي اتضافوا في السجل بأكوادهم بيتربطوا لوحدهم
      await loadAll();
      const fresh = new Set(); let linked = 0;
      for (const { rep } of cache) for (const p of rep.people || []) if (!p.code && !codeMap()[p.name] && !fresh.has(p.name)) { fresh.add(p.name); if (regCodeByName(p.name)) linked++; }
      if (fresh.size) setTimeout(() => toast(`🔗 ${linked} من ${fresh.size} عامل جديد اتربطوا بأكوادهم من السجل${fresh.size - linked ? ` • ${fresh.size - linked} لسه محتاجين كود` : ""}`), 3200);
      toast(`✅ ${r.workers.length} عامل شغال • ${r.periods.length} مدة`);
      renderSetup();
      setTimeout(() => pushProfiles(), 6000);
    } catch (err) { console.error(err); toast(typeof err?.message === "string" && err.message.length > 10 ? err.message : "مقدرتش أقرا الملف ده", true); }
    finally { $("busy").hidden = true; }
  });

  /* ---------- الأحداث ---------- */
  ["aPeriod", "aProject", "aDept", "aSup", "aFrom", "aTo"].forEach((id) => $(id).addEventListener("change", () => {
    if (id === "aPeriod" && $("aPeriod").value === "custom" && !$("aFrom").value) {
      const p = periodOf(todayISO()); $("aFrom").value = p.start; $("aTo").value = todayISO();
    }
    render();
  }));
  $("aWarn").addEventListener("change", (e) => {
    const name = e.target.dataset.map; if (name === undefined) return;
    const m = { ...codeMap() }; if (e.target.value) m[name] = e.target.value; else delete m[name];
    D.store.set(MAP_KEY, m); MAP = m; markDirty(); render(); toast("اتربط بالكود ✅");
  });
  $("aWarn").addEventListener("change", (e) => {
    const k = e.target.dataset.dup; if (k === undefined) return;
    const m = dupRes(); if (e.target.value) m[k] = e.target.value; else delete m[k];
    D.store.set(DUP_KEY, m); markDirty(); render(); toast("✅ اتحدد يتحسب فين");
  });
  document.querySelector("#scr-admin .tabs").addEventListener("click", (e) => { const b = e.target.closest("[data-tab]"); if (b) { tab = b.dataset.tab; render(); } });
  $("aBody").addEventListener("change", (e) => { if (e.target.id === "cardSel") { cardKey = e.target.value; render(); } });
  $("aBody").addEventListener("click", async (e) => {
    const ph = e.target.closest("[data-rph]"), geo = e.target.closest("[data-geo]");
    if (ph || geo) {
      e.stopPropagation();
      const x = cache.find((c) => c.key === (ph || geo).dataset[ph ? "rph" : "geo"]); if (!x) return;
      const r = x.rep, rid = x.key.split("#")[0].slice(("SUP:" + r.supId + "|").length);
      if (ph) { const res = await adminCall("report_photo", { sid: r.supId, rid }); if (res.ok && res.data.data) window.DSSOhda.showPhoto(res.data.data); else toast(res.ok ? "الصورة لسه موصلتش للسيرفر" : "مقدرتش أجيب الصورة", true); return; }
      if (!confirm(`التقرير ده اتبعت على بعد ${r.geoDist} متر من مكان "${r.project}" المتسجّل.\nلو المكان المتسجّل غلط: تعتمد مكان التقرير ده كمكان الموقع؟`)) return;
      const res = await adminCall("site_geo_set", { site: r.project, lat: r.geo.lat, lng: r.geo.lng });
      toast(res.ok ? `📍 مكان "${r.project}" اتعدّل — التقارير الجاية هتتقاس عليه` : "مقدرتش: " + res.error, !res.ok); return;
    }
    const del = e.target.closest("[data-del]");
    if (del) { e.stopPropagation(); deleteReport(del.dataset.del); return; }
    const it = e.target.closest("[data-key]"); if (it) D.go("#aview/" + encodeURIComponent(it.dataset.key));
  });
  async function deleteReport(key) {
    const x = cache.find((c) => c.key === key); if (!x) return;
    const r = x.rep, baseKey = key.split("#")[0], sid = r.supId, rid = baseKey.slice(("SUP:" + sid + "|").length);
    const multi = r.combinedDept ? `\n⚠ التقرير ده فيه أكتر من قسم (${r.combinedDept})، وكله هيتمسح.` : "";
    if (!confirm(`⚠ خد بالك: هتمسح يوم!\n\n${D.TYPES[D.typeOf(r)].title}\n${r.project} • ${r.combinedDept || r.dept}\nالمشرف: ${r.supervisor || sid}\nيوم ${dayNameOf(r.date)} ${fmtDate(r.date)} (${(r.people || []).length} عامل)${multi}\n\nالتقرير هيتمسح نهائي من السيرفر ومن موبايل المشرف، واليوم ده مش هيتحسب للعمال. متأكد؟`)) return;
    if (!(await verifyOwner("تأكيد مسح تقرير"))) return;
    if (r.srv || !String(x.src).startsWith("SUP:")) {
      const res = await adminCall("delete", { sid, rid });
      if (!res.ok) { toast(res.error === "offline" ? "محتاج نت علشان يتمسح من السيرفر" : "مقدرتش أمسحه: " + res.error, true); return; }
    }
    const db_ = await idb();
    await new Promise((res) => { const t = db_.transaction(ST, "readwrite"); const st = t.objectStore(ST); st.delete(baseKey); st.delete("QR:" + sid + "|" + rid); t.oncomplete = res; t.onerror = res; });
    if (D.reports[rid] && D.reports[rid].supId === sid) { delete D.reports[rid]; D.store.set("dss2.reports", D.reports); }
    markDirty(); await loadAll(); fillFilters(); render(); toast("🗑 التقرير اتمسح");
  }
  $("aImport").addEventListener("click", () => $("aFiles").click());
  $("aFiles").addEventListener("change", async () => { const fs = [...$("aFiles").files]; $("aFiles").value = ""; if (fs.length) await importFiles(fs); });
  $("aExport").addEventListener("click", () => exportExcel().catch((e) => { console.error(e); toast("حصلت مشكلة في ملف الإكسيل", true); }));
  $("aChangePass").addEventListener("click", async () => { if (await verifyOwner("تغيير الباسورد")) await chooseNewPassword(false); });
  $("aClear").addEventListener("click", async () => {
    if (!confirm("مسح كل البيانات المستوردة من المشرفين؟ (تقارير الجهاز ده مش هتتمسح)")) return;
    if (!(await verifyOwner("تأكيد مسح البيانات"))) return;
    await dbClear(); localStorage.removeItem(SRC_KEY); await loadAll(); fillFilters(); render(); toast("اتمسحت");
  });
  $("goAdmin").addEventListener("click", () => D.go("#admin"));
  $("goSetup").addEventListener("click", () => D.go("#setup"));

  async function openAdmin() {
    if (!(await unlock())) { D.go("#home", true); return; }
    D.show("admin", "لوحة المدير");
    await loadAll(); fillFilters(); render();
    serverPull(true);
    setupPush(false).catch(() => {});
  }
  async function openSetup() {
    if (!sessionOk()) { D.go("#admin", true); return; }
    touch();
    D.show("setup", "المشرفين والعمال");
    closeSupForm(); renderSetup();
  }
  async function openAdminView(key) {
    if (!sessionOk()) { D.go("#admin", true); return; }
    touch();
    if (!cache.length) await loadAll();
    const x = cache.find((c) => c.key === key);
    if (x) D.showReport(x.rep, false); else D.go("#admin", true);
  }

  window.DSSAdmin = {
    route(h) {
      if (h === "admin") { openAdmin(); return true; }
      if (h === "setup") { openSetup(); return true; }
      if (h.startsWith("aview/")) { openAdminView(h.slice(6)); return true; }
      return false;
    },
    // تأكيد إن اللي ماسك الموبايل هو المدير: بصمة/باسورد لو الموبايل متجهّز كمدير، وإلا مفتاح المدير
    async verifyAdmin(reason) {
      if (getAuth()) return verifyOwner(reason);
      return askMaster(`${reason}: الإجراء ده للمدير بس. اكتب مفتاح المدير.`);
    },
    // للعهد (ohda.js)
    adminCall, verifyOwner, sessionOk, touch, sups, srvSups,
    periodOf, importRegister, pushProfiles, // للاختبار
  };
})();
