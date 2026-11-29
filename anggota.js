/**
 * ANGGOTA OSIS - Admin Module
 * OSIS SMU DuMay
 *
 * Daftar anggota yang mendaftar via form publik (index.html).
 * Data disimpan di Realtime Database path: anggota_osis/{uid}
 *
 * Admin bisa:
 *   - Melihat semua anggota terdaftar
 *   - Filter berdasarkan Bidang / Jabatan / Kelas
 *   - Cari berdasarkan nama / NIS
 *   - Hapus anggota
 *
 * Pola kode mengikuti pengurus.js
 */

import { db, auth } from "./firebase.js";

import {
  ref,
  onValue,
  remove,
  get
} from "https://www.gstatic.com/firebasejs/12.19.0/firebase-database.js";

import {
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js";

const ADMIN_UID = "HWQfLxdBkqNWNdeCxec0PD3ddBJ2";

// === ELEMEN DOM ===
const anggotaList    = document.getElementById("anggotaList");
const anggotaCount   = document.querySelector(".anggota-count");
const filterBidang   = document.getElementById("filterAnggotaBidang");
const filterJabatan  = document.getElementById("filterAnggotaJabatan");
const searchInput    = document.getElementById("searchAnggota");
const btnRefresh     = document.getElementById("btnRefreshAnggota");

// === STATE ===
let semuaAnggota = {};
let currentFilter = { bidang: "", jabatan: "", search: "" };

// === CEK ADMIN ===
function isAdmin() {
  return auth.currentUser?.uid === ADMIN_UID;
}

// === AMANKAN TEKS HTML ===
function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

// === AVATAR: FALLBACK INISIAL (untuk anggota email/password) ===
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

// Generate SVG avatar sebagai data URL (untuk fallback jika photoURL tidak ada)
function generateInitialAvatarSVG(name) {
  const color = pickColor(name);
  const initials = getInitials(name);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
    <circle cx="50" cy="50" r="50" fill="${color}"/>
    <text x="50" y="58" font-size="40" fill="white" text-anchor="middle" font-family="sans-serif" font-weight="bold">${initials}</text>
  </svg>`;
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
}

// Upgrade URL foto Google ke resolusi 400px
function upgradeGooglePhotoUrl(url) {
  if (!url) return null;
  return url.replace(/=s\d+-c$/, '=s400-c').replace(/=s\d+-c-pg$/, '=s400-c');
}

// Ambil URL foto yang benar (Google photo atau generated initials)
function getPhotoURL(item) {
  if (item.photoURL && item.authMethod === 'google') {
    return upgradeGooglePhotoUrl(item.photoURL);
  }
  if (item.photoURL && item.photoURL.startsWith('data:')) {
    return item.photoURL; // avatar inisial PNG yang sudah di-generate saat daftar
  }
  return generateInitialAvatarSVG(item.namaLengkap || item.email || '?');
}

// === FORMAT TANGGAL ===
function formatTanggal(timestamp) {
  if (!timestamp) return "-";
  const date = new Date(timestamp);
  return date.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "long",
    year: "numeric"
  });
}

// === FORMAT WA ===
function formatWA(nomor) {
  if (!nomor) return "-";
  const clean = nomor.replace(/[^0-9]/g, "");
  let formatted = clean;
  if (clean.startsWith("0")) formatted = "62" + clean.slice(1);
  else if (clean.startsWith("62")) formatted = clean;
  else if (!clean.startsWith("62")) formatted = "62" + clean;
  return formatted;
}

// === RENDER CARD ANGGOTA ===
function renderAnggotaCard(id, item) {
  const photoURL = getPhotoURL(item);
  const waLink = formatWA(item.wa);
  const waDisplay = item.wa || "-";

  return `
    <article class="anggota-card" data-id="${escapeHTML(id)}">
      <div class="anggota-card-header">
        <img src="${escapeHTML(photoURL)}" alt="Foto ${escapeHTML(item.namaLengkap)}"
             class="anggota-avatar"
             onerror="this.onerror=null; this.src='${generateInitialAvatarSVG(item.namaLengkap || '?')}';">
        <div class="anggota-info">
          <h4>${escapeHTML(item.namaLengkap || '(tanpa nama)')}</h4>
          <p class="anggota-email">${escapeHTML(item.email || '')}</p>
          <span class="anggota-badge anggota-badge-${(item.authMethod || 'email').toLowerCase()}">
            ${item.authMethod === 'google' ? 'Google' : 'Email'}
          </span>
        </div>
      </div>

      <div class="anggota-card-body">
        <div class="anggota-detail-row">
          <span class="anggota-label">NIS</span>
          <span class="anggota-value">${escapeHTML(item.nis || '-')}</span>
        </div>
        <div class="anggota-detail-row">
          <span class="anggota-label">Kelas</span>
          <span class="anggota-value">${escapeHTML(item.kelas || '-')}</span>
        </div>
        <div class="anggota-detail-row">
          <span class="anggota-label">Jabatan</span>
          <span class="anggota-value">${escapeHTML(item.jabatan || '-')}</span>
        </div>
        <div class="anggota-detail-row">
          <span class="anggota-label">Bidang</span>
          <span class="anggota-value">${escapeHTML(item.bidang || '-')}</span>
        </div>
        <div class="anggota-detail-row">
          <span class="anggota-label">WA</span>
          <a href="https://wa.me/${escapeHTML(waLink)}" target="_blank" class="anggota-wa-link">
            ${escapeHTML(waDisplay)}
          </a>
        </div>
        <div class="anggota-detail-row">
          <span class="anggota-label">Gender</span>
          <span class="anggota-value">${item.gender === 'L' ? 'Laki-laki' : (item.gender === 'P' ? 'Perempuan' : '-')}</span>
        </div>
        <div class="anggota-detail-row">
          <span class="anggota-label">Tgl Lahir</span>
          <span class="anggota-value">${escapeHTML(item.tglLahir || '-')}</span>
        </div>
        <div class="anggota-detail-row">
          <span class="anggota-label">Tahun Ajaran</span>
          <span class="anggota-value">${escapeHTML(item.tahunAjaran || '-')}</span>
        </div>
        <div class="anggota-detail-row">
          <span class="anggota-label">Hobi</span>
          <span class="anggota-value">${escapeHTML(item.hobi || '-')}</span>
        </div>
        ${item.motivasi ? `
        <div class="anggota-detail-row anggota-motivasi">
          <span class="anggota-label">Motivasi</span>
          <span class="anggota-value">${escapeHTML(item.motivasi)}</span>
        </div>
        ` : ''}
        <div class="anggota-detail-row">
          <span class="anggota-label">Bergabung</span>
          <span class="anggota-value">${escapeHTML(formatTanggal(item.createdAt))}</span>
        </div>
      </div>

      <div class="anggota-card-actions">
        <button type="button"
                class="btn-anggota-hapus"
                data-action="delete"
                data-id="${escapeHTML(id)}"
                title="Hapus anggota ini">
          Hapus
        </button>
      </div>
    </article>
  `;
}

// === RENDER EMPTY STATE ===
function renderEmpty(message) {
  anggotaList.innerHTML = `
    <div class="anggota-empty">
      <div class="empty-icon">👥</div>
      <h4>${escapeHTML(message)}</h4>
      <p>Anggota yang mendaftar lewat form publik akan muncul di sini.</p>
    </div>
  `;
}

// === FILTER ANGGOTA ===
function applyFilter() {
  const entries = Object.entries(semuaAnggota);
  let filtered = entries.filter(([id, item]) => {
    if (currentFilter.bidang && item.bidang !== currentFilter.bidang) return false;
    if (currentFilter.jabatan && item.jabatan !== currentFilter.jabatan) return false;
    if (currentFilter.search) {
      const q = currentFilter.search.toLowerCase();
      const nama = (item.namaLengkap || '').toLowerCase();
      const nis  = (item.nis || '').toLowerCase();
      const kelas = (item.kelas || '').toLowerCase();
      if (!nama.includes(q) && !nis.includes(q) && !kelas.includes(q)) return false;
    }
    return true;
  });

  if (filtered.length === 0) {
    renderEmpty("Tidak ada anggota yang cocok dengan filter");
    anggotaCount.textContent = "0";
    return;
  }

  // Urutkan berdasarkan createdAt (terbaru di atas)
  filtered.sort((a, b) => {
    const ta = a[1].createdAt ? new Date(a[1].createdAt).getTime() : 0;
    const tb = b[1].createdAt ? new Date(b[1].createdAt).getTime() : 0;
    return tb - ta;
  });

  anggotaList.innerHTML = filtered
    .map(([id, item]) => renderAnggotaCard(id, item))
    .join("");

  anggotaCount.textContent = String(filtered.length);
}

// === LOAD ANGGOTA DARI DATABASE ===
function loadAnggota() {
  const anggotaRef = ref(db, "anggota_osis");

  onValue(anggotaRef, (snapshot) => {
    if (!snapshot.exists()) {
      semuaAnggota = {};
      renderEmpty("Belum ada anggota terdaftar");
      anggotaCount.textContent = "0";
      return;
    }

    semuaAnggota = snapshot.val();
    applyFilter();
  }, (error) => {
    console.error("Gagal memuat anggota:", error);
    anggotaList.innerHTML = `<p>Gagal memuat data: ${escapeHTML(error.message)}</p>`;
  });
}

// === EVENT LISTENERS ===
if (filterBidang) {
  filterBidang.addEventListener("change", () => {
    currentFilter.bidang = filterBidang.value;
    applyFilter();
  });
}

if (filterJabatan) {
  filterJabatan.addEventListener("change", () => {
    currentFilter.jabatan = filterJabatan.value;
    applyFilter();
  });
}

if (searchInput) {
  let debounceTimer;
  searchInput.addEventListener("input", () => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      currentFilter.search = searchInput.value.trim();
      applyFilter();
    }, 200);
  });
}

if (btnRefresh) {
  btnRefresh.addEventListener("click", () => {
    btnRefresh.textContent = "Memuat...";
    btnRefresh.disabled = true;
    loadAnggota();
    setTimeout(() => {
      btnRefresh.textContent = "Refresh";
      btnRefresh.disabled = false;
    }, 800);
  });
}

// === DELETE ANGGOTA ===
if (anggotaList) {
  anggotaList.addEventListener("click", async (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;

    if (!isAdmin()) {
      alert("Silakan login sebagai admin.");
      return;
    }

    const id = button.dataset.id;
    const action = button.dataset.action;

    if (action === "delete") {
      const yakin = confirm(
        "Yakin ingin menghapus data anggota ini?\n\n" +
        "Catatan: ini hanya menghapus data dari database. " +
        "Akun Firebase Auth user tetap ada dan harus dihapus manual via Firebase Console."
      );
      if (!yakin) return;

      try {
        button.disabled = true;
        button.textContent = "Menghapus...";
        await remove(ref(db, "anggota_osis/" + id));
        alert("Data anggota berhasil dihapus.");
      } catch (error) {
        console.error(error);
        alert("Gagal menghapus anggota: " + error.message);
      } finally {
        button.disabled = false;
        button.textContent = "Hapus";
      }
    }
  });
}

// === INIT: TUNGGU AUTH SIAP ===
onAuthStateChanged(auth, (user) => {
  if (user && isAdmin()) {
    loadAnggota();
  } else {
    anggotaList.innerHTML = "<p>Silakan login sebagai admin untuk melihat daftar anggota.</p>";
    anggotaCount.textContent = "0";
  }
});
