// =====================================================
// admin.js  (النسخة المعدّلة الكاملة)
// يعتمد على supabase.js اللي بيعرّف المتغير supabaseClient
// =====================================================

// لو عندك صفحة login.html فعّل الخيار ده (true) عشان يحوّل غير المسجلين
const REQUIRE_LOGIN = false;
const LOGIN_PAGE = "login.html";

let employeesList = [];
let companySettings = {
  bonus_amount: 1000,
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

// ---------- الخطوة 1: جلب البيانات ----------
async function loadAdminDashboard() {
  if (REQUIRE_LOGIN) {
    const { data: { session } } = await supabaseClient.auth.getSession();
    if (!session) {
      window.location.href = LOGIN_PAGE;
      return;
    }
  }

  const { data: settingsData, error: settingsError } = await supabaseClient
    .from("company_settings")
    .select("bonus_amount, bonus_min_remaining_days, warning_limit_days, updated_at, hours_per_leave_day")
   .order("id", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (settingsError) {
    console.error("خطأ في جلب company_settings:", settingsError.message);
  } else if (settingsData) {
    companySettings = { ...companySettings, ...settingsData };
  }

  const { data: empData, error: empError } = await supabaseClient
    .from("employees")
    .select("id, auth_id, full_name, email, role, total_annual_days, used_days, remaining_days, base_salary, permission_hours")
    .order("id", { ascending: true });

  if (empError) {
    console.error("خطأ في جلب employees:", empError.message);
    return;
  }

  employeesList = empData || [];
  renderEmployeesTable();
}

// ---------- الخطوة 2: حساب الشارات والراتب الصافي ----------
function calculateEmployeeStats(emp) {
  const baseSalary = Number(emp.base_salary) || 0;
  const totalAnnualDays = Number(emp.total_annual_days) || 0;
  const usedDays = Number(emp.used_days) || 0;
  const permissionHours = Number(emp.permission_hours) || 0;

  const hoursPerLeaveDay = Number(companySettings.hours_per_leave_day) || 8;
  const warningLimitDays = Number(companySettings.warning_limit_days) || 15;
  const bonusMinRemainingDays = Number(companySettings.bonus_min_remaining_days) || 5;
  const bonusAmount = Number(companySettings.bonus_amount) || 0;

  // الأذونات تتحول لأيام وتتحسب مع المستهلك
  const extraDays = Math.floor(permissionHours / hoursPerLeaveDay);
  const effectiveUsedDays = usedDays + extraDays;
  const effectiveRemainingDays = totalAnnualDays - effectiveUsedDays;
  const dailyRate = baseSalary / 30;

  let deduction = 0;
  let bonus = 0;
  const badges = [];

  // خصم لو الرصيد الفعلي بالسالب
  if (effectiveRemainingDays < 0) {
    deduction = Math.abs(effectiveRemainingDays) * dailyRate;
  }

  if (effectiveUsedDays >= warningLimitDays) {
    badges.push("تجاوز الليمت");
  }

  // البونص بيعتمد على الرصيد الفعلي (بعد حساب الأذونات) عشان ما يتعارضش مع الخصم
  if (effectiveRemainingDays >= bonusMinRemainingDays) {
    bonus = bonusAmount;
    badges.push("مؤهل للبونص");
  }

  const yearProgress = totalAnnualDays > 0
    ? Math.min(100, Math.round((effectiveUsedDays / totalAnnualDays) * 100))
    : 0;
  badges.push(`إكمال السنة: ${yearProgress}%`);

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
      else if (badge.includes("تجاوز الليمت")) badgeClass = "status-red";
      return `<span class="status-badge ${badgeClass}">${badge}</span>`;
    }).join(" ");

    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${escapeHtml(emp.full_name)}</td>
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

// ---------- الخطوة 3أ: إضافة موظف جديد ----------
async function addEmployee(event) {
  event.preventDefault();

  const full_name = document.getElementById("full_name").value.trim();
  const email = document.getElementById("email").value.trim();
  const role = document.getElementById("role").value;
  const total_annual_days = Number(document.getElementById("total_annual_days").value) || 0;
  const base_salary = Number(document.getElementById("base_salary").value) || 0;
  const permission_hours = Number(document.getElementById("permission_hours")?.value) || 0;

  if (!full_name || !email) {
    alert("الاسم والبريد الإلكتروني مطلوبان");
    return;
  }

  const { error } = await supabaseClient
    .from("employees")
    .insert([
      {
        full_name,
        email,
        role,
        total_annual_days,
        base_salary,
        permission_hours
      }
    ]);

  if (error) {
    alert("خطأ أثناء إضافة الموظف: " + error.message);
    return;
  }

  document.getElementById("addEmployeeForm").reset();
  await loadAdminDashboard();
}

// ---------- الخطوة 3ب: تصدير CSV لبرنامج C++ ----------
function exportEmployeesCSV() {
  const headers = ["full_name", "base_salary", "total_annual_days", "used_days", "permission_hours"];
  const rows = employeesList.map((emp) => [
    `"${protectCsvText(emp.full_name).replace(/"/g, '""')}"`,
    Number(emp.base_salary ?? 0),
    Number(emp.total_annual_days ?? 0),
    Number(emp.used_days ?? 0),
    Number(emp.permission_hours ?? 0)
  ].join(","));

  const csvContent = [headers.join(","), ...rows].join("\n");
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

  // لا نعدّل used_days أو remaining_days يدوياً (الداتابيز تحسبهم تلقائياً)
  const { error } = await supabaseClient
    .from("leaves")
    .insert([
      {
        employee_id: employeeId,
        start_date: startDate,
        days_count: daysCount,
        reason: reason,
      },
    ]);

  if (error) {
    if (errorEl) errorEl.textContent = "حدث خطأ أثناء تسجيل الإجازة: " + error.message;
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
loadCompanySettings();
  loadAdminDashboard();
});