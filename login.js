const loginForm = document.getElementById('loginForm');
const loginError = document.getElementById('loginError');
const loginBtn = document.getElementById('loginBtn');

function showError(msg) {
  loginError.textContent = msg;
  loginError.style.display = 'block';
}

async function redirectByRole(user) {
  let { data, error } = await supabaseClient
    .from("employees")
    .select("role, employment_status")
    .eq("auth_id", user.id)
    .maybeSingle();

  if (!data && !error) {
    const { data: byEmail, error: emailError } = await supabaseClient
      .from("employees")
      .select("role, employment_status")
      .ilike("email", user.email || "")
      .maybeSingle();

    if (emailError) {
      error = emailError;
    } else if (byEmail) {
      if ((byEmail.employment_status || "active") !== "active") {
        await supabaseClient.auth.signOut();
        showError("الحساب غير نشط وتم إيقاف الدخول");
        return;
      }

      const { data: rpcData, error: rpcError } = await supabaseClient
        .rpc("link_employee_by_email");

      if (!rpcError && Array.isArray(rpcData) && rpcData.length > 0) {
        data = rpcData[0];
      } else if (rpcError) {
        error = rpcError;
      }
    }
  }

  if (error || !data) {
    console.error("Link/Role error:", error);
    await supabaseClient.auth.signOut();
    showError("الحساب غير مربوط بجدول الموظفين");
    return;
  }

  if (data.employment_status && data.employment_status !== "active") {
    await supabaseClient.auth.signOut();
    showError("الحساب غير نشط وتم إيقاف الدخول");
    return;
  }

  window.location.href = data.role === "admin" ? "admin.html" : "employee.html";
}

// لو المستخدم مسجل دخول بالفعل
(async () => {
  const { data } = await supabaseClient.auth.getSession();
  if (data.session) await redirectByRole(data.session.user);
})();

loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  loginError.style.display = 'none';
  loginBtn.disabled = true;

  const email = document.getElementById('email').value.trim();
  const password = document.getElementById('password').value;

  const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });

  if (error) {
    showError('البريد الإلكتروني أو كلمة المرور غير صحيحة');
    loginBtn.disabled = false;
    return;
  }

  await redirectByRole(data.user);
  loginBtn.disabled = false;
});