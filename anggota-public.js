/**
 * ANGGOTA OSIS - Public Registration Module
 * OSIS SMU DuMay
 *
 * Form pendaftaran anggota OSIS dengan 2 opsi:
 *   1. Email + Password → avatar inisial (bulat, berwarna, ada inisial nama)
 *   2. Google Gmail → foto profil dari akun Google
 *
 * Form WAJIB diisi lengkap sebelum bisa submit.
 * Data disimpan di Realtime Database path: anggota_osis/{uid}
 *
 * Dipakai di index.html (dipanggil saat menu "Anggota OSIS" diklik)
 */

import { auth, db } from "./firebase.js";

import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js";

import {
  ref,
  set,
  get
} from "https://www.gstatic.com/firebasejs/12.19.0/firebase-database.js";

const googleProvider = new GoogleAuthProvider();

// === ELEMEN DOM ===
const btnAnggota    = document.getElementById("btn-anggota-osis");
const modal         = document.getElementById("modal-anggota");
const btnClose      = document.getElementById("close-modal-anggota");

// Tabs
const tabs         = document.querySelectorAll(".anggota-tab");
const panelEmail   = document.getElementById("panel-email-anggota");
const panelGoogle  = document.getElementById("panel-google-anggota");
const panelLogin   = document.getElementById("panel-login-anggota");

// Email form (registration)
const formEmail    = document.getElementById("form-anggota-email");
const emailInput   = document.getElementById("anggota-email");
const pwdInput     = document.getElementById("anggota-password");
const pwd2Input    = document.getElementById("anggota-password2");
const btnSubmitE   = document.getElementById("btn-submit-email-anggota");

// Login form (for existing users)
const formLogin    = document.getElementById("form-anggota-login");
const loginEmail   = document.getElementById("login-email-anggota");
const loginPwd     = document.getElementById("login-password-anggota");
const btnSubmitL   = document.getElementById("btn-submit-login-anggota");

// Google
const btnGoogle    = document.getElementById("btn-google-signin-anggota");
const googleInfo   = document.getElementById("google-user-info-anggota");
const googleAvatar = document.getElementById("google-avatar-anggota");
const googleName   = document.getElementById("google-name-anggota");
const googleEmail  = document.getElementById("google-email-anggota");
const osisFieldsG  = document.getElementById("osis-fields-google");
const btnSubmitG   = document.getElementById("btn-submit-google-anggota");

// Progress
const progressFill = document.getElementById("progress-fill-anggota");
const progressText = document.getElementById("progress-text-anggota");

// User display
const userDisplay  = document.getElementById("user-display-anggota");

// === DEFINISI FIELD OSIS ===
const OSIS_FIELDS = [
  { name: 'namaLengkap', label: 'Nama Lengkap', type: 'text', placeholder: 'Budi Santoso', required: true, full: true },
  { name: 'nis',         label: 'NIS',          type: 'text', placeholder: '2024001',      required: true },
  { name: 'kelas',       label: 'Kelas',        type: 'text', placeholder: 'XII IPA 1',    required: true },
  { name: 'jabatan',     label: 'Jabatan',      type: 'select', required: true,
    options: ['Ketua', 'Wakil Ketua', 'Sekretaris', 'Bendahara', 'Ketua Bidang', 'Anggota', 'Lainnya'] },
  { name: 'bidang',      label: 'Bidang / Divisi', type: 'select', required: true,
    options: ['Ketua OSIS', 'Wakil Ketua OSIS', 'Sekretaris', 'Bendahara',
              'Humas', 'Kominfo', 'Olahraga', 'Seni Budaya', 'Keagamaan',
              'Kewirausahaan', 'Kedisiplinan', 'Belajar', 'Lingkungan', 'Lainnya'] },
  { name: 'wa',          label: 'Nomor WhatsApp', type: 'tel', placeholder: '08xxxxxxxxxx', required: true },
  { name: 'tahunAjaran', label: 'Tahun Ajaran',   type: 'text', placeholder: '2026/2027',   required: true },
  { name: 'gender',      label: 'Jenis Kelamin',  type: 'radio', required: true, options: ['L', 'P'] },
  { name: 'tglLahir',    label: 'Tanggal Lahir',  type: 'date', required: false },
  { name: 'hobi',        label: 'Hobi / Minat',   type: 'text', placeholder: 'fotografi, futsal, mc', required: false },
  { name: 'motivasi',    label: 'Motivasi Bergabung', type: 'textarea', required: false, full: true }
];

