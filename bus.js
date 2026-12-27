/* DSS - "🚌 الأتوبيس" (2.7): مسؤول الأتوبيس بيسجل رحلات الذهاب والعودة لكل موقع كل يوم (زي ورقة «متابعة الاتوبيس»)
   - بتطلع للسيرفر زي تقرير الحضور (نوعه bus ومن غير عمال) وبتوصل صفحة الأتوبيس في البرنامج لوحدها
   - بيتقفل زي وردية الليل (الساعة 12 الضهر اليوم اللي بعده)، وبعدها الفتح من الإدارة
   - مفيش أي فلوس هنا: عدد رحلات بس */
(() => {
  "use strict";
  const D = window.DSS, $ = (id) => document.getElementById(id);
  const { esc, fmtDate, todayISO, dayNameOf } = D;
  const BUS_SITES = ["بلايا غزالة", "بلايا راس الحكمة"];   // المواقع اللي الأتوبيس بيروحها (لو المشرف عليها)
  const pad = (n) => String(n).padStart(2, "0");
  const addDays = (iso, n) => { const d = D.parseISO(iso); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  let day = null;
  const sitesOf = (p) => { const s = (p.sites || []).filter((x) => BUS_SITES.includes(x)); return s.length ? s : p.sites || []; };
  const repOf = (date, site) => D.reports[D.reportId({ date, project: site, type: "bus" })];
  // اليوم اللي عدّى ميعاده بيتقفل من أول ضغطة (كان بياخد «ذهاب» ويقفل قبل «عودة»)، إلا لو الإدارة فتحته
  const lockedOn = (p, date, site) => D.isLocked(repOf(date, site) || { supId: p.supId, date, project: site, type: "bus" });

  function render() {
    const p = D.getProfile(), sites = sitesOf(p), today = todayISO();
    const rows = sites.map((site) => {
      const r = repOf(day, site), b = r?.bus || { go: 0, ret: 0 }, lk = lockedOn(p, day, site);
      const step = (k) => `<div class="bus-step" data-k="${k}"><button type="button" class="btn btn-ghost" data-d="-1" ${lk ? "disabled" : ""}>−</button><b>${b[k] || 0}</b><button type="button" class="btn btn-ghost" data-d="1" ${lk ? "disabled" : ""}>＋</button></div>`;
      const st = !r && !lk ? "" : lk ? "🔒 اتقفل — للتعديل اطلب فتح من الإدارة" : r.srvLocked ? "⚠ السيرفر رفضه" : (r.syncedUpd || 0) >= (r.updatedAt || 0) ? "✅ وصل للإدارة" : "⏳ مستني نت";
      return `<div class="card bus-site" data-site="${esc(site)}"><b class="bus-name">${esc(site)}</b>
        <div class="bus-row"><span>ذهاب</span>${step("go")}</div><div class="bus-row"><span>عودة</span>${step("ret")}</div>
        <input type="text" class="bus-note" placeholder="ملاحظة (اختياري)" value="${esc(r?.note || "")}" ${lk ? "disabled" : ""}>
        ${st ? `<small class="bus-st">${st}</small>` : ""}</div>`;
    }).join("");
    const last = Object.values(D.reports).filter((r) => D.typeOf(r) === "bus" && r.supId === p.supId).sort((a, b) => b.date.localeCompare(a.date) || a.project.localeCompare(b.project, "ar")).slice(0, 20);
    $("busBody").innerHTML = `
      <div class="card bus-day"><button type="button" class="btn btn-ghost" id="busPrev">→ اليوم اللي قبله</button><b>${dayNameOf(day)} ${fmtDate(day)}</b>
        ${day < today ? `<button type="button" class="btn btn-ghost" id="busNext">اللي بعده ←</button>` : ""}</div>
      <p class="hint">لكل موقع: عدد رحلات الذهاب والعودة النهارده (رحلة الصبح = ذهاب، رحلة الرجوع = عودة). بيتحفظ ويتبعت لوحده.</p>
      ${rows || `<p class="empty">مفيش مواقع متسجلة ليك.</p>`}
      ${last.length ? `<h3 class="sub-h">آخر الأيام</h3><table class="sm bus-t"><tr><th>اليوم</th><th>الموقع</th><th>ذهاب</th><th>عودة</th></tr>
        ${last.map((r) => `<tr data-day="${r.date}"><td>${+r.date.slice(8)}/${+r.date.slice(5, 7)} <small>${dayNameOf(r.date)}</small></td><td>${esc(r.project)}</td><td>${r.bus?.go || 0}</td><td>${r.bus?.ret || 0}</td></tr>`).join("")}</table>` : ""}`;
  }

  function save(site, patch) {
    const p = D.getProfile(), id = D.reportId({ date: day, project: site, type: "bus" }), old = D.reports[id];
    if (lockedOn(p, day, site)) { D.toast("اليوم ده اتقفل — اطلب فتح من الإدارة", true); return; }
    const r = old || { date: day, project: site, type: "bus", people: [], bus: { go: 0, ret: 0 }, createdAt: Date.now() };
    Object.assign(r, patch, { supId: p.supId, supervisor: p.name, dept: p.dept, dev: D.deviceId(), updatedAt: Date.now(), sentAt: Date.now() });
    if (!r.bus.go && !r.bus.ret && !r.note && !old?.syncedUpd) delete D.reports[id];   // لسه ماوصلش ومفيش رحلات: يتشال
    else D.reports[id] = r;
    D.saveReports(); D.syncSoon(); render();
  }

  $("busBody").addEventListener("click", (e) => {
    if (e.target.id === "busPrev") { day = addDays(day, -1); render(); return; }
    if (e.target.id === "busNext") { day = addDays(day, 1); render(); return; }
    const tr = e.target.closest("tr[data-day]"); if (tr) { day = tr.dataset.day; render(); window.scrollTo(0, 0); return; }
    const b = e.target.closest(".bus-step button"); if (!b) return;
    const card = b.closest(".bus-site"), k = b.closest(".bus-step").dataset.k, site = card.dataset.site;
    const cur = repOf(day, site)?.bus || { go: 0, ret: 0 };
    const v = Math.max(0, Math.min(4, (cur[k] || 0) + +b.dataset.d));
    save(site, { bus: { ...cur, [k]: v }, note: card.querySelector(".bus-note").value.trim() });
  });
  $("busBody").addEventListener("change", (e) => {
    if (!e.target.classList.contains("bus-note")) return;
    const card = e.target.closest(".bus-site"), site = card.dataset.site;
    save(site, { bus: repOf(day, site)?.bus || { go: 0, ret: 0 }, note: e.target.value.trim() });
  });
  $("goBus").addEventListener("click", () => D.go("#bus"));
  window.DSSBus = {
    route(h) { if (h !== "bus") return false; const p = D.getProfile(); if (!p?.bus) { D.go("#home", true); return true; } day = todayISO(); D.show("bus", "🚌 رحلات الأتوبيس"); render(); return true; },
    home() { const p = D.getProfile(), on = !!(p && p.signed && p.bus); $("goBus").hidden = !on; if (!on && !$("scr-bus").hidden) D.go("#home", true); },
    refresh() { if (!$("scr-bus").hidden && day) render(); },   // بعد المزامنة: «✅ وصل للإدارة»
  };
  window.DSSBus.home();
})();
