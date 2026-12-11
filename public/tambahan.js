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
let AK = null, AK_PROYEK = [], AK_UBAH = false;
async function bukaAkses() {
  const el = $('#aksesIsi');
  if (!IZIN.aktif) {
    el.innerHTML = `<p>Hak akses <b>belum aktif</b>. Saat ini semua pengguna yang bisa login memiliki akses penuh.</p><p>Untuk mengaktifkan, isi variabel lingkungan di server lalu deploy / jalankan ulang:</p>
      <ul><li><code>ADMIN_EMAILS</code> — email akun Zahir yang menjadi Admin (pisahkan dengan koma)</li><li><code>SESSION_SECRET</code> — teks acak minimal 32 karakter</li><li>Vercel: hubungkan Redis dari Marketplace (<code>KV_REST_API_URL</code>, <code>KV_REST_API_TOKEN</code>)</li><li><code>RSA_PRIVATE_KEY_B64</code> — kunci login yang sama di semua instance Vercel</li></ul>`;
    return;
  }
  if (AK && AK_UBAH) return gambarAkses();   // jangan buang perubahan yang belum disimpan
  el.innerHTML = '<p class="muted">Memuat pengaturan akses…</p>';
  try { const r = await api('/akses'); AK = r.konfig; AK.admin = r.admin; AK_UBAH = false; gambarAkses(); muatProyek(); }
  catch (e) { el.innerHTML = `<p class="err">${esc(e.message)}</p>`; }
}
// daftar proyek (= salesman) langsung dari data master Zahir
async function muatProyek() {
  try { AK_PROYEK = ((await api('/master/proyek')).results || []).sort((a, b) => a.name.localeCompare(b.name, 'id')); gambarAkses(); }
  catch (e) { const el = $('#akInfoProyek'); if (el) el.textContent = 'Daftar proyek tidak bisa diambil dari Zahir: ' + e.message; }
}
function gambarAkses() {
  if (!AK) return;
  const nama = p => (p.code && p.code !== p.name ? p.code + ' · ' : '') + p.name;
  const opsiProyek = u => {
    const ada = AK_PROYEK.some(p => p.id === u.proyek);
    return `<option value="">— pilih proyek —</option>` + (u.proyek && !ada ? `<option value="${esc(u.proyek)}" selected>${esc(u.proyekNama || u.proyek)}</option>` : '')
      + AK_PROYEK.map(p => `<option value="${esc(p.id)}"${p.id === u.proyek ? ' selected' : ''}>${esc(nama(p))}</option>`).join('');
  };
  $('#aksesIsi').innerHTML = `
    <div class="ak-peran">
      <div class="ak-p"><b>Admin</b><span>Semua menu &amp; semua data, termasuk Barang Diminta, Analitik, dan pengaturan ini.</span><small>Ditentukan server (ADMIN_EMAILS): ${AK.admin.map(esc).join(', ')}</small></div>
      <div class="ak-p"><b>Salesman</b><span>Menu Penawaran Harga, Top Pelanggan, Top Barang, dan Sample — hanya data <b>proyeknya sendiri</b>. Boleh input Sample In/Out untuk proyeknya, ekspor &amp; cetak.</span><small>Didaftarkan di bawah. Email yang tidak terdaftar tidak bisa membuka data.</small></div>
    </div>
    <h3 class="mt">Salesman</h3><p class="muted small" id="akInfoProyek">${AK_PROYEK.length ? n0(AK_PROYEK.length) + ' proyek dari Zahir.' : 'Mengambil daftar proyek dari Zahir…'}</p>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Email akun Zahir</th><th>Proyek (salesman)</th><th></th></tr></thead><tbody>
    ${AK.pengguna.map((u, i) => `<tr><td><input type="email" data-i="${i}" data-f="email" value="${esc(u.email)}" placeholder="nama@perusahaan.com" aria-label="Email"></td>
      <td><select data-i="${i}" data-f="proyek" aria-label="Proyek">${opsiProyek(u)}</select></td>
      <td><button class="btn small" type="button" data-hapus="${i}">Hapus</button></td></tr>`).join('') || '<tr><td colspan="3" class="muted">Belum ada salesman terdaftar.</td></tr>'}
    </tbody></table></div><button class="btn small" type="button" data-tambah="1">+ Tambah salesman</button>
    <div class="row mt"><button class="btn primary" type="button" id="akSimpan">Simpan perubahan</button><span class="err" id="akErr" role="alert"></span></div>`;
}
function pasangAkses() {
  const el = $('#aksesIsi');
  const ubah = e => {
    const t = e.target, f = t.dataset.f; if (!f || !AK) return; const u = AK.pengguna[+t.dataset.i]; AK_UBAH = true;
    if (f === 'proyek') { u.proyek = t.value; u.proyekNama = (AK_PROYEK.find(p => p.id === t.value) || {}).name || ''; } else u[f] = t.value;
  };
  el.addEventListener('input', ubah); el.addEventListener('change', ubah);
  el.addEventListener('click', async e => {
    if (!AK) return;
    const h = e.target.dataset.hapus;
    if (h != null) { AK.pengguna.splice(+h, 1); AK_UBAH = true; return gambarAkses(); }
    if (e.target.dataset.tambah) { AK.pengguna.push({ email: '', proyek: '', proyekNama: '' }); AK_UBAH = true; gambarAkses(); const inp = $$('#aksesIsi input[data-f=email]'); if (inp.length) inp[inp.length - 1].focus(); return; }
    if (e.target.id === 'akSimpan') {
      e.target.disabled = true; $('#akErr').textContent = '';
      try { const admin = AK.admin; const r = await api('/akses', { method: 'POST', body: JSON.stringify({ konfig: { versi: AK.versi, pengguna: AK.pengguna } }) }); AK = { ...r.konfig, admin }; AK_UBAH = false; gambarAkses(); toast('Pengaturan akses disimpan'); }
      catch (er) { $('#akErr').textContent = er.message; e.target.disabled = false; }
    }
  });
}
