const loginForm = document.getElementById('loginForm');
const loginError = document.getElementById('loginError');
const loginBtn = document.getElementById('loginBtn');

const loginMessages = {
  ar: {
    inactiveAccount: 'الحساب غير نشط وتم إيقاف الدخول',
    notLinked: 'الحساب غير مربوط بجدول الموظفين',
    invalidCredentials: 'البريد الإلكتروني أو كلمة المرور غير صحيحة'
  },
  en: {
    inactiveAccount: 'Account is inactive and sign-in has been disabled',
    notLinked: 'Account is not linked to the employees table',
    invalidCredentials: 'Invalid email or password'
  }
};

let currentLoginLang = localStorage.getItem('hrhub_lang') === 'en' ? 'en' : 'ar';
let lastErrorKey = null;

function getMsg(key) {
  const dict = loginMessages[currentLoginLang] || loginMessages.ar;
  return dict[key] || loginMessages.ar[key] || '';
}

function showError(msgOrKey, isKey = false) {
  if (isKey) {
    lastErrorKey = msgOrKey;
    loginError.textContent = getMsg(msgOrKey);
  } else {
    lastErrorKey = null;
    loginError.textContent = msgOrKey;
  }
  loginError.style.display = 'block';
}

window.addEventListener('hrhub:langchange', (event) => {
  const nextLang = event?.detail?.lang;
  currentLoginLang = nextLang === 'en' ? 'en' : 'ar';
  if (lastErrorKey && loginError.style.display !== 'none') {
    loginError.textContent = getMsg(lastErrorKey);
  }
});

async function redirectByRole(user) {
  let { data, error } = await supabaseClient
    .from('employees')
    .select('role, employment_status')
    .eq('auth_id', user.id)
    .maybeSingle();

  if (!data && !error) {
    const { data: byEmail, error: emailError } = await supabaseClient
      .from('employees')
      .select('role, employment_status')
      .ilike('email', user.email || '')
      .maybeSingle();

    if (emailError) {
      error = emailError;
    } else if (byEmail) {
      if ((byEmail.employment_status || 'active') !== 'active') {
        await supabaseClient.auth.signOut();
        showError('inactiveAccount', true);
        return;
      }

      const { data: rpcData, error: rpcError } = await supabaseClient
        .rpc('link_employee_by_email');

      if (!rpcError && Array.isArray(rpcData) && rpcData.length > 0) {
        data = rpcData[0];
      } else if (rpcError) {
        error = rpcError;
      }
    }
  }

  if (error || !data) {
    console.error('Link/Role error:', error);
    await supabaseClient.auth.signOut();
    showError('notLinked', true);
    return;
  }

  if (data.employment_status && data.employment_status !== 'active') {
    await supabaseClient.auth.signOut();
    showError('inactiveAccount', true);
    return;
  }

  window.location.href = data.role === 'admin' ? 'admin.html' : 'employee.html';
}

// لو المستخدم مسجل دخول بالفعل
(async () => {
  const { data } = await supabaseClient.auth.getSession();
  if (data.session) await redirectByRole(data.session.user);
})();

loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  lastErrorKey = null;
  loginError.style.display = 'none';
  loginBtn.disabled = true;

  const email = document.getElementById('email').value.trim();
  const password = document.getElementById('password').value;

  const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });

  if (error) {
    showError('invalidCredentials', true);
    loginBtn.disabled = false;
    return;
  }

  await redirectByRole(data.user);
  loginBtn.disabled = false;
});