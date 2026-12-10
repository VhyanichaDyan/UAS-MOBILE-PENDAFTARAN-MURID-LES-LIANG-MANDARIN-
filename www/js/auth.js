// Wrapper kompatibilitas Auth -> terhubung ke firebase-config.js
async function doRegister() {
  const nama = document.getElementById('nama').value.trim();
  const email = document.getElementById('email').value.trim();
  const pass = document.getElementById('pass').value;
  if (!nama || !email || !pass) {
    alert('Lengkapi data!');
    return;
  }
  try {
    await daftarUserAuth({ nama, email, password: pass, role: 'murid' });
    alert('Registrasi berhasil!');
    window.location.href = 'login.html';
  } catch (err) {
    alert('Error: ' + formatAuthError(err));
  }
}

async function doLogin(role) {
  const email = document.getElementById('email').value.trim();
  const pass = document.getElementById('pass').value;
  if (!email || !pass) {
    alert('Masukkan email & password!');
    return;
  }
  try {
    const expectedRole = (role === 'admin' || role === 'pengajar') ? 'pengajar' : 'murid';
    await loginUserAuth({ email, password: pass, expectedRole });
    if (expectedRole === 'pengajar') window.location.href = 'admin/dashboard.html';
    else window.location.href = 'murid/dashboard.html';
  } catch (err) {
    alert('Login gagal: ' + formatAuthError(err));
  }
}