// === AMANKAN TEKS HTML ===
function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

// === AVATAR INISIAL (untuk email/password) ===
const AVATAR_COLORS = [
  '#FF6B6B', '#4ECDC4', '#45B7D1', '#FFA07A', '#98D8C8',
  '#F7DC6F', '#BB8FCE', '#85C1E9', '#F1948A', '#82E0AA',
  '#F8B739', '#5DADE2', '#AF7AC5', '#48C9B0', '#E67E22'
];

function hashString(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash);
  }
  return Math.abs(hash);
}

function getInitials(name) {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
}

function pickColor(name) {
  return AVATAR_COLORS[hashString(name) % AVATAR_COLORS.length];
}

// Generate PNG avatar inisial sebagai data URL
function generateInitialAvatar(name, size = 200) {
  return new Promise((resolve) => {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    // Background lingkaran berwarna
    ctx.fillStyle = pickColor(name);
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
    ctx.fill();

    // Inisial teks putih di tengah
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${size * 0.42}px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(getInitials(name), size / 2, size / 2 + size * 0.02);

    resolve(canvas.toDataURL('image/png'));
  });
}

// Upgrade URL foto Google ke 400px
function upgradeGooglePhotoUrl(url) {
  if (!url) return null;
  return url.replace(/=s\d+-c$/, '=s400-c').replace(/=s\d+-c-pg$/, '=s400-c');
}

// === RENDER FIELD OSIS ===
function renderOsisFields(containerId, prefilledData = {}) {
  const container = document.getElementById(containerId);
  if (!container) return;
  container.innerHTML = '';

  const halfFields = OSIS_FIELDS.filter(f => !f.full);
  const fullFields = OSIS_FIELDS.filter(f => f.full);

  for (let i = 0; i < halfFields.length; i += 2) {
    const pair = halfFields.slice(i, i + 2);
    const grid = document.createElement('div');
    grid.className = 'anggota-form-grid-2';

    pair.forEach(field => grid.appendChild(createFieldElement(field, prefilledData)));

    if (pair.length === 1) {
      grid.appendChild(document.createElement('div'));
    }
    container.appendChild(grid);
  }

  fullFields.forEach(field => {
    container.appendChild(createFieldElement(field, prefilledData));
  });
}

