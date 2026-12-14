/* Input Sample In / Sample Out dari menu Barang Diminta → Inventory Adjustment di Zahir.
   Satu-satunya bagian dashboard yang menulis ke Zahir. Sample In = qty positif (stok bertambah), Sample Out = qty negatif (stok berkurang).
   Dimuat setelah app.js; memakai utilitas app.js ($, api, esc, toast, ask, IZIN, HAL, st, coKey, L, num, rp, qf, ymd). */
'use strict';

let SM = { jenis: 'in', master: null, masterKey: '', baris: [], kunci: '', deskOtomatis: true, kirim: false };

// tombol hanya tampil di menu Barang Diminta dan bila peran boleh input sample
function aturAksiSample() {
  const diSample = !!HAL && HAL.cq === 'lap:sample';
  $('#aksiSample').classList.toggle('hide', !(diSample && IZIN && IZIN.sample));
  $('#kpis').classList.toggle('hide', diSample); $('#charts').classList.toggle('hide', diSample);
}
$$('[data-sample]').forEach(b => b.onclick = () => bukaSample(b.dataset.sample));

const smSimpanan = { get: k => L.get('sm.' + k + '.' + coKey()) || '', set: (k, v) => L.set('sm.' + k + '.' + coKey(), v || '') };
const opsi = (list, pilih, kosong) => (kosong != null ? `<option value="">${esc(kosong)}</option>` : '') + list.map(x => `<option value="${esc(x.id)}"${x.id === pilih ? ' selected' : ''}>${esc(x.code && x.code !== x.name ? x.code + ' · ' + x.name : x.name)}</option>`).join('');
const pilihAda = (list, ...calon) => calon.find(c => c && list.some(x => x.id === c)) || '';

// data master diambil satu per satu (Zahir memutus permintaan paralel) dan disimpan selama halaman terbuka
async function muatMaster() {
  if (SM.master && SM.masterKey === coKey() && Date.now() - (SM.masterAt || 0) < 60000) return SM.master;
  const m = {};
  for (const [k, ep] of [['gudang', 'gudang'], ['dept', 'departemen'], ['proyek', 'proyek'], ['akun', 'akun'], ['produk', 'produk']]) {
    $('#smSub').textContent = 'Mengambil data ' + ep + ' dari Zahir…';
    m[k] = (await api('/master/' + ep)).results || [];
  }
  try { $('#smSub').textContent = 'Mengambil nilai bawaan…'; m.bawaan = await api('/master/bawaan'); } catch { m.bawaan = {}; }
  m.produk.sort((a, b) => String(a.code || a.name).localeCompare(String(b.code || b.name), 'id', { numeric: true }));
  SM.master = m; SM.masterKey = coKey(); SM.masterAt = Date.now(); return m;
}

