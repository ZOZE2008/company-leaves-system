const sb =
    typeof supabaseClient !== "undefined"
        ? supabaseClient
        : window.supabaseClient;

let currentEmployeeId = null;
let usageWarning = ""; // تحذير حد الإجازات، بيظهر في التنبيهات

document.addEventListener("DOMContentLoaded", async () => {
    const balanceEl = document.getElementById("remaining-balance");
    const effectiveBalanceEl = document.getElementById("effective-remaining-balance");
    const bonusEl = document.getElementById("bonus-status");
    const forecastEl = document.getElementById("year-end-forecast");
    const leavesEl = document.getElementById("leaves-history");
    const notifEl = document.getElementById("notifications-list");

    const showError = (message) => {
        if (balanceEl) balanceEl.textContent = message;
        if (effectiveBalanceEl) effectiveBalanceEl.textContent = message;
        if (leavesEl) leavesEl.textContent = message;
        if (notifEl) notifEl.textContent = message;
    };

    if (!sb) {
        showError("خطأ في الاتصال بقاعدة البيانات");
        return;
    }

    try {
        // 1. التأكد من تسجيل الدخول
        const { data: { user }, error: authError } =
            await sb.auth.getUser();

        if (authError || !user) {
            showError("يرجى تسجيل الدخول أولاً");
            window.location.replace("login.html");
            return;
        }

        // 2. جلب بيانات الموظف
        let { data: emp, error: empError } = await sb
            .from("employees")
            .select("*")
            .eq("auth_id", user.id)
            .maybeSingle();

        if (!emp && user.email) {
            const { data: linkedEmp, error: linkError } = await sb
                .from("employees")
                .update({ auth_id: user.id })
                .ilike("email", user.email)
                .eq("employment_status", "active")
                .select("*")
                .maybeSingle();

            if (linkedEmp) {
                emp = linkedEmp;
                empError = null;
            } else if (linkError) {
                empError = linkError;
            }
        }

        if (empError || !emp) {
            console.error("Employee fetch error:", empError, "Auth user:", user.id, user.email);
            showError("لم يتم العثور على بيانات الموظف");
            return;
        }
        if ((emp.employment_status || "active") !== "active") {
            await sb.auth.signOut();
            window.location.replace("login.html");
            return;
        }
        currentEmployeeId = emp.id;

        // 3. عرض بطاقة الموظف
        const nameEl = document.getElementById("employee-name");
        const emailEl = document.getElementById("employee-email");
        const salaryEl = document.getElementById("base-salary");

        if (nameEl) nameEl.textContent = emp.full_name || "-";
        if (emailEl) emailEl.textContent = emp.email || user.email || "-";

        const baseSalary = Number(emp.base_salary || 0);

        if (salaryEl) {
            salaryEl.textContent = baseSalary.toFixed(2) + " جنيه";
        }

        // 4. جلب إعدادات الشركة
        const { data: settings, error: settingsError } = await sb
            .from("company_settings")
            .select("*")
            .eq("id", 1)
            .single();

        if (settingsError || !settings) {
            if (bonusEl) bonusEl.textContent = "تعذر تحميل الإعدادات";
            if (forecastEl) forecastEl.textContent = "تعذر الحساب";
        }

        // 5. عرض رصيد الإجازات وساعات الأذونات
        const usedDays = Number(emp.used_days || 0);
        const totalDays = Number(emp.total_annual_days || 0);
        const permissionHours = Number(emp.permission_hours || 0);

        // الرصيد المتبقي قبل الأذونات (مباشر من الرصيد الكلي - المستهلك)
        const remainingBeforePermissions = Number((totalDays - usedDays).toFixed(2));
        const remainingBeforePct = totalDays > 0
            ? Number(((remainingBeforePermissions / totalDays) * 100).toFixed(1))
            : 0;

        if (balanceEl) {
            balanceEl.textContent = `${remainingBeforePermissions} يوم (${remainingBeforePct}%)`;
        }

        const permissionEl = document.getElementById("permission-hours");
        if (permissionEl) {
            permissionEl.textContent = permissionHours + " ساعة";
        }

        // 6. حساب الراتب والبونص والرصيد بعد الأذونات بنفس منطق المدير
        if (settings) {
            const hoursPerDay = Number(settings.hours_per_leave_day) || 8;
            const maxPermissionHours = Number(settings.max_permission_hours ?? 5);
            const warningLimitPct = Number(settings.warning_limit_days ?? 70);
            const bonusMinPct = Number(settings.bonus_min_remaining_days ?? 50);

            const excessHours = Math.max(0, permissionHours - maxPermissionHours);
            const extraDays = excessHours / hoursPerDay;
            const effectiveUsed = Number((usedDays + extraDays).toFixed(2));
            const effectiveRemaining = Number((totalDays - effectiveUsed).toFixed(2));
            const remainingPct = totalDays > 0
                ? Number(((effectiveRemaining / totalDays) * 100).toFixed(1))
                : 0;
            const usedPct = totalDays > 0
                ? Number(((effectiveUsed / totalDays) * 100).toFixed(1))
                : (effectiveUsed > 0 ? 100 : 0);

            if (effectiveBalanceEl) {
                effectiveBalanceEl.textContent = `${effectiveRemaining} يوم (${remainingPct}%)`;
            }

            const today = new Date();
            const { data: monthBonus } = await sb
                .from("monthly_bonuses")
                .select("amount")
                .eq("employee_id", emp.id)
                .eq("year", today.getFullYear())
                .eq("month", today.getMonth() + 1)
                .eq("published", true)
                .maybeSingle();
            const bonus = Number(monthBonus?.amount) || 0;
            const { data: monthDeduction } = await sb
                .from("monthly_deductions")
                .select("amount")
                .eq("employee_id", emp.id)
                .eq("year", today.getFullYear())
                .eq("month", today.getMonth() + 1)
                .maybeSingle();
            const deduction = Number(monthDeduction?.amount) || 0;
            let status = "غير مؤهل للبونص حالياً";

            const eligible = effectiveRemaining >= 0 && remainingPct > bonusMinPct;

            if (eligible) {
                status = `مؤهل للبونص - المتبقي: ${effectiveRemaining} يوم (${remainingPct}%)`;
            }

            if (effectiveRemaining < 0) {
                status = `تجاوز الرصيد (${Math.abs(effectiveRemaining)} يوم)`;
                usageWarning = "تنبيه: تجاوزت رصيد الإجازات";
            } else if (!eligible && usedPct >= warningLimitPct) {
                usageWarning = `تنبيه: وصلت نسبة استهلاكك إلى ${usedPct}% (حد التنبيه: ${warningLimitPct}%) - المتبقي: ${effectiveRemaining} يوم`;
            }

            if (deduction > 0) {
                status += ` | خصم الشهر: ${deduction.toFixed(2)} جنيه`;
            }

            const netSalary = baseSalary + bonus - deduction;

            if (bonusEl) {
                bonusEl.textContent = bonus > 0
                    ? status + " | البونص المضاف: " + bonus.toFixed(2) + " جنيه"
                    : status;
            }

            const netEl = document.getElementById("net-salary");
            if (netEl) {
                netEl.textContent = netSalary.toFixed(2) + " جنيه";
            }

            if (forecastEl) {
                forecastEl.textContent =
                    `الأيام المستخدمة فعلياً: ${effectiveUsed} (${usedPct}%) - المتبقي بعد احتساب الأذونات: ${effectiveRemaining} يوم`;
            }
        } else if (effectiveBalanceEl) {
            effectiveBalanceEl.textContent = `${remainingBeforePermissions} يوم`;
        }

        // 7. جلب سجل الإجازات وترتيبه
        const { data: leaves, error: leavesError } = await sb
            .from("leaves")
            .select("*")
            .eq("employee_id", emp.id)
            .order("start_date", { ascending: false });

        if (leavesEl) {
            leavesEl.replaceChildren();

            if (leavesError) {
                leavesEl.textContent = "تعذر تحميل سجل الإجازات";
            } else if (!leaves || leaves.length === 0) {
                leavesEl.textContent = "لا توجد إجازات مسجلة";
            } else {
                renderLeavesTable(leavesEl, leaves);
            }
        }

        // 8. جلب التقييمات الشهرية
        await loadEvaluations(emp.id);

        // 9. جلب التنبيهات
        await loadNotifications(emp.id);

    } catch (error) {
        console.error("Employee page error:", error);
        showError("حدث خطأ أثناء تحميل البيانات");
    }
});

