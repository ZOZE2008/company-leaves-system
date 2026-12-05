// =====================================================
// admin.js
// يعتمد على supabase.js اللي بيعرّف المتغير supabaseClient
// =====================================================

const db = typeof supabaseClient !== "undefined" ? supabaseClient : window.supabaseClient;

// لو عندك صفحة login.html فعّل الخيار ده (true) عشان يحوّل غير المسجلين
const REQUIRE_LOGIN = true;
const LOGIN_PAGE = "login.html";

let employeesList = [];
let companySettings = {
  bonus_min_remaining_days: 5,
  warning_limit_days: 15,
  hours_per_leave_day: 8
};

// ---------- أدوات مساعدة ----------

// تهريب النص قبل وضعه داخل innerHTML (حماية من XSS)
function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// حماية CSV من الصيغ الخبيثة في Excel
function protectCsvText(value) {
  const text = String(value ?? "");
  return /^[=+\-@]/.test(text) ? "'" + text : text;
}

// رقم مع قيمة افتراضية (بيقبل 0 كقيمة صحيحة، عكس || )
function numOr(value, fallback) {
  if (value === null || value === undefined || value === "") return fallback;
  const n = Number(value);
  return Number.isNaN(n) ? fallback : n;
}

// ---------- الخطوة 1: جلب البيانات ----------
async function loadAdminDashboard() {
  if (!db) {
    console.error("لم يتم العثور على supabaseClient. تأكد من تحميل supabase.js قبل admin.js");
    return;
  }

    if (REQUIRE_LOGIN) {
    const { data: { session } } = await db.auth.getSession();
    if (!session) {
      window.location.href = LOGIN_PAGE;
      return;
    }

    // لازم يكون مدير
    const { data: me } = await db
      .from("employees")
      .select("role")
      .eq("auth_id", session.user.id)
      .single();

    if (!me || me.role !== "admin") {
      window.location.href = "employee.html";
      return;
    }
  }

  // بداية سنة جديدة: القاعدة بتتأكد إنها بتتنفذ مرة واحدة بس في السنة
  const { error: yearError } = await db.rpc("start_new_year_if_due");
  if (yearError) {
    console.error("خطأ في فحص السنة الجديدة:", yearError.message);
  }

  const { data: settingsData, error: settingsError } = await db
    .from("company_settings")
    .select("bonus_amount, bonus_min_remaining_days, warning_limit_days, updated_at, hours_per_leave_day")
    .eq("id", 1)
    .single();

  if (settingsError) {
    console.error("خطأ في جلب company_settings:", settingsError.message);
  } else if (settingsData) {
    companySettings = { ...companySettings, ...settingsData };
  }

  const { data: empData, error: empError } = await db
    .from("employees")
    .select("id, auth_id, full_name, email, role, total_annual_days, used_days, remaining_days, base_salary, permission_hours, manual_bonus, job_title")
    .order("id", { ascending: true });

  if (empError) {
    console.error("خطأ في جلب employees:", empError.message);
    return;
  }

  employeesList = empData || [];
  await applyHiddenBonuses();
renderPendingBonuses();
fillAlertOptions();
fillSettingsForm();
fillBonusOptions();
fillEditOptions();
populateLeaveEmployeesDropdown();
renderEmployeesTable();
fillNotificationLogOptions();
await loadNotificationLog();
}
// ---------- إعدادات الشركة (المدير) ----------
function fillSettingsForm() {
  const totalEl = document.getElementById("setting_total_days");
  const minEl = document.getElementById("setting_bonus_min");
  const addFormTotal = document.getElementById("total_annual_days");

  // الرصيد الكلي: ناخده من أول موظف (لأنه متطبق على الكل)
  const currentTotal = employeesList.length > 0
    ? numOr(employeesList[0].total_annual_days, 21)
    : 21;

  if (totalEl) totalEl.value = currentTotal;
  if (minEl) minEl.value = numOr(companySettings.bonus_min_remaining_days, 5);
  if (addFormTotal) addFormTotal.value = currentTotal;
}

async function saveCompanySettings(event) {
  event.preventDefault();

  const totalDays = Number(document.getElementById("setting_total_days").value);
  const bonusMin = Number(document.getElementById("setting_bonus_min").value);

  if ([totalDays, bonusMin].some((n) => Number.isNaN(n) || n < 0)) {
    alert("يرجى إدخال أرقام صحيحة (صفر أو أكثر)");
    return;
  }

  if (!confirm(`سيتم تغيير الحد الأقصى للإجازات إلى ${totalDays} يوم لجميع الموظفين. هل تريد المتابعة؟`)) {
    return;
  }

  // 1) حفظ حد البونص
  const { error: settingsError } = await db
    .from("company_settings")
    .update({ bonus_min_remaining_days: bonusMin })
    .eq("id", 1);

  if (settingsError) {
    alert("تعذر حفظ الإعدادات: " + settingsError.message);
    return;
  }

  // 2) تطبيق الرصيد الكلي على كل الموظفين
  const { error: empError } = await db
    .from("employees")
    .update({ total_annual_days: totalDays })
    .not("id", "is", null);

  if (empError) {
    alert("تم حفظ حد البونص، لكن تعذر تغيير الرصيد الكلي: " + empError.message);
    return;
  }

  alert("تم حفظ الإعدادات");
  await loadAdminDashboard();
}

// ---------- الخطوة 2: حساب الشارات والراتب الصافي ----------
function calculateEmployeeStats(emp) {
  const baseSalary = Number(emp.base_salary) || 0;
  const totalAnnualDays = Number(emp.total_annual_days) || 0;
  const usedDays = Number(emp.used_days) || 0;
  const permissionHours = Number(emp.permission_hours) || 0;

  const hoursPerLeaveDay = numOr(companySettings.hours_per_leave_day, 8) || 8;
  const warningLimitDays = numOr(companySettings.warning_limit_days, 15);
  const bonusMinRemainingDays = numOr(companySettings.bonus_min_remaining_days, 5);

  // الأذونات تتحول لأيام وتتحسب مع المستهلك
  const extraDays = Math.floor(permissionHours / hoursPerLeaveDay);
  const effectiveUsedDays = usedDays + extraDays;
  const effectiveRemainingDays = totalAnnualDays - effectiveUsedDays;
  const dailyRate = baseSalary / 30;

  let deduction = 0;
  const bonus = Number(emp.manual_bonus) || 0; // المدير هو اللي بيحدده
  const badges = [];

  // خصم لو الرصيد الفعلي بالسالب
  if (effectiveRemainingDays < 0) {
    deduction = Math.abs(effectiveRemainingDays) * dailyRate;
  }

  const bonusEligible = effectiveRemainingDays > bonusMinRemainingDays;

  // التحذير لا يظهر لمن استحق البونص
if (effectiveRemainingDays <= warningLimitDays && !bonusEligible) {
    badges.push("تجاوز حد التنبيه");
  }

  // شارة للمدير بس، من غير إضافة أي مبلغ تلقائي
  if (bonusEligible) {
    badges.push(`مؤهل للبونص (المتبقي ${effectiveRemainingDays} يوم)`);
  }

  const yearProgress = totalAnnualDays > 0
    ? Math.min(100, Math.round((effectiveUsedDays / totalAnnualDays) * 100))
    : 0;
  badges.push(`استهلاك الإجازات: ${yearProgress}%`);

  const netSalary = baseSalary + bonus - deduction;

  return {
    badges,
    effectiveUsedDays,
    effectiveRemainingDays,
    netSalary: netSalary.toFixed(2)
  };
}

