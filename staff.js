// صفحة «موظفو البصمة» (للمدير فقط). مستقلة عن صفحات الكاميرات.
import { icon } from "./icons.js";
import { Staff } from "./api.js";

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const collator = new Intl.Collator("ar", { numeric: true, sensitivity: "base" });
const fmtDT = (d) => (d ? new Date(d).toLocaleString("ar-u-nu-latn", { dateStyle: "medium", timeStyle: "short" }) : "—");
const fmtD = (d) => (d ? new Date(d + "T00:00:00").toLocaleDateString("ar-u-nu-latn", { dateStyle: "medium" }) : "");
const STATUSES = ["فعّال", "معرّف متاح", "محذوف", "غير محدد"];
const STATUS_CLASS = { "فعّال": "s-ok", "معرّف متاح": "s-unk", "محذوف": "s-off", "غير محدد": "s-off" };
const PAGE_SIZE = 50;

const st = {
  rows: null, loaded: false,
  f: { q: "", dept: "", job: "", status: "", review: false, isNew: false },
  sort: { key: "sort_index", dir: 1 }, page: 1,
};

/* ---------- أدوات واجهة (نفس سلوك النوافذ في app.js: العنصر #modal) ---------- */
function toast(msg, type = "ok") {
  const el = document.createElement("div");
  el.className = `toast ${type}`; el.textContent = msg;
  $("#toasts").appendChild(el);
  setTimeout(() => el.remove(), type === "error" ? 6000 : 3000);
}
function closeModal() { $("#modal")?.remove(); document.body.classList.remove("no-scroll"); }
function openModal(html, cls = "") {
  closeModal();
  const m = document.createElement("div");
  m.id = "modal"; m.className = "overlay";
  m.innerHTML = `<div class="modal ${cls}" role="dialog" aria-modal="true">${html}</div>`;
  m.addEventListener("mousedown", (e) => { if (e.target === m) closeModal(); });
  document.body.appendChild(m);
  document.body.classList.add("no-scroll");
  const f = m.querySelector("input:not([type=hidden]):not([type=file]),select,textarea");
  if (f) f.focus();
}
const head = (title, ic) => `<div class="modal-head"><h2>${ic ? icon(ic, 22) : ""}${esc(title)}</h2><button class="icon-btn" data-action="close" aria-label="إغلاق">${icon("x")}</button></div>`;
async function guard(fn, btn) {
  if (btn) btn.disabled = true;
  try { return await fn(); } catch (e) { console.error(e); toast(e.message || "حدث خطأ", "error"); }
  finally { if (btn) btn.disabled = false; }
}