// dok = dokumen dari GET /sample/:id untuk MENGUBAH transaksi; tanpa dok = transaksi baru
async function bukaSample(jenis, dok = null) {
  if (!IZIN || !IZIN.sample) return toast('Peran Anda tidak memiliki izin input sample');
  SM = { ...SM, jenis, edit: dok, baris: [], kunci: (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random()), deskOtomatis: !dok, kirim: false };
  const masuk = jenis === 'in';
  $('#smJudul').textContent = (dok ? 'Edit ' : '') + (masuk ? 'Sample In' : 'Sample Out') + (dok && dok.nomor ? ' · ' + dok.nomor : '');
  $('#smSimpan').textContent = dok ? 'Simpan perubahan' : 'Simpan ke Zahir';
  $('#smCatatan').innerHTML = masuk ? 'Sample In dicatat ke Zahir dengan jumlah <b>positif</b> (stok bertambah).'
    : 'Sample Out dicatat ke Zahir dengan jumlah <b>negatif</b> (stok berkurang). Isi <b>1</b> atau <b>-1</b>, hasilnya sama: keluar 1.';
  $('#smErr').textContent = ''; $('#smBaris').innerHTML = ''; $('#smSimpan').disabled = true;
  $('#smTanggal').value = ymd(new Date()); $('#smNomor').value = ''; $('#smDesk').value = ''; $('#smDeskAwal').textContent = (masuk ? 'Sample In' : 'Sample Out') + ',';
  $('#dlgSample').showModal();
  try {
    const m = await muatMaster(), b = m.bawaan || {};
    $('#smGudang').innerHTML = opsi(m.gudang, pilihAda(m.gudang, smSimpanan.get('gudang'), b.warehouse?.id), '— pilih gudang —');
    $('#smDept').innerHTML = opsi(m.dept, pilihAda(m.dept, smSimpanan.get('dept'), b.department?.id), '— tanpa departemen —');
    // salesman: daftar proyek hanya proyeknya sendiri (disaring server) dan wajib dipilih
    $('#smProyek').innerHTML = IZIN.terbatas ? opsi(m.proyek, pilihAda(m.proyek, smSimpanan.get('proyek')) || m.proyek[0]?.id || '', null)
      : opsi(m.proyek, pilihAda(m.proyek, smSimpanan.get('proyek'), b.project?.id), '— tanpa proyek —');
    if (IZIN.terbatas && !m.proyek.length) $('#smErr').textContent = 'Proyek Anda tidak ditemukan di Zahir. Hubungi Admin dashboard.';
    if (b.number && !$('#smNomor').value) $('#smNomor').placeholder = 'Otomatis (mis. ' + b.number + ')';
    if (dok) isiDariDokumen(m, dok); else { deskBawaan(); tambahBaris(); }
    $('#smSub').textContent = dok ? `Status di Zahir: ${STATUS_S(dok.status)} · perubahan disimpan ke dokumen yang sama.` : 'Dokumen dibuat di Zahir sebagai Draft, atas nama akun yang sedang login.';
    hiasPilih(); $('#smSimpan').disabled = false;
  } catch (e) { $('#smSub').textContent = ''; $('#smErr').textContent = 'Data master tidak bisa diambil: ' + e.message; }
}

function deskBawaan() {
  if (!SM.deskOtomatis) return;
  const g = $('#smGudang').selectedOptions[0];
  $('#smDesk').value = g && g.value ? g.textContent.replace(/^.* · /, '') : '';   // awalan "Sample In/Out," tetap, tampil di depan kolom
}
$('#smGudang').addEventListener('change', deskBawaan);
$('#smDesk').addEventListener('input', () => { SM.deskOtomatis = false; });

// ---- baris barang ----
function tambahBaris() {
  const m = SM.master; if (!m) return;
  const akunBawaan = pilihAda(m.akun, smSimpanan.get('akun.' + SM.jenis), m.bawaan?.line_items?.[0]?.account?.id, m.bawaan?.account?.id);
  SM.baris.push({ produk: null, akun: akunBawaan, qty: '', satuan: '' });
  gambarBaris();
  const inp = $$('#smBaris input[data-f=produk]'); if (inp.length) inp[inp.length - 1].focus();
}
function gambarBaris() {
  const m = SM.master, keluar = SM.jenis === 'out';
  $('#smBaris').innerHTML = SM.baris.map((b, i) => {
    return `<tr data-i="${i}">
      <td class="muted">${i + 1}</td>
      <td class="sm-produk"><div class="sm-cb"><input data-f="produk" placeholder="Pilih kode barang…" value="${esc(b.produk ? labelProduk(b.produk) : b.cari || '')}" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="smPanel"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></div></td>
      <td><select data-f="akun" data-cari="akun">${opsi(m.akun, b.akun, '— pilih akun —')}</select></td>
      <td class="num"><span class="sm-qty${keluar ? ' keluar' : ''}">${keluar ? '<i aria-hidden="true">−</i>' : '<i aria-hidden="true">+</i>'}<input data-f="qty" type="number"${keluar ? '' : ' min="0"'} step="any" inputmode="decimal" value="${esc(b.qty)}" placeholder="0" aria-label="${keluar ? 'Jumlah keluar' : 'Jumlah masuk'}"></span></td>
      <td><select data-f="satuan"${b.produk ? '' : ' disabled'}>${b.produk ? b.produk.units.map(u => `<option value="${esc(u.id)}"${u.id === b.satuan ? ' selected' : ''}>${esc(u.name)}</option>`).join('') : '<option value="">—</option>'}</select></td>
      <!-- harga pokok tidak diisi di sini: Zahir mengisinya otomatis -->
      <td><button class="icon-btn sm-hapus" type="button" data-hapus="${i}" aria-label="Hapus baris" title="Hapus baris"><svg viewBox="0 0 24 24"><path d="M5 7h14M10 11v6M14 11v6M6 7l1 12h10l1-12M9 7V4h6v3"/></svg></button></td></tr>`;
  }).join('');
  hiasPilih($('#smBaris'));
}
// jumlah yang diketik: Sample Out boleh diisi 1 atau -1 (dua-duanya = keluar 1); Sample In harus positif
const qtyEfektif = b => SM.jenis === 'out' ? Math.abs(num(b.qty)) : num(b.qty);
// Zahir mewajibkan unit_cost untuk qty positif (Sample In): dikirim otomatis = HPP produk × konversi satuan yang dipilih.
// Sample Out tidak mengirim harga; Zahir menghitung harga pokok barang keluar sendiri.
// barang tanpa HPP (HPP terakhir 0 / kosong): harga pokok otomatis 0,01 supaya Zahir tetap menerima Sample In
const HPP_MIN = 0.01;
const hargaMin = v => { v = num(v); return v > 0 ? v : HPP_MIN; };
const hargaOtomatis = b => { if (SM.jenis !== 'in' || !b.produk) return undefined; const u = b.produk.units.find(x => x.id === b.satuan); return hargaMin(Math.round(num(b.produk.hpp) * (u ? num(u.konversi) || 1 : 1) * 100) / 100); };
const labelProduk = p => (p.code && p.code !== p.name ? p.code + ' — ' : '') + p.name;

