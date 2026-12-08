/* DSS - الأمان: توقيع رقمي (ECDSA P-256) للينكات التفعيل والفتح + تشفير النسخة الاحتياطية
   - المفتاح العام جوه التطبيق: أي موبايل يقدر "يتأكد" من التوقيع.
   - المفتاح الخاص متشفّر بمفتاح المدير: بيتفتح على موبايل المدير بس، وهو بس اللي يقدر "يوقّع". */
(() => {
  "use strict";
  const SITE = "https://ahmedayman41aa-jpg.github.io/dss-hodoor"; // كان Netlify ووقف (رصيد الحساب خلص 12/2026)
  const PUB = {"kty": "EC", "crv": "P-256", "x": "BEdYm-NSM1Dd0Q5r2zVlvxm4OosuW9pRR2eXmdux35c", "y": "KKdX7TfrY4SFO9GLd9-XIkZICxzq973cIh1pzleUH3I"};
  const ENC = {"salt": "DSS-SIGN-KEY-v1", "iter": 150000, "iv": "SNFZk8sshIR3s1B4", "ct": "QusKQezNz00w3jR7NT686rg127D2ZkzaYu2bJun32M4RkSvALoz8hGH5t6kIl6444FPvb2TefdsnawAMum51lEqUByPH6BDBu38noPX79yisdMCto07kn-IFZx0Shf0kRENvJyBvdZKfAxgA449QNTvib_Cbctk9Tds273XLesN4OYiRAzS4PLdD2Ctqdi2_Rb8i1qbyrWtacQ"};
  const te = new TextEncoder(), td = new TextDecoder();
  const b64u = (bytes) => { let s = ""; const b = new Uint8Array(bytes); for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
  const unb64u = (str) => { const s = atob(String(str).replace(/-/g, "+").replace(/_/g, "/")); const out = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i); return out; };
  const hasCS = typeof CompressionStream === "function" && typeof DecompressionStream === "function";
  async function pipe(bytes, stream) { const r = new Response(new Blob([bytes]).stream().pipeThrough(stream)); return new Uint8Array(await r.arrayBuffer()); }
  const deflate = (str) => (hasCS ? pipe(te.encode(str), new CompressionStream("deflate-raw")) : Promise.resolve(te.encode(str)));
  const inflate = async (bytes, compressed) => td.decode(compressed ? await pipe(bytes, new DecompressionStream("deflate-raw")) : bytes);

  let pubKey;
  const getPub = () => pubKey || (pubKey = crypto.subtle.importKey("jwk", PUB, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]));
  const ALG = { name: "ECDSA", hash: "SHA-256" };

  async function pbkdfKey(secret, salt, iter, usage) {
    const base = await crypto.subtle.importKey("raw", te.encode(secret), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: te.encode(salt), iterations: iter }, base, { name: "AES-GCM", length: 256 }, false, usage);
  }
  const normMaster = (k) => String(k || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

  // فك المفتاح الخاص بمفتاح المدير (لو المفتاح غلط بيرمي خطأ)
  async function unlockSigningKey(master) {
    const k = await pbkdfKey(normMaster(master), ENC.salt, ENC.iter, ["decrypt"]);
    const pkcs8 = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64u(ENC.iv) }, k, unb64u(ENC.ct));
    const priv = await crypto.subtle.importKey("pkcs8", pkcs8, { name: "ECDSA", namedCurve: "P-256" }, true, ["sign"]);
    return crypto.subtle.exportKey("jwk", priv);
  }
  const importPriv = (jwk) => crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);

  // توكن موقّع: v1.<البيانات>.<التوقيع>  (v1 = مضغوط، v1r = من غير ضغط)
  async function makeToken(obj, privJwk) {
    const ver = hasCS ? "v1" : "v1r";
    const body = await deflate(JSON.stringify(obj));
    const sig = await crypto.subtle.sign(ALG, await importPriv(privJwk), te.encode(ver + "." + b64u(body)));
    return `${ver}.${b64u(body)}.${b64u(sig)}`;
  }
  function extractToken(text) {
    const m = String(text || "").match(/(v1r?)\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)/);
    return m ? { ver: m[1], body: m[2], sig: m[3], raw: m[0] } : null;
  }
  // بيرجع البيانات لو التوقيع سليم، وإلا null
  async function readToken(text) {
    const t = extractToken(text);
    if (!t) return null;
    try {
      const ok = await crypto.subtle.verify(ALG, await getPub(), unb64u(t.sig), te.encode(t.ver + "." + t.body));
      if (!ok) return null;
      return JSON.parse(await inflate(unb64u(t.body), t.ver === "v1"));
    } catch { return null; }
  }
  // قراية من غير تأكيد (للعرض بس في صفحة اللينك)
  async function peekToken(text) {
    const t = extractToken(text);
    if (!t) return null;
    try { return JSON.parse(await inflate(unb64u(t.body), t.ver === "v1")); } catch { return null; }
  }
  const linkFor = (token) => `${SITE}/go.html#${token}`;

  // تشفير / فك النسخة الاحتياطية: المفتاح مشتق من مفتاح المدير (بيتحفظ على موبايل المدير مقفول ومش بيطلع منه)
  const BK = { salt: "DSS-BACKUP-v1", iter: 200000 };
  const deriveBackupKey = (master) => pbkdfKey(normMaster(master), BK.salt, BK.iter, ["encrypt", "decrypt"]);
  async function encryptBackup(key, obj) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, await deflate(JSON.stringify(obj)));
    return { app: "DSS-Hodoor", kind: "admin-backup", v: 1, z: hasCS, salt: BK.salt, iter: BK.iter, iv: b64u(iv), ct: b64u(ct), at: new Date().toISOString() };
  }
  async function decryptBackup(master, file) {
    const k = await pbkdfKey(normMaster(master), file.salt, file.iter, ["decrypt"]);
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64u(file.iv) }, k, unb64u(file.ct));
    return JSON.parse(await inflate(new Uint8Array(plain), file.z));
  }

  // بيانات الـ QR اللي في صورة التقرير (مضغوطة)
  async function packQR(obj) { const z = hasCS; return (z ? "DSS1:" : "DSS0:") + b64u(await deflate(JSON.stringify(obj))); }
  async function unpackQR(text) {
    const m = String(text || "").match(/^DSS([01]):([A-Za-z0-9_-]+)$/);
    if (!m) return null;
    try { return JSON.parse(await inflate(unb64u(m[2]), m[1] === "1")); } catch { return null; }
  }

  const API = "https://tnecnfyrjuqzjfrqxfzy.supabase.co/functions/v1/api";
  // طلب للسيرفر: بيرجع {ok,data} أو {ok:false,error,offline}
  async function api(op, body, timeout = 20000) {
    const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), timeout);
    try {
      const r = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op, ...body }), signal: ctl.signal });
      const j = await r.json().catch(() => ({}));
      return r.ok ? { ok: true, data: j } : { ok: false, error: j.error || "http_" + r.status, status: r.status };
    } catch (e) { return { ok: false, error: "offline", offline: true }; }
    finally { clearTimeout(tm); }
  }
  window.DSSSec = { SITE, API, api, APK: "https://drive.google.com/drive/folders/1vDOWUsA5HaJMcycVbSNimyNdfKZdHrG4", b64u, unb64u, unlockSigningKey, makeToken, readToken, peekToken, extractToken, linkFor, deriveBackupKey, encryptBackup, decryptBackup, packQR, unpackQR, normMaster };
})();