/* ---------- عرض الصفحة ---------- */
export async function renderStaffView() {
  const view = $("#view");
  if (!st.loaded) {
    view.innerHTML = `<p class="muted">جارٍ التحميل…</p>`;
    try { st.rows = await Staff.all(); st.loaded = true; }
    catch (e) { view.innerHTML = `<div class="alert error">${esc(e.message)}<br>تأكد أنك نفّذت ملف staff.sql في Supabase وأن حسابك بدور «مدير».</div>`; return; }
  }
  const r = st.rows;
  const activeRows = r.filter((x) => x.status === "فعّال");
  const free = freeIds();
  const depts = [...new Set(activeRows.map((x) => x.department))].sort(collator.compare);
  const deptCount = new Map();
  activeRows.forEach((x) => deptCount.set(x.department || "(بدون قسم)", (deptCount.get(x.department || "(بدون قسم)") || 0) + 1));
  const max = Math.max(1, ...deptCount.values());
  const stat = (ic, label, val, cls = "", attrs = "") =>
    `<${attrs ? "button" : "div"} class="stat ${cls}" ${attrs}><div class="stat-ic">${icon(ic, 26)}</div><div><div class="stat-val">${val}</div><div class="stat-label">${label}</div></div></${attrs ? "button" : "div"}>`;

  view.innerHTML = `<div id="st-root" style="display:contents">
    <section class="stats">
      ${stat("fingerprint", "موظفون فعّالون", activeRows.length, "primary")}
      ${stat("check", "معرّفات متاحة", r.filter((x) => x.status === "معرّف متاح").length, "ok")}
      ${stat("plus", "أول معرّف متاح", free.first ?? "—", "", `data-action="st-add" title="إضافة موظف بهذا المعرّف"`)}
      ${stat("history", "أُدخلوا حديثاً (برتقالي)", r.filter((x) => x.is_new).length, "", `data-action="st-new"`)}
      ${stat("alert", "تحتاج مراجعة", r.filter((x) => x.needs_review).length, "warn", `data-action="st-review"`)}
    </section>
    <section class="card">
      <h2 class="card-title">الموظفون حسب القسم <small class="muted">اضغط على قسم لتصفية الجدول</small></h2>
      ${[...deptCount.entries()].sort((a, b) => b[1] - a[1]).map(([d, n]) =>
        `<button class="bar-row wide" data-action="st-dept" data-dept="${esc(d === "(بدون قسم)" ? "__none__" : d)}">
          <span class="bar-name" dir="auto">${esc(d)}</span>
          <span class="bar-track"><span class="bar-fill" style="width:${(n / max) * 100}%"></span></span>
          <span class="bar-num">${n}</span></button>`).join("") || `<p class="muted">لا توجد بيانات.</p>`}
    </section>
    <div class="toolbar">
      <label class="search">${icon("search", 20)}<input id="st-q" type="search" placeholder="بحث بالاسم أو رقم البصمة أو الهاتف أو القسم…" value="${esc(st.f.q)}"></label>
      <select id="st-dept" aria-label="القسم"><option value="">كل الأقسام</option><option value="__none__" ${st.f.dept === "__none__" ? "selected" : ""}>(بدون قسم)</option>${[...new Set(r.map((x) => x.department).filter(Boolean))].sort(collator.compare).map((d) => `<option value="${esc(d)}" ${d === st.f.dept ? "selected" : ""}>${esc(d)}</option>`).join("")}</select>
      <select id="st-job" aria-label="العنوان الوظيفي"><option value="">كل العناوين الوظيفية</option>${[...new Set(r.map((x) => x.job_title).filter(Boolean))].sort(collator.compare).map((d) => `<option value="${esc(d)}" ${d === st.f.job ? "selected" : ""}>${esc(d)}</option>`).join("")}</select>
      <select id="st-status" aria-label="الحالة"><option value="">كل الحالات</option>${STATUSES.map((s) => `<option ${s === st.f.status ? "selected" : ""}>${s}</option>`).join("")}</select>
      <label class="check"><input id="st-review" type="checkbox" ${st.f.review ? "checked" : ""}> تحتاج مراجعة</label>
      <label class="check"><input id="st-isnew" type="checkbox" ${st.f.isNew ? "checked" : ""}> الجدد</label>
      <button class="btn ghost" data-action="st-reset" title="مسح التصفية">${icon("x", 18)}<span class="hide-sm">مسح</span></button>
      <span class="spacer"></span>
      <button class="btn primary" data-action="st-add">${icon("plus", 18)}إضافة موظف</button>
      <button class="btn" data-action="st-import">${icon("upload", 18)}<span class="hide-sm">استيراد</span></button>
      <button class="btn" data-action="st-export">${icon("download", 18)}<span class="hide-sm">تصدير Excel</span></button>
    </div>
    <div id="st-table"></div></div>`;
  refreshTable();
}

// رقم الهاتف العراقي المحفوظ كعدد بلا صفر أول (7701234567) يصبح 07701234567
const normPhone = (v) => { const t = String(v ?? "").trim().replace(/\.0$/, ""); return /^7\d{9}$/.test(t) ? "0" + t : t; };

// المعرّفات المتاحة: حالة «معرّف متاح» ولا يستخدمها موظف فعّال. وإلا آخر معرّف + 1
function freeIds() {
  const used = new Set(st.rows.filter((x) => x.status === "فعّال" && x.fp_id != null).map((x) => x.fp_id));
  const avail = st.rows.filter((x) => x.status === "معرّف متاح" && x.fp_id != null && !used.has(x.fp_id)).map((x) => x.fp_id).sort((a, b) => a - b);
  const maxId = Math.max(0, ...st.rows.map((x) => x.fp_id || 0));
  return { list: avail, first: avail.length ? avail[0] : maxId + 1 };
}

function filtered() {
  const { q, dept, job, status, review, isNew } = st.f;
  const n = q.trim().toLowerCase();
  const list = st.rows.filter((x) =>
    (!dept || (dept === "__none__" ? !x.department : x.department === dept)) &&
    (!job || x.job_title === job) && (!status || x.status === status) && (!review || x.needs_review) && (!isNew || x.is_new) &&
    (!n || [x.name_ar, x.name_en, String(x.fp_id ?? ""), x.department, x.shift, x.job_title, x.work_location, x.phone, x.mother_name, x.notes].some((v) => (v || "").toLowerCase().includes(n))));
  const { key, dir } = st.sort;
  return list.sort((a, b) => {
    let r;
    if (key === "sort_index" || key === "fp_id") r = (a[key] ?? Infinity) - (b[key] ?? Infinity);
    else r = collator.compare(a[key] || "", b[key] || "");
    return (isFinite(r) ? r : 0) * dir;
  });
}

