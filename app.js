import { icon } from "./icons.js";
import { isConfigured, Auth, Profiles, Cameras, Staff } from "./api.js";
import { STATUSES, IPV4, exportCameras, parseImportFile } from "./excel.js";
import { renderStaffView, resetStaff } from "./staff.js";
import { renderListsView, resetLists } from "./lists.js";

/* ============================ أدوات عامة ============================ */
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
const fmtDate = (d) => (d ? new Date(d).toLocaleString("ar-u-nu-latn", { dateStyle: "medium", timeStyle: "short" }) : "—");
const ipKey = (ip) => (ip || "").split(".").reduce((a, p) => a * 1000 + (parseInt(p, 10) || 0), 0);
const ROLE_LABEL = { admin: "مدير", editor: "محرر", viewer: "عارض" };
const GROUP_LABEL = { gate: "البوابة (gate)", RES: "RES" };
const STATUS_CLASS = { "شغال": "s-ok", "ملغي": "s-off", "عاطل": "s-bad", "غير محدد": "s-unk" };
const PAGE_SIZE = 50;

const state = {
  user: null, profile: null, cameras: [], view: "dashboard",
  filters: { q: "", floor: "", rack: "", status: "", review: false },
  sort: { key: "sort_index", dir: 1 }, page: 1,
};
const canEdit = () => ["admin", "editor"].includes(state.profile?.role);
const isAdmin = () => state.profile?.role === "admin";

function toast(msg, type = "ok") {
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.textContent = msg;
  $("#toasts").appendChild(el);
  setTimeout(() => el.remove(), type === "error" ? 6000 : 3000);
}

async function guard(fn, btn) {
  if (btn) btn.disabled = true;
  try { return await fn(); }
  catch (e) { console.error(e); toast(e.message || "حدث خطأ", "error"); }
  finally { if (btn) btn.disabled = false; }
}

/* ============================ النوافذ المنبثقة ============================ */
function openModal(html, cls = "") {
  closeModal();
  const m = document.createElement("div");
  m.id = "modal";
  m.className = "overlay";
  m.innerHTML = `<div class="modal ${cls}" role="dialog" aria-modal="true">${html}</div>`;
  m.addEventListener("mousedown", (e) => { if (e.target === m) closeModal(); });
  document.body.appendChild(m);
  document.body.classList.add("no-scroll");
  const f = m.querySelector("input:not([type=hidden]),select,textarea");
  if (f && !f.matches("[type=file]")) f.focus();
}
function closeModal() {
  $("#modal")?.remove();
  document.body.classList.remove("no-scroll");
}
const modalHead = (title, ic) => `<div class="modal-head"><h2>${ic ? icon(ic, 22) : ""}${esc(title)}</h2><button class="icon-btn" data-action="close" aria-label="إغلاق">${icon("x")}</button></div>`;

/* ============================ الشاشات الأساسية ============================ */
const app = () => $("#app");

function renderSetupNeeded() {
  app().innerHTML = `<div class="auth-wrap"><div class="auth-card">
    <div class="brand-mark">${icon("alert", 30)}</div>
    <h1>الإعداد غير مكتمل</h1>
    <p class="muted">لم يتم ربط النظام بقاعدة البيانات بعد. افتح الملف <code dir="ltr">js/config.js</code> وضع رابط مشروع Supabase والمفتاح العام (anon)، ثم أعد تحميل الصفحة. التفاصيل في ملف README.</p>
  </div></div>`;
}

function renderLogin(msg = "") {
  state.user = null; state.profile = null;
  resetStaff(); resetLists();
  app().innerHTML = `<div class="auth-wrap"><form class="auth-card" id="login-form" autocomplete="on">
    <div class="brand-mark">${icon("camera", 32)}</div>
    <h1>نظام إدارة كاميرات المراقبة</h1>
    <p class="muted">سجّل الدخول للمتابعة</p>
    ${msg ? `<div class="alert error">${esc(msg)}</div>` : ""}
    <label class="field"><span>البريد الإلكتروني</span><input type="email" name="email" required autocomplete="username" dir="ltr"></label>
    <label class="field"><span>كلمة المرور</span><input type="password" name="password" required autocomplete="current-password" dir="ltr"></label>
    <button class="btn primary block" type="submit">تسجيل الدخول</button>
    <p class="muted small center">الحسابات يُنشئها مدير النظام فقط</p>
  </form></div>`;
}

async function loadApp(user) {
  state.user = user;
  const profile = await Profiles.me(user.id);
  if (!profile) { await Auth.signOut(); return renderLogin("لا يوجد ملف شخصي لهذا الحساب. تواصل مع مدير النظام."); }
  if (!profile.active) { await Auth.signOut(); return renderLogin("هذا الحساب معطّل. تواصل مع مدير النظام."); }
  state.profile = profile;
  state.cameras = await Cameras.all();
  renderShell();
  route();
}

