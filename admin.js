// =====================================================
// admin.js
// يعتمد على supabase.js اللي بيعرّف المتغير supabaseClient
// =====================================================

const db = typeof supabaseClient !== "undefined" ? supabaseClient : window.supabaseClient;

const REQUIRE_LOGIN = true;
const LOGIN_PAGE = "login.html";

const MONTH_NAMES = [
  "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
  "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"
];

// Interface text only. Database values and notifications stay in Arabic.
function tx(ar, en) {
  return document.documentElement.lang.startsWith("en") ? en : ar;
}

function monthText(month) {
  const en = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  return tx(MONTH_NAMES[month - 1], en[month - 1]) || `${tx("شهر", "Month")} ${month}`;
}

const DEFAULT_GRADE_BONUSES = {};

let employeesList = [];
let currentCompanySettingsId = 1;
let selectedEvalMonth = new Date().getMonth() + 1;
let monthlyEvaluationsMap = {};
let monthlyBonuses = [];
let monthlyDeductions = [];

let companySettings = {
  company_name: "الشركة",
  default_annual_days: 21,
  bonus_min_remaining_days: 50,
  warning_limit_days: 70,
  hours_per_leave_day: 8,
  max_permission_hours: 5,
  bonus_amount: 0,
  evaluation_grade_bonuses: {}
};

// ---------- أدوات مساعدة ----------

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function protectCsvText(value) {
  const text = String(value ?? "");
  return /^[=+\-@]/.test(text) ? "'" + text : text;
}

function numOr(value, fallback) {
  if (value === null || value === undefined || value === "") return fallback;
  const n = Number(value);
  return Number.isNaN(n) ? fallback : n;
}

function nextMonthName(monthNum) {
  const nextIdx = monthNum % 12;
  return MONTH_NAMES[nextIdx];
}

function normalizeGradeKey(val) {
  return String(val ?? "")
    .trim()
    .replace(/\s+/g, "")
    .toUpperCase();
}

function getGradeBonusesMap() {
  let raw = companySettings.evaluation_grade_bonuses;
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw);
    } catch (_) {
      raw = {};
    }
  }
  return raw && typeof raw === "object" ? { ...raw } : {};
}

function resolveBonusByEvaluation(evalText) {
  const clean = String(evalText ?? "").trim();
  if (!clean) return 0;
  const map = getGradeBonusesMap();

  if (Object.prototype.hasOwnProperty.call(map, clean)) {
    return numOr(map[clean], 0);
  }

  const targetNorm = normalizeGradeKey(clean);
  const matchedKey = Object.keys(map).find((k) => normalizeGradeKey(k) === targetNorm);
  return matchedKey ? numOr(map[matchedKey], 0) : 0;
}

function createGradeRuleRow(gradeName = "", bonusValue = "") {
  const container = document.getElementById("gradeBonusRulesContainer");
  if (!container) return;

  const row = document.createElement("div");
  row.className = "grade-rule-row";
  row.style.cssText = "display: flex; gap: 6px; align-items: center; background: #fff; padding: 8px; border: 1px solid #e5e7eb; border-radius: 6px;";

  const gradeInput = document.createElement("input");
  gradeInput.type = "text";
  gradeInput.className = "grade-rule-name";
  gradeInput.placeholder = tx("التقدير (مثال: A+)", "Grade (e.g. A+)");
  gradeInput.value = gradeName;
  gradeInput.style.cssText = "flex: 1; min-width: 80px; padding: 6px;";

  const amountInput = document.createElement("input");
  amountInput.type = "number";
  amountInput.className = "grade-rule-amount";
  amountInput.placeholder = tx("المبلغ (جنيه)", "Amount (EGP)");
  amountInput.min = "0";
  amountInput.step = "0.01";
  amountInput.value = bonusValue === "" ? "" : String(bonusValue);
  amountInput.style.cssText = "width: 100px; padding: 6px;";

  const removeBtn = document.createElement("button");
  removeBtn.type = "button";
  removeBtn.className = "btn btn-reject";
  removeBtn.textContent = "✕";
  removeBtn.style.cssText = "padding: 6px 10px;";
  removeBtn.addEventListener("click", () => row.remove());

  row.append(gradeInput, amountInput, removeBtn);
  container.appendChild(row);
}

function renderGradeBonusRulesEditor(rulesObj) {
  const container = document.getElementById("gradeBonusRulesContainer");
  if (!container) return;
  container.replaceChildren();

  const entries = Object.entries(rulesObj || {});
  if (entries.length === 0) {
    createGradeRuleRow("", "");
    return;
  }

  entries.forEach(([grade, amount]) => {
    createGradeRuleRow(grade, amount);
  });
}

function collectGradeBonusRulesFromForm() {
  const result = {};
  document.querySelectorAll("#gradeBonusRulesContainer .grade-rule-row").forEach((row) => {
    const grade = row.querySelector(".grade-rule-name")?.value.trim() || "";
    const rawAmt = row.querySelector(".grade-rule-amount")?.value;
    if (!grade) return;
    const amt = rawAmt === "" ? 0 : Number(rawAmt);
    if (Number.isFinite(amt) && amt >= 0) {
      result[grade] = amt;
    }
  });
  return result;
}

function getEvalRecord(empId, monthNum) {
  const empMap = monthlyEvaluationsMap[empId] || {};
  const existing = empMap[monthNum];
  if (existing) return existing;

  const emp = employeesList.find((e) => e.id === empId);
  const bonusRec = monthlyBonuses.find((b) => b.employee_id === empId && Number(b.month) === Number(monthNum));
  return {
    evaluation: monthNum === new Date().getMonth() + 1 ? (emp?.monthly_evaluation ?? "") : "",
    bonus_mode: emp?.evaluation_bonus_mode || "grade_mapped",
    auto_bonus_amount: bonusRec ? Number(bonusRec.amount) : 0
  };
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

  const { error: yearError } = await db.rpc("start_new_year_if_due");
  if (yearError) {
    console.error("خطأ في فحص السنة الجديدة:", yearError.message);
  }

  const { data: settingsData, error: settingsError } = await db
    .from("company_settings")
    .select("*")
    .eq("id", 1)
    .maybeSingle();

  if (settingsError) {
    console.error("خطأ في جلب company_settings:", settingsError.message);
  } else if (settingsData) {
    currentCompanySettingsId = settingsData.id ?? 1;
    let parsedRules = {};
    if (typeof settingsData.evaluation_grade_bonuses === "string") {
      try {
        parsedRules = JSON.parse(settingsData.evaluation_grade_bonuses || "{}");
      } catch (_) {
        parsedRules = {};
      }
    } else if (settingsData.evaluation_grade_bonuses && typeof settingsData.evaluation_grade_bonuses === "object") {
      parsedRules = settingsData.evaluation_grade_bonuses;
    }
    companySettings = {
      ...companySettings,
      ...settingsData,
      evaluation_grade_bonuses: { ...parsedRules }
    };
  }

  const { data: empData, error: empError } = await db
    .from("employees")
    .select("id, auth_id, full_name, email, role, employment_status, total_annual_days, used_days, remaining_days, base_salary, permission_hours, manual_bonus, job_title, monthly_evaluation, evaluation_bonus_mode")
    .order("id", { ascending: true });

  if (empError) {
    console.error("خطأ في جلب employees:", empError.message);
    return;
  }

  employeesList = (empData || []).map((e) => ({
    ...e,
    evaluation_bonus_mode: e.evaluation_bonus_mode || "grade_mapped"
  }));

  await loadMonthlyDeductions();
  await loadMonthlyBonuses();
  await loadMonthlyEvaluations(new Date().getFullYear());
  populateEvalMonthSelector();
  renderBonusList();
  fillAlertOptions();
  renderMeetingEmployeePicker();
  fillSettingsForm();
  fillBonusOptions();
  fillEditOptions();
  populateLeaveEmployeesDropdown();
  renderEmployeesTable();
  fillNotificationLogOptions();
  await loadNotificationLog();
}

// ---------- إعدادات الشركة الموحدة ----------
function fillSettingsForm() {
  const nameInput = document.getElementById("companyNameInput");
  const daysInput = document.getElementById("defaultAnnualDaysInput");
  const bonusPctInput = document.getElementById("bonusMinPctInput");
  const warningLimitInput = document.getElementById("warningLimitDaysInput");
  const hoursPerDayInput = document.getElementById("hoursPerLeaveDayInput");
  const hoursInput = document.getElementById("maxPermissionHoursInput");
  const bonusInput = document.getElementById("bonusAmountInput");
  const addFormTotal = document.getElementById("total_annual_days");

  const defaultAnnual = numOr(
    companySettings.default_annual_days ?? employeesList[0]?.total_annual_days,
    21
  );

  if (nameInput) nameInput.value = companySettings.company_name ?? "الشركة";
  if (daysInput) daysInput.value = defaultAnnual;
  if (bonusPctInput) bonusPctInput.value = numOr(companySettings.bonus_min_remaining_days, 50);
  if (warningLimitInput) warningLimitInput.value = numOr(companySettings.warning_limit_days, 70);
  if (hoursPerDayInput) hoursPerDayInput.value = numOr(companySettings.hours_per_leave_day, 8);
  if (hoursInput) hoursInput.value = numOr(companySettings.max_permission_hours, 5);
  if (bonusInput) bonusInput.value = numOr(companySettings.bonus_amount, 0);
  renderGradeBonusRulesEditor(getGradeBonusesMap());
  if (addFormTotal && addFormTotal.value === "") addFormTotal.placeholder = tx(`افتراضي (${defaultAnnual})`, `Default (${defaultAnnual})`);
}

