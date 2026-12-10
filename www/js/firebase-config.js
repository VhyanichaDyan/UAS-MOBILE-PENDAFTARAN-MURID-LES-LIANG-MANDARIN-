// Konfigurasi Firebase
const firebaseConfig = {
  apiKey: "AIzaSyDbD14-aVma2rHg5uCMPYgLNJfiOT2qqUE",
  authDomain: "liang-mandarin-app.firebaseapp.com",
  projectId: "liang-mandarin-app",
  storageBucket: "liang-mandarin-app.firebasestorage.app",
  messagingSenderId: "492167567719",
  appId: "1:492167567719:web:d33644e9cce94c39ff37c2"
};

// Inisialisasi Firebase, Auth & Firestore
if (!firebase.apps.length) {
  firebase.initializeApp(firebaseConfig);
}
const db = firebase.firestore();
const auth = (typeof firebase.auth === 'function') ? firebase.auth() : null;

// ===== FIREBASE AUTH + COLLECTION USERS =====
function formatAuthError(err) {
  const code = err && err.code ? err.code : '';
  const map = {
    'auth/email-already-in-use': 'Email sudah terdaftar. Silakan login.',
    'auth/invalid-email': 'Format email tidak valid.',
    'auth/weak-password': 'Password terlalu lemah (minimal 6 karakter).',
    'auth/user-not-found': 'Akun tidak ditemukan.',
    'auth/wrong-password': 'Email atau password salah.',
    'auth/invalid-credential': 'Email atau password salah.',
    'auth/too-many-requests': 'Terlalu banyak percobaan. Coba lagi sebentar.',
    'auth/operation-not-allowed': 'Login Email/Password belum diaktifkan di Firebase Console.',
    'auth/configuration-not-found': 'Firebase Authentication belum diaktifkan di Firebase Console.',
    'auth/network-request-failed': 'Koneksi internet bermasalah.'
  };
  return map[code] || (err && err.message) || 'Terjadi kesalahan autentikasi.';
}

async function daftarUserAuth({ nama, email, password, role = 'murid' }) {
  if (!auth) throw new Error('SDK Firebase Auth belum dimuat.');
  const cred = await auth.createUserWithEmailAndPassword(email, password);
  const uid = cred.user.uid;
  const userEmail = cred.user.email || email;

  await cred.user.updateProfile({ displayName: nama }).catch(() => {});

  const userDoc = {
    uid: uid,
    nama: nama,
    email: userEmail,
    role: role,
    createdAt: firebase.firestore.FieldValue.serverTimestamp()
  };

  await db.collection('users').doc(uid).set(userDoc);

  const sessionUser = { uid: uid, nama: nama, email: userEmail, role: role };
  localStorage.setItem('currentUser', JSON.stringify(sessionUser));
  return sessionUser;
}

async function loginUserAuth({ email, password, expectedRole, fallbackNama }) {
  if (!auth) throw new Error('SDK Firebase Auth belum dimuat.');
  const cred = await auth.signInWithEmailAndPassword(email, password);
  const uid = cred.user.uid;
  const userEmail = cred.user.email || email;

  const docRef = db.collection('users').doc(uid);
  const docSnap = await docRef.get();

  let userData;
  if (docSnap.exists) {
    userData = docSnap.data();
  } else {
    userData = {
      uid: uid,
      nama: fallbackNama || cred.user.displayName || userEmail.split('@')[0],
      email: userEmail,
      role: expectedRole || 'murid',
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    };
    await docRef.set(userData);
  }

  const actualRole = userData.role || 'murid';
  if (expectedRole && actualRole !== expectedRole) {
    await auth.signOut().catch(() => {});
    if (expectedRole === 'pengajar') {
      throw new Error('Akun ini terdaftar sebagai murid, bukan pengajar.');
    }
    throw new Error('Akun ini terdaftar sebagai pengajar. Silakan masuk lewat Login Pengajar.');
  }

  const sessionUser = {
    uid: uid,
    nama: userData.nama || fallbackNama || cred.user.displayName || userEmail.split('@')[0],
    email: userData.email || userEmail,
    role: actualRole
  };
  localStorage.setItem('currentUser', JSON.stringify(sessionUser));
  return sessionUser;
}

