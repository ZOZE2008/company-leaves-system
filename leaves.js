// =====================================================
// leaves.js - طلبات الإجازة وتسجيل الخروج (HRHUB.OUST)
// لازم يتحمّل بعد supabase.js و admin.js
// =====================================================
(function () {
  const tbody = document.getElementById("leavesTableBody");
  const form = document.getElementById("addLeaveForm");
  const select = document.getElementById("leave_employee");
  const logoutBtn = document.getElementById("logoutBtn");

  const i18n = {
    ar: {
      selectEmployee: "اختر الموظف",
      loadError: "تعذر تحميل الطلبات",
      emptyPending: "لا توجد طلبات معلقة",
      defaultLeave: "إجازة",
      daysPrefix: "أيام - من",
      pendingBadge: "قيد الانتظار",
      approve: "قبول",
      reject: "رفض",
      actionError: "تعذر تنفيذ العملية: ",
      alreadyHandled: "لم يتم التعديل: الطلب اتنفذ قبل كده أو ليس لديك صلاحية",
      approvedMsg: "تم قبول الطلب",
      rejectedMsg: "تم رفض الطلب",
      invalidForm: "يرجى إدخال كل البيانات بشكل صحيح",
      exceedsBalance: "عدد الأيام أكبر من الرصيد المتبقي للموظف",
      addError: "تعذر تسجيل الإجازة: ",
      savedPending: "الإجازة اتسجلت كطلب معلق، اقبلها من الجدول ومتسجلهاش تاني",
      savedApproved: "تم تسجيل الإجازة وخصمها",
      logoutError: "تعذر تسجيل الخروج: "
    },
    en: {
      selectEmployee: "Select employee",
      loadError: "Failed to load requests",
      emptyPending: "No pending requests",
      defaultLeave: "Leave",
      daysPrefix: "days - from",
      pendingBadge: "Pending",
      approve: "Approve",
      reject: "Reject",
      actionError: "Action failed: ",
      alreadyHandled: "Not updated: already processed or unauthorized",
      approvedMsg: "Request approved",
      rejectedMsg: "Request rejected",
      invalidForm: "Please enter all fields correctly",
      exceedsBalance: "Requested days exceed remaining balance",
      addError: "Failed to record leave: ",
      savedPending: "Saved as pending; approve from table without re-submitting",
      savedApproved: "Leave recorded and deducted",
      logoutError: "Logout failed: "
    }
  };

  function t(key) {
    const lang = localStorage.getItem("hrhub_lang") === "en" ? "en" : "ar";
    return (i18n[lang] && i18n[lang][key]) || i18n.ar[key] || key;
  }

  function showMessageRow(text) {
    if (!tbody) return;
    tbody.replaceChildren();
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 5;
    td.textContent = text;
    tr.appendChild(td);
    tbody.appendChild(tr);
  }

  async function loadEmployeeOptions() {
    if (!select) return;
    const { data, error } = await db
      .from("employees")
      .select("id, full_name")
      .order("full_name");

    if (error) {
      console.error("Employees error:", error);
      return;
    }

    select.replaceChildren(new Option(t("selectEmployee"), ""));
    (data || []).forEach((emp) => select.add(new Option(emp.full_name, emp.id)));
  }

  async function loadPendingLeaves() {
    if (!tbody) return;
    const { data, error } = await db
      .from("leaves")
      .select("id, reason, start_date, days_count, employees(full_name)")
      .eq("status", "pending")
      .order("created_at", { ascending: true });

    if (error) {
      console.error("Leaves error:", error);
      showMessageRow(t("loadError"));
      return;
    }

    if (!data || data.length === 0) {
      showMessageRow(t("emptyPending"));
      return;
    }

    tbody.replaceChildren();

    data.forEach((leave) => {
      const tr = document.createElement("tr");

      [
        leave.employees?.full_name || "-",
        leave.reason || t("defaultLeave"),
        `${leave.days_count} ${t("daysPrefix")} ${leave.start_date || "-"}`
      ].forEach((text) => {
        const td = document.createElement("td");
        td.textContent = text;
        tr.appendChild(td);
      });

      const statusTd = document.createElement("td");
      const badge = document.createElement("span");
      badge.className = "status-badge status-yellow";
      badge.textContent = t("pendingBadge");
      statusTd.appendChild(badge);
      tr.appendChild(statusTd);

      const actions = document.createElement("td");
      actions.className = "actions-cell";
      [
        [t("approve"), "approved", "btn-approve"],
        [t("reject"), "rejected", "btn-reject"]
      ].forEach(([label, status, cssClass]) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = `btn btn-sm ${cssClass}`;
        button.textContent = label;
        button.addEventListener("click", () => decide(leave.id, status, actions));
        actions.append(button, " ");
      });
      tr.appendChild(actions);

      tbody.appendChild(tr);
    });
  }

  async function decide(leaveId, status, actions) {
    const buttons = actions.querySelectorAll("button");
    buttons.forEach((b) => (b.disabled = true));

    // الشرط على pending بيمنع تنفيذ القرار مرتين
    const { data, error } = await db
      .from("leaves")
      .update({ status })
      .eq("id", leaveId)
      .eq("status", "pending")
      .select("id");

    if (error) {
      alert(t("actionError") + error.message);
    } else if (!data || data.length === 0) {
      alert(t("alreadyHandled"));
    } else {
      alert(status === "approved" ? t("approvedMsg") : t("rejectedMsg"));
    }

    await loadPendingLeaves();
    if (typeof loadAdminDashboard === "function") {
      await loadAdminDashboard();
    }
  }

  async function addLeave(event) {
    event.preventDefault();

    const employee_id = select ? select.value : "";
    const reason = document.getElementById("leave_reason")?.value.trim() || "";
    const start_date = document.getElementById("leave_start")?.value || "";
    const days_count = Number(document.getElementById("leave_days")?.value);

    if (!employee_id || !reason || !start_date || !Number.isInteger(days_count) || days_count <= 0) {
      alert(t("invalidForm"));
      return;
    }

    if (typeof employeesList !== "undefined" && Array.isArray(employeesList)) {
      const emp = employeesList.find((e) => String(e.id) === String(employee_id));
      if (emp && days_count > Number(emp.remaining_days ?? 0)) {
        alert(t("exceedsBalance"));
        return;
      }
    }

    const { data: newLeave, error } = await db
      .from("leaves")
      .insert([{ employee_id, reason, start_date, days_count, status: "pending" }])
      .select("id")
      .single();

    if (error) {
      alert(t("addError") + error.message);
      return;
    }

    const { data: approved, error: approveError } = await db
      .from("leaves")
      .update({ status: "approved" })
      .eq("id", newLeave.id)
      .select("id");

    if (approveError || !approved || approved.length === 0) {
      alert(t("savedPending"));
    } else {
      alert(t("savedApproved"));
    }

    form.reset();
    await loadPendingLeaves();
    if (typeof loadAdminDashboard === "function") {
      await loadAdminDashboard();
    }
  }

  async function logout() {
    const { error } = await supabaseClient.auth.signOut();
    if (error) {
      alert(t("logoutError") + error.message);
      return;
    }
    window.location.href = "login.html";
  }

  document.addEventListener("DOMContentLoaded", async () => {
    if (logoutBtn) logoutBtn.addEventListener("click", logout);
    if (form) form.addEventListener("submit", addLeave);

    const { data: { session } } = await supabaseClient.auth.getSession();
    if (!session) return; // admin.js بيحوّل لصفحة الدخول

    await loadEmployeeOptions();
    await loadPendingLeaves();
  });
})();
