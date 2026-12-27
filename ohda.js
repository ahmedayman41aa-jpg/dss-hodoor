/* DSS - العهد (2.3): نفس فكرة شيت "عهدة إسكندر"
   - كل مشرف ليه عهد مرقّمة: يسجّل عليها (استلمت / مصروف) والرصيد بيتحسب لوحده زي كشف الحساب
   - المدير يراجع ويصفّي ← العهدة تتقفل ← أول حركة بعدها بتفتح العهدة الجديدة والباقي يترحّل أوتوماتيك
   - تسليم من المدير + استلام من المشرف بنفس المبلغ = حركة واحدة (السيرفر بيطابقهم)
   - المشرف بيشوف عهدته هو بس. بيشتغل من غير نت والحركات بتطلع أول ما النت ييجي */
(() => {
  "use strict";
  const D = window.DSS, S = () => window.DSSSec, A = () => window.DSSAdmin;
  const $ = (id) => document.getElementById(id);
  const { esc, fmtDate, todayISO, toast } = D;

  // نفس قوايم شيت العهدة
  const SITES = [...D.DEFAULT_PROJECTS, "غير محدد"];
  const ITEMS = ["ايجارات سكنية", "ايجارات تنقلية", "فواتير", "سلف", "سارك", "مقاولين", "مصاريف خدمية", "مصاريف ادارية وعمومية", "مشتريات ومهمات", "توريدات", "عهد أشخاص بدون تفصيل", "غير مصنف", "أصول ثابتة"];
  const ACCTS = ["ربع نقل - محمد درويش", "ربع نقل - احمد شحاته", "فواتير درويش بسيوني", "اتوبيس فتوح", "عثمان", "رامي - كهرباء", "عماد عبد الونيس - سباكة", "يحيى - فاير", "جلال عادل - كهرباء", "مصطفى ياسين - سباكة", "علي القماش - سباكة", "المقاول محمد فتحي", "لايت للتصنيع والصناعات الكهربائية"];
  const PAYS = ["نقدي", "انستاباي", "فودافون كاش", "تحويل بنكي", "شيك", "فيزا"]; // نفس "طريقة الدفع" في القوائم
  // أسامي حسابات العهد زي ما هي في دفتر الحركة (القوائم ← الحساب) — لازم تبقى مطابقة بالحرف
  const OHDA_ACCTS = ["عهدة إسكندر", "عهدة أبو صالحة", "عهدة أحمد عبد المهيمن", "عهدة درويش", "عهدة جديدة لمحمد أبو صالحة", "عهدة محمد سلامة"];
  const KIND = { out: { t: "مصروف", add: "＋ مصروف", ic: "🧾" }, in: { t: "استلمت فلوس", add: "💵 استلمت", ic: "💵" } };

  /* ---------- حساب العهدة (نفس منطق السيرفر) ---------- */
  const r2 = (n) => Math.round(n * 100) / 100;
  const money = (n) => (Math.round((+n || 0) * 100) / 100).toLocaleString("en-US", { maximumFractionDigits: 2 });
  const counted = (m) => !m.deleted && !m.rejected && !(m.src !== "sup" && m.match_id);
  const giver = (m) => (m.src === "own" ? "صاحب الشركة" : "المدير");
  const sortMoves = (a, b) => a.date.localeCompare(b.date) || String(a.created_at || a.at || "").localeCompare(String(b.created_at || b.at || ""));
  const dd = (iso) => `${+iso.slice(8)}/${+iso.slice(5, 7)}`;
  const daysSince = (iso) => Math.round((Date.parse(todayISO()) - Date.parse(iso)) / 864e5);
  // كشف عهدة: المرحّل + الحركات سطر بسطر برصيد + الإجماليات
  function statement(cy, moves, forAdmin) {
    let bal = Number(cy.carried) || 0, tin = 0, tout = 0, tret = 0;
    const rows = moves.filter((m) => m.no === cy.no && !m.deleted && (forAdmin || !(m.src !== "sup" && m.match_id))).sort(sortMoves).map((m) => {
      const c = counted(m);
      if (c) { if (m.kind === "in") { bal += +m.amount; tin += +m.amount; } else { bal -= +m.amount; m.kind === "out" ? (tout += +m.amount) : (tret += +m.amount); } }
      return { m, c, bal: r2(bal) };
    });
    return { rows, carried: Number(cy.carried) || 0, tin: r2(tin), tout: r2(tout), tret: r2(tret), left: r2(bal) };
  }
  const descOf = (m) => m.kind === "out" ? [m.wname ? `💸 ${m.wname} (${m.wcode || ""})` : "", m.note, m.site, m.item, m.acct ? "على حساب " + m.acct : ""].filter(Boolean).join(" • ")
    : m.kind === "in" ? (m.src !== "sup" ? "تسليم من " + giver(m) : "استلام") + (m.note ? " • " + m.note : "") : "رجّع فلوس" + (m.note ? " • " + m.note : "");
  const newId = () => S().b64u(crypto.getRandomValues(new Uint8Array(9)));

  // جدول كشف الحساب (وارد / منصرف / رصيد)
  function tableHTML(st, opts = {}) {
    // التاريخ جوه خانة البيان علشان الجدول كله يبان على شاشة الموبايل من غير سحب
    const no = (v) => (opts.num ? `<td class="no">${v}</td>` : "");   // ترقيم السطور (في الصورة بس)
    const head = `<tr>${opts.num ? "<th>م</th>" : ""}<th>البيان</th><th>وارد</th><th>منصرف</th><th>رصيد</th>${opts.actions ? "<th></th>" : ""}</tr>`;
    const first = `<tr class="oh-carry">${no("")}<td>مرحّل من اللي قبلها</td><td></td><td></td><td class="bal">${money(st.carried)}</td>${opts.actions ? "<td></td>" : ""}</tr>`;
    const body = st.rows.map(({ m, c, bal }, i) => {
      const tags = [m.pending ? `<span class="oh-tag wait">⏳ مستني نت</span>` : "", m.err ? `<span class="oh-tag bad">⚠ ${esc(m.err)}</span>` : "",
        m.rejected ? `<span class="oh-tag bad">❌ مرفوض: ${esc(m.rejected)}</span>` : "", m.src !== "sup" ? `<span class="oh-tag adm">${m.match_id ? "✓ مطابق مع استلام المشرف" : "من " + giver(m)}</span>` : "",
        m.src === "sup" && m.match_id ? `<span class="oh-tag ok">✓ مطابق مع التسليم</span>` : "", m.photo || m.hasPhoto ? `<span class="oh-tag">📷</span>` : "", m.exported && opts.admin ? `<span class="oh-tag ok">📒 اتنقل (دفعة ${esc(m.exported)})</span>` : opts.admin && !m.exported && !m.deleted && !m.rejected && (m.kind === "out" || m.src === "own") ? `<span class="oh-tag wait">📒 لسه</span>` : ""].join("");
      return `<tr class="${c ? "" : "oh-void"}${opts.tap ? " tap" : ""}" data-id="${esc(m.id)}">
        ${no(i + 1)}<td class="ds"><b class="dt">${dd(m.date)}</b> ${esc(descOf(m))}${m.pay && m.pay !== "نقدي" ? ` <small>(${esc(m.pay)})</small>` : ""}${m.rcpt ? ` <small>إيصال ${esc(m.rcpt)}</small>` : ""}<div>${tags}</div></td>
        <td class="in">${m.kind === "in" ? money(m.amount) : ""}</td><td class="out">${m.kind !== "in" ? money(m.amount) : ""}</td><td class="bal${c && bal < 0 ? " neg" : ""}">${c ? money(bal) : "—"}</td>
        ${opts.actions ? `<td class="act">${opts.actions(m)}</td>` : ""}</tr>`;
    }).join("");
    return `<div class="mx-wrap"><table class="oh-tbl">${head}${first}${body}</table></div>`;
  }
  const sumHTML = (st) => `<div class="oh-sum"><div><small>مرحّل</small><b>${money(st.carried)}</b></div><div class="in"><small>استلم</small><b>${money(st.tin)}</b></div>
    <div class="out"><small>صرف${st.tret ? " + رجّع" : ""}</small><b>${money(st.tout + st.tret)}</b></div><div class="left${st.left < 0 ? " neg" : ""}"><small>الباقي معاه</small><b>${money(st.left)}</b></div></div>`;
  const cycleLabel = (c) => `عهدة رقم ${c.no}${c.virtual ? " (جديدة)" : c.closed_at ? ` • مقفولة ${fmtDate(c.closed_at.slice(0, 10))}` : ` • مفتوحة من ${fmtDate(c.opened)}`}`;

  /* ---------- 📤 كشف العهدة صورة (للطباعة والإمضا أو الواتساب) ---------- */
  // الواتساب بيصغّر أي صورة لحد ما طولها يبقى 1600 نقطة، فالكشف الطويل في صورة واحدة كلامه بيتكسر:
  // بيتقسم صفحات بمقاس A4، وكل صفحة بتبدأ وتخلص بسطر فيه البيان والرصيد المنقول
  const PAGE_W = 900, PAGE_H = 1272;
  function paginate(host) {
    const one = host.firstElementChild, H = (n) => n.getBoundingClientRect().height;
    if (H(one) <= PAGE_H) return [one];
    const rows = [...one.querySelectorAll(".oh-tbl tr")], th = rows.shift();
    const hs = rows.map(H), full = H(one) - hs.reduce((a, b) => a + b, 0), info = H(one.querySelector(".rp-info")), gap = 42;   // gap: سطر الرصيد المنقول
    const parts = [[]]; let room = PAGE_H - full - gap;
    rows.forEach((r, i) => { if (hs[i] > room && parts[parts.length - 1].length) { parts.push([]); room = PAGE_H - full + info - 2 * gap; } parts[parts.length - 1].push(r); room -= hs[i]; });
    const carry = (t, bal) => `<tr class="oh-carry oh-cut"><td></td><td>${t}</td><td></td><td></td><td class="bal${bal.startsWith("-") ? " neg" : ""}">${bal}</td></tr>`;
    let bal = "";
    return parts.map((rs, i) => {
      const pg = one.cloneNode(true), tb = pg.querySelector(".oh-tbl"), ft = pg.querySelector(".rp-ft");
      tb.innerHTML = ""; tb.append(th.cloneNode(true));
      if (i) {
        pg.querySelector(".rp-info").remove();
        tb.insertAdjacentHTML("beforeend", carry(`رصيد منقول من صفحة ${i}`, bal));
      }
      rs.forEach((r) => { const b = r.querySelector(".bal").textContent; if (b !== "—") bal = b; tb.append(r.cloneNode(true)); });
      if (i < parts.length - 1) {
        tb.insertAdjacentHTML("beforeend", carry(`الرصيد المنقول لصفحة ${i + 2}`, bal));
        ft.innerHTML = `<span>${pg.querySelector(".tt b").innerHTML}</span>`;
      }
      ft.insertAdjacentHTML("beforeend", `<b>صفحة ${i + 1} من ${parts.length}</b>`);
      host.append(pg);
      return pg;
    }).filter((_, i) => { if (!i) one.remove(); return true; });
  }
  async function shareStatement(acct, who, cy, st) {
    if (!window.html2canvas) { toast("لسه بيحمّل", true); return; }
    $("busy").hidden = false;
    const host = $("reportHost");
    host.innerHTML = `<div class="rp oh-rp">
      <div class="rp-hd"><div class="lg"><img src="icons/logo.png" alt=""></div><div class="co"><b>داينامك سوليوشن سيستمز</b><span>Dynamic Solution Systems</span></div>
        <div class="tt"><b>كشف ${esc(acct)}</b><span>عهدة رقم ${cy.no} • من ${fmtDate(cy.opened)}${cy.closed_at ? ` لـ ${fmtDate(cy.closed_at.slice(0, 10))}` : " (مفتوحة)"}</span></div></div>
      <div class="rp-info"><div><small>المشرف</small><b>${esc(who)}</b></div><div><small>مرحّل</small><b>${money(st.carried)}</b></div><div><small>استلم</small><b>${money(st.tin)}</b></div><div><small>صرف</small><b>${money(st.tout)}</b></div><div class="cnt"><small>الباقي</small><b>${money(st.left)}</b></div></div>
      <div class="rp-sec">${tableHTML(st, { num: true }).replace('class="mx-wrap"', "")}</div>
      <div class="rp-ft"><span>إمضاء المشرف: ....................</span><span>إمضاء المدير: ....................</span><span>اتطبع ${fmtDate(todayISO())}</span></div></div>`;
    try {
      await document.fonts?.ready;
      const pages = paginate(host), files = [];
      await Promise.all([...host.querySelectorAll("img")].map((i) => (i.complete ? 0 : new Promise((r) => { i.onload = i.onerror = r; }))));
      for (const [i, node] of pages.entries()) {
        const canvas = await window.html2canvas(node, { scale: 2, backgroundColor: "#ffffff", logging: false,
          ignoreElements: (e) => (e.parentElement === document.body || e.parentElement === host) && !e.contains(node) });   // الصفحة دي بس: أسرع
        const blob = await new Promise((r) => canvas.toBlob(r, "image/png"));
        files.push(new File([blob], `DSS_Ohda_${cy.no}_${todayISO()}${pages.length > 1 ? `_${i + 1}` : ""}.png`, { type: "image/png" }));
      }
      $("busy").hidden = true;
      const res = await D.shareFile(files, `كشف ${acct} - عهدة رقم ${cy.no}`);
      if (res === "retry") D.shareReady(files, `كشف ${acct} - عهدة رقم ${cy.no}`);   // المتصفح بيطلب دوسة جديدة بعد التجهيز
      else if (res === "unsupported") await D.saveFile(files);
    } catch (e) { console.error(e); toast("مقدرتش أعمل الصورة", true); }
    finally { host.innerHTML = ""; $("busy").hidden = true; }
  }

  /* ---------- صور الإيصالات (IndexedDB على موبايل المشرف) ---------- */
  let pdb = null;
  const photoDb = () => pdb || (pdb = new Promise((res, rej) => { const q = indexedDB.open("dss-ohda-photos", 1); q.onupgradeneeded = () => q.result.createObjectStore("p"); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }));
  const ptx = async (mode, fn) => { const db = await photoDb(); return new Promise((res, rej) => { const t = db.transaction("p", mode); const r = fn(t.objectStore("p")); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); }); };
  const getPh = (id) => ptx("readonly", (s) => s.get(id)).then((v) => v || "").catch(() => "");
  const putPh = (id, v) => ptx("readwrite", (s) => s.put(v, id));
  async function shrink(file) {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 1000 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    let q = 0.62, out = c.toDataURL("image/jpeg", q);
    while (out.length > 420000 && q > 0.3) { q -= 0.1; out = c.toDataURL("image/jpeg", q); }
    return out;
  }
  function showPhoto(src) { if (!src) { toast("الصورة مش موجودة", true); return; } $("ohPhImg").src = src; $("ohPhDlg").showModal(); }
  $("ohPhClose").addEventListener("click", () => $("ohPhDlg").close());

  /* =====================================================================
     المشرف: "💰 عهدتي"
     ===================================================================== */
  const SK = "dss2.ohda";
  const blank = () => ({ cfg: null, cycles: [], moves: [], pend: {}, photoPend: [], at: 0 });
  const st = () => { const p = D.store.get(SK, null); const pf = D.store.get("dss2.profile", null); return p && pf && p.sid === pf.supId ? { ...blank(), ...p } : { ...blank(), sid: pf?.supId }; };
  const save = (x) => D.store.set(SK, x);
  const profile = () => D.store.get("dss2.profile", null);
  // الحركات اللي بتظهر = اللي على السيرفر + اللي لسه مستنية نت
  function supView(x) {
    const moves = x.moves.map((m) => ({ ...m }));
    const cycles = x.cycles.map((c) => ({ ...c }));
    let open = cycles.find((c) => !c.closed_at);
    const last = cycles[cycles.length - 1];
    const virt = !open && x.cfg ? { no: last ? last.no + 1 : 1, opened: todayISO(), carried: last ? Number(last.closing) || 0 : Number(x.cfg.opening) || 0, virtual: true } : null;
    for (const p of Object.values(x.pend)) {
      const ex = moves.find((m) => m.id === p.id);
      if (ex) { Object.assign(ex, p, { pending: true, rejected: null }); if (p.del) ex.deleted = true; }
      else if (!p.del) moves.push({ ...p, src: "sup", no: (open || virt).no, pending: true, created_at: new Date(p.at).toISOString() });
    }
    if (virt) cycles.push(virt);
    open = cycles.find((c) => !c.closed_at);
    return { moves, cycles, open };
  }

  let syncing = false, lastTry = 0;
  async function supSync(force) {
    const p = profile();
    if (syncing || !p || !p.srv || p.srv.blocked || !S()) return;
    const x = st();
    const pend = Object.values(x.pend);
    if (!force && !pend.length && !x.photoPend.length && Date.now() - lastTry < 60e3) return;
    lastTry = Date.now(); syncing = true;
    try {
      const res = await S().api("ohda", { sid: p.supId, secret: p.srv.secret, moves: pend.map(({ at, err, ...m }) => m), open: !!x.wantOpen });
      if (!res.ok) return;
      const d = res.data, y = st();
      y.sid = p.supId;
      if (!d.cfgs) { y.cfg = null; y.cycles = []; y.moves = []; } // مفيش عهدة باسمه (أو اتوقفت)
      else { y.cfg = d.cfgs.find((c) => c.sid === p.supId) || null; y.cycles = d.cycles || []; y.moves = d.moves || []; }
      // الحركة بتتشال من "مستنية" بس لو متعدّلتش تاني وهي بتتبعت
      const sentAt = new Map(pend.map((q) => [q.id, q.at]));
      for (const id of d.ok || []) if (y.pend[id] && y.pend[id].at === sentAt.get(id)) delete y.pend[id];
      const WHY = { closed: "العهدة دي اتقفلت", exported: "اتنقلت للدفتر — كلم المدير", missing: "ناقص الموقع أو البند أو البيان", missing_worker: "السلفة لازم تبقى على عامل", bad_amount: "المبلغ غلط", bad_date: "التاريخ غلط" };
      for (const r of d.rejected || []) {
        if (!y.pend[r.id]) continue;
        if (r.why === "closed" || r.why === "exported" || r.why === "not_yours") { delete y.pend[r.id]; toast(`⚠ حركة متسجلتش: ${WHY[r.why] || r.why}`, true); }
        else y.pend[r.id].err = WHY[r.why] || r.why;
      }
      y.wantOpen = false; y.at = Date.now();
      save(y);
      // صور الإيصالات: بتطلع بعد ما الحركة توصل
      const onSrv = new Set(y.moves.map((m) => m.id));
      for (const id of [...y.photoPend]) {
        if (!onSrv.has(id)) continue;
        const data = await getPh("O:" + id);
        const r = data ? await S().api("ohda_photo", { sid: p.supId, secret: p.srv.secret, id, data }, 60000) : { ok: true };
        if (r.ok || r.status === 404) { const z = st(); z.photoPend = z.photoPend.filter((q) => q !== id); save(z); }
      }
    } finally {
      syncing = false;
      if (!$("scr-ohda").hidden) renderSup();
      renderHomeCard();
    }
  }
  window.addEventListener("online", () => supSync(true));
  setInterval(() => { const x = st(); if (Object.keys(x.pend).length || x.photoPend.length) supSync(true); }, 120000);

  function renderHomeCard() {
    const b = $("goOhda"), p = profile(), x = st();
    if (!b) return;
    b.hidden = !(p && p.signed && x.cfg);
    if (b.hidden) return;
    const v = supView(x), cy = v.open || v.cycles[v.cycles.length - 1];
    const s = cy ? statement(cy, v.moves) : null;
    const n = Object.keys(x.pend).length;
    $("ohdaSub").textContent = s ? `عهدة رقم ${cy.no} • الباقي معايا ${money(s.left)} ج${n ? ` • ⏳ ${n}` : ""}` : "عهدتي";
  }

  let selNo = null, userSel = false;
  function openSup() {
    const x = st();
    if (!x.cfg) { toast("مفيش عهدة متسجلة باسمك. كلم المدير", true); D.go("#home", true); return; }
    D.show("ohda", "💰 عهدتي");
    selNo = null; userSel = false; renderSup(); supSync(true);
  }
  function renderSup() {
    const x = st(), v = supView(x);
    if (!x.cfg) { $("ohBody").innerHTML = `<p class="empty">مفيش عهدة متسجلة باسمك.</p>`; $("ohActs").hidden = true; return; }
    // من غير ما المشرف يختار: دايماً العهدة الحالية (حتى لو اتقفلت واتفتحت جديدة وهو فاتح الشاشة)
    const cur = (userSel && v.cycles.find((c) => c.no === selNo)) || v.open || v.cycles[v.cycles.length - 1];
    selNo = cur.no;
    const s = statement(cur, v.moves);
    const editable = !cur.closed_at;
    const last = v.cycles[v.cycles.length - 1];
    const nPend = Object.keys(x.pend).length;
    $("ohActs").hidden = !editable;
    $("ohBody").innerHTML = `
      <div class="card oh-head">
        <div class="oh-title"><b>${esc(x.cfg.acct)}</b><span class="oh-badge ${cur.closed_at ? "closed" : "open"}">${cur.closed_at ? "🔒 مقفولة" : "مفتوحة"}</span></div>
        <select id="ohCycle" aria-label="اختار العهدة">${v.cycles.slice().reverse().map((c) => `<option value="${c.no}" ${c.no === cur.no ? "selected" : ""}>${esc(cycleLabel(c))}</option>`).join("")}</select>
        ${sumHTML(s)}
        ${s.left < 0 && editable ? `<p class="oh-warn">⚠ الباقي بالسالب: يا فيه فلوس استلمتها ومسجلتهاش، يا مبلغ متكتب غلط.</p>` : ""}
        ${nPend ? `<p class="oh-note">⏳ ${nPend} حركة مستنية نت علشان توصل للمدير</p>` : ""}
        ${cur.closed_at ? `<p class="oh-note">✅ العهدة دي اتصفّت واتقفلت يوم ${fmtDate(cur.closed_at.slice(0, 10))} — للعرض بس. الباقي <b>${money(cur.closing)}</b> اترحّل للي بعدها.</p>` : ""}
        ${cur.virtual ? `<p class="oh-note">🆕 العهدة رقم ${cur.no} هتتفتح أول ما تسجّل أول حركة، والباقي من اللي قبلها (<b>${money(cur.carried)}</b>) هيترحّل لوحده.</p>` : ""}
      </div>
      ${last.closed_at && !cur.virtual ? `<button type="button" class="btn btn-primary btn-block" id="ohOpenNew">＋ فتح عهدة جديدة رقم ${last.no + 1}</button>` : ""}
      <div class="card">
        <h2 class="card-title">كشف الحساب <small class="opt">${s.rows.length} حركة</small></h2>
        ${s.rows.length || s.carried ? tableHTML(s, { tap: editable }) : ""}
        ${!s.rows.length ? `<p class="empty">لسه مفيش حركات في العهدة دي.</p>` : editable ? `<p class="hint">دوس على أي سطر علشان تعدّله أو تمسحه (قبل ما العهدة تتقفل).</p>` : ""}
      </div>
      ${s.rows.length && !cur.virtual ? `<button type="button" class="btn btn-ghost btn-block" id="ohShare">📤 كشف العهدة صورة (للإمضا أو الواتساب)</button>` : ""}`;
  }
  $("ohBody").addEventListener("change", (e) => { if (e.target.id === "ohCycle") { selNo = +e.target.value; userSel = true; renderSup(); } });
  $("ohBody").addEventListener("click", (e) => {
    if (e.target.id === "ohShare") { const x = st(), v = supView(x), cy = v.cycles.find((c) => c.no === selNo); shareStatement(x.cfg.acct, profile()?.name || "", cy, statement(cy, v.moves)); return; }
    if (e.target.id === "ohOpenNew") {
      const v = supView(st()); const nx = v.cycles.find((c) => c.virtual);
      if (nx) { selNo = nx.no; const y = st(); y.wantOpen = true; save(y); supSync(true); renderSup(); toast(`🆕 العهدة رقم ${nx.no} — والباقي ${money(nx.carried)} اترحّل`); }
      return;
    }
    const tr = e.target.closest("tr[data-id]"); if (!tr || !tr.classList.contains("tap")) return;
    const v = supView(st()); const m = v.moves.find((q) => q.id === tr.dataset.id);
    if (!m) return;
    if (m.src !== "sup") { toast("السطر ده المدير اللي سجّله", true); return; }
    if (m.exported) { toast("السطر ده اتنقل للدفتر. لو فيه غلط كلم المدير", true); return; }
    openForm(m.kind, m);
  });
  $("ohActs").addEventListener("click", (e) => { const b = e.target.closest("[data-k]"); if (b) openForm(b.dataset.k, null); });

  /* نموذج الحركة */
  let editing = null, formPhoto = null;
  // أصناف مشتريات العهدة: «توريدات» و«مشتريات ومهمات» بس — المحاسب بيراجعها وتدخل مخزن الموقع
  const STOCK_CATS = ["توريدات", "مشتريات ومهمات"];
  const lineRow = (l = {}) => `<div class="ohl"><input type="text" data-k="item" placeholder="الصنف" value="${esc(l.item || "")}"><input type="text" data-k="qty" inputmode="decimal" placeholder="الكمية" value="${l.qty ?? ""}"><input type="text" data-k="unit" placeholder="الوحدة" value="${esc(l.unit || "")}"><button type="button" class="x" data-del>×</button></div>`;
  function showLines(lines) {
    const w = $("ohFLinesW"); if (!w) return;
    const on = editing?.kind === "out" && STOCK_CATS.includes($("ohFItem").value);
    w.hidden = !on;
    if (lines) $("ohFLines").innerHTML = lines.map(lineRow).join("");
    if (on && !$("ohFLines").children.length) $("ohFLines").innerHTML = lineRow();
  }
  function readLines() {
    if (!$("ohFLinesW") || $("ohFLinesW").hidden) return null;
    return [...$("ohFLines").querySelectorAll(".ohl")].map((d) => { const g = (k) => d.querySelector(`[data-k="${k}"]`).value.trim();
      return { item: D.norm(g("item")), qty: parseFloat(g("qty").replace(/[٠-٩]/g, (x) => "٠١٢٣٤٥٦٧٨٩".indexOf(x)).replace(/,/g, "")) || 0, unit: D.norm(g("unit")) }; })
      .filter((l) => l.item || l.qty);
  }
  $("ohFLineAdd")?.addEventListener("click", () => { $("ohFLines").insertAdjacentHTML("beforeend", lineRow()); $("ohFLines").lastElementChild.querySelector("input").focus(); });
  $("ohFLines")?.addEventListener("click", (e) => { if (e.target.closest("[data-del]")) e.target.closest(".ohl").remove(); });
  const opts = (list, v, ph) => (ph ? `<option value="">${ph}</option>` : "") + [...list, ...(v && !list.includes(v) ? [v] : [])].map((x) => `<option ${x === v ? "selected" : ""}>${esc(x)}</option>`).join("");
  async function openForm(kind, m) {
    editing = { kind, id: m ? m.id : null };
    formPhoto = null;
    const p = profile();
    $("ohFTitle").textContent = (m ? "تعديل: " : "") + KIND[kind].ic + " " + KIND[kind].t;
    $("ohFDate").value = m ? m.date : todayISO();
    $("ohFAmt").value = m ? m.amount : "";
    const out = kind === "out";
    $("ohFOut").hidden = !out;
    $("ohFSite").innerHTML = opts(SITES, m?.site || (p?.sites?.length === 1 ? p.sites[0] : ""), "— الموقع —");
    $("ohFItem").innerHTML = opts(ITEMS, m?.item, "— البند —");
    advPick = null; if ($("ohFWorkerQ")) $("ohFWorkerQ").value = "";
    fillWorker(m);
    showLines(m?.lines || []);
    $("ohFAcct").innerHTML = opts(ACCTS, m?.acct, "— مش لحساب حد —");
    $("ohFNoteL").textContent = out ? "البيان (اتصرف في إيه بالظبط)" : "من مين / ملاحظة";
    $("ohFNote").placeholder = out ? "مثلاً: فاتورة 2 هيلتي + 1 بلور" : "مثلاً: من أ/ أحمد";
    $("ohFNote").value = m?.note || "";
    $("ohFPay").innerHTML = opts(PAYS, m?.pay || "نقدي");
    $("ohFRcpt").value = m?.rcpt || "";
    $("ohFRcptRow").hidden = !out;
    $("ohFDel").hidden = !m;
    $("ohFDlg").showModal(); // الشاشة تفتح الأول، وبعدين الصورة القديمة (لو فيه)
    const ph = m ? await getPh("O:" + m.id) : "";
    $("ohFPhPrev").hidden = !ph; if (ph) $("ohFPhPrev").src = ph;
    $("ohFPhBtn").textContent = ph ? "📷 غيّر صورة الإيصال" : "📷 صورة الإيصال (اختياري)";
  }
  // 💸 السلفة: لازم تبقى على عامل من عمال المشرف (بتظهر في كارت العامل وتطلع مع السراكي)
  // كل العمال اللي ينفع المشرف يدي لهم سلفة: قايمة البرنامج (بتتحدّث لوحدها) + قايمة التفعيل + اللي سجّلهم في الحضور + اللي كاتبهم بإيده
  function advWorkers() {
    const p = profile(); if (!p) return [];
    const m = new Map(), add = (code, name, extra) => {
      name = String(name || "").trim(); code = String(code || "").trim(); if (!name) return;
      const k = code || "n:" + name; if (!m.has(k)) m.set(k, { code, name, ...extra });
    };
    for (const a of D.store.get("dss2.wk." + p.supId, null)?.list || []) add(a[0], a[1], { job: a[2], dept: a[3], site: a[4] });
    for (const w of p.workers || []) add(w.code, w.name, { job: w.job, dept: w.dept, site: w.site });
    const since = new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10), coded = new Set([...m.values()].map((w) => w.name));
    for (const r of Object.values(D.reports || {})) if ((r.date || "") >= since) for (const x of r.people || []) if (x.code || !coded.has(x.name)) add(x.code, x.name, { site: r.project, dept: x.dept || r.dept });
    for (const w of D.store.get("dss2.newWorkers." + p.supId, [])) if (!coded.has(w.name)) add("", w.name, { job: w.job, dept: w.dept });
    return [...m.values()].sort((a, b) => a.name.localeCompare(b.name, "ar"));
  }
  const wKey = (w) => (w.code ? "c:" + w.code : "n:" + w.name);
  let advPick = null;   // العامل المختار {code, name}
  function fillWorker(m) {
    if (!$("ohFWorkerL") || !$("ohFWorker")) return; // نسخة الصفحة أقدم من الكود: منوقّعش الشاشة
    const isAdv = $("ohFItem").value === "سلف";
    $("ohFWorkerL").hidden = !isAdv;
    if (!isAdv) return;
    if (m) { advPick = m.wcode || m.wname ? { code: m.wcode || "", name: m.wname || "" } : null; if ($("ohFWorkerQ")) $("ohFWorkerQ").value = ""; }
    renderWorkers();
  }
  function renderWorkers() {
    const q = D.norm($("ohFWorkerQ")?.value || "").trim().toLowerCase();
    const all = advWorkers(), hit = all.filter((w) => !q || (w.name + " " + w.code).toLowerCase().includes(q));
    const cur = advPick ? wKey(advPick) : "";
    const opt = (w) => `<option value="${esc(wKey(w))}" ${wKey(w) === cur ? "selected" : ""}>${esc(w.name)}${w.code ? ` (${esc(w.code)})` : " — من غير كود"}${w.site ? " • " + esc(w.site) : ""}</option>`;
    const pickedMissing = advPick && !hit.some((w) => wKey(w) === cur) ? opt(advPick) : "";
    const typed = q && !all.some((w) => w.name.toLowerCase() === q) ? `<option value="t:">✍ مش في القايمة — اكتبه «${esc($("ohFWorkerQ").value.trim())}»</option>` : "";
    $("ohFWorker").innerHTML = `<option value="">— اختار العامل (${hit.length}) —</option>` + pickedMissing + hit.slice(0, 300).map(opt).join("") + typed;
    if ($("ohFWorkerH")) $("ohFWorkerH").textContent = all.length ? (q && !hit.length ? "مش لاقيه؟ اختار «✍ مش في القايمة» والمحاسب هيربطه بالعامل" : "") : "مفيش أسامي لسه — اكتب اسم العامل فوق واختار «✍ مش في القايمة»";
  }
  $("ohFWorkerQ")?.addEventListener("input", renderWorkers);
  $("ohFItem").addEventListener("change", () => {
    showLines();
    if (!$("ohFWorker")) return;
    advPick = null; fillWorker(null);
    if ($("ohFItem").value === "سلف" && !$("ohFNote").value) $("ohFNote").value = "سلفة";
  });
  $("ohFWorker")?.addEventListener("change", () => {
    const v = $("ohFWorker").value;
    if (v === "t:") advPick = { code: "", name: D.norm($("ohFWorkerQ").value).trim() };
    else advPick = advWorkers().find((w) => wKey(w) === v) || (advPick && wKey(advPick) === v ? advPick : null);
    const w = advPick;
    if (w && (!$("ohFNote").value || /^سلفة/.test($("ohFNote").value))) $("ohFNote").value = "سلفة " + w.name;
  });
  $("ohFPhBtn").addEventListener("click", () => $("ohFPhFile").click());
  $("ohFPhFile").addEventListener("change", async () => {
    const f = $("ohFPhFile").files[0]; $("ohFPhFile").value = "";
    if (!f) return;
    try { formPhoto = await shrink(f); $("ohFPhPrev").src = formPhoto; $("ohFPhPrev").hidden = false; $("ohFPhBtn").textContent = "📷 غيّر صورة الإيصال"; }
    catch { toast("مقدرتش أقرا الصورة", true); }
  });
  $("ohFCancel").addEventListener("click", () => $("ohFDlg").close());
  $("ohFDel").addEventListener("click", () => {
    if (!editing?.id || !confirm("تمسح الحركة دي؟")) return;
    const x = st();
    const onSrv = x.moves.some((m) => m.id === editing.id);
    if (onSrv) x.pend[editing.id] = { id: editing.id, del: true, at: Date.now() }; else delete x.pend[editing.id];
    x.photoPend = x.photoPend.filter((q) => q !== editing.id);
    save(x); $("ohFDlg").close(); renderSup(); renderHomeCard(); supSync(true); toast("🗑 اتمسحت");
  });
  $("ohFForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const k = editing.kind;
    const amt = r2(parseFloat(String($("ohFAmt").value).replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/,/g, "")));
    const m = { id: editing.id || newId(), kind: k, date: $("ohFDate").value, amount: amt, note: D.norm($("ohFNote").value), pay: $("ohFPay").value,
      ...(k === "out" ? { site: $("ohFSite").value, item: $("ohFItem").value, acct: $("ohFAcct").value, rcpt: D.norm($("ohFRcpt").value) } : {}), at: Date.now() };
    if (k === "out" && m.item === "سلف") {
      const w = advPick && $("ohFWorker")?.value ? advPick : null;
      if (!w || !w.name) { toast("اختار العامل اللي خد السلفة (أو اكتب اسمه)", true); return; }
      m.wcode = w.code || ""; m.wname = w.name;
    }
    if (!m.date) { toast("اكتب التاريخ", true); return; }
    if (m.date > todayISO()) { toast("التاريخ لسه مجاش", true); return; }
    if (!(amt > 0)) { toast("اكتب المبلغ", true); $("ohFAmt").focus(); return; }
    if (k === "out" && !m.site) { toast("اختار الموقع", true); return; }
    if (k === "out" && !m.item) { toast("اختار البند", true); return; }
    if (k === "out" && !m.note) { toast("اكتب البيان: اتصرف في إيه", true); $("ohFNote").focus(); return; }
    if (k === "out") {
      const ls = readLines();
      if (ls && ls.some((l) => !l.item || !(l.qty > 0))) { toast("كل صنف محتاج اسمه وكميته", true); return; }
      m.lines = ls || [];
    }
    const x = st();
    x.pend[m.id] = m;
    if (formPhoto) { await putPh("O:" + m.id, formPhoto); if (!x.photoPend.includes(m.id)) x.photoPend.push(m.id); m.hasPhoto = true; }
    save(x);
    $("ohFDlg").close(); renderSup(); renderHomeCard(); supSync(true);
    toast(editing.id ? "✅ اتعدّلت" : `✅ اتسجّل ${KIND[k].t}: ${money(amt)} ج`);
  });

  /* =====================================================================
     المدير: "💰 العهد"
     ===================================================================== */
  const AK = "dss2.admin.ohda";
  let AS = null; // {cfgs, cycles, moves, at}
  const aState = () => AS || (AS = D.store.get(AK, { cfgs: [], cycles: [], moves: [], at: 0 }));
  const setA = (d) => { AS = { cfgs: d.cfgs || [], cycles: d.cycles || [], moves: d.moves || [], owner: d.owner || AS?.owner || [], at: Date.now() }; D.store.set(AK, AS); };
  const supName = (sid) => (A().sups().find((s) => s.supId === sid)?.name) || (A().srvSups().find((s) => s.sid === sid)?.name) || sid;
  let aSel = null, aNo = null;

  async function call(a, x) {
    const res = await A().adminCall(a, x);
    if (!res.ok) {
      const M = { offline: "محتاج نت", closed: "العهدة دي اتقفلت خلاص", changed: "وصلت حركة جديدة دلوقتي. راجع الكشف تاني قبل التصفية", nokey: "لازم مفتاح المدير", clock: "ساعة الجهاز مش مظبوطة", bad_action: "السيرفر لسه متحدّثش للعهد" };
      toast(M[res.error] || "السيرفر رفض: " + res.error, true);
      return null;
    }
    return res.data;
  }
  async function aPull(silent) {
    $("aoInfo").textContent = "⏳ بينزّل من السيرفر…";
    const d = await call("ohda_pull", {});
    if (d) { setA(d); if (!silent) toast("✅ العهد اتحدّثت"); }
    $("aoInfo").textContent = aState().at ? `آخر تحديث: ${new Date(aState().at).toLocaleString("ar-EG", { day: "numeric", month: "numeric", hour: "numeric", minute: "2-digit" })}` : "";
    renderAdmin();
  }
  const cyclesOf = (sid) => aState().cycles.filter((c) => c.sid === sid).sort((a, b) => a.no - b.no);
  const movesOf = (sid) => aState().moves.filter((m) => m.sid === sid);
  // سطور لسه متنقلتش للدفتر (مصروفات + تمويل صاحب الشركة) في عهدة معيّنة أو كل عهد المشرف
  const notExported = (sid, no) => movesOf(sid).filter((m) => (no == null || m.no === no) && !m.exported && !m.deleted && !m.rejected && (m.kind === "out" || m.src === "own"));
  const expLine = (sid, no) => { const n = notExported(sid, no).length; return n ? `<span class="oh-tag wait">📒 ${n} سطر لسه متنقلش للدفتر</span>` : `<span class="oh-tag ok">📒 كله اتنقل للدفتر</span>`; };
  function alertsOf(cfg) {
    const out = [], cs = cyclesOf(cfg.sid), open = cs.find((c) => !c.closed_at), ms = movesOf(cfg.sid);
    if (open) {
      const s = statement(open, ms, true);
      const age = daysSince(open.opened);
      if (age >= 15) out.push(`⏰ العهدة رقم ${open.no} مفتوحة من ${age} يوم من غير تصفية`);
      if (s.left < 0) out.push(`🔴 الباقي بالسالب (${money(s.left)}): صرف أكتر من اللي معاه`);
    }
    for (const m of ms) if (m.src !== "sup" && m.kind === "in" && !m.match_id && !m.deleted && !m.rejected && daysSince(m.date) > 3 && cs.some((c) => c.no === m.no && !c.closed_at))
      out.push(`💵 ${m.src === "own" ? "صاحب الشركة سلّمه" : "سلّمته"} ${money(m.amount)} يوم ${dd(m.date)} ولسه مسجّلش إنه استلمها (أو سجّل مبلغ مختلف)`);
    return out;
  }
  function renderAdmin() {
    const S_ = aState();
    const cfgs = S_.cfgs.slice().sort((a, b) => supName(a.sid).localeCompare(supName(b.sid), "ar"));
    if (aSel && !cfgs.some((c) => c.sid === aSel)) aSel = null;
    const sc = expScope(S_);
    const pendExp = S_.moves.filter((m) => sc.mine(m) && (m.kind === "out" && counted(m) || m.src === "own" && !m.deleted && !m.rejected) && !m.exported).length + (S_.owner || []).filter((m) => sc.ownMine(m) && !m.deleted && !m.exported).length;
    $("aoExport").textContent = `📒 تصدير للدفتر${aSel ? ` — ${supName(aSel)} بس` : " — كل المشرفين"}${pendExp ? ` (${pendExp} سطر جديد)` : ""}`;
    if (!aSel) {
      $("aoBody").innerHTML = (cfgs.map((cfg) => {
        const cs = cyclesOf(cfg.sid), cy = cs.find((c) => !c.closed_at) || cs[cs.length - 1];
        const s = cy ? statement(cy, movesOf(cfg.sid), true) : null, al = alertsOf(cfg);
        return `<button type="button" class="oh-sup" data-sid="${esc(cfg.sid)}">
          <div class="oh-title"><b>${esc(supName(cfg.sid))} <small class="sup-id">${esc(cfg.sid)}</small></b>${cfg.enabled ? "" : `<span class="oh-badge closed">موقوفة</span>`}</div>
          <small>${esc(cfg.acct)}${cy ? ` • عهدة رقم ${cy.no} ${cy.closed_at ? "مقفولة (مستني يفتح الجديدة)" : `مفتوحة من ${fmtDate(cy.opened)} (${daysSince(cy.opened)} يوم)`}` : ""}</small>
          ${s ? `<div class="oh-mini"><span>استلم <b>${money(s.tin)}</b></span><span>صرف <b>${money(s.tout + s.tret)}</b></span><span class="${s.left < 0 ? "neg" : ""}">الباقي <b>${money(s.left)}</b></span></div><div>${expLine(cfg.sid)}</div>` : ""}
          ${al.length ? `<div class="oh-al">${al.map(esc).join("<br>")}</div>` : ""}
        </button>`;
      }).join("") || `<p class="empty">لسه مفيش مشرف عنده عهدة. ضيف من "⚙ إعداد العهد" اللي تحت.</p>`) + cfgFormHTML();
      return;
    }
    const cfg = cfgs.find((c) => c.sid === aSel), cs = cyclesOf(aSel);
    const cy = cs.find((c) => c.no === aNo) || cs.find((c) => !c.closed_at) || cs[cs.length - 1];
    if (!cy) { $("aoBody").innerHTML = `<button type="button" class="btn btn-ghost btn-block" id="aoBack">→ كل العهد</button><p class="empty">مفيش عهد لسه.</p>`; return; }
    aNo = cy.no;
    const s = statement(cy, movesOf(aSel), true), open = !cy.closed_at, al = alertsOf(cfg);
    $("aoBody").innerHTML = `
      <button type="button" class="btn btn-ghost btn-block" id="aoBack">→ كل العهد</button>
      <div class="card oh-head">
        <div class="oh-title"><b>${esc(supName(aSel))} • ${esc(cfg.acct)}</b><span class="oh-badge ${open ? "open" : "closed"}">${open ? "مفتوحة" : "🔒 مقفولة"}</span></div>
        <select id="aoCycle">${cs.slice().reverse().map((c) => `<option value="${c.no}" ${c.no === cy.no ? "selected" : ""}>${esc(cycleLabel(c))}</option>`).join("")}</select>
        ${sumHTML(s)}
        ${al.length ? `<div class="oh-al">${al.map(esc).join("<br>")}</div>` : ""}
        <div class="oh-status">${cy.closed_at ? `<span class="oh-tag ok">🧾 اتصفّت ${fmtDate(cy.closed_at.slice(0, 10))}</span>` : `<span class="oh-tag wait">🧾 لسه متصفّتش</span>`} ${expLine(aSel, cy.no)}</div>
        ${cy.closed_at ? `<p class="oh-note">✅ اتصفّت يوم ${fmtDate(cy.closed_at.slice(0, 10))} • الباقي اللي اترحّل: <b>${money(cy.closing)}</b></p>` : ""}
      </div>
      <div class="card">
        <h2 class="card-title">كشف الحساب <small class="opt">${s.rows.length} حركة</small></h2>
        ${tableHTML(s, { admin: true, actions: (m) => [
          m.photo ? `<button type="button" class="oh-ib" data-ph="${esc(m.id)}" title="صورة الإيصال">📷</button>` : "",
          open && m.src === "sup" ? (m.rejected ? `<button type="button" class="oh-ib" data-unrej="${esc(m.id)}" title="إلغاء الرفض">↩</button>` : `<button type="button" class="oh-ib" data-rej="${esc(m.id)}" title="رفض">❌</button>`) : "",
          open && m.src === "adm" ? `<button type="button" class="oh-ib" data-adel="${esc(m.id)}" title="مسح التسليم">🗑</button>` : ""].join("") })}
        <p class="hint">❌ رفض = الحركة متتحسبش والسبب يوصل للمشرف (يقدر يعدّلها) • 📷 صورة الإيصال • التسليم اللي سجّلته بيتطابق لوحده مع استلام المشرف بنفس المبلغ.</p>
      </div>
      <button type="button" class="btn btn-ghost btn-block" id="aoShare">📤 كشف العهدة صورة</button>
      ${open ? `<div class="row2"><button type="button" class="btn btn-ghost" id="aoGive">💵 تسليم عهدة</button><button type="button" class="btn btn-primary" id="aoClose">🧾 تصفية وقفل العهدة رقم ${cy.no}</button></div>` : ""}`;
  }
  function cfgFormHTML() {
    const list = A().sups();
    if (!list.length) return "";
    return `<details class="card oh-cfg"><summary>⚙ إعداد العهد (مين عنده عهدة)</summary>
      <label class="field"><span>المشرف</span><select id="aoCSup">${list.map((s) => `<option value="${esc(s.supId)}">${esc(s.name)} (${esc(s.supId)})</option>`).join("")}</select></label>
      <label class="field"><span>اسم حساب العهدة في الدفتر</span><input type="text" id="aoCAcct" list="aoCAccts" placeholder="مثلاً: عهدة إسكندر"><datalist id="aoCAccts">${OHDA_ACCTS.map((x) => `<option>${esc(x)}</option>`).join("")}</datalist></label>
      <div class="row2"><label class="field"><span>رصيد افتتاحي (معاه قبل أول عهدة)</span><input type="number" id="aoCOpen" inputmode="decimal" step="0.01" value="0"></label>
      <label class="field"><span>تاريخ أول عهدة</span><input type="date" id="aoCStart"></label></div>
      <label class="chk"><input type="checkbox" id="aoCOn" checked> العهدة شغالة (تظهر عند المشرف)</label>
      <button type="button" class="btn btn-primary btn-block" id="aoCSave">حفظ</button>
      <p class="hint">⚠ اسم الحساب لازم يبقى نفس اسمه في دفتر الحركة بالحرف (اختار من القايمة). الرصيد الافتتاحي = اللي معاه من العهد القديمة بعد ما تقفلها بطريقتك، وبيبقى "المرحّل" في عهدة رقم 1. بيتعدّل طول ما العهدة رقم 1 مفتوحة. المشرف بيشوف عهدته أول ما موبايله يتصل بالنت.</p></details>`;
  }
  function fillCfgForm() {
    const sid = $("aoCSup")?.value; if (!sid) return;
    const c = aState().cfgs.find((x) => x.sid === sid);
    // الاسم المقترح: اللقب اللي بين القوسين لو موجود (محمد السيد (اسكندر) ← عهدة اسكندر)، وإلا أول اسم
    const nm = supName(sid), nick = (nm.match(/\(([^)]+)\)/) || [])[1];
    $("aoCAcct").value = c?.acct || "عهدة " + (nick || nm.replace(/^(م\.|م\/|أ\/|ا\/|م\s)\s*/, "").split(" ")[0] || "").trim();
    $("aoCOpen").value = c ? c.opening : 0;
    const c1 = cyclesOf(sid).find((y) => y.no === 1);
    $("aoCStart").value = c1?.opened || todayISO(); $("aoCStart").disabled = !!c1;
    $("aoCOn").checked = c ? c.enabled : true;
  }
  $("aoBody").addEventListener("toggle", (e) => { if (e.target.classList?.contains("oh-cfg") && e.target.open) fillCfgForm(); }, true);
  $("aoBody").addEventListener("change", (e) => {
    if (e.target.id === "aoCSup") fillCfgForm();
    if (e.target.id === "aoCycle") { aNo = +e.target.value; renderAdmin(); }
  });
  $("aoBody").addEventListener("click", async (e) => {
    A().touch();
    const t = e.target;
    const sup = t.closest(".oh-sup"); if (sup) { aSel = sup.dataset.sid; aNo = null; renderAdmin(); window.scrollTo(0, 0); return; }
    if (t.id === "aoBack") { aSel = null; renderAdmin(); return; }
    if (t.id === "aoCSave") {
      const acct = D.norm($("aoCAcct").value); if (!acct) { toast("اكتب اسم حساب العهدة", true); return; }
      const sid = $("aoCSup").value;
      if (!(await A().verifyOwner("تأكيد إعداد العهدة"))) return;
      const d = await call("ohda_cfg", { sid, acct, opening: $("aoCOpen").value || 0, start: $("aoCStart").value, enabled: $("aoCOn").checked });
      if (d) { const all = aState(); setA({ cfgs: [...all.cfgs.filter((c) => c.sid !== sid), ...d.cfgs], cycles: [...all.cycles.filter((c) => c.sid !== sid), ...d.cycles], moves: [...all.moves.filter((m) => m.sid !== sid), ...d.moves] }); toast("✅ اتحفظ"); renderAdmin(); }
      return;
    }
    const ph = t.closest("[data-ph]"); if (ph) { const d = await call("ohda_photo", { sid: aSel, id: ph.dataset.ph }); if (d) showPhoto(d.data); return; }
    const one = async (a, x, msg) => { const d = await call(a, { sid: aSel, ...x }); if (d) { mergeSid(d); toast(msg); } };
    const rej = t.closest("[data-rej]");
    if (rej) { const why = prompt("سبب الرفض (هيوصل للمشرف):", "مبلغ مش مظبوط / ناقص إيصال"); if (why === null) return; await one("ohda_reject", { id: rej.dataset.rej, reason: why || "مرفوض" }, "❌ اترفضت"); return; }
    const un = t.closest("[data-unrej]"); if (un) { await one("ohda_reject", { id: un.dataset.unrej, reason: null }, "↩ الرفض اتلغى"); return; }
    const ad = t.closest("[data-adel]"); if (ad) { if (!confirm("تمسح التسليم ده؟")) return; await one("ohda_admdel", { id: ad.dataset.adel }, "🗑 اتمسح"); return; }
    if (t.id === "aoShare") { const cfg = aState().cfgs.find((c) => c.sid === aSel), cy = cyclesOf(aSel).find((c) => c.no === aNo); shareStatement(cfg.acct, supName(aSel), cy, statement(cy, movesOf(aSel), false)); return; }
    if (t.id === "aoGive") { $("aoGDate").value = todayISO(); $("aoGAmt").value = ""; $("aoGNote").value = ""; $("aoGPay").innerHTML = opts(PAYS, "نقدي"); $("aoGDlg").showModal(); return; }
    if (t.id === "aoClose") {
      const cy = cyclesOf(aSel).find((c) => c.no === aNo), s = statement(cy, movesOf(aSel), true);
      const ne = notExported(aSel, cy.no).length;
      if (ne && !confirm(`⚠ فيه ${ne} سطر في العهدة دي لسه متنقلش للدفتر.\nالأحسن تصدّرهم وتلزقهم الأول (📒 تصدير للدفتر) وبعدين تصفّي.\n\nتصفّي دلوقتي برضو؟ (السطور هتفضل تطلع في التصدير لحد ما تنقلها)`)) return;
      if (!confirm(`🧾 تصفية وقفل ${supName(aSel)} — عهدة رقم ${cy.no}\n\nمرحّل: ${money(s.carried)}\nاستلم: ${money(s.tin)}\nصرف: ${money(s.tout)}${s.tret ? `\nرجّع: ${money(s.tret)}` : ""}\nالباقي اللي هيترحّل: ${money(s.left)}\n\nبعد القفل محدش يقدر يعدّل فيها، والمشرف هيفتح عهدة رقم ${cy.no + 1}. تكمل؟`)) return;
      if (!(await A().verifyOwner("تأكيد تصفية العهدة"))) return;
      await one("ohda_close", { no: cy.no, expect: s.left }, `✅ العهدة رقم ${cy.no} اتقفلت • ${money(s.left)} هيترحّل`);
    }
  });
  function mergeSid(d) {
    const all = aState(), sid = aSel;
    setA({ cfgs: [...all.cfgs.filter((c) => c.sid !== sid), ...d.cfgs], cycles: [...all.cycles.filter((c) => c.sid !== sid), ...d.cycles], moves: [...all.moves.filter((m) => m.sid !== sid), ...d.moves] });
    renderAdmin();
  }
  $("aoGCancel").addEventListener("click", () => $("aoGDlg").close());
  $("aoGForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const amount = r2(parseFloat(String($("aoGAmt").value).replace(/,/g, "")));
    if (!(amount > 0)) { toast("اكتب المبلغ", true); return; }
    const d = await call("ohda_give", { sid: aSel, id: newId(), date: $("aoGDate").value, amount, pay: $("aoGPay").value, note: D.norm($("aoGNote").value) });
    if (d) { $("aoGDlg").close(); mergeSid(d); toast(`💵 اتسجّل تسليم ${money(amount)} — لو المشرف سجّل نفس المبلغ مش هيتحسب مرتين`); }
  });

  // نطاق التصدير: لو فاتح مشرف معيّن ← عهدته بس (وتمويل صاحب الشركة لحساب عهدته). من القايمة ← كل المشرفين
  function expScope(S_) {
    const only = aSel, acct = only ? S_.cfgs.find((c) => c.sid === only)?.acct : null;
    return { only, mine: (m) => !only || m.sid === only, ownMine: (m) => !only || (!!acct && m.acct === acct) };
  }
  /* تصدير للدفتر: نفس أعمدة شيت المصروفات (B..M) علشان تتلزق في "دفتر الحركة" */
  async function exportLedger() {
    const X = window.XLSX; if (!X) { toast("مكتبة الإكسيل لسه بتحمّل", true); return; }
    const S_0 = aState(), sc = expScope(S_0), cfg = new Map(S_0.cfgs.map((c) => [c.sid, c]));
    const S_ = { ...S_0, moves: S_0.moves.filter(sc.mine), cycles: S_0.cycles.filter(sc.mine), owner: (S_0.owner || []).filter(sc.ownMine) };
    const who = sc.only ? supName(sc.only) : "كل المشرفين";
    const asDate = (iso) => { const [y, m, d] = iso.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)); };
    const fresh = S_.moves.filter((m) => m.kind === "out" && counted(m) && !m.exported).sort((a, b) => a.sid.localeCompare(b.sid) || sortMoves(a, b));
    const wb = X.utils.book_new();
    const add = (aoa, name, cols) => { const ws = X.utils.aoa_to_sheet(aoa, { cellDates: true, dateNF: "dd/mm/yyyy" }); ws["!cols"] = cols.map((w) => ({ wch: w })); X.utils.book_append_sheet(wb, ws, name); };
    const head = ["م", "التاريخ", "نوع الحركة", "من حساب", "على حساب (اختياري)", "المبلغ", "الموقع", "البند", "الالتزام", "البيان (اتصرف في إيه)", "العهدة المرقمة", "طريقة الدفع", "رقم الإيصال / الفاتورة", "", "المشرف", "رقم العهدة في التطبيق"];
    const bayan = (m) => (m.wname && !(m.note || "").includes(m.wname) ? `سلفة ${m.wname} (${m.wcode || ""})${m.note && m.note !== "سلفة" ? " - " + m.note : ""}` : m.wname && m.wcode && !(m.note || "").includes(m.wcode) ? `${m.note} (${m.wcode})` : m.note || "");
    const row = (m, i) => [i + 1, asDate(m.date), "مصروف", cfg.get(m.sid)?.acct || "", m.acct || "", +m.amount, m.site || "", m.item || "", "", bayan(m), "", m.pay || "", m.rcpt || "", "", supName(m.sid), m.no];
    // 💼 تمويل صاحب الشركة (لعهد المشرفين أو لأي حساب) = سطور "تمويل" من حساب "م احمد فتحي"
    const OWN = "م احمد فتحي";
    const ownFresh = [...S_.moves.filter((m) => m.src === "own" && !m.deleted && !m.rejected && !m.exported).map((m) => ({ key: [m.sid, m.id], date: m.date, to: cfg.get(m.sid)?.acct || "", amount: m.amount, pay: m.pay, note: m.note || "تمويل عهدة" })),
      ...(S_.owner || []).filter((m) => !m.deleted && !m.exported).map((m) => ({ key: ["__own", m.id], date: m.date, to: m.acct, amount: m.amount, pay: m.pay, note: m.note || "" }))].sort((a, b) => a.date.localeCompare(b.date));
    const ownRows = ownFresh.map((m, i) => [fresh.length + i + 1, asDate(m.date), "تمويل", OWN, m.to, +m.amount, "", "", "", m.note, "", m.pay || "", "", "", "صاحب الشركة", ""]);
    add([head, ...fresh.map(row), ...ownRows], "للدفتر", [5, 12, 10, 18, 20, 11, 16, 18, 10, 36, 12, 12, 14, 2, 18, 12]);
    const allOut = S_.moves.filter((m) => m.kind === "out" && counted(m)).sort((a, b) => a.sid.localeCompare(b.sid) || sortMoves(a, b));
    add([[...head, "اتنقل للدفتر؟"], ...allOut.map((m, i) => [...row(m, i), m.exported ? "✓ " + m.exported : ""])], "كل المصروفات", [5, 12, 10, 18, 20, 11, 16, 18, 10, 36, 12, 12, 14, 2, 18, 12, 16]);
    const ins = S_.moves.filter((m) => m.kind === "in" && !m.deleted).sort((a, b) => a.sid.localeCompare(b.sid) || sortMoves(a, b));
    add([["المستلم (للمتابعة بس — متنقلوش للدفتر)"], ["التاريخ", "المشرف", "حساب العهدة", "النوع", "سجّلها", "المبلغ", "من مين / ملاحظة", "طريقة الدفع", "رقم العهدة", "الحالة"],
      ...ins.map((m) => [asDate(m.date), supName(m.sid), cfg.get(m.sid)?.acct || "", m.kind === "in" ? "استلام" : "رجّع فلوس", m.src === "own" ? "صاحب الشركة" : m.src === "adm" ? "المدير" : "المشرف", +m.amount, m.note || "", m.pay || "", m.no,
        m.rejected ? "مرفوض: " + m.rejected : m.src !== "sup" && m.match_id ? "مطابق (اتحسب مرة واحدة)" : m.match_id ? "مطابق مع التسليم" : ""])], "المستلم", [12, 18, 18, 10, 9, 11, 26, 12, 10, 24]);
    const sum = [["كشف العهد"], ["المشرف", "حساب العهدة", "رقم العهدة", "اتفتحت", "مرحّل", "استلم", "صرف", "رجّع", "الباقي", "الحالة"]];
    for (const c of S_.cycles.slice().sort((a, b) => a.sid.localeCompare(b.sid) || a.no - b.no)) {
      const s = statement(c, S_.moves.filter((m) => m.sid === c.sid), true);
      sum.push([supName(c.sid), cfg.get(c.sid)?.acct || "", c.no, asDate(c.opened), s.carried, s.tin, s.tout, s.tret, s.left, c.closed_at ? "مقفولة " + fmtDate(c.closed_at.slice(0, 10)) : "مفتوحة"]);
    }
    add(sum, "كشف العهد", [18, 18, 10, 12, 11, 11, 11, 11, 11, 18]);
    wb.Workbook = { Views: [{ RTL: true }] };
    const file = new File([X.write(wb, { type: "array", bookType: "xlsx", cellDates: true })], `DSS_Ohda_Ledger_${sc.only ? String(sc.only).replace(/[^\w-]/g, "") + "_" : ""}${todayISO()}.xlsx`, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const res = await D.shareFile(file, `العهد للدفتر (${who}) - ${fresh.length + ownFresh.length} سطر جديد`);
    if (res === "unsupported" || res === "retry") await D.saveFile(file);
    if (res === "cancelled" || !(fresh.length + ownFresh.length)) return;
    if (!confirm(`${who}:\nلزقت الـ ${fresh.length + ownFresh.length} سطر في دفتر الحركة؟\nلو "موافق" هتتعلّم إنها اتنقلت، ومش هتطلع في "للدفتر" تاني (زي ✓ في عمود "اتنقل؟").`)) return;
    const now = new Date(), p2 = (n) => String(n).padStart(2, "0");
    const batch = `${now.getFullYear()}${p2(now.getMonth() + 1)}${p2(now.getDate())}-${p2(now.getHours())}${p2(now.getMinutes())}`;
    const d = await call("ohda_mark", { items: [...fresh.map((m) => [m.sid, m.id]), ...ownFresh.map((m) => m.key)], batch });
    if (d) { await aPull(true); toast(`📒 ${fresh.length + ownFresh.length} سطر اتعلّموا إنهم اتنقلوا للدفتر (${who})`); }
  }
  $("aoExport").addEventListener("click", () => exportLedger().catch((e) => { console.error(e); toast("حصلت مشكلة في ملف الإكسيل", true); }));
  $("aoSync").addEventListener("click", () => aPull(false));

  async function openAdminOhda() {
    if (!A().sessionOk()) { D.go("#admin", true); return; }
    A().touch();
    D.show("aohda", "💰 العهد");
    renderAdmin(); aPull(true);
  }

  $("goOhda").addEventListener("click", () => D.go("#ohda"));
  $("goAOhda").addEventListener("click", () => D.go("#aohda"));
  window.DSSOhda = {
    route(h) {
      if (h === "ohda") { openSup(); return true; }
      if (h === "aohda") { openAdminOhda(); return true; }
      return false;
    },
    home() { renderHomeCard(); supSync(false); },
    statement, showPhoto, tableHTML, sumHTML, money, cycleLabel, counted, PAYS, // للاختبار + صورة تقرير الحضور في لوحة المدير
  };
})();
