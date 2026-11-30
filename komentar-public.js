/**
 * KOMENTAR PUBLIC - Modified version
 * OSIS SMU DuMay
 *
 * CHANGES:
 * - Komentar/balasan/tanggapan WAJIB login sebagai anggota OSIS
 * - Nama + Kelas auto-filled dari data anggota yang login (read-only)
 * - Foto profil bulat tampil di setiap komentar/balasan/tanggapan
 * - Submission menyertakan uid + photoURL
 * - Backward compat: komentar lama (anonymous) tetap bisa dibaca tanpa foto
 *
 * Original features tetap dipertahankan:
 * - 3 level diskusi (komentar → balasan → tanggapan)
 * - Like/unlike reaksi
 * - Nested replies
 */

import { db, auth } from "./firebase.js";

import {
    ref,
    push,
    set,
    get,
    onValue,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.19.0/firebase-database.js";

import {
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js";

const parameter = new URLSearchParams(window.location.search);
const aspirasiId = parameter.get("aspirasi");

const detailAspirasi = document.getElementById("detailAspirasi");
const daftarKomentar = document.getElementById("daftarKomentar");

let semuaKomentar = {};
let semuaBalasan = {};
let semuaReaksiKomentar = {};
let semuaReaksiBalasan = {};
let semuaTanggapan = {};

// === STATE: anggota yang login ===
let currentUser = null;
let currentMemberData = null;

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

// Ambil URL foto untuk display (dengan fallback ke inisial)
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

function waktuIndonesia(waktu) {
    if (!waktu) return "Baru saja";

    return new Date(waktu).toLocaleString("id-ID", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
    });
}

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

// === AUTH GATE: cek login dulu sebelum tampilkan diskusi ===
onAuthStateChanged(auth, async (user) => {
    currentUser = user;

    if (!user) {
        // Belum login → tampilkan login required card
        if (detailAspirasi) {
            detailAspirasi.innerHTML = `
                <div style="background:#fff; border-radius:12px; padding:40px 24px; text-align:center; border:1px dashed #cbd5e1;">
                    <div style="font-size:3rem; margin-bottom:12px;">🔒</div>
                    <h3 style="color:#1a237e; margin:0 0 8px; font-size:1.15rem;">Login Diperlukan</h3>
                    <p style="color:#64748b; margin:0 0 18px; line-height:1.6;">
                        Diskusi aspirasi hanya bisa diikuti oleh anggota OSIS yang sudah login.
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
                </div>
            `;
        }
        if (daftarKomentar) daftarKomentar.innerHTML = '';
        return;
    }

    // Sudah login → load data anggota
    try {
        const snap = await get(ref(db, 'anggota_osis/' + user.uid));

        if (!snap.exists()) {
            if (detailAspirasi) {
                detailAspirasi.innerHTML = `
                    <div style="background:#fff; border-radius:12px; padding:40px 24px; text-align:center; border:1px dashed #cbd5e1;">
                        <div style="font-size:3rem; margin-bottom:12px;">⚠️</div>
                        <h3 style="color:#1a237e; margin:0 0 8px; font-size:1.15rem;">Data Anggota Belum Lengkap</h3>
                        <p style="color:#64748b; margin:0 0 18px; line-height:1.6;">
                            Akun Anda belum terdaftar sebagai anggota OSIS. Silakan lengkapi pendaftaran terlebih dahulu.
                        </p>
                        <a href="index.html" style="
                            display:inline-block;
                            padding:12px 24px;
                            background:#007bff;
                            color:#fff;
                            text-decoration:none;
                            border-radius:10px;
                            font-weight:600;
                        ">← Lengkapi Pendaftaran</a>
                    </div>
                `;
            }
            if (daftarKomentar) daftarKomentar.innerHTML = '';
            return;
        }

        currentMemberData = snap.val();

        // Lanjut load aspirasi & komentar
        loadAspirasiAndKomentar();

    } catch (err) {
        console.error('Gagal load data anggota:', err);
        if (detailAspirasi) {
            detailAspirasi.innerHTML = `
                <div style="background:#fee2e2; border-radius:12px; padding:24px; text-align:center;">
                    <p style="color:#b91c1c; margin:0;">Gagal memverifikasi data anggota: ${aman(err.message)}</p>
                </div>
            `;
        }
    }
});

function loadAspirasiAndKomentar() {
    if (!aspirasiId) {
        detailAspirasi.innerHTML =
            "<p>Identitas aspirasi tidak ditemukan.</p>";
        daftarKomentar.innerHTML = "";
        return;
    }

    // Membaca detail aspirasi
    onValue(ref(db, `aspirasi/${aspirasiId}`), snapshot => {
        if (!snapshot.exists()) {
            detailAspirasi.innerHTML =
                "<p>Aspirasi tidak ditemukan.</p>";
            return;
        }

        const data = snapshot.val();
        const photoURL = getPhotoURL(data);
        const namaForFallback = data.nama || '?';

        detailAspirasi.innerHTML = `
            <article class="aspirasi-card">
                <div class="aspirasi-card-top">
                    <img src="${aman(photoURL)}" alt="Foto ${aman(data.nama)}"
                         class="aspirasi-card-photo"
                         onerror="this.onerror=null; this.src='${generateInitialAvatarSVG(namaForFallback)}';">
                    <div class="aspirasi-card-identity">
                        <strong>${aman(data.nama)}</strong>
                        <span>${aman(data.kelas)}</span>
                    </div>
                </div>

                <div class="aspirasi-kategori">
                    ${aman(data.kategori)}
                </div>

                <p class="aspirasi-card-isi">
                    ${aman(data.isi).replace(/\n/g, "<br>")}
                </p>

                <div class="aspirasi-card-bottom">
                    <span>Status: ${aman(data.status || "Baru")}</span>
                    <small>${waktuIndonesia(data.tanggalDibuat)}</small>
                </div>
            </article>
        `;
    });

    // Membaca komentar utama
    onValue(ref(db, `komentarAspirasi/${aspirasiId}`), snapshot => {
        semuaKomentar = snapshot.val() || {};
        tampilkanKomentar();
    });

    // Membaca balasan komentar
    onValue(ref(db, `balasanAspirasi/${aspirasiId}`), snapshot => {
        semuaBalasan = snapshot.val() || {};
        tampilkanKomentar();
    });

    // Membaca reaksi komentar
    onValue(ref(db, `reaksiKomentar/${aspirasiId}`), snapshot => {
        semuaReaksiKomentar = snapshot.val() || {};
        tampilkanKomentar();
    });

    // Membaca reaksi balasan
    onValue(ref(db, `reaksiBalasanAspirasi/${aspirasiId}`), snapshot => {
        semuaReaksiBalasan = snapshot.val() || {};
        tampilkanKomentar();
    });

    // Membaca tanggapan terhadap balasan
    onValue(ref(db, `tanggapanBalasanAspirasi/${aspirasiId}`), snapshot => {
        semuaTanggapan = snapshot.val() || {};
        tampilkanKomentar();
    });
}

function hitungReaksi(objek) {
    let suka = 0;
    let tidakSuka = 0;

    Object.values(objek || {}).forEach(item => {
        if (item.jenis === "suka") suka++;
        if (item.jenis === "tidak suka") tidakSuka++;
    });

    return { suka, tidakSuka };
}

// === Generate form dengan nama+kelas auto-filled ===
function generateFormHTML(formId, formClass, komentarId, balasanId, placeholder, submitLabel) {
    if (!currentMemberData) return '';

    const nama  = currentMemberData.namaLengkap || '';
    const kelas = currentMemberData.kelas || '';
    const photoURL = currentMemberData.photoURL || generateInitialAvatarSVG(nama);

    return `
        <div class="komentar-member-info">
            <img src="${aman(photoURL)}" alt="Foto profil" class="komentar-member-photo"
                 onerror="this.onerror=null; this.src='${generateInitialAvatarSVG(nama)}';">
            <div>
                <strong>${aman(nama)}</strong>
                <small>Mengomentari sebagai anggota OSIS</small>
            </div>
        </div>

        <form id="${formId}" class="${formClass}"
              data-komentar="${aman(komentarId || '')}"
              data-balasan="${aman(balasanId || '')}">

            <input type="hidden" name="nama" value="${aman(nama)}">
            <input type="hidden" name="kelas" value="${aman(kelas)}">

            <div class="komentar-readonly-info">
                <span><strong>${aman(nama)}</strong></span>
                <span class="komentar-readonly-kelas">${aman(kelas)}</span>
            </div>

            <textarea
                name="isi"
                placeholder="${placeholder}"
                maxlength="1000"
                rows="3"
                required
            ></textarea>

            <button type="submit">${submitLabel}</button>
        </form>
    `;
}

function tampilkanKomentar() {
    if (!aspirasiId || !currentMemberData) return;

    const daftar = Object.entries(semuaKomentar)
        .map(([id, data]) => ({ id, ...data }))
        .sort((a, b) =>
            (a.tanggalDibuat || 0) - (b.tanggalDibuat || 0)
        );

    let html = `
        <h2>💬 ${daftar.length} Komentar</h2>
    `;

    if (daftar.length === 0) {
        html += `<p>Belum ada komentar. Jadilah yang pertama!</p>`;
    }

    daftar.forEach(item => {
        const balasan = semuaBalasan[item.id] || {};

        const daftarBalasan = Object.entries(balasan)
            .map(([id, data]) => ({ id, ...data }))
            .sort((a, b) =>
                (a.tanggalDibuat || 0) - (b.tanggalDibuat || 0)
            );

        const reaksi = semuaReaksiKomentar[item.id] || {};
        const jumlahReaksi = hitungReaksi(reaksi);
        const reaksiSaya = reaksi[pengunjungID]?.jenis || "";

        // Foto profil komentar
        const photoURL = getPhotoURL(item);
        const namaForFallback = item.nama || '?';

        html += `
            <article class="komentar-item">

                <div class="komentar-identitas">
                    <img src="${aman(photoURL)}" alt="Foto ${aman(item.nama)}"
                         class="komentar-photo"
                         onerror="this.onerror=null; this.src='${generateInitialAvatarSVG(namaForFallback)}';">
                    <div class="komentar-identitas-text">
                        <strong>${aman(item.nama)}</strong>
                        <span>${aman(item.kelas)}</span>
                    </div>
                </div>

                <p class="komentar-isi">
                    ${aman(item.isi).replace(/\n/g, "<br>")}
                </p>

                <small class="komentar-waktu">
                    ${waktuIndonesia(item.tanggalDibuat)}
                </small>

                <div class="interaksi-komentar">
                    <button
                        type="button"
                        class="tombol-reaksi-komentar ${reaksiSaya === "suka" ? "aktif" : ""}"
                        data-komentar="${aman(item.id)}"
                        data-jenis="suka">
                        👍 ${jumlahReaksi.suka}
                    </button>

                    <button
                        type="button"
                        class="tombol-reaksi-komentar ${reaksiSaya === "tidak suka" ? "aktif" : ""}"
                        data-komentar="${aman(item.id)}"
                        data-jenis="tidak suka">
                        👎 ${jumlahReaksi.tidakSuka}
                    </button>

                    <button
                        type="button"
                        class="tombol-balas"
                        data-target="komentar"
                        data-komentar="${aman(item.id)}">
                        Balas (${daftarBalasan.length})
                    </button>
                </div>

                <div class="daftar-balasan">
        `;

        // Menampilkan setiap balasan
        daftarBalasan.forEach(jawaban => {
            const reaksiJawaban =
                semuaReaksiBalasan[item.id]?.[jawaban.id] || {};

            const jumlahReaksiJawaban =
                hitungReaksi(reaksiJawaban);

            const reaksiJawabanSaya =
                reaksiJawaban[pengunjungID]?.jenis || "";

            const tanggapan =
                semuaTanggapan[item.id]?.[jawaban.id] || {};

            const daftarTanggapan = Object.entries(tanggapan)
                .map(([id, data]) => ({ id, ...data }))
                .sort((a, b) =>
                    (a.tanggalDibuat || 0) - (b.tanggalDibuat || 0)
                );

            // Foto profil balasan
            const photoURLJawaban = getPhotoURL(jawaban);
            const namaForFallbackJawaban = jawaban.nama || '?';

            html += `
                <div class="balasan-item">

                    <div class="komentar-identitas">
                        <img src="${aman(photoURLJawaban)}" alt="Foto ${aman(jawaban.nama)}"
                             class="komentar-photo"
                             onerror="this.onerror=null; this.src='${generateInitialAvatarSVG(namaForFallbackJawaban)}';">
                        <div class="komentar-identitas-text">
                            <strong>${aman(jawaban.nama)}</strong>
                            <span>${aman(jawaban.kelas)}</span>
                        </div>
                    </div>

                    <p class="komentar-isi">
                        ${aman(jawaban.isi).replace(/\n/g, "<br>")}
                    </p>

                    <small class="komentar-waktu">
                        ${waktuIndonesia(jawaban.tanggalDibuat)}
                    </small>

                    <div class="interaksi-komentar">
                        <button
                            type="button"
                            class="tombol-reaksi-balasan ${reaksiJawabanSaya === "suka" ? "aktif" : ""}"
                            data-komentar="${aman(item.id)}"
                            data-balasan="${aman(jawaban.id)}"
                            data-jenis="suka">
                            👍 ${jumlahReaksiJawaban.suka}
                        </button>

                        <button
                            type="button"
                            class="tombol-reaksi-balasan ${reaksiJawabanSaya === "tidak suka" ? "aktif" : ""}"
                            data-komentar="${aman(item.id)}"
                            data-balasan="${aman(jawaban.id)}"
                            data-jenis="tidak suka">
                            👎 ${jumlahReaksiJawaban.tidakSuka}
                        </button>

                        <button
                            type="button"
                            class="tombol-balas"
                            data-target="balasan"
                            data-komentar="${aman(item.id)}"
                            data-balasan="${aman(jawaban.id)}">
                            Balas (${daftarTanggapan.length})
                        </button>
                    </div>

                    <div class="daftar-tanggapan">
            `;

            // Menampilkan tanggapan terhadap balasan
            daftarTanggapan.forEach(tanggapanItem => {
                const photoURLTanggapan = getPhotoURL(tanggapanItem);
                const namaForFallbackTanggapan = tanggapanItem.nama || '?';

                html += `
                    <div class="tanggapan-item">
                        <div class="komentar-identitas">
                            <img src="${aman(photoURLTanggapan)}" alt="Foto ${aman(tanggapanItem.nama)}"
                                 class="komentar-photo"
                                 onerror="this.onerror=null; this.src='${generateInitialAvatarSVG(namaForFallbackTanggapan)}';">
                            <div class="komentar-identitas-text">
                                <strong>${aman(tanggapanItem.nama)}</strong>
                                <span>${aman(tanggapanItem.kelas)}</span>
                            </div>
                        </div>

                        <p class="komentar-isi">
                            ${aman(tanggapanItem.isi).replace(/\n/g, "<br>")}
                        </p>

                        <small class="komentar-waktu">
                            ${waktuIndonesia(tanggapanItem.tanggalDibuat)}
                        </small>
                    </div>
                `;
            });

            html += `
                    </div>

                    <div
                        class="tempat-form-tanggapan"
                        id="formTanggapan-${aman(item.id)}-${aman(jawaban.id)}">
                    </div>

                </div>
            `;
        });

        html += `
                </div>

                <div
                    class="tempat-form-balasan"
                    id="formBalasan-${aman(item.id)}">
                </div>

            </article>
        `;
    });

    // Form komentar baru di bawah
    html += generateFormHTML(
        'formKomentarBaru',
        'form-komentar',
        '', '',
        'Tuliskan pendapat atau dukunganmu...',
        'Kirim Komentar'
    );

    daftarKomentar.innerHTML = html;
}

// Membuka form balasan atau tanggapan (auto-filled nama+kelas)
daftarKomentar.addEventListener("click", event => {
    const tombol = event.target.closest(".tombol-balas");
    if (!tombol) return;

    const target = tombol.dataset.target;
    const komentarId = tombol.dataset.komentar;
    const balasanId = tombol.dataset.balasan;

    let tempat;

    if (target === "balasan") {
        tempat = document.getElementById(
            `formTanggapan-${komentarId}-${balasanId}`
        );
    } else {
        tempat = document.getElementById(
            `formBalasan-${komentarId}`
        );
    }

    if (!tempat) return;

    if (tempat.innerHTML.trim()) {
        tempat.innerHTML = "";
        return;
    }

    const kelasForm = target === "balasan"
        ? "form-tanggapan"
        : "form-balasan";

    const placeholder = target === "balasan" ? "Tulis tanggapan..." : "Tulis balasan...";
    const submitLabel = target === "balasan" ? "Kirim Tanggapan" : "Kirim Balasan";

    // Generate form dengan nama+kelas auto-filled
    const formId = target === "balasan" ? `formTanggapan-${komentarId}-${balasanId}` : `formBalasan-${komentarId}`;
    tempat.innerHTML = generateFormHTML(formId, kelasForm, komentarId, balasanId, placeholder, submitLabel);
});

// Mengirim komentar, balasan, dan tanggapan
daftarKomentar.addEventListener("submit", async event => {
    const form = event.target;

    const isTanggapan = form.matches(".form-tanggapan");
    const isBalasan = form.matches(".form-balasan");
    const isKomentar = form.id === "formKomentarBaru";

    if (!isTanggapan && !isBalasan && !isKomentar) return;

    event.preventDefault();

    if (!currentUser || !currentMemberData) {
        alert("Anda harus login sebagai anggota OSIS untuk mengirim pesan.");
        return;
    }

    // Ambil nama+kelas dari hidden input (sudah auto-filled dari data anggota)
    const nama = form.elements.nama.value || currentMemberData.namaLengkap;
    const kelas = form.elements.kelas.value || currentMemberData.kelas;
    const isi = form.elements.isi.value.trim();

    if (!nama || !kelas || !isi) {
        alert("Mohon lengkapi semua kolom.");
        return;
    }

    const tombol = form.querySelector("button");
    tombol.disabled = true;
    tombol.textContent = "Mengirim...";

    try {
        let lokasi;

        if (isTanggapan) {
            lokasi = push(ref(
                db,
                `tanggapanBalasanAspirasi/${aspirasiId}/${form.dataset.komentar}/${form.dataset.balasan}`
            ));
        } else if (isBalasan) {
            lokasi = push(ref(
                db,
                `balasanAspirasi/${aspirasiId}/${form.dataset.komentar}`
            ));
        } else {
            lokasi = push(ref(
                db,
                `komentarAspirasi/${aspirasiId}`
            ));
        }

        await set(lokasi, {
            uid: currentUser.uid,                              // ← BARU: link ke anggota
            nama,
            kelas,
            isi,
            photoURL: currentMemberData.photoURL || '',        // ← BARU: foto profil
            tanggalDibuat: serverTimestamp()
        });

        alert(
            isTanggapan
                ? "Tanggapan berhasil dikirim!"
                : isBalasan
                    ? "Balasan berhasil dikirim!"
                    : "Komentar berhasil dikirim!"
        );

        form.reset();

        if (isBalasan || isTanggapan) {
            form.remove();
        }

    } catch (error) {
        console.error("Gagal mengirim pesan:", error);
        let msg = "Pesan gagal dikirim. Periksa koneksi atau aturan Firebase.";
        if (error.code === 'PERMISSION_DENIED') {
            msg = "Permission denied. Pastikan Anda login sebagai anggota OSIS yang terdaftar.";
        }
        alert(msg);
    } finally {
        if (tombol.isConnected) {
            tombol.disabled = false;
            tombol.textContent = isTanggapan
                ? "Kirim Tanggapan"
                : isBalasan
                    ? "Kirim Balasan"
                    : "Kirim Komentar";
        }
    }
});

// Mengirim atau mengubah reaksi komentar dan balasan
daftarKomentar.addEventListener("click", async event => {
    const tombol = event.target.closest(
        ".tombol-reaksi-komentar, .tombol-reaksi-balasan"
    );

    if (!tombol) return;

    const komentarId = tombol.dataset.komentar;
    const balasanId = tombol.dataset.balasan;
    const jenis = tombol.dataset.jenis;

    if (!komentarId || !["suka", "tidak suka"].includes(jenis)) {
        return;
    }

    const isReaksiBalasan =
        tombol.classList.contains("tombol-reaksi-balasan");

    const reaksiLama = isReaksiBalasan
        ? semuaReaksiBalasan[komentarId]?.[balasanId]?.[pengunjungID]?.jenis || ""
        : semuaReaksiKomentar[komentarId]?.[pengunjungID]?.jenis || "";

    const lokasi = isReaksiBalasan
        ? ref(
            db,
            `reaksiBalasanAspirasi/${aspirasiId}/${komentarId}/${balasanId}/${pengunjungID}`
        )
        : ref(
            db,
            `reaksiKomentar/${aspirasiId}/${komentarId}/${pengunjungID}`
        );

    tombol.disabled = true;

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
        alert("Reaksi gagal disimpan. Periksa aturan Firebase.");
    } finally {
        if (tombol.isConnected) {
            tombol.disabled = false;
        }
    }
});