$('#smBaris').addEventListener('input', e => {
  const tr = e.target.closest('tr'); if (!tr) return; const b = SM.baris[+tr.dataset.i], f = e.target.dataset.f;
  if (f === 'produk') { b.produk = null; b.cari = e.target.value; bukaPanel(e.target); return; }
  if (f === 'qty') b.qty = e.target.value;
});
$('#smBaris').addEventListener('change', e => {
  const tr = e.target.closest('tr'); if (!tr) return; const b = SM.baris[+tr.dataset.i], f = e.target.dataset.f;
  if (f === 'akun' || f === 'satuan') b[f] = e.target.value;
  if (f === 'satuan') delete b.hargaAsli;   // satuan berubah: harga pokok lama tidak berlaku lagi
});
$('#smBaris').addEventListener('click', e => {
  const h = e.target.closest('[data-hapus]'); if (!h) return;
  SM.baris.splice(+h.dataset.hapus, 1); if (!SM.baris.length) return tambahBaris(); gambarBaris();
});
$('#smTambah').onclick = () => tambahBaris();

// ---- dropdown produk: klik untuk melihat SEMUA kode barang, ketik untuk menyaring, panah + Enter untuk memilih ----
const PANEL_MAKS = 300;
let PANEL = { inp: null, isi: [], aktif: 0 };
function bukaPanel(inp) {
  if (!$('#smCari').hidden) $('#smCari').hidden = true;   // hanya satu daftar terbuka
  const q = inp.value.trim().toLowerCase(), semua = SM.master?.produk || [];
  const dipilih = SM.baris[+inp.closest('tr').dataset.i]?.produk;
  const cocok = q && !(dipilih && inp.value === labelProduk(dipilih)) ? semua.filter(p => (p.code + ' ' + p.name).toLowerCase().includes(q)) : semua;
  PANEL = { inp, isi: cocok.slice(0, PANEL_MAKS), aktif: 0 };
  const el = $('#smPanel');
  el.innerHTML = (PANEL.isi.length ? PANEL.isi.map((p, i) => `<li role="option" data-p="${i}"${i === 0 ? ' class="on"' : ''}><b>${esc(p.code || '—')}</b><span>${esc(p.name)}</span></li>`).join('') : '<li class="kosong">Tidak ada produk yang cocok.</li>')
    + (cocok.length > PANEL_MAKS ? `<li class="kosong">${n0(cocok.length - PANEL_MAKS)} produk lain — ketik untuk menyaring.</li>` : '');
  const r = inp.getBoundingClientRect(), bawah = innerHeight - r.bottom;
  Object.assign(el.style, { left: r.left + 'px', width: Math.max(r.width, 360) + 'px', top: (bawah > 260 ? r.bottom + 4 : Math.max(8, r.top - 264)) + 'px' });
  el.hidden = false; inp.setAttribute('aria-expanded', 'true'); el.scrollTop = 0;
}
function tutupPanel() { $('#smPanel').hidden = true; if (PANEL.inp) PANEL.inp.setAttribute('aria-expanded', 'false'); PANEL.inp = null; }
function pilihPanel(i) {
  const p = PANEL.isi[i], inp = PANEL.inp; if (!p || !inp) return;
  const b = SM.baris[+inp.closest('tr').dataset.i]; tutupPanel(); pasangProduk(b, p);
}
function sorotPanel(i) {
  const li = $$('#smPanel li[data-p]'); if (!li.length) return;
  PANEL.aktif = (i + li.length) % li.length; li.forEach((x, k) => x.classList.toggle('on', k === PANEL.aktif)); li[PANEL.aktif].scrollIntoView({ block: 'nearest' });
}
$('#smBaris').addEventListener('focusin', e => { if (e.target.dataset.f === 'produk') { e.target.select(); bukaPanel(e.target); } });
$('#smBaris').addEventListener('click', e => { const cb = e.target.closest('.sm-cb'); if (cb) { const inp = cb.querySelector('input'); if (PANEL.inp !== inp) { inp.focus(); bukaPanel(inp); } } });
$('#smBaris').addEventListener('keydown', e => {
  if (e.target.dataset.f !== 'produk') return;
  if ($('#smPanel').hidden && e.key === 'ArrowDown') { bukaPanel(e.target); e.preventDefault(); return; }
  if ($('#smPanel').hidden) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sorotPanel(PANEL.aktif + (e.key === 'ArrowDown' ? 1 : -1)); }
  else if (e.key === 'Enter') { e.preventDefault(); pilihPanel(PANEL.aktif); }
  else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); tutupPanel(); }
  else if (e.key === 'Tab') tutupPanel();
});
$('#smPanel').addEventListener('mousedown', e => { const li = e.target.closest('li[data-p]'); if (li) { e.preventDefault(); pilihPanel(+li.dataset.p); } });
$('#dlgSample').addEventListener('mousedown', e => { if (!$('#smPanel').hidden && !e.target.closest('#smPanel') && !e.target.closest('.sm-cb')) tutupPanel(); });
$('#dlgSample').addEventListener('cancel', e => { if (!$('#smPanel').hidden) { e.preventDefault(); tutupPanel(); } });
$('#dlgSample').addEventListener('close', tutupPanel);
$('.sm-isi').addEventListener('scroll', () => { if (PANEL.inp) bukaPanel(PANEL.inp); });
function pasangProduk(b, p) {
  delete b.hargaAsli; b.produk = p; b.cari = ''; b.satuan = p.units[0]?.id || '';
  if (!b.akun && p.persediaan && SM.master.akun.some(a => a.id === p.persediaan)) b.akun = p.persediaan;
  gambarBaris();
  const tr = $(`#smBaris tr[data-i="${SM.baris.indexOf(b)}"]`); if (tr) tr.querySelector('[data-f=qty]').focus();
}

