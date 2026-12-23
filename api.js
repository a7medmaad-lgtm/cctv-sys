// طبقة الوصول للبيانات: كل الاتصال بالخادم يمر من هنا.
// لتغيير مزوّد التخزين مستقبلاً يكفي استبدال هذا الملف دون المساس بالواجهة.
import { CONFIG } from "./config.js";

export const isConfigured =
  CONFIG.SUPABASE_URL.startsWith("https://") &&
  !CONFIG.SUPABASE_URL.includes("YOUR-PROJECT") &&
  !CONFIG.SUPABASE_ANON_KEY.includes("YOUR-ANON");

export const sb = isConfigured && window.supabase
  ? window.supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY)
  : null;

function check({ data, error }) {
  if (error) throw new Error(error.message || "حدث خطأ غير متوقع");
  return data;
}

export const Auth = {
  async session() { return check(await sb.auth.getSession()).session; },
  async signIn(email, password) { return check(await sb.auth.signInWithPassword({ email, password })); },
  async signOut() { await sb.auth.signOut(); },
  onChange(cb) { return sb.auth.onAuthStateChange((_e, s) => cb(s)); },
  async changePassword(password) { return check(await sb.auth.updateUser({ password })); },
};

export const Profiles = {
  async me(userId) {
    return check(await sb.from("profiles").select("*").eq("id", userId).maybeSingle());
  },
  async all() {
    return check(await sb.from("profiles").select("*").order("created_at"));
  },
  async update(id, patch) {
    return check(await sb.from("profiles").update(patch).eq("id", id).select().single());
  },
};

const COLS = "id,sort_index,floor_group,sub_rack,name,ip,port,location,status,notes,raw_detail,source_cell,needs_review,review_reason,created_at,updated_at";

export const Cameras = {
  // يجلب كل الكاميرات على دفعات (الحد الافتراضي 1000 صف في الطلب الواحد)
  async all() {
    const out = [];
    for (let from = 0; ; from += 1000) {
      const data = check(await sb.from("cameras").select(COLS)
        .order("sort_index").order("name").range(from, from + 999));
      out.push(...data);
      if (data.length < 1000) break;
    }
    return out;
  },
  async create(row) { return check(await sb.from("cameras").insert(row).select(COLS).single()); },
  async update(id, patch) { return check(await sb.from("cameras").update(patch).eq("id", id).select(COLS).single()); },
  async remove(id) { check(await sb.from("cameras").delete().eq("id", id)); },
  async insertMany(rows) {
    for (let i = 0; i < rows.length; i += 100) check(await sb.from("cameras").insert(rows.slice(i, i + 100)));
  },
  async upsertMany(rows) {
    for (let i = 0; i < rows.length; i += 100) check(await sb.from("cameras").upsert(rows.slice(i, i + 100), { onConflict: "id" }));
  },
  async history(id) {
    return check(await sb.from("audit_log").select("id,action,old_data,new_data,user_email,at")
      .eq("camera_id", id).order("at", { ascending: false }).limit(30));
  },
};

const SCOLS = "id,sort_index,fp_id,seq_no,name_ar,name_en,start_date,start_date_raw,shift,department,mother_name,phone,job_title,work_location,status,is_new,notes,source_row,needs_review,review_reason,created_at,updated_at";

// موظفو البصمة (صلاحية المدير فقط في قاعدة البيانات)
export const Staff = {
  async all() {
    const out = [];
    for (let from = 0; ; from += 1000) {
      const data = check(await sb.from("fingerprint_staff").select(SCOLS)
        .order("sort_index").range(from, from + 999));
      out.push(...data);
      if (data.length < 1000) break;
    }
    return out;
  },
  async create(row) { return check(await sb.from("fingerprint_staff").insert(row).select(SCOLS).single()); },
  async update(id, patch) { return check(await sb.from("fingerprint_staff").update(patch).eq("id", id).select(SCOLS).single()); },
  async remove(id) { check(await sb.from("fingerprint_staff").delete().eq("id", id)); },
  async insertMany(rows) {
    for (let i = 0; i < rows.length; i += 100) check(await sb.from("fingerprint_staff").insert(rows.slice(i, i + 100)));
  },
  async upsertMany(rows) {
    for (let i = 0; i < rows.length; i += 100) check(await sb.from("fingerprint_staff").upsert(rows.slice(i, i + 100), { onConflict: "id" }));
  },
  async history(id) {
    return check(await sb.from("staff_audit_log").select("id,action,old_data,new_data,user_email,at")
      .eq("staff_id", id).order("at", { ascending: false }).limit(30));
  },
};

// قوائم «حسابات النظام» (المدير فقط في قاعدة البيانات)
export const Lists = {
  async all(key) {
    const out = [];
    for (let from = 0; ; from += 1000) {
      const data = check(await sb.from("hospital_lists").select("id,list_key,sort_index,data,updated_at")
        .eq("list_key", key).order("sort_index").range(from, from + 999));
      out.push(...data);
      if (data.length < 1000) break;
    }
    return out;
  },
  async create(row) { return check(await sb.from("hospital_lists").insert(row).select("id,list_key,sort_index,data,updated_at").single()); },
  async update(id, patch) { return check(await sb.from("hospital_lists").update(patch).eq("id", id).select("id,list_key,sort_index,data,updated_at").single()); },
  async remove(id) { check(await sb.from("hospital_lists").delete().eq("id", id)); },
  async removeMany(ids) { for (let i = 0; i < ids.length; i += 100) check(await sb.from("hospital_lists").delete().in("id", ids.slice(i, i + 100))); },
  async insertMany(rows) { for (let i = 0; i < rows.length; i += 100) check(await sb.from("hospital_lists").insert(rows.slice(i, i + 100))); },
  async upsertMany(rows) { for (let i = 0; i < rows.length; i += 100) check(await sb.from("hospital_lists").upsert(rows.slice(i, i + 100), { onConflict: "id" })); },
};
