// صفحة «حسابات النظام» (للمدير فقط): أربع قوائم، كل قائمة في تبويب. لا تُخزَّن كلمات المرور.
import { icon } from "./icons.js";
import { Lists } from "./api.js";

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const collator = new Intl.Collator("ar", { numeric: true, sensitivity: "base" });
const nz = (v) => String(v ?? "").toLowerCase().replace(/[\s_\-:/().]+/g, "");
const PAGE_SIZE = 50;

// تعريف القوائم: k = اسم الحقل، l = عنوان العمود، alt = عناوين بديلة عند الاستيراد، key = حقل المطابقة، filter = حقل الفلترة
const LISTS = {
  doctors: { page: "sys", title: "الأطباء", ic: "users", key: "username", filter: "speciality", filterLabel: "كل التخصصات", search: ["name_ar", "name_en", "username", "speciality"],
    cols: [{ k: "num", l: "ت", alt: ["NUM"], ltr: 1 }, { k: "name_ar", l: "الاسم عربي", alt: ["الاسم"], main: 1 }, { k: "name_en", l: "الاسم بالإنجليزية", alt: ["FullName"], ltr: 1 }, { k: "username", l: "اسم المستخدم", alt: ["User", "username"], ltr: 1 }, { k: "group", l: "المجموعة", alt: ["Groups", "group"], ltr: 1 }, { k: "speciality", l: "التخصص", alt: ["Speciality"] }, { k: "active", l: "الحالة", alt: ["active/off", "active"], badge: 1 }] },
  accounts: { page: "sys", title: "حسابات الموظفين", ic: "shield", key: "username", filter: "section", filterLabel: "كل الأقسام", search: ["name", "username", "group", "note", "section"],
    cols: [{ k: "section", l: "القسم", alt: ["section"] }, { k: "name", l: "الاسم", alt: ["name"], main: 1 }, { k: "username", l: "اسم المستخدم", alt: ["username", "User"], ltr: 1 }, { k: "group", l: "المجموعة", alt: ["group"], ltr: 1 }, { k: "note", l: "ملاحظة", alt: ["note", "ملاحظات"] }] },
  nurses: { page: "sys", title: "التمريض", ic: "fingerprint", key: "code", filter: null, search: ["name", "code"],
    cols: [{ k: "num", l: "ت", alt: ["ت"], ltr: 1 }, { k: "code", l: "رمز مقدم الخدمة", alt: ["رمز مقدم الخدمة", "code"], ltr: 1 }, { k: "name", l: "اسم مقدم الخدمة", alt: ["اسم مقدم الخدمة", "name"], main: 1 }] },
  providers: { page: "sys", title: "مقدمو الخدمة", ic: "server", key: "seq", filter: "type", filterLabel: "كل الأنواع", search: ["name", "nickname", "code", "type"],
    cols: [{ k: "seq", l: "#", alt: ["#"], ltr: 1 }, { k: "code", l: "بروفايدر كود", alt: ["بروفايدر كود", "code"], ltr: 1 }, { k: "name", l: "اسم البروفايدر", alt: ["اسم البروفايدر"], main: 1 }, { k: "nickname", l: "النكنيم", alt: ["النكنيم"] }, { k: "type", l: "نوع البروفايدر", alt: ["نوع البروفايدر", "type"] }] },
  pcs: { page: "net", title: "حاسبات الشركة", ic: "camera", key: "ip", filter: "system", filterLabel: "كل الأنظمة", search: ["location", "name", "serial", "ip", "system", "socket", "note"],
    cols: [{ k: "no", l: "ت", alt: ["Name", "no"], ltr: 1 }, { k: "kind", l: "النوع", alt: ["kind"] }, { k: "location", l: "الموقع", alt: ["Location"], main: 1 }, { k: "ip", l: "IP", alt: ["ip"], ltr: 1 }, { k: "serial", l: "Serial Number", alt: ["Serial Number", "serial"], ltr: 1 }, { k: "system", l: "النظام", alt: ["page", "system"], ltr: 1 }, { k: "socket", l: "Socket No.", alt: ["Socket No.", "socket"], ltr: 1 }, { k: "name", l: "اسم الجهاز", alt: ["name"], ltr: 1 }, { k: "gw", l: "GW", alt: ["GW"], ltr: 1, hide: 1 }, { k: "dns1", l: "DNS1", alt: ["DNS1"], ltr: 1, hide: 1 }, { k: "dns2", l: "DNS2", alt: ["DNS2"], ltr: 1, hide: 1 }, { k: "status", l: "الحالة", alt: ["status", "منصوبة"], badge: 1 }, { k: "note", l: "ملاحظة", alt: ["note"], hide: 1 }] },
  gov_pcs: { page: "net", title: "حاسبات حكومي", ic: "users", key: "ip_new", filter: null, search: ["name", "ip_old", "ip_new", "mac"],
    cols: [{ k: "num", l: "num", alt: ["num"], ltr: 1 }, { k: "name", l: "الاسم", alt: ["name"], main: 1 }, { k: "ip_new", l: "IP الجديد", alt: ["ip-new", "ip_new"], ltr: 1 }, { k: "ip_old", l: "IP القديم", alt: ["ip-old", "ip_old"], ltr: 1 }, { k: "mac", l: "MAC", alt: ["mac"], ltr: 1 }] },
  ips: { page: "net", title: "عناوين IP", ic: "network", key: "ip", filter: "status", filterLabel: "كل الحالات", search: ["ip", "device", "pc_label", "kind"],
    cols: [{ k: "ip", l: "IP", alt: ["ip used in device", "ip"], ltr: 1, main: 1 }, { k: "device", l: "الجهاز / الموقع", alt: ["type device", "device"] }, { k: "pc_label", l: "PC", alt: ["pc_label"], ltr: 1 }, { k: "kind", l: "النوع", alt: ["kind"] }, { k: "status", l: "الحالة", alt: ["status"], badge: 1 }] },
  servers: { page: "net", title: "السيرفرات", ic: "server", key: "name", filter: "section", filterLabel: "كل الأقسام", search: ["name", "ip", "type", "section", "note"],
    cols: [{ k: "section", l: "القسم", alt: ["section"] }, { k: "name", l: "الاسم", alt: ["NAME", "name"], main: 1, ltr: 1 }, { k: "ip", l: "IP", alt: ["ip"], ltr: 1 }, { k: "type", l: "النوع", alt: ["type"] }, { k: "note", l: "ملاحظة", alt: ["note"] }] },
  labdev: { page: "net", title: "أجهزة المختبر والسونار", ic: "history", key: "ip", filter: "dept", filterLabel: "كل الأقسام", search: ["dept", "device", "detail", "system", "ip"],
    cols: [{ k: "dept", l: "القسم", alt: ["dept"] }, { k: "device", l: "الجهاز", alt: ["device"], main: 1, ltr: 1 }, { k: "ip", l: "IP", alt: ["ip"], ltr: 1 }, { k: "detail", l: "تفاصيل", alt: ["detail"] }, { k: "system", l: "النظام", alt: ["system"], ltr: 1 }] },
  fpdev: { page: "net", title: "أجهزة البصمة", ic: "fingerprint", key: "ip", filter: null, search: ["name", "ip", "note"],
    cols: [{ k: "name", l: "الاسم", alt: ["name"], main: 1, ltr: 1 }, { k: "ip", l: "IP", alt: ["ip"], ltr: 1 }, { k: "note", l: "ملاحظة", alt: ["note"] }] },
};
const IGNORED_HEADERS = ["password", "pass", "passwd", "كلمةالمرور", "الباسورد"];

