/* Input sample ke Zahir. Satu-satunya bagian dashboard yang menulis ke Zahir.
   Sample In = Inventory Adjustment qty positif · Sample Out = Pindah Gudang (Inventory Transfer) dari gudang asal ke gudang tujuan ·
   Sample Pemakaian = Inventory Consumption. Dokumen Sample Out lama (Inventory Adjustment qty negatif) tetap bisa diubah.
   Dimuat setelah app.js; memakai utilitas app.js ($, api, esc, toast, ask, IZIN, HAL, st, coKey, L, num, rp, qf, ymd). */
'use strict';

let SM = { jenis: 'in', master: null, masterKey: '', baris: [], kunci: '', deskOtomatis: true, kirim: false };

// tombol hanya tampil di menu Barang Diminta dan bila peran boleh input sample
function aturAksiSample() {
  const diSample = !!HAL && HAL.cq === 'lap:sample';
  $('#aksiSample').classList.toggle('hide', !(diSample && IZIN && IZIN.sample));
  if (diSample && IZIN && (IZIN.sample || IZIN.sampleEdit)) siapkanMaster();
  $('#kpis').classList.toggle('hide', diSample); $('#charts').classList.toggle('hide', diSample);
}
$$('[data-sample]').forEach(b => b.onclick = () => bukaSample(b.dataset.sample));
aturAksiSample();   // halaman dibuka langsung di menu Sample: rute() berjalan sebelum berkas ini dimuat

const smSimpanan = { get: k => L.get('sm.' + k + '.' + coKey()) || '', set: (k, v) => L.set('sm.' + k + '.' + coKey(), v || '') };
const opsi = (list, pilih, kosong) => (kosong != null ? `<option value="">${esc(kosong)}</option>` : '') + list.map(x => `<option value="${esc(x.id)}"${x.id === pilih ? ' selected' : ''}>${esc(x.code && x.code !== x.name ? x.code + ' · ' + x.name : x.name)}</option>`).join('');
const pilihAda = (list, ...calon) => calon.find(c => c && list.some(x => x.id === c)) || '';

// data master diambil satu per satu (Zahir memutus permintaan paralel) dan disimpan selama halaman terbuka
// Data form (gudang, departemen, proyek, akun, produk, nilai bawaan) diambil dalam SATU permintaan, lalu disimpan:
// di memori (30 menit) dan di browser (IndexedDB, 24 jam) — form langsung terisi saat dibuka lagi, diperbarui diam-diam di belakang.
const kunciMaster = () => ['master', coKey(), st.me?.email || st.me?.username || st.me?.name || '', JSON.stringify(IZIN || {})].join('|');
const UMUR_MASTER_MEM = 30 * 60 * 1000, UMUR_MASTER_LOKAL = 24 * 3600 * 1000, SEGAR_MASTER = 2 * 60 * 1000;
let MASTER_P = null;   // pengambilan yang sedang berjalan (dipakai bersama, tidak dobel)
function ambilMasterBaru() {
  if (MASTER_P) return MASTER_P;
  const kunci = kunciMaster();
  MASTER_P = api('/master/semua').then(m => {
    m.produk = (m.produk || []).sort((a, b) => String(a.code || a.name).localeCompare(String(b.code || b.name), 'id', { numeric: true }));
    for (const k of ['gudang', 'dept', 'proyek', 'akun']) m[k] = m[k] || []; m.bawaan = m.bawaan || {};
    if (kunci === kunciMaster()) { SM.master = m; SM.masterKey = kunci; SM.masterAt = Date.now(); LOKAL.set(kunci, { m, at: Date.now() }); }
    return m;
  }).finally(() => { MASTER_P = null; });
  return MASTER_P;
}
async function muatMaster() {
  const kunci = kunciMaster();
  if (SM.master && SM.masterKey === kunci && Date.now() - (SM.masterAt || 0) < UMUR_MASTER_MEM) {
    if (Date.now() - SM.masterAt > SEGAR_MASTER) ambilMasterBaru().catch(() => {});   // diperbarui di belakang
    return SM.master;
  }
  const simpan = await LOKAL.get(kunci);
  if (simpan && simpan.m && Date.now() - simpan.at < UMUR_MASTER_LOKAL) {
    SM.master = simpan.m; SM.masterKey = kunci; SM.masterAt = simpan.at;
    if (Date.now() - simpan.at > SEGAR_MASTER) ambilMasterBaru().catch(() => {});
    return SM.master;
  }
  $('#smSub').textContent = 'Mengambil data form dari Zahir (gudang, produk, akun)…';
  return ambilMasterBaru();
}
// dimuat lebih dulu saat menu Sample terbuka, setelah riwayat selesai (permintaan ke Zahir tidak paralel)
async function siapkanMaster() {
  for (let i = 0; i < 120 && typeof MEMUAT !== 'undefined' && MEMUAT; i++) await new Promise(r => setTimeout(r, 500));
  if (IZIN && (IZIN.sample || IZIN.sampleEdit) && HAL && HAL.cq === 'lap:sample') muatMaster().catch(() => {});
}

