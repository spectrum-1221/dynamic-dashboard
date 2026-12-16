// Manajemen Akses / Tim: peran, izin, tim, sesi bertanda tangan, dan penyimpanan.
// Aktif hanya bila env ADMIN_EMAILS diisi. Konfigurasi berlaku untuk satu instalasi (semua perusahaan).
// Sengaja TIDAK dikunci per perusahaan: id/slug perusahaan dikirim browser, sehingga bisa dipalsukan untuk lolos dari aturan.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MENU = ['analitik', 'penawaran', 'pelanggan', 'barang', 'diminta', 'pembelian', 'sample'];
// Hak akses (ACL) per PERAN yang diatur Admin di menu Tim & Akses. Tiap peran menentukan:
//  menu yang boleh dibuka, cakupan data (semua / hanya proyek sendiri), ekspor, input sample, edit sample, kelola akses.
// Email di ADMIN_EMAILS selalu Admin penuh (tidak bisa dikunci dari pengaturan).
const CAKUPAN = ['semua', 'sendiri'];
// menu yang boleh meminta tiap laporan
const MENU_LAPORAN = { penawaran: ['penawaran', 'analitik'], penjualan: ['pelanggan', 'barang', 'analitik'], pindah: ['diminta'], pembelian: ['pembelian'], sample: ['sample'] };
const PERAN_BAWAAN = () => [
  { id: 'admin', nama: 'Admin', menu: [...MENU], cakupan: 'semua', ekspor: true, sample: true, sampleEdit: true, akses: true },
  { id: 'manajer', nama: 'Manajer', menu: [...MENU], cakupan: 'semua', ekspor: true, sample: false, sampleEdit: false, akses: false },
  { id: 'sales', nama: 'Salesman', menu: ['sample'], cakupan: 'sendiri', ekspor: true, sample: true, sampleEdit: true, akses: false },
];
const BAWAAN = () => ({ versi: 0, peran: PERAN_BAWAAN(), pengguna: [] });

const normEmail = v => String(v || '').trim().toLowerCase();
const daftarAdmin = (v = process.env.ADMIN_EMAILS) => String(v || '').split(/[,;\s]+/).map(normEmail).filter(Boolean);
const aktif = () => daftarAdmin().length > 0;
const galat = (pesan, status = 400) => Object.assign(new Error(pesan), { status });
const teks = (v, maks = 120) => String(v ?? '').trim().slice(0, maks);

// bersihkan & validasi konfigurasi: { versi, peran: [...], pengguna: [{ email, peran, proyek, proyekNama }] }.
// ketat=false saat MEMBACA data tersimpan: baris lama/tidak lengkap dilewati, tidak menggagalkan semua.
// Data versi lama (tanpa daftar peran) memakai peran bawaan dan penggunanya menjadi Salesman.
function rapikan(c, ketat = true) {
  if (!c || typeof c !== 'object' || !Array.isArray(c.pengguna)) throw galat('Format konfigurasi akses tidak valid');
  if (c.pengguna.length > 1000) throw galat('Terlalu banyak pengguna (maks. 1000)');
  const sumberP = Array.isArray(c.peran) ? c.peran : PERAN_BAWAAN();
  if (sumberP.length > 30) throw galat('Terlalu banyak peran (maks. 30)');
  const peran = [], idP = new Set(), namaP = new Set();
  for (const p of sumberP) {
    const o = { id: teks(p && p.id, 30).toLowerCase(), nama: teks(p && p.nama, 40), menu: MENU.filter(m => Array.isArray(p && p.menu) && p.menu.includes(m)),
      cakupan: CAKUPAN.includes(p && p.cakupan) ? p.cakupan : 'sendiri', ekspor: !!(p && p.ekspor), sample: !!(p && p.sample), sampleEdit: !!(p && p.sampleEdit), akses: !!(p && p.akses) };
    let salah = '';
    if (!/^[a-z0-9][a-z0-9-]{0,29}$/.test(o.id)) salah = 'Kode peran tidak valid: ' + (o.id || '(kosong)');
    else if (!o.nama) salah = 'Nama peran belum diisi';
    else if (idP.has(o.id) || namaP.has(o.nama.toLowerCase())) salah = 'Peran ganda: ' + o.nama;
    else if (!o.menu.length) salah = `Peran ${o.nama}: pilih minimal satu menu`;
    if (salah) { if (ketat) throw galat(salah); continue; }
    if ((o.sample || o.sampleEdit) && !o.menu.includes('sample')) o.menu.push('sample');   // input/edit sample perlu menu Sample
    idP.add(o.id); namaP.add(o.nama.toLowerCase()); peran.push(o);
  }
  if (ketat && !peran.length) throw galat('Minimal harus ada satu peran');
  const lihat = new Set(), pengguna = [];
  for (const u of c.pengguna) {
    const o = { email: normEmail(u && u.email).slice(0, 120), peran: teks(u && u.peran, 30).toLowerCase() || (Array.isArray(c.peran) ? '' : 'sales'), proyek: teks(u && (u.proyek || u.salesman), 200), proyekNama: teks(u && u.proyekNama, 200) };
    const p = peran.find(x => x.id === o.peran);
    let salah = '';
    if (!/^[^\s@]+@[^\s@]+$/.test(o.email)) salah = 'Email tidak valid: ' + (o.email || '(kosong)');
    else if (!p) salah = 'Peran belum dipilih / tidak ada untuk ' + o.email;
    else if (p.cakupan === 'sendiri' && !o.proyek) salah = `Proyek (salesman) belum dipilih untuk ${o.email} — peran ${p.nama} hanya melihat data proyeknya sendiri`;
    else if (lihat.has(o.email)) salah = 'Email ganda: ' + o.email;
    if (salah) { if (ketat) throw galat(salah); continue; }
    if (p.cakupan === 'semua' && !p.sample) { o.proyek = ''; o.proyekNama = ''; }
    lihat.add(o.email); pengguna.push(o);
  }
  return { versi: Number(c.versi) || 0, peran, pengguna };
}

