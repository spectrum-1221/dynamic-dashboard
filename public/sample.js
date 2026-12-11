/* Input Sample In / Sample Out dari menu Barang Diminta → Inventory Adjustment di Zahir.
   Satu-satunya bagian dashboard yang menulis ke Zahir. Sample In = qty positif (stok bertambah), Sample Out = qty negatif (stok berkurang).
   Dimuat setelah app.js; memakai utilitas app.js ($, api, esc, toast, ask, IZIN, HAL, st, coKey, L, num, rp, qf, ymd). */
'use strict';

let SM = { jenis: 'in', master: null, masterKey: '', produk: new Map(), baris: [], kunci: '', deskOtomatis: true, kirim: false };

// tombol hanya tampil di menu Barang Diminta dan bila peran boleh input sample
function aturAksiSample() { $('#aksiSample').classList.toggle('hide', !(HAL && HAL.cq === 'lap:pindah' && IZIN && IZIN.sample)); }
$$('[data-sample]').forEach(b => b.onclick = () => bukaSample(b.dataset.sample));

const smSimpanan = { get: k => L.get('sm.' + k + '.' + coKey()) || '', set: (k, v) => L.set('sm.' + k + '.' + coKey(), v || '') };
const opsi = (list, pilih, kosong) => (kosong != null ? `<option value="">${esc(kosong)}</option>` : '') + list.map(x => `<option value="${esc(x.id)}"${x.id === pilih ? ' selected' : ''}>${esc(x.code && x.code !== x.name ? x.code + ' · ' + x.name : x.name)}</option>`).join('');
const pilihAda = (list, ...calon) => calon.find(c => c && list.some(x => x.id === c)) || '';

// data master diambil satu per satu (Zahir memutus permintaan paralel) dan disimpan selama halaman terbuka
async function muatMaster() {
  if (SM.master && SM.masterKey === coKey()) return SM.master;
  const m = {};
  for (const [k, ep] of [['gudang', 'gudang'], ['dept', 'departemen'], ['proyek', 'proyek'], ['akun', 'akun']]) {
    $('#smSub').textContent = 'Mengambil data ' + ep + ' dari Zahir…';
    m[k] = (await api('/master/' + ep)).results || [];
  }
  try { $('#smSub').textContent = 'Mengambil nilai bawaan…'; m.bawaan = await api('/master/bawaan'); } catch { m.bawaan = {}; }
  SM.master = m; SM.masterKey = coKey(); return m;
}

async function bukaSample(jenis) {
  if (!IZIN || !IZIN.sample) return toast('Peran Anda tidak memiliki izin input sample');
  SM = { ...SM, jenis, baris: [], kunci: (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random()), deskOtomatis: true, kirim: false };
  const masuk = jenis === 'in';
  $('#smJudul').textContent = masuk ? 'Sample In' : 'Sample Out';
  $('#smCatatan').innerHTML = masuk ? 'Sample In dicatat dengan jumlah <b>positif</b> (stok bertambah). Isi jumlah sebagai angka positif.'
    : 'Sample Out dicatat dengan jumlah <b>negatif</b> (stok berkurang). Isi jumlah sebagai angka positif; tandanya diatur otomatis.';
  $('#smErr').textContent = ''; $('#smBaris').innerHTML = ''; $('#smSimpan').disabled = true;
  $('#smTanggal').value = ymd(new Date()); $('#smNomor').value = ''; $('#smDesk').value = '';
  $('#dlgSample').showModal();
  try {
    const m = await muatMaster(), b = m.bawaan || {};
    $('#smSub').textContent = 'Dokumen dibuat di Zahir atas nama akun yang sedang login.';
    $('#smGudang').innerHTML = opsi(m.gudang, pilihAda(m.gudang, smSimpanan.get('gudang'), b.warehouse?.id), '— pilih gudang —');
    $('#smDept').innerHTML = opsi(m.dept, pilihAda(m.dept, smSimpanan.get('dept'), b.department?.id), '— tanpa departemen —');
    $('#smProyek').innerHTML = opsi(m.proyek, pilihAda(m.proyek, smSimpanan.get('proyek'), b.project?.id), '— tanpa proyek —');
    if (b.number && !$('#smNomor').value) $('#smNomor').placeholder = 'Otomatis (mis. ' + b.number + ')';
    deskBawaan(); tambahBaris(); $('#smSimpan').disabled = false;
  } catch (e) { $('#smSub').textContent = ''; $('#smErr').textContent = 'Data master tidak bisa diambil: ' + e.message; }
}