// dok = dokumen dari GET /sample/:id untuk MENGUBAH transaksi; tanpa dok = transaksi baru
// ---- stok tersedia di gudang (asal) yang dipilih, per tanggal dokumen ----
const satuanKonv = b => { const u = b.produk && b.produk.units.find(x => x.id === b.satuan); return u ? num(u.konversi) || 1 : 1; };
const stokProduk = id => SM.stok && SM.stok.peta ? SM.stok.peta[id] : undefined;
const STOK_SIMPAN = new Map();   // stok per gudang+tanggal, disimpan 1 menit supaya buka-tutup form tidak mengambil ulang
async function muatStok() {
  const g = $('#smGudang').value, t = $('#smTanggal').value, kunci = coKey() + '|' + g + '|' + t;
  if (!g) { SM.stok = null; return segarkanStok(); }
  if (SM.stok && SM.stok.kunci === kunci) return;
  const ada = STOK_SIMPAN.get(kunci);
  if (ada && Date.now() - ada.at < 60000) { SM.stok = { kunci, peta: ada.peta, memuat: false }; return segarkanStok(); }
  const s = SM.stok = { kunci, peta: null, memuat: true }; segarkanStok();
  try { s.peta = (await api('/stok?gudang=' + encodeURIComponent(g) + '&tanggal=' + encodeURIComponent(t))).stok || {}; STOK_SIMPAN.set(kunci, { peta: s.peta, at: Date.now() }); }
  catch (e) { s.galat = e.message; }
  finally { s.memuat = false; if (SM.stok === s) segarkanStok(); }
}
// isi ulang hanya teks stok (bukan seluruh baris) supaya kolom yang sedang diketik tidak kehilangan fokus
function segarkanStok() {
  $$('#smBaris tr[data-i]').forEach(tr => { const b = SM.baris[+tr.dataset.i], el = tr.querySelector('.sm-tersedia'); if (b && el) tulisTersedia(b, el); });
  if (!$('#smCari').hidden && CARI.jenis === 'produk') gambarCari();
}
function tulisTersedia(b, el) {
  let t = '', lebih = false;
  if (b.produk && b.produk.stok !== false && SM.stok) {
    const v = stokProduk(b.produk.id), sat = b.produk.units.find(x => x.id === b.satuan);
    if (SM.stok.memuat) t = 'Stok: memuat…';
    else if (SM.stok.galat) { t = 'Stok: tidak terbaca'; el.title = SM.stok.galat; }
    else if (v != null) { const k = v / satuanKonv(b); t = 'Tersedia: ' + qf(k) + (sat ? ' ' + sat.name : ''); lebih = keluarS() && qtyEfektif(b) > k + 1e-9; }
  }
  el.textContent = t; el.classList.toggle('lebih', lebih); if (!(SM.stok && SM.stok.galat)) el.title = lebih ? 'Jumlah melebihi stok tersedia di gudang' + (SM.sumber === 'tf' ? ' asal' : '') : '';
}
$('#smGudang').addEventListener('change', muatStok);
$('#smTanggal').addEventListener('change', muatStok);

