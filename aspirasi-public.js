/**
 * ASPIRASI PUBLIC - Modified version
 * OSIS SMU DuMay
 *
 * CHANGES:
 * - Aspirasi WAJIB login sebagai anggota OSIS (auth gate)
 * - Nama + Kelas auto-filled dari data anggota yang login (read-only)
 * - Aspirasi baru menyertakan field: uid, photoURL
 * - Display aspirasi menampilkan foto profil bulat di sebelah nama
 * - Backward compat: aspirasi lama (anonymous) tetap bisa dibaca tanpa foto
 *
 * Original features tetap dipertahankan:
 * - Like/unlike reaction
 * - Komentar counter
 * - Link ke halaman komentar
 */

import { db, auth } from "./firebase.js";

import {
    ref,
    push,
    set,
    onValue,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.19.0/firebase-database.js";

import {
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js";

// === Elemen halaman ===
const form = document.getElementById("aspirasiForm");
const daftarAspirasi = document.getElementById("aspirasiPublikList");
const tombolKirim = document.getElementById("btnKirimAspirasi");

// === Elemen auth gate ===
const formCard = document.querySelector(".aspirasi-form-card");
const noticeCard = document.querySelector(".aspirasi-notice");

// ID pengunjung untuk reaksi (tetap anonymous untuk reaksi, tidak perlu login)
function ambilIDPengunjung() {
    let id = localStorage.getItem("osisPengunjungID");

    if (!id) {
        id = "pengunjung_" +
            Date.now().toString(36) + "_" +
            Math.random().toString(36).slice(2);

        localStorage.setItem("osisPengunjungID", id);
    }

    return id;
}

const pengunjungID = ambilIDPengunjung();

// === State ===
let semuaAspirasi = {};
let semuaKomentar = {};
let semuaReaksi = {};
let currentUser = null;
let currentMemberData = null;

// === UTIL: Avatar inisial fallback ===
const AVATAR_COLORS = [
    '#FF6B6B', '#4ECDC4', '#45B7D1', '#FFA07A', '#98D8C8',
    '#F7DC6F', '#BB8FCE', '#85C1E9', '#F1948A', '#82E0AA'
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

function escapeHTML(teks) {
    return String(teks ?? "").replace(/[&<>"']/g, karakter => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[karakter]);
}

function formatTanggal(waktu) {
    if (!waktu) return "Baru saja";

    return new Date(waktu).toLocaleString("id-ID", {
        day: "2-digit",
        month: "long",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
    });
}

// === AUTH GATE ===
// Sembunyikan form aspirasi sampai auth state diketahui
if (formCard) formCard.style.display = 'none';
if (noticeCard) noticeCard.style.display = 'none';

onAuthStateChanged(auth, async (user) => {
    currentUser = user;

    if (!user) {
        // Belum login → tampilkan login required card, sembunyikan form
        showLoginRequired();
        return;
    }

    // Sudah login → load data anggota
    try {
        const { get } = await import("https://www.gstatic.com/firebasejs/12.19.0/firebase-database.js");
        const snap = await get(ref(db, 'anggota_osis/' + user.uid));

        if (!snap.exists()) {
            // User login tapi belum daftar sebagai anggota lengkap
            showLoginRequired('Akun Anda belum terdaftar sebagai anggota OSIS. Silakan lengkapi pendaftaran terlebih dahulu.');
            return;
        }

        currentMemberData = snap.val();

        // Pre-fill Nama + Kelas (read-only)
        const namaInput  = document.getElementById("aspirasiNama");
        const kelasInput = document.getElementById("aspirasiKelas");

        if (namaInput) {
            namaInput.value = currentMemberData.namaLengkap || '';
            namaInput.readOnly = true;
            namaInput.style.background = '#f1f5f9';
            namaInput.style.cursor = 'not-allowed';
        }
        if (kelasInput) {
            kelasInput.value = currentMemberData.kelas || '';
            kelasInput.readOnly = true;
            kelasInput.style.background = '#f1f5f9';
            kelasInput.style.cursor = 'not-allowed';
        }

        // Tampilkan foto profil kecil di atas form
        addMemberPhotoDisplay(currentMemberData);

        // Tampilkan form + notice
        if (formCard) formCard.style.display = 'block';
        if (noticeCard) noticeCard.style.display = 'block';

    } catch (err) {
        console.error('Gagal load data anggota di aspirasi:', err);
        showLoginRequired('Gagal memverifikasi data anggota: ' + err.message);
    }
});

function showLoginRequired(customMessage = null) {
    if (formCard) formCard.style.display = 'none';
    if (noticeCard) noticeCard.style.display = 'none';

    // Hapus login required card lama kalau ada
    const existing = document.getElementById('loginRequiredCard');
    if (existing) existing.remove();

    // Bikin card "harus login"
    const card = document.createElement('div');
    card.id = 'loginRequiredCard';
    card.className = 'aspirasi-login-required';
    card.innerHTML = `
        <div style="font-size:3rem; margin-bottom:12px;">🔒</div>
        <h3 style="color:#1a237e; margin:0 0 8px; font-size:1.15rem;">Login Diperlukan</h3>
        <p style="color:#64748b; margin:0 0 18px; line-height:1.6;">
            ${customMessage || 'Aspirasi hanya bisa dikirim oleh anggota OSIS yang sudah login.'}
        </p>
        <a href="index.html" style="
            display:inline-block;
            padding:12px 24px;
            background:#007bff;
            color:#fff;
            text-decoration:none;
            border-radius:10px;
            font-weight:600;
        ">← Login / Daftar di Beranda</a>
    `;

    // Sisipkan setelah notice (sebelum form)
    if (formCard && formCard.parentNode) {
        formCard.parentNode.insertBefore(card, formCard);
    } else if (daftarAspirasi) {
        daftarAspirasi.parentNode.insertBefore(card, daftarAspirasi);
    }
}

function addMemberPhotoDisplay(memberData) {
    // Hapus display lama
    const existing = document.getElementById('memberPhotoDisplay');
    if (existing) existing.remove();

    if (!formCard) return;

    const photoURL = memberData.photoURL || generateInitialAvatarSVG(memberData.namaLengkap || '?');

    const div = document.createElement('div');
    div.id = 'memberPhotoDisplay';
    div.className = 'aspirasi-member-info';
    div.innerHTML = `
        <img src="${escapeHTML(photoURL)}" alt="Foto profil" class="aspirasi-member-photo"
             onerror="this.onerror=null; this.src='${generateInitialAvatarSVG(memberData.namaLengkap || '?')}';">
        <div>
            <strong>${escapeHTML(memberData.namaLengkap || 'Anggota')}</strong>
            <small>Mengirim sebagai anggota OSIS</small>
        </div>
    `;

    // Sisipkan di atas form (sebelum h3 "Kirim Aspirasi")
    formCard.insertBefore(div, formCard.firstChild);
}

// === SUBMIT ASPIRASI ===
form?.addEventListener("submit", async event => {
    event.preventDefault();

    if (!currentUser || !currentMemberData) {
        alert("Anda harus login sebagai anggota OSIS untuk mengirim aspirasi.");
        return;
    }

    const kategori = document.getElementById("aspirasiKategori").value;
    const isi = document.getElementById("aspirasiIsi").value.trim();

    // Nama & kelas diambil dari data anggota yang login (bukan dari input)
    const nama  = currentMemberData.namaLengkap || '';
    const kelas = currentMemberData.kelas || '';

    if (!nama || !kelas || !kategori || !isi) {
        alert("Mohon lengkapi semua kolom aspirasi.");
        return;
    }

    tombolKirim.disabled = true;
    tombolKirim.textContent = "Mengirim...";

    try {
        const lokasi = push(ref(db, "aspirasi"));

        await set(lokasi, {
            uid: currentUser.uid,                 // ← BARU: link ke data anggota
            nama,
            kelas,
            kategori,
            isi,
            photoURL: currentMemberData.photoURL || '',  // ← BARU: foto profil
            status: "Baru",
            tanggalDibuat: serverTimestamp()
        });

        alert("Aspirasi berhasil dikirim. Terima kasih!");
        form.reset();

        // Reset nama & kelas (auto-fill lagi karena readOnly)
        document.getElementById("aspirasiNama").value = nama;
        document.getElementById("aspirasiKelas").value = kelas;

    } catch (error) {
        console.error("Gagal mengirim aspirasi:", error);
        let msg = "Aspirasi gagal dikirim. Silakan coba lagi.";
        if (error.code === 'PERMISSION_DENIED') {
            msg = "Permission denied. Pastikan Anda login sebagai anggota OSIS yang terdaftar.";
        }
        alert(msg);
    } finally {
        tombolKirim.disabled = false;
        tombolKirim.textContent = "Kirim Aspirasi";
    }
});

// === HITUNG KOMENTAR & REAKSI ===
function hitungJumlah(objek) {
    return Object.keys(objek || {}).length;
}

function hitungReaksi(reaksi) {
    let suka = 0;
    let tidakSuka = 0;

    Object.values(reaksi || {}).forEach(item => {
        if (item.jenis === "suka") suka++;
        if (item.jenis === "tidak suka") tidakSuka++;
    });

    return { suka, tidakSuka };
}

// === TAMPILKAN ASPIRASI (dengan foto profil) ===
function tampilkanAspirasi() {
    if (!daftarAspirasi) return;

    daftarAspirasi.innerHTML = "";

    const dataAspirasi = Object.entries(semuaAspirasi)
        .map(([id, data]) => ({ id, ...data }))
        .sort((a, b) =>
            (b.tanggalDibuat || 0) - (a.tanggalDibuat || 0)
        );

    if (dataAspirasi.length === 0) {
        daftarAspirasi.innerHTML =
            "<p>Belum ada aspirasi siswa. Jadilah yang pertama menyampaikan aspirasi!</p>";
        return;
    }

    dataAspirasi.forEach(data => {
        const komentar = semuaKomentar[data.id] || {};
        const reaksi   = semuaReaksi[data.id] || {};

        const jumlahKomentar = hitungJumlah(komentar);
        const jumlahReaksi   = hitungReaksi(reaksi);

        const reaksiSaya = reaksi[pengunjungID]?.jenis || "";

        // Tentukan foto profil: pakai photoURL dari aspirasi, kalau tidak ada → fallback inisial
        const namaForFallback = data.nama || '?';
        const photoURL = data.photoURL || generateInitialAvatarSVG(namaForFallback);

        const kartu = document.createElement("article");
        kartu.className = "aspirasi-card";
        kartu.dataset.id = data.id;

        kartu.innerHTML = `
            <div class="aspirasi-card-top">
                <img src="${escapeHTML(photoURL)}" alt="Foto ${escapeHTML(data.nama)}"
                     class="aspirasi-card-photo"
                     onerror="this.onerror=null; this.src='${generateInitialAvatarSVG(namaForFallback)}';">
                <div class="aspirasi-card-identity">
                    <strong>${escapeHTML(data.nama)}</strong>
                    <span>${escapeHTML(data.kelas)}</span>
                </div>
            </div>

            <div class="aspirasi-kategori">
                ${escapeHTML(data.kategori)}
            </div>

            <p class="aspirasi-card-isi">
                ${escapeHTML(data.isi).replace(/\n/g, "<br>")}
            </p>

            <div class="aspirasi-card-bottom">
                <span>Status: ${escapeHTML(data.status || "Baru")}</span>
                <small>${formatTanggal(data.tanggalDibuat)}</small>
            </div>

            <div class="aspirasi-interaksi">
                <button
                    type="button"
                    class="tombol-reaksi ${reaksiSaya === "suka" ? "aktif" : ""}"
                    data-jenis="suka"
                    data-id="${escapeHTML(data.id)}">
                    👍 ${jumlahReaksi.suka}
                </button>

                <button
                    type="button"
                    class="tombol-reaksi ${reaksiSaya === "tidak suka" ? "aktif" : ""}"
                    data-jenis="tidak suka"
                    data-id="${escapeHTML(data.id)}">
                    👎 ${jumlahReaksi.tidakSuka}
                </button>

                <span class="jumlah-komentar">
                    💬 ${jumlahKomentar} komentar
                </span>
            </div>

            <a
                class="tombol-lihat-komentar"
                href="komentar.html?aspirasi=${encodeURIComponent(data.id)}">
                Lihat Komentar →
            </a>
        `;

        daftarAspirasi.appendChild(kartu);
    });
}

// === LISTEN ASPIRASI ===
onValue(ref(db, "aspirasi"), snapshot => {
    semuaAspirasi = snapshot.val() || {};
    tampilkanAspirasi();
}, error => {
    console.error("Gagal membaca aspirasi:", error);
    daftarAspirasi.innerHTML =
        "<p>Aspirasi belum dapat dimuat. Silakan coba lagi.</p>";
});

onValue(ref(db, "komentarAspirasi"), snapshot => {
    semuaKomentar = snapshot.val() || {};
    tampilkanAspirasi();
}, error => {
    console.error("Gagal membaca komentar:", error);
});

onValue(ref(db, "reaksiAspirasi"), snapshot => {
    semuaReaksi = snapshot.val() || {};
    tampilkanAspirasi();
}, error => {
    console.error("Gagal membaca reaksi:", error);
});

// === REAKSI (like/unlike) - tetap anonymous, tidak perlu login ===
daftarAspirasi?.addEventListener("click", async event => {
    const tombol = event.target.closest(".tombol-reaksi");

    if (!tombol) return;

    const aspirasiId = tombol.dataset.id;
    const jenis = tombol.dataset.jenis;

    if (!aspirasiId || !["suka", "tidak suka"].includes(jenis)) {
        return;
    }

    tombol.disabled = true;

    const lokasi = ref(
        db,
        `reaksiAspirasi/${aspirasiId}/${pengunjungID}`
    );

    const reaksiLama = semuaReaksi[aspirasiId]?.[pengunjungID]?.jenis || "";

    try {
        if (reaksiLama === jenis) {
            await set(lokasi, null);
        } else {
            await set(lokasi, {
                jenis,
                tanggalDibuat: serverTimestamp()
            });
        }
    } catch (error) {
        console.error("Gagal menyimpan reaksi:", error);
        alert("Reaksi gagal disimpan. Silakan coba lagi.");
    } finally {
        tombol.disabled = false;
    }
});