// سجل الإجازات: جدول نصه للمقبولة ونصه للمرفوضة، والمعلقة تحته
function renderLeavesTable(container, leaves) {
    const describe = (leave) => leave
        ? `${leave.reason || "إجازة"} - ${leave.start_date || "-"} - ${leave.days_count || 0} أيام`
        : "";
    const byStatus = (status) => leaves.filter((leave) => leave.status === status);
    const approved = byStatus("approved");
    const rejected = byStatus("rejected");
    const pending = byStatus("pending");

    const table = document.createElement("table");
    table.style.cssText = "width: 100%; table-layout: fixed; border-collapse: collapse;";

    const addRow = (texts, tag, backgrounds) => {
        const row = document.createElement("tr");
        texts.forEach((text, i) => {
            const cell = document.createElement(tag);
            cell.textContent = text;
            cell.style.cssText = "border: 1px solid #e2e8f0; padding: 10px; text-align: center;";
            if (backgrounds) cell.style.background = backgrounds[i];
            row.appendChild(cell);
        });
        table.appendChild(row);
    };

    addRow(
        [`إجازات مقبولة (${approved.length})`, `إجازات مرفوضة (${rejected.length})`],
        "th",
        ["#dcfce7", "#fee2e2"]
    );

    const rowsCount = Math.max(approved.length, rejected.length);
    for (let i = 0; i < rowsCount; i++) {
        addRow([describe(approved[i]), describe(rejected[i])], "td");
    }
    if (rowsCount === 0) addRow(["لا توجد", "لا توجد"], "td");

    const wrapper = document.createElement("li");
    wrapper.style.cssText = "list-style: none; display: block;";
    wrapper.appendChild(table);

    if (pending.length > 0) {
        const title = document.createElement("p");
        title.textContent = "طلبات قيد الانتظار:";
        title.style.cssText = "font-weight: bold; margin: 14px 0 6px;";
        wrapper.appendChild(title);

        pending.forEach((leave) => {
            const line = document.createElement("p");
            line.textContent = describe(leave);
            wrapper.appendChild(line);
        });
    }

    container.appendChild(wrapper);
}