async function handleSaveCompanySettings(event) {
  event.preventDefault();

  const msgEl = document.getElementById("companySettingsMsg");
  if (msgEl) msgEl.textContent = "";

  const companyName = document.getElementById("companyNameInput")?.value.trim() || "الشركة";
  const defaultAnnualDays = Number(document.getElementById("defaultAnnualDaysInput")?.value);
  const bonusMinPct = Number(document.getElementById("bonusMinPctInput")?.value);
  const warningLimitDays = Number(document.getElementById("warningLimitDaysInput")?.value);
  const hoursPerLeaveDay = Number(document.getElementById("hoursPerLeaveDayInput")?.value);
  const maxPermissionHours = Number(document.getElementById("maxPermissionHoursInput")?.value);
  const bonusAmount = Number(document.getElementById("bonusAmountInput")?.value);
  const gradeBonuses = collectGradeBonusRulesFromForm();

  const numericValues = [
    defaultAnnualDays,
    bonusMinPct,
    warningLimitDays,
    hoursPerLeaveDay,
    maxPermissionHours,
    bonusAmount,
    ...Object.values(gradeBonuses)
  ];

  if (numericValues.some((n) => !Number.isFinite(n) || n < 0)) {
    if (msgEl) {
      msgEl.style.color = "#dc2626";
      msgEl.textContent = tx("يرجى إدخال أرقام صحيحة (صفر أو أكثر).", "Please enter valid numbers (zero or more).");
    }
    return;
  }

  const payload = {
    company_name: companyName,
    default_annual_days: defaultAnnualDays,
    bonus_min_remaining_days: bonusMinPct,
    warning_limit_days: warningLimitDays,
    hours_per_leave_day: hoursPerLeaveDay > 0 ? hoursPerLeaveDay : 8,
    max_permission_hours: maxPermissionHours,
    bonus_amount: bonusAmount,
    evaluation_grade_bonuses: gradeBonuses
  };

  const targetId = currentCompanySettingsId ?? 1;
  const { error } = await db
    .from("company_settings")
    .upsert({ id: targetId, ...payload }, { onConflict: "id" });

  if (error) {
    if (msgEl) {
      msgEl.style.color = "#dc2626";
      msgEl.textContent = tx("حدث خطأ أثناء حفظ إعدادات الشركة: ", "Error saving company settings: ") + error.message;
    }
    return;
  }

  companySettings = { ...companySettings, ...payload };

  if (msgEl) {
    msgEl.style.color = "#16a34a";
    msgEl.textContent = tx("تم حفظ إعدادات الشركة ومبالغ التقييمات بنجاح دون المساس بأرصدة الموظفين الحالية.", "Company settings and grade amounts saved. Employee balances were not changed.");
  }

  alert(tx("تم حفظ إعدادات الشركة بنجاح.", "Company settings saved."));
  await loadAdminDashboard();
}

// ---------- التقييمات الشهرية (12 شهر) وحفظها وحذف بونص الشهر ----------
function populateEvalMonthSelector() {
  const sel = document.getElementById("eval_month_selector");
  if (!sel) return;
  if (sel.options.length === 0) {
    MONTH_NAMES.forEach((name, idx) => {
      sel.add(new Option(name, String(idx + 1)));
    });
    sel.addEventListener("change", () => {
      selectedEvalMonth = Number(sel.value) || (new Date().getMonth() + 1);
      renderEmployeesTable();
    });
  }
  sel.value = String(selectedEvalMonth);
}

async function loadMonthlyEvaluations(year) {
  monthlyEvaluationsMap = {};

  const { data, error } = await db
    .from("monthly_evaluations")
    .select("employee_id, year, month, evaluation, bonus_mode, auto_bonus_amount")
    .eq("year", year);

  if (!error && Array.isArray(data)) {
    data.forEach((row) => {
      if (!monthlyEvaluationsMap[row.employee_id]) {
        monthlyEvaluationsMap[row.employee_id] = {};
      }
      monthlyEvaluationsMap[row.employee_id][Number(row.month)] = {
        evaluation: row.evaluation ?? "",
        bonus_mode: row.bonus_mode || "grade_mapped",
        auto_bonus_amount: Number(row.auto_bonus_amount) || 0
      };
    });
  }

  const currentMonth = new Date().getMonth() + 1;
  employeesList.forEach((emp) => {
    if (!monthlyEvaluationsMap[emp.id]) monthlyEvaluationsMap[emp.id] = {};
    if (!monthlyEvaluationsMap[emp.id][currentMonth]) {
      const bonusRec = monthlyBonuses.find((b) => b.employee_id === emp.id && Number(b.month) === currentMonth);
      monthlyEvaluationsMap[emp.id][currentMonth] = {
        evaluation: emp.monthly_evaluation ?? "",
        bonus_mode: emp.evaluation_bonus_mode || "grade_mapped",
        auto_bonus_amount: bonusRec ? Number(bonusRec.amount) : 0
      };
    }
  });
}

async function persistSingleEmployeeEvaluation(emp, monthNum, evalText, chosenMode, sendAlertFlag = true) {
  const year = new Date().getFullYear();
  const cleanEval = String(evalText ?? "").trim();
  const mode = chosenMode === "manual_only" ? "manual_only" : "grade_mapped";
  const monthName = MONTH_NAMES[monthNum - 1] || `شهر ${monthNum}`;
  const targetSalaryMonthName = nextMonthName(monthNum);

  const prevRec = getEvalRecord(emp.id, monthNum);
  const prevMode = prevRec.bonus_mode || "grade_mapped";

  let computedBonus = 0;
  if (mode === "grade_mapped") {
    computedBonus = cleanEval ? resolveBonusByEvaluation(cleanEval) : 0;
  } else {
    computedBonus = 0;
  }

  // الحفظ في الجدول الأساسي، ولازم نتأكد إنه نجح
  const { error: evalErr } = await db
    .from("monthly_evaluations")
    .upsert(
      {
        employee_id: emp.id,
        year,
        month: monthNum,
        evaluation: cleanEval,
        bonus_mode: mode,
        auto_bonus_amount: computedBonus,
        updated_at: new Date().toISOString()
      },
      { onConflict: "employee_id,year,month" }
    );

  if (evalErr) {
    console.error("monthly_evaluations upsert failed:", emp.full_name, evalErr);
    return { ok: false, message: `${emp.full_name || emp.id}: ${evalErr.message}` };
  }

  // نحدّث الذاكرة بعد نجاح الحفظ بس
  if (!monthlyEvaluationsMap[emp.id]) monthlyEvaluationsMap[emp.id] = {};
  monthlyEvaluationsMap[emp.id][monthNum] = {
    evaluation: cleanEval,
    bonus_mode: mode,
    auto_bonus_amount: computedBonus
  };

  if (monthNum === new Date().getMonth() + 1) {
    const { error: empErr } = await db
      .from("employees")
      .update({ monthly_evaluation: cleanEval || null })
      .eq("id", emp.id);
    if (empErr) {
      console.error("employees update failed:", empErr);
    } else {
      emp.monthly_evaluation = cleanEval || null;
    }
  }

  if (mode === "grade_mapped") {
    const publishBonus = computedBonus > 0;
    const ok = await setMonthlyBonus(emp.id, year, monthNum, computedBonus, publishBonus);
    if (ok && cleanEval && sendAlertFlag) {
      const msg = `تم إضافة تقييمك الشهري لشهر ${monthName} وسيتم إضافة البونص وقدره ${computedBonus} جنيه مع مرتب شهر ${targetSalaryMonthName}`;
      await notifyEmployee(emp.id, msg);
    }
  } else if (mode === "manual_only") {
    if (prevMode === "grade_mapped") {
      await setMonthlyBonus(emp.id, year, monthNum, 0, false);
    }
    if (cleanEval && sendAlertFlag) {
      await notifyEmployee(emp.id, `تم إضافة تقييمك الشهري لشهر ${monthName}`);
    }
  }

  return { ok: true };
}

async function saveAllVisibleEvaluations() {
  const monthNum = selectedEvalMonth || (new Date().getMonth() + 1);
  const saveBtn = document.getElementById("saveEvaluationsBtn");
  if (saveBtn) saveBtn.disabled = true;

  const failures = [];

  try {
    const rows = Array.from(document.querySelectorAll("#employeesTableBody tr"));
    for (const tr of rows) {
      const input = tr.querySelector(".deduction-input");
      const owner = employeesList.find((e) => String(e.id) === String(tr.dataset.employeeId));
      if (!input || !owner || input.value === input.defaultValue) continue;
      const failure = await persistDeduction(owner, monthNum, input.value);
      if (failure) failures.push(failure);
    }
    await loadMonthlyDeductions();

    for (const tr of rows) {
      const empId = tr.dataset.employeeId;
      const emp = employeesList.find((e) => String(e.id) === String(empId));
      if (!emp) continue;

      const evalInput = tr.querySelector(".monthly-eval-input");
      const modeSelect = tr.querySelector(".monthly-eval-mode");
      if (!evalInput || !modeSelect) continue;

      const nextVal = evalInput.value.trim();
      const nextMode = modeSelect.value;
      const prevVal = evalInput.dataset.lastSaved ?? "";
      const prevMode = modeSelect.dataset.lastMode ?? "grade_mapped";
      const changed = nextVal !== prevVal || nextMode !== prevMode;

      const result = await persistSingleEmployeeEvaluation(emp, monthNum, nextVal, nextMode, changed);
      if (result && result.ok === false) failures.push(result.message);
    }

    await loadMonthlyBonuses();
    renderBonusList();
    renderEmployeesTable();

    if (failures.length) {
      alert(
        tx(`تم الحفظ مع وجود ${failures.length} خطأ:\n\n`, `Saved with ${failures.length} error(s):\n\n`) +
        failures.slice(0, 5).join("\n") +
        (failures.length > 5 ? "\n..." : "") +
        tx("\n\nافتح Console (F12) لتفاصيل أكتر.", "\n\nOpen the Console (F12) for details.")
      );
    } else {
      alert(tx("تم حفظ التقييمات والبونص والخصم بنجاح.", "Ratings, bonus and deductions saved."));
    }
  } finally {
    if (saveBtn) saveBtn.disabled = false;
  }
}