function createFieldElement(field, prefilledData) {
  const row = document.createElement('div');
  row.className = 'anggota-form-row';

  const label = document.createElement('label');
  label.setAttribute('for', `osis-${field.name}`);
  label.innerHTML = `${field.label} ${field.required ? '<span class="anggota-req">*</span>' : ''}`;
  row.appendChild(label);

  const prefilled = prefilledData[field.name];
  const isPrefilled = prefilled !== undefined && prefilled !== '';

  if (field.type === 'select') {
    const sel = document.createElement('select');
    sel.id = `osis-${field.name}`;
    sel.dataset.field = field.name;
    if (field.required) sel.required = true;
    if (isPrefilled) sel.disabled = true;

    const emptyOpt = document.createElement('option');
    emptyOpt.value = '';
    emptyOpt.textContent = '— Pilih —';
    sel.appendChild(emptyOpt);

    field.options.forEach(opt => {
      const o = document.createElement('option');
      o.value = opt;
      o.textContent = opt;
      if (isPrefilled && prefilled === opt) o.selected = true;
      sel.appendChild(o);
    });
    row.appendChild(sel);

  } else if (field.type === 'radio') {
    const grp = document.createElement('div');
    grp.className = 'anggota-radio-group';
    field.options.forEach(opt => {
      const lbl = document.createElement('label');
      const inp = document.createElement('input');
      inp.type = 'radio';
      inp.name = `osis-${field.name}`;
      inp.dataset.field = field.name;
      inp.value = opt;
      if (field.required) inp.required = true;
      if (isPrefilled && prefilled === opt) {
        inp.checked = true;
        inp.disabled = true;
      }
      lbl.appendChild(inp);
      lbl.appendChild(document.createTextNode(` ${opt === 'L' ? 'Laki-laki' : 'Perempuan'}`));
      grp.appendChild(lbl);
    });
    row.appendChild(grp);

  } else if (field.type === 'textarea') {
    const ta = document.createElement('textarea');
    ta.id = `osis-${field.name}`;
    ta.dataset.field = field.name;
    ta.rows = 3;
    ta.placeholder = field.placeholder || '';
    if (field.required) ta.required = true;
    if (isPrefilled) { ta.value = prefilled; ta.disabled = true; }
    row.appendChild(ta);

  } else {
    const inp = document.createElement('input');
    inp.type = field.type;
    inp.id = `osis-${field.name}`;
    inp.dataset.field = field.name;
    inp.placeholder = field.placeholder || '';
    if (field.required) inp.required = true;
    if (isPrefilled) { inp.value = prefilled; inp.disabled = true; }
    row.appendChild(inp);
  }

  if (field.required) {
    const err = document.createElement('div');
    err.className = 'anggota-field-error';
    err.dataset.for = `osis-${field.name}`;
    err.textContent = `${field.label} wajib diisi`;
    row.appendChild(err);
  }

  return row;
}

// === COLLECT FORM DATA ===
function collectOsisData(containerId) {
  const container = document.getElementById(containerId);
  if (!container) return {};
  const data = {};
  container.querySelectorAll('[data-field]').forEach(el => {
    if (el.type === 'radio') {
      if (el.checked) data[el.dataset.field] = el.value;
    } else {
      data[el.dataset.field] = el.value.trim();
    }
  });
  return data;
}

// === PROGRESS ===
function calculateProgress(containerId, extraFields = []) {
  const container = document.getElementById(containerId);
  if (!container) return { filled: 0, total: 1, percent: 0 };

  const required = OSIS_FIELDS.filter(f => f.required);
  let filled = 0;
  let total = required.length + extraFields.length;

  required.forEach(f => {
    const els = container.querySelectorAll(`[data-field="${f.name}"]`);
    let val = '';
    els.forEach(el => {
      if (el.type === 'radio' && el.checked) val = el.value;
      else if (el.type !== 'radio') val = el.value.trim();
    });
    if (val) filled++;
  });

  extraFields.forEach(({ id, validator }) => {
    const el = document.getElementById(id);
    if (el && validator(el.value)) filled++;
  });

  return { filled, total, percent: Math.round((filled / total) * 100) };
}

function updateProgress() {
  const activeTab = document.querySelector('.anggota-tab.active')?.dataset.tab;
  if (!activeTab) return;

  let result;
  if (activeTab === 'daftar') {
    result = calculateProgress('osis-fields-email-anggota', [
      { id: 'anggota-email',    validator: v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) },
      { id: 'anggota-password', validator: v => v.length >= 8 },
      { id: 'anggota-password2', validator: v => v === document.getElementById('anggota-password').value && v.length >= 8 }
    ]);
    if (btnSubmitE) btnSubmitE.disabled = result.percent < 100;
  } else if (activeTab === 'login') {
    // Login form: hanya butuh email valid + password tidak kosong
    const emailOK = loginEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(loginEmail.value);
    const pwdOK   = loginPwd && loginPwd.value.length > 0;
    const filled  = (emailOK ? 1 : 0) + (pwdOK ? 1 : 0);
    const total   = 2;
    const percent = Math.round((filled / total) * 100);
    result = { filled, total, percent };
    if (btnSubmitL) btnSubmitL.disabled = percent < 100;
  } else {
    result = calculateProgress('osis-fields-google-anggota');
    if (btnSubmitG) btnSubmitG.disabled = result.percent < 100;
  }

  if (progressFill) progressFill.style.width = result.percent + '%';
  if (progressText) progressText.textContent = `${result.percent}% lengkap (${result.filled}/${result.total})`;
}