// تحميل التنبيهات
async function loadNotifications(employeeId) {
    const notifEl = document.getElementById("notifications-list");

    if (!notifEl) return;

    if (!employeeId) {
        notifEl.replaceChildren();
        const emptyItem = document.createElement("li");
        emptyItem.textContent = "لا توجد تنبيهات";
        notifEl.appendChild(emptyItem);
        return;
    }

    const { data: notifications, error } = await sb
        .from("notifications")
        .select("*")
        .eq("employee_id", employeeId)
        .eq("hidden_by_employee", false)
        .order("created_at", { ascending: false });

    notifEl.replaceChildren();

    if (error) {
        console.error("Notifications error:", error);
        notifEl.textContent = "تعذر تحميل التنبيهات";
        return;
    }

    const list = notifications || [];
    const hasUnread = list.some(n => !n.is_read);
    const isLimitAlert = (n) => /حد التنبيه|تجاوزت رصيد/.test(n.message || "");

    const heading = document.querySelector("#notifications-box h2");
    if (heading) {
        heading.textContent =
            "🔔 التنبيهات (" + list.filter(n => !n.is_read).length + " غير مقروء)";
    }

    const buildItem = (notification) => {
        const item = document.createElement("div");
        item.className = notification.is_read ? "notif-item read" : "notif-item";

        const message = document.createElement("span");
        message.textContent = notification.message || "تنبيه";
        item.appendChild(message);

        if (notification.id === undefined) return item; // تحذير الرصيد الحالي

        const closeButton = document.createElement("button");
        closeButton.type = "button";
        closeButton.textContent = "✕";
        closeButton.title = "إخفاء التنبيه";
        closeButton.setAttribute("aria-label", "إخفاء التنبيه");
        closeButton.addEventListener("click", () => hideNotification(notification.id, closeButton));
        item.appendChild(closeButton);

        if (!notification.is_read) {
            const button = document.createElement("button");
            button.textContent = "تعليم كمقروء";
            button.addEventListener("click", async () => {
                await markAsRead(notification.id, button, item);
            });
            item.appendChild(button);
        } else {
            const label = document.createElement("span");
            label.textContent = " ✓ مقروء";
            item.appendChild(label);
        }
        return item;
    };

    const limitAlerts = list.filter(isLimitAlert);
    const generalAlerts = list.filter(n => !isLimitAlert(n));
    if (usageWarning && !hasUnread) {
        limitAlerts.unshift({ message: "⚠️ " + usageWarning });
    }

    const table = document.createElement("table");
    table.style.cssText = "width: 100%; table-layout: fixed; border-collapse: collapse;";
    const headRow = document.createElement("tr");
    const bodyRow = document.createElement("tr");

    [
        ["تنبيهات حد الإجازات", limitAlerts, "#fef9c3"],
        ["تنبيهات اخرى ", generalAlerts, "#e0f2fe"]
    ].forEach(([title, items, color]) => {
        const th = document.createElement("th");
        th.textContent = title;
        th.style.cssText = "border: 1px solid #e2e8f0; padding: 10px; background: " + color + ";";
        headRow.appendChild(th);

        const td = document.createElement("td");
        td.style.cssText = "border: 1px solid #e2e8f0; padding: 10px; vertical-align: top;";
        if (items.length === 0) td.textContent = "لا توجد تنبيهات";
        items.forEach(n => td.appendChild(buildItem(n)));
        bodyRow.appendChild(td);
    });

    table.appendChild(headRow);
    table.appendChild(bodyRow);

    const wrapper = document.createElement("li");
    wrapper.style.cssText = "list-style: none; display: block;";
    wrapper.appendChild(table);
    notifEl.appendChild(wrapper);
}