async function clearAllBonusesForSelectedMonth() {
  const monthNum = selectedEvalMonth || (new Date().getMonth() + 1);
  const monthLabel = monthText(monthNum);
  const year = new Date().getFullYear();

  const confirmed = confirm(tx(`تأكيد حذف كل البونص المحطوط لكل الموظفين في شهر ${monthLabel} ${year}؟`, `Delete all bonuses for all employees for ${monthLabel} ${year}?`));
  if (!confirmed) return;

  const btn = document.getElementById("clearAllMonthBonusesBtn");
  if (btn) btn.disabled = true;

  try {
    const { error: delErr } = await db
      .from("monthly_bonuses")
      .delete()
      .eq("year", year)
      .eq("month", monthNum);

    if (delErr) {
      alert(tx("تعذر حذف بونص الشهر: ", "Failed to delete the month's bonus: ") + delErr.message);
      return;
    }

    await db
      .from("monthly_evaluations")
      .update({ auto_bonus_amount: 0, updated_at: new Date().toISOString() })
      .eq("year", year)
      .eq("month", monthNum);

    await loadMonthlyBonuses();
    await loadMonthlyEvaluations(year);
    renderBonusList();
    renderEmployeesTable();
    alert(tx(`تم حذف كل البونص المسجل في شهر ${monthLabel} ${year} بنجاح.`, `All bonuses for ${monthLabel} ${year} were deleted.`));
  } finally {
    if (btn) btn.disabled = false;
  }
}

// ---------- حساب الشارات والنسب المئوية والراتب الصافي ----------
function calculateEmployeeStats(emp, month = selectedEvalMonth || (new Date().getMonth() + 1)) {
  const baseSalary = Number(emp.base_salary) || 0;
  const totalAnnualDays = Number(emp.total_annual_days) || 0;
  const usedDays = Number(emp.used_days) || 0;
  const permissionHours = Number(emp.permission_hours) || 0;

  const hoursPerLeaveDay = numOr(companySettings.hours_per_leave_day, 8) || 8;
  const maxPermissionHours = numOr(companySettings.max_permission_hours, 5);
  const warningLimitDays = numOr(companySettings.warning_limit_days, 70);
  const bonusMinPct = numOr(companySettings.bonus_min_remaining_days, 50);

  const excessHours = Math.max(0, permissionHours - maxPermissionHours);
  const extraDays = excessHours / hoursPerLeaveDay;
  const effectiveUsedDays = Number((usedDays + extraDays).toFixed(2));
  const effectiveRemainingDays = Number((totalAnnualDays - effectiveUsedDays).toFixed(2));
  const remainingPct = totalAnnualDays > 0
    ? Number(((effectiveRemainingDays / totalAnnualDays) * 100).toFixed(1))
    : 0;

  const deduction = getDeduction(emp.id, month);
  const bonus = Number(emp.manual_bonus) || 0;
  const badges = [];

  const bonusEligible = effectiveRemainingDays >= 0 && remainingPct > bonusMinPct;

  if (effectiveRemainingDays < 0) {
    badges.push(tx(`تجاوز الرصيد (${Math.abs(effectiveRemainingDays)} يوم)`, `Balance exceeded (${Math.abs(effectiveRemainingDays)} days)`));
  } else if (totalAnnualDays > 0 && effectiveUsedDays / totalAnnualDays * 100 >= warningLimitDays && !bonusEligible) {
    badges.push(tx(`تجاوز حد التنبيه (المتبقي ${remainingPct}%)`, `Warning limit passed (${remainingPct}% left)`));
  }

  if (bonusEligible) {
    badges.push(tx(`مؤهل للبونص (المتبقي ${effectiveRemainingDays} يوم / ${remainingPct}% > ${bonusMinPct}%)`, `Bonus eligible (${effectiveRemainingDays} days left / ${remainingPct}% > ${bonusMinPct}%)`));
  }

  const yearProgress = totalAnnualDays > 0
    ? Math.min(100, Math.round((effectiveUsedDays / totalAnnualDays) * 100))
    : 0;
  badges.push(tx(`استهلاك الإجازات: ${yearProgress}%`, `Leave used: ${yearProgress}%`));

  const netSalary = baseSalary + bonus - deduction;

  return {
    badges,
    effectiveUsedDays,
    effectiveRemainingDays,
    remainingPct,
    yearProgress,
    deduction,
    netSalary: netSalary.toFixed(2)
  };
}

function renderEmployeesTable() {
  const tbody = document.getElementById("employeesTableBody");
  if (!tbody) return;
  tbody.innerHTML = "";

  const monthNum = selectedEvalMonth || (new Date().getMonth() + 1);
  const monthLabel = monthText(monthNum);

  employeesList.forEach((emp) => {
    const stats = calculateEmployeeStats(emp);
    const evalRec = getEvalRecord(emp.id, monthNum);
    const currentRowMode = evalRec.bonus_mode || emp.evaluation_bonus_mode || "grade_mapped";
    const monthBonusRec = monthlyBonuses.find(
      (b) => b.employee_id === emp.id && Number(b.month) === Number(monthNum)
    );
    const monthBonusVal = monthBonusRec ? Number(monthBonusRec.amount) : Number(evalRec.auto_bonus_amount || 0);
    const modeLabel = currentRowMode === "grade_mapped"
      ? tx("تقييم + مبلغ", "Rating + amount")
      : tx("تقييم فقط", "Rating only");

    const badgesHtml = stats.badges.map((badge) => {
      let badgeClass = "status-yellow";
      if (badge.includes(tx("مؤهل للبونص", "Bonus eligible"))) badgeClass = "status-green";
      else if (badge.includes(tx("تجاوز حد التنبيه", "Warning limit passed")) || badge.includes(tx("تجاوز الرصيد", "Balance exceeded"))) badgeClass = "status-red";
      return `<span class="status-badge ${badgeClass}">${escapeHtml(badge)}</span>`;
    }).join(" ");

    const tr = document.createElement("tr");
    tr.dataset.employeeId = String(emp.id);
    tr.innerHTML = `
      <td>${escapeHtml(emp.full_name)}</td>
      <td>${escapeHtml(emp.job_title || "-")}</td>
      <td>${Number(emp.total_annual_days) || 0}</td>
      <td>${stats.effectiveUsedDays}</td>
      <td>${Number(((Number(emp.total_annual_days) || 0) - (Number(emp.used_days) || 0)).toFixed(2))}</td>
      <td>${stats.effectiveRemainingDays} (${stats.remainingPct}%)</td>
      <td>${Number(emp.permission_hours) || 0}</td>
      <td>${(Number(emp.base_salary) || 0).toFixed(2)}</td>
      <td>
        <div style="display: flex; gap: 6px; align-items: center;">
          <span style="white-space: nowrap; font-weight: 700;">${tx("خصم ", "Deduction ")}${escapeHtml(monthLabel)}:</span>
          <input type="number" class="deduction-input" min="0" step="0.01" value="${stats.deduction}" aria-label="${tx("خصم", "Deduction")} ${escapeHtml(monthLabel)}" style="width: 90px; padding: 6px;" />
          <button type="button" class="btn btn-sm btn-approve deduction-save">${tx("حفظ", "Save")}</button>
        </div>
      </td>
      <td>${stats.netSalary}</td>
      <td>${escapeHtml(modeLabel)}</td>
      <td>
        <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
          <input
            type="text"
            class="monthly-eval-input"
            data-emp-id="${escapeHtml(emp.id)}"
            value="${escapeHtml(evalRec.evaluation ?? "")}"
            placeholder="${tx("تقييم ", "Rating ")}${escapeHtml(monthLabel)}..."
            style="min-width: 110px; padding: 6px 8px;"
          />
          <select class="monthly-eval-mode" style="padding: 6px;">
            <option value="grade_mapped" ${currentRowMode === "grade_mapped" ? "selected" : ""}>${tx("تقييم + مبلغ", "Rating + amount")}</option>
            <option value="manual_only" ${currentRowMode === "manual_only" ? "selected" : ""}>${tx("تقييم فقط", "Rating only")}</option>
          </select>
          <span class="status-badge status-green" style="white-space: nowrap;">
            ${tx("بونص ", "Bonus ")}${escapeHtml(monthLabel)}: ${monthBonusVal.toFixed(0)} ${tx("ج", "EGP")}
          </span>
          ${stats.deduction > 0 ? `<span class="status-badge status-red" style="white-space: nowrap;">${tx("خصم ", "Deduction ")}${escapeHtml(monthLabel)}: ${stats.deduction} ${tx("ج", "EGP")}</span>` : ""}
        </div>
      </td>
      <td>${badgesHtml}</td>
    `;

    tr.querySelector(".deduction-save").addEventListener("click", () =>
      saveDeduction(emp, monthNum, tr.querySelector(".deduction-input").value));

    const evalInput = tr.querySelector(".monthly-eval-input");
    const modeSelect = tr.querySelector(".monthly-eval-mode");

    if (evalInput && modeSelect) {
      evalInput.dataset.lastSaved = evalRec.evaluation ?? "";
      modeSelect.dataset.lastMode = currentRowMode;
      evalInput.addEventListener("keydown", async (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          await saveAllVisibleEvaluations();
        }
      });
    }

    tbody.appendChild(tr);
  });
}

