/* Menu Analitik, halaman Tim & Akses, dan ekspor Excel/PDF. Dimuat sebelum app.js; fungsinya memakai utilitas app.js saat dipanggil. */
'use strict';

/* ================= ANALITIK ================= */
// Konversi penawaran → faktur: penawaran terkonversi bila dalam KONV_HARI hari setelah tanggalnya ada faktur ke pelanggan yang sama
// yang memuat minimal satu barang yang ditawarkan (bila rincian barang penawaran belum termuat: faktur apa pun ke pelanggan itu).
const KONV_HARI = 60;
function konversi(rows) {
  const fak = new Map();
  for (const r of rows) if (r.sumber === 'jual') { const k = r.contact_id || ''; if (!fak.has(k)) fak.set(k, []); fak.get(k).push(r); }
  const q = rows.filter(r => r.sumber === 'pen').map(r => {
    const brg = new Set((r.items || []).map(x => x.product_id)), akhir = geserHari(r.tanggal, KONV_HARI);
    const cocok = (fak.get(r.contact_id || '') || []).filter(f => f.tanggal >= r.tanggal && f.tanggal <= akhir && (!brg.size || brg.has(f.product_id)));
    const pertama = cocok.reduce((m, f) => !m || f.tanggal < m ? f.tanggal : m, '');
    return { r, konv: cocok.length > 0, baris: cocok, faktur: [...new Set(cocok.map(f => f.no_invoice || f.nomor || f.transaction_id))], hari: pertama ? Math.round((dariYmd(pertama) - dariYmd(r.tanggal)) / 864e5) : null };
  });
  return { q };
}
function rincianKonversi(judul, qs) {
  rincian(judul, `${n0(qs.length)} penawaran · ${n0(qs.filter(q => q.konv).length)} jadi faktur (≤ ${KONV_HARI} hari)`,
    [{ k: 'tanggal', label: 'Tanggal', v: q => q.r.tanggal, fmt: tgl, cls: 'nw' }, { k: 'nomor', label: 'Penawaran', v: q => q.r.nomor, cls: 'nw' }, { k: 'pel', label: 'Pelanggan', v: q => q.r.nama_pelanggan },
      { k: 's', label: 'Salesman', v: q => salesNama(q.r) }, { k: 'brg', label: 'Barang ditawarkan', v: q => daftarBarang(q.r).join(', ') }, { k: 'st', label: 'Status', v: q => q.konv ? 'Jadi faktur' : 'Belum' },
      { k: 'fk', label: 'Faktur', v: q => q.faktur.join(', ') }, { k: 'hari', label: 'Hari ke faktur', num: true, v: q => q.hari ?? '', fmt: v => v === '' ? '—' : n0(v) }, { k: 'vf', label: 'Nilai faktur terkait', num: true, v: q => q.baris.reduce((s, b) => s + num(b.nilai), 0), fmt: rp, total: true }],
    [...qs].sort((a, b) => String(b.r.tanggal).localeCompare(String(a.r.tanggal))));
}
function pgAnalitik(all) {
  const A = labelArea(), rows = saring(all), d = dataLalu(), cmp = d && !d.gagal ? d : null;
  const pen = rr => rr.filter(r => r.sumber === 'pen'), jual = rr => rr.filter(r => r.sumber === 'jual');
  const nPen = rr => jumlah('nilai')(pen(rr)), nJual = rr => jumlah('nilai')(jual(rr));
  const rasio = rr => nPen(rr) ? nJual(rr) / nPen(rr) * 100 : null;
  const membeli = rr => { const t = new Set(pen(rr).map(r => r.contact_id)), b = new Set(jual(rr).map(r => r.contact_id)); return t.size ? [...t].filter(x => b.has(x)).length / t.size * 100 : null; };
  const persen = v => v == null ? '—' : v.toLocaleString('id-ID', { maximumFractionDigits: 1 }) + '%';
  const B = banding(rows), KV = konversi(rows), konvPct = rr => { const k = rr === rows ? KV : konversi(rr); return k.q.length ? k.q.filter(q => q.konv).length / k.q.length * 100 : null; };
  $('#kpis').innerHTML = kpi('Penjualan', rpS(nJual(rows)), n0(banyak(r => r.transaction_id)(jual(rows))) + ' faktur', rp(nJual(rows)), { hero: true, ikon: 'uang', spark: seri(jual(rows), r => num(r.nilai)), banding: B(nJual, rpS) })
    + kpi('Nilai penawaran', rpS(nPen(rows)), n0(pen(rows).length) + ' penawaran', rp(nPen(rows)), { ikon: 'dok', warna: '#E8503A', spark: seri(pen(rows), r => num(r.nilai)), banding: B(nPen, rpS) })
    + kpi('Rasio penjualan ÷ penawaran', persen(rasio(rows)), 'nilai, bukan konversi', '', { ikon: 'persen', warna: '#2E9E5B', banding: B(rasio, persen, true) })
    + kpi('Konversi penawaran → faktur', persen(konvPct(rows)), `${n0(KV.q.filter(q => q.konv).length)} dari ${n0(KV.q.length)} penawaran · ≤ ${KONV_HARI} hari`, '', { ikon: 'orang', warna: '#E39B2C', banding: B(konvPct, persen, true) });

  $('#charts').innerHTML = card('cT', 'Tren penjualan', 'Dari faktur penjualan', pilihGrafik(), 'span2') + card('cA', 'Penjualan per salesman', 'Klik untuk menyaring') + card('cB', 'Nilai penawaran per salesman', 'Klik untuk menyaring');
  $('#cT .card-b').innerHTML = tren(jual(rows), r => num(r.nilai), { label: 'Penjualan', hitung: r => r.transaction_id, rowsLalu: jual(saring(d?.rows || [])) });
  const per = rr => group(rr, salesKey, r => ({ key: salesKey(r), label: salesNama(r), value: 0 }), (g, r) => { g.value += num(r.nilai); });
  for (const [id, data] of [['#cA', per(jual(rows))], ['#cB', per(pen(rows))]]) {
    const el = $(id + ' .card-b'); el.innerHTML = bars(teratas(data, g => g.value, 15), { avatar: 'inisial' });
    ikatBars(el, k => { $('#fSales').value = k; gambarUlang(); });
  }

  const mode = VIEW.analitik || 'sales';
  const opsi = { opts: [['sales', 'Kinerja salesman'], ['konvS', 'Konversi per salesman'], ['konvP', 'Konversi per pelanggan'], ['pel', 'Perubahan pelanggan'], ['brg', 'Perubahan barang']], val: mode, fn: v => { VIEW.analitik = v; pgAnalitik(all); } };
  if (mode === 'konvS' || mode === 'konvP') {
    const perS = mode === 'konvS', m = new Map();
    for (const q of KV.q) {
      const k = perS ? salesKey(q.r) : q.r.contact_id || TANPA; let g = m.get(k);
      if (!g) { g = { key: k, nama: perS ? salesNama(q.r) : q.r.nama_pelanggan || '(tanpa nama)', kode: perS ? '' : q.r.kode_pelanggan || '', sales: new Set(), q: [], baris: new Set() }; m.set(k, g); }
      g.q.push(q); g.sales.add(salesNama(q.r)); q.baris.forEach(b => g.baris.add(b));
    }
    const out = [...m.values()].map(g => { const kv = g.q.filter(q => q.konv), hari = kv.map(q => q.hari); return { ...g, n: g.q.length, nKonv: kv.length, pct: g.q.length ? kv.length / g.q.length * 100 : 0,
      vPen: g.q.reduce((s, q) => s + num(q.r.nilai), 0), vFaktur: [...g.baris].reduce((s, b) => s + num(b.nilai), 0), rata: hari.length ? hari.reduce((s, x) => s + x, 0) / hari.length : null }; })
      .sort((a, b) => b.pct - a.pct || b.n - a.n);
    laporan({ judul: perS ? 'Konversi penawaran per salesman' : 'Konversi penawaran per pelanggan', mode: opsi, rows: out,
      sub: `Penawaran dihitung <b>terkonversi</b> bila dalam ${KONV_HARI} hari setelah tanggal penawaran ada faktur ke pelanggan yang sama yang memuat minimal satu barang yang ditawarkan. Faktur yang diperiksa hanya yang ada di periode ini, jadi penawaran di akhir periode bisa belum sempat jadi faktur. Klik baris untuk melihat penawarannya.`,
      klik: g => rincianKonversi((perS ? 'Penawaran ' : 'Penawaran untuk ') + g.nama, g.q),
      cols: [...(perS ? [] : [{ k: 'kode', label: 'Kode', cls: 'nw' }]), { k: 'nama', label: perS ? 'Salesman' : 'Pelanggan' }, ...(perS ? [] : [{ k: 'sl', label: 'Salesman', v: g => [...g.sales].join(', ') }]),
        { k: 'n', label: 'Penawaran', num: true, fmt: n0, total: true }, { k: 'nKonv', label: 'Jadi faktur', num: true, fmt: n0, total: true },
        { k: 'pct', label: 'Konversi', num: true, fmt: v => persen(v), total: rr => persen(rr.reduce((s, g) => s + g.n, 0) ? rr.reduce((s, g) => s + g.nKonv, 0) / rr.reduce((s, g) => s + g.n, 0) * 100 : null) },
        { k: 'vPen', label: 'Nilai penawaran', num: true, fmt: rp, total: true }, { k: 'vFaktur', label: 'Nilai faktur terkait', num: true, fmt: rp, total: true },
        { k: 'rata', label: 'Rata-rata hari', num: true, v: g => g.rata ?? '', fmt: v => v === '' ? '—' : v.toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' hari' }] });
    return;
  }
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
// jenis: csv | excel | pdf | cetak — diatur per peran di Tim & Akses
const bolehEkspor = (jenis) => !!IZIN && IZIN.ekspor && (!jenis || !Array.isArray(IZIN.eksporJenis) || IZIN.eksporJenis.includes(jenis));
function siapEkspor(jenis) {
  if (!bolehEkspor(jenis)) { toast('Peran Anda tidak memiliki izin ekspor' + (jenis ? ' ' + jenis.toUpperCase() : '')); return false; }
  if (MEMUAT && (SEBAGIAN || !DATA)) { toast('Tunggu sampai data selesai dimuat'); return false; }
  if (!DATA) { toast('Belum ada data untuk diekspor'); return false; }
  return true;
}
function unduhXlsx() {
  if (!siapEkspor('excel')) return;
  const teks = el => el ? el.textContent.trim() : '';
  const filter = ['#fSales', '#fGudang'].filter(s => $(s).value && !$(s).closest('.f').classList.contains('hide')).map(s => $(s).selectedOptions[0].textContent);
  if (AREA_PILIH) filter.push(labelArea() + ': ' + (opsiArea().filter(([k]) => AREA_PILIH.has(k)).map(x => x[1]).join(', ') || '(tidak ada)'));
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
  if (!siapEkspor('pdf')) return;
  const tema = document.documentElement.dataset.tema, judul = document.title;
  document.documentElement.dataset.tema = 'terang'; document.body.classList.add('cetak-lengkap'); document.title = namaBerkas();
  window.addEventListener('afterprint', () => { document.documentElement.dataset.tema = tema; document.body.classList.remove('cetak-lengkap'); document.title = judul; }, { once: true });
  toast('Pada dialog cetak, pilih "Simpan sebagai PDF"'); setTimeout(() => window.print(), 150);
}

/* ================= TIM & AKSES ================= */
// Hak akses per peran (ACL): matriks peran × menu & izin, lalu tiap email diberi satu peran.
let AK = null, AK_PROYEK = [], AK_UBAH = false;
const AK_MENU = [['analitik', 'Analitik'], ['penawaran', 'Penawaran Harga'], ['pelanggan', 'Top Pelanggan'], ['barang', 'Top Barang'], ['diminta', 'Barang Diminta'], ['pembelian', 'Top Pembelian'], ['sample', 'Sample'], ['harga', 'Harga Jual']];
const AK_IZIN = [['hpp', 'Lihat HPP'], ['ex:csv', 'Ekspor CSV'], ['ex:excel', 'Ekspor Excel'], ['ex:pdf', 'Ekspor PDF'], ['ex:cetak', 'Cetak'], ['sample', 'Input sample'], ['sampleEdit', 'Edit sample'], ['sampleDelete', 'Hapus sample'], ['akses', 'Kelola akses']];
let AK_DEPT = [], AK_KEL = [];   // daftar departemen & kelompok produk dari Zahir untuk batasan per pengguna
const nilaiIzin = (p, k) => k.startsWith('ex:') ? (p.eksporJenis || []).includes(k.slice(3)) : !!p[k];
async function bukaAkses() {
  const el = $('#aksesIsi');
  if (!IZIN.aktif) {
    el.innerHTML = `<p>Hak akses <b>belum aktif</b>. Saat ini semua pengguna yang bisa login memiliki akses penuh.</p><p>Untuk mengaktifkan, isi variabel lingkungan di server lalu deploy / jalankan ulang:</p>
      <ul><li><code>ADMIN_EMAILS</code> — email akun Zahir yang menjadi Admin (pisahkan dengan koma)</li><li><code>SESSION_SECRET</code> — teks acak minimal 32 karakter</li><li><code>RSA_PRIVATE_KEY_B64</code> — kunci login yang sama di semua instance Vercel</li><li><code>AKSES_LOGIN_HOSTS</code> (disarankan) — alamat server Zahir yang dipakai login</li></ul><p class="muted small">Tanpa database: daftar peran &amp; pengguna diatur di halaman ini lalu disalin ke variabel <code>AKSES_JSON</code> di Vercel.</p>`;
    return;
  }
  if (AK && AK_UBAH) return gambarAkses();   // jangan buang perubahan yang belum disimpan
  el.innerHTML = '<p class="muted">Memuat pengaturan akses…</p>';
  try { const r = await api('/akses'); AK = r.konfig; AK.admin = r.admin; AK.mode = r.mode; AK_TEKS = ''; AK_UBAH = false; gambarAkses(); muatProyek(); }
  catch (e) { el.innerHTML = `<p class="err">${esc(e.message)}</p>`; }
}
// daftar proyek (= salesman) langsung dari data master Zahir
async function muatProyek() {
  try { AK_PROYEK = ((await api('/master/proyek')).results || []).sort((a, b) => a.name.localeCompare(b.name, 'id')); if (!AK_UBAH || !$('.ak-pilih[open]')) gambarAkses(); }
  catch (e) { const el = $('#akInfoProyek'); if (el) el.textContent = 'Daftar proyek tidak bisa diambil dari Zahir: ' + e.message; }
  // berurutan: Zahir memutus permintaan paralel
  for (const [j, set] of [['departemen', v => { AK_DEPT = v; }], ['kelompok', v => { AK_KEL = v; }]]) {
    try { set(((await api('/master/' + j)).results || []).filter(x => x.aktif !== false).sort((a, b) => String(a.name).localeCompare(String(b.name), 'id'))); } catch { set([]); }
  }
  if (!$('.ak-pilih[open]')) gambarAkses();
}
// pilihan ganda (departemen / kelompok produk) dalam satu sel: kosong = semua
function pilihGanda(i, jenis, daftar, terpilih, kunci) {
  const n = terpilih.length, sel = new Set(terpilih.map(kunci));
  const ringkas = !n ? 'Semua' : n <= 2 ? terpilih.map(x => x.name || x).join(', ') : n + ' dipilih';
  return `<details class="ak-pilih"><summary title="${esc(terpilih.map(x => x.name || x).join(', ') || 'Semua')}">${esc(ringkas)}</summary><div class="ak-daftar">
    <p class="muted small">Kosongkan semua centang = boleh semua.</p>
    ${daftar.length ? daftar.map(x => `<label><input type="checkbox" data-i="${i}" data-g="${jenis}" data-v="${esc(x.id)}" data-n="${esc(x.name)}"${sel.has(kunci(jenis === 'dept' ? x : x.name)) ? ' checked' : ''}><span>${esc((x.code && x.code !== x.name ? x.code + ' · ' : '') + x.name)}</span></label>`).join('') : '<p class="muted small">Daftar belum termuat dari Zahir…</p>'}
  </div></details>`;
}
function tandaUbah() { const b = $('#akBar'); if (b) b.classList.toggle('ubah', AK_UBAH); const s = $('#akStatus'); if (s) s.textContent = AK_UBAH ? 'Ada perubahan yang belum disimpan' : (AK.mode === 'redis' ? 'Tersimpan di database' : ''); }
let AK_TEKS = '';
// mode env: pengaturan tidak disimpan di server; Admin menyalinnya ke AKSES_JSON di Vercel lalu Redeploy
function kotakEnv() {
  if (AK.mode === 'redis') return `<p class="muted small mt">Pengaturan disimpan di <b>database (Redis)</b>: setelah klik <b>Simpan perubahan</b>, langsung berlaku tanpa Redeploy.</p>`;
  if (AK.mode !== 'env') return '';
  return `<div class="ak-env mt"><p><b>Tanpa database.</b> Pengaturan dibaca dari variabel <code>AKSES_JSON</code> di Vercel, jadi perubahan di halaman ini <b>belum berlaku</b> sampai Anda:</p>
    <ol><li>Klik <b>Salin pengaturan</b> di bawah.</li><li>Vercel → project → <b>Settings → Environment Variables</b> → buat/edit <code>AKSES_JSON</code>, tempel (Ctrl+V), Save.</li><li><b>Deployments</b> → ⋯ pada deployment teratas → <b>Redeploy</b>.</li></ol>
    ${AK_TEKS ? `<p class="small">Teks yang disalin (bila tombol salin tidak berhasil, pilih semua teks ini lalu salin manual):</p><textarea id="akTeks" readonly rows="4" aria-label="Teks AKSES_JSON">${esc(AK_TEKS)}</textarea>` : ''}</div>`;
}
async function salinTeks(t) {
  try { await navigator.clipboard.writeText(t); return true; }
  catch { const a = $('#akTeks'); if (!a) return false; a.focus(); a.select(); try { return document.execCommand('copy'); } catch { return false; } }
}
const akPeran = id => (AK.peran || []).find(p => p.id === id);
function gambarAkses() {
  if (!AK) return;
  const nama = p => (p.code && p.code !== p.name ? p.code + ' · ' : '') + p.name;
  const opsiProyek = u => {
    const ada = AK_PROYEK.some(p => p.id === u.proyek), p = akPeran(u.peran), perlu = p && p.cakupan === 'sendiri';
    return `<option value="">${perlu ? '— pilih proyek —' : '— semua proyek —'}</option>` + (u.proyek && !ada ? `<option value="${esc(u.proyek)}" selected>${esc(u.proyekNama || u.proyek)}</option>` : '')
      + AK_PROYEK.map(p => `<option value="${esc(p.id)}"${p.id === u.proyek ? ' selected' : ''}>${esc(nama(p))}</option>`).join('');
  };
  const cek = (i, k, v, label) => `<td class="ak-c"><input type="checkbox" data-p="${i}" data-k="${k}"${v ? ' checked' : ''} aria-label="${esc(label)}"></td>`;
  const pakai = id => AK.pengguna.filter(u => u.peran === id).length;
  $('#aksesIsi').innerHTML = `
    <div class="ak-bar${AK_UBAH ? ' ubah' : ''}" id="akBar"><span id="akStatus" class="muted small">${AK_UBAH ? 'Ada perubahan yang belum disimpan' : AK.mode === 'redis' ? 'Tersimpan di database' : ''}</span><button class="btn primary" type="button" data-simpan="1">${AK.mode === 'env' ? 'Salin pengaturan' : 'Simpan perubahan'}</button></div>
    <h3>Peran &amp; hak akses</h3>
    <p class="muted small">Centang menu dan izin untuk tiap peran. <b>Data</b> = <i>Semua</i> (semua salesman) atau <i>Proyek sendiri</i> (hanya data proyek/salesman yang dipasang pada pengguna). Email Admin server (${AK.admin.map(esc).join(', ')}) selalu punya akses penuh.</p>
    <h4 class="ak-sub">Menu yang boleh dibuka</h4>
    <div class="tbl-wrap"><table class="tbl ak-acl"><thead><tr><th>Peran</th>${AK_MENU.map(([, t]) => `<th class="ak-c">${esc(t)}</th>`).join('')}<th>Data</th></tr></thead><tbody>
    ${AK.peran.map((p, i) => `<tr><td><input data-p="${i}" data-k="nama" value="${esc(p.nama)}" maxlength="40" aria-label="Nama peran" class="ak-nama"></td>
      ${AK_MENU.map(([m, t]) => cek(i, 'menu:' + m, p.menu.includes(m), p.nama + ' — ' + t)).join('')}
      <td><select data-p="${i}" data-k="cakupan" aria-label="Cakupan data"><option value="semua"${p.cakupan === 'semua' ? ' selected' : ''}>Semua</option><option value="sendiri"${p.cakupan === 'sendiri' ? ' selected' : ''}>Proyek sendiri</option></select></td></tr>`).join('')}
    </tbody></table></div>
    <h4 class="ak-sub">Izin</h4>
    <div class="tbl-wrap"><table class="tbl ak-acl"><thead><tr><th>Peran</th>${AK_IZIN.map(([, t]) => `<th class="ak-c">${esc(t)}</th>`).join('')}<th class="ak-c">Pengguna</th><th></th></tr></thead><tbody>
    ${AK.peran.map((p, i) => `<tr><td class="ak-nama-t">${esc(p.nama)}</td>
      ${AK_IZIN.map(([k, t]) => cek(i, k, nilaiIzin(p, k), p.nama + ' — ' + t)).join('')}
      <td class="ak-c">${n0(pakai(p.id))}</td><td><button class="btn small" type="button" data-hapus-p="${i}"${pakai(p.id) ? ' disabled title="Masih dipakai pengguna"' : ''}>Hapus</button></td></tr>`).join('')}
    </tbody></table></div><button class="btn small" type="button" data-tambah-p="1">+ Tambah peran</button>

    <h3 class="mt">Pengguna</h3><p class="muted small" id="akInfoProyek">${AK_PROYEK.length ? n0(AK_PROYEK.length) + ' proyek dari Zahir. Proyek wajib dipilih untuk peran dengan data "Proyek sendiri".' : 'Mengambil daftar proyek dari Zahir…'} Email yang tidak terdaftar tidak bisa membuka data.</p>
    <div class="tbl-wrap ak-wrap"><table class="tbl"><thead><tr><th>Email akun Zahir</th><th>Peran</th><th>Proyek (salesman)</th><th>Departemen</th><th>Kelompok produk</th><th></th></tr></thead><tbody>
    ${AK.pengguna.map((u, i) => `<tr><td><input type="email" data-i="${i}" data-f="email" value="${esc(u.email)}" placeholder="nama@perusahaan.com" aria-label="Email"></td>
      <td><select data-i="${i}" data-f="peran" aria-label="Peran"><option value="">— pilih peran —</option>${AK.peran.map(p => `<option value="${esc(p.id)}"${p.id === u.peran ? ' selected' : ''}>${esc(p.nama)}</option>`).join('')}</select></td>
      <td><select data-i="${i}" data-f="proyek" aria-label="Proyek">${opsiProyek(u)}</select></td>
      <td>${pilihGanda(i, 'dept', AK_DEPT, u.departemen || [], x => String(x.id || x.name))}</td>
      <td>${pilihGanda(i, 'kel', AK_KEL, u.kelompok || [], x => String(x).toLowerCase())}</td>
      <td><button class="btn small" type="button" data-hapus="${i}">Hapus</button></td></tr>`).join('') || '<tr><td colspan="6" class="muted">Belum ada pengguna terdaftar.</td></tr>'}
    </tbody></table></div><button class="btn small" type="button" data-tambah="1">+ Tambah pengguna</button>
    ${kotakEnv()}
    <div class="row mt"><button class="btn primary" type="button" id="akSimpan" data-simpan="1">${AK.mode === 'env' ? 'Salin pengaturan' : 'Simpan perubahan'}</button><span class="err" id="akErr" role="alert"></span></div>`;
}
function idPeranBaru(nama) {
  const dasar = String(nama || 'peran').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'peran';
  let id = dasar, n = 2; while (akPeran(id)) id = dasar + '-' + n++; return id;
}
function pasangAkses() {
  const el = $('#aksesIsi');
  const ubah = e => {
    const t = e.target; if (!AK) return;
    if (t.dataset.p != null) {
      const p = AK.peran[+t.dataset.p], k = t.dataset.k; AK_UBAH = true;
      if (k === 'nama') { p.nama = t.value; const sel = $$('#aksesIsi .ak-nama-t')[+t.dataset.p]; if (sel) sel.textContent = t.value; }
      else if (k === 'cakupan') p.cakupan = t.value;
      else if (k.startsWith('menu:')) { const m = k.slice(5); p.menu = t.checked ? [...new Set([...p.menu, m])] : p.menu.filter(x => x !== m); if (m === 'sample' && !t.checked) { p.sample = false; p.sampleEdit = false; p.sampleDelete = false; gambarAkses(); } }
      else if (k.startsWith('ex:')) { const j = k.slice(3); p.eksporJenis = t.checked ? [...new Set([...(p.eksporJenis || []), j])] : (p.eksporJenis || []).filter(x => x !== j); p.ekspor = p.eksporJenis.length > 0; }
      else { p[k] = t.checked; if ((k === 'sample' || k === 'sampleEdit' || k === 'sampleDelete') && t.checked && !p.menu.includes('sample')) { p.menu.push('sample'); gambarAkses(); } }
      tandaUbah();
      if (e.type === 'change' && (k === 'nama' || k === 'cakupan')) gambarAkses();
      return;
    }
    if (t.dataset.g && e.type === 'change') {
      const u = AK.pengguna[+t.dataset.i]; AK_UBAH = true;
      if (t.dataset.g === 'dept') { const ada = (u.departemen || []).filter(d => String(d.id || d.name) !== t.dataset.v); u.departemen = t.checked ? [...ada, { id: t.dataset.v, name: t.dataset.n }] : ada; }
      else { const ada = (u.kelompok || []).filter(k => k.toLowerCase() !== t.dataset.n.toLowerCase()); u.kelompok = t.checked ? [...ada, t.dataset.n] : ada; }
      const det = t.closest('details'), n = t.dataset.g === 'dept' ? u.departemen : u.kelompok;
      if (det) det.querySelector('summary').textContent = !n.length ? 'Semua' : n.length <= 2 ? n.map(x => x.name || x).join(', ') : n.length + ' dipilih';
      return tandaUbah();
    }
    const f = t.dataset.f; if (!f) return; const u = AK.pengguna[+t.dataset.i]; AK_UBAH = true; tandaUbah();
    if (f === 'proyek') { u.proyek = t.value; u.proyekNama = (AK_PROYEK.find(p => p.id === t.value) || {}).name || ''; }
    else { u[f] = t.value; if (f === 'peran' && e.type === 'change') gambarAkses(); }
  };
  el.addEventListener('input', ubah); el.addEventListener('change', ubah);
  el.addEventListener('click', async e => {
    if (!AK) return;
    const d = e.target.dataset;
    if (d.hapus != null) { AK.pengguna.splice(+d.hapus, 1); AK_UBAH = true; return gambarAkses(); }
    if (d.hapusP != null) { if (!await ask(`Hapus peran ${AK.peran[+d.hapusP].nama}?`)) return; AK.peran.splice(+d.hapusP, 1); AK_UBAH = true; return gambarAkses(); }
    if (d.tambahP) { AK.peran.push({ id: idPeranBaru('peran baru'), nama: 'Peran baru ' + (AK.peran.length + 1), menu: ['sample'], cakupan: 'sendiri', ekspor: false, eksporJenis: [], hpp: false, sample: false, sampleEdit: false, akses: false }); AK_UBAH = true; gambarAkses(); const n = $$('#aksesIsi .ak-nama'); if (n.length) { n[n.length - 1].focus(); n[n.length - 1].select(); } return; }
    if (d.tambah) { AK.pengguna.push({ email: '', peran: (akPeran('sales') || AK.peran[AK.peran.length - 1] || {}).id || '', proyek: '', proyekNama: '', departemen: [], kelompok: [] }); AK_UBAH = true; gambarAkses(); const inp = $$('#aksesIsi input[data-f=email]'); if (inp.length) inp[inp.length - 1].focus(); return; }
    if (e.target.dataset.simpan) {
      $$('#aksesIsi [data-simpan]').forEach(b => { b.disabled = true; }); $('#akErr').textContent = '';
      try { const admin = AK.admin; const r = await api('/akses', { method: 'POST', body: JSON.stringify({ konfig: { versi: AK.versi, peran: AK.peran, pengguna: AK.pengguna } }) }); const mode = AK.mode; AK = { ...r.konfig, admin, mode };
        if (r.mode === 'env') { AK_TEKS = r.teks; gambarAkses(); const ok = await salinTeks(r.teks); toast(ok ? 'Tersalin — tempel ke AKSES_JSON di Vercel lalu Redeploy' : 'Salin teks di kotak secara manual'); }
        else { AK_UBAH = false; gambarAkses(); toast('Pengaturan akses disimpan'); } }
      catch (er) { $('#akErr').textContent = er.message; $$('#aksesIsi [data-simpan]').forEach(b => { b.disabled = false; }); toast('Gagal menyimpan: ' + er.message); }
    }
  });
}
