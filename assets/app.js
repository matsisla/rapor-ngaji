// Ganti dengan URL Web App (/exec) dari deployment Apps Script Copy of Rapor_Ngaji_V1
const API_URL = 'https://script.google.com/macros/s/AKfycbx16j1rEGWB69ASPSakXT6HfHiWnTvIYW0c9JluhgjNWv2lpMSH7HMUR_9g_46R32SC/exec';

const state = {
  token: sessionStorage.getItem('rapor_token') || '',
  user: null,
  semester: null,
  identitas: [],
  siswa: [],
  nilaiMap: new Map(),
  selectedNoInduk: ''
};

const els = {
  loginView: document.getElementById('loginView'),
  appView: document.getElementById('appView'),
  loginForm: document.getElementById('loginForm'),
  semesterSelect: document.getElementById('semesterSelect'),
  usernameInput: document.getElementById('usernameInput'),
  passwordInput: document.getElementById('passwordInput'),
  loginError: document.getElementById('loginError'),
  sessionBadge: document.getElementById('sessionBadge'),
  toggleLockBtn: document.getElementById('toggleLockBtn'),
  logoutBtn: document.getElementById('logoutBtn'),
  kelompokFilter: document.getElementById('kelompokFilter'),
  searchInput: document.getElementById('searchInput'),
  studentTbody: document.getElementById('studentTbody'),
  statusBanner: document.getElementById('statusBanner'),
  printStudentBtn: document.getElementById('printStudentBtn'),
  printGroupBtn: document.getElementById('printGroupBtn'),
  printArea: document.getElementById('printArea')
};

async function apiPost(payload) {
  // Menggunakan text/plain mengurangi preflight CORS pada Apps Script Web App
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload)
  });
  return res.json();
}

async function loadSemesters() {
  try {
    const res = await fetch(`${API_URL}?action=semesters`);
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || 'Gagal memuat semester');

    els.semesterSelect.innerHTML = data.semesters
      .map(s => `<option value="${s.semester_id}">${s.label} (${s.status})</option>`)
      .join('');
  } catch (err) {
    els.semesterSelect.innerHTML = '<option value="2026_1">2026/2027 - Ganjil (Default)</option>';
  }
}

els.loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  els.loginError.hidden = true;

  const res = await apiPost({
    action: 'login',
    username: els.usernameInput.value.trim(),
    password: els.passwordInput.value,
    semester_id: els.semesterSelect.value
  });

  if (!res.ok) {
    els.loginError.textContent = res.error || 'Login gagal.';
    els.loginError.hidden = false;
    return;
  }

  state.token = res.token;
  state.user = res.user;
  state.semester = res.semester;
  sessionStorage.setItem('rapor_token', res.token);

  await enterApp();
});

async function enterApp() {
  els.loginView.hidden = true;
  els.appView.hidden = false;

  const isAdmin = state.user.role === 'admin';
  els.sessionBadge.textContent = `${state.user.nama_lengkap} • ${state.user.role} • ${state.semester.label} (${state.semester.status})`;
  els.toggleLockBtn.hidden = !isAdmin;
  updateLockButtonText();

  const data = await apiPost({ action: 'getInitialData', token: state.token });
  if (!data.ok) {
    logout();
    return;
  }

  state.identitas = data.identitas || [];
  state.siswa = data.siswa || [];
  state.nilaiMap.clear();

  (data.nilai || []).forEach(row => {
    try {
      state.nilaiMap.set(String(row.no_induk).trim(), JSON.parse(row.payload_json || '{}'));
    } catch (_) {
      state.nilaiMap.set(String(row.no_induk).trim(), {});
    }
  });

  populateKelompokFilter(isAdmin, data.kelompok_akses);
  renderTable();
}

function updateLockButtonText() {
  const isOpen = state.semester.status === 'OPEN';
  els.toggleLockBtn.textContent = isOpen ? 'Kunci Semester' : 'Buka Semester';
}