function renderShell() {
  const nav = [["dashboard", "لوحة التحكم", "dashboard"], ["cameras", "الكاميرات", "camera"]];
  if (isAdmin()) nav.push(["staff", "موظفو البصمة", "fingerprint"], ["lists", "حسابات النظام", "list"], ["network", "الحاسبات والشبكة", "network"], ["users", "المستخدمون", "users"]);
  const links = (cls) => nav.map(([id, label, ic]) =>
    `<a href="#/${id}" class="${cls}" data-nav="${id}">${icon(ic, 22)}<span>${label}</span></a>`).join("");
  app().innerHTML = `
  <div class="shell">
    <aside class="sidebar">
      <div class="logo">${icon("shield", 26)}<div><strong>إدارة الكاميرات</strong><small>CCTV Management</small></div></div>
      <nav>${links("nav-link")}</nav>
      <div class="side-foot">
        <div class="me"><div class="avatar">${esc((state.profile.full_name || state.profile.email || "؟").trim().charAt(0).toUpperCase())}</div>
          <div><strong>${esc(state.profile.full_name || "")}</strong><small>${ROLE_LABEL[state.profile.role]}</small></div></div>
        <button class="btn ghost block" data-action="password">تغيير كلمة المرور</button>
        <button class="btn ghost block" data-action="logout">${icon("logout", 18)}تسجيل الخروج</button>
      </div>
    </aside>
    <div class="content">
      <header class="topbar">
        <div class="logo mobile-only">${icon("shield", 24)}<strong>إدارة الكاميرات</strong></div>
        <h1 id="page-title"></h1>
        <div class="topbar-user mobile-only"><button class="icon-btn" data-action="password" title="تغيير كلمة المرور">${icon("shield")}</button><button class="icon-btn" data-action="logout" title="تسجيل الخروج">${icon("logout")}</button></div>
      </header>
      <main id="view"></main>
    </div>
    <nav class="bottom-nav">${links("bn-link")}</nav>
  </div>`;
}