const DEFAULT_TAB = { sys: "doctors", net: "pcs" };
const ls = { page: "sys", tab: "doctors", data: {}, q: "", f: "", sort: { key: null, dir: 1 }, pg: 1, plan: null, sel: new Set(), dup: false };
const cur = () => LISTS[ls.tab];
const rowsOf = () => ls.data[ls.tab] || [];

function toast(msg, type = "ok") {
  const el = document.createElement("div"); el.className = `toast ${type}`; el.textContent = msg;
  $("#toasts").appendChild(el); setTimeout(() => el.remove(), type === "error" ? 6000 : 3000);
}
function closeModal() { $("#modal")?.remove(); document.body.classList.remove("no-scroll"); }
function openModal(html, cls = "") {
  closeModal();
  const m = document.createElement("div"); m.id = "modal"; m.className = "overlay";
  m.innerHTML = `<div class="modal ${cls}" role="dialog" aria-modal="true">${html}</div>`;
  m.addEventListener("mousedown", (e) => { if (e.target === m) closeModal(); });
  document.body.appendChild(m); document.body.classList.add("no-scroll");
  const f = m.querySelector("input:not([type=hidden]):not([type=file]),select,textarea"); if (f) f.focus();
}
const head = (title, ic) => `<div class="modal-head"><h2>${ic ? icon(ic, 22) : ""}${esc(title)}</h2><button class="icon-btn" data-action="close" aria-label="إغلاق">${icon("x")}</button></div>`;
async function guard(fn, btn) {
  if (btn) btn.disabled = true;
  try { return await fn(); } catch (e) { console.error(e); toast(e.message || "حدث خطأ", "error"); } finally { if (btn) btn.disabled = false; }
}

