// ترجمة صفحتي المدير والموظف حسب زرار اللغة في صفحة الدخول (hrhub_lang).
// بيترجم المعروض على الشاشة بس؛ قاعدة البيانات والإشعارات المحفوظة بتفضل زي ما هي.
(function () {
  const lang = localStorage.getItem("hrhub_lang") === "en" ? "en" : "ar";
  window.addEventListener("storage", (e) => { if (e.key === "hrhub_lang") location.reload(); });
  const root = document.documentElement;
  root.lang = lang;
  root.dir = lang === "en" ? "ltr" : "rtl";
  if (lang !== "en") return;

  const D = {};
  const add = (list) => list.trim().split("\n").forEach((line) => {
    const i = line.indexOf("|");
    D[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  });

  add(`
لوحة تحكم المدير|Admin Dashboard
إدارة الموظفين، الأرصدة، التقييمات الشهرية، البونص، الرواتب، وتصدير CSV / Excel|Manage employees, balances, monthly ratings, bonuses, salaries, and CSV / Excel export
تصدير Excel|Export Excel
تصدير بيانات الرواتب (CSV)|Export payroll (CSV)
تسجيل الخروج|Log out
إعدادات الشركة|Company settings
إعدادات موحدة يقرؤها الموقع وبرنامج C++، وحفظها لا يمسح أرصدة الموظفين الحالية.|Shared settings used by the site and the C++ program. Saving them does not clear current employee balances.
اسم الشركة|Company name
الرصيد السنوي الافتراضي للموظفين الجدد (أيام)|Default annual balance for new employees (days)
حد البونص بالنسبة المئوية من الرصيد المتبقي (%)|Bonus threshold, % of remaining balance
حد الإنذار بالنسبة المئوية من الاستهلاك (%)|Warning threshold, % of usage
ساعات الإذن لكل يوم إجازة (hours_per_leave_day)|Permission hours per leave day (hours_per_leave_day)
الحد الأقصى المسموح لساعات الإذن / التأخير|Maximum permission / late hours
قيمة بونص مرجعية افتراضية (جنيه)|Default reference bonus (EGP)
ربط التقديرات بمبالغ البونص (يحدده المدير)|Link grades to bonus amounts (set by admin)
أضف أي تقدير مثل A+ أو A أو B وحدد المبلغ الذي يحصل عليه الموظف عند هذا التقدير.|Add any grade such as A+, A or B and set the amount the employee gets for it.
+ إضافة تقدير ومبلغ|+ Add grade and amount
حفظ إعدادات الشركة|Save company settings
إضافة موظف جديد|Add new employee
يمكنك إدخال رصيد إجازات مخصص للموظف أو تركه فارغاً ليأخذ الرصيد السنوي الافتراضي للشركة.|Enter a custom leave balance, or leave it empty to use the company default.
الاسم الكامل|Full name
مثال: محمد أحمد|e.g. Mohamed Ahmed
البريد الإلكتروني|Email
الدور (Role)|Role
الوظيفة|Job title
مثال: محاسب|e.g. Accountant
الرصيد الكلي (اختياري - الافتراضي من الإعدادات)|Total balance (optional, default from settings)
افتراضي|Default
الراتب الأساسي|Base salary
ساعات الأذونات|Permission hours
نظام تقييم وبونص الموظف|Rating and bonus system
ربط التقييم بمبلغ تلقائي|Rating sets the amount automatically
تقييم فقط وبونص يدوي لاحقاً|Rating only, manual bonus later
إضافة موظف|Add employee
بيانات الموظفين، التقييم الشهري، والبونص|Employees, monthly rating and bonus
اختر الشهر لعرض وتعديل تقييمه وبونصه المضاف مباشرة، ثم اضغط «حفظ» لتطبيق التعديلات.|Choose a month to view and edit ratings and bonuses, then press “Save”.
شهر التقييم:|Rating month:
حفظ|Save
حذف كل بونص الشهر|Delete all bonuses this month
إرجاع أرصدة الموظفين للوضع الافتراضي|Reset balances to default
حذف طلبات الإجازة التجريبية|Delete test leave requests
الاسم|Name
الرصيد الكلي|Total balance
المستهلك|Used
المتبقي (قبل الأذونات)|Remaining (before permissions)
المتبقي (بعد الأذونات)|Remaining (after permissions)
خصم الشهر|Month deduction
الراتب الصافي|Net salary
نظام البونص|Bonus system
تقييم الشهر + البونص المضاف|Month rating + added bonus
الشارات (%)|Badges (%)
🏆 سجل التقييمات الممتازة|🏆 Top ratings record
كل موظف حصل على تقييم ممتاز في أي شهر يتسجل هنا تلقائيًا من التقييمات الشهرية.|Every employee with an excellent monthly rating is listed here automatically.
التقييم:|Rating:
A+ فقط|A+ only
A+ و A|A+ and A
السنة:|Year:
تحديث|Refresh
الموظف|Employee
الشهر|Month
التقييم|Rating
البونص التلقائي|Automatic bonus
جاري التحميل...|Loading...
تعديل بيانات موظف وإضافة أيام إجازة إضافية|Edit employee and add extra leave days
تعديل المرتب، الوظيفة، نظام البونص، أو إضافة أيام إجازة إضافية لموظف معين في أي وقت.|Change salary, job title or bonus system, or add extra leave days at any time.
تاريخ المرتب الجديد|New salary date
نظام التقييم والبونص|Rating and bonus system
إضافة أيام إجازة إضافية للموظف|Extra leave days to add
مثال: 2|e.g. 2
حفظ التعديل|Save changes
إضافة بونص لموظف|Add a bonus
اختار البونص يتنشر للموظف أو يتحجب عنه، وتقدر تغيّر ده في أي وقت. اكتب صفر لحذف بونص الشهر المختار.|Choose whether the employee can see the bonus; you can change this any time. Enter zero to delete that month's bonus.
مبلغ البونص|Bonus amount
شهر البونص|Bonus month
حالة البونص عند الموظف|Bonus visibility
محجوب عن الموظف|Hidden from employee
منشور للموظف|Visible to employee
حفظ البونص|Save bonus
إرسال تنبيه لموظف|Send an alert
نص التنبيه|Alert text
إرسال التنبيه|Send alert
تنبيه اجتماع|Meeting alert
حدد تاريخ ووقت الاجتماع، ثم أرسله لكل الموظفين أو اختر موظفين يدوياً.|Set the meeting date and time, then send to everyone or pick employees.
تاريخ الاجتماع|Meeting date
وقت الاجتماع|Meeting time
عنوان / ملاحظة الاجتماع (اختياري)|Meeting title / note (optional)
مثال: اجتماع الفريق الأسبوعي|e.g. Weekly team meeting
إرسال لكل الموظفين|Send to all employees
إرسال للمحددين|Send to selected
ابحث باسم الموظف...|Search by employee name...
تحديد الكل|Select all
سجل تنبيهات الموظفين|Employee alert log
زرار «حذف» بيمسح التنبيه من عندك ومن عند الموظف.|“Delete” removes the alert for both you and the employee.
اختر موظف لعرض تنبيهاته|Select an employee to view their alerts
تسجيل إجازة لموظف|Record employee leave
النوع|Type
تاريخ البداية|Start date
عدد الأيام|Number of days
تسجيل الطلب|Record request
طلبات الإجازات المعلقة|Pending leave requests
الفترة|Period
الحالة|Status
الإجراءات|Actions
+ تسجيل ساعات إذن / تأخير|+ Record permission / late hours
السبب|Reason
مثال: ظرف عائلي|e.g. Family matter
إلغاء|Cancel
حفظ الإجازة|Save leave
تسجيل ساعات إذن / تأخير|Record permission / late hours
عدد الساعات المضافة|Hours to add
حفظ الساعات|Save hours
إدارة الموظفين|Manage employees
جاري تحميل الموظفين...|Loading employees...
لم يتم العثور على طلب إجازة قيد الانتظار لتحديثه|No pending leave request found
تم قبول الطلب وتحديث الرصيد بنجاح|Request approved and balance updated
تم رفض الطلب|Request rejected
مغادر|Left
اختر الموظف|Select employee
بيانات الموظفين|Employee data
التقييمات الممتازة|Top ratings
تعديل بيانات موظف|Edit employee
الإجازات والأذونات|Leaves and permissions
البونص|Bonus
التنبيهات|Alerts
الموظفون الحاليون والمغادرون|Current and former employees
بطاقة الموظف|Employee card
ملخص البيانات|Summary
طلب إجازة جديدة|New leave request
سجل الإجازات|Leave history
تقييماتي الشهرية|My monthly ratings
فتح قائمة الأقسام|Open sections menu
قائمة الأقسام|Sections menu
الأقسام|Sections
إغلاق|Close
عدد الموظفين في الجدول|Employees in table
إجمالي الرواتب الأساسية|Total base salaries
إجمالي الرواتب الصافية|Total net salaries
التقييمات الممتازة المسجلة|Top ratings recorded
بياناتك، رصيد إجازاتك، وراتبك|Your details, leave balance and salary
اسم الموظف|Employee name
الرصيد المتبقي (قبل الأذونات)|Remaining balance (before permissions)
الرصيد المتبقي (بعد الأذونات)|Remaining balance (after permissions)
ساعات الأذونات المسجلة|Recorded permission hours
صافي الراتب المتوقع|Expected net salary
حالة البونص|Bonus status
حالة السنة|Year status
جاري تحميل سجل الإجازات...|Loading leave history...
⭐ تقييماتي الشهرية|⭐ My monthly ratings
جاري تحميل التقييمات...|Loading ratings...
🔔 التنبيهات|🔔 Alerts
جاري تحميل التنبيهات...|Loading alerts...
أدخل بيانات الإجازة لإرسال الطلب للمدير ومراجعته في لوحة التحكم.|Enter the leave details to send your request to the admin.
النوع / السبب|Type / reason
إرسال طلب الإجازة|Send leave request
يرجى إدخال تاريخ بداية صحيح وعدد أيام لا يقل عن 1.|Please enter a valid start date and at least 1 day.
تعذر الوصول إلى عميل Supabase.|Could not reach the database.
جاري إرسال طلب الإجازة...|Sending leave request...
تم إرسال طلب الإجازة بنجاح وسيظهر عند المدير.|Leave request sent to the admin.
خطأ في الاتصال بقاعدة البيانات|Database connection error
يرجى تسجيل الدخول أولاً|Please log in first
لم يتم العثور على بيانات الموظف|Employee record not found
تعذر تحميل الإعدادات|Could not load settings
تعذر الحساب|Could not calculate
غير مؤهل للبونص حالياً|Not currently eligible for a bonus
تعذر تحميل سجل الإجازات|Could not load leave history
لا توجد إجازات مسجلة|No leaves recorded
حدث خطأ أثناء تحميل البيانات|Error loading data
لا توجد|None
طلبات قيد الانتظار:|Pending requests:
لا توجد تنبيهات|No alerts
تعذر تحميل التنبيهات|Could not load alerts
إخفاء التنبيه|Hide alert
تعليم كمقروء|Mark as read
✓ مقروء|✓ Read
تنبيهات حد الإجازات|Leave limit alerts
تنبيهات اخرى|Other alerts
تعذر إخفاء التنبيه|Could not hide the alert
جاري التحديث...|Updating...
تعذر تحديث حالة التنبيه|Could not update the alert
من فضلك اختر تاريخ البداية وتاريخ النهاية.|Please choose a start and end date.
تاريخ النهاية لازم يكون بعد أو يساوي تاريخ البداية.|The end date must be on or after the start date.
بيانات الموظف غير جاهزة، أعد تحميل الصفحة.|Employee data is not ready. Reload the page.
تم إرسال طلب الإجازة بنجاح وهو في انتظار موافقة المدير.|Leave request sent and awaiting approval.
تعذر تحميل التقييمات|Could not load ratings
لا توجد تقييمات مسجلة حتى الآن|No ratings recorded yet
البونص المضاف|Added bonus
`);

  const months = ["يناير","فبراير","مارس","أبريل","مايو","يونيو","يوليو","أغسطس","سبتمبر","أكتوبر","نوفمبر","ديسمبر"];
  ["January","February","March","April","May","June","July","August","September","October","November","December"]
    .forEach((en, i) => { D[months[i]] = en; });

  // نصوص فيها أرقام أو أسماء متغيرة
  const P = [
    [/^(-?[\d.]+) جنيه$/, "$1 EGP"],
    [/^(-?[\d.]+) يوم$/, "$1 days"],
    [/^(-?[\d.]+) يوم \((.*)\)$/, "$1 days ($2)"],
    [/^(-?[\d.]+) ساعة$/, "$1 hours"],
    [new RegExp(`^(${months.join("|")}) (\\d{4})$`), (m, month, year) => `${D[month]} ${year}`],
    [/^مؤهل للبونص - المتبقي: (.+?) يوم/, "Bonus eligible - remaining: $1 days"],
    [/^تجاوز الرصيد \((.+?) يوم\)/, "Balance exceeded ($1 days)"],
    [/^غير مؤهل للبونص حالياً/, "Not currently eligible for a bonus"],
    [/\| خصم الشهر: (.+?) جنيه/, "| Month deduction: $1 EGP"],
    [/\| البونص المضاف: (.+?) جنيه/, "| Added bonus: $1 EGP"],
    [/^الأيام المستخدمة فعلياً: (.+?) \((.+?)\) - المتبقي بعد احتساب الأذونات: (.+?) يوم$/, "Days actually used: $1 ($2) - remaining after permissions: $3 days"],
    [/^إجازات مقبولة \((\d+)\)$/, "Approved leaves ($1)"],
    [/^إجازات مرفوضة \((\d+)\)$/, "Rejected leaves ($1)"],
    [/^إجازة - (.+) - (.+) أيام$/, "Leave - $1 - $2 days"],
    [/^(.+) - (\d{4}-\d\d-\d\d|-) - (.+) أيام$/, "$1 - $2 - $3 days"],
    [/^تنبيه: تجاوزت رصيد الإجازات$/, "Warning: you exceeded your leave balance"],
    [/^تنبيه: وصلت نسبة استهلاكك إلى (.+?) \(حد التنبيه: (.+?)\) - المتبقي: (.+?) يوم$/, "Warning: you have used $1 (limit: $2) - remaining: $3 days"],
    [/^🔔 التنبيهات \((\d+) غير مقروء\)$/, "🔔 Alerts ($1 unread)"],
    [/^لا توجد أي تقييمات محفوظة لسنة (\d+).*$/, "No ratings saved for $1."],
    [/^لا توجد تقييمات ممتازة مسجلة في هذه السنة.*$/, "No excellent ratings recorded this year."],
    [/^حدث خطأ أثناء قبول الطلب: /, "Error approving the request: "],
    [/^حدث خطأ أثناء رفض الطلب: /, "Error rejecting the request: "],
    [/^حدث خطأ غير متوقع: /, "Unexpected error: "],
    [/^تعذر تسجيل الخروج: /, "Could not log out: "],
    [/^تعذر إرسال الطلب: /, "Could not send the request: "],
    [/^حصل خطأ أثناء إرسال الطلب: /, "Error sending the request: "]
  ];

  const arabic = /[\u0600-\u06FF]/;
  function translate(text) {
    const key = String(text).replace(/\s+/g, " ").trim();
    if (!arabic.test(key)) return text;
    if (D[key]) return String(text).replace(String(text).trim(), () => D[key]);
    let out = key;
    for (const [pattern, to] of P) out = out.replace(pattern, to);
    return out === key ? text : out;
  }

  const ATTRS = ["placeholder", "title", "aria-label"];
  function walk(node) {
    if (node.nodeType === 3) {
      const next = translate(node.nodeValue);
      if (next !== node.nodeValue) node.nodeValue = next;
      return;
    }
    if (node.nodeType !== 1 || /^(SCRIPT|STYLE|TEXTAREA)$/.test(node.tagName)) return;
    // القيمة اللي بتتبعت لقاعدة البيانات ماتتغيرش
    if (node.tagName === "OPTION" && !node.hasAttribute("value")) node.setAttribute("value", node.textContent);
    ATTRS.forEach((name) => {
      const value = node.getAttribute(name);
      if (value !== null && translate(value) !== value) node.setAttribute(name, translate(value));
    });
    node.childNodes.forEach(walk);
  }

  new MutationObserver((changes) => changes.forEach((change) => {
    if (change.type === "childList") change.addedNodes.forEach(walk);
    else walk(change.target);
  })).observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  walk(root);

  ["alert", "confirm"].forEach((name) => {
    const original = window[name].bind(window);
    window[name] = (message) => original(translate(message));
  });
})();