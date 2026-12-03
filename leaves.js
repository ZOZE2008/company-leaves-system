// =====================================================
// leaves.js - طلبات الإجازة وتسجيل الخروج (صفحة المدير)
// لازم يتحمّل بعد supabase.js و admin.js
// =====================================================
(function () {
  const tbody = document.getElementById("leavesTableBody");
  const form = document.getElementById("addLeaveForm");
  const select = document.getElementById("leave_employee");
  const logoutBtn = document.getElementById("logoutBtn");

  function showMessageRow(text) {
    tbody.replaceChildren();
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 5;
    td.textContent = text;
    tr.appendChild(td);
    tbody.appendChild(tr);
  }

  async function loadEmployeeOptions() {
    const { data, error } = await db
      .from("employees")
      .select("id, full_name")
      .order("full_name");

    if (error) {
      console.error("Employees error:", error);
      return;
    }

    select.replaceChildren(new Option("اختر الموظف", ""));
    (data || []).forEach((emp) => select.add(new Option(emp.full_name, emp.id)));
  }

  async function loadPendingLeaves() {
    const { data, error } = await db
      .from("leaves")
      .select("id, reason, start_date, days_count, employees(full_name)")
      .eq("status", "pending")
      .order("created_at", { ascending: true });

    if (error) {
      console.error("Leaves error:", error);
      showMessageRow("تعذر تحميل الطلبات");
      return;
    }

    if (!data || data.length === 0) {
      showMessageRow("لا توجد طلبات معلقة");
      return;
    }

    tbody.replaceChildren();

    data.forEach((leave) => {
      const tr = document.createElement("tr");

      [
        leave.employees?.full_name || "-",
        leave.reason || "إجازة",
        `${leave.days_count} أيام - من ${leave.start_date || "-"}`
      ].forEach((text) => {
        const td = document.createElement("td");
        td.textContent = text;
        tr.appendChild(td);
      });

      const statusTd = document.createElement("td");
      const badge = document.createElement("span");
      badge.className = "status-badge status-yellow";
      badge.textContent = "قيد الانتظار";
      statusTd.appendChild(badge);
      tr.appendChild(statusTd);

      const actions = document.createElement("td");
      actions.className = "actions-cell";
      [
        ["قبول", "approved", "btn-approve"],
        ["رفض", "rejected", "btn-reject"]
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
      alert("تعذر تنفيذ العملية: " + error.message);
    } else if (!data || data.length === 0) {
      alert("لم يتم التعديل: الطلب اتنفذ قبل كده أو ليس لديك صلاحية");
    } else {
      alert(status === "approved" ? "تم قبول الطلب" : "تم رفض الطلب");
    }

    await loadPendingLeaves();
    await loadAdminDashboard();
  }

  async function addLeave(event) {
    event.preventDefault();

    const employee_id = select.value;
    const reason = document.getElementById("leave_reason").value.trim();
    const start_date = document.getElementById("leave_start").value;
    const days_count = Number(document.getElementById("leave_days").value);

    if (!employee_id || !reason || !start_date || !Number.isInteger(days_count) || days_count <= 0) {
      alert("يرجى إدخال كل البيانات بشكل صحيح");
      return;
    }

      const emp = employeesList.find((e) => String(e.id) === String(employee_id));
    if (emp && days_count > Number(emp.remaining_days ?? 0)) {
      alert("عدد الأيام أكبر من الرصيد المتبقي للموظف");
      return;
    }

    const { data: newLeave, error } = await db
      .from("leaves")
      .insert([{ employee_id, reason, start_date, days_count, status: "pending" }])
      .select("id")
      .single();

    if (error) {
      alert("تعذر تسجيل الإجازة: " + error.message);
      return;
    }

    const { data: approved, error: approveError } = await db
      .from("leaves")
      .update({ status: "approved" })
      .eq("id", newLeave.id)
      .select("id");

    if (approveError || !approved || approved.length === 0) {
      alert("الإجازة اتسجلت كطلب معلق، اقبلها من الجدول ومتسجلهاش تاني");
    } else {
      alert("تم تسجيل الإجازة وخصمها");
    }

    form.reset();
    await loadPendingLeaves();
    await loadAdminDashboard();
  }

  async function logout() {
    const { error } = await supabaseClient.auth.signOut();
    if (error) {
      alert("تعذر تسجيل الخروج: " + error.message);
      return;
    }
    window.location.href = "login.html";
  }

  document.addEventListener("DOMContentLoaded", async () => {
    logoutBtn.addEventListener("click", logout);
    form.addEventListener("submit", addLeave);

    const { data: { session } } = await supabaseClient.auth.getSession();
    if (!session) return; // admin.js بيحوّل لصفحة الدخول

    await loadEmployeeOptions();
    await loadPendingLeaves();
  });
})();