async function ensureLoaded(tab) {
  if (ls.data[tab]) return;
  ls.data[tab] = await Lists.all(tab);
}

const tabsHtml = () => `<div class="tabs" role="tablist">${Object.entries(LISTS).filter(([, d]) => d.page === ls.page).map(([k, d]) => `<button class="tab ${k === ls.tab ? "active" : ""}" role="tab" data-action="ls-tab" data-tab="${k}">${icon(d.ic, 18)}${d.title}${ls.data[k] ? `<span class="tab-n">${ls.data[k].length}</span>` : ""}</button>`).join("")}</div>`;

export async function renderListsView(page = "sys") {
  if (ls.page !== page || cur().page !== page) { ls.page = page; ls.tab = DEFAULT_TAB[page]; ls.q = ""; ls.f = ""; ls.sort = { key: null, dir: 1 }; ls.pg = 1; ls.sel.clear(); ls.dup = false; }
  const view = $("#view");
  view.innerHTML = `${tabsHtml()}<div id="ls-body"><p class="muted">جارٍ التحميل…</p></div>`;
  try { await ensureLoaded(ls.tab); }
  catch (e) { console.error(e); $("#ls-body").innerHTML = `<div class="alert error">تعذّر تحميل البيانات: ${esc(e.message)}<br>تأكد أنك نفّذتَ ملف lists.sql في Supabase.</div>`; return; }
  view.innerHTML = `${tabsHtml()}<div id="ls-body"></div>`;
  const d = cur(), r = rowsOf();
  const opts = d.filter ? [...new Set(r.map((x) => x.data[d.filter]).filter(Boolean))].sort(collator.compare) : [];
  $("#ls-body").innerHTML = `
    <div class="toolbar">
      <label class="search">${icon("search", 18)}<input id="ls-q" type="search" placeholder="بحث في ${esc(d.title)}…" value="${esc(ls.q)}" autocomplete="off"></label>
      ${d.filter ? `<select id="ls-f" aria-label="فلتر"><option value="">${d.filterLabel}</option>${opts.map((o) => `<option value="${esc(o)}" ${o === ls.f ? "selected" : ""}>${esc(o)}</option>`).join("")}</select>` : ""}
      <label class="chk"><input type="checkbox" id="ls-dup" ${ls.dup ? "checked" : ""}> المكرر فقط</label>
      <button class="btn ghost" data-action="ls-reset">${icon("x", 16)}مسح</button>
      <span class="spacer"></span>
      <button class="btn" data-action="ls-import">${icon("upload", 18)}استيراد</button>
      <button class="btn" data-action="ls-export">${icon("download", 18)}تصدير Excel</button>
      <button class="btn primary" data-action="ls-add">${icon("plus", 18)}إضافة</button>
    </div>
    <p class="muted small sec-note">${icon("shield", 16)} ${ls.page === "sys" ? "لا تُخزَّن كلمات المرور في هذه الصفحة. " : ""}الصفحة للمدير فقط.</p>
    <div id="ls-table"></div>`;
  refreshTable();
}