/* ============================ التوجيه ============================ */
function route() {
  if (!state.profile) return;
  let v = location.hash.replace(/^#\//, "") || "dashboard";
  if (!["dashboard", "cameras", "users", "staff", "lists", "network"].includes(v) || ((v === "users" || v === "staff" || v === "lists" || v === "network") && !isAdmin())) v = "dashboard";
  state.view = v;
  document.querySelectorAll("[data-nav]").forEach((a) => a.classList.toggle("active", a.dataset.nav === v));
  const titles = { dashboard: "لوحة التحكم", cameras: "الكاميرات", users: "إدارة المستخدمين", staff: "موظفو البصمة", lists: "حسابات النظام", network: "الحاسبات والشبكة" };
  $("#page-title").textContent = titles[v];
  if (v === "dashboard") renderDashboard();
  else if (v === "cameras") renderCameras();
  else if (v === "staff") renderStaffView();
  else if (v === "lists") renderListsView("sys");
  else if (v === "network") renderListsView("net");
  else renderUsers();
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", route);

/* ============================ لوحة التحكم ============================ */
function rackGroups() {
  const groups = new Map();
  for (const c of state.cameras) {
    if (!groups.has(c.floor_group)) groups.set(c.floor_group, new Map());
    const racks = groups.get(c.floor_group);
    racks.set(c.sub_rack, (racks.get(c.sub_rack) || 0) + 1);
  }
  return groups;
}

const donut = (parts, center, sub) => {
  const R = 42, C = 2 * Math.PI * R, tot = parts.reduce((a, p) => a + p.v, 0) || 1;
  let off = 0;
  const arcs = parts.filter((p) => p.v > 0).map((p) => {
    const len = (p.v / tot) * C, el = `<circle cx="60" cy="60" r="${R}" fill="none" stroke="${p.color}" stroke-width="14" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-off}" transform="rotate(-90 60 60)"/>`;
    off += len; return el;
  }).join("");
  return `<svg class="donut" viewBox="0 0 120 120" role="img"><circle cx="60" cy="60" r="${R}" fill="none" stroke="#eaeef3" stroke-width="14"/>${arcs}
    <text x="60" y="58" text-anchor="middle" class="donut-n">${center}</text><text x="60" y="76" text-anchor="middle" class="donut-s">${sub}</text></svg>`;
};
const topCounts = (rows, key, n = 8) => {
  const m = new Map();
  rows.forEach((r) => { const k = (r[key] || "").trim(); if (k) m.set(k, (m.get(k) || 0) + 1); });
  return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
};
const barList = (items, cls = "") => {
  const mx = Math.max(1, ...items.map((x) => x[1]));
  return items.length ? items.map(([k, n]) => `<div class="bar-row static ${cls}"><span class="bar-name" dir="auto">${esc(k)}</span><span class="bar-track"><span class="bar-fill ${cls}" style="width:${(n / mx) * 100}%"></span></span><span class="bar-num">${n}</span></div>`).join("") : `<p class="muted">لا توجد بيانات.</p>`;
};
const kpi = (ic, label, val, cls = "", extra = "") => `<div class="kpi ${cls}" ${extra}><div class="kpi-ic">${icon(ic, 24)}</div><div class="kpi-val">${val}</div><div class="kpi-label">${label}</div></div>`;

function renderDashboard() {
  const cams = state.cameras, total = cams.length;
  const by = (s) => cams.filter((c) => c.status === s).length;
  const groups = rackGroups();
  const rackCount = [...groups.values()].reduce((a, m) => a + m.size, 0);
  const withIp = cams.filter((c) => c.ip).length;
  const review = cams.filter((c) => c.needs_review).length;
  const max = Math.max(1, ...[...groups.values()].flatMap((m) => [...m.values()]));
  const COL = { "شغال": "#1f8a5b", "ملغي": "#9aa6b8", "عاطل": "#c43d3d", "غير محدد": "#8fb0e3" };
  const today = new Date().toLocaleDateString("ar-u-nu-latn", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const first = (state.profile.full_name || state.profile.email || "").split(" ")[0];

  $("#view").innerHTML = `
    <section class="hero">
      <div><h2>مرحباً ${esc(first)}</h2><p>${today} · نظرة عامة على منظومة المراقبة${isAdmin() ? " وسجل البصمة" : ""}</p></div>
      <div class="hero-actions"><a class="btn hero-btn" href="#/cameras">${icon("camera", 18)}الكاميرات</a>${isAdmin() ? `<a class="btn hero-btn" href="#/staff">${icon("fingerprint", 18)}موظفو البصمة</a>` : ""}</div>
    </section>

    <div class="sec-title">${icon("camera", 20)}<h2>الكاميرات</h2></div>
    <section class="kpis">
      ${kpi("camera", "إجمالي الكاميرات", total, "primary")}
      ${kpi("server", "عدد الراكات الفرعية", rackCount)}
      ${kpi("network", "كاميرات لها عنوان IP", withIp)}
      ${kpi("check", "شغّالة", by("شغال"), "ok")}
      ${kpi("alert", "عاطلة", by("عاطل"), by("عاطل") ? "bad" : "")}
      ${kpi("history", "تحتاج مراجعة", review, "warn", 'role="button" tabindex="0" data-action="go-review"')}
    </section>
    <section class="grid2">
      <div class="card"><h3 class="card-title">حالة الكاميرات</h3>
        <div class="donut-wrap">${donut(STATUSES.map((s) => ({ v: by(s), color: COL[s] })), total, "كاميرا")}
          <div class="legend col">${STATUSES.map((s) => `<span><i class="dot" style="background:${COL[s]}"></i>${s}<b>${by(s)}</b></span>`).join("")}</div></div></div>
      <div class="card"><h3 class="card-title">الطوابق والمجموعات</h3>
        <div class="floor-grid">${[...groups.entries()].map(([g, racks]) => `<div class="floor"><strong>${esc(GROUP_LABEL[g] || g || "بدون مجموعة")}</strong><span class="floor-n">${[...racks.values()].reduce((a, b) => a + b, 0)}</span><small>${racks.size} راك · كاميرا</small></div>`).join("")}</div></div>
    </section>
    <section class="card">
      <h3 class="card-title">عدد الكاميرات حسب الراك الفرعي <small class="muted">اضغط على أي راك لعرض كاميراته</small></h3>
      <div class="groups">${[...groups.entries()].map(([g, racks]) => {
        const sum = [...racks.values()].reduce((a, b) => a + b, 0);
        return `<div class="group"><div class="group-head"><strong>${esc(GROUP_LABEL[g] || g || "بدون مجموعة")}</strong><span class="chip">${racks.size} راك · ${sum} كاميرا</span></div>
          ${[...racks.entries()].map(([r, n]) =>
            `<button class="bar-row" data-action="go-rack" data-rack="${esc(r)}" data-floor="${esc(g)}">
              <span class="bar-name" dir="auto">${esc(r)}</span>
              <span class="bar-track"><span class="bar-fill" style="width:${(n / max) * 100}%"></span></span>
              <span class="bar-num">${n}</span></button>`).join("")}</div>`;
      }).join("") || `<p class="muted">لا توجد بيانات بعد.</p>`}</div>
    </section>
    ${isAdmin() ? `<div class="sec-title">${icon("fingerprint", 20)}<h2>موظفو البصمة</h2><a class="link" href="#/staff">فتح السجل ←</a></div><div id="dash-staff"><div class="card skeleton">جارٍ تحميل بيانات الموظفين…</div></div>` : ""}`;
  if (isAdmin()) loadDashStaff();
}

async function loadDashStaff() {
  try {
    const rows = await Staff.all();
    if (state.view !== "dashboard" || !$("#dash-staff")) return;
    const act = rows.filter((x) => x.status === "فعّال"), avail = rows.filter((x) => x.status === "معرّف متاح");
    const used = new Set(act.map((x) => x.fp_id));
    const free = avail.filter((x) => x.fp_id != null && !used.has(x.fp_id)).map((x) => x.fp_id).sort((a, b) => a - b);
    const isNew = rows.filter((x) => x.is_new).length, rv = rows.filter((x) => x.needs_review).length;
    const noPhone = act.filter((x) => !x.phone).length;
    $("#dash-staff").innerHTML = `
      <section class="kpis">
        ${kpi("users", "موظفون فعّالون", act.length, "primary")}
        ${kpi("check", "معرّفات متاحة", avail.length, "ok")}
        ${kpi("fingerprint", "أول معرّف متاح", free[0] ?? "—")}
        ${kpi("history", "أُدخلوا حديثاً", isNew, "info")}
        ${kpi("alert", "بلا رقم هاتف", noPhone, noPhone ? "warn" : "")}
        ${kpi("history", "تحتاج مراجعة", rv, rv ? "warn" : "")}
      </section>
      <section class="grid2">
        <div class="card"><h3 class="card-title">المعرّفات</h3>
          <div class="donut-wrap">${donut([{ v: act.length, color: "#2563c4" }, { v: avail.length, color: "#1f8a5b" }], rows.length, "معرّف")}
            <div class="legend col"><span><i class="dot" style="background:#2563c4"></i>فعّال<b>${act.length}</b></span><span><i class="dot" style="background:#1f8a5b"></i>متاح<b>${avail.length}</b></span></div></div></div>
        <div class="card"><h3 class="card-title">العناوين الوظيفية</h3>${barList(topCounts(act, "job_title"))}</div>
      </section>
      <section class="grid2">
        <div class="card"><h3 class="card-title">الموظفون حسب القسم</h3>${barList(topCounts(act, "department", 10))}</div>
        <div class="card"><h3 class="card-title">أوقات الدوام</h3>${barList(topCounts(act, "shift", 10))}</div>
      </section>`;
  } catch (e) {
    console.error(e);
    if ($("#dash-staff")) $("#dash-staff").innerHTML = `<div class="card muted">تعذّر تحميل بيانات الموظفين.</div>`;
  }
}

/* ============================ الكاميرات ============================ */
function filteredCameras() {
  const { q, floor, rack, status, review } = state.filters;
  const needle = q.trim().toLowerCase();
  let list = state.cameras.filter((c) =>
    (!floor || c.floor_group === floor) && (!rack || c.sub_rack === rack) &&
    (!status || c.status === status) && (!review || c.needs_review) &&
    (!needle || [c.name, c.ip, c.sub_rack, c.location, c.port, c.notes].some((v) => (v || "").toLowerCase().includes(needle))));
  const { key, dir } = state.sort;
  list = [...list].sort((a, b) => {
    let r;
    if (key === "ip") r = (ipKey(a.ip) || Infinity) - (ipKey(b.ip) || Infinity);
    else if (key === "sort_index") r = a.sort_index - b.sort_index;
    else r = collator.compare(a[key] || "", b[key] || "");
    if (!isFinite(r)) r = 0;
    return r * dir;
  });
  return list;
}

function renderCameras() {
  const f = state.filters;
  const floors = [...new Set(state.cameras.map((c) => c.floor_group))];
  const racks = [...new Set(state.cameras.filter((c) => !f.floor || c.floor_group === f.floor).map((c) => c.sub_rack))];
  const opt = (v, cur, label) => `<option value="${esc(v)}" ${v === cur ? "selected" : ""}>${esc(label ?? v)}</option>`;
  $("#view").innerHTML = `
    <div class="toolbar">
      <label class="search">${icon("search", 20)}<input id="f-q" type="search" placeholder="بحث بالاسم أو IP أو الراك الفرعي أو الموقع…" value="${esc(f.q)}"></label>
      <select id="f-floor" aria-label="الطابق">${opt("", f.floor, "كل الطوابق")}${floors.map((g) => opt(g, f.floor, GROUP_LABEL[g] || g)).join("")}</select>
      <select id="f-rack" aria-label="الراك الفرعي">${opt("", f.rack, "كل الراكات")}${racks.map((r) => opt(r, f.rack)).join("")}</select>
      <select id="f-status" aria-label="الحالة">${opt("", f.status, "كل الحالات")}${STATUSES.map((s) => opt(s, f.status)).join("")}</select>
      <label class="check"><input id="f-review" type="checkbox" ${f.review ? "checked" : ""}> تحتاج مراجعة</label>
      <button class="btn ghost" data-action="reset-filters" title="مسح التصفية">${icon("x", 18)}<span class="hide-sm">مسح</span></button>
      <span class="spacer"></span>
      ${canEdit() ? `<button class="btn primary" data-action="add">${icon("plus", 18)}إضافة كاميرا</button>
      <button class="btn" data-action="import">${icon("upload", 18)}<span class="hide-sm">استيراد</span></button>` : ""}
      <button class="btn" data-action="export">${icon("download", 18)}<span class="hide-sm">تصدير Excel</span></button>
    </div>
    <div id="table-area"></div>`;
  refreshTable();
}

function refreshTable() {
  const area = $("#table-area");
  if (!area) return;
  const list = filteredCameras();
  const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  if (state.page > pages) state.page = pages;
  const start = (state.page - 1) * PAGE_SIZE;
  const rows = list.slice(start, start + PAGE_SIZE);
  const th = (key, label) => {
    const on = state.sort.key === key;
    return `<th class="sortable ${on ? "sorted" : ""}" data-action="sort" data-key="${key}">${label}<span class="arrow">${on ? (state.sort.dir > 0 ? "▲" : "▼") : ""}</span></th>`;
  };
  area.innerHTML = `
    <div class="result-info"><b>${list.length}</b> كاميرا${list.length !== state.cameras.length ? ` من أصل ${state.cameras.length}` : ""}</div>
    ${rows.length ? `<div class="table-wrap"><table class="tbl">
      <thead><tr><th>#</th>${th("name", "اسم الكاميرا")}${th("ip", "عنوان IP")}${th("sub_rack", "الراك الفرعي")}<th>المنفذ</th><th>الموقع / القسم</th>${th("status", "الحالة")}<th class="actions-col">إجراءات</th></tr></thead>
      <tbody>${rows.map((c, i) => `
        <tr data-id="${c.id}" data-action="view">
          <td data-label="#" class="num">${start + i + 1}</td>
          <td data-label="الاسم" class="name"><bdi>${esc(c.name)}</bdi>${c.needs_review ? `<span class="warn-ic" title="${esc(c.review_reason || "تحتاج مراجعة")}">${icon("alert", 16)}</span>` : ""}</td>
          <td data-label="IP">${c.ip ? `<span class="ltr">${esc(c.ip)}</span>` : `<span class="muted">—</span>`}</td>
          <td data-label="الراك"><span class="chip"><bdi>${esc(c.sub_rack)}</bdi></span></td>
          <td data-label="المنفذ">${c.port ? `<span class="ltr">${esc(c.port)}</span>` : `<span class="muted">—</span>`}</td>
          <td data-label="الموقع" class="loc">${c.location ? `<bdi>${esc(c.location)}</bdi>` : `<span class="muted">—</span>`}</td>
          <td data-label="الحالة"><span class="badge ${STATUS_CLASS[c.status]}">${esc(c.status)}</span></td>
          <td data-label="إجراءات" class="actions-col">
            <button class="icon-btn" data-action="view" data-id="${c.id}" title="التفاصيل">${icon("eye", 18)}</button>
            ${canEdit() ? `<button class="icon-btn" data-action="edit" data-id="${c.id}" title="تعديل">${icon("edit", 18)}</button>` : ""}
            ${isAdmin() ? `<button class="icon-btn danger" data-action="delete" data-id="${c.id}" title="حذف">${icon("trash", 18)}</button>` : ""}
          </td></tr>`).join("")}</tbody></table></div>
      ${pages > 1 ? `<div class="pager"><button class="btn" data-action="page" data-p="${state.page - 1}" ${state.page <= 1 ? "disabled" : ""}>السابق</button>
        <span>صفحة ${state.page} من ${pages}</span>
        <button class="btn" data-action="page" data-p="${state.page + 1}" ${state.page >= pages ? "disabled" : ""}>التالي</button></div>` : ""}`
    : `<div class="empty">${icon("search", 40)}<p>لا توجد كاميرات مطابقة للبحث أو التصفية.</p></div>`}`;
}

/* ============================ تفاصيل الكاميرا ============================ */
const FIELD_LABELS = { floor_group: "الطابق/المجموعة", sub_rack: "الراك الفرعي", name: "الاسم", ip: "IP", port: "المنفذ", location: "الموقع", status: "الحالة", notes: "ملاحظات", needs_review: "تحتاج مراجعة", review_reason: "سبب المراجعة" };

async function openDetails(id) {
  const c = state.cameras.find((x) => x.id === id);
  if (!c) return;
  const kv = (label, val, ltr) => `<div class="kv"><span>${label}</span><div ${ltr ? 'class="ltr"' : ""}>${val ? esc(val) : '<span class="muted">—</span>'}</div></div>`;
  openModal(`${modalHead("تفاصيل الكاميرا", "camera")}
    <div class="modal-body">
      <div class="detail-top"><div><h3 dir="auto">${esc(c.name)}</h3><span class="badge ${STATUS_CLASS[c.status]}">${esc(c.status)}</span></div>
        ${c.ip ? `<button class="btn" data-action="copy" data-text="${esc(c.ip)}">${icon("copy", 18)}نسخ IP</button>` : ""}</div>
      ${c.needs_review ? `<div class="alert warn">${icon("alert", 18)} تحتاج مراجعة: ${esc(c.review_reason || "")}</div>` : ""}
      <div class="kv-grid">
        ${kv("عنوان IP", c.ip, true)}${kv("منفذ السويتش", c.port, true)}
        ${kv("الراك الفرعي", c.sub_rack)}${kv("الطابق / المجموعة", GROUP_LABEL[c.floor_group] || c.floor_group)}
        ${kv("الموقع / القسم", c.location)}${kv("الخلية في ملف Excel الأصلي", c.source_cell, true)}
      </div>
      ${kv("ملاحظات", c.notes)}
      ${kv("النص الأصلي في ملف Excel", c.raw_detail)}
      <div class="kv-grid">${kv("أُنشئت", fmtDate(c.created_at))}${kv("آخر تعديل", fmtDate(c.updated_at))}</div>
      ${canEdit() ? `<h4 class="sub-title">${icon("history", 18)} سجل التعديلات</h4><div id="history" class="history muted">جارٍ التحميل…</div>` : ""}
    </div>
    <div class="modal-foot">
      ${canEdit() ? `<button class="btn primary" data-action="edit" data-id="${c.id}">${icon("edit", 18)}تعديل</button>` : ""}
      <button class="btn" data-action="close">إغلاق</button>
    </div>`, "wide");
  if (canEdit()) {
    try {
      const h = await Cameras.history(id);
      const box = $("#history");
      if (!box) return;
      const act = { INSERT: "إضافة", UPDATE: "تعديل", DELETE: "حذف" };
      box.classList.remove("muted");
      box.innerHTML = h.length ? h.map((e) => {
        let diff = "";
        if (e.action === "UPDATE" && e.old_data && e.new_data) {
          diff = Object.keys(FIELD_LABELS).filter((k) => String(e.old_data[k] ?? "") !== String(e.new_data[k] ?? ""))
            .map((k) => `<li><b>${FIELD_LABELS[k]}</b>: <s>${esc(e.old_data[k] || "—")}</s> ← ${esc(e.new_data[k] || "—")}</li>`).join("");
        }
        return `<div class="hist-item"><div><b>${act[e.action] || e.action}</b> · ${esc(e.user_email || "النظام")} · <span class="muted">${fmtDate(e.at)}</span></div>${diff ? `<ul>${diff}</ul>` : ""}</div>`;
      }).join("") : `<span class="muted">لا يوجد سجل (البيانات الأولية رُفعت قبل تفعيل السجل أو عبر المدير).</span>`;
    } catch (e) { const box = $("#history"); if (box) box.textContent = "تعذر تحميل السجل"; }
  }
}

/* ============================ إضافة / تعديل ============================ */
function openForm(id = null) {
  if (!canEdit()) return;
  const c = id ? state.cameras.find((x) => x.id === id) : { floor_group: state.filters.floor || "", sub_rack: state.filters.rack || "", name: "", ip: "", port: "", location: "", status: "غير محدد", notes: "", needs_review: false };
  if (!c) return;
  const racks = [...new Set(state.cameras.map((x) => x.sub_rack))];
  const floors = [...new Set(state.cameras.map((x) => x.floor_group))];
  openModal(`${modalHead(id ? "تعديل كاميرا" : "إضافة كاميرا جديدة", id ? "edit" : "plus")}
    <form id="camera-form" data-id="${id || ""}" novalidate>
      <div class="modal-body form-grid">
        <label class="field"><span>اسم الكاميرا <em>*</em></span><input name="name" required value="${esc(c.name)}" dir="auto"></label>
        <label class="field"><span>عنوان IP</span><input name="ip" value="${esc(c.ip)}" dir="ltr" placeholder="172.28.x.x" inputmode="decimal"></label>
        <label class="field"><span>الراك الفرعي <em>*</em></span><input name="sub_rack" required list="dl-racks" value="${esc(c.sub_rack)}" dir="auto"></label>
        <label class="field"><span>الطابق / المجموعة</span><input name="floor_group" list="dl-floors" value="${esc(c.floor_group)}" dir="auto"></label>
        <label class="field"><span>منفذ السويتش</span><input name="port" value="${esc(c.port)}" dir="ltr" placeholder="sw2p5"></label>
        <label class="field"><span>الحالة</span><select name="status">${STATUSES.map((s) => `<option ${s === c.status ? "selected" : ""}>${s}</option>`).join("")}</select></label>
        <label class="field span2"><span>الموقع / القسم</span><input name="location" value="${esc(c.location)}" dir="auto"></label>
        <label class="field span2"><span>ملاحظات</span><textarea name="notes" rows="3" dir="auto">${esc(c.notes)}</textarea></label>
        <label class="check span2"><input type="checkbox" name="needs_review" ${c.needs_review ? "checked" : ""}> تحتاج مراجعة</label>
        <datalist id="dl-racks">${racks.map((r) => `<option value="${esc(r)}">`).join("")}</datalist>
        <datalist id="dl-floors">${floors.map((r) => `<option value="${esc(r)}">`).join("")}</datalist>
        <div id="form-error" class="alert error span2" hidden></div>
      </div>
      <div class="modal-foot"><button class="btn primary" type="submit">${icon("check", 18)}حفظ</button><button class="btn" type="button" data-action="close">إلغاء</button></div>
    </form>`);
}

async function saveCameraForm(form) {
  const id = form.dataset.id;
  const fd = new FormData(form);
  const row = {};
  ["name", "ip", "sub_rack", "floor_group", "port", "location", "notes"].forEach((k) => (row[k] = String(fd.get(k) || "").trim()));
  row.status = fd.get("status");
  row.needs_review = fd.has("needs_review");
  const err = $("#form-error");
  const fail = (m) => { err.textContent = m; err.hidden = false; };
  if (!row.name) return fail("اسم الكاميرا مطلوب.");
  if (!row.sub_rack) return fail("الراك الفرعي مطلوب.");
  if (row.ip && !IPV4.test(row.ip)) return fail("عنوان IP غير صالح. مثال صحيح: 172.28.10.89");
  const dup = row.ip && state.cameras.find((c) => c.ip === row.ip && c.id !== id);
  if (dup && !confirm(`عنوان IP ${row.ip} مستخدم مسبقاً للكاميرا «${dup.name}» في الراك ${dup.sub_rack}. هل تريد الحفظ رغم التكرار؟`)) return;
  if (!row.needs_review) row.review_reason = "";
  await guard(async () => {
    if (id) {
      const saved = await Cameras.update(id, row);
      state.cameras = state.cameras.map((c) => (c.id === id ? saved : c));
    } else {
      row.sort_index = Math.max(0, ...state.cameras.map((c) => c.sort_index)) + 1;
      state.cameras.push(await Cameras.create(row));
    }
    closeModal();
    toast(id ? "تم حفظ التعديلات" : "تمت إضافة الكاميرا");
    state.view === "cameras" ? renderCameras() : renderDashboard();
  }, form.querySelector("[type=submit]"));
}

function openDelete(id) {
  const c = state.cameras.find((x) => x.id === id);
  if (!c || !isAdmin()) return;
  openModal(`${modalHead("تأكيد الحذف", "trash")}
    <div class="modal-body"><p>سيتم حذف الكاميرا <b dir="auto">${esc(c.name)}</b> من الراك <b dir="auto">${esc(c.sub_rack)}</b> نهائياً. يبقى أثر الحذف في سجل التعديلات.</p></div>
    <div class="modal-foot"><button class="btn danger" data-action="confirm-delete" data-id="${id}">${icon("trash", 18)}حذف نهائي</button><button class="btn" data-action="close">إلغاء</button></div>`);
}

/* ============================ الاستيراد ============================ */
let importPlan = null;
const IMPORT_COLS = ["floor_group", "sub_rack", "name", "ip", "port", "location", "status", "notes", "raw_detail", "source_cell", "needs_review", "review_reason"];

function openImport() {
  if (!canEdit()) return;
  importPlan = null;
  openModal(`${modalHead("استيراد من Excel", "upload")}
    <div class="modal-body">
      <p class="muted">الأفضل أن تصدّر الملف من النظام (زر «تصدير Excel»)، تعدّله، ثم تستورده هنا. الأعمدة المطلوبة: <b>اسم الكاميرا</b> و<b>الراك الفرعي</b>.</p>
      <ul class="muted small"><li>الصف الذي يحمل «المعرّف» يُحدَّث مباشرة.</li><li>الصف بدون معرّف يُطابَق باسم الكاميرا + الراك الفرعي إن كان فريداً، وإلا يُضاف كاميرا جديدة.</li><li>لا يُحذف أي شيء بالاستيراد، ولا تُمسّ الكاميرات غير الموجودة في الملف.</li></ul>
      <label class="dropzone">${icon("upload", 32)}<span>اختر ملف Excel أو CSV</span><input type="file" id="import-file" accept=".xlsx,.xls,.csv" hidden></label>
      <div id="import-preview"></div>
    </div>
    <div class="modal-foot"><button class="btn primary" id="import-apply" data-action="import-apply" disabled>تأكيد الاستيراد</button><button class="btn" data-action="close">إلغاء</button></div>`, "wide");
}

function planImport(rows) {
  const used = new Set();
  const byId = new Map(state.cameras.map((c) => [c.id, c]));
  const byKey = new Map();
  state.cameras.forEach((c) => { const k = `${c.sub_rack}||${c.name}`; byKey.set(k, [...(byKey.get(k) || []), c]); });
  let next = Math.max(0, ...state.cameras.map((c) => c.sort_index)) + 1;
  const inserts = [], updates = []; let unchanged = 0;
  for (const r of rows) {
    let existing = r.id && byId.get(r.id);
    if (!existing) {
      const m = byKey.get(`${r.sub_rack}||${r.name}`);
      if (m && m.length === 1 && !used.has(m[0].id)) existing = m[0];
    }
    if (existing && !used.has(existing.id)) {
      used.add(existing.id);
      const merged = { id: existing.id, sort_index: existing.sort_index };
      IMPORT_COLS.forEach((k) => { merged[k] = k in r && !(r[k] === "" && ["raw_detail", "source_cell"].includes(k)) ? r[k] : existing[k]; });
      if (!merged.needs_review) merged.review_reason = "";
      const changed = IMPORT_COLS.some((k) => String(merged[k] ?? "") !== String(existing[k] ?? ""));
      changed ? updates.push(merged) : unchanged++;
    } else {
      const n = { sort_index: next++ };
      IMPORT_COLS.forEach((k) => { n[k] = k === "needs_review" ? !!r[k] : (r[k] ?? (k === "status" ? "غير محدد" : "")); });
      if (!n.needs_review) n.review_reason = "";
      inserts.push(n);
    }
  }
  return { inserts, updates, unchanged };
}

async function handleImportFile(file) {
  const box = $("#import-preview");
  box.innerHTML = `<p class="muted">جارٍ قراءة الملف…</p>`;
  try {
    const res = await parseImportFile(file);
    const list = (arr) => arr.length ? `<ul class="small">${arr.slice(0, 8).map((e) => `<li>${esc(e)}</li>`).join("")}${arr.length > 8 ? `<li>… و${arr.length - 8} أخرى</li>` : ""}</ul>` : "";
    if (!res.rows.length) { box.innerHTML = `<div class="alert error">${res.errors.map(esc).join("<br>") || "لا توجد صفوف صالحة."}</div>`; return; }
    importPlan = planImport(res.rows);
    box.innerHTML = `
      <div class="import-stats">
        <div><b>${importPlan.inserts.length}</b><span>كاميرا جديدة</span></div>
        <div><b>${importPlan.updates.length}</b><span>سيتم تحديثها</span></div>
        <div><b>${importPlan.unchanged}</b><span>بدون تغيير</span></div>
        <div><b>${res.errors.length}</b><span>صفوف مرفوضة</span></div>
      </div>
      ${res.errors.length ? `<div class="alert error"><b>صفوف مرفوضة:</b>${list(res.errors)}</div>` : ""}
      ${res.warnings.length ? `<div class="alert warn"><b>تنبيهات:</b>${list(res.warnings)}</div>` : ""}
      ${res.ignoredColumns.length ? `<p class="muted small">أعمدة تم تجاهلها: ${res.ignoredColumns.map(esc).join("، ")}</p>` : ""}`;
    $("#import-apply").disabled = !(importPlan.inserts.length || importPlan.updates.length);
  } catch (e) { box.innerHTML = `<div class="alert error">تعذرت قراءة الملف: ${esc(e.message)}</div>`; }
}

async function applyImport(btn) {
  if (!importPlan) return;
  await guard(async () => {
    if (importPlan.inserts.length) await Cameras.insertMany(importPlan.inserts);
    if (importPlan.updates.length) await Cameras.upsertMany(importPlan.updates);
    state.cameras = await Cameras.all();
    const n = importPlan.inserts.length, u = importPlan.updates.length;
    importPlan = null;
    closeModal();
    toast(`تم الاستيراد: ${n} جديدة، ${u} محدّثة`);
    state.view === "cameras" ? renderCameras() : renderDashboard();
  }, btn);
}

/* ============================ المستخدمون ============================ */
async function renderUsers() {
  $("#view").innerHTML = `<p class="muted">جارٍ التحميل…</p>`;
  try {
    const users = await Profiles.all();
    $("#view").innerHTML = `
      <section class="card">
        <h2 class="card-title">المستخدمون</h2>
        <div class="table-wrap"><table class="tbl">
          <thead><tr><th>الاسم</th><th>البريد الإلكتروني</th><th>الدور</th><th>الحساب</th></tr></thead>
          <tbody>${users.map((u) => {
            const me = u.id === state.user.id;
            return `<tr><td data-label="الاسم">${esc(u.full_name || "—")}${me ? ' <span class="chip">أنت</span>' : ""}</td>
              <td data-label="البريد"><span class="ltr">${esc(u.email || "")}</span></td>
              <td data-label="الدور"><select data-user-role="${u.id}" ${me ? "disabled" : ""}>${Object.entries(ROLE_LABEL).map(([k, l]) => `<option value="${k}" ${u.role === k ? "selected" : ""}>${l}</option>`).join("")}</select></td>
              <td data-label="الحساب"><label class="check"><input type="checkbox" data-user-active="${u.id}" ${u.active ? "checked" : ""} ${me ? "disabled" : ""}> فعّال</label></td></tr>`;
          }).join("")}</tbody></table></div>
      </section>
      <section class="card">
        <h2 class="card-title">الصلاحيات</h2>
        <ul class="perm">
          <li><b>مدير:</b> كل شيء — إضافة وتعديل وحذف الكاميرات، الاستيراد والتصدير، وإدارة المستخدمين.</li>
          <li><b>محرر:</b> عرض وإضافة وتعديل الكاميرات، الاستيراد والتصدير، وعرض سجل التعديلات. بدون حذف.</li>
          <li><b>عارض:</b> عرض وبحث وتصدير فقط.</li>
        </ul>
        <h3 class="sub-title">لإضافة مستخدم جديد</h3>
        <p class="muted">من لوحة Supabase: <b>Authentication ← Users ← Add user</b> (بريد وكلمة مرور). يظهر هنا تلقائياً بدور «عارض»، ثم غيّر دوره من القائمة أعلاه. لتعطيل مستخدم أزل علامة «فعّال».</p>
      </section>`;
  } catch (e) { $("#view").innerHTML = `<div class="alert error">${esc(e.message)}</div>`; }
}

function openPassword() {
  openModal(`${modalHead("تغيير كلمة المرور", "shield")}
    <form id="password-form"><div class="modal-body">
      <label class="field"><span>كلمة المرور الجديدة (8 أحرف على الأقل)</span><input type="password" name="p1" minlength="8" required autocomplete="new-password" dir="ltr"></label>
      <label class="field"><span>تأكيد كلمة المرور</span><input type="password" name="p2" minlength="8" required autocomplete="new-password" dir="ltr"></label>
      <div id="pw-error" class="alert error" hidden></div>
    </div><div class="modal-foot"><button class="btn primary" type="submit">حفظ</button><button class="btn" type="button" data-action="close">إلغاء</button></div></form>`);
}

/* ============================ الأحداث ============================ */
document.addEventListener("click", async (e) => {
  const t = e.target.closest("[data-action]");
  if (!t) return;
  const a = t.dataset.action, id = t.dataset.id || t.closest("[data-id]")?.dataset.id;
  if (a === "view" && t.tagName === "TR" && e.target.closest("button")) return; // أزرار الصف لها معالجها
  switch (a) {
    case "close": closeModal(); break;
    case "logout": await Auth.signOut(); renderLogin(); break;
    case "password": openPassword(); break;
    case "view": openDetails(id); break;
    case "edit": openForm(id); break;
    case "add": openForm(); break;
    case "delete": openDelete(id); break;
    case "confirm-delete":
      await guard(async () => {
        await Cameras.remove(id);
        state.cameras = state.cameras.filter((c) => c.id !== id);
        closeModal(); toast("تم حذف الكاميرا"); refreshTable();
      }, t);
      break;
    case "copy":
      try { await navigator.clipboard.writeText(t.dataset.text); toast("تم النسخ"); } catch { toast("تعذر النسخ", "error"); }
      break;
    case "sort": {
      const k = t.dataset.key;
      state.sort = { key: k, dir: state.sort.key === k ? -state.sort.dir : 1 };
      refreshTable(); break;
    }
    case "page": state.page = +t.dataset.p; refreshTable(); $("#table-area").scrollIntoView({ block: "start" }); break;
    case "reset-filters":
      state.filters = { q: "", floor: "", rack: "", status: "", review: false }; state.page = 1; renderCameras(); break;
    case "go-rack":
      state.filters = { q: "", floor: t.dataset.floor, rack: t.dataset.rack, status: "", review: false }; state.page = 1;
      location.hash = "#/cameras"; break;
    case "go-review":
      state.filters = { q: "", floor: "", rack: "", status: "", review: true }; state.page = 1;
      location.hash = "#/cameras"; break;
    case "export": {
      const list = filteredCameras();
      if (!list.length) return toast("لا توجد بيانات للتصدير", "error");
      exportCameras(list); break;
    }
    case "import": openImport(); break;
    case "import-apply": applyImport(t); break;
  }
});

let searchTimer;
document.addEventListener("input", (e) => {
  if (e.target.id === "f-q") {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { state.filters.q = e.target.value; state.page = 1; refreshTable(); }, 150);
  }
});

document.addEventListener("change", async (e) => {
  const t = e.target;
  if (t.id === "f-floor") { state.filters.floor = t.value; state.filters.rack = ""; state.page = 1; renderCameras(); }
  else if (t.id === "f-rack") { state.filters.rack = t.value; state.page = 1; refreshTable(); }
  else if (t.id === "f-status") { state.filters.status = t.value; state.page = 1; refreshTable(); }
  else if (t.id === "f-review") { state.filters.review = t.checked; state.page = 1; refreshTable(); }
  else if (t.id === "import-file" && t.files[0]) handleImportFile(t.files[0]);
  else if (t.dataset.userRole || t.dataset.userActive) {
    const id = t.dataset.userRole || t.dataset.userActive;
    const patch = t.dataset.userRole ? { role: t.value } : { active: t.checked };
    await guard(async () => { await Profiles.update(id, patch); toast("تم تحديث المستخدم"); });
  }
});

document.addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target;
  if (f.id === "login-form") {
    const fd = new FormData(f);
    const btn = f.querySelector("[type=submit]");
    btn.disabled = true;
    try {
      const { user } = await Auth.signIn(String(fd.get("email")).trim(), String(fd.get("password")));
      await loadApp(user);
    } catch (err) {
      const bad = /invalid|credentials/i.test(err.message);
      renderLogin(bad ? "البريد الإلكتروني أو كلمة المرور غير صحيحة." : err.message);
    }
  } else if (f.id === "camera-form") saveCameraForm(f);
  else if (f.id === "password-form") {
    const fd = new FormData(f); const box = $("#pw-error");
    if (fd.get("p1") !== fd.get("p2")) { box.textContent = "كلمتا المرور غير متطابقتين."; box.hidden = false; return; }
    await guard(async () => { await Auth.changePassword(String(fd.get("p1"))); closeModal(); toast("تم تغيير كلمة المرور"); }, f.querySelector("[type=submit]"));
  }
});

document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeModal(); });

/* ============================ التشغيل ============================ */
(async function boot() {
  if (!isConfigured) return renderSetupNeeded();
  try {
    const s = await Auth.session();
    if (!s) renderLogin(); else await loadApp(s.user);
    Auth.onChange((sess) => { if (!sess && state.profile) renderLogin("انتهت الجلسة. سجّل الدخول من جديد."); });
  } catch (e) { console.error(e); renderLogin("تعذر الاتصال بالخادم: " + e.message); }
})();
