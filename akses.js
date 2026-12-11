// Manajemen Akses / Tim: peran, izin, tim, sesi bertanda tangan, dan penyimpanan.
// Aktif hanya bila env ADMIN_EMAILS diisi. Konfigurasi berlaku untuk satu instalasi (semua perusahaan).
// Sengaja TIDAK dikunci per perusahaan: id/slug perusahaan dikirim browser, sehingga bisa dipalsukan untuk lolos dari aturan.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MENU = ['analitik', 'penawaran', 'pelanggan', 'barang', 'diminta'];
const CAKUPAN = ['semua', 'tim', 'sendiri'];
// menu yang boleh meminta tiap laporan
const MENU_LAPORAN = { penawaran: ['penawaran', 'analitik'], penjualan: ['pelanggan', 'barang', 'analitik'], pindah: ['diminta'], sample: ['diminta'] };
const BAWAAN = () => ({
  versi: 0,
  peran: [
    { id: 'manajer', nama: 'Manajer', menu: [...MENU], cakupan: 'semua', ekspor: true, sample: true },
    { id: 'supervisor', nama: 'Supervisor', menu: ['analitik', 'penawaran', 'pelanggan', 'barang'], cakupan: 'tim', ekspor: true, sample: false },
    { id: 'salesman', nama: 'Salesman', menu: ['penawaran', 'pelanggan', 'barang'], cakupan: 'sendiri', ekspor: false, sample: false },
  ],
  tim: [],
  pengguna: [],
});

const normEmail = v => String(v || '').trim().toLowerCase();
const daftarAdmin = (v = process.env.ADMIN_EMAILS) => String(v || '').split(/[,;\s]+/).map(normEmail).filter(Boolean);
const aktif = () => daftarAdmin().length > 0;
const galat = (pesan, status = 400) => Object.assign(new Error(pesan), { status });
const teks = (v, maks = 120) => String(v ?? '').trim().slice(0, maks);

// bersihkan & validasi konfigurasi kiriman Admin
function rapikan(c) {
  if (!c || typeof c !== 'object' || !Array.isArray(c.peran) || !Array.isArray(c.tim) || !Array.isArray(c.pengguna)) throw galat('Format konfigurasi akses tidak valid');
  if (c.peran.length > 30 || c.tim.length > 100 || c.pengguna.length > 1000) throw galat('Terlalu banyak peran/tim/pengguna');
  const unik = (arr, f, apa) => { const s = new Set(); for (const x of arr) { const k = f(x); if (s.has(k)) throw galat(`${apa} ganda: ${k}`); s.add(k); } return arr; };
  const peran = unik(c.peran.map(p => {
    const o = { id: teks(p.id, 40), nama: teks(p.nama, 60), menu: MENU.filter(m => (p.menu || []).includes(m)), cakupan: CAKUPAN.includes(p.cakupan) ? p.cakupan : 'sendiri', ekspor: p.ekspor === true, sample: p.sample === true };
    if (!/^[\w-]+$/.test(o.id) || !o.nama || o.id === 'admin') throw galat('Nama peran wajib diisi');
    return o;
  }), p => p.id, 'Peran');
  const tim = unik(c.tim.map(t => {
    const o = { id: teks(t.id, 40), nama: teks(t.nama, 60), anggota: [...new Set((t.anggota || []).map(a => teks(a, 200)).filter(Boolean))].slice(0, 500) };
    if (!/^[\w-]+$/.test(o.id) || !o.nama) throw galat('Nama tim wajib diisi');
    return o;
  }), t => t.id, 'Tim');
  const pengguna = unik(c.pengguna.map(u => {
    const o = { email: normEmail(u.email).slice(0, 120), peran: teks(u.peran, 40), tim: teks(u.tim, 40), salesman: teks(u.salesman, 200) };
    if (!/^[^\s@]+@[^\s@]+$/.test(o.email)) throw galat('Email pengguna tidak valid: ' + o.email);
    if (!peran.some(p => p.id === o.peran)) throw galat('Peran belum dipilih untuk ' + o.email);
    if (o.tim && !tim.some(t => t.id === o.tim)) throw galat('Tim tidak dikenal untuk ' + o.email);
    return o;
  }), u => u.email, 'Pengguna');
  return { versi: Number(c.versi) || 0, peran, tim, pengguna };
}

// izin efektif seorang pengguna. null = tidak punya akses.
// salesman: null = semua data; array = hanya baris dengan salesman_id tersebut (array kosong = tidak ada data)
function izinUntuk(konfig, email, admins = daftarAdmin()) {
  const e = normEmail(email); if (!e) return null;
  if (admins.includes(e)) return { admin: true, email: e, peran: 'Admin', menu: [...MENU], cakupan: 'semua', ekspor: true, sample: true, salesman: null };
  const u = (konfig.pengguna || []).find(x => x.email === e); if (!u) return null;
  const p = (konfig.peran || []).find(x => x.id === u.peran); if (!p) return null;
  let salesman = null;
  if (p.cakupan === 'sendiri') salesman = u.salesman ? [u.salesman] : [];
  if (p.cakupan === 'tim') { const t = (konfig.tim || []).find(x => x.id === u.tim); salesman = t ? [...t.anggota] : []; }
  // laporan pindah gudang tidak memuat salesman, jadi tidak bisa dibatasi per orang → tidak diberikan
  const menu = salesman ? p.menu.filter(m => m !== 'diminta') : [...p.menu];
  // input Sample In/Out ada di menu Barang Diminta, jadi hanya untuk peran yang boleh membuka menu itu
  return { admin: false, email: e, peran: p.nama, menu, cakupan: p.cakupan, ekspor: p.ekspor, sample: !!p.sample && menu.includes('diminta'), salesman };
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

// ---------- penyimpanan: Redis REST (Vercel Marketplace / Upstash) atau file di folder data ----------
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
    const cfg = redisCfg(); let isi = null;
    if (cfg) isi = await redis(cfg, ['GET', KUNCI()]);
    else {
      if (process.env.VERCEL) throw galat('Penyimpanan akses belum diatur: hubungkan Redis (KV_REST_API_URL dan KV_REST_API_TOKEN)', 503);
      try { isi = fs.readFileSync(berkas, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw galat('File akses tidak bisa dibaca: ' + e.message, 503); }
    }
    // data rusak tidak boleh diam-diam diganti bawaan
    try { cache = isi ? rapikan(JSON.parse(isi)) : BAWAAN(); } catch (e) { throw galat('Data akses rusak: ' + e.message, 503); }
    kapan = Date.now(); return cache;
  }
  async function tulis(baru) {
    const lama = await baca(true), c = rapikan(baru);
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

module.exports = { MENU, CAKUPAN, BAWAAN, aktif, daftarAdmin, normEmail, rapikan, izinUntuk, bolehLaporan, saringBaris, buatSesi, bacaSesi, buatPenyimpanan, isLocalHost, domainInduk };
