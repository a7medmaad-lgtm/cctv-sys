// استيراد وتصدير Excel (مكتبة SheetJS محمّلة عالمياً باسم XLSX)

export const STATUSES = ["شغال", "ملغي", "عاطل", "غير محدد"];

// (الحقل في القاعدة، عنوان العمود في الملف، مرادفات مقبولة عند الاستيراد)
const FIELDS = [
  ["id", "المعرّف", ["id", "المعرف"]],
  ["floor_group", "الطابق / المجموعة", ["floor_group", "الطابق", "المجموعة", "الطابق/المجموعة"]],
  ["sub_rack", "الراك الفرعي", ["sub_rack", "الراك", "راك", "rack", "sub rack"]],
  ["name", "اسم الكاميرا", ["name", "الاسم", "اسم", "camera", "camera name"]],
  ["ip", "عنوان IP", ["ip", "ip address", "العنوان"]],
  ["port", "المنفذ", ["port", "منفذ", "المنفذ في السويتش"]],
  ["location", "الموقع / القسم", ["location", "الموقع", "القسم", "الموقع/القسم"]],
  ["status", "الحالة", ["status", "حالة"]],
  ["notes", "ملاحظات", ["notes", "ملاحظة"]],
  ["raw_detail", "النص الأصلي", ["raw_detail", "النص الاصلي"]],
  ["source_cell", "الخلية الأصلية", ["source_cell"]],
  ["needs_review", "يحتاج مراجعة", ["needs_review", "مراجعة"]],
  ["review_reason", "سبب المراجعة", ["review_reason"]],
];

const norm = (s) => String(s ?? "").trim().toLowerCase().replace(/\s+/g, " ");
const HEADER_MAP = new Map();
FIELDS.forEach(([key, label, alts]) => [key, label, ...alts].forEach((a) => HEADER_MAP.set(norm(a), key)));

export const IPV4 = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/;

function normStatus(v) {
  const s = norm(v);
  if (STATUSES.includes(String(v ?? "").trim())) return String(v).trim();
  if (["working", "normal", "active", "ok"].includes(s)) return "شغال";
  if (["cancel", "cancelled", "canceled"].includes(s)) return "ملغي";
  if (["problem", "faulty", "broken"].includes(s)) return "عاطل";
  return "غير محدد";
}
const truthy = (v) => ["true", "1", "نعم", "yes", "y", "✓"].includes(norm(v));

export function exportCameras(rows, filename = "cctv-cameras") {
  const data = rows.map((r) => {
    const o = {};
    FIELDS.forEach(([key, label]) => {
      o[label] = key === "needs_review" ? (r[key] ? "نعم" : "لا") : (r[key] ?? "");
    });
    return o;
  });
  const ws = XLSX.utils.json_to_sheet(data, { header: FIELDS.map((f) => f[1]) });
  ws["!cols"] = [{ wch: 8 }, { wch: 12 }, { wch: 12 }, { wch: 18 }, { wch: 16 }, { wch: 10 }, { wch: 34 }, { wch: 10 }, { wch: 30 }, { wch: 34 }, { wch: 10 }, { wch: 10 }, { wch: 24 }];

  // ورقة ملخص: عدد الكاميرات حسب الراك
  const counts = new Map();
  rows.forEach((r) => {
    const k = `${r.floor_group}||${r.sub_rack}`;
    counts.set(k, (counts.get(k) || 0) + 1);
  });
  const summary = [...counts.entries()].map(([k, n]) => {
    const [g, rack] = k.split("||");
    return { "الطابق / المجموعة": g, "الراك الفرعي": rack, "عدد الكاميرات": n };
  });
  summary.push({ "الطابق / المجموعة": "", "الراك الفرعي": "المجموع", "عدد الكاميرات": rows.length });
  const ws2 = XLSX.utils.json_to_sheet(summary);
  ws2["!cols"] = [{ wch: 18 }, { wch: 16 }, { wch: 14 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "الكاميرات");
  XLSX.utils.book_append_sheet(wb, ws2, "ملخص الراكات");
  wb.Workbook = { Views: [{ RTL: true }] };
  const d = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `${filename}-${d}.xlsx`);
}

// يقرأ ملف Excel/CSV ويحوّله إلى صفوف بحقول القاعدة. يرجع { rows, errors (أسطر مرفوضة), warnings, ignoredColumns }
export async function parseImportFile(file) {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array" });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const raw = XLSX.utils.sheet_to_json(ws, { defval: "", raw: false });
  const errors = [];
  const warnings = [];
  const ignored = new Set();
  if (!raw.length) return { rows: [], errors: ["الملف فارغ"], warnings: [], ignoredColumns: [] };

  const keys = Object.keys(raw[0]);
  const map = {};
  keys.forEach((k) => {
    const f = HEADER_MAP.get(norm(k));
    if (f) map[k] = f; else ignored.add(k);
  });
  const mapped = new Set(Object.values(map));
  if (!mapped.has("name") || !mapped.has("sub_rack")) {
    return { rows: [], errors: ["الملف يجب أن يحتوي على عمودي «اسم الكاميرا» و«الراك الفرعي» على الأقل. يُفضّل تصدير ملف من النظام واستخدامه كقالب."], warnings: [], ignoredColumns: [...ignored] };
  }

  const rows = [];
  raw.forEach((r, i) => {
    const o = {};
    for (const [k, f] of Object.entries(map)) o[f] = String(r[k] ?? "").trim();
    if (!o.name && !o.sub_rack && !o.ip) return; // صف فارغ
    const line = i + 2;
    if (!o.name) { errors.push(`السطر ${line}: اسم الكاميرا فارغ`); return; }
    if (!o.sub_rack) { errors.push(`السطر ${line}: الراك الفرعي فارغ (${o.name})`); return; }
    if (o.ip && !IPV4.test(o.ip)) warnings.push(`السطر ${line}: عنوان IP غير صالح «${o.ip}» (سيُستورد كما هو للمراجعة)`);
    // لا نكتب فوق قيمة لم تكن موجودة كعمود في الملف
    if (mapped.has("status")) o.status = normStatus(o.status);
    if (mapped.has("needs_review")) o.needs_review = truthy(o.needs_review);
    o._line = line;
    rows.push(o);
  });
  return { rows, errors, warnings, ignoredColumns: [...ignored] };
}