const NAMA_S = { in: 'Sample In', out: 'Sample Out', pakai: 'Sample Pemakaian' }, SUMBER_BARU = { in: 'adj', out: 'tf', pakai: 'adj' };
const pakaiAkun = () => SM.sumber === 'adj';          // akun & harga pokok hanya untuk penyesuaian
const keluarS = () => SM.jenis !== 'in';
async function bukaSample(jenis, dok = null) {
  if (!IZIN || !IZIN.sample) return toast('Peran Anda tidak memiliki izin input sample');
  const sumber = dok ? dok.sumber || 'adj' : SUMBER_BARU[jenis] || 'adj', tf = sumber === 'tf';
  SM = { ...SM, jenis, sumber, edit: dok, stok: null, baris: [], kunci: (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random()), deskOtomatis: !dok, kirim: false };
  $('#smJudul').textContent = (dok ? 'Edit ' : '') + NAMA_S[jenis] + (tf ? ' · Pindah Gudang' : sumber === 'pakai' ? ' · Inventory Consumption' : jenis === 'pakai' ? ' · Penyesuaian (keluar)' : '') + (dok && dok.nomor ? ' · ' + dok.nomor : '');
  $('#smSimpan').textContent = dok ? 'Simpan perubahan' : 'Simpan ke Zahir';
  $('#smCatatan').innerHTML = jenis === 'in' ? 'Sample In dicatat ke Zahir sebagai penyesuaian dengan jumlah <b>positif</b> (stok bertambah).'
    : tf ? 'Sample Out dicatat ke Zahir sebagai <b>pindah gudang</b>: stok berkurang di gudang asal dan bertambah di gudang tujuan.'
    : sumber === 'pakai' ? 'Sample Pemakaian dicatat ke Zahir sebagai <b>Inventory Consumption</b> (pemakaian barang): stok gudang berkurang.'
    : jenis === 'pakai' ? 'Sample Pemakaian dicatat ke Zahir sebagai <b>penyesuaian</b> seperti Sample In, tetapi jumlahnya <b>keluar</b> (stok berkurang). Isi <b>1</b> atau <b>-1</b>, hasilnya sama: keluar 1.'
    : 'Dokumen Sample Out lama (penyesuaian) dicatat dengan jumlah <b>negatif</b>. Isi <b>1</b> atau <b>-1</b>, hasilnya sama: keluar 1.';
  $('#smGudangLbl').textContent = tf ? 'Dari Gudang' : 'Pilih Gudang';
  $('#smKeGudangW').classList.toggle('hide', !tf); $('#smThAkun').classList.toggle('hide', !pakaiAkun());
  $('#smErr').textContent = ''; $('#smBaris').innerHTML = ''; $('#smSimpan').disabled = true;
  $('#smTanggal').value = ymd(new Date()); $('#smNomor').value = ''; $('#smDesk').value = ''; $('#smAlasanW').classList.toggle('hide', !dok); $('#smAlasan').value = dok ? 'Koreksi' : ''; $('#smDeskAwal').textContent = NAMA_S[jenis] + ',';
  $('#dlgSample').showModal();
  try {
    const m = await muatMaster(), b = m.bawaan || {};
    $('#smGudang').innerHTML = opsi(m.gudang, pilihAda(m.gudang, smSimpanan.get(tf ? 'gudangAsal' : 'gudang'), smSimpanan.get('gudang'), b.warehouse?.id), '— pilih gudang —');
    $('#smKeGudang').innerHTML = opsi(m.gudang, pilihAda(m.gudang, smSimpanan.get('keGudang')), '— pilih gudang tujuan —');
    // pengguna yang dibatasi departemen wajib memilih salah satu departemennya (daftar sudah disaring server)
    $('#smDept').innerHTML = IZIN && IZIN.departemen ? opsi(m.dept, pilihAda(m.dept, smSimpanan.get('dept'), b.department?.id) || m.dept[0]?.id || '', null) : opsi(m.dept, pilihAda(m.dept, smSimpanan.get('dept'), b.department?.id), '— tanpa departemen —');
    // salesman: daftar proyek hanya proyeknya sendiri (disaring server) dan wajib dipilih
    $('#smProyek').innerHTML = IZIN.terbatas ? opsi(m.proyek, pilihAda(m.proyek, smSimpanan.get('proyek')) || m.proyek[0]?.id || '', null)
      : opsi(m.proyek, pilihAda(m.proyek, smSimpanan.get('proyek'), b.project?.id), '— tanpa proyek —');
    if (IZIN.terbatas && !m.proyek.length) $('#smErr').textContent = 'Proyek Anda tidak ditemukan di Zahir. Hubungi Admin dashboard.';
    $('#smNomor').placeholder = sumber === 'adj' && b.number ? 'Otomatis (mis. ' + b.number + ')' : 'Otomatis dari Zahir';
    if (dok) isiDariDokumen(m, dok); else { deskBawaan(); tambahBaris(); }
    $('#smSub').textContent = dok ? `Status di Zahir: ${STATUS_S(dok.status)} · perubahan disimpan ke dokumen yang sama.` : `Dokumen langsung ${sumber === 'pakai' ? 'diajukan (menunggu persetujuan)' : 'terposting (Disetujui)'} di Zahir — stok langsung berubah.`;
    hiasPilih(); $('#smSimpan').disabled = false; muatStok();
  } catch (e) { $('#smSub').textContent = ''; $('#smErr').textContent = 'Data master tidak bisa diambil: ' + e.message; }
}

function deskBawaan() {
  if (!SM.deskOtomatis) return;
  const g = $('#smGudang').selectedOptions[0];
  const nama = o => o && o.value ? o.textContent.replace(/^.* · /, '') : '', k = $('#smKeGudang').selectedOptions[0];
  // awalan "Sample In/Out/Pemakaian," tetap, tampil di depan kolom
  $('#smDesk').value = SM.sumber === 'tf' ? [nama(g), nama(k)].filter(Boolean).join(' ke ') : nama(g);
}
$('#smGudang').addEventListener('change', deskBawaan);
$('#smKeGudang').addEventListener('change', deskBawaan);
$('#smDesk').addEventListener('input', () => { SM.deskOtomatis = false; });