async function logoutUserAuth() {
  if (auth) {
    await auth.signOut().catch(() => {});
  }
  localStorage.removeItem('currentUser');
  localStorage.removeItem('draftPendaftaran');
}

// ===== HELPER LOKAL CACHE =====
function getRiwayatLokal() {
  try {
    return JSON.parse(localStorage.getItem('riwayatPendaftaran') || '[]');
  } catch (e) {
    return [];
  }
}

function saveRiwayatLokal(list) {
  localStorage.setItem('riwayatPendaftaran', JSON.stringify(list));
}

function cariItemLokal(riwayat, id) {
  if (id === null || id === undefined) return { item: null, index: -1 };
  const strId = String(id);
  let idx = riwayat.findIndex(r => r.id === strId || r.lokalId === strId);
  if (idx === -1 && /^\d+$/.test(strId)) {
    const numIdx = parseInt(strId, 10);
    if (numIdx >= 0 && numIdx < riwayat.length) idx = numIdx;
  }
  return { item: idx !== -1 ? riwayat[idx] : null, index: idx };
}

// ===== CRUD FIRESTORE + FALLBACK LOKAL =====
async function simpanPendaftaranFirestore(data) {
  try {
    const payload = { ...data };
    delete payload.id;
    if (!payload.uid && auth && auth.currentUser) {
      payload.uid = auth.currentUser.uid;
    }
    const docRef = await db.collection('pendaftaran').add({
      ...payload,
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    console.log('✅ Masuk Firestore! ID:', docRef.id);
    return docRef.id;
  } catch (error) {
    console.error('❌ Firestore error:', error);
    return null;
  }
}

function ambilSemuaPendaftaran(callback) {
  return db.collection('pendaftaran')
    .orderBy('createdAt', 'desc')
    .onSnapshot((snapshot) => {
      const cloudData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      // Pertahankan item lokal yang belum sempat tersinkron ke Firestore
      const lokal = getRiwayatLokal();
      const unsynced = lokal
        .filter(item => !item.id && item.lokalId && !cloudData.some(c => c.lokalId === item.lokalId))
        .reverse();
      const merged = [...unsynced, ...cloudData];
      callback(merged, true);
    }, (error) => {
      console.error('❌ Gagal ambil Firestore, pakai localStorage:', error);
      const lokal = getRiwayatLokal().slice().reverse();
      callback(lokal, false);
    });
}

function ambilPendaftaranByEmail(email, callback) {
  const targetEmail = (email || '').trim().toLowerCase();
  return ambilSemuaPendaftaran((data, fromCloud) => {
    if (!targetEmail) {
      callback(data, fromCloud);
      return;
    }
    const filtered = data.filter(item => {
      const itemEmail = (item.email || '').trim().toLowerCase();
      return itemEmail === targetEmail || (!itemEmail && !fromCloud);
    });
    callback(filtered, fromCloud);
  });
}

async function ambilSatuPendaftaran(id, callback) {
  const strId = id !== null && id !== undefined ? String(id) : '';
  const isFirestoreId = strId && !/^\d+$/.test(strId) && !strId.startsWith('L');

  if (isFirestoreId) {
    try {
      const doc = await db.collection('pendaftaran').doc(strId).get();
      if (doc.exists) {
        callback({ id: doc.id, ...doc.data() }, true);
        return;
      }
    } catch (error) {
      console.error('❌ Gagal ambil Firestore:', error);
    }
  }

  const { item } = cariItemLokal(getRiwayatLokal(), strId);
  callback(item, false);
}

function pantauSatuPendaftaran(id, callback) {
  const strId = id !== null && id !== undefined ? String(id) : '';
  const isFirestoreId = strId && !/^\d+$/.test(strId) && !strId.startsWith('L');

  if (isFirestoreId) {
    return db.collection('pendaftaran').doc(strId).onSnapshot((doc) => {
      if (doc.exists) {
        callback({ id: doc.id, ...doc.data() }, true);
      } else {
        const { item } = cariItemLokal(getRiwayatLokal(), strId);
        callback(item, false);
      }
    }, (error) => {
      console.error('❌ Gagal pantau Firestore:', error);
      const { item } = cariItemLokal(getRiwayatLokal(), strId);
      callback(item, false);
    });
  }

  const { item } = cariItemLokal(getRiwayatLokal(), strId);
  callback(item, false);
  return function() {};
}

async function updateStatusPendaftaran(id, status) {
  const strId = id !== null && id !== undefined ? String(id) : '';
  const isFirestoreId = strId && !/^\d+$/.test(strId) && !strId.startsWith('L');
  let cloudOk = false;

  if (isFirestoreId) {
    try {
      await db.collection('pendaftaran').doc(strId).update({
        status: status,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      });
      cloudOk = true;
    } catch (error) {
      console.error('❌ Update Firestore error:', error);
    }
  }

  // Sinkronkan juga ke cache lokal jika item ada di localStorage
  const riwayat = getRiwayatLokal();
  const { index } = cariItemLokal(riwayat, strId);
  let localOk = false;
  if (index !== -1) {
    riwayat[index].status = status;
    saveRiwayatLokal(riwayat);
    localOk = true;
  }

  return cloudOk || localOk;
}

async function updateStatusLokal(index, status) {
  const riwayat = getRiwayatLokal();
  if (riwayat[index]) {
    riwayat[index].status = status;
    saveRiwayatLokal(riwayat);
    return true;
  }
  return false;
}

// ===== PENGATURAN PENGAJAR (LOKASI & JADWAL) =====
const DEFAULT_JADWAL_PENGAJAR = [
  { hari: 'Senin', jam: '15.00 – 20.00' },
  { hari: 'Rabu', jam: '16.00 – 20.00' },
  { hari: 'Sabtu', jam: '09.00 – 17.00' }
];

function getLokasiPengajarLocal() {
  try {
    const saved = JSON.parse(localStorage.getItem('lokasiPengajar') || 'null');
    if (saved && typeof saved.lat === 'number' && typeof saved.lng === 'number') {
      return saved;
    }
  } catch (e) {}
  return { lat: -7.5533559203640515, lng: 110.7771739951989 };
}

async function ambilLokasiPengajarCloud() {
  try {
    const doc = await db.collection('pengaturan').doc('pengajar').get();
    if (doc.exists) {
      const data = doc.data();
      if (data && data.lokasi && typeof data.lokasi.lat === 'number' && typeof data.lokasi.lng === 'number') {
        localStorage.setItem('lokasiPengajar', JSON.stringify(data.lokasi));
        return data.lokasi;
      }
    }
  } catch (e) {
    console.warn('ℹ️ Gagal ambil lokasi pengajar dari Firestore, pakai lokal:', e.message);
  }
  return getLokasiPengajarLocal();
}

async function simpanLokasiPengajar(lat, lng) {
  const koordinat = { lat: parseFloat(lat), lng: parseFloat(lng) };
  localStorage.setItem('lokasiPengajar', JSON.stringify(koordinat));
  try {
    await db.collection('pengaturan').doc('pengajar').set({
      lokasi: koordinat,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true });
    return true;
  } catch (e) {
    console.warn('ℹ️ Lokasi tersimpan lokal (Firestore pengaturan dilewati):', e.message);
    return false;
  }
}

function getJadwalPengajarLocal() {
  try {
    const saved = JSON.parse(localStorage.getItem('jadwalPengajar') || 'null');
    if (Array.isArray(saved) && saved.length > 0) return saved;
  } catch (e) {}
  return DEFAULT_JADWAL_PENGAJAR;
}

async function simpanJadwalPengajar(jadwalList) {
  localStorage.setItem('jadwalPengajar', JSON.stringify(jadwalList));
  try {
    await db.collection('pengaturan').doc('pengajar').set({
      jadwal: jadwalList,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true });
    return true;
  } catch (e) {
    console.warn('ℹ️ Jadwal tersimpan lokal:', e.message);
    return false;
  }
}