// إخفاء التنبيه من صفحة الموظف بس (بيفضل ظاهر عند المدير)
async function hideNotification(notifId, button) {
    button.disabled = true;

    const { error } = await sb.rpc("hide_my_notification", { p_id: String(notifId) });

    if (error) {
        console.error("Hide notification error:", error);
        button.disabled = false;
        alert("تعذر إخفاء التنبيه");
        return;
    }

    await loadNotifications(currentEmployeeId);
}

// 10. تحديث التنبيه إلى مقروء
async function markAsRead(notifId, button, item) {
    button.disabled = true;
    button.textContent = "جاري التحديث...";

    const { error } = await sb
        .from("notifications")
        .update({ is_read: true })
        .eq("id", notifId)
        .eq("employee_id", currentEmployeeId);

    if (error) {
        console.error("Update notification error:", error);

        button.disabled = false;
        button.textContent = "تعليم كمقروء";

        alert("تعذر تحديث حالة التنبيه");
        return;
    }

    item.classList.add("read");
    await loadNotifications(currentEmployeeId);
}
const leaveRequestForm = document.getElementById("leave-request-form");
if (leaveRequestForm) {
    leaveRequestForm.addEventListener("submit", async (e) => {
        e.preventDefault();

        const startVal = document.getElementById("leave-start")?.value;
        const endVal = document.getElementById("leave-end")?.value;

        if (!startVal || !endVal) {
            alert("من فضلك اختر تاريخ البداية وتاريخ النهاية.");
            return;
        }

        const startMs = new Date(startVal + "T00:00:00").getTime();
        const endMs = new Date(endVal + "T00:00:00").getTime();

        if (endMs < startMs) {
            alert("تاريخ النهاية لازم يكون بعد أو يساوي تاريخ البداية.");
            return;
        }

        const daysCount = Math.floor((endMs - startMs) / (1000 * 60 * 60 * 24)) + 1;

        if (!currentEmployeeId) {
            alert("بيانات الموظف غير جاهزة، أعد تحميل الصفحة.");
            return;
        }

        const { error } = await sb
            .from("leaves")
            .insert([
                {
                    employee_id: currentEmployeeId,
                    start_date: startVal,
                    end_date: endVal,
                    days_count: daysCount,
                    status: "pending"
                }
            ]);

        if (error) {
            alert("حصل خطأ أثناء إرسال الطلب: " + error.message);
            return;
        }

        alert("تم إرسال طلب الإجازة بنجاح وهو في انتظار موافقة المدير.");
        leaveRequestForm.reset();

       window.location.reload();
    });
}

