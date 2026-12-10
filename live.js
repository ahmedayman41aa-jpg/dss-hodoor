/* DSS - التحديث من جوه التطبيق (2.7): الشاشات الجديدة بتنزل لوحدها من غير ما المشرف ينزّل التطبيق تاني
   - التطبيق بيشوف live.json على الموقع؛ لو فيه نسخة أحدث وتوقيعها سليم (مفتاحنا) بينزّلها في الخلفية
   - بتشتغل أول ما يكون آمن: وهو بيفتح التطبيق، أو لما يرجع للرئيسية ومفيش تقرير مفتوح (عشان مايضيعش اللي بيكتبه)
   - النسخة بتفضل على الموبايل وتشتغل من غير نت. لو النسخة الجديدة ماشتغلتش، التطبيق بيرجع للي قبلها لوحده
   - التغييرات اللي محتاجة صلاحية جديدة من الموبايل بس هي اللي محتاجة ملف التطبيق (شريط «حدّث دلوقتي») */
(() => {
  "use strict";
  const WEB = 1;   // رقم نسخة الشاشات دي — بيزيد مع كل تحديث (live.sh)
  const PUB = { kty: "EC", crv: "P-256", x: "OrBWdlKIgmfo-5euYpAQH1JWsvoU8F-wTGhnihHyQV4", y: "g5GO_FMLe3Y1JN50Nz_THMUkNslAly6wILUQ0TBmEu0" };
  const C = window.Capacitor, U = C?.isNativePlatform?.() && C.Plugins?.CapacitorUpdater;
  window.DSSLive = { web: WEB, check() {}, apply() {} };
  const lv = document.getElementById("liveVer"); if (lv) lv.textContent = `• نسخة 2.7.${WEB}`;
  if (!U) return;
  U.notifyAppReady().catch(() => {});   // «النسخة دي اشتغلت» — من غيرها بيرجع للي قبلها
  const KEY = "dss2.livePending", SITE = "https://ahmedayman41aa-jpg.github.io/dss-hodoor";
  const ub64 = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  const get = () => { try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch { return null; } };
  let busy = false, at = 0;

  async function verify(m) {
    const k = await crypto.subtle.importKey("jwk", PUB, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    return crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, k, ub64(m.sig), new TextEncoder().encode(`dss-live|${m.w}|${m.min}|${m.zip}|${m.sha256}`));
  }
  // آمن نطبّق: الرئيسية قدامه، ومفيش نافذة أو تقرير مفتوح
  const safe = () => { const h = document.getElementById("scr-home"); return h && !h.hidden && !document.querySelector("dialog[open]"); };

  async function apply(force) {
    const p = get(); if (!p || p.w <= WEB) { if (p) localStorage.removeItem(KEY); return; }
    if (!force && !safe()) return;
    p.tries = (p.tries || 0) + 1;                   // لو النسخة دي فشلت مرتين: تتساب (مافيش لفّة)
    if (p.tries > 2) { localStorage.removeItem(KEY); localStorage.setItem("dss2.liveBad", String(p.w)); U.delete({ id: p.id }).catch(() => {}); return; }
    localStorage.setItem(KEY, JSON.stringify(p));
    localStorage.setItem("dss2.liveDone", String(p.w));
    try { await U.set({ id: p.id }); } catch { localStorage.removeItem(KEY); }
  }

  async function check() {
    if (busy || Date.now() - at < 20 * 60e3 || !navigator.onLine) return;
    busy = true; at = Date.now();
    try {
      const r = await fetch(`${SITE}/live.json?t=${Date.now()}`, { cache: "no-store" }); if (!r.ok) return;
      const m = await r.json();
      if (!(+m.w > WEB) || get()?.w >= +m.w || +localStorage.getItem("dss2.liveBad") === +m.w) return;
      const code = parseInt((await C.Plugins.App.getInfo()).build, 10) || 0;
      if (code < +m.min) return;                     // محتاجة ملف تطبيق أحدث — الشريط التاني هيقوله
      if (!(await verify(m))) return;                 // مش متوقعة من عندنا: تتجاهل
      const b = await U.download({ url: `${SITE}/${m.zip}`, version: String(m.w), checksum: m.sha256 });   // البصمة بتتراجع جوه
      localStorage.setItem(KEY, JSON.stringify({ id: b.id, w: +m.w }));
      apply();
    } catch (e) { console.warn("live", e); at = Date.now() - 15 * 60e3; }
    finally { busy = false; }
  }

  // اتحدّث للتو: رسالة صغيرة
  const done = +localStorage.getItem("dss2.liveDone");
  if (done && done === WEB) { localStorage.removeItem("dss2.liveDone"); localStorage.removeItem(KEY); setTimeout(() => window.DSS?.toast?.("✅ التطبيق اتحدّث لوحده لآخر نسخة"), 1500); }
  // تحديث نزل في فتحة قبل كده: يتطبّق دلوقتي وهو لسه بيفتح
  if (get()?.w > WEB) apply(true);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { apply(); check(); } });
  window.addEventListener("online", () => check());
  window.addEventListener("hashchange", () => setTimeout(apply, 400));   // رجع للرئيسية
  setTimeout(check, 4000);
  window.DSSLive = { web: WEB, check, apply };
})();