// ---------- البونص الشهري ----------
async function loadMonthlyBonuses() {
  const { data, error } = await db
    .from("monthly_bonuses")
    .select("employee_id, year, month, amount, published")
    .eq("year", new Date().getFullYear())
    .order("month", { ascending: true });

  if (error) {
    console.error("خطأ في جلب البونص الشهري:", error.message);
    monthlyBonuses = [];
  } else {
    monthlyBonuses = data || [];
  }

  const month = new Date().getMonth() + 1;
  employeesList.forEach((emp) => {
    const current = monthlyBonuses.find((b) => b.employee_id === emp.id && Number(b.month) === month);
    emp.manual_bonus = current ? Number(current.amount) : 0;
  });
}

function renderBonusList() {
  const box = document.getElementById("pendingBonuses");
  if (!box) return;
  box.replaceChildren();

  if (monthlyBonuses.length === 0) {
    box.textContent = tx("لا يوجد بونص مسجل السنة دي", "No bonuses recorded this year");
    return;
  }

  monthlyBonuses.forEach((bonus) => {
    const emp = employeesList.find((e) => e.id === bonus.employee_id);
    if (!emp) return;

    const line = document.createElement("div");
    line.style.cssText = "display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-top: 10px;";

    const text = document.createElement("span");
    const state = bonus.published ? tx("منشور للموظف", "Visible to employee") : tx("محجوب عن الموظف", "Hidden from employee");
    text.textContent = tx(`${emp.full_name}: ${Number(bonus.amount)} جنيه على شهر ${monthText(bonus.month)} ${bonus.year} (${state})`, `${emp.full_name}: ${Number(bonus.amount)} EGP for ${monthText(bonus.month)} ${bonus.year} (${state})`);

    const actions = document.createElement("span");
    actions.style.cssText = "display: flex; gap: 8px;";

    const addButton = (label, className, amount, publish, question) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = className;
      button.textContent = label;
      button.addEventListener("click", async () => {
        if (!confirm(question)) return;
        button.disabled = true;
        await setMonthlyBonus(bonus.employee_id, bonus.year, bonus.month, amount, publish);
        await loadAdminDashboard();
      });
      actions.appendChild(button);
    };

    const label = bonus.published ? tx("حجب عن الموظف", "Hide from employee") : tx("نشر للموظف", "Publish to employee");
    addButton(label, bonus.published ? "btn" : "btn btn-approve", Number(bonus.amount), !bonus.published, `${label}${tx("؟", "?")}`);
    addButton(tx("حذف", "Delete"), "btn btn-reject", 0, false, tx("حذف البونص ده؟", "Delete this bonus?"));

    line.append(text, actions);
    box.appendChild(line);
  });
}

async function setMonthlyBonus(employeeId, year, month, amount, publish) {
  const numericAmount = Number(amount) || 0;

  if (numericAmount === 0) {
    const { error: delErr } = await db
      .from("monthly_bonuses")
      .delete()
      .eq("employee_id", employeeId)
      .eq("year", year)
      .eq("month", month);

    if (delErr) {
      console.warn("تعذر حذف البونص الصفري من monthly_bonuses:", delErr.message);
    }
    return true;
  }

  const { error: rpcError } = await db.rpc("set_monthly_bonus", {
    p_employee_id: employeeId,
    p_year: year,
    p_month: month,
    p_amount: numericAmount,
    p_publish: Boolean(publish)
  });

  if (!rpcError) {
    return true;
  }

  console.warn("فشل RPC set_monthly_bonus، جارٍ المحاولة بـ upsert:", rpcError.message);

  const { error: upErr } = await db
    .from("monthly_bonuses")
    .upsert(
      {
        employee_id: employeeId,
        year,
        month,
        amount: numericAmount,
        published: Boolean(publish)
      },
      { onConflict: "employee_id,year,month" }
    );

  if (upErr) {
    console.error("فشل upsert في monthly_bonuses:", upErr);
    alert(tx("تعذر حفظ البونص في قاعدة البيانات: ", "Failed to save the bonus to the database: ") + upErr.message);
    return false;
  }

  return true;
}

// ---------- الخصم اليدوي (لكل شهر لوحده) ----------
async function loadMonthlyDeductions() {
  const { data, error } = await db
    .from("monthly_deductions")
    .select("employee_id, month, amount")
    .eq("year", new Date().getFullYear());

  if (error) console.error("تعذر جلب الخصومات:", error.message);
  monthlyDeductions = data || [];
}

function getDeduction(empId, month) {
  const record = monthlyDeductions.find((d) => d.employee_id === empId && Number(d.month) === Number(month));
  return Number(record?.amount) || 0;
}

// بترجع رسالة الخطأ، أو null لو الحفظ نجح
async function persistDeduction(emp, month, rawValue) {
  const amount = Number(rawValue);
  if (rawValue === "" || !Number.isFinite(amount) || amount < 0) {
    return tx(`${emp.full_name}: اكتب مبلغ خصم صحيح (صفر لإلغاء الخصم)`, `${emp.full_name}: enter a valid deduction (zero removes it)`);
  }

  const { error } = await db
    .from("monthly_deductions")
    .upsert(
      { employee_id: emp.id, year: new Date().getFullYear(), month, amount },
      { onConflict: "employee_id,year,month" }
    );

  if (error) return tx(`${emp.full_name}: الخصم متحفظش: ${error.message}`, `${emp.full_name}: deduction not saved: ${error.message}`);

  if (amount > 0) {
    const reason = calculateEmployeeStats(emp).effectiveRemainingDays < 0 ? "تجاوزت رصيد الإجازات، و" : "";
    await notifyEmployee(emp.id, `${reason}تم خصم ${amount} جنيه من مرتب شهر ${MONTH_NAMES[month - 1]}`);
  }
  return null;
}

async function saveDeduction(emp, month, rawValue) {
  const failure = await persistDeduction(emp, month, rawValue);
  alert(failure || tx("تم حفظ الخصم", "Deduction saved"));
  if (!failure) await loadAdminDashboard();
}

// ---------- تنبيهات المدير للموظف وتنبيهات الاجتماعات ----------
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
  select.replaceChildren(new Option(tx("اختر الموظف", "Select employee"), ""));
  employeesList.forEach((emp) => select.add(new Option(emp.full_name, emp.id)));
}

async function sendAlert(event) {
  event.preventDefault();

  const employeeId = document.getElementById("alert_employee").value;
  const message = document.getElementById("alert_message").value.trim();

  if (!employeeId || !message) {
    alert(tx("اختر الموظف واكتب نص التنبيه", "Select an employee and write the alert text"));
    return;
  }

  if (await notifyEmployee(employeeId, message)) {
    alert(tx("تم إرسال التنبيه", "Alert sent"));
    event.target.reset();
    await loadNotificationLog();
  } else {
    alert(tx("تعذر إرسال التنبيه", "Failed to send the alert"));
  }
}

function getMeetingTargetEmployees() {
  return employeesList.filter((emp) => {
    const status = String(emp.employment_status || emp.status || "active").trim().toLowerCase();
    return status === "active" || status === "نشط";
  });
}

function renderMeetingEmployeePicker() {
  const listEl = document.getElementById("meetingEmployeeList");
  const selectAllEl = document.getElementById("selectAllMeetingEmployees");
  if (!listEl) return;

  const query = (document.getElementById("meetingEmployeeSearch")?.value || "").trim().toLowerCase();
  const candidates = getMeetingTargetEmployees().filter((emp) =>
    String(emp.full_name || "").toLowerCase().includes(query)
  );

  listEl.replaceChildren();

  if (candidates.length === 0) {
    listEl.textContent = tx("لا يوجد موظفون مطابقون للبحث", "No employees match your search");
    if (selectAllEl) {
      selectAllEl.checked = false;
      selectAllEl.indeterminate = false;
    }
    return;
  }

  candidates.forEach((emp) => {
    const label = document.createElement("label");
    label.style.cssText = "display: flex; align-items: center; gap: 8px; cursor: pointer; padding: 4px 6px;";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.className = "meeting-emp-checkbox";
    checkbox.value = String(emp.id);
    checkbox.addEventListener("change", syncMeetingSelectAllCheckbox);

    const nameSpan = document.createElement("span");
    nameSpan.textContent = emp.full_name || tx("موظف", "Employee");

    label.append(checkbox, nameSpan);
    listEl.appendChild(label);
  });

  syncMeetingSelectAllCheckbox();
}

function syncMeetingSelectAllCheckbox() {
  const selectAllEl = document.getElementById("selectAllMeetingEmployees");
  if (!selectAllEl) return;
  const boxes = Array.from(document.querySelectorAll("#meetingEmployeeList .meeting-emp-checkbox"));
  if (boxes.length === 0) {
    selectAllEl.checked = false;
    selectAllEl.indeterminate = false;
    return;
  }
  const checkedCount = boxes.filter((b) => b.checked).length;
  selectAllEl.checked = checkedCount === boxes.length;
  selectAllEl.indeterminate = checkedCount > 0 && checkedCount < boxes.length;
}