// ---- simpan ----
$('#fSample').addEventListener('submit', async e => {
  e.preventDefault(); if (SM.kirim) return;
  $('#smErr').textContent = '';
  const isi = SM.baris.filter(b => b.produk || b.cari || b.qty !== '');
  const salah = [];
  if (!$('#smGudang').value) salah.push('Gudang wajib dipilih.');
  if (!$('#smTanggal').value) salah.push('Tanggal wajib diisi.');
  if (!isi.length) salah.push('Isi minimal satu barang.');
  isi.forEach((b, i) => {
    if (!b.produk) salah.push(`Baris ${i + 1}: pilih produk dari daftar.`);
    if (!b.akun) salah.push(`Baris ${i + 1}: pilih akun.`);
    if (!(qtyEfektif(b) > 0)) salah.push(`Baris ${i + 1}: ` + (SM.jenis === 'in' && num(b.qty) < 0 ? 'Sample In tidak boleh negatif; untuk mengurangi stok pakai Sample Out.' : 'jumlah tidak boleh 0.'));
  });
  if (salah.length) { $('#smErr').textContent = salah.join('\n'); return; }
  const keluar = SM.jenis === 'out', totalQty = isi.reduce((s, b) => s + qtyEfektif(b), 0), g = $('#smGudang').selectedOptions[0].textContent;
  if (!await ask(SM.edit ? `Simpan perubahan ${SM.edit.nomor || ''} ke Zahir?\n\n${isi.length} barang, total ${keluar ? '−' : '+'}${qf(totalQty)} unit, gudang ${g}.` : `Simpan ${keluar ? 'Sample Out' : 'Sample In'} ke Zahir?\n\n${isi.length} barang, total ${keluar ? '−' : '+'}${qf(totalQty)} unit, gudang ${g}.\nStok akan ${keluar ? 'BERKURANG' : 'BERTAMBAH'}. Dokumen ini tercatat di Zahir dan hanya bisa diubah/dihapus dari Zahir.`)) return;
  SM.kirim = true; $('#smSimpan').disabled = true; $('#smSimpan').textContent = 'Menyimpan…';
  try {
    const r = await api(SM.edit ? '/sample/' + encodeURIComponent(SM.edit.id) : '/sample', { method: SM.edit ? 'PUT' : 'POST', body: JSON.stringify({
      kunci: SM.kunci, jenis: SM.jenis, tanggal: $('#smTanggal').value, nomor: $('#smNomor').value.trim(), deskripsi: $('#smDesk').value.trim(),
      gudang: $('#smGudang').value, departemen: $('#smDept').value, proyek: $('#smProyek').value,
      baris: isi.map(b => ({ id: b.id || '', produk: b.produk.id, akun: b.akun, qty: qtyEfektif(b), satuan: b.satuan, harga: SM.jenis === 'in' && b.hargaAsli !== undefined && b.hargaAsli !== '' ? hargaMin(b.hargaAsli) : hargaOtomatis(b) })) }) });   // Sample In: harga pokok lama atau HPP produk; Sample Out: tanpa harga
    smSimpanan.set('gudang', $('#smGudang').value); smSimpanan.set('dept', $('#smDept').value); smSimpanan.set('proyek', $('#smProyek').value);
    if (isi[0]?.akun) smSimpanan.set('akun.' + SM.jenis, isi[0].akun);
    $('#dlgSample').close();
    toast(SM.edit ? `Perubahan ${r.nomor || SM.edit.nomor || ''} tersimpan di Zahir` : `${keluar ? 'Sample Out' : 'Sample In'} tersimpan di Zahir sebagai Draft${r.nomor ? ': ' + r.nomor : ''}`);
    // riwayat sample diambil ulang supaya dokumen baru langsung terlihat
    for (const k of [...CACHE.keys()]) if (k.includes('|lap:sample|')) CACHE.delete(k);
    if (HAL && HAL.cq === 'lap:sample') tampil();
  } catch (er) {
    $('#smErr').textContent = er.message;
  } finally { SM.kirim = false; $('#smSimpan').disabled = false; $('#smSimpan').textContent = SM.edit ? 'Simpan perubahan' : 'Simpan ke Zahir'; }
});

