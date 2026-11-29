/**
 * ADMIN ASPIRASI - Modified version
 * OSIS SMU DuMay
 *
 * CHANGES:
 * - Tampilkan foto profil bulat kecil di sebelah nama di setiap aspirasi card
 * - Backward compat: aspirasi lama (anonymous, tanpa photoURL) → pakai avatar inisial
 *
 * Original features tetap dipertahankan:
 * - Filter total / baru / selesai
 * - Ubah status aspirasi
 * - Hapus aspirasi
 */

import { db, auth } from "./firebase.js";

import {
    ref,
    onValue,
    update,
    remove
} from "https://www.gstatic.com/firebasejs/12.19.0/firebase-database.js";

import {
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js";

const daftar = document.getElementById("aspirasiList");
const totalEl = document.querySelector(".aspirasi-count");
const baruEl = document.querySelector(".aspirasi-new-count");
const selesaiEl = document.querySelector(".aspirasi-done-count");

const ADMIN_UID = "HWQfLxdBkqNWNdeCxec0PD3ddBJ2";

// === AVATAR INISIAL FALLBACK ===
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

// Tentukan URL foto untuk display
function getPhotoURL(item) {
    if (item.photoURL) return item.photoURL;
    return generateInitialAvatarSVG(item.nama || '?');
}

function aman(teks) {
    return String(teks ?? "").replace(/[&<>"']/g, karakter => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[karakter]);
}

function tanggal(waktu) {
    if (!waktu) return "Tanggal tidak tersedia";

    return new Date(waktu).toLocaleString("id-ID", {
        day: "2-digit",
        month: "long",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
    });
}

function tampilkanAspirasi(snapshot) {
    daftar.innerHTML = "";

    if (!snapshot.exists()) {
        daftar.innerHTML = "<p>Belum ada aspirasi siswa.</p>";
        totalEl.textContent = "0";
        baruEl.textContent = "0";
        selesaiEl.textContent = "0";
        return;
    }

    const data = [];

    snapshot.forEach(item => {
        data.push({
            id: item.key,
            ...item.val()
        });
    });

    data.sort((a, b) =>
        (b.tanggalDibuat || 0) - (a.tanggalDibuat || 0)
    );

    totalEl.textContent = data.length;
    baruEl.textContent = data.filter(item =>
        item.status === "Baru"
    ).length;
    selesaiEl.textContent = data.filter(item =>
        item.status === "Selesai"
    ).length;

    data.forEach(item => {
        const kartu = document.createElement("div");
        kartu.className = "admin-aspirasi-card";

        // Tentukan foto profil
        const photoURL = getPhotoURL(item);
        const namaForFallback = item.nama || '?';

        kartu.innerHTML = `
            <div class="admin-aspirasi-heading">
                <img src="${aman(photoURL)}" alt="Foto ${aman(item.nama)}"
                     class="admin-aspirasi-photo"
                     onerror="this.onerror=null; this.src='${generateInitialAvatarSVG(namaForFallback)}';">
                <div>
                    <strong>${aman(item.nama)}</strong>
                    <span>${aman(item.kelas)}</span>
                </div>
                <small>${tanggal(item.tanggalDibuat)}</small>
            </div>

            <div class="admin-aspirasi-category">
                ${aman(item.kategori)}
            </div>

            <p class="admin-aspirasi-content">
                ${aman(item.isi).replace(/\n/g, "<br>")}
            </p>

            <div class="admin-aspirasi-actions">
                <label>
                    Status Aspirasi
                    <select class="aspirasi-status-select"
                            data-id="${aman(item.id)}">
                        <option value="Baru" ${item.status === "Baru" ? "selected" : ""}>Baru</option>
                        <option value="Diproses" ${item.status === "Diproses" ? "selected" : ""}>Diproses</option>
                        <option value="Selesai" ${item.status === "Selesai" ? "selected" : ""}>Selesai</option>
                    </select>
                </label>

                <button type="button"
                        class="btn-hapus-aspirasi"
                        data-id="${aman(item.id)}">
                    Hapus Aspirasi
                </button>
            </div>
        `;

        daftar.appendChild(kartu);
    });
}

// Pastikan hanya admin yang menjalankan pengelolaan
onAuthStateChanged(auth, user => {
    if (!user || user.uid !== ADMIN_UID) {
        daftar.innerHTML = "<p>Silakan login sebagai admin untuk mengelola aspirasi.</p>";
        return;
    }

    onValue(ref(db, "aspirasi"), snapshot => {
        tampilkanAspirasi(snapshot);
    }, error => {
        console.error("Gagal memuat aspirasi:", error);
        daftar.innerHTML = "<p>Gagal memuat data aspirasi.</p>";
    });
});

// Mengubah status aspirasi
daftar.addEventListener("change", async event => {
    if (!event.target.matches(".aspirasi-status-select")) return;

    const id = event.target.dataset.id;
    const status = event.target.value;

    try {
        await update(ref(db, `aspirasi/${id}`), { status });
    } catch (error) {
        console.error("Gagal mengubah status:", error);
        alert("Status gagal diperbarui. Silakan coba lagi.");
    }
});

// Menghapus aspirasi
daftar.addEventListener("click", async event => {
    const tombol = event.target.closest(".btn-hapus-aspirasi");
    if (!tombol) return;

    const id = tombol.dataset.id;

    if (!confirm("Apakah kamu yakin ingin menghapus aspirasi ini?")) {
        return;
    }

    tombol.disabled = true;

    try {
        await remove(ref(db, `aspirasi/${id}`));
    } catch (error) {
        console.error("Gagal menghapus aspirasi:", error);
        alert("Aspirasi gagal dihapus. Silakan coba lagi.");
        tombol.disabled = false;
    }
});
