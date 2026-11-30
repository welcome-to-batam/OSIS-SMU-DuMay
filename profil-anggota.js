/**
 * PROFIL ANGGOTA - Logic
 * OSIS SMU DuMay
 *
 * Halaman profil untuk anggota yang sudah login.
 * - Load data anggota dari Realtime DB (anggota_osis/{uid})
 * - Edit foto profil (upload + compress via image-compressor.js)
 * - Edit field yang boleh diubah anggota (nama, WA, tglLahir, hobi, motivasi)
 * - Field read-only (admin-controlled): NIS, Kelas, Jabatan, Bidang, dst
 * - Logout
 *
 * Auth guard: redirect ke index.html kalau belum login
 */

import { auth, db } from "./firebase.js";

import {
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js";

import {
  ref,
  get,
  set
} from "https://www.gstatic.com/firebasejs/12.19.0/firebase-database.js";

import { compressImage } from "./image-compressor.js";

// === ELEMEN DOM ===
const loadingEl      = document.getElementById("profilLoading");
const notLoggedInEl  = document.getElementById("profilNotLoggedIn");
const containerEl    = document.getElementById("profilContainer");

// Profile card
const photoEl        = document.getElementById("profilPhoto");
const nameEl         = document.getElementById("profilName");
const emailEl        = document.getElementById("profilEmail");
const badgeJabatan   = document.getElementById("profilBadgeJabatan");
const badgeBidang    = document.getElementById("profilBadgeBidang");

// Edit form
const form           = document.getElementById("profilEditForm");
const photoInput     = document.getElementById("editPhotoInput");
const photoPreview   = document.getElementById("editPhotoPreview");
const btnRemovePhoto = document.getElementById("btnRemovePhoto");
const btnSave        = document.getElementById("btnSaveProfil");
const btnLogout      = document.getElementById("btnLogoutProfil");

// Editable fields
const editNama       = document.getElementById("editNama");
const editWA         = document.getElementById("editWA");
const editTglLahir   = document.getElementById("editTglLahir");
const editHobi       = document.getElementById("editHobi");
const editMotivasi   = document.getElementById("editMotivasi");

// Read-only fields
const roNIS          = document.getElementById("roNIS");
const roKelas        = document.getElementById("roKelas");
const roJabatan      = document.getElementById("roJabatan");
const roBidang       = document.getElementById("roBidang");
const roTahunAjaran  = document.getElementById("roTahunAjaran");
const roGender       = document.getElementById("roGender");
const roEmail        = document.getElementById("roEmail");

// === STATE ===
let currentUser      = null;
let memberData       = null;
let newPhotoBase64   = null;  // foto baru hasil kompres (data URL)
let photoChanged     = false; // flag: foto diubah atau tidak

// === AVATAR INISIAL FALLBACK (kalau photoURL tidak ada) ===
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

function generateInitialAvatarSVG(name) {
  const color = pickColor(name);
  const initials = getInitials(name);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
    <circle cx="50" cy="50" r="50" fill="${color}"/>
    <text x="50" y="58" font-size="40" fill="white" text-anchor="middle" font-family="sans-serif" font-weight="bold">${initials}</text>
  </svg>`;
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
}

// === TOAST ===
function showToast(msg, type = '') {
  let toast = document.getElementById('toast-profil');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'toast-profil';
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

// === RENDER PROFIL ===
function renderProfil(user, data) {
  // Loading selesai
  loadingEl.style.display = 'none';
  containerEl.style.display = 'block';

  // Profile card
  const nama = data?.namaLengkap || user.displayName || 'Anggota';
  const photoURL = data?.photoURL || user.photoURL || generateInitialAvatarSVG(nama);

  photoEl.src = photoURL;
  photoEl.onerror = function() {
    this.onerror = null;
    this.src = generateInitialAvatarSVG(nama);
  };
  nameEl.textContent = nama;
  emailEl.textContent = user.email || '—';
  badgeJabatan.textContent = data?.jabatan || 'Anggota';
  badgeBidang.textContent  = data?.bidang  || '—';

  // Edit form: editable fields
  editNama.value     = data?.namaLengkap || '';
  editWA.value       = data?.wa || '';
  editTglLahir.value = data?.tglLahir || '';
  editHobi.value     = data?.hobi || '';
  editMotivasi.value = data?.motivasi || '';

  // Edit form: read-only fields
  roNIS.value         = data?.nis || '—';
  roKelas.value       = data?.kelas || '—';
  roJabatan.value     = data?.jabatan || '—';
  roBidang.value      = data?.bidang || '—';
  roTahunAjaran.value = data?.tahunAjaran || '—';
  roGender.value      = data?.gender === 'L' ? 'Laki-laki' : (data?.gender === 'P' ? 'Perempuan' : '—');
  roEmail.value       = user.email || '—';

  // Photo preview (di form edit) = photoURL saat ini
  photoPreview.src = photoURL;
  photoPreview.onerror = function() {
    this.onerror = null;
    this.src = generateInitialAvatarSVG(nama);
  };

  // Reset state photo
  newPhotoBase64 = null;
  photoChanged = false;
  btnRemovePhoto.style.display = (data?.photoURL && !data.photoURL.startsWith('data:image/svg')) ? 'inline-block' : 'none';
}

// === PHOTO UPLOAD HANDLING ===
photoInput.addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;

  if (file.size > 15 * 1024 * 1024) {
    showToast('Ukuran foto maksimal 15 MB', 'error');
    photoInput.value = '';
    return;
  }

  try {
    // Compress foto via image-compressor.js (sama dengan yang dipakai pengurus.js)
    const compressedBase64 = await compressImage(file, { maxWidth: 400, maxHeight: 400, quality: 0.85 });
    newPhotoBase64 = compressedBase64;
    photoChanged = true;

    // === UPDATE LANGSUNG KEDUA FOTO: preview kecil + foto besar di profile card ===
    photoPreview.src = compressedBase64;   // preview kecil di form edit
    photoEl.src = compressedBase64;        // foto besar di profile card atas
    btnRemovePhoto.style.display = 'inline-block';

    // Pesan yang lebih jelas: foto sudah dipilih, klik Simpan untuk menyimpan permanen
    showToast('Foto dipilih. Klik "Simpan Perubahan" untuk menyimpan.', 'success');
  } catch (err) {
    console.error('Gagal kompres foto:', err);
    showToast('Gagal memproses foto: ' + err.message, 'error');
    photoInput.value = '';
  }
});

// Tombol "Hapus Foto" → reset ke avatar inisial
btnRemovePhoto.addEventListener('click', () => {
  if (!confirm('Hapus foto profil? Avatar inisial akan dipakai sebagai pengganti.')) return;

  const nama = editNama.value || 'Anggota';
  const fallbackAvatar = generateInitialAvatarSVG(nama);

  newPhotoBase64 = fallbackAvatar;
  photoChanged = true;

  // Update kedua foto juga: preview kecil + foto besar
  photoPreview.src = fallbackAvatar;
  photoEl.src = fallbackAvatar;
  photoInput.value = '';

  showToast('Foto akan dihapus saat klik "Simpan Perubahan"', 'success');
});

// === SUBMIT FORM ===
form.addEventListener('submit', async (e) => {
  e.preventDefault();

  if (!currentUser || !memberData) {
    showToast('Sesi tidak valid, silakan login ulang', 'error');
    return;
  }

  // Validasi field wajib
  const nama = editNama.value.trim();
  const wa   = editWA.value.trim();

  if (!nama) {
    showToast('Nama lengkap wajib diisi', 'error');
    editNama.focus();
    return;
  }
  if (!wa) {
    showToast('Nomor WhatsApp wajib diisi', 'error');
    editWA.focus();
    return;
  }

  // Siapkan data update (hanya field yang boleh diubah anggota)
  const updateData = {
    namaLengkap: nama,
    wa: wa,
    tglLahir: editTglLahir.value.trim(),
    hobi: editHobi.value.trim(),
    motivasi: editMotivasi.value.trim()
  };

  // Kalau foto berubah, update juga photoURL
  if (photoChanged && newPhotoBase64) {
    updateData.photoURL = newPhotoBase64;
  }

  btnSave.disabled = true;
  btnSave.textContent = 'Menyimpan...';

  try {
    // Pakai set() dengan merged data (existing + update) supaya semua field tetap ada
    // Ini lebih reliable dari update() partial yang bisa kena hasChildren validate
    const mergedData = { ...memberData, ...updateData };
    await set(ref(db, 'anggota_osis/' + currentUser.uid), mergedData);

    // Update state lokal
    memberData = mergedData;

    // Update profile card
    nameEl.textContent = nama;
    if (photoChanged && newPhotoBase64) {
      photoEl.src = newPhotoBase64;
    }

    showToast('Profil berhasil diperbarui!', 'success');

    // Reset state photo
    newPhotoBase64 = null;
    photoChanged = false;
    photoInput.value = '';

  } catch (err) {
    console.error('Gagal simpan profil:', err);
    let msg = 'Gagal menyimpan profil';
    if (err.code === 'PERMISSION_DENIED') {
      msg = 'Permission denied. Cek Realtime Database rules.';
    }
    showToast(msg + ': ' + err.message, 'error');
  } finally {
    btnSave.disabled = false;
    btnSave.textContent = 'Simpan Perubahan';
  }
});

// === LOGOUT ===
btnLogout.addEventListener('click', async () => {
  if (!confirm('Yakin ingin keluar dari akun?')) return;

  try {
    await signOut(auth);
    showToast('Anda telah keluar', 'success');
    // Redirect ke beranda setelah 1 detik
    setTimeout(() => {
      window.location.href = 'index.html';
    }, 1000);
  } catch (err) {
    console.error('Gagal logout:', err);
    showToast('Gagal keluar: ' + err.message, 'error');
  }
});

// === AUTH GUARD ===
onAuthStateChanged(auth, async (user) => {
  if (!user) {
    // Belum login → tampilkan pesan + redirect
    loadingEl.style.display = 'none';
    notLoggedInEl.style.display = 'block';
    return;
  }

  currentUser = user;

  try {
    // Load data anggota dari Realtime DB
    const snap = await get(ref(db, 'anggota_osis/' + user.uid));

    if (!snap.exists()) {
      // User ada di Auth tapi belum ada data anggota (misal baru daftar Google tapi belum lengkap)
      // Tetap tampilkan profil dengan data minimal
      memberData = {
        namaLengkap: user.displayName || '',
        email: user.email,
        photoURL: user.photoURL || '',
        authMethod: 'google'
      };
      showToast('Data anggota belum lengkap. Hubungi admin.', 'success');
    } else {
      memberData = snap.val();
    }

    renderProfil(user, memberData);

  } catch (err) {
    console.error('Gagal load data anggota:', err);
    loadingEl.innerHTML = `
      <div style="color:#b91c1c;">
        <p style="font-size:1.1rem; margin-bottom:8px;">Gagal memuat data</p>
        <p style="font-size:0.9rem;">${err.message}</p>
        <p style="font-size:0.85rem; margin-top:12px; color:#94a3b8;">
          Pastikan Anda sudah login sebagai anggota dan rules database sudah benar.
        </p>
      </div>
    `;
  }
});