// ---- ubah transaksi sample yang sudah ada ----
function isiDariDokumen(m, dok) {
  const pastikan = (sel, id, nama) => { if (id && ![...sel.options].some(o => o.value === id)) sel.insertAdjacentHTML('beforeend', `<option value="${esc(id)}">${esc(nama || id)}</option>`); sel.value = id || ''; };
  pastikan($('#smGudang'), dok.gudang); pastikan($('#smDept'), dok.departemen); pastikan($('#smProyek'), dok.proyek);
  $('#smTanggal').value = dok.tanggal || ymd(new Date()); $('#smNomor').value = dok.nomor || '';
  $('#smDesk').value = String(dok.deskripsi || '').replace(/^\s*sample\s*(in|out)\b[\s,.:;-]*/i, '');
  SM.baris = (dok.baris || []).map(x => {
    let p = m.produk.find(q => q.id === x.produk.id);
    if (!p) p = { id: x.produk.id, code: x.produk.code, name: x.produk.name || x.produk.code || '(produk)', units: [], hpp: 0 };
    if (x.satuan && !p.units.some(u => u.id === x.satuan)) p = { ...p, units: [...p.units, { id: x.satuan, name: x.satuanNama || 'satuan', konversi: 1 }] };
    return { id: x.id, produk: p, akun: x.akun, qty: String(x.qty), satuan: x.satuan || p.units[0]?.id || '', hargaAsli: x.harga };
  });
  if (!SM.baris.length) tambahBaris(); else gambarBaris();
  hiasPilih();
}
async function editSample(id) {
  if (!IZIN || !IZIN.sample) return toast('Peran Anda tidak memiliki izin mengubah sample');
  try { toast('Mengambil dokumen dari Zahir…'); const dok = await api('/sample/' + encodeURIComponent(id)); await bukaSample(dok.jenis, dok); }
  catch (e) { toast('Dokumen tidak bisa dibuka: ' + e.message); }
}
// tombol Edit di daftar transaksi (fase capture supaya klik baris tidak ikut membuka rincian)
$('#dBody').addEventListener('click', e => { const b = e.target.closest('[data-sm-edit]'); if (!b) return; e.stopPropagation(); e.preventDefault(); editSample(b.dataset.smEdit); }, true);