// ---------- التقييمات الشهرية (جدول لوحده) ----------
const MONTH_NAMES = [
    "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
    "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"
];

async function loadEvaluations(employeeId) {
    const wrap = document.getElementById("evaluations-table-wrap");
    if (!wrap) return;

    const { data: evaluations, error } = await sb
        .from("monthly_evaluations")
        .select("year, month, evaluation, bonus_mode, auto_bonus_amount")
        .eq("employee_id", employeeId)
        .order("year", { ascending: false })
        .order("month", { ascending: false });

    if (error) {
        console.error("Evaluations error:", error);
        wrap.textContent = "تعذر تحميل التقييمات";
        return;
    }

    const { data: bonuses } = await sb
        .from("monthly_bonuses")
        .select("year, month, amount")
        .eq("employee_id", employeeId)
        .eq("published", true);
    const bonusMap = {};
    (bonuses || []).forEach((b) => { bonusMap[b.year + "-" + b.month] = Number(b.amount) || 0; });

    const rows = (evaluations || []).filter((e) => String(e.evaluation || "").trim() !== "");
    wrap.replaceChildren();

    if (rows.length === 0) {
        wrap.textContent = "لا توجد تقييمات مسجلة حتى الآن";
        return;
    }

    const table = document.createElement("table");
    table.style.cssText = "width: 100%; border-collapse: collapse;";

    const addRow = (cells, tag, background) => {
        const tr = document.createElement("tr");
        cells.forEach((text) => {
            const cell = document.createElement(tag);
            cell.textContent = text;
            cell.style.cssText = "border: 1px solid #e2e8f0; padding: 10px; text-align: center;";
            if (background) cell.style.background = background;
            tr.appendChild(cell);
        });
        table.appendChild(tr);
    };

    addRow(["الشهر", "التقييم", "البونص المضاف"], "th", "#fef3c7");

    rows.forEach((row) => {
        const bonus = bonusMap[row.year + "-" + row.month];
        const grade = String(row.evaluation).trim();
        addRow([
            (MONTH_NAMES[row.month - 1] || "شهر " + row.month) + " " + row.year,
            grade,
            bonus > 0 ? bonus.toFixed(2) + " جنيه" : "-"
        ], "td");
        const gradeCell = table.lastChild.children[1];
        const letter = grade.charAt(0).toUpperCase();
        const colors = { A: ["#dcfce7", "#166534"], B: ["#dbeafe", "#1e40af"], C: ["#fef3c7", "#92400e"], D: ["#fee2e2", "#991b1b"], F: ["#fee2e2", "#991b1b"] };
        const [bg, fg] = colors[letter] || ["#f1f5f9", "#334155"];
        gradeCell.textContent = "";
        const badge = document.createElement("span");
        badge.className = "grade-badge";
        badge.textContent = grade;
        badge.style.cssText = "background: " + bg + "; color: " + fg + ";";
        gradeCell.appendChild(badge);
    });

      wrap.appendChild(table);
}

function setLanguage(lang) {
  const isEn = lang === "en";
  document.documentElement.lang = isEn ? "en" : "ar";
  document.documentElement.dir = isEn ? "ltr" : "rtl";
  document.title = "HRHUB.OUST";

  document.getElementById("langArBtn")?.classList.toggle("active", ! isEn);
  document.getElementById("langEnBtn")?.classList.toggle("active", isEn);

  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    if (key && !key.startsWith("db.") && !key.startsWith("notif.") && typeof tx === "function") {
      el.textContent = tx(key, lang);
    }
  });
}

document.getElementById("langArBtn")?.addEventListener("click", () => setLanguage("ar"));
document.getElementById("langEnBtn")?.addEventListener("click", () => setLanguage("en"));