function refreshTable() {
  const area = $("#st-table");
  if (!area) return;
  const list = filtered();
  const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  if (st.page > pages) st.page = pages;
  const start = (st.page - 1) * PAGE_SIZE;
  const rows = list.slice(start, start + PAGE_SIZE);
  const th = (key, label) => `<th class="sortable ${st.sort.key === key ? "sorted" : ""}" data-action="st-sort" data-key="${key}">${label}<span class="arrow">${st.sort.key === key ? (st.sort.dir > 0 ? "▲" : "▼") : ""}</span></th>`;
  area.innerHTML = `
    <div class="result-info"><b>${list.length}</b> سجل${list.length !== st.rows.length ? ` من أصل ${st.rows.length}` : ""}</div>
    ${rows.length ? `<div class="table-wrap"><table class="tbl">
      <thead><tr>${th("fp_id", "رقم البصمة")}${th("name_ar", "الاسم")}${th("name_en", "الاسم بالإنجليزية")}${th("department", "القسم")}${th("job_title", "العنوان الوظيفي")}${th("shift", "أوقات الدوام")}${th("status", "الحالة")}<th class="actions-col">إجراءات</th></tr></thead>
      <tbody>${rows.map((x) => `<tr data-action="st-view" data-id="${x.id}">
        <td data-label="رقم البصمة"><span class="ltr">${x.fp_id ?? "—"}</span></td>
        <td data-label="الاسم" class="name"><bdi>${esc(x.name_ar) || '<span class="muted">—</span>'}</bdi>${x.is_new ? ' <span class="chip" title="أُدخل حديثاً على الجهاز">جديد</span>' : ""}${x.needs_review ? `<span class="warn-ic" title="${esc(x.review_reason)}">${icon("alert", 16)}</span>` : ""}</td>
        <td data-label="بالإنجليزية"><span class="ltr">${esc(x.name_en) || '<span class="muted">—</span>'}</span></td>
        <td data-label="القسم" dir="auto">${esc(x.department) || '<span class="muted">—</span>'}</td>
        <td data-label="العنوان الوظيفي" dir="auto">${esc(x.job_title) || '<span class="muted">—</span>'}</td>
        <td data-label="أوقات الدوام" dir="auto">${esc(x.shift) || '<span class="muted">—</span>'}</td>
        <td data-label="الحالة"><span class="badge ${STATUS_CLASS[x.status]}">${esc(x.status)}</span></td>
        <td data-label="إجراءات" class="actions-col">
          <button class="icon-btn" data-action="st-view" data-id="${x.id}" title="التفاصيل">${icon("eye", 18)}</button>
          <button class="icon-btn" data-action="st-edit" data-id="${x.id}" title="تعديل">${icon("edit", 18)}</button>
          <button class="icon-btn danger" data-action="st-del" data-id="${x.id}" title="حذف">${icon("trash", 18)}</button>
        </td></tr>`).join("")}</tbody></table></div>
      ${pages > 1 ? `<div class="pager"><button class="btn" data-action="st-page" data-p="${st.page - 1}" ${st.page <= 1 ? "disabled" : ""}>السابق</button><span>صفحة ${st.page} من ${pages}</span><button class="btn" data-action="st-page" data-p="${st.page + 1}" ${st.page >= pages ? "disabled" : ""}>التالي</button></div>` : ""}`
    : `<div class="empty">${icon("search", 40)}<p>لا توجد سجلات مطابقة.</p></div>`}`;
}