// ---- baris barang ----
function tambahBaris() {
  const m = SM.master; if (!m) return;
  const akunBawaan = pilihAda(m.akun, smSimpanan.get('akun.' + SM.jenis), m.bawaan?.line_items?.[0]?.account?.id, m.bawaan?.account?.id);
  SM.baris.push({ produk: null, akun: akunBawaan, qty: '', satuan: '' });
  gambarBaris();
  const bt = $$('#smBaris [data-produk]'); if (bt.length) bt[bt.length - 1].focus();
}
// Sample In: harga pokok per baris (bisa diubah) dan total, seperti form Penyesuaian Zahir.
// b.hargaAsli = harga yang diketik / dari dokumen; kosong = otomatis dari HPP produk × konversi satuan
// harga pokok tampil & dikirim untuk semua penyesuaian (Sample In, Sample Pemakaian, Sample Out lama)
const pakaiHarga = () => SM.sumber === 'adj' && !(IZIN && IZIN.hpp === false);   // tanpa izin HPP: harga diisi server
const hargaBaris = b => b.hargaAsli !== undefined && b.hargaAsli !== '' ? num(b.hargaAsli) : num(hargaOtomatis(b));
const rp2 = v => (num(v) < 0 ? '−' : '') + 'Rp ' + desimal(Math.abs(num(v)), 'uang', 2);
function tulisTotal() {
  if (!pakaiHarga()) { $('#smKaki').innerHTML = ''; return; }
  let jml = 0;
  $$('#smBaris tr[data-i]').forEach(tr => { const b = SM.baris[+tr.dataset.i], el = tr.querySelector('.sm-total'); if (!b || !el) return; const t = b.produk ? (keluarS() ? -1 : 1) * qtyEfektif(b) * hargaBaris(b) : 0; jml += t; el.textContent = rp2(t); });
  $('#smKaki').innerHTML = `<tr><td></td><td colspan="${pakaiAkun() ? 5 : 4}" class="num">Total</td><td class="num sm-total">${rp2(jml)}</td><td></td></tr>`;
}
function gambarBaris() {
  const m = SM.master, keluar = keluarS(), akun = pakaiAkun(), harga = pakaiHarga();
  $('#smThHarga').classList.toggle('hide', !harga); $('#smThTotal').classList.toggle('hide', !harga);
  $('#smBaris').innerHTML = SM.baris.map((b, i) => {
    return `<tr data-i="${i}">
      <td class="muted">${i + 1}</td>
      <td class="sm-produk"><button type="button" class="sm-pilih${b.produk ? '' : ' kosong'}" data-produk="${i}" aria-haspopup="listbox" title="Pilih produk"><span>${esc(b.produk ? labelProduk(b.produk) : 'Pilih kode barang…')}</span>${IKON_CARI}</button></td>
      ${akun ? `<td><select data-f="akun" data-cari="akun">${opsi(m.akun, b.akun, '— pilih akun —')}</select></td>` : ''}
      <td class="num"><span class="sm-qty${keluar ? ' keluar' : ''}">${keluar ? '<i aria-hidden="true">−</i>' : '<i aria-hidden="true">+</i>'}<input data-f="qty" type="number"${keluar ? '' : ' min="0"'} step="any" inputmode="decimal" value="${esc(b.qty)}" placeholder="0" aria-label="${keluar ? 'Jumlah keluar' : 'Jumlah masuk'}"></span><small class="sm-tersedia"></small></td>
      <td><select data-f="satuan"${b.produk ? '' : ' disabled'}>${b.produk ? b.produk.units.map(u => `<option value="${esc(u.id)}"${u.id === b.satuan ? ' selected' : ''}>${esc(u.name)}</option>`).join('') : '<option value="">—</option>'}</select></td>
      ${harga ? `<td class="num"><input data-f="harga" type="number" min="0" step="any" inputmode="decimal" value="${b.produk ? esc(String(hargaBaris(b))) : ''}" placeholder="0" aria-label="Harga pokok"${b.produk ? '' : ' disabled'} title="Harga pokok per satuan. Otomatis dari HPP produk; boleh diubah."></td><td class="num sm-total"></td>` : ''}
      <td><button class="icon-btn sm-hapus" type="button" data-hapus="${i}" aria-label="Hapus baris" title="Hapus baris"><svg viewBox="0 0 24 24"><path d="M5 7h14M10 11v6M14 11v6M6 7l1 12h10l1-12M9 7V4h6v3"/></svg></button></td></tr>`;
  }).join('');
  hiasPilih($('#smBaris')); segarkanStok(); tulisTotal();
}
// jumlah yang diketik: Sample Out / Pemakaian boleh diisi 1 atau -1 (dua-duanya = keluar 1); Sample In harus positif
const qtyEfektif = b => keluarS() ? Math.abs(num(b.qty)) : num(b.qty);
// Zahir mewajibkan unit_cost untuk qty positif (Sample In): dikirim otomatis = HPP produk × konversi satuan yang dipilih.
// Sample Out tidak mengirim harga; Zahir menghitung harga pokok barang keluar sendiri.
// barang tanpa HPP (HPP terakhir 0 / kosong): harga pokok otomatis 0,01 supaya Zahir tetap menerima Sample In
const HPP_MIN = 0.01;
const hargaMin = v => { v = num(v); return v > 0 ? v : HPP_MIN; };
// HPP (unit_cogs) × konversi satuan. Sample In: minimal 0,01 (Zahir mewajibkan harga untuk qty positif);
// barang keluar: HPP 0 = tidak dikirim, Zahir yang menghitung
const hargaOtomatis = b => { if (!pakaiHarga() || !b.produk) return undefined; const u = b.produk.units.find(x => x.id === b.satuan); const v = Math.round(num(b.produk.hpp) * (u ? num(u.konversi) || 1 : 1) * 100) / 100; return SM.jenis === 'in' ? hargaMin(v) : v > 0 ? v : undefined; };
// HPP terkini diambil dari detail produk Zahir (unit_cogs), sekali per produk selama form terbuka
async function muatHpp(b) {
  const p = b.produk; if (!p || !pakaiHarga() || p.hppDetail) return;
  try { const r = await api('/master/hpp?id=' + encodeURIComponent(p.id)); if (num(r.hpp) > 0) p.hpp = num(r.hpp); p.hppDetail = true; } catch { return; }
  SM.baris.forEach((x, i) => { if (x.produk !== p || (x.hargaAsli !== undefined && x.hargaAsli !== '')) return; const h = $(`#smBaris tr[data-i="${i}"] [data-f=harga]`); if (h) h.value = String(hargaBaris(x)); });
  tulisTotal();
}
const labelProduk = p => (p.code && p.code !== p.name ? p.code + ' — ' : '') + p.name;