// === TOAST (reuse jika ada, atau bikin sederhana) ===
function showToast(msg, type = '') {
  let toast = document.getElementById('toast-anggota');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'toast-anggota';
    toast.style.cssText = `
      position: fixed; bottom: 20px; left: 50%; transform: translateX(-50%);
      background: #333; color: #fff; padding: 12px 20px; border-radius: 8px;
      font-size: .9rem; z-index: 10000; opacity: 0;
      transition: opacity .25s, transform .25s; pointer-events: none; max-width: 90vw;
    `;
    document.body.appendChild(toast);
  }
  toast.textContent = msg;
  toast.style.background = type === 'success' ? '#28a745' : (type === 'error' ? '#d32f2f' : '#333');
  toast.style.opacity = '1';
  toast.style.transform = 'translateX(-50%) translateY(-4px)';
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(-50%)';
  }, 3000);
}

// === MODAL CONTROL ===
function openModal() {
  if (auth.currentUser) {
    // User sudah login → langsung ke halaman profil, jangan buka modal
    window.location.href = 'profil-anggota.html';
    return;
  }
  if (modal) {
    modal.style.display = 'flex';
    document.body.style.overflow = 'hidden';
    updateProgress();
  }
}

function closeModal() {
  if (modal) {
    modal.style.display = 'none';
    document.body.style.overflow = '';
  }
}

if (btnAnggota) {
  btnAnggota.addEventListener('click', (e) => {
    e.preventDefault();
    if (auth.currentUser) {
      // Sudah login → arahkan ke halaman profil anggota
      window.location.href = 'profil-anggota.html';
    } else {
      // Belum login → buka modal form pendaftaran
      openModal();
    }
  });
}

// === Tampilkan badge "✓ Anggota" di menu card kalau sudah login ===
function updateMenuBadge(loggedIn) {
  if (!btnAnggota) return;
  let badge = btnAnggota.querySelector('.anggota-menu-badge');
  if (loggedIn) {
    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'anggota-menu-badge';
      badge.textContent = '✓ Anggota';
      btnAnggota.appendChild(badge);
    }
    btnAnggota.classList.add('logged-in');
  } else {
    if (badge) badge.remove();
    btnAnggota.classList.remove('logged-in');
  }
}

if (btnClose) btnClose.addEventListener('click', closeModal);
if (modal) {
  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && modal && modal.style.display === 'flex') closeModal();
});

// === TAB SWITCHING ===
tabs.forEach(tab => {
  tab.addEventListener('click', () => {
    tabs.forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    const target = tab.dataset.tab;
    if (panelEmail)  panelEmail.style.display  = target === 'daftar'  ? 'block' : 'none';
    if (panelLogin)  panelLogin.style.display  = target === 'login'   ? 'block' : 'none';
    if (panelGoogle) panelGoogle.style.display = target === 'google'  ? 'block' : 'none';
    updateProgress();
  });
});

// === INIT FORM OSIS EMAIL ===
renderOsisFields('osis-fields-email-anggota', {});

// === VALIDASI REAL-TIME ===
function validateEmail() {
  if (!emailInput) return false;
  const v = emailInput.value;
  const ok = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
  const err = document.querySelector('[data-for="anggota-email"]');
  if (v && !ok) { err?.classList.add('show'); emailInput.classList.add('error'); }
  else { err?.classList.remove('show'); emailInput.classList.remove('error'); }
  return ok;
}

