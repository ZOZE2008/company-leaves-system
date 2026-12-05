// =====================================================
// sidebar.js - منيو جانبي لصفحة المدير (admin.html)
// زرار ☰ بيفتح القائمة، وتدوس على قسم فيظهر القسم ده بس.
// كل الستايل جوه الملف ده، مش محتاج أي ملف CSS تاني.
// =====================================================
(function () {
  // غيّرها لـ "left" لو عايز المنيو على الشمال
  const SIDE = "right";

  const SECTIONS = [
    { id: "employees",     icon: "👥", label: "بيانات الموظفين",              anchors: ["#resetBalancesToDefaultBtn", "#employeesTableBody"] },
    { id: "add-employee",  icon: "➕", label: "إضافة موظف جديد",              anchors: ["#addEmployeeForm"] },
    { id: "edit-employee", icon: "✏️", label: "تعديل بيانات موظف",            anchors: ["#editEmployeeForm"] },
    { id: "leaves",        icon: "🏖️", label: "الإجازات والأذونات",           anchors: ["#addLeaveForm", "#leavesTableBody", "#openPermissionModalBtn"] },
    { id: "bonus",         icon: "💰", label: "البونص",                       anchors: ["#bonusForm"] },
    { id: "alerts",        icon: "🔔", label: "التنبيهات",                    anchors: ["#alertForm", "#notificationLog"] },
    { id: "settings",      icon: "⚙️", label: "إعدادات الشركة",               anchors: ["#totalDaysForm", "#companySettingsForm"] },
    { id: "directory",     icon: "🗂️", label: "الموظفون الحاليون والمغادرون", anchors: ["#employees-directory"] }
  ];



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

  // ---------- الستايل ----------
  const style = document.createElement("style");
  style.textContent = `
    .sb-toggle {
      position: fixed; top: 12px; ${SIDE}: 12px; z-index: 1100;
      width: 44px; height: 44px; border: 1px solid var(--border, #e2e8f0);
      border-radius: 10px; background: var(--bg-surface, #fff);
      color: var(--accent, #1e40af); font-size: 22px; line-height: 1;
      cursor: pointer; box-shadow: 0 2px 8px rgba(15, 23, 42, 0.12);
    }
    .sb-toggle:hover { background: var(--accent-soft, #eff6ff); }
    .sb-overlay {
      position: fixed; inset: 0; background: rgba(15, 23, 42, 0.45);
      z-index: 1050; display: none;
    }
    .sb-overlay.open { display: block; }
    .sb-drawer {
      position: fixed; top: 0; bottom: 0; ${SIDE}: 0; width: 280px; max-width: 85vw;
      background: var(--bg-surface, #fff); z-index: 1060; overflow-y: auto;
      padding: 16px 12px; box-shadow: 0 0 24px rgba(15, 23, 42, 0.2);
      transform: translateX(${SIDE === "right" ? "100%" : "-100%"});
      transition: transform 0.25s ease; visibility: hidden;
    }
    .sb-drawer.open { transform: translateX(0); visibility: visible; }
    .sb-head {
      display: flex; align-items: center; justify-content: space-between;
      padding: 4px 8px 14px; font-weight: 700; color: var(--accent, #1e40af);
    }
    .sb-close {
      border: none; background: transparent; font-size: 20px; cursor: pointer;
      color: var(--text-secondary, #475569);
    }
    .sb-link {
      display: flex; align-items: center; gap: 10px; width: 100%;
      padding: 12px; margin-bottom: 4px; border: none; border-radius: 8px;
      background: transparent; color: var(--text-secondary, #475569);
      font: inherit; font-size: 15px; font-weight: 600; text-align: start; cursor: pointer;
    }
    .sb-link:hover { background: var(--bg-subtle, #f8fafc); color: var(--text-primary, #0f172a); }
    .sb-link.active { background: var(--accent-soft, #eff6ff); color: var(--accent, #1e40af); }
    .sb-icon { width: 24px; text-align: center; }
    body.has-admin-sidebar { padding-top: 56px; }
  `;
  document.head.appendChild(style);

  // ---------- العناصر ----------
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

  function openDrawer() {
    drawer.classList.add("open");
    overlay.classList.add("open");
  }

  function closeDrawer() {
    drawer.classList.remove("open");
    overlay.classList.remove("open");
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

  // ---------- عرض قسم واحد (بـ style مباشر، من غير أي CSS خارجي) ----------
  function show(id, { updateHash = true } = {}) {
    const target = available.find((section) => section.id === id) || available[0];

    available.forEach((section) => {
      const active = section === target;
      section.blocks.forEach((block) => {
        block.style.display = active ? "" : "none";
      });
      section.button.classList.toggle("active", active);
    });

    if (updateHash) {
      try {
        history.replaceState(null, "", "#" + target.id);
      } catch (error) {
        // مش مشكلة
      }
    }
    window.scrollTo(0, 0);
  }

  show(location.hash.replace("#", ""), { updateHash: false });

  window.addEventListener("hashchange", () => {
    show(location.hash.replace("#", ""), { updateHash: false });
  });
})();