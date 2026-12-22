// =====================================================
// sidebar.js - منيو جانبي مقفول افتراضياً بزرار ☰ يفتح عند الضغط
// + كروت إحصائية داخل قسم «بيانات الموظفين» فقط
// + تنسيق كروت متناسق مع صفحة الموظف لصفحة المدير
// =====================================================
(function () {
  const SIDE = "right";
  const DRAWER_WIDTH = 280;

  const SVG_NS = "http://www.w3.org/2000/svg";

  function createIconSvg(type) {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "18");
    svg.setAttribute("height", "18");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");

    const paths = {
      users: [
        ["path", { d: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" }],
        ["circle", { cx: "9", cy: "7", r: "4" }],
        ["path", { d: "M22 21v-2a4 4 0 0 0-3-3.87" }],
        ["path", { d: "M16 3.13a4 4 0 0 1 0 7.75" }]
      ],
      trophy: [
        ["path", { d: "M6 9H4.5a2.5 2.5 0 0 1 0-5H6" }],
        ["path", { d: "M18 9h1.5a2.5 2.5 0 0 0 0-5H18" }],
        ["path", { d: "M4 22h16" }],
        ["path", { d: "M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" }],
        ["path", { d: "M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" }],
        ["path", { d: "M18 2H6v7a6 6 0 0 0 12 0V2Z" }]
      ],
      plus: [
        ["path", { d: "M12 5v14" }],
        ["path", { d: "M5 12h14" }]
      ],
      edit: [
        ["path", { d: "M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" }],
        ["path", { d: "m15 5 4 4" }]
      ],
      leaves: [
        ["path", { d: "M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" }],
        ["path", { d: "M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" }]
      ],
      bonus: [
        ["circle", { cx: "12", cy: "12", r: "8" }],
        ["path", { d: "M14.5 9.5h-3a1.5 1.5 0 0 0 0 3h3a1.5 1.5 0 0 1 0 3h-3" }],
        ["path", { d: "M12 7v2" }],
        ["path", { d: "M12 15v2" }]
      ],
      bell: [
        ["path", { d: "M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" }],
        ["path", { d: "M10.3 21a1.94 1.94 0 0 0 3.4 0" }]
      ],
      settings: [
        ["circle", { cx: "12", cy: "12", r: "3" }],
        ["path", { d: "M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" }]
      ],
      directory: [
        ["path", { d: "M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z" }]
      ],
      profile: [
        ["circle", { cx: "12", cy: "8", r: "4" }],
        ["path", { d: "M20 21a8 8 0 0 0-16 0" }]
      ],
      summary: [
        ["path", { d: "M3 3v18h18" }],
        ["path", { d: "M18 17V9" }],
        ["path", { d: "M13 17V5" }],
        ["path", { d: "M8 17v-3" }]
      ],
      star: [
        ["polygon", { points: "12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" }]
      ]
    };

    (paths[type] || paths.users).forEach(([tag, attrs]) => {
      const el = document.createElementNS(SVG_NS, tag);
      Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
      svg.appendChild(el);
    });

    return svg;
  }

  const ADMIN_SECTIONS = [
    { id: "employees", icon: "users", tone: "green", label: "بيانات الموظفين", anchors: ["#resetBalancesToDefaultBtn", "#employeesTableBody"] },
    { id: "top-evals", icon: "trophy", tone: "gold", label: "التقييمات الممتازة", anchors: ["#topEvaluationsBody"] },
    { id: "add-employee", icon: "plus", tone: "green", label: "إضافة موظف جديد", anchors: ["#addEmployeeForm"] },
    { id: "edit-employee", icon: "edit", tone: "gold", label: "تعديل بيانات موظف", anchors: ["#editEmployeeForm"] },
    { id: "leaves", icon: "leaves", tone: "green", label: "الإجازات والأذونات", anchors: ["#addLeaveForm", "#leavesTableBody", "#openPermissionModalBtn"] },
    { id: "bonus", icon: "bonus", tone: "gold", label: "البونص", anchors: ["#bonusForm"] },
    { id: "alerts", icon: "bell", tone: "gold", label: "التنبيهات", anchors: ["#alertForm", "#notificationLog"] },
    { id: "settings", icon: "settings", tone: "green", label: "إعدادات الشركة", anchors: ["#totalDaysForm", "#companySettingsForm"] },
    { id: "directory", icon: "directory", tone: "green", label: "الموظفون الحاليون والمغادرون", anchors: ["#employees-directory"] }
  ];

  const EMPLOYEE_SECTIONS = [
    { id: "profile", icon: "profile", tone: "green", label: "بطاقة الموظف", anchors: ["#employee-card"] },
    { id: "summary", icon: "summary", tone: "gold", label: "ملخص البيانات", anchors: ["#summary-box"] },
    { id: "leave-request", icon: "edit", tone: "green", label: "طلب إجازة جديدة", anchors: ["#leave-request-box"] },
    { id: "leaves", icon: "leaves", tone: "green", label: "سجل الإجازات", anchors: ["#leaves-box"] },
    { id: "evaluations", icon: "star", tone: "gold", label: "تقييماتي الشهرية", anchors: ["#evaluations-box"] },
    { id: "alerts", icon: "bell", tone: "gold", label: "التنبيهات", anchors: ["#notifications-box"] }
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
    :root {
      --sb-green: #15803d;
      --sb-green-soft: #dcfce7;
      --sb-gold: #ca8a04;
      --sb-gold-soft: #fef9c3;
    }
    .sb-toggle {
      position: fixed;
      top: 14px;
      ${SIDE}: 14px;
      z-index: 1200;
      width: 44px;
      height: 44px;
      border: 1px solid rgba(21, 128, 61, 0.28);
      border-radius: 10px;
      background: var(--bg-surface, #ffffff);
      color: var(--sb-green);
      font-size: 21px;
      line-height: 1;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 2px 8px rgba(21, 128, 61, 0.16);
      transition: ${SIDE} 0.25s ease, background 0.2s ease, color 0.2s ease, transform 0.15s ease, box-shadow 0.2s ease;
    }
    .sb-toggle:hover {
      background: var(--sb-green-soft);
      color: var(--sb-green);
      transform: translateY(-1px);
      box-shadow: 0 4px 12px rgba(202, 138, 4, 0.22);
    }
    .sb-toggle:active {
      transform: translateY(0);
    }
    .sb-toggle.is-open {
      ${SIDE}: min(${DRAWER_WIDTH + 14}px, calc(85vw + 10px));
      background: var(--sb-gold-soft);
      color: var(--sb-gold);
      border-color: rgba(202, 138, 4, 0.45);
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
      border-${SIDE === "right" ? "left" : "right"}: 3px solid var(--sb-gold);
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
      margin-bottom: 8px;
      border-bottom: 1px solid rgba(202, 138, 4, 0.25);
      font-weight: 700;
      color: var(--sb-green);
    }
    .sb-close {
      border: none;
      background: transparent;
      font-size: 20px;
      cursor: pointer;
      color: var(--sb-gold);
    }
    .sb-link {
      display: flex;
      align-items: center;
      gap: 10px;
      width: 100%;
      padding: 11px 12px;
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
      transition: background 0.18s ease, color 0.18s ease;
    }
    .sb-link:hover {
      background: var(--sb-green-soft);
      color: var(--sb-green);
    }
    .sb-link.active {
      background: var(--sb-gold-soft);
      color: #854d0e;
      box-shadow: inset -3px 0 0 var(--sb-gold);
    }
    .sb-icon {
      width: 28px;
      height: 28px;
      border-radius: 8px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .sb-icon--green {
      background: var(--sb-green-soft);
      color: var(--sb-green);
    }
    .sb-icon--gold {
      background: var(--sb-gold-soft);
      color: var(--sb-gold);
    }
    body.has-admin-sidebar {
      padding-top: 56px;
    }

    body:not(.employee-page) main.container > .card:not(.page-header-card),
    body:not(.employee-page) main.container > section.card {
      position: relative;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-top: 4px solid var(--sb-green);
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
      background: linear-gradient(90deg, var(--sb-green), var(--sb-gold));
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
    icon.className = `sb-icon sb-icon--${section.tone === "gold" ? "gold" : "green"}`;
    icon.appendChild(createIconSvg(section.icon));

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