function validatePassword() {
  if (!pwdInput) return false;
  const ok = pwdInput.value.length >= 8;
  const err = document.querySelector('[data-for="anggota-password"]');
  if (pwdInput.value && !ok) { err?.classList.add('show'); pwdInput.classList.add('error'); }
  else { err?.classList.remove('show'); pwdInput.classList.remove('error'); }
  return ok;
}

function validatePassword2() {
  if (!pwd2Input) return false;
  const ok = pwd2Input.value === pwdInput.value && pwd2Input.value.length >= 8;
  const err = document.querySelector('[data-for="anggota-password2"]');
  if (pwd2Input.value && !ok) { err?.classList.add('show'); pwd2Input.classList.add('error'); }
  else { err?.classList.remove('show'); pwd2Input.classList.remove('error'); }
  return ok;
}

if (emailInput)  emailInput.addEventListener('input', () => { validateEmail(); updateProgress(); });
if (pwdInput)    pwdInput.addEventListener('input',  () => { validatePassword(); validatePassword2(); updateProgress(); });
if (pwd2Input)   pwd2Input.addEventListener('input', () => { validatePassword2(); updateProgress(); });

// Login form: listen input buat update progress
if (loginEmail) loginEmail.addEventListener('input', () => { updateProgress(); });
if (loginPwd)   loginPwd.addEventListener('input',   () => { updateProgress(); });

// Delegate: listen ke semua input field OSIS
document.addEventListener('input', (e) => {
  if (e.target.dataset && e.target.dataset.field) updateProgress();
  if (e.target.name && e.target.name.startsWith('osis-')) updateProgress();
});
document.addEventListener('change', (e) => {
  if (e.target.dataset && e.target.dataset.field) updateProgress();
});

// === SUBMIT: Email/Password ===
if (formEmail) {
  formEmail.addEventListener('submit', async (e) => {
    e.preventDefault();

    if (!validateEmail() || !validatePassword() || !validatePassword2()) {
      showToast('Periksa kembali field email/password', 'error');
      return;
    }

    const email = emailInput.value.trim();
    const password = pwdInput.value;
    const osisData = collectOsisData('osis-fields-email-anggota');

    const missing = OSIS_FIELDS.filter(f => f.required && !osisData[f.name]);
    if (missing.length > 0) {
      showToast(`Field wajib belum terisi: ${missing.map(m => m.label).join(', ')}`, 'error');
      return;
    }

    if (btnSubmitE) {
      btnSubmitE.disabled = true;
      btnSubmitE.textContent = 'Memproses...';
    }

    try {
      // 1. Buat akun Firebase Auth
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      const user = cred.user;

      // 2. Generate avatar inisial dari nama
      const photoURL = await generateInitialAvatar(osisData.namaLengkap, 200);

      // 3. Simpan data anggota ke Realtime DB
      await set(ref(db, 'anggota_osis/' + user.uid), {
        uid: user.uid,
        email: user.email,
        authMethod: 'email',
        photoURL,
        ...osisData,
        createdAt: new Date().toISOString()
      });

      showToast('Pendaftaran berhasil! Selamat datang di OSIS.', 'success');
      closeModal();
      formEmail.reset();
    } catch (err) {
      console.error(err);
      let msg = 'Gagal mendaftar';
      if (err.code === 'auth/email-already-in-use') msg = 'Email sudah terdaftar. Silakan login.';
      else if (err.code === 'auth/invalid-email')   msg = 'Format email tidak valid.';
      else if (err.code === 'auth/weak-password')   msg = 'Password terlalu lemah (min. 8 karakter).';
      else if (err.code === 'auth/operation-not-allowed') msg = 'Email/Password auth belum di-enable di Firebase Console.';
      showToast(msg, 'error');
    } finally {
      if (btnSubmitE) {
        btnSubmitE.disabled = false;
        btnSubmitE.textContent = 'Daftar Sekarang';
      }
      updateProgress();
    }
  });
}