els.toggleLockBtn.addEventListener('click', async () => {
  const nextStatus = state.semester.status === 'OPEN' ? 'LOCKED' : 'OPEN';
  const res = await apiPost({
    action: 'toggleSemester',
    token: state.token,
    semester_id: state.semester.semester_id,
    status: nextStatus
  });
  if (res.ok) {
    state.semester.status = res.status;
    updateLockButtonText();
    els.sessionBadge.textContent = `${state.user.nama_lengkap} • ${state.user.role} • ${state.semester.label} (${state.semester.status})`;
    renderTable();
    els.statusBanner.textContent = `Status semester diubah menjadi ${res.status}.`;
  }
});

function populateKelompokFilter(isAdmin, akses) {
  const groups = [...new Set(state.siswa.map(s => String(s.KELOMPOK || s.kelompok || '').trim()).filter(Boolean))].sort();
  if (isAdmin) {
    els.kelompokFilter.innerHTML = `<option value="ALL">Semua Kelompok</option>` + groups.map(g => `<option value="${g}">Kelompok ${g}</option>`).join('');
  } else {
    els.kelompokFilter.innerHTML = `<option value="${akses}">Kelompok ${akses}</option>`;
  }
}

function getFilteredStudents() {
  const grp = els.kelompokFilter.value;
  const q = els.searchInput.value.trim().toLowerCase();
  return state.siswa.filter(s => {
    const sGrp = String(s.KELOMPOK || s.kelompok || '').trim();
    const nis = String(s.NO_INDUK || s.no_induk || s.NIS || '').trim();
    const nama = String(s.NAMA || s.nama || '').trim();
    const matchGrp = !grp || grp === 'ALL' || sGrp === grp;
    const matchQ = !q || nama.toLowerCase().includes(q) || nis.toLowerCase().includes(q);
    return matchGrp && matchQ;
  });
}

function renderTable() {
  const locked = state.semester.status !== 'OPEN';
  const rows = getFilteredStudents();

  els.studentTbody.innerHTML = rows.map(s => {
    const grp = String(s.KELOMPOK || s.kelompok || '').trim();
    const nis = String(s.NO_INDUK || s.no_induk || s.NIS || '').trim();
    const nama = String(s.NAMA || s.nama || '').trim();
    const payload = state.nilaiMap.get(nis) || {};
    const selectedClass = nis === state.selectedNoInduk ? 'selected' : '';

    return `
      <tr class="${selectedClass}" data-nis="${nis}">
        <td>${grp}</td>
        <td>${nis}</td>
        <td>${nama}</td>
        <td><input data-field="target" value="${escapeAttr(payload.target || '')}" ${locked ? 'disabled' : ''} /></td>
        <td><input data-field="surah" value="${escapeAttr(payload.surah || '')}" ${locked ? 'disabled' : ''} /></td>
        <td><input data-field="catatan" value="${escapeAttr(payload.catatan || '')}" ${locked ? 'disabled' : ''} /></td>
        <td><button class="btn-primary save-row-btn" ${locked ? 'disabled' : ''}>Simpan</button></td>
      </tr>
    `;
  }).join('');

  els.studentTbody.querySelectorAll('tr').forEach(tr => {
    tr.addEventListener('click', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'BUTTON') return;
      state.selectedNoInduk = tr.dataset.nis;
      els.printStudentBtn.disabled = !state.selectedNoInduk;
      renderTable();
    });

    tr.querySelector('.save-row-btn').addEventListener('click', async (e) => {
      e.stopPropagation();
      const nis = tr.dataset.nis;
      const student = state.siswa.find(s => String(s.NO_INDUK || s.no_induk || s.NIS || '').trim() === nis);
      const grp = String(student.KELOMPOK || student.kelompok || '').trim();
      const nama = String(student.NAMA || student.nama || '').trim();
      const payload = {
        target: tr.querySelector('[data-field="target"]').value.trim(),
        surah: tr.querySelector('[data-field="surah"]').value.trim(),
        catatan: tr.querySelector('[data-field="catatan"]').value.trim()
      };

      const res = await apiPost({
        action: 'saveNilai',
        token: state.token,
        kelompok: grp,
        no_induk: nis,
        nama_format: `${grp}-${nama}`,
        payload
      });

      if (res.ok) {
        state.nilaiMap.set(nis, payload);
        els.statusBanner.textContent = `Nilai ${nama} (${nis}) tersimpan.`;
      } else {
        els.statusBanner.textContent = `Gagal simpan: ${res.error}`;
      }
    });
  });
}

