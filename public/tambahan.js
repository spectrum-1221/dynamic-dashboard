/* Menu Analitik, halaman Tim & Akses, dan ekspor Excel/PDF. Dimuat sebelum app.js; fungsinya memakai utilitas app.js saat dipanggil. */
'use strict';

/* ================= ANALITIK ================= */
function pgAnalitik(all) {
  const A = labelArea(), rows = saring(all), d = dataLalu(), cmp = d && !d.gagal ? d : null;
  const pen = rr => rr.filter(r => r.sumber === 'pen'), jual = rr => rr.filter(r => r.sumber === 'jual');
  const nPen = rr => jumlah('nilai')(pen(rr)), nJual = rr => jumlah('nilai')(jual(rr));
  const rasio = rr => nPen(rr) ? nJual(rr) / nPen(rr) * 100 : null;
  const membeli = rr => { const t = new Set(pen(rr).map(r => r.contact_id)), b = new Set(jual(rr).map(r => r.contact_id)); return t.size ? [...t].filter(x => b.has(x)).length / t.size * 100 : null; };
  const persen = v => v == null ? '—' : v.toLocaleString('id-ID', { maximumFractionDigits: 1 }) + '%';
  const B = banding(rows);
  $('#kpis').innerHTML = kpi('Penjualan', rpS(nJual(rows)), n0(banyak(r => r.transaction_id)(jual(rows))) + ' faktur', rp(nJual(rows)), { hero: true, ikon: 'uang', spark: seri(jual(rows), r => num(r.nilai)), banding: B(nJual, rpS) })
    + kpi('Nilai penawaran', rpS(nPen(rows)), n0(pen(rows).length) + ' penawaran', rp(nPen(rows)), { ikon: 'dok', warna: '#E8503A', spark: seri(pen(rows), r => num(r.nilai)), banding: B(nPen, rpS) })
    + kpi('Rasio penjualan ÷ penawaran', persen(rasio(rows)), 'nilai, bukan konversi', '', { ikon: 'persen', warna: '#2E9E5B', banding: B(rasio, persen, true) })
    + kpi('Pelanggan ditawari yang membeli', persen(membeli(rows)), 'pada periode yang sama', '', { ikon: 'orang', warna: '#E39B2C', banding: B(membeli, persen, true) });

  $('#charts').innerHTML = card('cT', 'Tren penjualan', 'Dari faktur penjualan', pilihGrafik(), 'span2') + card('cA', 'Penjualan per salesman', 'Klik untuk menyaring') + card('cB', 'Nilai penawaran per salesman', 'Klik untuk menyaring');
  $('#cT .card-b').innerHTML = tren(jual(rows), r => num(r.nilai), { label: 'Penjualan', hitung: r => r.transaction_id, rowsLalu: jual(saring(d?.rows || [])) });
  const per = rr => group(rr, salesKey, r => ({ key: salesKey(r), label: salesNama(r), value: 0 }), (g, r) => { g.value += num(r.nilai); });
  for (const [id, data] of [['#cA', per(jual(rows))], ['#cB', per(pen(rows))]]) {
    const el = $(id + ' .card-b'); el.innerHTML = bars(teratas(data, g => g.value, 15), { avatar: 'inisial' });
    ikatBars(el, k => { $('#fSales').value = k; gambarUlang(); });
  }

  const mode = VIEW.analitik || 'sales';
  const opsi = { opts: [['sales', 'Kinerja salesman'], ['pel', 'Perubahan pelanggan'], ['brg', 'Perubahan barang']], val: mode, fn: v => { VIEW.analitik = v; pgAnalitik(all); } };
  // kolom perbandingan memakai periode ini yang dipotong sampai tanggal setara
  const kini = cmp ? rows.filter(r => r.tanggal <= cmp.p.akhir) : rows, lalu = cmp ? saring(cmp.rows) : [];
  const ubah = (a, b) => b ? (a - b) / Math.abs(b) * 100 : null;
  const kolUbah = { k: 'ubah', label: 'Perubahan', num: true, v: r => r.ubah ?? '', fmt: v => v === '' ? '—' : (v > 0 ? '▲ ' : v < 0 ? '▼ ' : '') + persen(Math.abs(v)) };
  if (mode === 'sales') {
    const m = new Map();
    const ambilG = r => { const k = salesKey(r); let g = m.get(k); if (!g) { g = { sales: salesNama(r), nPen: 0, vPen: 0, fk: new Set(), vJual: 0, kini: 0, lalu: 0 }; m.set(k, g); } return g; };
    for (const r of rows) { const g = ambilG(r); if (r.sumber === 'pen') { g.nPen++; g.vPen += num(r.nilai); } else { g.fk.add(r.transaction_id); g.vJual += num(r.nilai); } }
    if (cmp) { for (const r of jual(kini)) ambilG(r).kini += num(r.nilai); for (const r of jual(lalu)) ambilG(r).lalu += num(r.nilai); }
    const out = [...m.values()].map(g => ({ ...g, rasio: g.vPen ? g.vJual / g.vPen * 100 : null, ubah: cmp ? ubah(g.kini, g.lalu) : null })).sort((a, b) => b.vJual - a.vJual);
    laporan({ judul: 'Kinerja salesman', sub: cmp ? 'Penjualan pembanding dan perubahan dihitung sampai tanggal setara.' : 'Aktifkan tombol Bandingkan untuk melihat perubahan.', mode: opsi, rows: out,
      cols: [{ k: 'sales', label: 'Salesman' }, { k: 'nPen', label: 'Penawaran', num: true, fmt: n0, total: true }, { k: 'vPen', label: 'Nilai penawaran', num: true, fmt: rp, total: true }, { k: 'fk', label: 'Faktur', num: true, v: r => r.fk.size, fmt: n0, total: true }, { k: 'vJual', label: 'Penjualan', num: true, fmt: rp, total: true },
        { k: 'rasio', label: 'Rasio', num: true, v: r => r.rasio ?? '', fmt: v => v === '' ? '—' : persen(v) }, ...(cmp ? [{ k: 'lalu', label: 'Penjualan pembanding', num: true, fmt: rp, total: true }, kolUbah] : [])] });
    return;
  }
  const isP = mode === 'pel', kunci = r => (isP ? r.contact_id : r.product_id) || TANPA, m = new Map();
  if (cmp) for (const [rr, f] of [[jual(kini), 'kini'], [jual(lalu), 'lalu']]) for (const r of rr) {
    const k = kunci(r); let g = m.get(k); if (!g) { g = { kode: isP ? r.kode_pelanggan : r.kode_produk, nama: (isP ? r.nama_pelanggan : r.nama_produk) || '(tanpa nama)', kini: 0, lalu: 0 }; m.set(k, g); }
    g[f] += num(r.nilai);
  }
  const out = [...m.values()].map(g => ({ ...g, selisih: g.kini - g.lalu, ubah: ubah(g.kini, g.lalu) })).sort((a, b) => Math.abs(b.selisih) - Math.abs(a.selisih));
  laporan({ judul: isP ? 'Perubahan penjualan per pelanggan' : 'Perubahan penjualan per barang', sub: cmp ? 'Diurutkan dari selisih terbesar (naik maupun turun), sampai tanggal setara.' : 'Aktifkan tombol <b>Bandingkan</b> untuk mengisi laporan ini.', mode: opsi, rows: out,
    cols: [{ k: 'kode', label: 'Kode', cls: 'nw' }, { k: 'nama', label: isP ? 'Pelanggan' : 'Barang' }, { k: 'kini', label: 'Periode ini', num: true, fmt: rp, total: true }, { k: 'lalu', label: 'Pembanding', num: true, fmt: rp, total: true }, { k: 'selisih', label: 'Selisih', num: true, fmt: rp, total: true }, kolUbah] });
}