function deskBawaan() {
  if (!SM.deskOtomatis) return;
  const g = $('#smGudang').selectedOptions[0];
  $('#smDesk').value = (SM.jenis === 'in' ? 'Sample In' : 'Sample Out') + (g && g.value ? ', ' + g.textContent.replace(/^.* · /, '') : '');
}
$('#smGudang').addEventListener('change', deskBawaan);
$('#smDesk').addEventListener('input', () => { SM.deskOtomatis = false; });

// ---- baris barang ----
function tambahBaris() {
  const m = SM.master; if (!m) return;
  const akunBawaan = pilihAda(m.akun, smSimpanan.get('akun.' + SM.jenis), m.bawaan?.line_items?.[0]?.account?.id, m.bawaan?.account?.id);
  SM.baris.push({ produk: null, akun: akunBawaan, qty: '', satuan: '', harga: '' });
  gambarBaris();
  const inp = $$('#smBaris input[data-f=produk]'); if (inp.length) inp[inp.length - 1].focus();
}
function gambarBaris() {
  const m = SM.master, keluar = SM.jenis === 'out';
  $('#smBaris').innerHTML = SM.baris.map((b, i) => {
    const total = b.harga !== '' && b.qty !== '' ? (keluar ? -1 : 1) * num(b.qty) * num(b.harga) : null;
    return `<tr data-i="${i}">
      <td class="muted">${i + 1}</td>
      <td class="sm-produk"><input data-f="produk" list="smProdukList" placeholder="Ketik kode / nama produk" value="${esc(b.produk ? labelProduk(b.produk) : b.cari || '')}" autocomplete="off"></td>
      <td><select data-f="akun">${opsi(m.akun, b.akun, '— pilih akun —')}</select></td>
      <td class="num"><input data-f="qty" type="number" min="0" step="any" inputmode="decimal" value="${esc(b.qty)}" placeholder="0"></td>
      <td><select data-f="satuan"${b.produk ? '' : ' disabled'}>${b.produk ? b.produk.units.map(u => `<option value="${esc(u.id)}"${u.id === b.satuan ? ' selected' : ''}>${esc(u.name)}</option>`).join('') : '<option value="">—</option>'}</select></td>
      <td class="num"><input data-f="harga" type="number" min="0" step="any" inputmode="decimal" value="${esc(b.harga)}" placeholder="${keluar ? 'otomatis' : (b.produk && b.produk.hpp ? Math.round(b.produk.hpp) : 'otomatis')}"></td>
      <td class="num">${total == null ? '<span class="muted">—</span>' : esc(rp(total))}</td>
      <td><button class="icon-btn sm-hapus" type="button" data-hapus="${i}" aria-label="Hapus baris" title="Hapus baris"><svg viewBox="0 0 24 24"><path d="M5 7h14M10 11v6M14 11v6M6 7l1 12h10l1-12M9 7V4h6v3"/></svg></button></td></tr>`;
  }).join('');
}
const labelProduk = p => (p.code && p.code !== p.name ? p.code + ' — ' : '') + p.name;

