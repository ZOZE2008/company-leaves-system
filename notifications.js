// =====================================================
// notifications.js - إشعارات على الجهاز طول ما الموقع مفتوح
// بيتحمّل بعد supabase.js في صفحة المدير وصفحة الموظف
// =====================================================
(function () {
  const CHECK_EVERY_MS = 20000;
  const LATEST = 50;
  let checking = false;

  if (!("Notification" in window) || typeof supabaseClient === "undefined") return;

  // ---------- زرار التفعيل (المتصفح لازم المستخدم هو اللي يطلب) ----------
  function addEnableButton() {
    if (Notification.permission === "granted") return;

    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn btn-approve";
    button.textContent = "🔔 تفعيل الإشعارات";
    button.style.cssText = "position: fixed; bottom: 20px; left: 20px; z-index: 900;";

    button.addEventListener("click", async () => {
      const permission = await Notification.requestPermission();
      if (permission === "granted") {
        button.remove();
        show("تم تفعيل الإشعارات", "", "enabled");
        check();
      } else {
        alert("الإشعارات مقفولة. افتحها من علامة القفل جنب عنوان الموقع.");
      }
    });

    document.body.appendChild(button);
  }

  function show(title, body, tag) {
    try {
      const notification = new Notification(title, { body, tag, dir: "rtl", lang: "ar" });
      notification.onclick = () => {
        window.focus();
        notification.close();
      };
    } catch (error) {
      console.warn("المتصفح ده مش بيدعم الإشعارات بالطريقة دي:", error);
    }
  }

  // ---------- الحاجات اللي اتعرضت قبل كده ----------
  function readSeen(key) {
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      return Array.isArray(saved) ? new Set(saved) : null;
    } catch {
      return null;
    }
  }

  function saveSeen(key, seen) {
    try {
      localStorage.setItem(key, JSON.stringify([...seen].slice(-500)));
    } catch (error) {
      console.warn("تعذر حفظ الإشعارات المعروضة:", error);
    }
  }

  async function rows(query) {
    const { data, error } = await query.order("created_at", { ascending: false }).limit(LATEST);
    if (error) throw error;
    return data || [];
  }

  // ---------- إيه الجديد للمدير ----------
  async function adminEvents(adminId) {
    const pending = await rows(
      supabaseClient
        .from("leaves")
        .select("id, days_count, start_date, employees(full_name)")
        .eq("status", "pending")
    );
    const allNotes = await rows(
      supabaseClient.from("notifications").select("id, message, employee_id").eq("is_read", false)
    );
    // المدير مش محتاج إشعار بالتنبيهات اللي هو بعتها للموظفين
    const notes = allNotes.filter(
      (note) => note.employee_id === adminId || note.message.includes("حد التنبيه")
    );

    return [
      ...pending.map((leave) => ({
        key: `leave:${leave.id}`,
        title: "طلب إجازة جديد",
        body: `${leave.employees?.full_name || "موظف"}: ${leave.days_count} يوم من ${leave.start_date || "-"}`
      })),
      ...notes.map((note) => ({ key: `note:${note.id}`, title: "تنبيه", body: note.message }))
    ];
  }

  // ---------- إيه الجديد للموظف ----------
  async function employeeEvents(employeeId) {
    const notes = await rows(
      supabaseClient
        .from("notifications")
        .select("id, message")
        .eq("employee_id", employeeId)
        .eq("is_read", false)
        .eq("hidden_by_employee", false)
    );
    const decided = await rows(
      supabaseClient
        .from("leaves")
        .select("id, status, days_count, start_date")
        .eq("employee_id", employeeId)
        .in("status", ["approved", "rejected"])
    );

    return [
      ...notes.map((note) => ({ key: `note:${note.id}`, title: "تنبيه", body: note.message })),
      ...decided.map((leave) => ({
        key: `leave:${leave.id}:${leave.status}`,
        title: leave.status === "approved" ? "تم قبول إجازتك" : "تم رفض إجازتك",
        body: `${leave.days_count} يوم من ${leave.start_date || "-"}`
      }))
    ];
  }

  async function check() {
    if (checking || Notification.permission !== "granted") return;
    checking = true;

    try {
      const { data: { session } } = await supabaseClient.auth.getSession();
      if (!session) return;

      const { data: me, error } = await supabaseClient
        .from("employees")
        .select("id, role")
        .eq("auth_id", session.user.id)
        .maybeSingle();
      if (error || !me) return;

      const isAdminPage = Boolean(document.getElementById("employeesTableBody"));
      if (isAdminPage && me.role !== "admin") return;

      const events = isAdminPage ? await adminEvents(me.id) : await employeeEvents(me.id);
      const storageKey = `seen-notifications:${me.id}:${isAdminPage ? "admin" : "employee"}`;
      let seen = readSeen(storageKey);

      // أول مرة على الجهاز ده: منعرضش القديم كله
      if (!seen) {
        seen = new Set(events.map((e) => e.key));
        saveSeen(storageKey, seen);
        return;
      }

      const shown = new Set(); // نفس الرسالة ممكن تتسجل لكل مدير
      events
        .filter((e) => !seen.has(e.key))
        .reverse()
        .forEach((e) => {
          seen.add(e.key);
          if (shown.has(e.body)) return;
          shown.add(e.body);
          show(e.title, e.body, e.key);
        });

      saveSeen(storageKey, seen);
    } catch (error) {
      console.warn("تعذر فحص الإشعارات:", error.message);
    } finally {
      checking = false;
    }
  }

  addEnableButton();
  check();
  setInterval(check, CHECK_EVERY_MS);
})();