/* ---------- التفاصيل ---------- */
const FL = { fp_id: "رقم البصمة", name_ar: "الاسم", name_en: "بالإنجليزية", start_date: "المباشرة", shift: "أوقات الدوام", department: "القسم", mother_name: "اسم الأم", phone: "الهاتف", job_title: "العنوان الوظيفي", work_location: "موقع العمل", status: "الحالة", is_new: "جديد", notes: "ملاحظات", needs_review: "تحتاج مراجعة" };
async function openDetails(id) {
  const x = st.rows.find((r) => r.id === id);
  if (!x) return;
  const kv = (l, v, ltr) => `<div class="kv"><span>${l}</span><div ${ltr ? 'class="ltr"' : ""}>${v ? esc(v) : '<span class="muted">—</span>'}</div></div>`;
  openModal(`${head("بطاقة الموظف", "fingerprint")}
    <div class="modal-body">
      <div class="detail-top"><div><h3 dir="auto">${esc(x.name_ar) || "(بدون اسم)"}</h3><span class="badge ${STATUS_CLASS[x.status]}">${esc(x.status)}</span>${x.is_new ? ' <span class="chip">جديد</span>' : ""}</div></div>
      ${x.needs_review ? `<div class="alert warn">${icon("alert", 18)} تحتاج مراجعة: ${esc(x.review_reason)}</div>` : ""}
      <div class="kv-grid">
        ${kv("رقم البصمة", x.fp_id == null ? "" : String(x.fp_id), true)}${kv("التسلسل في الملف الأصلي", x.seq_no, true)}
        ${kv("الاسم بالإنجليزية", x.name_en, true)}${kv("تاريخ المباشرة", fmtD(x.start_date) || x.start_date_raw)}
        ${kv("القسم", x.department)}${kv("العنوان الوظيفي", x.job_title)}
        ${kv("أوقات الدوام", x.shift)}${kv("موقع العمل", x.work_location)}
        ${kv("اسم الأم", x.mother_name)}${kv("رقم الهاتف", x.phone, true)}
      </div>
      ${kv("ملاحظات", x.notes)}
      <div class="kv-grid">${kv("الصف في Excel الأصلي", x.source_row == null ? "" : String(x.source_row), true)}${kv("آخر تعديل", fmtDT(x.updated_at))}</div>
      <h4 class="sub-title">${icon("history", 18)} سجل التعديلات</h4><div id="st-hist" class="history muted">جارٍ التحميل…</div>
    </div>
    <div class="modal-foot"><button class="btn primary" data-action="st-edit" data-id="${x.id}">${icon("edit", 18)}تعديل</button><button class="btn" data-action="close">إغلاق</button></div>`, "wide");
  try {
    const h = await Staff.history(id), box = $("#st-hist");
    if (!box) return;
    const act = { INSERT: "إضافة", UPDATE: "تعديل", DELETE: "حذف" };
    box.classList.remove("muted");
    box.innerHTML = h.length ? h.map((e) => {
      const diff = e.action === "UPDATE" ? Object.keys(FL).filter((k) => String(e.old_data?.[k] ?? "") !== String(e.new_data?.[k] ?? ""))
        .map((k) => `<li><b>${FL[k]}</b>: <s>${esc(e.old_data[k] ?? "—")}</s> ← ${esc(e.new_data[k] ?? "—")}</li>`).join("") : "";
      return `<div class="hist-item"><div><b>${act[e.action] || e.action}</b> · ${esc(e.user_email || "النظام")} · <span class="muted">${fmtDT(e.at)}</span></div>${diff ? `<ul>${diff}</ul>` : ""}</div>`;
    }).join("") : `<span class="muted">لا يوجد سجل بعد.</span>`;
  } catch { const b = $("#st-hist"); if (b) b.textContent = "تعذر تحميل السجل"; }
}

/* ---------- إضافة / تعديل ---------- */
function openForm(id = null, preset = {}) {
  const x = id ? st.rows.find((r) => r.id === id) : { fp_id: preset.fp_id ?? freeIds().first, name_ar: "", name_en: "", start_date: "", shift: "", department: "", mother_name: "", phone: "", job_title: "", work_location: "", status: "فعّال", is_new: true, notes: "", needs_review: false };
  if (!x) return;
  const dl = (field) => [...new Set(st.rows.map((r) => r[field]).filter(Boolean))].sort(collator.compare).map((v) => `<option value="${esc(v)}">`).join("");
  openModal(`${head(id ? "تعديل موظف" : "إضافة موظف", id ? "edit" : "plus")}
    <form id="st-form" data-id="${id || ""}" novalidate>
      <div class="modal-body form-grid">
        <label class="field"><span>رقم البصمة</span><input name="fp_id" type="number" min="0" value="${x.fp_id ?? ""}" dir="ltr"></label>
        <label class="field"><span>الحالة</span><select name="status">${STATUSES.map((s) => `<option ${s === x.status ? "selected" : ""}>${s}</option>`).join("")}</select></label>
        <label class="field"><span>الاسم بالعربية</span><input name="name_ar" value="${esc(x.name_ar)}" dir="auto"></label>
        <label class="field"><span>الاسم بالإنجليزية</span><input name="name_en" value="${esc(x.name_en)}" dir="ltr"></label>
        <label class="field"><span>القسم</span><input name="department" list="st-dl-dept" value="${esc(x.department)}" dir="auto"></label>
        <label class="field"><span>العنوان الوظيفي</span><input name="job_title" list="st-dl-job" value="${esc(x.job_title)}" dir="auto"></label>
        <label class="field"><span>أوقات الدوام</span><input name="shift" list="st-dl-shift" value="${esc(x.shift)}" dir="auto"></label>
        <label class="field"><span>موقع العمل</span><input name="work_location" list="st-dl-loc" value="${esc(x.work_location)}" dir="auto"></label>
        <label class="field"><span>اسم الأم</span><input name="mother_name" value="${esc(x.mother_name)}" dir="auto"></label>
        <label class="field"><span>رقم الهاتف</span><input name="phone" value="${esc(x.phone)}" dir="ltr" inputmode="tel" placeholder="07xxxxxxxxx"></label>
        <label class="field"><span>تاريخ المباشرة</span><input name="start_date" type="date" value="${esc(x.start_date || "")}" dir="ltr"></label>
        <label class="check" style="align-self:end"><input type="checkbox" name="is_new" ${x.is_new ? "checked" : ""}> أُدخل حديثاً (برتقالي)</label>
        <label class="field span2"><span>ملاحظات</span><textarea name="notes" rows="3" dir="auto">${esc(x.notes)}</textarea></label>
        <label class="check span2"><input type="checkbox" name="needs_review" ${x.needs_review ? "checked" : ""}> تحتاج مراجعة</label>
        <datalist id="st-dl-dept">${dl("department")}</datalist><datalist id="st-dl-shift">${dl("shift")}</datalist><datalist id="st-dl-job">${dl("job_title")}</datalist><datalist id="st-dl-loc">${dl("work_location")}</datalist>
        <div id="st-err" class="alert error span2" hidden></div>
      </div>
      <div class="modal-foot"><button class="btn primary" type="submit">${icon("check", 18)}حفظ</button><button class="btn" type="button" data-action="close">إلغاء</button></div>
    </form>`);
}