function buildMeetingNotificationMessage() {
  const dateVal = document.getElementById("meeting_date")?.value || "";
  const timeVal = document.getElementById("meeting_time")?.value || "";
  const topicVal = (document.getElementById("meeting_topic")?.value || "").trim();

  if (!dateVal || !timeVal) {
    alert(tx("يرجى تحديد تاريخ ووقت الاجتماع أولاً", "Please choose the meeting date and time first"));
    return null;
  }

  const formattedDate = new Date(`${dateVal}T00:00:00`).toLocaleDateString("ar-EG");
  const topicPart = topicVal ? ` (${topicVal})` : "";
  return `تنبيه اجتماع${topicPart} يوم ${formattedDate} الساعة ${timeVal}`;
}

async function dispatchMeetingAlert(targetIds) {
  const message = buildMeetingNotificationMessage();
  if (!message) return;

  if (!targetIds || targetIds.length === 0) {
    alert(tx("اختر موظفاً واحداً على الأقل أو اضغط «إرسال لكل الموظفين»", "Select at least one employee or press “Send to all employees”"));
    return;
  }

  const rowsToInsert = targetIds.map((employee_id) => ({
    employee_id,
    message,
    is_read: false
  }));

  const { error } = await db.from("notifications").insert(rowsToInsert);
  if (error) {
    alert(tx("تعذر إرسال تنبيه الاجتماع: ", "Failed to send the meeting alert: ") + error.message);
    return;
  }

  alert(tx(`تم إرسال تنبيه الاجتماع إلى ${targetIds.length} موظف`, `Meeting alert sent to ${targetIds.length} employee(s)`));
  document.getElementById("meetingAlertForm")?.reset();
  const searchInput = document.getElementById("meetingEmployeeSearch");
  if (searchInput) searchInput.value = "";
  renderMeetingEmployeePicker();
  await loadNotificationLog();
}

function initMeetingAlerts() {
  document.getElementById("meetingEmployeeSearch")?.addEventListener("input", renderMeetingEmployeePicker);

  document.getElementById("selectAllMeetingEmployees")?.addEventListener("change", (e) => {
    const checked = e.target.checked;
    document
      .querySelectorAll("#meetingEmployeeList .meeting-emp-checkbox")
      .forEach((cb) => {
        cb.checked = checked;
      });
    syncMeetingSelectAllCheckbox();
  });

  document.getElementById("sendMeetingAllBtn")?.addEventListener("click", async () => {
    const allIds = getMeetingTargetEmployees().map((emp) => emp.id);
    await dispatchMeetingAlert(allIds);
  });

  document.getElementById("meetingAlertForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const selectedIds = Array.from(
      document.querySelectorAll("#meetingEmployeeList .meeting-emp-checkbox:checked")
    ).map((cb) => cb.value);
    await dispatchMeetingAlert(selectedIds);
  });
}

// ---------- سجل التنبيهات لكل موظف ----------
function fillNotificationLogOptions() {
  const select = document.getElementById("log_employee");
  if (!select) return;
  const selected = select.value;
  select.replaceChildren(new Option(tx("اختر الموظف", "Select employee"), ""));
  employeesList.forEach((emp) => select.add(new Option(emp.full_name, emp.id)));
  select.value = selected;
}

async function loadNotificationLog() {
  const select = document.getElementById("log_employee");
  const box = document.getElementById("notificationLog");
  if (!select || !box) return;

  const employeeId = select.value;
  if (!employeeId) {
    box.textContent = tx("اختر موظف لعرض تنبيهاته", "Select an employee to view their alerts");
    return;
  }

  box.textContent = tx("جاري التحميل...", "Loading...");
  const { data, error } = await db
    .from("notifications")
    .select("id, message, is_read, hidden_by_employee, created_at")
    .eq("employee_id", employeeId)
    .order("created_at", { ascending: false });

  if (select.value !== employeeId) return;

  if (error) {
    console.error("خطأ في جلب سجل التنبيهات:", error.message);
    box.textContent = tx("تعذر تحميل التنبيهات: ", "Failed to load alerts: ") + error.message;
    return;
  }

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
    const state = (note.is_read ? tx("مقروء", "Read") : tx("غير مقروء", "Unread")) +
      (note.hidden_by_employee ? tx("، الموظف أخفاه", ", hidden by employee") : "");
    text.textContent = `${note.message} (${date} - ${state})`;

    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn btn-reject";
    button.textContent = tx("حذف", "Delete");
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
    [tx("تنبيهات حد الإجازات", "Leave limit alerts"), notes.filter(isLimitAlert), "#fef9c3"],
    [tx("تنبيهات اخرى", "Other alerts"), notes.filter((note) => !isLimitAlert(note)), "#e0f2fe"]
  ].forEach(([title, items, color]) => {
    const th = document.createElement("th");
    th.textContent = title;
    th.style.cssText = "border: 1px solid #e2e8f0; padding: 10px; background: " + color + ";";
    headRow.appendChild(th);

    const td = bodyRow.insertCell();
    td.style.cssText = "border: 1px solid #e2e8f0; padding: 10px; vertical-align: top; text-align: center;";
    if (items.length === 0) td.textContent = tx("لا توجد تنبيهات", "No alerts");
    items.forEach((note) => td.appendChild(buildItem(note)));
  });

  box.replaceChildren(table);
}

async function deleteNotification(notificationId, button) {
  if (!confirm(tx("حذف التنبيه نهائياً من عندك ومن عند الموظف؟", "Permanently delete this alert for you and the employee?"))) return;
  button.disabled = true;

  const { data, error } = await db
    .from("notifications")
    .delete()
    .eq("id", notificationId)
    .select("id");

  if (error || !data || data.length === 0) {
    alert(tx("تعذر حذف التنبيه: ", "Failed to delete the alert: ") + (error ? error.message : tx("ليس لديك صلاحية", "You do not have permission")));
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
  select.replaceChildren(new Option(tx("اختر الموظف", "Select employee"), ""));
  employeesList.forEach((emp) => select.add(new Option(emp.full_name, emp.id)));

  const monthSelect = document.getElementById("bonus_month");
  if (monthSelect && monthSelect.options.length === 0) {
    const year = new Date().getFullYear();
    MONTH_NAMES.forEach((name, i) => monthSelect.add(new Option(`${name} ${year}`, i + 1)));
    monthSelect.value = new Date().getMonth() + 1;
  }
}

async function saveBonus(event) {
  event.preventDefault();

  const employeeId = document.getElementById("bonus_employee").value;
  const month = Number(document.getElementById("bonus_month").value);
  const rawValue = document.getElementById("bonus_value").value;
  const value = Number(rawValue);

  if (!employeeId || !month || rawValue === "" || !Number.isFinite(value) || value < 0) {
    alert(tx("اختر الموظف والشهر واكتب مبلغ صحيح (صفر لحذف بونص الشهر)", "Select employee and month and enter a valid amount (zero deletes the bonus)"));
    return;
  }

  const publish = document.getElementById("bonus_visibility").value === "published";
  if (!(await setMonthlyBonus(employeeId, new Date().getFullYear(), month, value, publish))) return;

  alert(value === 0 ? tx("تم حذف بونص الشهر", "Month's bonus deleted")
    : publish ? tx("تم حفظ البونص ونشره للموظف", "Bonus saved and published") : tx("تم حفظ البونص وهو محجوب عن الموظف", "Bonus saved, hidden from employee"));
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

// ---------- تعديل بيانات موظف + إضافة أيام إجازة إضافية لموظف ----------
function fillEditOptions() {
  const select = document.getElementById("edit_employee");
  if (!select) return;
  select.replaceChildren(new Option(tx("اختر الموظف", "Select employee"), ""));
  employeesList.forEach((emp) => select.add(new Option(emp.full_name, emp.id)));
  fillEditFields();
}

function fillEditFields() {
  const id = document.getElementById("edit_employee").value;
  const emp = employeesList.find((e) => String(e.id) === id);
  document.getElementById("edit_salary").value = emp ? numOr(emp.base_salary, 0) : "";
  document.getElementById("edit_job_title").value = emp?.job_title || "";
  const modeSelect = document.getElementById("edit_bonus_mode");
  if (modeSelect) modeSelect.value = emp?.evaluation_bonus_mode || "grade_mapped";
  const extraInput = document.getElementById("edit_extra_leave_days");
  if (extraInput) extraInput.value = "";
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
  const bonusMode = document.getElementById("edit_bonus_mode")?.value || "grade_mapped";
  const extraLeaveDays = Number(document.getElementById("edit_extra_leave_days")?.value || 0);

  if (!employeeId || rawSalary === "" || !Number.isFinite(base_salary) || base_salary < 0) {
    alert(tx("اختر الموظف واكتب مرتب صحيح", "Select an employee and enter a valid salary"));
    return;
  }

  if (!Number.isFinite(extraLeaveDays) || extraLeaveDays < 0) {
    alert(tx("عدد الأيام الإضافية يجب أن يكون رقماً صحيحاً صفر أو أكثر", "Extra days must be a whole number, zero or more"));
    return;
  }

  const effectiveDate = document.getElementById("edit_salary_date").value;
  const emp = employeesList.find((e) => String(e.id) === employeeId);
  const salaryChanged = base_salary !== numOr(emp?.base_salary, 0);

  if (salaryChanged && !effectiveDate) {
    alert(tx("اكتب تاريخ بداية المرتب الجديد", "Enter the new salary start date"));
    return;
  }

  if (effectiveDate > todayString()) {
    alert(tx("تاريخ المرتب مينفعش يكون بعد النهارده", "The salary date cannot be after today"));
    return;
  }

  const jobChanged = job_title !== (emp?.job_title || null);
  const newTotalDays = Number(emp?.total_annual_days || 0) + extraLeaveDays;

  const { data, error } = await db
    .from("employees")
    .update({
      job_title,
      evaluation_bonus_mode: bonusMode,
      total_annual_days: newTotalDays
    })
    .eq("id", employeeId)
    .select("id");

  if (error || !data || data.length === 0) {
    alert(tx("تعذر حفظ التعديل: ", "Failed to save the change: ") + (error ? error.message : tx("ليس لديك صلاحية", "You do not have permission")));
    return;
  }

  if (effectiveDate) {
    const { error: salaryError } = await db.rpc("change_salary", {
      p_employee_id: employeeId,
      p_salary: base_salary,
      p_date: effectiveDate
    });

    if (salaryError) {
      alert(tx("المرتب متحفظش: ", "Salary not saved: ") + salaryError.message);
      return;
    }
  }

  if (effectiveDate) {
    await notifyEmployee(employeeId, `تم تحديث مرتبك الأساسي إلى ${base_salary} جنيه بداية من ${effectiveDate}`);
  }
  if (jobChanged && job_title) {
    await notifyEmployee(employeeId, `تم تحديث وظيفتك إلى: ${job_title}`);
  }
  if (extraLeaveDays > 0) {
    await notifyEmployee(employeeId, `تمت إضافة ${extraLeaveDays} يوم إجازة إضافي إلى رصيدك الكلي`);
  }

  alert(tx("تم حفظ التعديل", "Changes saved"));
  await loadAdminDashboard();
}

// ---------- إضافة موظف جديد ----------
async function addEmployee(event) {
  event.preventDefault();

  if (!db) {
    alert(tx("قاعدة البيانات غير مهيأة", "Database is not configured"));
    return;
  }

  const full_name = document.getElementById("full_name").value.trim();
  const email = document.getElementById("email").value.trim();
  const role = document.getElementById("role").value;
  const job_title = document.getElementById("job_title").value.trim() || null;
  const rawDays = document.getElementById("total_annual_days")?.value.trim();
  const defaultDays = numOr(companySettings.default_annual_days, 21);
  const total_annual_days = rawDays === "" ? defaultDays : Number(rawDays);
  const base_salary = Number(document.getElementById("base_salary").value) || 0;
  const permission_hours = Number(document.getElementById("permission_hours")?.value) || 0;
  const evaluation_bonus_mode = document.getElementById("evaluation_bonus_mode_new")?.value || "grade_mapped";

  if (!full_name || !email) {
    alert(tx("الاسم والبريد الإلكتروني مطلوبان", "Name and email are required"));
    return;
  }

  if (!Number.isFinite(total_annual_days) || total_annual_days < 0) {
    alert(tx("يرجى إدخال رصيد إجازات صحيح", "Please enter a valid leave balance"));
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
        job_title,
        evaluation_bonus_mode
      }
    ]);

  if (error) {
    alert(tx("خطأ أثناء إضافة الموظف: ", "Error adding employee: ") + error.message);
    return;
  }

  document.getElementById("addEmployeeForm").reset();
  fillSettingsForm();
  await loadAdminDashboard();
}