// === SUBMIT: Login (existing user) ===
if (formLogin) {
  formLogin.addEventListener('submit', async (e) => {
    e.preventDefault();

    const email = loginEmail.value.trim();
    const password = loginPwd.value;

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      showToast('Format email tidak valid', 'error');
      loginEmail.focus();
      return;
    }
    if (!password) {
      showToast('Password wajib diisi', 'error');
      loginPwd.focus();
      return;
    }

    if (btnSubmitL) {
      btnSubmitL.disabled = true;
      btnSubmitL.textContent = 'Memproses...';
    }

    try {
      await signInWithEmailAndPassword(auth, email, password);
      showToast('Login berhasil! Selamat datang kembali.', 'success');
      closeModal();
      formLogin.reset();
    } catch (err) {
      console.error(err);
      let msg = 'Gagal login';
      if (err.code === 'auth/invalid-credential' || err.code === 'auth/wrong-password' || err.code === 'auth/user-not-found') {
        msg = 'Email atau password salah. Coba lagi.';
      } else if (err.code === 'auth/invalid-email') {
        msg = 'Format email tidak valid.';
      } else if (err.code === 'auth/too-many-requests') {
        msg = 'Terlalu banyak percobaan login gagal. Coba lagi nanti.';
      } else if (err.code === 'auth/user-disabled') {
        msg = 'Akun ini dinonaktifkan. Hubungi admin.';
      }
      showToast(msg, 'error');
    } finally {
      if (btnSubmitL) {
        btnSubmitL.disabled = false;
        btnSubmitL.textContent = 'Masuk';
      }
      updateProgress();
    }
  });
}

// === GOOGLE SIGN-IN ===
if (btnGoogle) {
  btnGoogle.addEventListener('click', async () => {
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const user = result.user;

      // Tampilkan info user Google
      if (googleAvatar) googleAvatar.src = upgradeGooglePhotoUrl(user.photoURL) || '';
      if (googleName)   googleName.textContent   = user.displayName || '(tanpa nama)';
      if (googleEmail)  googleEmail.textContent  = user.email;
      if (googleInfo)   googleInfo.style.display = 'block';

      // Cek apakah sudah pernah daftar
      const existing = await get(ref(db, 'anggota_osis/' + user.uid));
      if (existing.exists()) {
        showToast('Selamat datang kembali, ' + (existing.val().namaLengkap || user.displayName), 'success');
        closeModal();
        return;
      }

      // Pre-fill namaLengkap dari Google, render form OSIS sisanya
      const prefilled = { namaLengkap: user.displayName || '' };
      renderOsisFields('osis-fields-google-anggota', prefilled);
      if (osisFieldsG) osisFieldsG.style.display = 'block';
      if (btnSubmitG)  btnSubmitG.style.display  = 'block';
      showToast('Hampir selesai! Lengkapi data OSIS Anda.', 'success');
      updateProgress();
    } catch (err) {
      console.error(err);
      if (err.code === 'auth/popup-closed-by-user') {
        showToast('Popup Google ditutup sebelum selesai', 'error');
      } else if (err.code === 'auth/cancelled-popup-request') {
        // ignore
      } else if (err.code === 'auth/operation-not-allowed') {
        showToast('Google Sign-In belum di-enable di Firebase Console.', 'error');
      } else if (err.code === 'auth/unauthorized-domain') {
        showToast('Domain belum di-authorize. Buka Firebase Console → Authentication → Settings → Authorized domains → tambah: ' + window.location.hostname, 'error');
        // Tampilkan pesan lebih detail di console
        console.error('=== CARA FIX auth/unauthorized-domain ===');
        console.error('1. Buka https://console.firebase.google.com → project osis-smu-dumay');
        console.error('2. Authentication → Settings → Authorized domains');
        console.error('3. Klik "Add domain" → tambah: ' + window.location.hostname);
        console.error('4. Tunggu 1-2 menit, lalu coba lagi');
      } else {
        showToast('Gagal login dengan Google: ' + err.message, 'error');
      }
    }
  });
}