// izin efektif seorang pengguna. null = tidak punya akses.
// salesman: null = semua data; array = hanya baris yang salesman_id-nya (id ATAU nama proyek) ada di array
function izinUntuk(konfig, email, admins = daftarAdmin()) {
  const e = normEmail(email); if (!e) return null;
  if (admins.includes(e)) return { admin: true, email: e, peran: 'Admin', menu: [...MENU], cakupan: 'semua', ekspor: true, sample: true, sampleEdit: true, salesman: null };
  const u = (konfig.pengguna || []).find(x => x.email === e); if (!u) return null;
  const p = (konfig.peran || PERAN_BAWAAN()).find(x => x.id === u.peran); if (!p || !p.menu || !p.menu.length) return null;
  const sendiri = p.cakupan !== 'semua'; if (sendiri && !u.proyek) return null;
  return { admin: !!p.akses, email: e, peran: p.nama, menu: [...p.menu], cakupan: sendiri ? 'sendiri' : 'semua', ekspor: !!p.ekspor, sample: !!p.sample, sampleEdit: !!p.sampleEdit,
    salesman: sendiri ? [u.proyek, u.proyekNama].filter(Boolean) : null, proyek: u.proyek || '', proyekNama: u.proyekNama || '' };
}

const bolehLaporan = (izin, jenis) => !!izin && (MENU_LAPORAN[jenis] || []).some(m => izin.menu.includes(m));
function saringBaris(rows, izin) {
  if (!izin || !rows) return izin ? rows : [];
  if (!izin.salesman) return rows;
  const boleh = new Set(izin.salesman.map(String));
  return rows.filter(r => r.salesman_id && boleh.has(String(r.salesman_id)));
}

// ---------- sesi bertanda tangan (tanpa penyimpanan di server, jadi aman untuk serverless) ----------
const SESI_MS = 12 * 3600 * 1000;
let KUNCI_ACAK = null;
function kunciSesi() {
  const s = String(process.env.SESSION_SECRET || '');
  if (s.length >= 32) return s;
  if (process.env.VERCEL) throw galat('SESSION_SECRET (minimal 32 karakter) belum diisi di server', 503);
  return KUNCI_ACAK || (KUNCI_ACAK = crypto.randomBytes(32).toString('hex'));
}
const hmac = s => crypto.createHmac('sha256', kunciSesi()).update(s).digest('base64url');
const sidik = t => crypto.createHash('sha256').update(String(t)).digest('base64url');
function buatSesi({ email, host, token }, now = Date.now()) {
  const isi = Buffer.from(JSON.stringify({ e: normEmail(email), h: host, t: sidik(token), x: now + SESI_MS })).toString('base64url');
  return isi + '.' + hmac(isi);
}
function bacaSesi(sesi, token, now = Date.now()) {
  const [isi, ttd] = String(sesi || '').split('.'); if (!isi || !ttd) return null;
  const a = Buffer.from(ttd), b = Buffer.from(hmac(isi));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try { const j = JSON.parse(Buffer.from(isi, 'base64url').toString('utf8')); return j.x > now && j.t === sidik(token) ? { email: j.e, host: j.h } : null; } catch { return null; }
}