function renderEmployeesTable() {
  const tbody = document.getElementById("employeesTableBody");
  if (!tbody) return;
  tbody.innerHTML = "";

  employeesList.forEach((emp) => {
    const stats = calculateEmployeeStats(emp);
    const badgesHtml = stats.badges.map((badge) => {
      let badgeClass = "status-yellow";
      if (badge.includes("مؤهل للبونص")) badgeClass = "status-green";
      else if (badge.includes("تجاوز حد التنبيه")) badgeClass = "status-red";
      return `<span class="status-badge ${badgeClass}">${badge}</span>`;
    }).join(" ");

    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${escapeHtml(emp.full_name)}</td>
      <td>${escapeHtml(emp.job_title || "-")}</td>
      <td>${Number(emp.total_annual_days) || 0}</td>
      <td>${stats.effectiveUsedDays}</td>
      <td>${stats.effectiveRemainingDays}</td>
      <td>${Number(emp.permission_hours) || 0}</td>
      <td>${(Number(emp.base_salary) || 0).toFixed(2)}</td>
      <td>${stats.netSalary}</td>
      <td>${badgesHtml}</td>
    `;
    tbody.appendChild(tr);
  });
}

// ---------- البونص المخفي ----------
// المدير بيشوف البونص الجديد في الجدول والملف، والموظف لأ لحد ما يتعمله "إظهار"
async function applyHiddenBonuses() {
  const { data, error } = await db
    .from("bonus_drafts")
    .select("employee_id, amount")
    .eq("year", new Date().getFullYear());

  if (error) {
    console.error("خطأ في جلب البونص المخفي:", error.message);
    return;
  }

  (data || []).forEach((draft) => {
    const emp = employeesList.find((e) => e.id === draft.employee_id);
    if (!emp) return;
    emp.manual_bonus = draft.amount;
    emp.bonus_hidden = true;
  });
}

// كل موظف عنده بونص، وجنبه زرار إظهار أو إخفاء
function renderPendingBonuses() {
  const box = document.getElementById("pendingBonuses");
  if (!box) return;
  box.replaceChildren();

  const withBonus = employeesList.filter((emp) => emp.bonus_hidden || Number(emp.manual_bonus) > 0);
  if (withBonus.length === 0) {
    box.textContent = "لا يوجد موظف عنده بونص حالياً";
    return;
  }

  withBonus.forEach((emp) => {
    const line = document.createElement("div");
    line.style.cssText = "display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-top: 10px;";

    const text = document.createElement("span");
    const state = emp.bonus_hidden ? "محجوب عن الموظف" : "منشور للموظف";
    text.textContent = `${emp.full_name}: ${Number(emp.manual_bonus)} جنيه (${state})`;

    const button = document.createElement("button");
    button.type = "button";
    button.className = emp.bonus_hidden ? "btn btn-approve" : "btn btn-reject";
    button.textContent = emp.bonus_hidden ? "نشر للموظف" : "حجب عن الموظف";
    button.addEventListener("click", () => toggleBonus(emp, button));

    line.append(text, button);
    box.appendChild(line);
  });
}

async function toggleBonus(emp, button) {
  const show = Boolean(emp.bonus_hidden);
  const action = show ? "نشر" : "حجب";
  if (!confirm(`${action} البونص (${Number(emp.manual_bonus)} جنيه) للموظف ${emp.full_name}؟`)) return;
  button.disabled = true;

  const { error } = await db.rpc(show ? "publish_bonus" : "hide_bonus", { p_employee_id: emp.id });
  if (error) alert(`تعذر ${action} البونص: ` + error.message);
  else alert(show ? "البونص اتنشر للموظف ووصله إشعار" : "البونص اتحجب عن الموظف");

  await loadAdminDashboard();
}

// ---------- تنبيهات المدير للموظف ----------
async function notifyEmployee(employeeId, message) {
  const { error } = await db
    .from("notifications")
    .insert([{ employee_id: employeeId, message, is_read: false }]);

  if (error) console.error("تعذر إرسال التنبيه:", error.message);
  return !error;
}

function fillAlertOptions() {
  const select = document.getElementById("alert_employee");
  if (!select) return;
  select.replaceChildren(new Option("اختر الموظف", ""));
  employeesList.forEach((emp) => select.add(new Option(emp.full_name, emp.id)));
}

async function sendAlert(event) {
  event.preventDefault();

  const employeeId = document.getElementById("alert_employee").value;
  const message = document.getElementById("alert_message").value.trim();

  if (!employeeId || !message) {
    alert("اختر الموظف واكتب نص التنبيه");
    return;
  }

  if (await notifyEmployee(employeeId, message)) {
    alert("تم إرسال التنبيه");
    event.target.reset();
    await loadNotificationLog();
  } else {
    alert("تعذر إرسال التنبيه");
  }
}

// ---------- سجل التنبيهات لكل موظف ----------
function fillNotificationLogOptions() {
  const select = document.getElementById("log_employee");
  if (!select) return;
  const selected = select.value;
  select.replaceChildren(new Option("اختر الموظف", ""));
  employeesList.forEach((emp) => select.add(new Option(emp.full_name, emp.id)));
  select.value = selected;
}

async function loadNotificationLog() {
  const select = document.getElementById("log_employee");
  const box = document.getElementById("notificationLog");
  if (!select || !box) return;

  const employeeId = select.value;
  if (!employeeId) {
    box.textContent = "اختر موظف لعرض تنبيهاته";
    return;
  }

  box.textContent = "جاري التحميل...";
  const { data, error } = await db
    .from("notifications")
    .select("id, message, is_read, hidden_by_employee, created_at")
    .eq("employee_id", employeeId)
    .order("created_at", { ascending: false });

  // المدير غيّر الموظف أثناء التحميل
  if (select.value !== employeeId) return;

  if (error) {
    console.error("خطأ في جلب سجل التنبيهات:", error.message);
    box.textContent = "تعذر تحميل التنبيهات: " + error.message;
    return;
  }

  // حساب المدير بيوصله نسخ عن موظفين تانيين، فبنعرض اللي يخص الموظف المختار بس
  const name = (select.selectedOptions[0]?.textContent || "").trim().toLowerCase();
  const aboutOther = (message) =>
    /الموظف .+ (مؤهل للبونص|وصل إلى|تجاوز)/.test(message) &&
    !(message.toLowerCase() + " ").match(new RegExp(
      "الموظف " + name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "[ :]"));
  const notes = (data || []).filter((note) => !aboutOther(note.message || ""));
  const isLimitAlert = (note) => /حد التنبيه|تجاوزت رصيد/.test(note.message || "");

  const buildItem = (note) => {
    const line = document.createElement("div");
    line.style.cssText = "padding: 10px 0; border-bottom: 1px solid #e5e7eb;";

    const text = document.createElement("div");
    const date = note.created_at ? new Date(note.created_at).toLocaleDateString("ar-EG") : "-";
    const state = (note.is_read ? "مقروء" : "غير مقروء") +
      (note.hidden_by_employee ? "، الموظف أخفاه" : "");
    text.textContent = `${note.message} (${date} - ${state})`;

    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn btn-reject";
    button.textContent = "حذف";
    button.style.marginTop = "8px";
    button.addEventListener("click", () => deleteNotification(note.id, button));

    line.append(text, button);
    return line;
  };

  const table = document.createElement("table");
  table.style.cssText = "width: 100%; table-layout: fixed; border-collapse: collapse;";
  const headRow = table.insertRow();
  const bodyRow = table.insertRow();

  [
    ["تنبيهات حد الإجازات", notes.filter(isLimitAlert), "#fef9c3"],
    ["تنبيهات اخرى", notes.filter((note) => !isLimitAlert(note)), "#e0f2fe"]
  ].forEach(([title, items, color]) => {
    const th = document.createElement("th");
    th.textContent = title;
    th.style.cssText = "border: 1px solid #e2e8f0; padding: 10px; background: " + color + ";";
    headRow.appendChild(th);

    const td = bodyRow.insertCell();
    td.style.cssText = "border: 1px solid #e2e8f0; padding: 10px; vertical-align: top; text-align: center;";
    if (items.length === 0) td.textContent = "لا توجد تنبيهات";
    items.forEach((note) => td.appendChild(buildItem(note)));
  });

  box.replaceChildren(table);
}

// حذف نهائي: التنبيه بيتمسح من عند المدير والموظف
async function deleteNotification(notificationId, button) {
  if (!confirm("حذف التنبيه نهائياً من عندك ومن عند الموظف؟")) return;
  button.disabled = true;

  const { data, error } = await db
    .from("notifications")
    .delete()
    .eq("id", notificationId)
    .select("id");

  if (error || !data || data.length === 0) {
    alert("تعذر حذف التنبيه: " + (error ? error.message : "ليس لديك صلاحية"));
  }

  await loadNotificationLog();
}

document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("log_employee")?.addEventListener("change", loadNotificationLog);
});

// ---------- بونص الموظف (يدوي) ----------
function fillBonusOptions() {
  const select = document.getElementById("bonus_employee");
  if (!select) return;
  select.replaceChildren(new Option("اختر الموظف", ""));
  employeesList.forEach((emp) => {
    const current = Number(emp.manual_bonus) || 0;
    select.add(new Option(`${emp.full_name} (البونص الحالي: ${current})`, emp.id));
  });
}

async function saveBonus(event) {
  event.preventDefault();

  const employeeId = document.getElementById("bonus_employee").value;
  const rawValue = document.getElementById("bonus_value").value;
  const value = Number(rawValue);

  if (!employeeId || rawValue === "" || !Number.isFinite(value) || value < 0) {
    alert("اختر الموظف واكتب مبلغ صحيح (صفر لإلغاء البونص)");
    return;
  }

  const publish = document.getElementById("bonus_visibility").value === "published";

  // لو هيتحجب وفيه بونص منشور للموظف، نحجب القديم الأول
  if (!publish) {
    const { data: current, error: currentError } = await db
      .from("employees")
      .select("manual_bonus")
      .eq("id", employeeId)
      .single();

    if (currentError) {
      alert("تعذر حفظ البونص: " + currentError.message);
      return;
    }

    if (Number(current.manual_bonus) > 0) {
      const { error: hideError } = await db.rpc("hide_bonus", { p_employee_id: employeeId });
      if (hideError) {
        alert("تعذر حجب البونص القديم: " + hideError.message);
        return;
      }
    }
  }

  // القيمة بتتحفظ محجوبة، ولو المدير اختار النشر بتتنشر بعدها
  const { data, error } = await db
    .from("bonus_drafts")
    .upsert({ employee_id: employeeId, amount: value, year: new Date().getFullYear() })
    .select("employee_id");

  if (error || !data || data.length === 0) {
    alert("تعذر حفظ البونص: " + (error ? error.message : "ليس لديك صلاحية"));
    return;
  }

  if (publish) {
    const { error: publishError } = await db.rpc("publish_bonus", { p_employee_id: employeeId });
    if (publishError) {
      alert("البونص اتحفظ محجوب، لكن تعذر نشره: " + publishError.message);
      await loadAdminDashboard();
      return;
    }
  }

  alert(publish ? "تم حفظ البونص ونشره للموظف" : "تم حفظ البونص وهو محجوب عن الموظف");
  event.target.reset();
  await loadAdminDashboard();
}

// ---------- مرتب كل موظف في كل شهر ----------
async function fetchSalaryHistory() {
  const pageSize = 1000;
  const history = [];

  for (let from = 0; ; from += pageSize) {
    const { data, error } = await db
      .from("salary_history")
      .select("id, employee_id, salary, effective_date, original_salary")
      .order("id", { ascending: true })
      .range(from, from + pageSize - 1);

    if (error) throw error;
    history.push(...data);
    if (data.length < pageSize) break;
  }

  return history;
}

// 12 خانة: المرتب الجديد بيتحسب من الشهر اللي فيه تاريخه، والشهور اللي لسه مجتش فاضية
function monthlySalaries(emp, history, year, today = new Date()) {
  const changes = history
    .filter((h) => h.employee_id === emp.id)
    .sort((a, b) => a.effective_date.localeCompare(b.effective_date));

  return MONTH_NAMES.map((_, month) => {
    if (new Date(year, month, 1) > today) return "";
    if (changes.length === 0) return Number(emp.base_salary ?? 0);

    const nextMonth = month === 11
      ? `${year + 1}-01-01`
      : `${year}-${String(month + 2).padStart(2, "0")}-01`;
    const applied = changes.filter((h) => h.effective_date < nextMonth).pop();
    return Number(applied ? applied.salary : changes[0].original_salary);
  });
}

function todayString() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

// ---------- تعديل المرتب والوظيفة ----------
function fillEditOptions() {
  const select = document.getElementById("edit_employee");
  if (!select) return;
  select.replaceChildren(new Option("اختر الموظف", ""));
  employeesList.forEach((emp) => select.add(new Option(emp.full_name, emp.id)));
  fillEditFields();
}

// لما تختار موظف بنعرض بياناته الحالية عشان تعدل عليها
function fillEditFields() {
  const id = document.getElementById("edit_employee").value;
  const emp = employeesList.find((e) => String(e.id) === id);
  document.getElementById("edit_salary").value = emp ? numOr(emp.base_salary, 0) : "";
  document.getElementById("edit_job_title").value = emp?.job_title || "";
  const dateInput = document.getElementById("edit_salary_date");
  dateInput.value = "";
  dateInput.max = todayString();
}

async function saveEmployeeEdit(event) {
  event.preventDefault();

  const employeeId = document.getElementById("edit_employee").value;
  const rawSalary = document.getElementById("edit_salary").value;
  const base_salary = Number(rawSalary);
  const job_title = document.getElementById("edit_job_title").value.trim() || null;

  if (!employeeId || rawSalary === "" || !Number.isFinite(base_salary) || base_salary < 0) {
    alert("اختر الموظف واكتب مرتب صحيح");
    return;
  }

  const effectiveDate = document.getElementById("edit_salary_date").value;
  const emp = employeesList.find((e) => String(e.id) === employeeId);
  const salaryChanged = base_salary !== numOr(emp?.base_salary, 0);

  if (salaryChanged && !effectiveDate) {
    alert("اكتب تاريخ بداية المرتب الجديد");
    return;
  }

  if (effectiveDate > todayString()) {
    alert("تاريخ المرتب مينفعش يكون بعد النهارده");
    return;
  }

  const jobChanged = job_title !== (emp?.job_title || null);

  const { data, error } = await db
    .from("employees")
    .update({ job_title })
    .eq("id", employeeId)
    .select("id");

  if (error || !data || data.length === 0) {
    alert("تعذر حفظ التعديل: " + (error ? error.message : "ليس لديك صلاحية"));
    return;
  }

  if (effectiveDate) {
    const { error: salaryError } = await db.rpc("change_salary", {
      p_employee_id: employeeId,
      p_salary: base_salary,
      p_date: effectiveDate
    });

    if (salaryError) {
      alert("المرتب متحفظش: " + salaryError.message);
      return;
    }
  }

  if (effectiveDate) {
    await notifyEmployee(employeeId, `تم تحديث مرتبك الأساسي إلى ${base_salary} جنيه بداية من ${effectiveDate}`);
  }
  if (jobChanged && job_title) {
    await notifyEmployee(employeeId, `تم تحديث وظيفتك إلى: ${job_title}`);
  }

  alert("تم حفظ التعديل");
  await loadAdminDashboard();
}

// ---------- الخطوة 3أ: إضافة موظف جديد ----------
async function addEmployee(event) {
  event.preventDefault();

  if (!db) {
    alert("قاعدة البيانات غير مهيأة");
    return;
  }

  const full_name = document.getElementById("full_name").value.trim();
  const email = document.getElementById("email").value.trim();
  const role = document.getElementById("role").value;
  const job_title = document.getElementById("job_title").value.trim() || null;
  const total_annual_days = Number(document.getElementById("total_annual_days").value) || 0;
  const base_salary = Number(document.getElementById("base_salary").value) || 0;
  const permission_hours = Number(document.getElementById("permission_hours")?.value) || 0;

  if (!full_name || !email) {
    alert("الاسم والبريد الإلكتروني مطلوبان");
    return;
  }

  const { error } = await db
    .from("employees")
    .insert([
      {
        full_name,
        email,
        role,
        total_annual_days,
        base_salary,
        permission_hours,
        job_title
      }
    ]);

  if (error) {
    alert("خطأ أثناء إضافة الموظف: " + error.message);
    return;
  }

  document.getElementById("addEmployeeForm").reset();
  await loadAdminDashboard();
}

// ---------- إجازات كل موظف مقسمة على شهور السنة ----------
const MONTH_NAMES = [
  "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
  "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"
];

// بيرجع { employee_id: [12 رقم] } من الإجازات المقبولة بس
// الإجازة اللي بتعدي من شهر للتاني، كل يوم فيها بيتحسب في شهره
function groupLeavesByMonth(leaves, year) {
  const totals = {};

  leaves.forEach((leave) => {
    const [y, m, d] = String(leave.start_date || "").split("-").map(Number);
    if (!y || !m || !d) return;

    const months = totals[leave.employee_id] || (totals[leave.employee_id] = Array(12).fill(0));
    const daysCount = Number(leave.days_count) || 0;

    for (let i = 0; i < daysCount; i++) {
      const day = new Date(Date.UTC(y, m - 1, d + i));
      if (day.getUTCFullYear() === year) months[day.getUTCMonth()] += 1;
    }
  });

  return totals;
}

async function fetchMonthlyLeaves(year) {
  const pageSize = 1000; // أقصى عدد صفوف Supabase بيرجعه في المرة
  const leaves = [];

  for (let from = 0; ; from += pageSize) {
    // بنبدأ من السنة اللي فاتت عشان الإجازة اللي بدأت في ديسمبر وكملت في يناير
    const { data, error } = await db
      .from("leaves")
      .select("id, employee_id, start_date, days_count")
      .eq("status", "approved")
      .gte("start_date", `${year - 1}-01-01`)
      .lte("start_date", `${year}-12-31`)
      .order("id", { ascending: true })
      .range(from, from + pageSize - 1);

    if (error) throw error;
    leaves.push(...data);
    if (data.length < pageSize) break;
  }

  return groupLeavesByMonth(leaves, year);
}

// ---------- الخطوة 3ب: تصدير CSV لبرنامج C++ ----------
async function exportEmployeesCSV() {
  const year = new Date().getFullYear();
  let monthly;
  let salaryHistory;
  try {
    monthly = await fetchMonthlyLeaves(year);
    salaryHistory = await fetchSalaryHistory();
  } catch (error) {
    alert("تعذر تحميل البيانات، الملف متصدرش: " + error.message);
    return;
  }

    const headers = [
    "id",
    "full_name",
    "base_salary",
    "total_annual_days",
    "used_days",
    "permission_hours",
    "bonus_min_remaining_days",
    "warning_limit_days",
    "hours_per_leave_day",
    "manual_bonus",
    // أعمدة الشهور لازم تفضل في الآخر عشان برنامج C++ بيقرأ بالترتيب
    ...MONTH_NAMES.map((month) => `إجازات ${month} ${year}`),
    "الوظيفة",
    ...MONTH_NAMES.map((month) => `مرتب ${month} ${year}`)
  ];

  const rows = employeesList.map((emp) => [
    emp.id,
    protectCsvText(emp.full_name).replace(/[",\r\n]/g, " "),
    Number(emp.base_salary ?? 0),
    Number(emp.total_annual_days ?? 0),
    Number(emp.used_days ?? 0),
    Number(emp.permission_hours ?? 0),
    numOr(companySettings.bonus_min_remaining_days, 5),
    numOr(companySettings.warning_limit_days, 15),
    numOr(companySettings.hours_per_leave_day, 8),
    Number(emp.manual_bonus ?? 0),
    ...(monthly[emp.id] || Array(12).fill(0)),
    protectCsvText(emp.job_title).replace(/[",\r\n]/g, " "),
    ...monthlySalaries(emp, salaryHistory, year)
  ].join(","));
  // ترك سطر فاضي بين كل موظف والتاني بدون فواصل زائدة
  const spacedRows = rows.flatMap((row, index) =>
    index < rows.length - 1 ? [row, ""] : [row]
  );

  const csvContent = [headers.join(","), ...spacedRows].join("\r\n");

  // BOM عشان Excel يعرض العربي صح
  const blob = new Blob(["\uFEFF" + csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);

  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", "employees_export.csv");
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
// ==========================================
// مهام شخص 4 - الخطوة 1: تسجيل إجازة لموظف
// ==========================================
function populateLeaveEmployeesDropdown() {
  const select = document.getElementById("leaveEmployeeSelect");
  const infoEl = document.getElementById("leaveRemainingInfo");
  if (!select) return;

  select.innerHTML = `<option value="">-- اختر موظفاً --</option>`;
  employeesList.forEach((emp) => {
    const option = document.createElement("option");
    option.value = emp.id;
    const remDays = Number(emp.remaining_days ?? 0);
    option.textContent = `${emp.full_name} (المتبقي: ${remDays} يوم)`;
    option.dataset.remainingDays = remDays;
    select.appendChild(option);
  });

  if (infoEl) infoEl.textContent = "";
}

function openLeaveModal(preselectedEmployeeId = null) {
  const modal = document.getElementById("leaveModal");
  const form = document.getElementById("addLeaveForm");
  const errorEl = document.getElementById("leaveErrorMsg");
  const select = document.getElementById("leaveEmployeeSelect");

  populateLeaveEmployeesDropdown();
  if (form) form.reset();
  if (errorEl) errorEl.textContent = "";

  if (preselectedEmployeeId && select) {
    select.value = String(preselectedEmployeeId);
    updateLeaveRemainingHint();
  }

  if (modal) modal.style.display = "flex";
}

function closeLeaveModal() {
  const modal = document.getElementById("leaveModal");
  const errorEl = document.getElementById("leaveErrorMsg");
  if (errorEl) errorEl.textContent = "";
  if (modal) modal.style.display = "none";
}

function updateLeaveRemainingHint() {
  const select = document.getElementById("leaveEmployeeSelect");
  const infoEl = document.getElementById("leaveRemainingInfo");
  if (!select || !infoEl) return;

  const emp = employeesList.find((item) => String(item.id) === String(select.value));
  if (!emp) {
    infoEl.textContent = "";
    return;
  }

  const remaining = Number(emp.remaining_days ?? 0);
  infoEl.textContent = `الرصيد المتبقي الحالي للموظف: ${remaining} يوم`;
}

async function handleAddLeave(event) {
  event.preventDefault();

  const select = document.getElementById("leaveEmployeeSelect");
  const startDateInput = document.getElementById("leaveStartDate");
  const daysCountInput = document.getElementById("leaveDaysCount");
  const reasonInput = document.getElementById("leaveReason");
  const errorEl = document.getElementById("leaveErrorMsg");

  if (errorEl) errorEl.textContent = "";

  const employeeId = select?.value;
  const startDate = startDateInput?.value;
  const daysCount = Number(daysCountInput?.value);
  const reason = reasonInput?.value.trim() || null;

  if (!employeeId) {
    if (errorEl) errorEl.textContent = "يرجى اختيار موظف أولاً.";
    return;
  }

  if (!startDate || !daysCount || daysCount <= 0) {
    if (errorEl) errorEl.textContent = "يرجى إدخال تاريخ بداية صحيح وعدد أيام أكبر من صفر.";
    return;
  }

  const selectedEmp = employeesList.find((item) => String(item.id) === String(employeeId));
  const remainingDays = Number(selectedEmp?.remaining_days ?? 0);

  // منع تسجيل الإجازة إذا كان days_count > remaining_days
  if (daysCount > remainingDays) {
    if (errorEl) {
      errorEl.textContent = `لا يمكن تسجيل الإجازة: عدد الأيام (${daysCount}) أكبر من الرصيد المتبقي للموظف (${remainingDays} يوم).`;
    }
    return;
  }

  // نسجل الإجازة الأول، وبعدين نقبلها زي زرار "قبول" عشان الداتابيز تخصمها
  const { data: newLeave, error } = await supabaseClient
    .from("leaves")
    .insert([
      {
        employee_id: employeeId,
        start_date: startDate,
        days_count: daysCount,
        reason: reason,
        status: "pending",
      },
    ])
    .select("id")
    .single();

  if (error) {
    if (errorEl) errorEl.textContent = "حدث خطأ أثناء تسجيل الإجازة: " + error.message;
    return;
  }

  const { data: approved, error: approveError } = await supabaseClient
    .from("leaves")
    .update({ status: "approved" })
    .eq("id", newLeave.id)
    .select("id");

  if (approveError || !approved || approved.length === 0) {
    if (errorEl) errorEl.textContent = "الإجازة اتسجلت كطلب معلق ومتقبلتش، اقبلها من جدول الطلبات ومتسجلهاش تاني.";
    return;
  }

  closeLeaveModal();
  alert("تم تسجيل الإجازة بنجاح.");
  await loadAdminDashboard();
}
// ==========================================
// مهام شخص 4 - الخطوة 2: تسجيل ساعات إذن / تأخير
// ==========================================
function populatePermissionEmployeesDropdown() {
  const select = document.getElementById("permissionEmployeeSelect");
  const infoEl = document.getElementById("permissionCurrentInfo");
  if (!select) return;

  select.innerHTML = `<option value="">-- اختر موظفاً --</option>`;
  employeesList.forEach((emp) => {
    const option = document.createElement("option");
    option.value = emp.id;
    const currentHours = Number(emp.permission_hours ?? 0);
    option.textContent = `${emp.full_name} (الساعات الحالية: ${currentHours})`;
    select.appendChild(option);
  });

  if (infoEl) infoEl.textContent = "";
}

function openPermissionModal() {
  const modal = document.getElementById("permissionModal");
  const form = document.getElementById("addPermissionForm");
  const errorEl = document.getElementById("permissionErrorMsg");

  populatePermissionEmployeesDropdown();
  if (form) form.reset();
  if (errorEl) errorEl.textContent = "";
  if (modal) modal.style.display = "flex";
}

function closePermissionModal() {
  const modal = document.getElementById("permissionModal");
  const errorEl = document.getElementById("permissionErrorMsg");
  if (errorEl) errorEl.textContent = "";
  if (modal) modal.style.display = "none";
}

function updatePermissionCurrentHint() {
  const select = document.getElementById("permissionEmployeeSelect");
  const infoEl = document.getElementById("permissionCurrentInfo");
  if (!select || !infoEl) return;

  const emp = employeesList.find((item) => String(item.id) === String(select.value));
  if (!emp) {
    infoEl.textContent = "";
    return;
  }

  const currentHours = Number(emp.permission_hours ?? 0);
  infoEl.textContent = `إجمالي ساعات الإذن/التأخير الحالية: ${currentHours} ساعة`;
}

async function handleAddPermissionHours(event) {
  event.preventDefault();

  const select = document.getElementById("permissionEmployeeSelect");
  const hoursInput = document.getElementById("permissionHoursInput");
  const errorEl = document.getElementById("permissionErrorMsg");
  if (errorEl) errorEl.textContent = "";

  const employeeId = select?.value;
  const addedHours = Number(hoursInput?.value);

  if (!employeeId) {
    if (errorEl) errorEl.textContent = "يرجى اختيار موظف أولاً.";
    return;
  }

  if (!addedHours || addedHours <= 0) {
    if (errorEl) errorEl.textContent = "يرجى إدخال عدد ساعات أكبر من صفر.";
    return;
  }

  const selectedEmp = employeesList.find((item) => String(item.id) === String(employeeId));
  const currentHours = Number(selectedEmp?.permission_hours ?? 0);
  const newTotalHours = currentHours + addedHours;

  const { error } = await supabaseClient
    .from("employees")
    .update({ permission_hours: newTotalHours })
    .eq("id",employeeId);

  if (error) {
    if (errorEl) errorEl.textContent = "حدث خطأ أثناء تحديث ساعات الإذن: " + error.message;
    return;
  }

  await notifyEmployee(selectedEmp.id, `تم تسجيل ${addedHours} ساعة إذن / تأخير عليك`);

  closePermissionModal();
  alert("تم تحديث ساعات الإذن/التأخير بنجاح.");
  await loadAdminDashboard();
}
// ==========================================
// مهام شخص 4 - الخطوة 3: تعديل إعدادات الشركة
// ==========================================
let currentCompanySettingsId = 1;

async function loadCompanySettings() {
  const msgEl = document.getElementById("companySettingsMsg");
  if (msgEl) msgEl.textContent = "";

  const { data, error } = await supabaseClient
    .from("company_settings")
    .select("*")
    .eq("id", 1)
    .maybeSingle();

  if (error) {
    if (msgEl) {
      msgEl.style.color = "#dc2626";
      msgEl.textContent = "تعذر تحميل إعدادات الشركة: " + error.message;
    }
    return;
  }

  if (data) {
    currentCompanySettingsId = data.id ?? 1;

    const nameInput = document.getElementById("companyNameInput");
    const daysInput = document.getElementById("defaultAnnualDaysInput");
    const hoursInput = document.getElementById("maxPermissionHoursInput");
    const bonusInput = document.getElementById("bonusAmountInput");
    const hoursPerDayInput = document.getElementById("hoursPerLeaveDayInput");
    const warningLimitInput = document.getElementById("warningLimitDaysInput");

    if (nameInput && "company_name" in data) nameInput.value = data.company_name ?? "";
    if (daysInput && "default_annual_days" in data) daysInput.value = data.default_annual_days ?? 21;
    if (hoursInput && "max_permission_hours" in data) hoursInput.value = data.max_permission_hours ?? 0;
    if (bonusInput && "bonus_amount" in data) bonusInput.value = data.bonus_amount ?? 1000;
    if (hoursPerDayInput && "hours_per_leave_day" in data) hoursPerDayInput.value = data.hours_per_leave_day ?? 8;
    if (warningLimitInput && "warning_limit_days" in data) warningLimitInput.value = data.warning_limit_days ?? 15;
  }
}

async function handleSaveCompanySettings(event) {
  event.preventDefault();

  const msgEl = document.getElementById("companySettingsMsg");
  if (msgEl) msgEl.textContent = "";

  const companyName = document.getElementById("companyNameInput")?.value.trim();
  const defaultAnnualDays = Number(document.getElementById("defaultAnnualDaysInput")?.value);
  const maxPermissionHours = Number(document.getElementById("maxPermissionHoursInput")?.value);
  const bonusAmount = Number(document.getElementById("bonusAmountInput")?.value);
  const hoursPerLeaveDay = Number(document.getElementById("hoursPerLeaveDayInput")?.value);
  const warningLimitDays = Number(document.getElementById("warningLimitDaysInput")?.value);

  if (!companyName) {
    if (msgEl) {
      msgEl.style.color = "#dc2626";
      msgEl.textContent = "يرجى إدخال اسم الشركة.";
    }
    return;
  }

  const payload = {
    company_name: companyName,
    default_annual_days: Number.isFinite(defaultAnnualDays) ? defaultAnnualDays : 21,
    max_permission_hours: Number.isFinite(maxPermissionHours) ? maxPermissionHours : 0,
    bonus_amount: Number.isFinite(bonusAmount) ? bonusAmount : 0,
    hours_per_leave_day: Number.isFinite(hoursPerLeaveDay) ? hoursPerLeaveDay : 8,
    warning_limit_days: Number.isFinite(warningLimitDays) ? warningLimitDays : 15
  };

  const targetId = currentCompanySettingsId ?? 1;
  const { error } = await supabaseClient
    .from("company_settings")
    .upsert({ id: targetId, ...payload }, { onConflict: "id" });

  if (error) {
    if (msgEl) {
      msgEl.style.color = "#dc2626";
      msgEl.textContent = "حدث خطأ أثناء حفظ إعدادات الشركة: " + error.message;
    }
    return;
  }

  if (msgEl) {
    msgEl.style.color = "#16a34a";
    msgEl.textContent = "تم حفظ إعدادات الشركة بنجاح.";
  }

  alert("تم حفظ إعدادات الشركة بنجاح.");
  await loadCompanySettings();
  await loadAdminDashboard();
}
// ---------- التشغيل ----------
document.addEventListener("DOMContentLoaded", () => {
  const form = document.getElementById("addEmployeeForm");
  if (form) form.addEventListener("submit", addEmployee);

 

  const bonusForm = document.getElementById("bonusForm");
  if (bonusForm) bonusForm.addEventListener("submit", saveBonus);

  const editForm = document.getElementById("editEmployeeForm");
  if (editForm) editForm.addEventListener("submit", saveEmployeeEdit);

  const editSelect = document.getElementById("edit_employee");
  if (editSelect) editSelect.addEventListener("change", fillEditFields);

  const alertForm = document.getElementById("alertForm");
  if (alertForm) alertForm.addEventListener("submit", sendAlert);

  const exportBtn = document.getElementById("exportCsvBtn");
  if (exportBtn) exportBtn.addEventListener("click", exportEmployeesCSV);
const openLeaveBtn = document.getElementById("openLeaveModalBtn");
  if (openLeaveBtn) openLeaveBtn.addEventListener("click", () => openLeaveModal());

  const closeLeaveBtn = document.getElementById("closeLeaveModalBtn");
  if (closeLeaveBtn) closeLeaveBtn.addEventListener("click", closeLeaveModal);

  const cancelLeaveBtn = document.getElementById("cancelLeaveModalBtn");
  if (cancelLeaveBtn) cancelLeaveBtn.addEventListener("click", closeLeaveModal);

  const leaveEmpSelect = document.getElementById("leaveEmployeeSelect");
  if (leaveEmpSelect) leaveEmpSelect.addEventListener("change", updateLeaveRemainingHint);

  const leaveForm = document.getElementById("addLeaveForm");
  if (leaveForm) leaveForm.addEventListener("submit", handleAddLeave);
  const openPermBtn = document.getElementById("openPermissionModalBtn");
  if (openPermBtn) openPermBtn.addEventListener("click", openPermissionModal);

  const closePermBtn = document.getElementById("closePermissionModalBtn");
  if (closePermBtn) closePermBtn.addEventListener("click", closePermissionModal);

  const cancelPermBtn = document.getElementById("cancelPermissionModalBtn");
  if (cancelPermBtn) cancelPermBtn.addEventListener("click", closePermissionModal);

  const permEmpSelect = document.getElementById("permissionEmployeeSelect");
  if (permEmpSelect) permEmpSelect.addEventListener("change", updatePermissionCurrentHint);

  const permForm = document.getElementById("addPermissionForm");
  if (permForm) permForm.addEventListener("submit", handleAddPermissionHours);
  const settingsForm = document.getElementById("companySettingsForm");
if (settingsForm) settingsForm.addEventListener("submit", handleSaveCompanySettings);
  // ربط فورم الرصيد الكلي وحد البونص
  const totalForm = document.getElementById("setting_total_days")?.form;
  if (totalForm && totalForm !== settingsForm) {
    totalForm.addEventListener("submit", saveCompanySettings);
  }

  loadCompanySettings();
  loadAdminDashboard();
});
document.addEventListener("DOMContentLoaded", () => {
  const resetBalancesBtn = document.getElementById("resetBalancesToDefaultBtn");
  if (resetBalancesBtn) {
    resetBalancesBtn.addEventListener("click", async () => {
      if (!confirm("هل أنت متأكد من إرجاع أرصدة الموظفين للوضع الافتراضي؟")) return;

      const defaultDaysInput =
        document.getElementById("defaultAnnualDaysInput") ||
        document.getElementById("setting_total_days");
      const defaultDays = Math.max(0, Number(defaultDaysInput?.value) || 21);

    const { error } = await supabaseClient
        .from("employees")
        .update({
          used_days: 0,
          permission_hours: 0
        })
        .not("id", "is", null);
      if (error) {
        console.error("خطأ في إرجاع الأرصدة:", error);
        alert("تعذر إرجاع الأرصدة: " + error.message);
        return;
      }

      alert("تم إرجاع أرصدة الموظفين للوضع الافتراضي بنجاح");
      if (typeof loadAdminDashboard === "function") {
        await loadAdminDashboard();
      } else {
        location.reload();
      }
    });
  }

  const deleteTestLeavesBtn = document.getElementById("deleteTestLeavesBtn");
  if (deleteTestLeavesBtn) {
    deleteTestLeavesBtn.addEventListener("click", async () => {
      if (!confirm("هل أنت متأكد من حذف طلبات الإجازة التجريبية؟")) return;

      const { error } = await supabaseClient
        .from("leaves")
        .delete()
        .eq("status", "test");

      if (error) {
        console.error("خطأ في حذف طلبات التجربة:", error);
        alert("تعذر حذف طلبات التجربة: " + error.message);
        return;
      }

      alert("تم حذف طلبات الإجازة التجريبية بنجاح");
      if (typeof loadAdminDashboard === "function") {
        await loadAdminDashboard();
      } else {
        location.reload();
      }
    });
  }
});
async function loadEmployeesDirectory() {
  const container = document.getElementById("employees-directory");
  if (!container) return;

  const { data: employees, error } = await supabaseClient
    .from("employees")
    .select("id, full_name, email, role, employment_status, auth_id")
    .order("full_name", { ascending: true });

  if (error) {
    console.error("Load employees error:", error);
    container.textContent = "تعذر تحميل قائمة الموظفين";
    return;
  }

  container.replaceChildren();

  if (!employees || employees.length === 0) {
    container.textContent = "لا يوجد موظفون مسجلون";
    return;
  }

  const activeEmployees = employees.filter(
    (emp) => (emp.employment_status || "active") === "active"
  );
  const leftEmployees = employees.filter(
    (emp) => (emp.employment_status || "active") !== "active"
  );

  function buildEmployeeRow(emp, isActive) {
    const row = document.createElement("div");
    row.className = "employee-row";
    row.style.cssText = [
      "display: flex",
      "flex-wrap: wrap",
      "align-items: center",
      "justify-content: space-between",
      "gap: 12px",
      "padding: 12px 14px",
      "margin-bottom: 10px",
      "border-radius: 10px",
      "border: 1px solid #e5e7eb",
      isActive ? "background-color: #ffffff;" : "background-color: #f9fafb; opacity: 0.88;"
    ].join("; ");

    const details = document.createElement("div");
    details.style.cssText = "display: flex; flex-wrap: wrap; align-items: center; gap: 10px;";

    const nameEl = document.createElement("strong");
    nameEl.textContent = emp.full_name || "-";
    nameEl.style.fontSize = "15px";

    const emailEl = document.createElement("span");
    emailEl.textContent = emp.email || "-";
    emailEl.style.cssText = "color: #6b7280; font-size: 13px;";

    const badge = document.createElement("span");
    badge.textContent = isActive ? "نشط" : "مغادر";
    badge.style.cssText = isActive
      ? "padding: 3px 10px; border-radius: 999px; font-size: 12px; font-weight: bold; background-color: #dcfce7; color: #166534;"
      : "padding: 3px 10px; border-radius: 999px; font-size: 12px; font-weight: bold; background-color: #fee2e2; color: #991b1b;";

    details.appendChild(nameEl);
    details.appendChild(emailEl);
    details.appendChild(badge);

    const actions = document.createElement("div");
    actions.style.cssText = "display: flex; align-items: center; gap: 8px;";

    if (isActive) {
      const leaveBtn = document.createElement("button");
      leaveBtn.type = "button";
      leaveBtn.className = "btn";
      leaveBtn.textContent = "تسجيل مغادرة";
      leaveBtn.style.cssText = "padding: 6px 12px; font-size: 13px;";
      leaveBtn.addEventListener("click", () => markEmployeeLeft(emp.id, emp.full_name));
      actions.appendChild(leaveBtn);
    } else {
      const restoreBtn = document.createElement("button");
      restoreBtn.type = "button";
      restoreBtn.className = "btn";
      restoreBtn.textContent = "إعادة تفعيل";
      restoreBtn.style.cssText =
        "padding: 6px 12px; font-size: 13px; background-color: #16a34a; color: #ffffff; border: none;";
      restoreBtn.addEventListener("click", () => reactivateEmployee(emp.id, emp.full_name));
      actions.appendChild(restoreBtn);
    }

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "btn";
    deleteBtn.textContent = "حذف نهائي";
    deleteBtn.style.cssText =
      "padding: 6px 12px; font-size: 13px; background-color: #dc2626; color: #ffffff; border: none;";
    deleteBtn.addEventListener("click", () => deleteEmployeePermanently(emp.id, emp.full_name));

    actions.appendChild(deleteBtn);
    row.appendChild(details);
    row.appendChild(actions);
    return row;
  }

  function appendSectionGroup(titleText, list, isActive) {
    const groupWrapper = document.createElement("div");
    groupWrapper.style.marginBottom = "18px";

    const heading = document.createElement("h3");
    heading.textContent = `${titleText} (${list.length})`;
    heading.style.cssText =
      "margin: 0 0 10px 0; padding-bottom: 6px; font-size: 15px; border-bottom: 1px solid #e5e7eb;";

    groupWrapper.appendChild(heading);

    if (list.length === 0) {
      const emptyMsg = document.createElement("p");
      emptyMsg.textContent = isActive ? "لا يوجد موظفون نشطون حالياً" : "لا يوجد موظفون مغادرون";
      emptyMsg.style.cssText = "color: #6b7280; font-size: 13px; margin: 6px 0;";
      groupWrapper.appendChild(emptyMsg);
    } else {
      list.forEach((emp) => groupWrapper.appendChild(buildEmployeeRow(emp, isActive)));
    }

    container.appendChild(groupWrapper);
  }

  appendSectionGroup("الموظفون الحاليون", activeEmployees, true);
  appendSectionGroup("الموظفون المغادرون", leftEmployees, false);
}

async function markEmployeeLeft(employeeId, fullName) {
  const confirmed = window.confirm(
    `تأكيد تسجيل مغادرة الموظف "${fullName || ""}"؟ ستبقى سجلاته وفصل حساب الدخول.`
  );
  if (!confirmed) return;

  const { error } = await supabaseClient
    .from("employees")
    .update({
      employment_status: "left",
      auth_id: null
    })
    .eq("id", employeeId);

  if (error) {
    console.error("Mark employee left error:", error);
    alert("تعذر تسجيل مغادرة الموظف");
    return;
  }

  await loadEmployeesDirectory();
}
async function reactivateEmployee(employeeId, fullName) {
  const confirmed = window.confirm(
    `تأكيد إعادة تفعيل الموظف "${fullName || ""}" ونقله إلى الموظفين الحاليين؟`
  );
  if (!confirmed) return;

  const { error } = await supabaseClient
    .from("employees")
    .update({ employment_status: "active" })
    .eq("id", employeeId);

  if (error) {
    console.error("Reactivate employee error:", error);
    alert("تعذر إعادة تفعيل الموظف: " + error.message);
    return;
  }

  alert("تم إعادة تفعيل الموظف بنجاح");
  if (typeof loadAdminDashboard === "function") {
    await loadAdminDashboard();
  }
  if (typeof loadEmployeesDirectory === "function") {
  await loadEmployeesDirectory();
}
}
async function deleteEmployeePermanently(employeeId, fullName) {
  const confirmed = window.confirm(
    `تحذير: سيتم حذف الموظف "${fullName || ""}" نهائياً من جدول الموظفين. هل أنت متأكد؟`
  );
  if (!confirmed) return;

  const { error } = await supabaseClient
    .from("employees")
    .delete()
    .eq("id", employeeId);

  if (error) {
    console.error("Delete employee error:", error);
    alert("تعذر حذف الموظف نهائياً");
    return;
  }

  await loadEmployeesDirectory();
}

document.addEventListener("DOMContentLoaded", () => {
  loadEmployeesDirectory();
});