function filtered() {
  const d = cur(), needle = ls.q.trim().toLowerCase();
  let list = rowsOf().filter((x) => (!ls.f || x.data[d.filter] === ls.f) && (!needle || d.search.some((k) => String(x.data[k] ?? "").toLowerCase().includes(needle))));
  if (ls.dup) { const cnt = new Map(); rowsOf().forEach((x) => { const v = String(x.data[d.key] ?? "").trim().toLowerCase(); if (v) cnt.set(v, (cnt.get(v) || 0) + 1); }); list = list.filter((x) => cnt.get(String(x.data[d.key] ?? "").trim().toLowerCase()) > 1); }
  const { key, dir } = ls.sort;
  list = [...list].sort((a, b) => (key ? collator.compare(String(a.data[key] ?? ""), String(b.data[key] ?? "")) * dir : (a.sort_index - b.sort_index)));
  return list;
}

function refreshTable() {
  const area = $("#ls-table"); if (!area) return;
  const d = cur(), list = filtered(), total = rowsOf().length;
  const ids = new Set(rowsOf().map((r) => r.id)); [...ls.sel].forEach((x) => { if (!ids.has(x)) ls.sel.delete(x); });
  const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE)); if (ls.pg > pages) ls.pg = pages;
  const rows = list.slice((ls.pg - 1) * PAGE_SIZE, ls.pg * PAGE_SIZE);
  const vcols = d.cols.filter((c) => !c.hide);
  const allSel = list.length > 0 && list.every((x) => ls.sel.has(x.id)), someSel = list.some((x) => ls.sel.has(x.id));
  const th = (c) => `<th class="sortable ${ls.sort.key === c.k ? "sorted" : ""}" data-action="ls-sort" data-key="${c.k}">${c.l}<span class="arrow">${ls.sort.key === c.k ? (ls.sort.dir > 0 ? "▲" : "▼") : ""}</span></th>`;
  const cell = (c, v) => !v ? '<span class="muted">—</span>' : c.badge ? `<span class="badge ${["active", "منصوب", "مستخدم"].includes(String(v).toLowerCase()) ? "s-ok" : String(v) === "متاح" ? "s-unk" : "s-off"}">${esc(v)}</span>` : c.ltr ? `<span class="ltr">${esc(v)}</span>` : `<bdi>${esc(v)}</bdi>`;
  const bar = ls.sel.size ? `<div class="bulk-bar"><b>${ls.sel.size}</b> محدد
      ${!allSel && list.length > ls.sel.size ? `<button class="btn small" data-action="ls-selall" data-on="1">تحديد كل النتائج (${list.length})</button>` : ""}
      <span class="spacer"></span><button class="btn danger" data-action="ls-delsel">${icon("trash", 18)}حذف المحدد</button><button class="btn" data-action="ls-selclear">إلغاء التحديد</button></div>` : "";
  const dupTip = ls.dup && list.length ? `<div class="bulk-bar"><span>هذه السجلات تتكرر قيمة «${esc(d.cols.find((c) => c.k === d.key).l)}» فيها.</span><button class="btn" data-action="ls-seldup">${icon("check", 18)}تحديد النسخ المكررة فقط (إبقاء الأولى من كل مجموعة)</button></div>` : "";
  area.innerHTML = `<div class="result-info"><b>${list.length}</b> سجل${list.length !== total ? ` من أصل ${total}` : ""}${ls.dup ? " (مكرر)" : ""}</div>${dupTip}${bar}
    ${rows.length ? `<div class="table-wrap"><table class="tbl lists-tbl"><thead><tr><th class="sel-col"><input type="checkbox" data-action="ls-selall" data-on="${allSel ? 0 : 1}" ${allSel ? "checked" : ""} ${someSel && !allSel ? 'data-partial="1"' : ""} aria-label="تحديد الكل"></th>${vcols.map(th).join("")}<th class="actions-col">إجراءات</th></tr></thead>
      <tbody>${rows.map((x) => `<tr data-action="ls-edit" data-id="${x.id}" class="${ls.sel.has(x.id) ? "selected" : ""}"><td class="sel-col" data-action="ls-selcell" data-id="${x.id}"><input type="checkbox" data-action="ls-sel" data-id="${x.id}" ${ls.sel.has(x.id) ? "checked" : ""} aria-label="تحديد"></td>${vcols.map((c) => `<td data-label="${esc(c.l)}" class="${c.main ? "name" : ""} ${c.ltr ? "fit" : ""}">${cell(c, x.data[c.k])}</td>`).join("")}
        <td data-label="إجراءات" class="actions-col"><button class="icon-btn" data-action="ls-edit" data-id="${x.id}" title="تعديل">${icon("edit", 18)}</button><button class="icon-btn danger" data-action="ls-del" data-id="${x.id}" title="حذف">${icon("trash", 18)}</button></td></tr>`).join("")}</tbody></table></div>
      ${pages > 1 ? `<div class="pager"><button class="btn" data-action="ls-page" data-p="${ls.pg - 1}" ${ls.pg <= 1 ? "disabled" : ""}>السابق</button><span>صفحة ${ls.pg} من ${pages}</span><button class="btn" data-action="ls-page" data-p="${ls.pg + 1}" ${ls.pg >= pages ? "disabled" : ""}>التالي</button></div>` : ""}`
      : `<div class="empty">${icon("search", 40)}<p>لا توجد سجلات${total ? " مطابقة" : " بعد"}.</p></div>`}`;
  const hc = area.querySelector("th.sel-col input"); if (hc && hc.dataset.partial) hc.indeterminate = true;
}

