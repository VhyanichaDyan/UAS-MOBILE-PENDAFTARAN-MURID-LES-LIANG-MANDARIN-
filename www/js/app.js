// ========================================
// KONFIGURASI
// ========================================
const DEFAULT_LOKASI_PENGAJAR = { lat: -7.5533559203640515, lng: 110.7771739951989 };
const BIAYA_PER_KM = 2000;
const HARGA_PROGRAM = {
  'Kelas Mandarin Dasar': 100000,
  'Kelas Online HSK 1-3': 120000,
  'Kelas Mandarin Sekolah': 90000
};

function getLokasiPengajar() {
  if (typeof getLokasiPengajarLocal === 'function') {
    return getLokasiPengajarLocal();
  }
  try {
    const saved = JSON.parse(localStorage.getItem('lokasiPengajar') || 'null');
    if (saved && typeof saved.lat === 'number' && typeof saved.lng === 'number') {
      return saved;
    }
  } catch (e) {}
  return DEFAULT_LOKASI_PENGAJAR;
}

const LOKASI_PENGAJAR = getLokasiPengajar();

function getHargaProgram(namaProgram) {
  return HARGA_PROGRAM[namaProgram] || 100000;
}

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getProgramIcon(program) {
  const icons = {
    'Kelas Mandarin Dasar': 'bx-book-reader',
    'Kelas Online HSK 1-3': 'bx-laptop',
    'Kelas Mandarin Sekolah': 'bx-book'
  };
  return icons[program] || 'bx-book-open';
}

function getStatusBadgeClass(status) {
  if (status === 'Diterima' || status === 'Selesai') return 'badge-success';
  if (status === 'Ditolak') return 'badge-danger';
  return 'badge-warning';
}