// ---------- إجازات كل موظف مقسمة على شهور السنة ----------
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
  const pageSize = 1000;
  const leaves = [];

  for (let from = 0; ; from += pageSize) {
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

// ---------- تصدير CSV لبرنامج C++ ----------
async function exportEmployeesCSV() {
  const year = new Date().getFullYear();
  let monthly;
  let salaryHistory;
  try {
    monthly = await fetchMonthlyLeaves(year);
    salaryHistory = await fetchSalaryHistory();
  } catch (error) {
    alert(tx("تعذر تحميل البيانات، الملف متصدرش: ", "Could not load data, file not exported: ") + error.message);
    return;
  }

  const headers = [
    "id",
    "full_name",
    "base_salary",
    "total_annual_days",
    "used_days",
    "permission_hours",
    "bonus_min_remaining_pct",
    "warning_limit_days",
    "hours_per_leave_day",
    "manual_bonus",
    "max_permission_hours",
    "manual_deduction",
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
    numOr(companySettings.bonus_min_remaining_days, 50),
    numOr(companySettings.warning_limit_days, 70),
    numOr(companySettings.hours_per_leave_day, 8),
    Number(emp.manual_bonus ?? 0),
    numOr(companySettings.max_permission_hours, 5),
    getDeduction(emp.id, new Date().getMonth() + 1),
    ...(monthly[emp.id] || Array(12).fill(0)),
    protectCsvText(emp.job_title).replace(/[",\r\n]/g, " "),
    ...monthlySalaries(emp, salaryHistory, year)
  ].join(","));

  const spacedRows = rows.flatMap((row, index) =>
    index < rows.length - 1 ? [row, ""] : [row]
  );

  const csvContent = [headers.join(","), ...spacedRows].join("\r\n");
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

// ---------- تصدير ملف Excel (.xlsx) ----------
function crc32(bytes) {
  let crc = -1;
  for (const byte of bytes) {
    crc ^= byte;
    for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ -1) >>> 0;
}

function zipFiles(files) {
  const encoder = new TextEncoder();
  const parts = [];
  const directory = [];
  let offset = 0;
  const header = (fields) => {
    const bytes = [];
    fields.forEach(([value, size]) => {
      for (let i = 0; i < size; i++) bytes.push((value >>> (8 * i)) & 255);
    });
    return new Uint8Array(bytes);
  };

  Object.entries(files).forEach(([name, text]) => {
    const nameBytes = encoder.encode(name);
    const data = encoder.encode(text);
    const common = [[20, 2], [0, 2], [0, 2], [0, 2], [33, 2], [crc32(data), 4],
      [data.length, 4], [data.length, 4], [nameBytes.length, 2], [0, 2]];
    const local = header([[0x04034b50, 4], ...common]);
    parts.push(local, nameBytes, data);
    directory.push(header([[0x02014b50, 4], [20, 2], ...common,
      [0, 2], [0, 2], [0, 2], [0, 4], [offset, 4]]), nameBytes);
    offset += local.length + nameBytes.length + data.length;
  });

  const size = directory.reduce((sum, part) => sum + part.length, 0);
  const count = Object.keys(files).length;
  const end = header([[0x06054b50, 4], [0, 2], [0, 2], [count, 2], [count, 2], [size, 4], [offset, 4], [0, 2]]);
  return new Blob([...parts, ...directory, end], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  });
}

function buildXlsx(rows) {
  const columnName = (i) => (i >= 26 ? columnName(Math.floor(i / 26) - 1) : "") + String.fromCharCode(65 + (i % 26));
  const clean = (text) => escapeHtml(String(text).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, ""));

  const sheetRows = rows.map((row, r) => `<row r="${r + 1}">` + row.map((cell, c) => {
    const { value, style = 0 } = cell !== null && typeof cell === "object" ? cell : { value: cell };
    const ref = `r="${columnName(c)}${r + 1}" s="${style}"`;
    if (typeof value === "number") return `<c ${ref}><v>${value}</v></c>`;
    return `<c ${ref} t="inlineStr"><is><t>${clean(value ?? "")}</t></is></c>`;
  }).join("") + "</row>").join("");

  const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const pack = "http://schemas.openxmlformats.org/package/2006";
  const type = "application/vnd.openxmlformats-officedocument.spreadsheetml";
  const fill = (color) => `<fill><patternFill patternType="solid"><fgColor rgb="${color}"/></patternFill></fill>`;
  const xf = (font, fillId) => `<xf numFmtId="0" fontId="${font}" fillId="${fillId}" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>`;

  const colCount = Math.max(1, ...(rows.map((r) => r.length)));

  return zipFiles({
    "[Content_Types].xml": `${xml}<Types xmlns="${pack}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${type}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${type}.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${type}.styles+xml"/></Types>`,
    "_rels/.rels": `${xml}<Relationships xmlns="${pack}/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `${xml}<workbook xmlns="${main}" xmlns:r="${rel}"><sheets><sheet name="الموظفين" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `${xml}<Relationships xmlns="${pack}/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/styles" Target="styles.xml"/></Relationships>`,
    "xl/styles.xml": `${xml}<styleSheet xmlns="${main}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${fill("FFDDEBF7")}${fill("FFFFFF00")}</fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3">${xf(0, 0)}${xf(1, 2)}${xf(1, 3)}</cellXfs></styleSheet>`,
    "xl/worksheets/sheet1.xml": `${xml}<worksheet xmlns="${main}"><sheetViews><sheetView workbookViewId="0" rightToLeft="1"><pane ySplit="1" topLeftCell="A2" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="1" width="26" customWidth="1"/><col min="2" max="${colCount}" width="22" customWidth="1"/></cols><sheetData>${sheetRows}</sheetData></worksheet>`
  });
}

async function exportEmployeesExcel() {
  const year = new Date().getFullYear();
  let monthly;
  let salaryHistory;
  try {
    monthly = await fetchMonthlyLeaves(year);
    salaryHistory = await fetchSalaryHistory();
    await loadMonthlyDeductions();
    await loadMonthlyBonuses();
    await loadMonthlyEvaluations(year);
  } catch (error) {
    alert(tx("تعذر تحميل البيانات، الملف متصدرش: ", "Could not load data, file not exported: ") + error.message);
    return;
  }

  const monthlyEvalAndBonusHeaders = [];
  MONTH_NAMES.forEach((m) => {
    monthlyEvalAndBonusHeaders.push(`تقييم ${m} ${year}`, `بونص ${m} ${year}`);
  });

  const headers = [
    "الاسم",
    "الوظيفة",
    "المرتب الأساسي",
    "الرصيد الكلي",
    "المستهلك",
    "المتبقي",
    ...MONTH_NAMES.map((m) => `خصم ${m} ${year} (جنيه)`),
    "إجمالي الخصم (جنيه)",
    "أيام التجاوز (بدون ساعات)",
    "أيام التجاوز (بعد الساعات)",
    "ساعات الأذونات",
    "إنذار الإجازات",
    ...monthlyEvalAndBonusHeaders,
    ...MONTH_NAMES.map((m) => `إجازات ${m} ${year}`),
    ...MONTH_NAMES.map((m) => `مرتب ${m} ${year}`)
  ].map((value) => ({ value, style: 1 }));

  const limit = numOr(companySettings.warning_limit_days, 70);

  const rows = employeesList.map((emp) => {
    const stats = calculateEmployeeStats(emp);
    const totalAnnualDays = Number(emp.total_annual_days) || 0;
    const rawUsedDays = Number(emp.used_days) || 0;

    // المتبقي من الإجازات فقط بدون ساعات الإذن الزائدة
    const remainingWithoutHours = Number((totalAnnualDays - rawUsedDays).toFixed(2));
    const leaveDeductionDaysWithoutHours = remainingWithoutHours < 0
      ? Number(Math.abs(remainingWithoutHours).toFixed(2))
      : 0;

    // المتبقي بعد إضافة أيام الساعات الزائدة
    const leaveDeductionDaysAfterHours = stats.effectiveRemainingDays < 0
      ? Number(Math.abs(stats.effectiveRemainingDays).toFixed(2))
      : 0;

    const totalDeduction = MONTH_NAMES.reduce((sum, _, i) => sum + getDeduction(emp.id, i + 1), 0);
    const evalAndBonusCells = [];

    MONTH_NAMES.forEach((_, i) => {
      const mNum = i + 1;
      const evalRec = getEvalRecord(emp.id, mNum);
      const foundBonus = monthlyBonuses.find(
        (b) => b.employee_id === emp.id && Number(b.month) === mNum
      );
      const bonusAmount = foundBonus ? Number(foundBonus.amount) : Number(evalRec.auto_bonus_amount || 0);
      const evalText = String(evalRec.evaluation ?? "").trim() || "-";
      const bonusNum = Number.isFinite(bonusAmount) && bonusAmount > 0 ? bonusAmount : 0;

      evalAndBonusCells.push(evalText, bonusNum);
    });

    return [
      emp.full_name || "-",
      emp.job_title || "-",
      Number(emp.base_salary ?? 0),
      totalAnnualDays,
      stats.effectiveUsedDays,
      stats.effectiveRemainingDays,
      ...MONTH_NAMES.map((_, i) => {
        const value = getDeduction(emp.id, i + 1);
        return value > 0 ? { value, style: 2 } : 0;
      }),
      totalDeduction > 0 ? { value: totalDeduction, style: 2 } : 0,
      leaveDeductionDaysWithoutHours,
      leaveDeductionDaysAfterHours,
      Number(emp.permission_hours ?? 0),
    totalAnnualDays > 0 && stats.effectiveUsedDays / totalAnnualDays * 100 >= limit ? { value: 1, style: 2 } : "",
      ...evalAndBonusCells,
      ...(monthly[emp.id] || Array(12).fill(0)),
      ...monthlySalaries(emp, salaryHistory, year)
    ];
  });

  const url = URL.createObjectURL(buildXlsx([headers, ...rows]));
  const link = document.createElement("a");
  link.href = url;
  link.download = `employees_${year}.xlsx`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("exportExcelBtn")?.addEventListener("click", exportEmployeesExcel);
});