$('#smBaris').addEventListener('input', e => {
  const tr = e.target.closest('tr'); if (!tr) return; const b = SM.baris[+tr.dataset.i], f = e.target.dataset.f;
  if (f === 'qty') { b.qty = e.target.value; const el = tr.querySelector('.sm-tersedia'); if (el) tulisTersedia(b, el); tulisTotal(); }
  if (f === 'harga') { b.hargaAsli = e.target.value; tulisTotal(); }
});
$('#smBaris').addEventListener('change', e => {
  const tr = e.target.closest('tr'); if (!tr) return; const b = SM.baris[+tr.dataset.i], f = e.target.dataset.f;
  if (f === 'akun' || f === 'satuan') b[f] = e.target.value;
  if (f === 'satuan') { delete b.hargaAsli; const el = tr.querySelector('.sm-tersedia'); if (el) tulisTersedia(b, el); const h = tr.querySelector('[data-f=harga]'); if (h) h.value = String(hargaBaris(b)); tulisTotal(); }   // satuan berubah: harga pokok lama tidak berlaku lagi
});
$('#smBaris').addEventListener('click', e => {
  const h = e.target.closest('[data-hapus]'); if (!h) return;
  SM.baris.splice(+h.dataset.hapus, 1); if (!SM.baris.length) return tambahBaris(); gambarBaris();
});
$('#smTambah').onclick = () => tambahBaris();

function pasangProduk(b, p) {
  delete b.hargaAsli; b.produk = p; b.cari = ''; b.satuan = p.units[0]?.id || '';
  if (!b.akun && p.persediaan && SM.master.akun.some(a => a.id === p.persediaan)) b.akun = p.persediaan;
  gambarBaris(); muatHpp(b);
  const tr = $(`#smBaris tr[data-i="${SM.baris.indexOf(b)}"]`); if (tr) tr.querySelector('[data-f=qty]').focus();
}

