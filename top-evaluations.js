// =====================================================
// top-evaluations.js
// جدول التقييمات الممتازة (A+ / A) في صفحة المدير
// بيقرأ من monthly_evaluations ويربطها بأسماء الموظفين
// =====================================================
(function () {
  const client = typeof supabaseClient !== "undefined" ? supabaseClient : window.supabaseClient;
  const MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
    "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

  const body = document.getElementById("topEvaluationsBody");
  const gradeSel = document.getElementById("topEvalGrade");
  const yearSel = document.getElementById("topEvalYear");
  const refreshBtn = document.getElementById("topEvalRefreshBtn");
  if (!client || !body || !gradeSel || !yearSel) return;

  // توحيد الشكل: حروف كبيرة، علامة + عادية، من غير مسافات
  const norm = (v) => String(v || "").trim().toUpperCase()
    .replace(/＋/g, "+").replace(/\s+/g, "");

  function cell(text) {
    const td = document.createElement("td");
    td.textContent = text;
    return td;
  }

  function gradeBadge(grade) {
    const span = document.createElement("span");
    span.className = "grade-badge";
    span.textContent = grade;
    span.style.cssText = "background:#dcfce7;color:#166534;";
    return span;
  }

  function setMessage(text) {
    body.replaceChildren();
    const tr = document.createElement("tr");
    const td = cell(text);
    td.colSpan = 5;
    tr.appendChild(td);
    body.appendChild(tr);
  }

  function fillYears() {
    if (yearSel.options.length) return;
    const now = new Date().getFullYear();
    for (let y = now; y >= now - 3; y--) {
      const opt = document.createElement("option");
      opt.value = String(y);
      opt.textContent = String(y);
      yearSel.appendChild(opt);
    }
  }

  async function loadTopEvaluations() {
    fillYears();
    setMessage("جاري التحميل...");

    const year = Number(yearSel.value);
    const wanted = new Set(gradeSel.value.split(",").map(norm));

    const [evalRes, empRes] = await Promise.all([
      client.from("monthly_evaluations")
        .select("employee_id, year, month, evaluation, auto_bonus_amount")
        .eq("year", year)
        .order("month", { ascending: false }),
      client.from("employees").select("id, full_name, job_title")
    ]);

    if (evalRes.error || empRes.error) {
      console.error("Top evaluations error:", evalRes.error || empRes.error);
      setMessage("تعذر تحميل التقييمات");
      return;
    }

    const empById = new Map((empRes.data || []).map((e) => [String(e.id), e]));
    const rows = (evalRes.data || []).filter((r) => wanted.has(norm(r.evaluation)));

    const allRows = evalRes.data || [];
    console.info("[top-evaluations] year=" + year + " fetched=" + allRows.length + " matched=" + rows.length,
      "values:", [...new Set(allRows.map((r) => String(r.evaluation)))]);

    if (rows.length === 0) {
      if (allRows.length === 0) {
        setMessage("لا توجد أي تقييمات محفوظة لسنة " + year + " في قاعدة البيانات. اضغط «حفظ» في بيانات الموظفين، ولو فضل فاضي تأكد من صلاحيات القراءة (RLS) على جدول monthly_evaluations.");
      } else {
        const seen = [...new Set(allRows.map((r) => String(r.evaluation || "").trim()).filter(Boolean))].join("، ");
        setMessage("لا توجد تقييمات ممتازة مسجلة في هذه السنة (التقييمات الموجودة: " + (seen || "فارغة") + ")");
      }
      return;
    }

    body.replaceChildren();
    rows.forEach((r) => {
      const emp = empById.get(String(r.employee_id)) || {};
      const tr = document.createElement("tr");
      tr.appendChild(cell(emp.full_name || "-"));
      tr.appendChild(cell(emp.job_title || "-"));
      tr.appendChild(cell((MONTHS[r.month - 1] || "شهر " + r.month) + " " + r.year));

      const gradeTd = document.createElement("td");
      gradeTd.appendChild(gradeBadge(String(r.evaluation).trim()));
      tr.appendChild(gradeTd);

      const bonus = Number(r.auto_bonus_amount) || 0;
      tr.appendChild(cell(bonus > 0 ? bonus.toFixed(2) + " جنيه" : "-"));
      body.appendChild(tr);
    });
  }

  gradeSel.addEventListener("change", loadTopEvaluations);
  yearSel.addEventListener("change", loadTopEvaluations);
  refreshBtn.addEventListener("click", loadTopEvaluations);

  // بعد زرار «حفظ» التقييمات نحدّث الجدول تلقائيًا
  const saveBtn = document.getElementById("saveEvaluationsBtn");
  if (saveBtn) {
    new MutationObserver(() => {
      if (!saveBtn.disabled) loadTopEvaluations();
    }).observe(saveBtn, { attributes: true, attributeFilter: ["disabled"] });
  }

  document.addEventListener("DOMContentLoaded", loadTopEvaluations);
  if (document.readyState !== "loading") loadTopEvaluations();
})();