// ========================================
// HITUNG JARAK (Haversine)
// ========================================
function hitungJarak(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
  return (R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(1);
}

// ========================================
// AUTO-SAVE FORM (localStorage draft)
// ========================================
function simpanFormOtomatis() {
  const data = JSON.parse(localStorage.getItem('draftPendaftaran') || '{}');
  if (document.getElementById('namaOrtu')) data.namaOrtu = document.getElementById('namaOrtu').value;
  if (document.getElementById('namaMurid')) data.namaMurid = document.getElementById('namaMurid').value;
  if (document.getElementById('noWa')) data.noWa = document.getElementById('noWa').value;
  if (document.getElementById('program')) data.program = document.getElementById('program').value;
  if (window.kelasTerpilih) data.kelas = window.kelasTerpilih;
  localStorage.setItem('draftPendaftaran', JSON.stringify(data));
}

function muatFormOtomatis() {
  const draft = JSON.parse(localStorage.getItem('draftPendaftaran') || '{}');
  if (draft.namaOrtu && document.getElementById('namaOrtu')) document.getElementById('namaOrtu').value = draft.namaOrtu;
  if (draft.namaMurid && document.getElementById('namaMurid')) document.getElementById('namaMurid').value = draft.namaMurid;
  if (draft.noWa && document.getElementById('noWa')) document.getElementById('noWa').value = draft.noWa;
  if (draft.program && document.getElementById('program')) {
    document.getElementById('program').value = draft.program;
    if (typeof syncProgramDropdown === 'function') syncProgramDropdown();
  }
  if (draft.kelas === 'Grup') {
    window.kelasTerpilih = 'Grup';
    const btns = document.querySelectorAll('.kelas-btn');
    if (btns.length > 1) {
      btns.forEach(b => b.classList.remove('active'));
      btns[1].classList.add('active');
    }
  }
}

// ========================================
// UI INTERACTIONS
// ========================================
function selectOption(el) {
  document.querySelectorAll('.selection-box').forEach(c => c.classList.remove('active'));
  el.classList.add('active');
  if (document.getElementById('totalBiayaText')) updateTotalBiaya();
}

function pilihKelas(el, tipe) {
  document.querySelectorAll('.kelas-btn').forEach(btn => btn.classList.remove('active'));
  el.classList.add('active');
  window.kelasTerpilih = tipe;
  simpanFormOtomatis();
}

// ========================================
// LOKASI & GPS
// ========================================
function ambilLokasiSaya() {
  if (!navigator.geolocation) {
    showToast('⚠️ Tidak Didukung', 'Perangkat atau browser tidak mendukung lokasi.');
    return;
  }
  const lokasiText = document.getElementById('lokasiTerpilih');
  if (lokasiText) {
    lokasiText.style.display = 'flex';
    lokasiText.innerHTML = '⏳ Mengambil lokasi...';
  }
  navigator.geolocation.getCurrentPosition(
    (pos) => prosesLokasi(parseFloat(pos.coords.latitude.toFixed(5)), parseFloat(pos.coords.longitude.toFixed(5))),
    () => {
      if (lokasiText) {
        lokasiText.style.display = 'flex';
        lokasiText.innerHTML = '❌ Gagal ambil lokasi. Gunakan "Pilih di Peta".';
      }
    },
    { enableHighAccuracy: true, timeout: 10000 }
  );
}

function buatUrlGoogleMaps(asal, tujuan) {
  if (!asal || !tujuan || typeof asal.lat !== 'number' || typeof asal.lng !== 'number' || typeof tujuan.lat !== 'number' || typeof tujuan.lng !== 'number') {
    return '';
  }
  return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(asal.lat + ',' + asal.lng)}&destination=${encodeURIComponent(tujuan.lat + ',' + tujuan.lng)}&travelmode=driving`;
}

function renderInfoLokasiTerpilih(el, jarak, biaya, lokasiMurid, lokasiAsal) {
  if (!el) return;
  const gmapsUrl = buatUrlGoogleMaps(lokasiAsal || getLokasiPengajar(), lokasiMurid);
  const gmapsLink = gmapsUrl
    ? `<a href="${gmapsUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-flex; align-items:center; gap:4px; margin-top:4px; color:var(--primary); font-weight:700; text-decoration:underline;"><i class='bx bx-map-alt'></i> Lihat Rute di Google Maps</a>`
    : '';
  el.style.display = 'flex';
  el.style.flexDirection = 'column';
  el.style.alignItems = 'flex-start';
  el.innerHTML = `<span style="display:inline-flex; align-items:center; gap:6px;"><i class='bx bx-check-circle'></i> Jarak: <strong>${jarak} km</strong> · Transport: <strong>Rp ${Number(biaya || 0).toLocaleString('id-ID')}</strong></span>${gmapsLink}`;
}

function prosesLokasi(lat, lng) {
  const asal = getLokasiPengajar();
  const jarak = hitungJarak(asal.lat, asal.lng, lat, lng);
  const biaya = Math.round(parseFloat(jarak) * BIAYA_PER_KM);
  window.lokasiKoordinat = { lat, lng };
  window.jarakKm = jarak;
  window.biayaTransport = biaya;
  const data = JSON.parse(localStorage.getItem('draftPendaftaran') || '{}');
  data.lokasi = { lat, lng };
  data.lokasiPengajar = asal;
  data.jarak = jarak;
  data.biayaTransport = biaya;
  localStorage.setItem('draftPendaftaran', JSON.stringify(data));
  const lokasiText = document.getElementById('lokasiTerpilih');
  renderInfoLokasiTerpilih(lokasiText, jarak, biaya, data.lokasi, asal);
}

// ========================================
// NAVIGASI & BIAYA
// ========================================
function kirimPesan() {
  simpanFormOtomatis();
  const data = JSON.parse(localStorage.getItem('draftPendaftaran') || '{}');
  if (!data.namaOrtu || !data.namaMurid || !data.noWa) {
    showToast('⚠️ Data Belum Lengkap', 'Lengkapi nama ortu, murid, dan WA.');
    return;
  }
  if (!data.program) {
    showToast('⚠️ Program Belum Dipilih', 'Pilih program belajar terlebih dahulu.');
    return;
  }
  window.location.href = 'biaya.html';
}

function updateTotalBiaya() {
  const metodeEl = document.querySelector('.selection-box.active');
  const metode = metodeEl ? metodeEl.dataset.metode : 'Home visit';
  const data = JSON.parse(localStorage.getItem('draftPendaftaran') || '{}');
  const elTotal = document.getElementById('totalBiayaText');
  const elLes = document.getElementById('rincianLes');
  const elRowTransport = document.getElementById('rowTransport');
  const elLabelTransport = document.getElementById('labelTransport');
  const elNilaiTransport = document.getElementById('rincianTransport');
  if (!elTotal) return;
  const hargaProgram = getHargaProgram(data.program);
  if (elLes) elLes.innerText = 'Rp ' + hargaProgram.toLocaleString('id-ID');
  if (metode === 'Online') {
    elTotal.innerText = 'Rp ' + hargaProgram.toLocaleString('id-ID');
    if (elRowTransport) elRowTransport.style.display = 'none';
  } else {
    const transport = data.biayaTransport || 0;
    elTotal.innerText = 'Rp ' + (hargaProgram + transport).toLocaleString('id-ID');
    if (elRowTransport) {
      elRowTransport.style.display = 'flex';
      if (elLabelTransport) elLabelTransport.innerText = 'Transport (' + (data.jarak || 0) + ' km)';
      if (elNilaiTransport) elNilaiTransport.innerText = 'Rp ' + transport.toLocaleString('id-ID');
    }
  }
}

// ========================================
// SUBMIT PENDAFTARAN (HYBRID: Firestore + localStorage)
// ========================================
async function simpanPendaftaran(tanpaJadwal = false) {
  if (window._sedangMengirim) return;
  const jadwalInput = document.getElementById('jadwal');
  const jadwal = (!tanpaJadwal && jadwalInput) ? jadwalInput.value.trim() : '';
  const metodeEl = document.querySelector('.selection-box.active');
  const metode = metodeEl ? metodeEl.dataset.metode : 'Home visit';
  const data = JSON.parse(localStorage.getItem('draftPendaftaran') || '{}');
  const user = JSON.parse(localStorage.getItem('currentUser') || '{}');

  if (!data.namaMurid || !data.program) {
    showToast('⚠️ Data Tidak Lengkap', 'Lengkapi form pendaftaran terlebih dahulu.');
    return;
  }

  window._sedangMengirim = true;

  data.metode = metode;
  data.jadwal = jadwal || 'Akan didiskusikan';
  data.status = 'Menunggu Konfirmasi';
  data.uid = user.uid || '';
  data.email = user.email || '';
  data.namaPengaju = user.nama || data.namaMurid;
  if (!data.kelas) data.kelas = 'Privat';
  if (!data.lokasiPengajar) data.lokasiPengajar = getLokasiPengajar();

  const hargaProgram = getHargaProgram(data.program);
  data.hargaProgram = hargaProgram;
  if (metode === 'Online') {
    data.biayaTransport = 0;
    data.jarak = null;
    data.totalBiaya = hargaProgram;
  } else {
    data.totalBiaya = hargaProgram + (data.biayaTransport || 0);
  }

  // Simpan ke localStorage (cadangan) dengan ID sementara
  const lokalId = 'L' + Date.now();
  data.lokalId = lokalId;
  data.createdAtLocal = Date.now();
  let riwayat = JSON.parse(localStorage.getItem('riwayatPendaftaran') || '[]');
  riwayat.push(data);
  localStorage.setItem('riwayatPendaftaran', JSON.stringify(riwayat));

  let activeId = lokalId;

  // Simpan ke Firestore jika tersedia
  if (typeof simpanPendaftaranFirestore === 'function') {
    const fsId = await simpanPendaftaranFirestore(data);
    if (fsId) {
      activeId = fsId;
      riwayat = JSON.parse(localStorage.getItem('riwayatPendaftaran') || '[]');
      const idx = riwayat.findIndex(r => r.lokalId === lokalId);
      if (idx !== -1) {
        riwayat[idx].id = fsId;
        localStorage.setItem('riwayatPendaftaran', JSON.stringify(riwayat));
      }
      showToast('✅ Usulan Terkirim', tanpaJadwal ? 'Jadwal akan didiskusikan dengan admin.' : 
        'Data berhasil dikirim ke server!');
    } else {
      showToast('✅ Usulan Terkirim', 'Tersimpan di perangkat (mode offline).');
    }
  } else {
    showToast('✅ Usulan Terkirim', 'Tersimpan di perangkat.');
  }

  localStorage.setItem('lastPendaftaranId', activeId);
  localStorage.removeItem('draftPendaftaran');
  setTimeout(() => {
    window._sedangMengirim = false;
    window.location.href = 'status.html?id=' + encodeURIComponent(activeId);
  }, 1200);
}

// ========================================
// DASHBOARD & LOGOUT
// ========================================
async function doLogout() {
  const user = JSON.parse(localStorage.getItem('currentUser') || '{}');
  const target = user.role === 'pengajar' ? '../login-admin.html' : '../login.html';
  showToast('👋 Sampai Jumpa!', 'Anda telah keluar.', 2000);
  if (typeof logoutUserAuth === 'function') {
    await logoutUserAuth();
  } else {
    localStorage.removeItem('currentUser');
    localStorage.removeItem('draftPendaftaran');
  }
  setTimeout(() => { window.location.href = target; }, 1000);
}

// ========================================
// PASSWORD VISIBILITY TOGGLE
// ========================================
function togglePassword(inputId, btn) {
  const input = document.getElementById(inputId);
  if (!input) return;
  const isHidden = input.type === 'password';
  input.type = isHidden ? 'text' : 'password';
  if (btn) {
    const icon = btn.querySelector('i');
    if (icon) icon.className = isHidden ? 'bx bx-show' : 'bx bx-hide';
    btn.setAttribute('aria-label', isHidden ? 'Sembunyikan password' : 'Lihat password');
  }
}

// ========================================
// TOAST
// ========================================
function showToast(title, message, duration = 3000) {
  const old = document.querySelector('.toast-container');
  if (old) old.remove();
  const container = document.createElement('div');
  container.className = 'toast-container';
  container.innerHTML = `
    <div class="toast">
      <div class="toast-icon"><i class='bx bx-check'></i></div>
      <div class="toast-content">
        <div class="toast-title">${escapeHtml(title)}</div>
        <div class="toast-message">${escapeHtml(message)}</div>
      </div>
      <button class="toast-close" onclick="this.parentElement.parentElement.remove()"><i class='bx bx-x'></i></button>
    </div>`;
  document.body.appendChild(container);
  if (duration > 0) setTimeout(() => {
    const t = container.querySelector('.toast');
    if (t) {
      t.classList.add('hiding');
      setTimeout(() => container.remove(), 300);
    }
  }, duration);
}