// ---- simpan ----
$('#fSample').addEventListener('submit', async e => {
  e.preventDefault(); if (SM.kirim) return;
  $('#smErr').textContent = '';
  const isi = SM.baris.filter(b => b.produk || b.cari || b.qty !== '');
  const salah = [];
  const tf = SM.sumber === 'tf';
  if (!$('#smGudang').value) salah.push(tf ? 'Gudang asal wajib dipilih.' : 'Gudang wajib dipilih.');
  if (tf && !$('#smKeGudang').value) salah.push('Gudang tujuan wajib dipilih.');
  if (tf && $('#smKeGudang').value && $('#smKeGudang').value === $('#smGudang').value) salah.push('Gudang asal dan gudang tujuan tidak boleh sama.');
  if (!$('#smTanggal').value) salah.push('Tanggal wajib diisi.');
  if (!isi.length) salah.push('Isi minimal satu barang.');
  isi.forEach((b, i) => {
    if (!b.produk) salah.push(`Baris ${i + 1}: pilih produk dari daftar.`);
    if (pakaiAkun() && !b.akun) salah.push(`Baris ${i + 1}: pilih akun.`);
    if (!(qtyEfektif(b) > 0)) salah.push(`Baris ${i + 1}: ` + (SM.jenis === 'in' && num(b.qty) < 0 ? 'Sample In tidak boleh negatif; untuk mengurangi stok pakai Sample Out.' : 'jumlah tidak boleh 0.'));
  });
  if (SM.edit && !$('#smAlasan').value.trim()) salah.push('Alasan perubahan wajib diisi');
  if (salah.length) { $('#smErr').textContent = salah.join('\n'); return; }
  const keluar = keluarS(), totalQty = isi.reduce((s, b) => s + qtyEfektif(b), 0), g = $('#smGudang').selectedOptions[0].textContent, nama = NAMA_S[SM.jenis];
  const tempat = tf ? `dari ${g} ke ${$('#smKeGudang').selectedOptions[0].textContent}` : `gudang ${g}`;
  const lebih = keluar && SM.stok && SM.stok.peta ? isi.map((b, i) => { const v = stokProduk(b.produk.id); return v != null && b.produk.stok !== false && qtyEfektif(b) * satuanKonv(b) > v + 1e-9 ? `Baris ${i + 1} (${b.produk.name}): stok tersedia ${desimal(v / satuanKonv(b), 'qty', 12, null)}` : ''; }).filter(Boolean) : [];
  const efek = (tf ? 'Stok DIPINDAH dari gudang asal ke gudang tujuan.' : `Stok akan ${keluar ? 'BERKURANG' : 'BERTAMBAH'}.`);
  const awas = lebih.length ? `\n\nPERHATIAN, jumlah melebihi stok tersedia:\n${lebih.join('\n')}` : '';
  if (!await ask(SM.edit ? `Simpan perubahan ${SM.edit.nomor || ''} ke Zahir?\n\n${isi.length} barang, total ${keluar ? '−' : '+'}${desimal(totalQty, 'qty', 12, null)} unit, ${tempat}.${awas}` : `Simpan ${nama} ke Zahir?\n\n${isi.length} barang, total ${keluar ? '−' : '+'}${desimal(totalQty, 'qty', 12, null)} unit, ${tempat}.\n${efek} Dokumen langsung terposting (Disetujui) di Zahir dan stok langsung berubah.${awas}`)) return;
  SM.kirim = true; $('#smSimpan').disabled = true; $('#smSimpan').textContent = 'Menyimpan…';
  try {
    const r = await api(SM.edit ? '/sample/' + encodeURIComponent(SM.edit.id) : '/sample', { method: SM.edit ? 'PUT' : 'POST', body: JSON.stringify({
      kunci: SM.kunci, jenis: SM.jenis, sumber: SM.sumber, keGudang: tf ? $('#smKeGudang').value : undefined, tanggal: $('#smTanggal').value, nomor: $('#smNomor').value.trim(), deskripsi: $('#smDesk').value.trim(), alasan: SM.edit ? $('#smAlasan').value.trim() : undefined,
      gudang: $('#smGudang').value, departemen: $('#smDept').value, proyek: $('#smProyek').value,
      baris: isi.map(b => ({ id: b.id || '', produk: b.produk.id, akun: pakaiAkun() ? b.akun : undefined, qty: qtyEfektif(b), satuan: b.satuan, harga: pakaiHarga() && b.hargaAsli !== undefined && b.hargaAsli !== '' ? (SM.jenis === 'in' ? hargaMin(b.hargaAsli) : num(b.hargaAsli)) : hargaOtomatis(b) })) }) });   // penyesuaian: harga yang tampil (diketik / dokumen lama / HPP produk); pindah gudang: tanpa harga
    if (tf) { smSimpanan.set('gudangAsal', $('#smGudang').value); smSimpanan.set('keGudang', $('#smKeGudang').value); } else smSimpanan.set('gudang', $('#smGudang').value); smSimpanan.set('dept', $('#smDept').value); smSimpanan.set('proyek', $('#smProyek').value);
    if (isi[0]?.akun) smSimpanan.set('akun.' + SM.jenis, isi[0].akun);
    $('#dlgSample').close();
    toast(SM.edit ? `Perubahan ${r.nomor || SM.edit.nomor || ''} tersimpan di Zahir` : `${nama} tersimpan di Zahir (${r.status ? STATUS_S(r.status) : SM.sumber === 'pakai' ? 'Menunggu persetujuan' : 'Disetujui'})${r.nomor ? ': ' + r.nomor : ''}`);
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
  pastikan($('#smGudang'), dok.gudang); pastikan($('#smDept'), dok.departemen); pastikan($('#smProyek'), dok.proyek); if (dok.keGudang) pastikan($('#smKeGudang'), dok.keGudang, dok.keGudangNama);
  $('#smTanggal').value = dok.tanggal || ymd(new Date()); $('#smNomor').value = dok.nomor || '';
  $('#smDesk').value = String(dok.deskripsi || '').replace(/^\s*sample\s*(in|out|pemakaian)\b[\s,.:;-]*/i, '').replace(/\s*·\s*dicatat oleh\s+\S+\s*$/i, '');
  SM.baris = (dok.baris || []).map(x => {
    let p = m.produk.find(q => q.id === x.produk.id);
    if (!p) p = { id: x.produk.id, code: x.produk.code, name: x.produk.name || x.produk.code || '(produk)', units: [], hpp: 0 };
    if (x.satuan && !p.units.some(u => u.id === x.satuan)) p = { ...p, units: [...p.units, { id: x.satuan, name: x.satuanNama || 'satuan', konversi: 1 }] };
    return { id: x.id, produk: p, akun: x.akun, qty: String(x.qty), satuan: x.satuan || p.units[0]?.id || '', hargaAsli: x.harga };
  });
  if (!SM.baris.length) tambahBaris(); else { gambarBaris(); SM.baris.forEach(b => { if (b.hargaAsli === undefined || b.hargaAsli === '' || b.hargaAsli === null) { b.hargaAsli = undefined; muatHpp(b); } }); }
  hiasPilih();
}
async function editSample(id, sumber = 'adj') {
  if (!IZIN || !IZIN.sampleEdit) return toast('Peran Anda tidak memiliki izin mengubah sample');
  try { toast('Mengambil dokumen dari Zahir…'); const dok = await api('/sample/' + encodeURIComponent(id) + '?sumber=' + encodeURIComponent(sumber)); await bukaSample(dok.jenis, dok); }
  catch (e) { toast('Dokumen tidak bisa dibuka: ' + e.message); }
}
// tombol Edit di daftar transaksi (fase capture supaya klik baris tidak ikut membuka rincian)
const sedangHapus = new Set();
$('#dBody').addEventListener('click', async e => {
  const btn = e.target.closest('[data-sm-delete]');
  if (!btn) return;
  e.stopPropagation(); e.preventDefault();
  const { smDelete: id, smSumber: sumber, nomor } = btn.dataset;
  if (!IZIN?.sampleDelete || sedangHapus.has(id)) return;
  if (!confirm(`Hapus seluruh transaksi Sample ${nomor || id} dari Zahir, termasuk semua baris barang? Stok dapat berubah dan tindakan ini tidak dapat dibatalkan dari dashboard.`)) return;
  const key = kunciLokal(HAL);
  sedangHapus.add(id); btn.disabled = true;
  try {
    const hasil = await api('/sample/' + encodeURIComponent(id) + '?sumber=' + encodeURIComponent(sumber), {
      method: 'DELETE', body: JSON.stringify({ nomor })
    });
    if (hasil.id !== id) throw new Error('Penghapusan belum terkonfirmasi. Periksa kembali di Zahir.');
    STOK_SIMPAN.clear();
    for (const k of CACHE.keys()) if (k.includes('|lap:sample|')) CACHE.delete(k);
    if (HAL?.cq === 'lap:sample' && kunciLokal(HAL) === key && DATA) {
      const rows = DATA.filter(r => r.transaction_id !== id);
      pasangData(HAL, rows, { simpan: false });
      await LOKAL.set(key, { rows, at: Date.now() });
      if (HAL?.cq === 'lap:sample' && kunciLokal(HAL) === key) tampil();
    }
    toast(`Transaksi ${nomor || id} dihapus dari Zahir`);
  } catch (err) { toast(err.message); }
  finally { sedangHapus.delete(id); btn.disabled = false; }
}, true);
$('#dBody').addEventListener('click', e => { const b = e.target.closest('[data-sm-edit]'); if (!b) return; e.stopPropagation(); e.preventDefault(); editSample(b.dataset.smEdit, b.dataset.smSumber || 'adj'); }, true);

// ---- pencari untuk gudang, departemen, proyek & akun (seperti pemilih di Zahir): ketik untuk menyaring, ⟳ muat ulang dari Zahir ----
const JENIS_CARI = { gudang: { ep: 'gudang', kosong: '— pilih gudang —', judul: 'Gudang' }, dept: { ep: 'departemen', kosong: '— tanpa departemen —', judul: 'Departemen' },
  proyek: { ep: 'proyek', kosong: '— tanpa proyek —', judul: 'Proyek' }, akun: { ep: 'akun', kosong: '— pilih akun —', judul: 'Akun' }, produk: { ep: 'produk', kosong: '', judul: 'Produk' } };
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
// CARI: { btn, jenis, nilai, sumber() → [{ v, kode, nama, aktif }], pilih(v), ri (baris, untuk akun/produk) }
let CARI = { btn: null, isi: [], aktif: 0 };
const MAKS_CARI = 300;
function bukaCari(sel, btn) {
  const j = sel.dataset.cari;
  bukaCariUmum({ btn, jenis: j, nilai: sel.value, ri: btn.closest('tr')?.dataset.i,
    sumber: () => { const peta = new Map(((SM.master && SM.master[j]) || []).map(x => [String(x.id), x]));
      // pilihan yang ada di select (sudah disaring server, mis. proyek salesman) + kode/nama/status dari master
      return [...sel.options].map(o => { const x = peta.get(o.value); return { v: o.value, kode: x ? x.code : '', nama: x ? x.name : o.textContent, aktif: x ? x.aktif !== false : true }; }); },
    pilih: v => { sel.value = v; sel.dispatchEvent(new Event('change', { bubbles: true })); } });
}
function bukaCariProduk(btn) {
  const b = SM.baris[+btn.dataset.produk]; if (!b) return;
  bukaCariUmum({ btn, jenis: 'produk', nilai: b.produk ? b.produk.id : '', ri: btn.dataset.produk,
    // barang nonaktif tidak ditampilkan (yang sudah terpasang di baris tetap terlihat di barisnya)
    sumber: () => ((SM.master && SM.master.produk) || []).filter(x => x.aktif !== false).map(x => ({ v: x.id, kode: x.code, nama: x.name, kel: x.kelompok || '', aktif: true, stok: x.stok === false ? undefined : stokProduk(x.id), satuan: x.units[0]?.name || '' })),
    pilih: v => { const x = (SM.master.produk || []).find(q => q.id === v); if (x) pasangProduk(b, x); } });
}
$('#smBaris').addEventListener('click', e => { const bt = e.target.closest('[data-produk]'); if (bt) bukaCariProduk(bt); });
function bukaCariUmum(c) {
  CARI = { ...c, isi: [], aktif: 0 }; $('#smCari').classList.toggle('dg-stok', c.jenis === 'produk'); const q = $('#scQ'); q.value = ''; q.placeholder = 'Cari kode / nama ' + (JENIS_CARI[c.jenis]?.judul || '').toLowerCase() + '…';
  gambarCari();
  const p = $('#smCari'), r = c.btn.getBoundingClientRect(), bawah = innerHeight - r.bottom, tinggi = 360, lebar = Math.max(r.width, 460);
  Object.assign(p.style, { left: Math.max(8, Math.min(r.left, innerWidth - lebar - 8)) + 'px', width: lebar + 'px', top: (bawah > tinggi + 8 ? r.bottom + 4 : Math.max(8, r.top - tinggi - 4)) + 'px' });
  p.hidden = false; q.focus();
}
function tutupCari() { $('#smCari').hidden = true; if (CARI.btn && CARI.btn.isConnected) CARI.btn.focus(); CARI = { btn: null, isi: [], aktif: 0 }; }
function gambarCari() {
  if (!CARI.sumber) return;
  const q = $('#scQ').value.trim().toLowerCase();
  const cocok = CARI.sumber().filter(x => !q ? true : x.v && (x.kode + ' ' + x.nama + ' ' + (x.kel || '')).toLowerCase().includes(q));
  CARI.isi = cocok.slice(0, MAKS_CARI);
  CARI.aktif = Math.max(0, CARI.isi.findIndex(x => x.v === CARI.nilai));
  $('#scDaftar').innerHTML = (CARI.isi.length ? CARI.isi.map((x, i) => `<li role="option" data-i="${i}"${i === CARI.aktif ? ' class="on"' : ''}${x.v && x.v === CARI.nilai ? ' aria-selected="true"' : ''}>`
    + (x.v ? `<b>${esc(x.kode || '—')}</b><span>${esc(x.nama)}</span>${CARI.jenis === 'produk' ? `<span class="sc-kel" title="${esc(x.kel)}">${esc(x.kel || '—')}</span>` + selStok(x) : `<i class="sc-st${x.aktif ? '' : ' mati'}">${x.aktif ? 'Aktif' : 'Nonaktif'}</i>`}` : `<span class="muted">${esc(x.nama)}</span>`) + '</li>').join('')
    : '<li class="kosong">Tidak ada yang cocok.</li>')
    + (cocok.length > MAKS_CARI ? `<li class="kosong">${n0(cocok.length - MAKS_CARI)} lainnya — ketik untuk menyaring.</li>` : '');
  const on = $('#scDaftar li.on'); if (on) on.scrollIntoView({ block: 'nearest' });
}
function selStok(x) {
  const s = SM.stok;
  const t = !s ? '—' : s.memuat ? '…' : s.galat || x.stok == null ? '—' : qf(x.stok);
  return `<i class="sc-stok${x.stok != null && x.stok <= 0 && s && !s.memuat ? ' habis' : ''}" title="${x.stok != null ? 'Stok tersedia: ' + esc(qf(x.stok) + ' ' + x.satuan) : 'Stok tidak tersedia'}">${t}</i>`;
}
function pilihCari(i) { const x = CARI.isi[i], f = CARI.pilih; if (!x || !f) return; tutupCari(); f(x.v); }
$('#scQ').addEventListener('input', gambarCari);
$('#scQ').addEventListener('keydown', e => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const n = CARI.isi.length; if (!n) return; CARI.aktif = (CARI.aktif + (e.key === 'ArrowDown' ? 1 : -1) + n) % n; $$('#scDaftar li[data-i]').forEach((li, k) => li.classList.toggle('on', k === CARI.aktif)); $('#scDaftar li.on')?.scrollIntoView({ block: 'nearest' }); }
  else if (e.key === 'Enter') { e.preventDefault(); pilihCari(CARI.aktif); }
  else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); tutupCari(); }
});
$('#scDaftar').addEventListener('mousedown', e => { const li = e.target.closest('li[data-i]'); if (li) { e.preventDefault(); pilihCari(+li.dataset.i); } });
// ⟳ muat ulang daftar jenis ini dari Zahir, pilihan yang sudah dipilih tetap
$('#scSegar').onclick = async () => {
  const j = CARI.jenis; if (!j) return; const b = $('#scSegar'), ri = CARI.ri; b.disabled = true; b.classList.add('putar');
  try {
    let daftar = (await api('/master/' + JENIS_CARI[j].ep + '?segar=1')).results || [];
    if (j === 'produk') daftar = daftar.sort((a, c) => String(a.code || a.name).localeCompare(String(c.code || c.name), 'id', { numeric: true }));
    SM.master[j] = daftar; LOKAL.set(kunciMaster(), { m: SM.master, at: Date.now() });
    if (j === 'akun' || j === 'produk') {
      gambarBaris();
      const tr = $(`#smBaris tr[data-i="${ri}"]`);
      if (j === 'akun') { const sel = tr && tr.querySelector('select[data-cari]'); if (sel) bukaCari(sel, sel.nextElementSibling); }
      else { const bt = tr && tr.querySelector('[data-produk]'); if (bt) bukaCariProduk(bt); }
    } else {
      const asal = CARI.btn && CARI.btn.previousElementSibling, terbatas = j === 'proyek' && IZIN.terbatas;
      const semua = j === 'gudang' ? [$('#smGudang'), $('#smKeGudang')] : [{ dept: $('#smDept'), proyek: $('#smProyek') }[j]];
      for (const s of semua) { const v = s.value; s.innerHTML = opsi(daftar, daftar.some(x => x.id === v) ? v : (terbatas ? daftar[0]?.id : ''), terbatas ? null : s.id === 'smKeGudang' ? '— pilih gudang tujuan —' : JENIS_CARI[j].kosong); }
      hiasPilih();
      const sel = semua.includes(asal) ? asal : semua[0]; bukaCari(sel, sel.nextElementSibling);
    }
    toast(JENIS_CARI[j].judul + ': ' + n0(daftar.length) + ' data dari Zahir');
  } catch (e) { toast('Gagal memuat ulang: ' + e.message); }
  finally { b.disabled = false; b.classList.remove('putar'); $('#scQ').focus(); }
};
$('#dlgSample').addEventListener('mousedown', e => { if (!$('#smCari').hidden && !e.target.closest('#smCari') && !e.target.closest('.sm-pilih')) tutupCari(); });
$('#dlgSample').addEventListener('cancel', e => { if (!$('#smCari').hidden) { e.preventDefault(); tutupCari(); } });
$('#dlgSample').addEventListener('close', () => { $('#smCari').hidden = true; });