// ---------- penyimpanan: variabel AKSES_JSON (hanya-baca), Redis REST (Vercel Marketplace / Upstash), atau file di folder data ----------
// env: AKSES_JSON diisi → dipakai (prioritas). Di Vercel tanpa Redis juga mode env (kosong = belum ada pengguna terdaftar).
const modeSimpan = () => process.env.AKSES_JSON !== undefined ? 'env' : redisCfg() ? 'redis' : process.env.VERCEL ? 'env' : 'file';
function bacaEnv() {
  let t = String(process.env.AKSES_JSON || '').trim();
  if (!t) return null;
  if (!t.startsWith('{')) { try { t = Buffer.from(t, 'base64').toString('utf8').trim(); } catch { /* biar gagal di bawah */ } }
  try { JSON.parse(t); } catch { throw galat('AKSES_JSON di server bukan teks pengaturan yang valid — salin ulang dari halaman Tim & Akses', 503); }
  return t;
}
const redisCfg = () => {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL, token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url, token } : null;
};
const KUNCI = () => process.env.AKSES_KEY || 'dynamic-dashboard:akses';
async function redis(cfg, perintah) {
  let r, j;
  try { r = await fetch(cfg.url, { method: 'POST', headers: { Authorization: 'Bearer ' + cfg.token, 'Content-Type': 'application/json' }, body: JSON.stringify(perintah), signal: AbortSignal.timeout(10000) }); j = await r.json(); }
  catch (e) { throw galat('Penyimpanan akses tidak bisa dihubungi: ' + e.message, 503); }
  if (!r.ok || j.error) throw galat('Penyimpanan akses menolak permintaan: ' + (j.error || 'HTTP ' + r.status), 503);
  return j.result;
}
function buatPenyimpanan(dirData) {
  const berkas = path.join(dirData, 'akses.json');
  let cache = null, kapan = 0;
  async function baca(segar = false) {
    if (!segar && cache && Date.now() - kapan < 15000) return cache;
    const cfg = redisCfg(), mode = modeSimpan(); let isi = null;
    if (mode === 'env') isi = bacaEnv();
    else if (cfg) isi = await redis(cfg, ['GET', KUNCI()]);
    else {
      if (process.env.VERCEL) throw galat('Penyimpanan akses belum diatur: hubungkan Redis (KV_REST_API_URL dan KV_REST_API_TOKEN)', 503);
      try { isi = fs.readFileSync(berkas, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw galat('File akses tidak bisa dibaca: ' + e.message, 503); }
    }
    // data rusak tidak boleh diam-diam diganti bawaan
    try { cache = isi ? rapikan(JSON.parse(isi), false) : BAWAAN(); } catch (e) { throw galat('Data akses rusak: ' + e.message, 503); }
    kapan = Date.now(); return cache;
  }
  async function tulis(baru) {
    const lama = await baca(true), c = rapikan(baru);
    // mode env: tidak disimpan di server — hasilnya disalin Admin ke AKSES_JSON di Vercel lalu Redeploy
    if (modeSimpan() === 'env') { c.versi = lama.versi + 1; return c; }
    if (c.versi !== lama.versi) throw galat('Konfigurasi sudah diubah dari tempat lain. Muat ulang halaman lalu simpan lagi.', 409);
    c.versi = lama.versi + 1;
    const cfg = redisCfg(), isi = JSON.stringify(c);
    if (cfg) await redis(cfg, ['SET', KUNCI(), isi]);
    else { fs.mkdirSync(dirData, { recursive: true }); fs.writeFileSync(berkas + '.tmp', isi); fs.renameSync(berkas + '.tmp', berkas); }
    cache = c; kapan = Date.now(); return c;
  }
  return { baca, tulis };
}

// ---------- pengaman alamat tujuan ----------
const ipv4 = h => /^(\d{1,3})(\.\d{1,3}){3}$/.test(h) && h.split('.').every(n => Number(n) <= 255);
// alamat lokal/privat harus benar-benar IP (bukan nama domain berawalan "10." dsb.). Di Vercel tidak ada alamat lokal yang sah.
function isLocalHost(h) {
  if (process.env.VERCEL) return false;
  if (h === 'localhost' || h === '::1' || h === '[::1]' || /\.local$/.test(h)) return true;
  return ipv4(h) && (/^(127|10)\./.test(h) || /^192\.168\./.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h));
}
// domain induk: untuk akhiran dua tingkat seperti co.id diambil tiga label
function domainInduk(h) {
  const p = String(h).split('.'), dua = p.length > 2 && p[p.length - 1].length === 2 && /^(co|or|ac|go|web|my|biz|sch|net|com|desa|mil|ponpes)$/.test(p[p.length - 2]);
  const n = dua || (p.length === 2 && p[1].length === 2 && /^(co|or|ac|go|web|my|biz|sch|net|com)$/.test(p[0])) ? 3 : 2;
  return p.slice(-n).join('.');
}

module.exports = { modeSimpan, redisCfg, redis, MENU, CAKUPAN, BAWAAN, PERAN_BAWAAN, aktif, daftarAdmin, normEmail, rapikan, izinUntuk, bolehLaporan, saringBaris, buatSesi, bacaSesi, buatPenyimpanan, isLocalHost, domainInduk };