// ==========================================
// تسجيل إجازة لموظف (من الفورم أو المودال)
// ==========================================
function populateLeaveEmployeesDropdown() {
  const select = document.getElementById("leaveEmployeeSelect");
  const infoEl = document.getElementById("leaveRemainingInfo");
  if (!select) return;

  select.innerHTML = `<option value="">${tx("-- اختر موظفاً --", "-- Select an employee --")}</option>`;
  employeesList.forEach((emp) => {
    const option = document.createElement("option");
    option.value = emp.id;
    const remDays = Number(emp.remaining_days ?? 0);
    option.textContent = tx(`${emp.full_name} (المتبقي: ${remDays} يوم)`, `${emp.full_name} (remaining: ${remDays} days)`);
    option.dataset.remainingDays = remDays;
    select.appendChild(option);
  });

  if (infoEl) infoEl.textContent = "";
}

function openLeaveModal(preselectedEmployeeId = null) {
  const modal = document.getElementById("leaveModal");
  const form = document.getElementById("modalAddLeaveForm");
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
  infoEl.textContent = tx(`الرصيد المتبقي الحالي للموظف: ${remaining} يوم`, `Employee's current remaining balance: ${remaining} days`);
}

async function handleAddLeave(event) {
  event.preventDefault();

  const isModal = event.target?.id === "modalAddLeaveForm";
  const select = document.getElementById(isModal ? "leaveEmployeeSelect" : "leave_employee");
  const startDateInput = document.getElementById(isModal ? "leaveStartDate" : "leave_start");
  const daysCountInput = document.getElementById(isModal ? "leaveDaysCount" : "leave_days");
  const reasonInput = document.getElementById(isModal ? "leaveReason" : "leave_reason");
  const errorEl = document.getElementById("leaveErrorMsg");

  if (errorEl) errorEl.textContent = "";

  const employeeId = select?.value;
  const startDate = startDateInput?.value;
  const daysCount = Number(daysCountInput?.value);
  const reason = reasonInput?.value.trim() || null;

  if (!employeeId) {
    if (errorEl) errorEl.textContent = tx("يرجى اختيار موظف أولاً.", "Please select an employee first.");
    else alert(tx("يرجى اختيار موظف أولاً.", "Please select an employee first."));
    return;
  }

  if (!startDate || !daysCount || daysCount <= 0) {
    if (errorEl) errorEl.textContent = tx("يرجى إدخال تاريخ بداية صحيح وعدد أيام أكبر من صفر.", "Please enter a valid start date and more than zero days.");
    else alert(tx("يرجى إدخال تاريخ بداية صحيح وعدد أيام أكبر من صفر.", "Please enter a valid start date and more than zero days."));
    return;
  }

  const { data: newLeave, error } = await db
    .from("leaves")
    .insert([
      {
        employee_id: employeeId,
        start_date: startDate,
        days_count: daysCount,
        reason: reason,
        status: "pending"
      }
    ])
    .select("id")
    .single();

  if (error) {
    if (errorEl) errorEl.textContent = tx("حدث خطأ أثناء تسجيل الإجازة: ", "Error recording leave: ") + error.message;
    else alert(tx("حدث خطأ أثناء تسجيل الإجازة: ", "Error recording leave: ") + error.message);
    return;
  }

  const { data: approved, error: approveError } = await db
    .from("leaves")
    .update({ status: "approved" })
    .eq("id", newLeave.id)
    .select("id");

  if (approveError || !approved || approved.length === 0) {
    if (errorEl) errorEl.textContent = tx("الإجازة اتسجلت كطلب معلق ومتقبلتش، اقبلها من جدول الطلبات ومتسجلهاش تاني.", "Leave saved as pending, not approved. Approve it in the requests table; don't add it again.");
    else alert(tx("الإجازة اتسجلت كطلب معلق ومتقبلتش، اقبلها من جدول الطلبات.", "Leave saved as pending, not approved. Approve it in the requests table."));
    return;
  }

  if (isModal) closeLeaveModal();
  else event.target.reset();

  alert(tx("تم تسجيل الإجازة بنجاح.", "Leave recorded."));
  await loadAdminDashboard();
}