async function saveForm(form) {
  const id = form.dataset.id, fd = new FormData(form), g = (k) => String(fd.get(k) || "").trim();
  const err = $("#st-err"), fail = (m) => { err.textContent = m; err.hidden = false; };
  const row = {
    fp_id: g("fp_id") === "" ? null : parseInt(g("fp_id"), 10),
    name_ar: g("name_ar"), name_en: g("name_en"), department: g("department"), shift: g("shift"),
    mother_name: g("mother_name"), phone: normPhone(g("phone")), job_title: g("job_title"), work_location: g("work_location"),
    start_date: g("start_date") || null, status: g("status"), notes: g("notes"),
    is_new: fd.has("is_new"), needs_review: fd.has("needs_review"),
  };
  if (row.fp_id != null && (!Number.isInteger(row.fp_id) || row.fp_id < 0)) return fail("رقم البصمة يجب أن يكون رقماً صحيحاً.");
  if (row.status === "فعّال" && !row.name_ar) return fail("اسم الموظف الفعّال مطلوب.");
  if (row.phone && !/^\+?[\d\s-]{7,16}$/.test(row.phone)) return fail("رقم الهاتف غير صالح (أرقام فقط، مثل 07701234567).");
  if (row.status === "معرّف متاح" && row.name_ar) row.status = "فعّال";
  if (row.start_date) row.start_date_raw = "";
  const dup = row.fp_id != null && row.status === "فعّال" && st.rows.find((r) => r.id !== id && r.status === "فعّال" && r.fp_id === row.fp_id);
  if (dup && !confirm(`رقم البصمة ${row.fp_id} مستخدم لموظف فعّال آخر: «${dup.name_ar}». هل تريد الحفظ رغم التكرار؟`)) return;
  if (!row.needs_review) row.review_reason = "";
  await guard(async () => {
    if (id) { const s = await Staff.update(id, row); st.rows = st.rows.map((r) => (r.id === id ? s : r)); }
    else { row.sort_index = Math.max(0, ...st.rows.map((r) => r.sort_index)) + 1; st.rows.push(await Staff.create(row)); }
    closeModal(); toast(id ? "تم حفظ التعديلات" : "تمت إضافة الموظف");
    renderStaffView();
  }, form.querySelector("[type=submit]"));
}

/* ---------- Excel ---------- */
const COLS = [["id", "المعرّف"], ["fp_id", "رقم البصمة"], ["name_ar", "الاسم"], ["name_en", "الاسم بالإنجليزية"], ["start_date", "تاريخ المباشرة"], ["shift", "أوقات الدوام"], ["department", "القسم"], ["job_title", "العنوان الوظيفي"], ["work_location", "موقع العمل"], ["mother_name", "اسم الأم"], ["phone", "رقم الهاتف"], ["status", "الحالة"], ["is_new", "جديد"], ["notes", "ملاحظات"], ["seq_no", "التسلسل الأصلي"], ["source_row", "الصف الأصلي"], ["needs_review", "يحتاج مراجعة"], ["review_reason", "سبب المراجعة"]];
const ALT = { id: ["id"], fp_id: ["fp_id", "ت", "id in fingerprint", "رقم في البصمه", "رقم في البصمة"], name_ar: ["name_ar", "name", "الاسم", "الأسماء", "اسم الموظف"], name_en: ["name_en", "name in english"], start_date: ["start_date", "تاريخ المباشرة", "تاريخ المباشره"], shift: ["shift", "الشفت", "اوقات الدوام", "أوقات الدوام"], department: ["department", "القسم"], job_title: ["job_title", "العنوان الوظيفي", "المسمى الوظيفي"], work_location: ["work_location", "موقع العمل", "الموقع العمل"], mother_name: ["mother_name", "اسم الام", "اسم الأم"], phone: ["phone", "رقم الهاتف", "الهاتف"], status: ["status", "الحالة"], is_new: ["is_new", "جديد"], notes: ["notes", "ملاحظات"], needs_review: ["needs_review", "يحتاج مراجعة"] };
const nz = (s) => String(s ?? "").trim().toLowerCase().replace(/\s+/g, " ");
const HM = new Map();
COLS.forEach(([k, l]) => HM.set(nz(l), k));
Object.entries(ALT).forEach(([k, a]) => a.forEach((n) => HM.set(nz(n), k)));