function openForm(id) {
  const d = cur(), x = id ? rowsOf().find((r) => r.id === id) : { data: {} };
  openModal(`${head(id ? `تعديل — ${d.title}` : `إضافة — ${d.title}`, id ? "edit" : "plus")}
    <form id="ls-form" data-id="${id || ""}"><div class="modal-body form-grid">
      ${d.cols.map((c) => `<label class="field"><span>${esc(c.l)}</span><input name="${c.k}" value="${esc(x.data[c.k] ?? "")}" dir="auto" ${c.main ? "required" : ""}></label>`).join("")}
      <div id="ls-err" class="alert error span2" hidden></div></div>
      <div class="modal-foot"><button class="btn primary" type="submit">${icon("check", 18)}حفظ</button><button class="btn" type="button" data-action="close">إلغاء</button></div></form>`);
}

async function saveForm(form) {
  const d = cur(), id = form.dataset.id, fd = new FormData(form);
  const data = Object.fromEntries(d.cols.map((c) => [c.k, String(fd.get(c.k) || "").replace(/\s+/g, " ").trim()]));
  const k = d.key, dup = data[k] && rowsOf().find((r) => r.id !== id && String(r.data[k] ?? "").toLowerCase() === data[k].toLowerCase());
  if (dup && !confirm(`القيمة «${data[k]}» في حقل «${d.cols.find((c) => c.k === k).l}» موجودة مسبقاً. هل تريد الحفظ رغم التكرار؟`)) return;
  await guard(async () => {
    if (id) { const s = await Lists.update(id, { data }); ls.data[ls.tab] = rowsOf().map((r) => (r.id === id ? s : r)); }
    else { const idx = Math.max(0, ...rowsOf().map((r) => r.sort_index)) + 1; ls.data[ls.tab].push(await Lists.create({ list_key: ls.tab, sort_index: idx, data })); }
    closeModal(); toast(id ? "تم حفظ التعديلات" : "تمت الإضافة"); renderListsView(ls.page);
  }, form.querySelector("[type=submit]"));
}