// === SUBMIT: Simpan data OSIS untuk user Google ===
if (btnSubmitG) {
  btnSubmitG.addEventListener('click', async () => {
    const user = auth.currentUser;
    if (!user) {
      showToast('Sesi Google tidak ditemukan, silakan login ulang', 'error');
      return;
    }

    const osisData = collectOsisData('osis-fields-google-anggota');
    const missing = OSIS_FIELDS.filter(f => f.required && !osisData[f.name]);
    if (missing.length > 0) {
      showToast(`Field wajib belum terisi: ${missing.map(m => m.label).join(', ')}`, 'error');
      return;
    }

    btnSubmitG.disabled = true;
    btnSubmitG.textContent = 'Menyimpan...';

    try {
      const photoURL = upgradeGooglePhotoUrl(user.photoURL) || await generateInitialAvatar(osisData.namaLengkap, 200);

      await set(ref(db, 'anggota_osis/' + user.uid), {
        uid: user.uid,
        email: user.email,
        authMethod: 'google',
        photoURL,
        ...osisData,
        createdAt: new Date().toISOString()
      });

      showToast('Data anggota tersimpan! Selamat datang di OSIS.', 'success');
      closeModal();
    } catch (err) {
      console.error(err);
      showToast('Gagal menyimpan data: ' + err.message, 'error');
    } finally {
      btnSubmitG.disabled = false;
      btnSubmitG.textContent = 'Simpan Data Anggota';
      updateProgress();
    }
  });
}

// === RENDER USER CARD (jika sudah login) ===
function renderUserCard(user, memberData) {
  if (!userDisplay) return;

  const photoURL = memberData?.photoURL || user.photoURL || '';
  const nama = memberData?.namaLengkap || user.displayName || 'Anggota';
  const jabatan = memberData?.jabatan || '—';
  const bidang  = memberData?.bidang  || '—';
  const kelas   = memberData?.kelas   || '—';

  // Fallback avatar SVG (dipakai kalau photoURL gagal load)
  const fallbackAvatar = 'data:image/svg+xml;utf8,' + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
      <circle cx="50" cy="50" r="50" fill="${pickColor(nama)}"/>
      <text x="50" y="58" font-size="40" fill="white" text-anchor="middle"
            font-family="sans-serif" font-weight="bold">${getInitials(nama)}</text>
    </svg>`
  );

  userDisplay.innerHTML = `
    <div class="anggota-user-card">
      <img src="${photoURL || fallbackAvatar}" alt="Avatar" class="anggota-user-avatar"
           onerror="this.onerror=null; this.src='${fallbackAvatar}'">
      <div class="anggota-user-info">
        <h3>${escapeHtml(nama)}</h3>
        <p>${escapeHtml(user.email)}</p>
        <p>Kelas: ${escapeHtml(kelas)} · Bidang: ${escapeHtml(bidang)}</p>
        <span class="anggota-user-badge">${escapeHtml(jabatan)}</span>
        <button class="anggota-btn-logout" id="btn-logout-anggota">Keluar</button>
      </div>
    </div>
  `;

  const btnLogout = document.getElementById('btn-logout-anggota');
  if (btnLogout) {
    btnLogout.addEventListener('click', async () => {
      await signOut(auth);
      showToast('Anda telah keluar', 'success');
    });
  }
}

// === AUTH STATE LISTENER ===
onAuthStateChanged(auth, async (user) => {
  if (user) {
    // Update badge menu card → user sudah login
    updateMenuBadge(true);
    try {
      const snap = await get(ref(db, 'anggota_osis/' + user.uid));
      renderUserCard(user, snap.exists() ? snap.val() : null);
    } catch (err) {
      console.error('Gagal ambil data anggota:', err);
      renderUserCard(user, null);
    }
  } else {
    // Hilangkan badge → user belum login
    updateMenuBadge(false);
    if (userDisplay) userDisplay.innerHTML = '';
  }
});
