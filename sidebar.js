// =====================================================
// sidebar.js - منيو جانبي مقفول افتراضياً بزرار ☰ يفتح عند الضغط
// + كروت إحصائية داخل قسم «بيانات الموظفين» فقط
// + تنسيق كروت متناسق مع صفحة الموظف لصفحة المدير
// =====================================================
(function () {
  const SIDE = "right";
  const DRAWER_WIDTH = 280;

  const ADMIN_SECTIONS = [
    { id: "employees", icon: "👥", label: "بيانات الموظفين", anchors: ["#resetBalancesToDefaultBtn", "#employeesTableBody"] },
    { id: "top-evals", icon: "🏆", label: "التقييمات الممتازة", anchors: ["#topEvaluationsBody"] },
    { id: "add-employee", icon: "➕", label: "إضافة موظف جديد", anchors: ["#addEmployeeForm"] },
    { id: "edit-employee", icon: "✏️", label: "تعديل بيانات موظف", anchors: ["#editEmployeeForm"] },
    { id: "leaves", icon: "🏖️", label: "الإجازات والأذونات", anchors: ["#addLeaveForm", "#leavesTableBody", "#openPermissionModalBtn"] },
    { id: "bonus", icon: "💰", label: "البونص", anchors: ["#bonusForm"] },
    { id: "alerts", icon: "🔔", label: "التنبيهات", anchors: ["#alertForm", "#notificationLog"] },
    { id: "settings", icon: "⚙️", label: "إعدادات الشركة", anchors: ["#totalDaysForm", "#companySettingsForm"] },
    { id: "directory", icon: "🗂️", label: "الموظفون الحاليون والمغادرون", anchors: ["#employees-directory"] }
  ];

  const EMPLOYEE_SECTIONS = [
    { id: "profile", icon: "👤", label: "بطاقة الموظف", anchors: ["#employee-card"] },
    { id: "summary", icon: "📊", label: "ملخص البيانات", anchors: ["#summary-box"] },
    { id: "leave-request", icon: "📝", label: "طلب إجازة جديدة", anchors: ["#leave-request-box"] },
    { id: "leaves", icon: "🏖️", label: "سجل الإجازات", anchors: ["#leaves-box"] },
    { id: "evaluations", icon: "⭐", label: "تقييماتي الشهرية", anchors: ["#evaluations-box"] },
    { id: "alerts", icon: "🔔", label: "التنبيهات", anchors: ["#notifications-box"] }
  ];

  const IS_EMPLOYEE_PAGE = Boolean(document.getElementById("employee-card"));
  const SECTIONS = IS_EMPLOYEE_PAGE ? EMPLOYEE_SECTIONS : ADMIN_SECTIONS;

  SECTIONS.forEach((section) => {
    section.blocks = [];
    section.anchors.forEach((selector) => {
      const anchor = document.querySelector(selector);
      const block = anchor && (anchor.closest(".card, section") || anchor.closest(".table-responsive"));
      if (block && !section.blocks.includes(block)) section.blocks.push(block);
    });
  });

  const available = SECTIONS.filter((section) => section.blocks.length > 0);
  if (available.length === 0) return;

  const style = document.createElement("style");
  style.textContent = `
    .sb-toggle {
      position: fixed;
      top: 14px;
      ${SIDE}: 14px;
      z-index: 1200;
      width: 44px;
      height: 44px;
      border: 1px solid var(--border, #e2e8f0);
      border-radius: 10px;
      background: var(--bg-surface, #ffffff);
      color: var(--accent, #1e40af);
      font-size: 21px;
      line-height: 1;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 2px 8px rgba(15, 23, 42, 0.14);
      transition: ${SIDE} 0.25s ease, background 0.2s ease, color 0.2s ease, transform 0.15s ease, box-shadow 0.2s ease;
    }
    .sb-toggle:hover {
      background: var(--accent-soft, #eff6ff);
      transform: translateY(-1px);
      box-shadow: 0 4px 12px rgba(15, 23, 42, 0.18);
    }
    .sb-toggle:active {
      transform: translateY(0);
    }
    .sb-toggle.is-open {
      ${SIDE}: min(${DRAWER_WIDTH + 14}px, calc(85vw + 10px));
      background: var(--accent-soft, #eff6ff);
      color: var(--accent, #1e40af);
      border-color: rgba(30, 64, 175, 0.25);
    }
    .sb-overlay {
      position: fixed;
      inset: 0;
      background: rgba(15, 23, 42, 0.42);
      z-index: 1050;
      display: none;
    }
    .sb-overlay.open {
      display: block;
    }
    .sb-drawer {
      position: fixed;
      top: 0;
      bottom: 0;
      ${SIDE}: 0;
      width: ${DRAWER_WIDTH}px;
      max-width: 85vw;
      background: var(--bg-surface, #fff);
      z-index: 1060;
      overflow-y: auto;
      padding: 16px 12px;
      box-shadow: 0 0 24px rgba(15, 23, 42, 0.2);
      transform: translateX(${SIDE === "right" ? "100%" : "-100%"});
      transition: transform 0.25s ease;
      visibility: hidden;
    }
    .sb-drawer.open {
      transform: translateX(0);
      visibility: visible;
    }
    .sb-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 4px 8px 14px;
      font-weight: 700;
      color: var(--accent, #1e40af);
    }
    .sb-close {
      border: none;
      background: transparent;
      font-size: 20px;
      cursor: pointer;
      color: var(--text-secondary, #475569);
    }
    .sb-link {
      display: flex;
      align-items: center;
      gap: 10px;
      width: 100%;
      padding: 12px;
      margin-bottom: 4px;
      border: none;
      border-radius: 8px;
      background: transparent;
      color: var(--text-secondary, #475569);
      font: inherit;
      font-size: 15px;
      font-weight: 600;
      text-align: start;
      cursor: pointer;
    }
    .sb-link:hover {
      background: var(--bg-subtle, #f8fafc);
      color: var(--text-primary, #0f172a);
    }
    .sb-link.active {
      background: var(--accent-soft, #eff6ff);
      color: var(--accent, #1e40af);
    }
    .sb-icon {
      width: 24px;
      text-align: center;
    }
    body.has-admin-sidebar {
      padding-top: 56px;
    }

    body:not(.employee-page) main.container > .card:not(.page-header-card),
    body:not(.employee-page) main.container > section.card {
      position: relative;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-top: 4px solid #2563eb;
      border-radius: 14px;
      box-shadow: 0 4px 16px rgba(15, 23, 42, 0.05);
      transition: box-shadow 0.2s ease, transform 0.2s ease;
    }
    body:not(.employee-page) main.container > .card:not(.page-header-card):hover,
    body:not(.employee-page) main.container > section.card:hover {
      box-shadow: 0 8px 24px rgba(15, 23, 42, 0.08);
    }

    .adm-stats-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
      gap: 16px;
      margin-bottom: 20px;
    }
    .adm-stat-box {
      position: relative;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 18px 20px 16px;
      box-shadow: 0 2px 10px rgba(15, 23, 42, 0.05);
      overflow: hidden;
      transition: transform 0.18s ease, box-shadow 0.18s ease;
    }
    .adm-stat-box::before {
      content: "";
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
      height: 4px;
      background: linear-gradient(90deg, #2563eb, #3b82f6);
    }
    .adm-stat-box:hover {
      transform: translateY(-2px);
      box-shadow: 0 6px 16px rgba(15, 23, 42, 0.09);
    }
    .adm-stat-label {
      font-size: 0.92rem;
      color: #64748b;
      font-weight: 600;
      margin-bottom: 10px;
    }
    .adm-stat-value {
      font-size: 1.5rem;
      font-weight: 800;
      color: #0f172a;
      line-height: 1.25;
    }
  `;
  document.head.appendChild(style);

  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "sb-toggle";
  toggle.setAttribute("aria-label", "فتح قائمة الأقسام");
  toggle.textContent = "☰";

  const overlay = document.createElement("div");
  overlay.className = "sb-overlay";

  const drawer = document.createElement("aside");
  drawer.className = "sb-drawer";
  drawer.setAttribute("aria-label", "قائمة الأقسام");

  const head = document.createElement("div");
  head.className = "sb-head";

  const headTitle = document.createElement("span");
  headTitle.textContent = "الأقسام";

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "sb-close";
  closeBtn.setAttribute("aria-label", "إغلاق");
  closeBtn.textContent = "✕";

  head.append(headTitle, closeBtn);
  drawer.appendChild(head);

  available.forEach((section) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "sb-link";

    const icon = document.createElement("span");
    icon.className = "sb-icon";
    icon.textContent = section.icon;

    const label = document.createElement("span");
    label.textContent = section.label;

    button.append(icon, label);
    button.addEventListener("click", () => {
      show(section.id);
      closeDrawer();
    });
    drawer.appendChild(button);
    section.button = button;
  });

  document.body.classList.add("has-admin-sidebar");
  document.body.append(toggle, overlay, drawer);

  let statEmpCountEl = null;
  let statTotalBaseSalaryEl = null;
  let statTotalNetSalaryEl = null;
  let statTopEvalsEl = null;
  let statsGridEl = null;

  if (!IS_EMPLOYEE_PAGE) {
    const employeesSection = available.find((s) => s.id === "employees");
    const employeesCard = employeesSection?.blocks?.[0];
    if (employeesCard) {
      statsGridEl = document.createElement("div");
      statsGridEl.className = "adm-stats-grid";
      statsGridEl.id = "adminQuickStatCards";

      const cardsSpec = [
        { label: "عدد الموظفين في الجدول", value: "0", ref: (el) => { statEmpCountEl = el; } },
        { label: "إجمالي الرواتب الأساسية", value: "0.00 جنيه", ref: (el) => { statTotalBaseSalaryEl = el; } },
        { label: "إجمالي الرواتب الصافية", value: "0.00 جنيه", ref: (el) => { statTotalNetSalaryEl = el; } },
        { label: "التقييمات الممتازة المسجلة", value: "0", ref: (el) => { statTopEvalsEl = el; } }
      ];

      cardsSpec.forEach((item) => {
        const box = document.createElement("div");
        box.className = "adm-stat-box";

        const lbl = document.createElement("div");
        lbl.className = "adm-stat-label";
        lbl.textContent = item.label;

        const val = document.createElement("div");
        val.className = "adm-stat-value";
        val.textContent = item.value;
        item.ref(val);

        box.append(lbl, val);
        statsGridEl.appendChild(box);
      });

      employeesCard.insertBefore(statsGridEl, employeesCard.firstChild);
    }
  }

  function parseNumberFromCell(cell) {
    if (!cell) return 0;
    const cleaned = (cell.textContent || "").replace(/[^0-9.-]/g, "");
    const num = parseFloat(cleaned);
    return Number.isFinite(num) ? num : 0;
  }

  function refreshAdminStatCards() {
    if (IS_EMPLOYEE_PAGE) return;

    const tbody = document.getElementById("employeesTableBody");
    const rows = tbody ? Array.from(tbody.querySelectorAll("tr")) : [];
    const dataRows = rows.filter((tr) => {
      const tds = tr.querySelectorAll("td");
      if (tds.length < 10) return false;
      const colSpan = tds[0]?.getAttribute("colspan");
      return !colSpan;
    });

    let baseSum = 0;
    let netSum = 0;

    dataRows.forEach((tr) => {
      const tds = tr.querySelectorAll("td");
      baseSum += parseNumberFromCell(tds[7]);
      netSum += parseNumberFromCell(tds[9]);
    });

    if (statEmpCountEl) statEmpCountEl.textContent = String(dataRows.length);
    if (statTotalBaseSalaryEl) statTotalBaseSalaryEl.textContent = baseSum.toFixed(2) + " جنيه";
    if (statTotalNetSalaryEl) statTotalNetSalaryEl.textContent = netSum.toFixed(2) + " جنيه";

    const topBody = document.getElementById("topEvaluationsBody");
    if (statTopEvalsEl && topBody) {
      const topRows = Array.from(topBody.querySelectorAll("tr")).filter((tr) => {
        const firstTd = tr.querySelector("td");
        return firstTd && !firstTd.getAttribute("colspan");
      });
      statTopEvalsEl.textContent = String(topRows.length);
    }
  }

  if (!IS_EMPLOYEE_PAGE) {
    refreshAdminStatCards();
    const empTbody = document.getElementById("employeesTableBody");
    const topTbody = document.getElementById("topEvaluationsBody");
    const obs = new MutationObserver(() => refreshAdminStatCards());
    if (empTbody) obs.observe(empTbody, { childList: true, subtree: true, characterData: true });
    if (topTbody) obs.observe(topTbody, { childList: true, subtree: true, characterData: true });
    setTimeout(refreshAdminStatCards, 600);
    setTimeout(refreshAdminStatCards, 1500);
  }

  function openDrawer() {
    drawer.classList.add("open");
    overlay.classList.add("open");
    toggle.classList.add("is-open");
  }

  function closeDrawer() {
    drawer.classList.remove("open");
    overlay.classList.remove("open");
    toggle.classList.remove("is-open");
  }

  toggle.addEventListener("click", () => {
    if (drawer.classList.contains("open")) closeDrawer();
    else openDrawer();
  });

  overlay.addEventListener("click", closeDrawer);
  closeBtn.addEventListener("click", closeDrawer);

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeDrawer();
  });

  function show(id, { updateHash = true } = {}) {
    const target = available.find((section) => section.id === id) || available[0];
    available.forEach((section) => {
      const active = section === target;
      section.blocks.forEach((block) => {
        block.style.display = active ? "" : "none";
      });
      section.button.classList.toggle("active", active);
    });
    if (statsGridEl) {
      statsGridEl.style.display = target.id === "employees" ? "" : "none";
    }
    if (updateHash) {
      try {
        history.replaceState(null, "", "#" + target.id);
      } catch (error) {
        // تجاهل خطأ تحديث الهاش
      }
    }
    window.scrollTo(0, 0);
  }

  // يبدأ المنيو مقفولاً؛ وعند الضغط على ☰ يفتح الدرج
  closeDrawer();
  show(location.hash.replace("#", ""), { updateHash: false });
  window.addEventListener("hashchange", () => {
    show(location.hash.replace("#", ""), { updateHash: false });
  });
})();