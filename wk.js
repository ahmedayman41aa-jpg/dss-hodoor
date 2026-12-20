/* DSS - "👷 عمالي في المدة" (2.4): كارت العامل بتاع المشرف — لعماله هو ولمواقعه هو، وأيام بس (من غير أي فلوس) */
(() => {
  "use strict";
  const D = window.DSS, $ = (id) => document.getElementById(id);
  const { esc, fmtDate, todayISO, dayNameOf } = D;
  const pad = (n) => String(n).padStart(2, "0");
  const iso = (y, m0, d) => { const t = new Date(y, m0, d); return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`; };
  const num = (v) => { const n = parseFloat(String(v ?? "").replace(",", ".")); return isFinite(n) && n > 0 ? n : 0; };
  const f2 = (n) => String(Math.round(n * 100) / 100);
  // نفس مدد السراكي: لحد 20/12/2026 من 6 لـ 20 ومن 21 لـ 5 الشهر اللي بعده، والثانية ديسمبر 21–31/12/2026،
  // ومن 1/1/2027 من 1 لـ 15 ومن 16 لآخر الشهر (قرار أحمد 20/12/2026)
  function periodOf(d0) {
    const [y, m, d] = d0.split("-").map(Number);
    if (d0 >= "2027-01-01") return d <= 15 ? { start: iso(y, m - 1, 1), end: iso(y, m - 1, 15) } : { start: iso(y, m - 1, 16), end: iso(y, m, 0) };
    if (d0 >= "2026-12-21") return { start: "2026-12-21", end: "2026-12-31" };
    if (d >= 6 && d <= 20) return { start: iso(y, m - 1, 6), end: iso(y, m - 1, 20) };
    if (d >= 21) return { start: iso(y, m - 1, 21), end: iso(y, m, 5) };
    return periodOf(iso(y, m - 2, 21));
  }
  const prevPeriod = (p) => periodOf(iso(+p.start.slice(0, 4), +p.start.slice(5, 7) - 1, +p.start.slice(8) - 1));
  let per = null, open = "";
  function data() {
    const pf = D.getProfile();
    const reps = Object.values(D.reports).filter((r) => r.supId === pf?.supId && r.date >= per.start && r.date <= per.end);
    const W = new Map();
    for (const r of reps) {
      const t = D.typeOf(r);
      for (const p of r.people || []) {
        const k = p.code || "N:" + p.name;
        if (!W.has(k)) W.set(k, { k, name: p.name, code: p.code, days: {}, ot: 0, ded: 0, lines: [] });
        const w = W.get(k);
        if (t !== "ot") { const dd = w.days[r.date] || (w.days[r.date] = {}); dd[t] = p.half ? 0.5 : 1; }
        w.ot += num(p.ot); w.ded += t !== "ot" ? num(p.ded) : 0;
        w.lines.push({ r, p, t });
      }
    }
    return [...W.values()].map((w) => ({ ...w, n: Object.values(w.days).reduce((a, d) => a + Math.min(2, Object.values(d).reduce((x, y) => x + y, 0)), 0) }))
      .sort((a, b) => a.name.localeCompare(b.name, "ar"));
  }
  function render() {
    const list = data();
    $("wkBody").innerHTML = `
      <div class="card wk-per"><button type="button" class="btn btn-ghost" id="wkPrev">→ المدة اللي قبلها</button><b>من ${fmtDate(per.start)} لـ ${fmtDate(per.end)}</b>
        ${per.start !== periodOf(todayISO()).start ? `<button type="button" class="btn btn-ghost" id="wkNow">المدة الحالية</button>` : ""}</div>
      ${list.length ? list.map((w) => `<div class="card wk-row" data-k="${esc(w.k)}"><div class="wk-h"><b>${esc(w.name)} <small>${esc(w.code || "جديد")}</small></b>
          <span>${f2(w.n)} يوم${w.ot ? ` • ${f2(w.ot)} س سهر` : ""}${w.ded ? ` • <i class="dedv">خصم ${f2(w.ded)}</i>` : ""}</span></div>
        ${open === w.k ? `<table class="sm wk-t">${w.lines.sort((a, b) => a.r.date.localeCompare(b.r.date)).map(({ r, p, t }) => `<tr><td>${+r.date.slice(8)}/${+r.date.slice(5, 7)} <small>${dayNameOf(r.date)}</small></td>
          <td>${D.TYPES[t].tab}${num(p.ot) ? ` ${f2(num(p.ot))} س` : ""}${p.half ? " • ½" : ""}${p.ded ? ` • <i class="dedv">خصم ${f2(num(p.ded))}</i>` : ""}</td><td>${esc(r.project)}</td></tr>`).join("")}</table>` : ""}</div>`).join("")
      : `<p class="empty">مفيش حضور متسجل في المدة دي.</p>`}
      <p class="hint">ده عدد الأيام اللي إنت سجّلتها من الموبايل ده. لو فيه خلاف مع عامل، دوس على اسمه تشوف أيامه يوم بيوم.</p>`;
  }
  $("wkBody").addEventListener("click", (e) => {
    if (e.target.id === "wkPrev") { per = prevPeriod(per); open = ""; render(); return; }
    if (e.target.id === "wkNow") { per = periodOf(todayISO()); open = ""; render(); return; }
    const r = e.target.closest(".wk-row"); if (r) { open = open === r.dataset.k ? "" : r.dataset.k; render(); }
  });
  $("goWk").addEventListener("click", () => D.go("#mywk"));
  window.DSSWk = {
    route(h) { if (h !== "mywk") return false; per = periodOf(todayISO()); open = ""; D.show("mywk", "👷 عمالي في المدة"); render(); return true; },
    home() { const p = D.getProfile(); $("goWk").hidden = !(p && p.signed) || !!p.ohdaOnly; },
  };
})();