// ==========================================
// تسجيل ساعات إذن / تأخير
// ==========================================
function populatePermissionEmployeesDropdown() {
  const select = document.getElementById("permissionEmployeeSelect");
  const infoEl = document.getElementById("permissionCurrentInfo");
  if (!select) return;

  select.innerHTML = `<option value="">${tx("-- اختر موظفاً --", "-- Select an employee --")}</option>`;
  employeesList.forEach((emp) => {
    const option = document.createElement("option");
    option.value = emp.id;
    const currentHours = Number(emp.permission_hours ?? 0);
    option.textContent = tx(`${emp.full_name} (الساعات الحالية: ${currentHours})`, `${emp.full_name} (current hours: ${currentHours})`);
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
  infoEl.textContent = tx(`إجمالي ساعات الإذن/التأخير الحالية: ${currentHours} ساعة`, `Current permission/late hours: ${currentHours}`);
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
    if (errorEl) errorEl.textContent = tx("يرجى اختيار موظف أولاً.", "Please select an employee first.");
    return;
  }

  if (!addedHours || addedHours <= 0) {
    if (errorEl) errorEl.textContent = tx("يرجى إدخال عدد ساعات أكبر من صفر.", "Please enter more than zero hours.");
    return;
  }

  const selectedEmp = employeesList.find((item) => String(item.id) === String(employeeId));
  const currentHours = Number(selectedEmp?.permission_hours ?? 0);
  const newTotalHours = currentHours + addedHours;

  const { error } = await db
    .from("employees")
    .update({ permission_hours: newTotalHours })
    .eq("id", employeeId);

  if (error) {
    if (errorEl) errorEl.textContent = tx("حدث خطأ أثناء تحديث ساعات الإذن: ", "Error updating permission hours: ") + error.message;
    return;
  }

  await notifyEmployee(selectedEmp.id, `تم تسجيل ${addedHours} ساعة إذن / تأخير عليك`);

  closePermissionModal();
  alert(tx("تم تحديث ساعات الإذن/التأخير بنجاح.", "Permission/late hours updated."));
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

  initMeetingAlerts();

  const exportBtn = document.getElementById("exportCsvBtn");
  if (exportBtn) exportBtn.addEventListener("click", exportEmployeesCSV);

  const pageLeaveForm = document.getElementById("addLeaveForm");
  if (pageLeaveForm) pageLeaveForm.addEventListener("submit", handleAddLeave);

  const modalLeaveForm = document.getElementById("modalAddLeaveForm");
  if (modalLeaveForm) modalLeaveForm.addEventListener("submit", handleAddLeave);

  const openLeaveBtn = document.getElementById("openLeaveModalBtn");
  if (openLeaveBtn) openLeaveBtn.addEventListener("click", () => openLeaveModal());

  const closeLeaveBtn = document.getElementById("closeLeaveModalBtn");
  if (closeLeaveBtn) closeLeaveBtn.addEventListener("click", closeLeaveModal);

  const cancelLeaveBtn = document.getElementById("cancelLeaveModalBtn");
  if (cancelLeaveBtn) cancelLeaveBtn.addEventListener("click", closeLeaveModal);

  const leaveEmpSelect = document.getElementById("leaveEmployeeSelect");
  if (leaveEmpSelect) leaveEmpSelect.addEventListener("change", updateLeaveRemainingHint);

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

  document.getElementById("addGradeRuleBtn")?.addEventListener("click", () => {
    createGradeRuleRow("", "");
  });

  document.getElementById("saveEvaluationsBtn")?.addEventListener("click", saveAllVisibleEvaluations);
  document.getElementById("clearAllMonthBonusesBtn")?.addEventListener("click", clearAllBonusesForSelectedMonth);

  loadAdminDashboard();
});

document.addEventListener("DOMContentLoaded", () => {
  const resetBalancesBtn = document.getElementById("resetBalancesToDefaultBtn");
  if (resetBalancesBtn) {
    resetBalancesBtn.addEventListener("click", async () => {
      if (!confirm(tx("هل أنت متأكد من إرجاع أرصدة الموظفين للوضع الافتراضي؟", "Reset employee balances to default?"))) return;

      const { error } = await db
        .from("employees")
        .update({
          used_days: 0,
          permission_hours: 0
        })
        .not("id", "is", null);

      if (error) {
        console.error("خطأ في إرجاع الأرصدة:", error);
        alert(tx("تعذر إرجاع الأرصدة: ", "Failed to reset balances: ") + error.message);
        return;
      }

      alert(tx("تم إرجاع أرصدة الموظفين للوضع الافتراضي بنجاح", "Balances reset to default"));
      await loadAdminDashboard();
    });
  }

  const deleteTestLeavesBtn = document.getElementById("deleteTestLeavesBtn");
  if (deleteTestLeavesBtn) {
    deleteTestLeavesBtn.addEventListener("click", async () => {
      if (!confirm(tx("هل أنت متأكد من حذف طلبات الإجازة التجريبية؟", "Delete the test leave requests?"))) return;

      const { error } = await db
        .from("leaves")
        .delete()
        .eq("status", "test");

      if (error) {
        console.error("خطأ في حذف طلبات التجربة:", error);
        alert(tx("تعذر حذف طلبات التجربة: ", "Failed to delete test requests: ") + error.message);
        return;
      }

      alert(tx("تم حذف طلبات الإجازة التجريبية بنجاح", "Test leave requests deleted"));
      await loadAdminDashboard();
    });
  }
});

async function loadEmployeesDirectory() {
  const container = document.getElementById("employees-directory");
  if (!container) return;

  const { data: employees, error } = await db
    .from("employees")
    .select("id, full_name, email, role, employment_status, auth_id")
    .order("full_name", { ascending: true });

  if (error) {
    console.error("Load employees error:", error);
    container.textContent = tx("تعذر تحميل قائمة الموظفين", "Failed to load the employee list");
    return;
  }

  container.replaceChildren();

  if (!employees || employees.length === 0) {
    container.textContent = tx("لا يوجد موظفون مسجلون", "No employees registered");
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
    badge.textContent = isActive ? tx("نشط", "Active") : tx("مغادر", "Left");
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
      leaveBtn.textContent = tx("تسجيل مغادرة", "Mark as left");
      leaveBtn.style.cssText = "padding: 6px 12px; font-size: 13px;";
      leaveBtn.addEventListener("click", () => markEmployeeLeft(emp.id, emp.full_name));
      actions.appendChild(leaveBtn);
    } else {
      const restoreBtn = document.createElement("button");
      restoreBtn.type = "button";
      restoreBtn.className = "btn btn-approve";
      restoreBtn.textContent = tx("إعادة تفعيل", "Reactivate");
      restoreBtn.style.cssText =
        "padding: 6px 12px; font-size: 13px;";
      restoreBtn.addEventListener("click", () => reactivateEmployee(emp.id, emp.full_name));
      actions.appendChild(restoreBtn);
    }

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "btn btn-reject";
    deleteBtn.textContent = tx("حذف نهائي", "Delete permanently");
    deleteBtn.style.cssText =
      "padding: 6px 12px; font-size: 13px;";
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
      emptyMsg.textContent = isActive ? tx("لا يوجد موظفون نشطون حالياً", "No active employees") : tx("لا يوجد موظفون مغادرون", "No former employees");
      emptyMsg.style.cssText = "color: #6b7280; font-size: 13px; margin: 6px 0;";
      groupWrapper.appendChild(emptyMsg);
    } else {
      list.forEach((emp) => groupWrapper.appendChild(buildEmployeeRow(emp, isActive)));
    }

    container.appendChild(groupWrapper);
  }

  appendSectionGroup(tx("الموظفون الحاليون", "Current employees"), activeEmployees, true);
  appendSectionGroup(tx("الموظفون المغادرون", "Former employees"), leftEmployees, false);
}

async function markEmployeeLeft(employeeId, fullName) {
  const confirmed = window.confirm(
    tx(
      `تأكيد تسجيل مغادرة الموظف "${fullName || ""}"؟ ستبقى سجلاته وفصل حساب الدخول.`,
      `Mark "${fullName || ""}" as left? Their records are kept and their login is unlinked.`
    )
  );
  if (!confirmed) return;

  const { error } = await db
    .from("employees")
    .update({
      employment_status: "left",
      auth_id: null
    })
    .eq("id", employeeId);

  if (error) {
    console.error("Mark employee left error:", error);
    alert(tx("تعذر تسجيل مغادرة الموظف", "Failed to mark employee as left"));
    return;
  }

  await loadEmployeesDirectory();
}

async function reactivateEmployee(employeeId, fullName) {
  const confirmed = window.confirm(
    tx(
      `تأكيد إعادة تفعيل الموظف "${fullName || ""}" ونقله إلى الموظفين الحاليين؟`,
      `Confirm reactivating employee "${fullName || ""}" and moving them to active employees?`
    )
  );
  if (!confirmed) return;

  const { error } = await db
    .from("employees")
    .update({ employment_status: "active" })
    .eq("id", employeeId);

  if (error) {
    console.error("Reactivate employee error:", error);
    alert(tx("تعذر إعادة تفعيل الموظف: ", "Failed to reactivate employee: ") + error.message);
    return;
  }

  alert(tx("تم إعادة تفعيل الموظف بنجاح", "Employee reactivated successfully"));
  if (typeof loadAdminDashboard === "function") {
    await loadAdminDashboard();
  }
  if (typeof loadEmployeesDirectory === "function") {
    await loadEmployeesDirectory();
  }
}

async function deleteEmployeePermanently(employeeId, fullName) {
  const confirmed = window.confirm(
    tx(
      `تحذير: سيتم حذف الموظف "${fullName || ""}" نهائياً من جدول الموظفين. هل أنت متأكد؟`,
      `Warning: "${fullName || ""}" will be permanently deleted from the employees table. Are you sure?`
    )
  );
  if (!confirmed) return;

  const { error } = await db
    .from("employees")
    .delete()
    .eq("id", employeeId);

  if (error) {
    console.error("Delete employee error:", error);
    alert(
      tx(
        "تعذر حذف الموظف نهائياً",
        "Failed to permanently delete employee"
      )
    );
    return;
  }

  alert(
    tx(
      "تم حذف الموظف نهائياً",
      "Employee permanently deleted"
    )
  );

  if (typeof loadEmployeesDirectory === "function") {
    await loadEmployeesDirectory();
  }
}

document.addEventListener("DOMContentLoaded", () => {
  if (typeof loadEmployeesDirectory === "function") {
    loadEmployeesDirectory();
  }
});