/* ================= EKSPOR ================= */
const bolehEkspor = () => !!IZIN && IZIN.ekspor;
function siapEkspor() {
  if (!bolehEkspor()) { toast('Peran Anda tidak memiliki izin ekspor'); return false; }
  if (MEMUAT && (SEBAGIAN || !DATA)) { toast('Tunggu sampai data selesai dimuat'); return false; }
  if (!DATA) { toast('Belum ada data untuk diekspor'); return false; }
  return true;
}
function unduhXlsx() {
  if (!siapEkspor()) return;
  const teks = el => el ? el.textContent.trim() : '';
  const filter = ['#fSales', '#fArea', '#fGudang'].filter(s => $(s).value && !$(s).closest('.f').classList.contains('hide')).map(s => $(s).selectedOptions[0].textContent);
  const ringkas = [[$('#pageTitle').textContent], ['Perusahaan', st.company?.name || ''], ['Periode', $('#fInfo').textContent], ['Filter', filter.join(', ') || 'Semua'], ['Dibuat', new Date().toLocaleString('id-ID')], [],
    ['Ringkasan', 'Nilai', 'Nilai lengkap', 'Perbandingan'],
    ...$$('#kpis .kpi').map(k => { const b = k.querySelector(':scope > b'); return [teks(k.querySelector('.kl')), teks(b), b?.title || '', teks(k.querySelector('.dl'))]; })];
  const cols = RPT.cols, detail = [cols.map(c => c.label), ...barisLaporan().map(r => cols.map(c => { const v = c.v ? c.v(r) : r[c.k]; return c.num ? (v === '' || v == null ? '' : num(v)) : String(v ?? ''); }))];
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([buatXlsx([{ nama: 'Ringkasan', rows: ringkas }, { nama: 'Detail', rows: detail }])], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  a.download = namaBerkas() + '.xlsx'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
// PDF dibuat lewat dialog cetak browser ("Simpan sebagai PDF"): kartu, grafik, dan tabel ikut, memakai tema terang
function cetakPdf() {
  if (!siapEkspor()) return;
  const tema = document.documentElement.dataset.tema, judul = document.title;
  document.documentElement.dataset.tema = 'terang'; document.body.classList.add('cetak-lengkap'); document.title = namaBerkas();
  window.addEventListener('afterprint', () => { document.documentElement.dataset.tema = tema; document.body.classList.remove('cetak-lengkap'); document.title = judul; }, { once: true });
  toast('Pada dialog cetak, pilih "Simpan sebagai PDF"'); setTimeout(() => window.print(), 150);
}

/* ================= TIM & AKSES ================= */
const NAMA_MENU = { analitik: 'Analitik', penawaran: 'Penawaran', pelanggan: 'Top Pelanggan', barang: 'Top Barang', diminta: 'Barang Diminta' };
const NAMA_CAKUPAN = { semua: 'Semua data', tim: 'Data timnya', sendiri: 'Data sendiri' };
let AK = null, AK_SALES = new Map(), AK_UBAH = false;
const idBaru = p => p + '-' + Math.random().toString(36).slice(2, 8);
async function bukaAkses() {
  const el = $('#aksesIsi');
  if (!IZIN.aktif) {
    el.innerHTML = `<p>Manajemen akses <b>belum aktif</b>. Saat ini semua pengguna yang bisa login memiliki akses penuh.</p><p>Untuk mengaktifkan, isi variabel lingkungan di server lalu deploy / jalankan ulang:</p>
      <ul><li><code>ADMIN_EMAILS</code> — email akun Zahir yang menjadi Admin (pisahkan dengan koma)</li><li><code>SESSION_SECRET</code> — teks acak minimal 32 karakter</li><li>Vercel: hubungkan Redis dari Marketplace (<code>KV_REST_API_URL</code>, <code>KV_REST_API_TOKEN</code>)</li><li><code>RSA_PRIVATE_KEY_B64</code> — wajib di Vercel agar login konsisten</li></ul>`;
    return;
  }
  if (AK && AK_UBAH) return gambarAkses();   // jangan buang perubahan yang belum disimpan
  el.innerHTML = '<p class="muted">Memuat pengaturan akses…</p>';
  try { const r = await api('/akses'); AK = r.konfig; AK.admin = r.admin; AK_UBAH = false; gambarAkses(); muatDaftarSales(); }
  catch (e) { el.innerHTML = `<p class="err">${esc(e.message)}</p>`; }
}
async function muatDaftarSales() {
  const info = () => $('#akInfoSales');
  if (info()) info().textContent = 'Mengambil daftar salesman dari data periode terpilih…';
  try {
    const { dari, sampai } = periode(), baru = new Map();
    for (const jenis of ['penawaran', 'penjualan']) { const j = await api(`/laporan/${jenis}?dari=${dari}&sampai=${sampai}`); for (const r of j.rows) if (r.salesman_id) baru.set(String(r.salesman_id), r.nama_salesman || String(r.salesman_id)); }
    AK_SALES = baru; gambarAkses();
  } catch (e) { if (info()) info().textContent = 'Daftar salesman tidak bisa diambil: ' + e.message; }
}
function gambarAkses() {
  if (!AK) return;
  const opt = (v, t, pilih) => `<option value="${esc(v)}"${v === pilih ? ' selected' : ''}>${esc(t)}</option>`;
  const sales = [...AK_SALES].sort((a, b) => a[1].localeCompare(b[1], 'id'));
  const namaSales = id => AK_SALES.get(id) || id;
  const hapus = (j, i) => `<button class="btn small" type="button" data-hapus="${j}" data-i="${i}">Hapus</button>`;
  $('#aksesIsi').innerHTML = `
    <p class="muted small">Berlaku untuk semua perusahaan di instalasi ini. Admin ditentukan server: <b>${AK.admin.map(esc).join(', ')}</b>. Email yang tidak terdaftar tidak bisa membuka data.</p>
    <h3 class="mt">Peran</h3><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Nama peran</th><th>Menu</th><th>Data</th><th>Ekspor & cetak</th><th>Input sample</th><th></th></tr></thead><tbody>
    ${AK.peran.map((p, i) => `<tr><td><input data-j="peran" data-i="${i}" data-f="nama" value="${esc(p.nama)}" aria-label="Nama peran"></td>
      <td class="cek-grup">${Object.entries(NAMA_MENU).map(([m, t]) => `<label><input type="checkbox" data-j="peran" data-i="${i}" data-f="menu" value="${m}"${p.menu.includes(m) ? ' checked' : ''}> ${t}</label>`).join('')}</td>
      <td><select data-j="peran" data-i="${i}" data-f="cakupan" aria-label="Cakupan data">${Object.entries(NAMA_CAKUPAN).map(([v, t]) => opt(v, t, p.cakupan)).join('')}</select></td>
      <td><input type="checkbox" data-j="peran" data-i="${i}" data-f="ekspor"${p.ekspor ? ' checked' : ''} aria-label="Boleh ekspor"></td>
      <td><input type="checkbox" data-j="peran" data-i="${i}" data-f="sample"${p.sample ? ' checked' : ''} aria-label="Boleh input Sample In/Out" title="Boleh input Sample In / Sample Out ke Zahir (butuh menu Barang Diminta dan data semua)"></td><td>${hapus('peran', i)}</td></tr>`).join('')}
    </tbody></table></div><button class="btn small" type="button" data-tambah="peran">+ Peran</button>
    <p class="muted small">Peran dengan data terbatas tidak mendapat menu Barang Diminta, karena laporan pindah gudang tidak memuat salesman. <b>Input sample</b> menulis dokumen Inventory Adjustment ke Zahir dan hanya berlaku bila peran boleh membuka menu Barang Diminta.</p>
    <h3 class="mt">Tim</h3><p class="muted small" id="akInfoSales">${sales.length ? n0(sales.length) + ' salesman ditemukan pada data periode terpilih.' : 'Daftar salesman belum tersedia.'} <a href="#/akses" id="akMuatSales">Muat ulang daftar</a></p>
    ${AK.tim.map((t, i) => { const semua = [...new Set([...sales.map(s => s[0]), ...t.anggota])]; return `<div class="ak-tim"><div class="row"><input data-j="tim" data-i="${i}" data-f="nama" value="${esc(t.nama)}" aria-label="Nama tim">${hapus('tim', i)}</div>
      <div class="cek-grup">${semua.map(id => `<label><input type="checkbox" data-j="tim" data-i="${i}" data-f="anggota" value="${esc(id)}"${t.anggota.includes(id) ? ' checked' : ''}> ${esc(namaSales(id))}</label>`).join('') || '<span class="muted small">Belum ada salesman.</span>'}</div></div>`; }).join('')}
    <button class="btn small" type="button" data-tambah="tim">+ Tim</button>
    <h3 class="mt">Pengguna</h3><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Email akun Zahir</th><th>Peran</th><th>Tim (untuk "Data timnya")</th><th>Salesman (untuk "Data sendiri")</th><th></th></tr></thead><tbody>
    ${AK.pengguna.map((u, i) => `<tr><td><input type="email" data-j="pengguna" data-i="${i}" data-f="email" value="${esc(u.email)}" aria-label="Email"></td>
      <td><select data-j="pengguna" data-i="${i}" data-f="peran" aria-label="Peran">${opt('', '— pilih —', u.peran)}${AK.peran.map(p => opt(p.id, p.nama, u.peran)).join('')}</select></td>
      <td><select data-j="pengguna" data-i="${i}" data-f="tim" aria-label="Tim">${opt('', '—', u.tim)}${AK.tim.map(t => opt(t.id, t.nama, u.tim)).join('')}</select></td>
      <td><select data-j="pengguna" data-i="${i}" data-f="salesman" aria-label="Salesman">${opt('', '—', u.salesman)}${[...new Set([...sales.map(s => s[0]), ...(u.salesman ? [u.salesman] : [])])].map(id => opt(id, namaSales(id), u.salesman)).join('')}</select></td><td>${hapus('pengguna', i)}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">Belum ada pengguna.</td></tr>'}
    </tbody></table></div><button class="btn small" type="button" data-tambah="pengguna">+ Pengguna</button>
    <div class="row mt"><button class="btn primary" type="button" id="akSimpan">Simpan perubahan</button><span class="err" id="akErr" role="alert"></span></div>`;
}
function pasangAkses() {
  const el = $('#aksesIsi');
  el.addEventListener('input', e => {
    const t = e.target, { j, i, f } = t.dataset; if (!j || !AK) return; const o = AK[j][+i]; AK_UBAH = true;
    if (f === 'menu' || f === 'anggota') o[f] = t.checked ? [...new Set([...o[f], t.value])] : o[f].filter(x => x !== t.value);
    else o[f] = t.type === 'checkbox' ? t.checked : t.value;
  });
  el.addEventListener('click', async e => {
    if (!AK) return;
    if (e.target.id === 'akMuatSales') { e.preventDefault(); return muatDaftarSales(); }
    const h = e.target.dataset.hapus, t = e.target.dataset.tambah;
    if (h) {
      const x = AK[h][+e.target.dataset.i];
      if (h === 'peran' && AK.pengguna.some(u => u.peran === x.id)) return toast('Peran masih dipakai pengguna');
      if (h === 'tim') AK.pengguna.forEach(u => { if (u.tim === x.id) u.tim = ''; });
      AK[h].splice(+e.target.dataset.i, 1); AK_UBAH = true; return gambarAkses();
    }
    if (t) {
      AK[t].push(t === 'peran' ? { id: idBaru('peran'), nama: 'Peran baru', menu: ['penawaran'], cakupan: 'sendiri', ekspor: false, sample: false } : t === 'tim' ? { id: idBaru('tim'), nama: 'Tim baru', anggota: [] } : { email: '', peran: '', tim: '', salesman: '' });
      AK_UBAH = true; return gambarAkses();
    }
    if (e.target.id === 'akSimpan') {
      e.target.disabled = true; $('#akErr').textContent = '';
      try { const admin = AK.admin; const r = await api('/akses', { method: 'POST', body: JSON.stringify({ konfig: AK }) }); AK = { ...r.konfig, admin }; AK_UBAH = false; gambarAkses(); toast('Pengaturan akses disimpan'); }
      catch (er) { $('#akErr').textContent = er.message; e.target.disabled = false; }
    }
  });
}