let cariT = 0;
$('#smBaris').addEventListener('input', e => {
  const tr = e.target.closest('tr'); if (!tr) return; const b = SM.baris[+tr.dataset.i], f = e.target.dataset.f;
  if (f === 'produk') {
    const v = e.target.value, p = SM.produk.get(v);
    if (p) return pasangProduk(b, p);
    b.produk = null; b.cari = v; clearTimeout(cariT);
    if (v.trim().length >= 2) cariT = setTimeout(() => cariProduk(v.trim()), 300);
    return;
  }
  if (f === 'qty' || f === 'harga') { b[f] = e.target.value; const td = tr.children[6]; const keluar = SM.jenis === 'out';
    td.innerHTML = b.harga !== '' && b.qty !== '' ? esc(rp((keluar ? -1 : 1) * num(b.qty) * num(b.harga))) : '<span class="muted">—</span>'; }
});
$('#smBaris').addEventListener('change', e => {
  const tr = e.target.closest('tr'); if (!tr) return; const b = SM.baris[+tr.dataset.i], f = e.target.dataset.f;
  if (f === 'akun' || f === 'satuan') b[f] = e.target.value;
  if (f === 'produk' && !b.produk && e.target.value) { const p = SM.produk.get(e.target.value); if (p) pasangProduk(b, p); }
});
$('#smBaris').addEventListener('click', e => {
  const h = e.target.closest('[data-hapus]'); if (!h) return;
  SM.baris.splice(+h.dataset.hapus, 1); if (!SM.baris.length) return tambahBaris(); gambarBaris();
});
$('#smTambah').onclick = () => tambahBaris();

async function cariProduk(q) {
  try {
    const j = await api('/master/produk?q=' + encodeURIComponent(q));
    for (const p of j.results || []) SM.produk.set(labelProduk(p), p);
    $('#smProdukList').innerHTML = (j.results || []).map(p => `<option value="${esc(labelProduk(p))}"></option>`).join('');
  } catch (e) { $('#smErr').textContent = 'Produk tidak bisa dicari: ' + e.message; }
}
function pasangProduk(b, p) {
  b.produk = p; b.cari = ''; b.satuan = p.units[0]?.id || '';
  if (!b.akun && p.persediaan && SM.master.akun.some(a => a.id === p.persediaan)) b.akun = p.persediaan;
  if (SM.jenis === 'in' && b.harga === '' && p.hpp) b.harga = String(Math.round(p.hpp * 100) / 100);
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
    if (!(num(b.qty) > 0)) salah.push(`Baris ${i + 1}: jumlah harus lebih dari 0.`);
  });
  if (salah.length) { $('#smErr').textContent = salah.join('\n'); return; }
  const keluar = SM.jenis === 'out', totalQty = isi.reduce((s, b) => s + num(b.qty), 0), g = $('#smGudang').selectedOptions[0].textContent;
  if (!await ask(`Simpan ${keluar ? 'Sample Out' : 'Sample In'} ke Zahir?\n\n${isi.length} barang, total ${qf(totalQty)} unit, gudang ${g}.\nStok akan ${keluar ? 'BERKURANG' : 'BERTAMBAH'}. Dokumen ini tercatat di Zahir dan hanya bisa diubah/dihapus dari Zahir.`)) return;
  SM.kirim = true; $('#smSimpan').disabled = true; $('#smSimpan').textContent = 'Menyimpan…';
  try {
    const r = await api('/sample', { method: 'POST', body: JSON.stringify({
      kunci: SM.kunci, jenis: SM.jenis, tanggal: $('#smTanggal').value, nomor: $('#smNomor').value.trim(), deskripsi: $('#smDesk').value.trim(),
      gudang: $('#smGudang').value, departemen: $('#smDept').value, proyek: $('#smProyek').value,
      baris: isi.map(b => ({ produk: b.produk.id, akun: b.akun, qty: num(b.qty), satuan: b.satuan, harga: b.harga === '' ? '' : num(b.harga) })) }) });
    smSimpanan.set('gudang', $('#smGudang').value); smSimpanan.set('dept', $('#smDept').value); smSimpanan.set('proyek', $('#smProyek').value);
    if (isi[0]?.akun) smSimpanan.set('akun.' + SM.jenis, isi[0].akun);
    $('#dlgSample').close();
    toast(`${keluar ? 'Sample Out' : 'Sample In'} tersimpan di Zahir${r.nomor ? ': ' + r.nomor : ''}`);
  } catch (er) {
    $('#smErr').textContent = er.message;
  } finally { SM.kirim = false; $('#smSimpan').disabled = false; $('#smSimpan').textContent = 'Simpan ke Zahir'; }
});