function exportXlsx() {
  const list = filtered();
  if (!list.length) return toast("لا توجد بيانات للتصدير", "error");
  const data = list.map((x) => Object.fromEntries(COLS.map(([k, l]) => [l, k === "is_new" || k === "needs_review" ? (x[k] ? "نعم" : "لا") : k === "start_date" ? (x.start_date || x.start_date_raw || "") : (x[k] ?? "")])));
  const ws = XLSX.utils.json_to_sheet(data, { header: COLS.map((c) => c[1]) });
  ws["!cols"] = [8, 10, 26, 28, 14, 26, 22, 18, 20, 22, 14, 12, 8, 30, 10, 10, 10, 30].map((wch) => ({ wch }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "موظفو البصمة");
  wb.Workbook = { Views: [{ RTL: true }] };
  XLSX.writeFile(wb, `fingerprint-staff-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

function toISO(v) {
  if (v instanceof Date) { // SheetJS يعطي منتصف الليل بالتوقيت المحلي: نزيح 12 ساعة ونقرأ المكوّنات المحلية لتفادي انزلاق اليوم
    const d = new Date(v.getTime() + 12 * 3600 * 1000);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
  const s = String(v ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/);
  if (m && +m[2] >= 1 && +m[2] <= 12 && +m[1] >= 1 && +m[1] <= 31) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return null;
}

let plan = null;
function openImport() {
  plan = null;
  openModal(`${head("استيراد موظفين من Excel", "upload")}
    <div class="modal-body">
      <p class="muted">الأفضل تصدير ملف من هذه الصفحة وتعديله ثم استيراده. أعمدة معروفة: <b>رقم البصمة (أو ت)</b>، <b>الاسم</b>، <b>الاسم بالإنجليزية</b>، <b>القسم</b>، <b>العنوان الوظيفي</b>، <b>أوقات الدوام</b>، <b>موقع العمل</b>، <b>اسم الأم</b>، <b>رقم الهاتف</b>، <b>تاريخ المباشرة</b>.</p>
      <ul class="muted small"><li>الصف الذي يحمل «المعرّف» يُحدَّث مباشرة.</li><li>بدون معرّف: يُطابَق برقم البصمة + الاسم، وإلا برقم البصمة وحده إن كان فريداً، وإلا يُضاف كسجل جديد.</li><li>الصف الذي له رقم بصمة وبلا اسم يصبح «معرّف متاح».</li><li>لا يُحذف أي سجل بالاستيراد.</li></ul>
      <label class="dropzone">${icon("upload", 32)}<span>اختر ملف Excel أو CSV</span><input type="file" id="st-file" accept=".xlsx,.xls,.csv" hidden></label>
      <div id="st-prev"></div>
    </div>
    <div class="modal-foot"><button class="btn primary" id="st-apply" data-action="st-apply" disabled>تأكيد الاستيراد</button><button class="btn" data-action="close">إلغاء</button></div>`, "wide");
}

async function readFile(file) {
  const box = $("#st-prev");
  box.innerHTML = `<p class="muted">جارٍ القراءة…</p>`;
  try {
    const wb = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true });
    const raw = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: "", raw: true });
    if (!raw.length) { box.innerHTML = `<div class="alert error">الملف فارغ.</div>`; return; }
    const map = {}, ignored = [];
    Object.keys(raw[0]).forEach((k) => (HM.has(nz(k)) ? (map[k] = HM.get(nz(k))) : ignored.push(k)));
    const mapped = new Set(Object.values(map));
    if (!mapped.has("name_ar") && !mapped.has("fp_id")) { box.innerHTML = `<div class="alert error">لم أجد عمود «الاسم» أو «رقم البصمة». استخدم ملفاً مصدّراً من النظام كقالب.</div>`; return; }
    const errors = [], warnings = [], rows = [];
    raw.forEach((r, i) => {
      const o = {};
      for (const [k, f] of Object.entries(map)) o[f] = r[k];
      if (Object.values(o).every((v) => v === "" || v == null)) return;
      const line = i + 2, p = {};
      if (mapped.has("id")) p.id = String(o.id || "").trim();
      if (mapped.has("fp_id")) { const t = String(o.fp_id ?? "").trim(); if (t === "") p.fp_id = null; else if (/^\d+$/.test(t)) p.fp_id = +t; else { errors.push(`السطر ${line}: رقم البصمة غير صالح «${t}»`); return; } }
      ["name_ar", "name_en", "shift", "department", "notes", "mother_name", "job_title", "work_location"].forEach((f) => { if (mapped.has(f)) p[f] = String(o[f] ?? "").replace(/\s+/g, " ").trim(); });
      if (mapped.has("phone")) p.phone = normPhone(o.phone);
      if (mapped.has("start_date")) {
        const d = toISO(o.start_date);
        if (d) { p.start_date = d; p.start_date_raw = ""; }
        else if (String(o.start_date ?? "").trim() === "") { p.start_date = null; p.start_date_raw = ""; }
        else { p.start_date = null; p.start_date_raw = String(o.start_date).trim(); warnings.push(`السطر ${line}: تاريخ غير صالح «${p.start_date_raw}» (حُفظ كنص)`); }
      }
      if (mapped.has("status")) { const s = String(o.status ?? "").trim(); p.status = STATUSES.includes(s) ? s : (s ? "غير محدد" : undefined); if (s && !STATUSES.includes(s)) warnings.push(`السطر ${line}: حالة غير معروفة «${s}»`); if (p.status === undefined) delete p.status; }
      ["is_new", "needs_review"].forEach((f) => { if (mapped.has(f)) p[f] = ["نعم", "true", "1", "yes"].includes(nz(o[f])); });
      // صف بلا اسم وله رقم بصمة = «معرّف متاح» (كما في مفتاح الألوان الأخضر)
      if (mapped.has("name_ar") && !p.name_ar && p.fp_id != null && p.status === undefined) p.status = "معرّف متاح";
      if (!p.name_ar && p.status !== "معرّف متاح" && !p.id) { errors.push(`السطر ${line}: الاسم فارغ (رقم ${p.fp_id ?? "؟"})`); return; }
      rows.push(p);
    });
    plan = makePlan(rows);
    const list = (a) => a.length ? `<ul class="small">${a.slice(0, 8).map((e) => `<li>${esc(e)}</li>`).join("")}${a.length > 8 ? `<li>… و${a.length - 8} أخرى</li>` : ""}</ul>` : "";
    box.innerHTML = `<div class="import-stats"><div><b>${plan.inserts.length}</b><span>سجل جديد</span></div><div><b>${plan.updates.length}</b><span>سيتم تحديثها</span></div><div><b>${plan.unchanged}</b><span>بدون تغيير</span></div><div><b>${errors.length}</b><span>صفوف مرفوضة</span></div></div>
      ${errors.length ? `<div class="alert error"><b>مرفوضة:</b>${list(errors)}</div>` : ""}${plan.cleared.length ? `<div class="alert warn"><b>سيُفرَّغ اسم ${plan.cleared.length} موظف فعّال ويصبح رقمه «معرّف متاح» (صف بلا اسم في الملف):</b>${list(plan.cleared)}</div>` : ""}${warnings.length ? `<div class="alert warn"><b>تنبيهات:</b>${list(warnings)}</div>` : ""}
      ${ignored.length ? `<p class="muted small">أعمدة تم تجاهلها: ${ignored.map(esc).join("، ")}</p>` : ""}`;
    $("#st-apply").disabled = !(plan.inserts.length || plan.updates.length);
  } catch (e) { box.innerHTML = `<div class="alert error">تعذرت قراءة الملف: ${esc(e.message)}</div>`; }
}

const FIELDS = ["fp_id", "name_ar", "name_en", "start_date", "start_date_raw", "shift", "department", "mother_name", "phone", "job_title", "work_location", "status", "is_new", "notes", "needs_review"];
function makePlan(rows) {
  const used = new Set(), byId = new Map(st.rows.map((r) => [r.id, r]));
  const byKey = new Map();
  st.rows.forEach((r) => { const k = `${r.fp_id}||${r.name_ar}`; byKey.set(k, [...(byKey.get(k) || []), r]); });
  let next = Math.max(0, ...st.rows.map((r) => r.sort_index)) + 1;
  const byFp = new Map();
  st.rows.forEach((r) => { if (r.fp_id != null) byFp.set(r.fp_id, [...(byFp.get(r.fp_id) || []), r]); });
  const inserts = [], updates = [], cleared = []; let unchanged = 0;
  for (const p of rows) {
    let ex = p.id && byId.get(p.id);
    if (!ex && p.fp_id != null && p.name_ar) { const m = byKey.get(`${p.fp_id}||${p.name_ar}`); if (m && m.length === 1 && !used.has(m[0].id)) ex = m[0]; }
    // بلا معرّف وبلا تطابق في الاسم: نطابق برقم البصمة إن كان فريداً (مثلاً اسم مصحَّح، أو شغل معرّف متاح)
    if (!ex && p.fp_id != null) { const m = byFp.get(p.fp_id); if (m && m.length === 1 && !used.has(m[0].id)) ex = m[0]; }
    if (ex && !used.has(ex.id)) {
      used.add(ex.id);
      const merged = { id: ex.id, sort_index: ex.sort_index };
      FIELDS.forEach((k) => (merged[k] = k in p ? p[k] : ex[k]));
      if (merged.status === "معرّف متاح" && merged.name_ar) merged.status = "فعّال";
      if (merged.status === "معرّف متاح" && ex.status === "فعّال") cleared.push(`${ex.fp_id ?? "؟"} — ${ex.name_ar}`);
      merged.review_reason = merged.needs_review ? ex.review_reason : "";
      (FIELDS.some((k) => String(merged[k] ?? "") !== String(ex[k] ?? "")) || merged.review_reason !== ex.review_reason) ? updates.push(merged) : unchanged++;
    } else {
      const n = { sort_index: next++, status: "فعّال", name_ar: "", name_en: "", shift: "", department: "", mother_name: "", phone: "", job_title: "", work_location: "", notes: "", start_date: null, start_date_raw: "", fp_id: null, is_new: false, needs_review: false, review_reason: "" };
      FIELDS.forEach((k) => { if (k in p) n[k] = p[k]; });
      if (!n.needs_review) n.review_reason = "";
      inserts.push(n);
    }
  }
  return { inserts, updates, unchanged, cleared };
}

/* ---------- الأحداث ---------- */
document.addEventListener("click", async (e) => {
  const t = e.target.closest("[data-action^='st-']");
  if (!t) return;
  const a = t.dataset.action, id = t.dataset.id;
  switch (a) {
    case "st-view": openDetails(id); break;
    case "st-edit": openForm(id); break;
    case "st-add": openForm(); break;
    case "st-del": {
      const x = st.rows.find((r) => r.id === id); if (!x) break;
      openModal(`${head("تأكيد الحذف", "trash")}<div class="modal-body"><p>سيتم حذف السجل <b dir="auto">${esc(x.name_ar || "(بدون اسم)")}</b> (رقم البصمة ${x.fp_id ?? "—"}) نهائياً. يبقى أثر الحذف في سجل التعديلات.</p></div>
        <div class="modal-foot"><button class="btn danger" data-action="st-del-ok" data-id="${id}">${icon("trash", 18)}حذف نهائي</button><button class="btn" data-action="close">إلغاء</button></div>`);
      break;
    }
    case "st-del-ok": await guard(async () => { await Staff.remove(id); st.rows = st.rows.filter((r) => r.id !== id); closeModal(); toast("تم الحذف"); renderStaffView(); }, t); break;
    case "st-sort": st.sort = { key: t.dataset.key, dir: st.sort.key === t.dataset.key ? -st.sort.dir : 1 }; refreshTable(); break;
    case "st-page": st.page = +t.dataset.p; refreshTable(); $("#st-table").scrollIntoView({ block: "start" }); break;
    case "st-reset": st.f = { q: "", dept: "", job: "", status: "", review: false, isNew: false }; st.page = 1; renderStaffView(); break;
    case "st-dept": st.f = { q: "", dept: t.dataset.dept, job: "", status: "فعّال", review: false, isNew: false }; st.page = 1; renderStaffView(); window.scrollTo(0, document.body.scrollHeight / 3); break;
    case "st-new": st.f = { q: "", dept: "", job: "", status: "", review: false, isNew: true }; st.page = 1; renderStaffView(); break;
    case "st-review": st.f = { q: "", dept: "", job: "", status: "", review: true, isNew: false }; st.page = 1; renderStaffView(); break;
    case "st-export": exportXlsx(); break;
    case "st-import": openImport(); break;
    case "st-apply":
      if (!plan) break;
      await guard(async () => {
        if (plan.inserts.length) await Staff.insertMany(plan.inserts);
        if (plan.updates.length) await Staff.upsertMany(plan.updates);
        st.rows = await Staff.all();
        toast(`تم الاستيراد: ${plan.inserts.length} جديد، ${plan.updates.length} محدّث`);
        plan = null; closeModal(); renderStaffView();
      }, t);
      break;
  }
});

let timer;
document.addEventListener("input", (e) => {
  if (e.target.id === "st-q") { clearTimeout(timer); timer = setTimeout(() => { st.f.q = e.target.value; st.page = 1; refreshTable(); }, 150); }
});
document.addEventListener("change", (e) => {
  const t = e.target;
  if (t.id === "st-dept") { st.f.dept = t.value; st.page = 1; refreshTable(); }
  else if (t.id === "st-job") { st.f.job = t.value; st.page = 1; refreshTable(); }
  else if (t.id === "st-status") { st.f.status = t.value; st.page = 1; refreshTable(); }
  else if (t.id === "st-review") { st.f.review = t.checked; st.page = 1; refreshTable(); }
  else if (t.id === "st-isnew") { st.f.isNew = t.checked; st.page = 1; refreshTable(); }
  else if (t.id === "st-file" && t.files[0]) readFile(t.files[0]);
});
document.addEventListener("submit", (e) => { if (e.target.id === "st-form") { e.preventDefault(); saveForm(e.target); } });

// يُستدعى عند تسجيل الخروج حتى لا تبقى البيانات في الذاكرة
export function resetStaff() { st.rows = null; st.loaded = false; }