function buildPrintPages(students) {
  const meta = state.identitas[0] || {};
  const yayasan = meta.YAYASAN || 'YAYASAN ISLAMIYAH NGUWOK';
  const madrasah = meta.NAMA_MADRASAH || 'MADRASAH TSANAWIYAH ISLAMIYAH NGUWOK';
  const alamat = meta.ALAMAT || 'Jl. Raya Jombang No. 02 Nguwok, Kec. Modo, Kab. Lamongan';

  return students.map(s => {
    const grp = String(s.KELOMPOK || s.kelompok || '').trim();
    const nis = String(s.NO_INDUK || s.no_induk || s.NIS || '').trim();
    const nama = String(s.NAMA || s.nama || '').trim();
    const kelas = String(s.KELAS || s.kelas || '').trim();
    const payload = state.nilaiMap.get(nis) || {};

    const kopHtml = `
      <div class="kop-surat">
        <img src="images/logo-kemenag.png" alt="Logo Kemenag" />
        <div class="kop-tengah">
          <div class="yayasan">${yayasan}</div>
          <div class="madrasah">${madrasah}</div>
          <div class="meta">SEMESTER: ${state.semester.semester} | TA: ${state.semester.ta}</div>
          <div class="alamat">${alamat}</div>
        </div>
        <img src="images/logo-madrasah.png" alt="Logo Madrasah" />
      </div>
    `;

    return `
      <div class="rapor-page">
        ${kopHtml}
        <div class="judul-box">LAPORAN CAPAIAN TAHFIDZ &amp; TAHSIN - HALAMAN 1</div>
        <table class="identitas-table">
          <tr><td><strong>Nama</strong>: ${nama}</td><td><strong>Kelompok</strong>: ${grp}</td></tr>
          <tr><td><strong>NIS</strong>: ${nis}</td><td><strong>Kelas / Semester</strong>: ${kelas} / ${state.semester.label}</td></tr>
        </table>
        <table class="nilai-table" style="margin-top:12px;">
          <thead><tr><th>Target / Jilid</th><th>Catatan Pembimbing</th></tr></thead>
          <tbody><tr><td>${escapeHtml(payload.target || '-')}</td><td>${escapeHtml(payload.catatan || '-')}</td></tr></tbody>
        </table>
      </div>
      <div class="rapor-page">
        ${kopHtml}
        <div class="judul-box">LAPORAN HASIL CAPAIAN PROGRAM TAHFIDZ DAN TAHSIN - HALAMAN 2</div>
        <table class="nilai-table">
          <thead><tr><th>Capaian Hafalan Surah Pendek</th></tr></thead>
          <tbody><tr><td>${escapeHtml(payload.surah || '-')}</td></tr></tbody>
        </table>
      </div>
    `;
  }).join('');
}

els.printStudentBtn.addEventListener('click', () => {
  const target = state.siswa.find(s => String(s.NO_INDUK || s.no_induk || s.NIS || '').trim() === state.selectedNoInduk);
  if (!target) return;
  els.printArea.innerHTML = buildPrintPages([target]);
  window.print();
});

els.printGroupBtn.addEventListener('click', () => {
  const rows = getFilteredStudents();
  if (!rows.length) return;
  els.printArea.innerHTML = buildPrintPages(rows);
  window.print();
});

els.kelompokFilter.addEventListener('change', renderTable);
els.searchInput.addEventListener('input', renderTable);

async function logout() {
  await apiPost({ action: 'logout', token: state.token });
  sessionStorage.removeItem('rapor_token');
  state.token = '';
  els.appView.hidden = true;
  els.loginView.hidden = false;
}
els.logoutBtn.addEventListener('click', logout);

loadSemesters();

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}
function escapeAttr(str) {
  return escapeHtml(str);
}