/* ---------- Excel ---------- */
function exportXlsx() {
  const d = cur(), list = filtered();
  if (!list.length) return toast("لا توجد بيانات للتصدير", "error");
  const ws = XLSX.utils.json_to_sheet(list.map((x) => Object.fromEntries(d.cols.map((c) => [c.l, x.data[c.k] ?? ""]))), { header: d.cols.map((c) => c.l) });
  ws["!cols"] = d.cols.map((c) => ({ wch: c.main ? 30 : 20 }));
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, d.title); wb.Workbook = { Views: [{ RTL: true }] };
  XLSX.writeFile(wb, `${ls.tab}-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

function openImport() {
  ls.plan = null;
  openModal(`${head(`استيراد — ${cur().title}`, "upload")}<div class="modal-body">
    <ul class="small muted"><li>يُطابَق السجل بحقل «${esc(cur().cols.find((c) => c.k === cur().key).l)}»: الموجود يُحدَّث والجديد يُضاف، ولا يُحذف شيء.</li><li>أعمدة كلمات المرور تُتجاهل دائماً.</li></ul>
    <input type="file" id="ls-file" accept=".xlsx,.xls,.csv"><div id="ls-prev"></div></div>
    <div class="modal-foot"><button class="btn primary" id="ls-apply" data-action="ls-apply" disabled>${icon("check", 18)}تطبيق</button><button class="btn" data-action="close">إلغاء</button></div>`);
}

async function readFile(file) {
  const box = $("#ls-prev"), d = cur();
  try {
    const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
    const raw = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: "", raw: false });
    const hm = new Map(); d.cols.forEach((c) => [c.l, c.k, ...c.alt].forEach((h) => hm.set(nz(h), c.k)));
    const map = {}, ignored = [];
    Object.keys(raw[0] || {}).forEach((h) => { if (hm.has(nz(h))) map[h] = hm.get(nz(h)); else ignored.push(h); });
    const mapped = new Set(Object.values(map));
    if (!mapped.has(d.key)) { box.innerHTML = `<div class="alert error">لم أجد عمود المطابقة. استخدم ملفاً مصدّراً من هذه الصفحة كقالب.</div>`; return; }
    const inserts = [], updates = []; let unchanged = 0, skipped = 0, idx = Math.max(0, ...rowsOf().map((r) => r.sort_index));
    const byKey = new Map(rowsOf().map((r) => [String(r.data[d.key] ?? "").toLowerCase(), r])), seen = new Set();
    for (const r of raw) {
      const p = {}; for (const [h, k] of Object.entries(map)) p[k] = String(r[h] ?? "").replace(/\s+/g, " ").trim();
      const kv = (p[d.key] || "").toLowerCase();
      if (!kv || seen.has(kv)) { skipped++; continue; } seen.add(kv);
      const ex = byKey.get(kv);
      if (ex) { const merged = { ...ex.data, ...p }; if (d.cols.every((c) => (ex.data[c.k] ?? "") === (merged[c.k] ?? ""))) unchanged++; else updates.push({ id: ex.id, list_key: ls.tab, sort_index: ex.sort_index, data: merged }); }
      else inserts.push({ list_key: ls.tab, sort_index: ++idx, data: Object.fromEntries(d.cols.map((c) => [c.k, p[c.k] ?? ""])) });
    }
    ls.plan = { inserts, updates };
    const pw = ignored.filter((h) => IGNORED_HEADERS.includes(nz(h)));
    box.innerHTML = `<div class="import-stats"><div><b>${inserts.length}</b> جديد</div><div><b>${updates.length}</b> تحديث</div><div><b>${unchanged}</b> بدون تغيير</div><div><b>${skipped}</b> مُهمل (بلا مفتاح/مكرر)</div></div>
      ${pw.length ? `<div class="alert warn">تم تجاهل عمود كلمات المرور: ${esc(pw.join("، "))}</div>` : ""}
      ${ignored.length - pw.length ? `<p class="muted small">أعمدة غير معروفة (تجاهل): ${esc(ignored.filter((h) => !pw.includes(h)).join("، "))}</p>` : ""}`;
    $("#ls-apply").disabled = !(inserts.length || updates.length);
  } catch (e) { console.error(e); box.innerHTML = `<div class="alert error">تعذّرت قراءة الملف.</div>`; }
}

/* ---------- الأحداث ---------- */
document.addEventListener("click", async (e) => {
  const t = e.target.closest("[data-action^='ls-']"); if (!t) return;
  if (t.tagName === "TR" && e.target.closest("input,button")) return;
  const a = t.dataset.action, id = t.dataset.id;
  switch (a) {
    case "ls-tab": ls.tab = t.dataset.tab; ls.sel.clear(); ls.dup = false; ls.q = ""; ls.f = ""; ls.sort = { key: null, dir: 1 }; ls.pg = 1; renderListsView(ls.page); break;
    case "ls-sel": if (t.checked) ls.sel.add(id); else ls.sel.delete(id); refreshTable(); return;
    case "ls-selcell": if (e.target.closest("input")) return; if (ls.sel.has(id)) ls.sel.delete(id); else ls.sel.add(id); refreshTable(); return;
    case "ls-selall": if (t.dataset.on === "1") filtered().forEach((x) => ls.sel.add(x.id)); else filtered().forEach((x) => ls.sel.delete(x.id)); refreshTable(); return;
    case "ls-seldup": {
      const k = cur().key, seen = new Set(); ls.sel.clear();
      [...filtered()].sort((a, b) => a.sort_index - b.sort_index).forEach((x) => { const v = String(x.data[k] ?? "").trim().toLowerCase(); if (seen.has(v)) ls.sel.add(x.id); else seen.add(v); });
      refreshTable(); toast(`تم تحديد ${ls.sel.size} نسخة مكررة`); return;
    }
    case "ls-selclear": ls.sel.clear(); refreshTable(); break;
    case "ls-delsel": {
      const n = ls.sel.size; if (!n) break;
      openModal(`${head("تأكيد الحذف الجماعي", "trash")}<div class="modal-body"><p>سيتم حذف <b>${n}</b> سجل من «${esc(cur().title)}» نهائياً، ولا يمكن التراجع.</p></div><div class="modal-foot"><button class="btn danger" data-action="ls-delsel-ok">${icon("trash", 18)}حذف ${n} سجل</button><button class="btn" data-action="close">إلغاء</button></div>`);
      break;
    }
    case "ls-delsel-ok": await guard(async () => { const del = [...ls.sel]; await Lists.removeMany(del); const gone = new Set(del); ls.data[ls.tab] = rowsOf().filter((r) => !gone.has(r.id)); ls.sel.clear(); closeModal(); toast(`تم حذف ${del.length} سجل`); renderListsView(ls.page); }, t); break;
    case "ls-edit": openForm(id); break;
    case "ls-add": openForm(); break;
    case "ls-del": {
      const x = rowsOf().find((r) => r.id === id); if (!x) break;
      const name = x.data[cur().cols.find((c) => c.main).k] || "(بدون اسم)";
      openModal(`${head("تأكيد الحذف", "trash")}<div class="modal-body"><p>سيتم حذف <b dir="auto">${esc(name)}</b> نهائياً.</p></div><div class="modal-foot"><button class="btn danger" data-action="ls-del-ok" data-id="${id}">${icon("trash", 18)}حذف نهائي</button><button class="btn" data-action="close">إلغاء</button></div>`);
      break;
    }
    case "ls-del-ok": await guard(async () => { await Lists.remove(id); ls.data[ls.tab] = rowsOf().filter((r) => r.id !== id); closeModal(); toast("تم الحذف"); renderListsView(ls.page); }, t); break;
    case "ls-sort": ls.sort = { key: t.dataset.key, dir: ls.sort.key === t.dataset.key ? -ls.sort.dir : 1 }; refreshTable(); break;
    case "ls-page": ls.pg = +t.dataset.p; refreshTable(); break;
    case "ls-reset": ls.q = ""; ls.f = ""; ls.dup = false; ls.sel.clear(); ls.pg = 1; renderListsView(ls.page); break;
    case "ls-export": exportXlsx(); break;
    case "ls-import": openImport(); break;
    case "ls-apply": {
      if (!ls.plan) break; const p = ls.plan;
      await guard(async () => {
        if (p.inserts.length) await Lists.insertMany(p.inserts);
        if (p.updates.length) await Lists.upsertMany(p.updates);
        ls.data[ls.tab] = await Lists.all(ls.tab); ls.plan = null; closeModal();
        toast(`تم الاستيراد: ${p.inserts.length} جديد، ${p.updates.length} محدّث`); renderListsView(ls.page);
      }, t); break;
    }
  }
});
let timer;
document.addEventListener("input", (e) => { if (e.target.id === "ls-q") { clearTimeout(timer); timer = setTimeout(() => { ls.q = e.target.value; ls.pg = 1; refreshTable(); }, 150); } });
document.addEventListener("change", (e) => {
  const t = e.target;
  if (t.id === "ls-dup") { ls.dup = t.checked; ls.pg = 1; refreshTable(); }
  else if (t.id === "ls-f") { ls.f = t.value; ls.pg = 1; refreshTable(); }
  else if (t.id === "ls-file" && t.files[0]) readFile(t.files[0]);
});
document.addEventListener("submit", (e) => { if (e.target.id === "ls-form") { e.preventDefault(); saveForm(e.target); } });

export function resetLists() { ls.data = {}; ls.plan = null; }