// ---- pencari untuk gudang, departemen, proyek & akun (seperti pemilih di Zahir): ketik untuk menyaring, ⟳ muat ulang dari Zahir ----
const JENIS_CARI = { gudang: { ep: 'gudang', kosong: '— pilih gudang —', judul: 'Gudang' }, dept: { ep: 'departemen', kosong: '— tanpa departemen —', judul: 'Departemen' },
  proyek: { ep: 'proyek', kosong: '— tanpa proyek —', judul: 'Proyek' }, akun: { ep: 'akun', kosong: '— pilih akun —', judul: 'Akun' } };
const IKON_CARI = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>';
function hiasPilih(root = $('#dlgSample')) {
  root.querySelectorAll('select[data-cari]').forEach(sel => {
    let btn = sel.nextElementSibling;
    if (!btn || !btn.classList.contains('sm-pilih')) {
      btn = document.createElement('button'); btn.type = 'button'; btn.className = 'sm-pilih'; btn.innerHTML = '<span></span>' + IKON_CARI;
      btn.setAttribute('aria-haspopup', 'listbox'); sel.classList.add('sm-asli'); sel.tabIndex = -1; sel.after(btn);
      btn.onclick = () => bukaCari(sel, btn); sel.addEventListener('change', () => labelPilih(sel, btn));
    }
    labelPilih(sel, btn);
  });
}
function labelPilih(sel, btn) { const o = sel.selectedOptions[0]; btn.querySelector('span').textContent = o ? o.textContent : '—'; btn.classList.toggle('kosong', !sel.value); btn.disabled = sel.disabled; btn.title = (JENIS_CARI[sel.dataset.cari]?.judul || '') + ': ' + (o ? o.textContent : ''); }
let CARI = { sel: null, btn: null, isi: [], aktif: 0 };
function bukaCari(sel, btn) {
  if (typeof tutupPanel === 'function' && !$('#smPanel').hidden) tutupPanel();   // hanya satu daftar terbuka
  CARI = { sel, btn, isi: [], aktif: 0 }; const q = $('#scQ'); q.value = ''; gambarCari();
  const p = $('#smCari'), r = btn.getBoundingClientRect(), bawah = innerHeight - r.bottom, tinggi = 360;
  Object.assign(p.style, { left: Math.min(r.left, innerWidth - Math.max(r.width, 420) - 8) + 'px', width: Math.max(r.width, 420) + 'px', top: (bawah > tinggi + 8 ? r.bottom + 4 : Math.max(8, r.top - tinggi - 4)) + 'px' });
  p.hidden = false; q.focus();
}
function tutupCari() { $('#smCari').hidden = true; if (CARI.btn) CARI.btn.focus(); CARI = { sel: null, btn: null, isi: [], aktif: 0 }; }
function gambarCari() {
  const { sel } = CARI; if (!sel) return;
  const j = sel.dataset.cari, daftar = (SM.master && SM.master[j]) || [], peta = new Map(daftar.map(x => [String(x.id), x]));
  const q = $('#scQ').value.trim().toLowerCase();
  // isi = pilihan yang ada di select (sudah disaring server, mis. proyek salesman) + data kode/nama/status dari master
  CARI.isi = [...sel.options].map(o => { const x = peta.get(o.value); return { v: o.value, kode: x ? x.code : '', nama: x ? x.name : o.textContent, aktif: x ? x.aktif !== false : true }; })
    .filter(x => !q || (x.kode + ' ' + x.nama).toLowerCase().includes(q) || !x.v && !q);
  CARI.aktif = Math.max(0, CARI.isi.findIndex(x => x.v === sel.value));
  $('#scDaftar').innerHTML = CARI.isi.length ? CARI.isi.map((x, i) => `<li role="option" data-i="${i}"${i === CARI.aktif ? ' class="on"' : ''}${x.v === sel.value ? ' aria-selected="true"' : ''}>`
    + (x.v ? `<b>${esc(x.kode || '—')}</b><span>${esc(x.nama)}</span><i class="sc-st${x.aktif ? '' : ' mati'}">${x.aktif ? 'Aktif' : 'Nonaktif'}</i>` : `<span class="muted">${esc(x.nama)}</span>`) + '</li>').join('')
    : '<li class="kosong">Tidak ada yang cocok.</li>';
  const on = $('#scDaftar li.on'); if (on) on.scrollIntoView({ block: 'nearest' });
}
function pilihCari(i) { const x = CARI.isi[i], sel = CARI.sel; if (!x || !sel) return; sel.value = x.v; sel.dispatchEvent(new Event('change', { bubbles: true })); tutupCari(); }
$('#scQ').addEventListener('input', gambarCari);
$('#scQ').addEventListener('keydown', e => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const n = CARI.isi.length; if (!n) return; CARI.aktif = (CARI.aktif + (e.key === 'ArrowDown' ? 1 : -1) + n) % n; $$('#scDaftar li[data-i]').forEach((li, k) => li.classList.toggle('on', k === CARI.aktif)); $('#scDaftar li.on')?.scrollIntoView({ block: 'nearest' }); }
  else if (e.key === 'Enter') { e.preventDefault(); pilihCari(CARI.aktif); }
  else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); tutupCari(); }
});
$('#scDaftar').addEventListener('mousedown', e => { const li = e.target.closest('li[data-i]'); if (li) { e.preventDefault(); pilihCari(+li.dataset.i); } });
// ⟳ muat ulang daftar jenis ini dari Zahir, pilihan yang sudah dipilih tetap
$('#scSegar').onclick = async () => {
  const { sel } = CARI; if (!sel) return; const j = sel.dataset.cari, b = $('#scSegar'); b.disabled = true; b.classList.add('putar');
  try {
    SM.master[j] = (await api('/master/' + JENIS_CARI[j].ep)).results || [];
    if (j === 'akun') { gambarBaris(); }
    else { const v = sel.value, terbatas = j === 'proyek' && IZIN.terbatas; sel.innerHTML = opsi(SM.master[j], SM.master[j].some(x => x.id === v) ? v : (terbatas ? SM.master[j][0]?.id : ''), terbatas ? null : JENIS_CARI[j].kosong); hiasPilih(); }
    CARI.sel = j === 'akun' ? $(`#smBaris tr[data-i="${CARI.btn?.closest('tr')?.dataset.i}"] select[data-cari]`) || CARI.sel : sel;
    CARI.btn = CARI.sel.nextElementSibling; gambarCari(); toast(JENIS_CARI[j].judul + ': ' + n0(SM.master[j].length) + ' data dari Zahir');
  } catch (e) { toast('Gagal memuat ulang: ' + e.message); }
  finally { b.disabled = false; b.classList.remove('putar'); $('#scQ').focus(); }
};
$('#dlgSample').addEventListener('mousedown', e => { if (!$('#smCari').hidden && !e.target.closest('#smCari') && !e.target.closest('.sm-pilih')) tutupCari(); });
$('#dlgSample').addEventListener('cancel', e => { if (!$('#smCari').hidden) { e.preventDefault(); tutupCari(); } });
$('#dlgSample').addEventListener('close', () => { $('#smCari').hidden = true; });
