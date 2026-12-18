// Dynamic Dashboard — dasbor penawaran, top pelanggan/barang per salesman, sample & permintaan barang (pindah gudang).
// Data dari laporan API Zahir (sales_quotation_detail, inventory_transfer_detail). Read-only terhadap data Zahir.
// Proxy tipis: token & alamat server disimpan di browser (sessionStorage) dan dikirim per permintaan.
'use strict';
const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const AKSES = require('./akses');

const major = parseInt(process.versions.node.split('.')[0], 10);
if (major < 18) { console.error(`Butuh Node.js 18 atau lebih baru (terpasang: ${process.version}).`); process.exit(1); }
if (process.env.ZAHIR_INSECURE_TLS === '1' && !process.pkg) {
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
  console.warn('PERINGATAN: verifikasi sertifikat TLS dimatikan (ZAHIR_INSECURE_TLS=1) — hanya untuk pengembangan.');
}

const app = express();
const APP_VERSION = require('./package.json').version;
const IS_PKG = !!process.pkg, IS_DESKTOP = process.env.ZI_DESKTOP === '1';
// Folder data: DATA_ROOT > folder exe bila portable (ada data\ atau portable.txt di sampingnya) > %LOCALAPPDATA%\ZahirSalesDashboard > folder aplikasi
function pickBaseDir() {
  if (process.env.DATA_ROOT) return process.env.DATA_ROOT;
  if (!IS_PKG) return __dirname;
  const beside = path.dirname(process.execPath);
  if (fs.existsSync(path.join(beside, 'data')) || fs.existsSync(path.join(beside, 'portable.txt'))) return beside;
  const home = process.platform === 'win32' ? (process.env.LOCALAPPDATA || process.env.APPDATA || require('os').homedir()) : require('os').homedir();
  return path.join(home, process.platform === 'win32' ? 'ZahirSalesDashboard' : '.zahir-sales-dashboard');
}
const BASE_DIR = pickBaseDir();
const DATA_DIR = path.join(BASE_DIR, 'data');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');
const loadSettings = () => { try { return JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8')) || {}; } catch { return {}; } };
const saveSettings = o => { fs.mkdirSync(DATA_DIR, { recursive: true }); fs.writeFileSync(SETTINGS_FILE, JSON.stringify(o, null, 2)); };
const PORT = Number(process.env.PORT) || Number(loadSettings().port) || 3510;
// Alamat dengar: bawaan HANYA komputer ini. Akses dari komputer lain dinyalakan sengaja (halaman login / env ZI_LAN=1 / HOST=0.0.0.0)
const LAN_LOCKED = !!process.env.ZI_LAN || !!process.env.HOST;
let LAN_ON = process.env.ZI_LAN === '1' || process.env.HOST === '0.0.0.0' || (!LAN_LOCKED && loadSettings().lan === true);
let HOST = process.env.HOST || (LAN_ON ? '0.0.0.0' : '127.0.0.1'), LAN_ERR = '';
const isLocalReq = req => /^(::1|127\.0\.0\.1|::ffff:127\.0\.0\.1)$/.test(req.socket.remoteAddress || '');

// Kredensial client API Zahir tidak ditanam di kode: env ZAHIR_CLIENT_B64 → client.txt (samping aplikasi / data/) → kolom di halaman login.
function readClientFile() {
  for (const d of [process.cwd(), __dirname, DATA_DIR, process.pkg ? path.dirname(process.execPath) : null].filter(Boolean)) {
    try { const v = fs.readFileSync(path.join(d, 'client.txt'), 'utf8').trim(); if (v) return v; } catch {}
  }
  return '';
}
const CONFIGURED_CLIENT = (process.env.ZAHIR_CLIENT_B64 || '').trim() || readClientFile();
const COMPANY_ENDPOINTS = ['/api/v3/user_companies', '/api/v2/user_companies', '/api/v2/companies', '/api/v1/user_companies'];

// Password dienkripsi di browser dengan kunci publik sesi ini (RSA-OAEP), jadi tidak terlihat polos di DevTools/Network.
// Di Vercel (serverless) tiap instance bisa berbeda, jadi kunci harus tetap: isi env RSA_PRIVATE_KEY_B64 (PEM PKCS8 yang di-base64). Tanpa env ini kunci dibuat acak per proses (cukup untuk lokal/desktop).
function muatKunci() {
  const b64 = (process.env.RSA_PRIVATE_KEY_B64 || '').trim();
  if (b64) { try { const priv = crypto.createPrivateKey(Buffer.from(b64, 'base64').toString('utf8')); return { privateKey: priv, publicKey: crypto.createPublicKey(priv) }; } catch (e) { console.error('RSA_PRIVATE_KEY_B64 tidak valid, memakai kunci acak:', e.message); } }
  return crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
}
const { publicKey, privateKey } = muatKunci();
const PUB_JWK = publicKey.export({ format: 'jwk' });
const decryptPassword = b64 => crypto.privateDecrypt({ key: privateKey, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(b64, 'base64')).toString('utf8');

app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'");
  next();
});
app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public'), { etag: false, setHeaders: (res, fp) => { if (/\.(html|js|css)$/.test(fp)) res.setHeader('Cache-Control', 'no-store'); } }));

app.get('/version', (req, res) => res.json({ version: APP_VERSION, clientSet: !!CONFIGURED_CLIENT, paket: (IS_PKG || IS_DESKTOP) && isLocalReq(req) }));
// ---- lokasi server & akses jaringan (hanya bisa diubah dari komputer server itu sendiri) ----
function lanAddrs() { const out = []; try { for (const list of Object.values(require('os').networkInterfaces())) for (const a of list || []) if (a.family === 'IPv4' && !a.internal) out.push(a.address); } catch {} return out; }
app.get('/setelan', (req, res) => res.json({ port: PORT, url: `http://localhost:${PORT}`, lan: LAN_ON, lanError: LAN_ERR, terkunci: LAN_LOCKED, bisaUbah: isLocalReq(req) && !LAN_LOCKED,
  lanUrls: LAN_ON ? lanAddrs().map(ip => ({ ip, url: `http://${ip}:${PORT}` })) : [], firewall: process.platform === 'win32' }));
app.post('/setelan', (req, res) => {
  if (!isLocalReq(req)) return res.status(403).json({ error: 'Pengaturan hanya bisa diubah dari komputer server.' });
  if (LAN_LOCKED) return res.status(409).json({ error: 'Akses jaringan diatur lewat variabel lingkungan (ZI_LAN/HOST).' });
  const lan = req.body && req.body.lan === true; saveSettings({ ...loadSettings(), lan });
  res.json({ ok: true, lan }); setTimeout(() => dengarUlang(lan ? '0.0.0.0' : '127.0.0.1', lan), 150);
});
app.post('/quit', (req, res) => {
  if (!isLocalReq(req) || !(IS_PKG || IS_DESKTOP)) return res.status(403).json({ error: 'Tidak diizinkan' });
  res.json({ ok: true }); setTimeout(() => { if (module.exports.onQuit) module.exports.onQuit(); else process.exit(0); }, 300);
});
app.get('/auth/pubkey', (req, res) => res.json({ jwk: PUB_JWK }));

// ---------- tujuan & koneksi ke Zahir ----------
function normServer(s) {
  s = String(s || '').trim().replace(/\/+$/, '');
  if (!s) throw Object.assign(new Error('Alamat server kosong'), { status: 400 });
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  if (!/^https?:\/\/[\w.-]+(:\d{1,5})?$/i.test(s)) throw Object.assign(new Error('Alamat server tidak valid: ' + s), { status: 400 });
  return s;
}
// Pembatasan tujuan: token tidak boleh diteruskan ke alamat sembarangan (SSRF)
const hostOf = u => { try { return new URL(u).hostname.toLowerCase(); } catch { return ''; } };
const isLocalHost = AKSES.isLocalHost;
const EXTRA_HOSTS = String(process.env.ZAHIR_ALLOWED_HOSTS || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
const DEFAULT_HOSTS = ['*.zahironline.com', 'zahironline.com', '*.zahirerp.com', 'zahirerp.com'];
const hostAllowed = (h, list) => list.some(p => p.startsWith('*.') ? (h === p.slice(2) || h.endsWith(p.slice(1))) : h === p);
const sameDomain = (a, b) => !!a && !!b && AKSES.domainInduk(a) === AKSES.domainInduk(b);
const hostTepercaya = h => isLocalHost(h) || hostAllowed(h, [...DEFAULT_HOSTS, ...EXTRA_HOSTS]);
const isIp = h => /^\d+\.\d+\.\d+\.\d+$/.test(h) || h.includes(':');
const sameSite = (a, b) => !!a && !!b && (a === b || (!isIp(a) && !isIp(b) && sameDomain(a, b)));
const idOf = (...parts) => crypto.createHash('sha256').update(parts.join('|')).digest('hex').slice(0, 32);
const LOGIN_OF = new Map();   // token → server tempat login (data hanya boleh diambil dari situs yang sama)
setInterval(() => { const now = Date.now(); for (const [k, v] of LOGIN_OF) if (now - v.at > 24 * 3600 * 1000) LOGIN_OF.delete(k); }, 3600 * 1000).unref();
function assertTarget(server, token, opts = {}) {
  const h = hostOf(server);
  if (!h) throw Object.assign(new Error('Alamat server tidak valid'), { status: 400 });
  if (isLocalHost(h)) return server;
  if (opts.login) {
    if (!hostAllowed(h, [...DEFAULT_HOSTS, ...EXTRA_HOSTS]) && opts.allowHost !== true)
      throw Object.assign(new Error(`Alamat ${h} bukan domain Zahir Online dan tidak ada di ZAHIR_ALLOWED_HOSTS.`), { status: 400, needHostOk: true });
    return server;
  }
  const login = token ? LOGIN_OF.get(idOf(token)) : null;
  if (/^http:\/\//i.test(server) && !(login && login.httpOk && sameSite(h, login.host)))
    throw Object.assign(new Error('Alamat server publik harus memakai HTTPS: ' + server), { status: 400 });
  if (login && sameSite(h, login.host)) return server;
  if (hostAllowed(h, [...DEFAULT_HOSTS, ...EXTRA_HOSTS])) return server;
  throw Object.assign(new Error(`Alamat ${h} tidak diizinkan. Tambahkan lewat ZAHIR_ALLOWED_HOSTS bila ini memang server Zahir Anda.`), { status: 400 });
}
// kredensial client bawaan server hanya boleh dikirim ke server Zahir tepercaya
function clientB64(v, token, server) {
  v = String(v || '').trim(); if (v === '[object Object]') v = '';   // sesi lama menyimpan objek client sebagai teks
  v = v || (hostTepercaya(hostOf(server)) ? CONFIGURED_CLIENT : '') || (token ? (LOGIN_OF.get(idOf(token)) || {}).client || '' : '');
  if (!v) return '';
  return v.includes(':') ? Buffer.from(v).toString('base64') : v;
}
function explain(e, url) {
  const c = e.cause || e; const code = c.code || '';
  const host = (() => { try { return new URL(url).host; } catch { return url; } })();
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return `Nama server ${host} tidak ditemukan (DNS). Periksa ejaan alamat server.`;
  if (code === 'ECONNREFUSED') return `Koneksi ke ${host} ditolak. Server mati, port salah, atau hanya bisa diakses dari jaringan internal/VPN.`;
  if (code === 'ETIMEDOUT' || code === 'UND_ERR_CONNECT_TIMEOUT' || c.name === 'TimeoutError') return `Koneksi ke ${host} time-out.`;
  if (/CERT|certificate|self.signed|SSL|TLS/i.test(code + ' ' + c.message)) return `Sertifikat HTTPS ${host} tidak dipercaya (self-signed). Pakai alamat http:// untuk server lokal.`;
  if (code === 'ECONNRESET') return `Koneksi ke ${host} terputus (ECONNRESET).`;
  return `Tidak bisa menghubungi ${host}: ${c.message || e.message}${code ? ' (' + code + ')' : ''}`;
}
async function zfetch(url, headers = {}, method = 'GET', body) {
  let r;
  try {
    const hdrs = { Accept: 'application/json', 'Content-Language': 'id', ...headers, ...(body ? { 'Content-Type': 'application/json' } : {}) };
    for (const k of Object.keys(hdrs)) if (hdrs[k] == null || hdrs[k] === '') delete hdrs[k];
    r = await fetch(url, { method, headers: hdrs, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(Number(process.env.ZAHIR_TIMEOUT_MS) || 600000) });
  } catch (e) { const err = new Error(explain(e, url)); err.network = true; throw err; }
  const text = await r.text();
  let json; try { json = JSON.parse(text); } catch { json = { raw: text.slice(0, 2000) }; }
  if (r.status === 401 && typeof SES_LAYANAN !== 'undefined' && headers.Authorization) for (const [k, s] of SES_LAYANAN) if (headers.Authorization === 'Bearer ' + s.token) SES_LAYANAN.delete(k);   // token akun layanan kedaluwarsa
  try { const c = String(r.headers.get('client') || r.headers.get('x-client') || '').trim(); const a = headers.Authorization; if (c && a && /^Bearer\s/i.test(a)) { const l = LOGIN_OF.get(idOf(a.slice(7))); if (l && !l.client) l.client = c; } } catch {}
  return { status: r.status, json, headers: r.headers };
}
const listOf = j => { const a = Array.isArray(j) ? j : (j && (j.results || j.data || j.items)); return Array.isArray(a) ? a : (a && Array.isArray(a.results) ? a.results : []); };

// ---------- identitas & izin ----------
const LOGIN_HOSTS = String(process.env.AKSES_LOGIN_HOSTS || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
const hostIdentitas = h => LOGIN_HOSTS.length ? hostAllowed(h, LOGIN_HOSTS) : hostTepercaya(h);
const SIMPAN_AKSES = AKSES.buatPenyimpanan(DATA_DIR);
const sesiDari = (req, token) => { const s = AKSES.bacaSesi(req.get('x-zahir-sesi'), token); return s && hostIdentitas(s.host) ? s : null; };
// izin pengguna dari permintaan ini; manajemen akses mati → semua boleh. Gagal membaca penyimpanan → ditolak (kecuali Admin).
async function izinDari(req, token) {
  if (!AKSES.aktif()) return { aktif: false, admin: false, menu: [...AKSES.MENU], cakupan: 'semua', ekspor: true, eksporJenis: [...AKSES.EKSPOR], hpp: true, sample: true, sampleEdit: true, sampleDelete: true, salesman: null, departemen: null, kelompok: null };
  const s = sesiDari(req, token);
  if (!s) throw Object.assign(new Error('Sesi akses tidak berlaku — silakan login ulang'), { status: 401 });
  const admin = AKSES.daftarAdmin().includes(s.email);
  const izin = AKSES.izinUntuk(admin ? {} : await SIMPAN_AKSES.baca(), s.email);
  if (!izin) throw Object.assign(new Error(`Akun ${s.email} belum diberi akses. Hubungi Admin dashboard.`), { status: 403 });
  return { aktif: true, ...izin };
}

// ---------- login ----------
const LOGIN_HITS = new Map();
function loginThrottled(req, res) {
  const ip = req.socket.remoteAddress || '-', now = Date.now();
  const arr = (LOGIN_HITS.get(ip) || []).filter(t => now - t < 60000);
  if (arr.length >= 5) { res.status(429).json({ error: 'Terlalu banyak percobaan login. Coba lagi satu menit lagi.' }); LOGIN_HITS.set(ip, arr); return true; }
  arr.push(now); LOGIN_HITS.set(ip, arr); return false;
}
app.post('/auth/login', async (req, res) => {
  if (loginThrottled(req, res)) return;
  try {
    const b = req.body || {};
    let server;
    try { server = assertTarget(normServer(b.server), null, { login: true, allowHost: b.allowHost === true }); }
    catch (e) { return res.status(e.status || 400).json({ error: e.message, needHostOk: !!e.needHostOk }); }
    const httpPublic = /^http:\/\//i.test(server) && !isLocalHost(hostOf(server));
    if (httpPublic && b.allowHttp !== true) return res.status(400).json({ error: 'Alamat server publik memakai http:// (tidak terenkripsi).', needHttpOk: true });
    let password = '';
    if (b.password_enc) { try { password = decryptPassword(b.password_enc); } catch { return res.status(400).json({ error: 'Password terenkripsi tidak valid (server mungkin baru dijalankan ulang) — muat ulang halaman lalu login lagi' }); } }
    if (!b.username || !password) return res.status(400).json({ error: 'Email dan password wajib diisi' });
    const headers = { Authorization: 'Basic ' + Buffer.from(`${b.username}:${password}`).toString('base64'), client: clientB64(b.client, null, server) };
    const r = await zfetch(server + '/api/v2/me', headers);
    if (!r.json?.access_token) {
      const msg = r.json?.error?.message || r.json?.message || (r.status === 401 ? 'Email / password salah' : 'Token tidak ada di respons');
      const noClient = !String(b.client || '').trim() && !CONFIGURED_CLIENT;
      return res.status(r.status === 200 ? 502 : r.status).json({ error: `Login gagal (HTTP ${r.status}): ${msg}` + (noClient && [400, 401, 403].includes(r.status) ? ' — bila email/password sudah benar, isi kolom "Client API Zahir".' : ''), noClient });
    }
    let issued = ''; try { const c = r.headers.get('client') || r.headers.get('x-client') || r.json.client; issued = typeof c === 'string' ? c.trim() : ''; } catch {}
    if (issued && issued === clientB64(b.client, null, server)) issued = '';
    LOGIN_OF.set(idOf(r.json.access_token), { host: hostOf(server), server, at: Date.now(), httpOk: httpPublic, client: issued, user: String(b.username).slice(0, 120) });
    // identitas hanya dipercaya bila Zahir yang memverifikasi password berada di server tepercaya
    let sesi;
    if (AKSES.aktif()) {
      if (!hostIdentitas(hostOf(server))) return res.status(403).json({ error: `Manajemen akses aktif: login hanya diterima dari server Zahir tepercaya. Server ${hostOf(server)} belum terdaftar (AKSES_LOGIN_HOSTS / ZAHIR_ALLOWED_HOSTS).` });
      sesi = AKSES.buatSesi({ email: b.username, host: hostOf(server), token: r.json.access_token });
    }
    res.json({ server, me: r.json, client: issued || undefined, sesi });
  } catch (e) { res.status(e.status || 500).json({ error: e.message }); }
});
const looksCompany = o => o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).some(k => /^(id|company_id|uuid)$/i.test(k)) && Object.keys(o).some(k => /(name|nama|company|database|slug|host)/i.test(k));
function companyList(j, depth = 0) {
  if (j == null || depth > 3) return [];
  if (Array.isArray(j)) return j.filter(x => x && typeof x === 'object');
  if (typeof j !== 'object') return [];
  for (const k of ['results', 'data', 'items', 'companies', 'user_companies', 'rows', 'list']) if (k in j) { const l = companyList(j[k], depth + 1); if (l.length) return l; }
  for (const v of Object.values(j)) if (Array.isArray(v) && v.length && v.every(looksCompany)) return v;
  if (looksCompany(j)) return [j];
  return [];
}
const MEMBER = new Map();
const normIdent = v => String(v ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '');
const dbLabel = v => { const s = normIdent(v); if (!s.includes('.') && !s.includes('-')) return ''; return s.split('.')[0].replace(/-(pg|db|api|app)$/i, ''); };
const IDENT_KEY = /(^|[_.-])(id|uid|uuid|slug|url|host|hostname|domain|subdomain|database|db|dbname|db_name|server|api|endpoint|code|kode)([_.-]|$)/i;
function identVals(o, out, depth = 0, keyed = false) {
  if (o == null || depth > 4) return;
  if (typeof o === 'object') { for (const k of Object.keys(o)) identVals(o[k], out, depth + 1, IDENT_KEY.test(k)); return; }
  if (!keyed || (typeof o !== 'string' && typeof o !== 'number')) return;
  const s = normIdent(o); if (!s || s.length > 200) return;
  out.add(s); const l = dbLabel(s); if (l) out.add(l);
}
app.post('/auth/companies', async (req, res) => {
  try {
    const token = req.body.token; if (!token) return res.status(401).json({ error: 'Belum login' });
    const server = assertTarget(normServer(req.body.server), token);
    const headers = { Authorization: 'Bearer ' + token, client: clientB64(req.body.client, token, server) };
    const notes = [];
    for (const ep of COMPANY_ENDPOINTS) {
      let r = null, list = [];
      for (const q of ['?per_page=500&sort[company.name]=asc&company[membership][status][$nin]=INACTIVE', '?per_page=500', '']) {
        r = await zfetch(server + ep + q, headers); list = companyList(r.json);
        if (r.status !== 200 || list.length) break;
      }
      if (r.status === 200 && list.length) {
        const vals = new Set(); for (const c of list) identVals(c, vals);
        if (vals.size) MEMBER.set(idOf(token), { at: Date.now(), set: vals });
        return res.json({ endpoint: ep, results: list });
      }
      notes.push(`${ep}: HTTP ${r.status}`);
    }
    res.json({ endpoint: null, results: [], notes });
  } catch (e) { res.status(e.status || 500).json({ error: e.message }); }
});
app.post('/auth/company', async (req, res) => {
  try {
    const { token, id, endpoint } = req.body;
    // id dicoba berurutan: id baris user_companies dulu, lalu company.id (Zahir menjawab 404 bila id-nya bukan id user_companies)
    const ids = [...new Set([...(Array.isArray(req.body.ids) ? req.body.ids : []), id].filter(v => v != null && v !== '').map(String))].slice(0, 5);
    if (!ids.length) return res.status(400).json({ error: 'Id perusahaan kosong' });
    if (!token) return res.status(401).json({ error: 'Belum login' });
    const server = assertTarget(normServer(req.body.server), token);
    if (!/^\/api\/v\d+\/[\w\/-]+$/.test(String(endpoint || '/api/v2/user_companies'))) return res.status(400).json({ error: 'Endpoint tidak valid' });
    const headers = { Authorization: 'Bearer ' + token, client: clientB64(req.body.client, token, server) };
    let r = null;
    for (const x of ids) { r = await zfetch(server + (endpoint || '/api/v2/user_companies') + '/' + encodeURIComponent(x), headers); if (r.status !== 404) break; }
    try { const nt = r.json?.access_token; if (nt && nt !== token) { const prev = LOGIN_OF.get(idOf(token)); LOGIN_OF.set(idOf(nt), prev ? { ...prev, at: Date.now() } : { host: hostOf(server), server, at: Date.now() }); const m = MEMBER.get(idOf(token)); if (m) MEMBER.set(idOf(nt), m); } } catch {}
    const nt = r.json?.access_token, lama = AKSES.aktif() && sesiDari(req, token);
    if (r.status < 300 && lama && nt && nt !== token && sameSite(lama.host, hostOf(server))) res.setHeader('x-zahir-sesi', AKSES.buatSesi({ email: lama.email, host: lama.host, token: nt }));
    res.status(r.status).json(r.json);
  } catch (e) { res.status(e.status || 500).json({ error: e.message }); }
});

// ---------- sesi: token diverifikasi ke Zahir, perusahaan harus milik akun ----------
const AUTH_TTL = 10 * 60 * 1000, AUTH = new Map();
setInterval(() => { const now = Date.now(); for (const [k, v] of AUTH) if (now - v.at > AUTH_TTL) AUTH.delete(k); }, 60 * 1000).unref();
function konteks(req) {
  const token = (req.get('x-zahir-token') || '').trim(); if (!token) throw Object.assign(new Error('Belum login'), { status: 401 });
  const base = assertTarget(normServer(req.get('x-zahir-base')), token);
  const headers = { Authorization: 'Bearer ' + token, client: clientB64(req.get('x-zahir-client'), token, base) };
  const company = (req.get('x-zahir-company') || '').trim(); if (company) headers['X-Company-Id'] = company;
  const slug = (req.get('x-zahir-slug') || '').trim(); if (slug) { headers.slug = slug; headers['X-Slug'] = slug; }
  const url = (ep, q = '') => { let u = base + ep + (q ? (ep.includes('?') ? '&' : '?') + q : ''); if (slug && !/[?&]slug=/.test(u)) u += (u.includes('?') ? '&' : '?') + 'slug=' + encodeURIComponent(slug); return u; };
  return { token, base, headers, slug, company, url };
}
// ---------- akun layanan Zahir untuk menu Sample ----------
// Dokumen sample dibuat/dibaca memakai SATU akun Zahir yang punya izin (ZAHIR_LAYANAN_EMAIL & ZAHIR_LAYANAN_PASSWORD),
// sehingga akun pengguna tidak perlu izin Penyesuaian Persediaan / Pindah Gudang di Zahir. Siapa yang boleh memakai
// tetap diatur Tim & Akses dashboard (izin Input/Edit sample) — karena itu hanya aktif bila manajemen akses aktif.
// ZAHIR_LAYANAN_SLUG (disarankan): hanya untuk database ini. Pencatat asli ditulis di keterangan dokumen.
const SES_LAYANAN = new Map();   // server Zahir → { token, client, at }
const layananSiap = () => !!(String(process.env.ZAHIR_LAYANAN_EMAIL || '').trim() && process.env.ZAHIR_LAYANAN_PASSWORD) && AKSES.aktif();
async function loginLayanan(base) {
  const email = String(process.env.ZAHIR_LAYANAN_EMAIL).trim();
  const headers = { Authorization: 'Basic ' + Buffer.from(`${email}:${process.env.ZAHIR_LAYANAN_PASSWORD}`).toString('base64'), client: clientB64(process.env.ZAHIR_LAYANAN_CLIENT || '', null, base) };
  const r = await zfetch(base + '/api/v2/me', headers);
  if (!r.json?.access_token) throw Object.assign(new Error(`Akun layanan Zahir (${email}) gagal login (HTTP ${r.status}): ${pesanZ(r.json) || 'periksa ZAHIR_LAYANAN_EMAIL / ZAHIR_LAYANAN_PASSWORD di Vercel'}`), { status: 502 });
  let client = ''; try { const c = r.headers.get('client') || r.headers.get('x-client') || r.json.client; client = typeof c === 'string' ? c.trim() : ''; } catch {}
  console.log(`[layanan] login ${email} ke ${hostOf(base)}`);
  return { token: r.json.access_token, client, at: Date.now() };
}
// konteks permintaan Zahir memakai akun layanan (perusahaan/slug tetap milik sesi pengguna); tanpa konfigurasi → konteks pengguna
async function konteksLayanan(a) {
  if (!layananSiap()) return a;
  const slugBoleh = String(process.env.ZAHIR_LAYANAN_SLUG || '').trim().toLowerCase();
  if (slugBoleh && slugBoleh !== String(a.slug || '').toLowerCase()) return a;
  let s = SES_LAYANAN.get(a.base);
  if (!s || Date.now() - s.at > 3600 * 1000) { s = await loginLayanan(a.base); SES_LAYANAN.set(a.base, s); }
  const headers = { ...a.headers, Authorization: 'Bearer ' + s.token, client: clientB64(s.client || process.env.ZAHIR_LAYANAN_CLIENT || '', s.token, a.base) };
  return { ...a, token: s.token, headers, layanan: true };
}
const OLEH_X = /\s*·\s*dicatat oleh\s+\S+\s*$/i;
const tandaiPencatat = (desk, email) => { const akhir = email ? ' · dicatat oleh ' + email : ''; return String(desk || '').replace(OLEH_X, '').slice(0, 250 - akhir.length) + akhir; };
async function requireAuth(req, res) {
  let k; try { k = konteks(req); } catch (e) { res.status(e.status || 400).json({ error: e.message }); return null; }
  const key = idOf(k.token, k.base, k.slug, k.company);
  let ent = AUTH.get(key);
  if (!ent || Date.now() - ent.at > AUTH_TTL) {
    ent = { key, at: Date.now(), ok: false };
    const login = LOGIN_OF.get(idOf(k.token));
    let tolak = false, sah = false;
    for (const ep of ['/api/v2/me', '/api/v2/accounts?per_page=1']) {
      try { const r = await zfetch(k.url(ep), k.headers); if (r.status < 300) { sah = true; break; } if (r.status === 401 || r.status === 403) tolak = true; } catch { break; }
    }
    ent.ok = sah || (!!login && sameSite(login.host, hostOf(k.base)) && !tolak);
    // perusahaan yang dipilih harus ada di daftar perusahaan akun ini (bila daftar tersedia)
    const m = MEMBER.get(idOf(k.token));
    if (ent.ok && m && m.set) {
      const wants = [k.slug, k.company].map(normIdent).filter(Boolean);
      const hit = w => m.set.has(w) || (dbLabel(w) && m.set.has(dbLabel(w))) || [...m.set].some(v => w.startsWith(v + '.') || v.startsWith(w + '.'));
      if (wants.length && !wants.some(hit) && !(login && wants.every(w => w === login.host || w === dbLabel(login.host)))) { ent.ok = false; ent.company = true; }
    }
    ent.user = login ? login.user : '';
    AUTH.set(key, ent);
  }
  if (!ent.ok) { res.status(ent.company ? 403 : 401).json({ error: ent.company ? 'Perusahaan ini bukan milik akun yang sedang login' : 'Sesi tidak berlaku — silakan login ulang' }); return null; }
  return { ...k, key: idOf(k.token, k.base, k.slug, k.company), owner: idOf(k.token), user: ent.user };
}

app.get('/sesi', async (req, res) => { const a = await requireAuth(req, res); if (!a) return; res.json({ ok: true, user: a.user }); });

// ---------- manajemen akses / tim ----------
const balasGalat = (res, e) => res.status(e.status || 500).json({ error: e.message });
app.get('/akses/saya', async (req, res) => {
  const a = await requireAuth(req, res); if (!a) return;
  try { const i = await izinDari(req, a.token); res.json({ aktif: i.aktif, admin: i.admin, email: i.email || '', peran: i.peran || '', menu: i.menu, cakupan: i.cakupan, ekspor: i.ekspor, eksporJenis: i.eksporJenis || [], hpp: i.hpp !== false, sample: !!i.sample, sampleEdit: !!i.sampleEdit, sampleDelete: !!i.sampleDelete, terbatas: !!i.salesman, proyekNama: i.proyekNama || '',
    departemen: i.departemen ? i.departemen.map(d => d.name || d.id) : null, kelompok: i.kelompok || null }); }
  catch (e) { balasGalat(res, e); }
});
async function wajibAdmin(req, res) {
  const a = await requireAuth(req, res); if (!a) return null;
  try { const i = await izinDari(req, a.token); if (!i.admin) throw Object.assign(new Error('Khusus Admin'), { status: 403 }); return i; }
  catch (e) { balasGalat(res, e); return null; }
}
app.get('/akses', async (req, res) => {
  if (!await wajibAdmin(req, res)) return;
  try { res.json({ konfig: await SIMPAN_AKSES.baca(true), mode: AKSES.modeSimpan(), admin: AKSES.daftarAdmin(), menu: AKSES.MENU, peranBawaan: AKSES.PERAN_BAWAAN() }); } catch (e) { balasGalat(res, e); }
});
app.post('/akses', async (req, res) => {
  if (!await wajibAdmin(req, res)) return;
  try { const konfig = await SIMPAN_AKSES.tulis(req.body && req.body.konfig), mode = AKSES.modeSimpan(); res.json(mode === 'env' ? { konfig, mode, teks: JSON.stringify(konfig) } : { konfig, mode }); } catch (e) { balasGalat(res, e); }
});

// ---------- utilitas data ----------
const teksZ = v => v == null ? '' : typeof v === 'string' ? v : typeof v === 'object' ? Object.values(v).map(teksZ).filter(Boolean).join('; ') : String(v);
const pesanZ = j => [j?.error?.detail?.message, j?.error?.message, j?.error?.detail, typeof j?.error === 'string' ? j.error : '', j?.message].map(teksZ).find(Boolean) || '';
// Data diambil per bulan, satu permintaan per saat (server Zahir memutus koneksi bila diparalelkan)
const zlib = require('zlib');
const LAP = require('./laporan');
function kirimJson(req, res, obj) {
  const body = Buffer.from(JSON.stringify(obj)); res.type('application/json');
  if (body.length > 4096 && /\bgzip\b/.test(req.get('accept-encoding') || '')) { res.setHeader('Content-Encoding', 'gzip'); res.setHeader('Vary', 'Accept-Encoding'); return res.send(zlib.gzipSync(body, { level: 4 })); }
  res.send(body);
}
const TGL = /^\d{4}-\d{2}-\d{2}$/;
function bulanan(d1, d2) { const out = []; let a = new Date(d1 + 'T00:00:00Z'); const end = new Date(d2 + 'T00:00:00Z'); while (a <= end) { const b = new Date(Date.UTC(a.getUTCFullYear(), a.getUTCMonth() + 1, 0)); out.push([a.toISOString().slice(0, 10), (b < end ? b : end).toISOString().slice(0, 10)]); a = new Date(Date.UTC(a.getUTCFullYear(), a.getUTCMonth() + 1, 1)); } return out; }
// ---------- laporan API Zahir (penawaran & pindah gudang) ----------
// Diambil per bulan, semua halaman. Parameter period dicoba berurutan (BELUM TERVERIFIKASI nilai mana yang diterima tiap laporan); yang berhasil diingat per server.
const PERIOD_OK = new Map(), RINCIAN = new Map();
// berapa rincian dokumen diambil bersamaan (turun otomatis ke 1 bila Zahir menolak). ZAHIR_PARALEL=1 = berurutan seperti dulu.
const PARALEL_RINCI = Math.min(8, Math.max(1, Number(process.env.ZAHIR_PARALEL) || 4));
// rincian dokumen juga disimpan di Redis (bila tersambung, mis. Vercel KV) supaya instance server lain / kunjungan berikutnya tidak mengambil ulang.
// Kunci memuat cap waktu perubahan dokumen, jadi dokumen yang diedit selalu diambil ulang. Disimpan 14 hari.
const SIMPAN_RINCI = AKSES.redisCfg() ? {
  async ambil(kunci) {
    const out = new Map(), cfg = AKSES.redisCfg(), k2 = kunci.map(k => 'dd:rinci:' + idOf(k));
    for (let i = 0; i < k2.length; i += 200) { const v = await AKSES.redis(cfg, ['MGET', ...k2.slice(i, i + 200)]); (v || []).forEach((x, n) => { if (x) { try { out.set(kunci[i + n], JSON.parse(x)); } catch {} } }); }
    return out;
  },
  async simpan(pasangan) {
    const cfg = AKSES.redisCfg();
    for (let i = 0; i < pasangan.length; i += 100) {
      const kirim = pasangan.slice(i, i + 100).map(([k, v]) => ['SET', 'dd:rinci:' + idOf(k), JSON.stringify(v), 'EX', '1209600']);
      const r = await fetch(cfg.url.replace(/\/+$/, '') + '/pipeline', { method: 'POST', headers: { Authorization: 'Bearer ' + cfg.token, 'Content-Type': 'application/json' }, body: JSON.stringify(kirim), signal: AbortSignal.timeout(10000) });
      if (!r.ok) throw new Error('Redis HTTP ' + r.status);
    }
  },
} : null;
// Bila API mengabaikan filter tanggal, tiap bulan menerima SELURUH daftar yang sama. Setelah ketahuan (dua bulan berbeda mengembalikan daftar identik),
// daftar disimpan sebentar dan dipakai untuk bulan lain, jadi tidak diunduh ulang 12x. Hasil akhirnya sama persis (disaring lagi per periode).
const AWAL_DAFTAR = new Map(), DAFTAR = new Map(), UMUR_DAFTAR = 60 * 1000, UMUR_TANDA = 6 * 3600 * 1000;
const kunciDaftar = (a, jenis) => idOf(jenis, a.base, a.headers.slug || '', a.headers['X-Company-Id'] || '', a.token);
function simpanDaftar(a, jenis, d1, out) {
  if (!out.length) return;
  const k = kunciDaftar(a, jenis), sig = JSON.stringify(out[0]).slice(0, 300) + '|' + out.length, lama = AWAL_DAFTAR.get(k);
  const abaikan = !!lama && Date.now() - lama.at < UMUR_TANDA && (lama.abaikan || (lama.sig === sig && lama.d1 !== d1));
  AWAL_DAFTAR.set(k, { sig, d1, abaikan, at: Date.now() });
  if (abaikan) { DAFTAR.delete(k); DAFTAR.set(k, { at: Date.now(), rows: out }); while (DAFTAR.size > 12) DAFTAR.delete(DAFTAR.keys().next().value); }
}
async function lapHalaman(a, jenis, d1, d2, { segar = false } = {}) {
  const L = LAP.LAPORAN[jenis]; const per = 500; const out = []; let first = null;
  if (L.saringUlang && !segar) { const m = DAFTAR.get(kunciDaftar(a, jenis)); if (m && Date.now() - m.at < UMUR_DAFTAR) { LAP_STAT.dariMemo++; return m.rows.slice(); } }
  const kunciP = jenis + '|' + hostOf(a.base);
  const urutan = PERIOD_OK.has(kunciP) ? [PERIOD_OK.get(kunciP)] : L.period;
  let periodPakai, lastErr = '';
  for (let page = 1; page <= 400; page++) {
    let r = null;
    for (const p of (page === 1 ? urutan : [periodPakai])) {
      const q = new URLSearchParams({ page, per_page: per, ...(p ? { period: p } : {}), 'date[$gte]': d1, 'date[$lte]': d2, ...L.query }).toString();
      let coba = 0;
      for (;;) { r = await zfetch(a.url(L.ep, q), a.headers); if (![429, 502, 503, 504].includes(r.status) || ++coba > 3) break; await new Promise(x => setTimeout(x, 1500 * coba)); }
      if (r.status < 300) { periodPakai = p; break; }
      lastErr = `${L.ep}${p ? ' (period=' + p + ')' : ''}: ${pesanZ(r.json) || 'HTTP ' + r.status}`;
      if (r.status === 401 || r.status === 403 || r.status === 404) break;
    }
    if (!r || r.status >= 300) { const e = new Error(lastErr); e.status = r && r.status === 404 ? 404 : 502; throw e; }
    if (page === 1) PERIOD_OK.set(kunciP, periodPakai);
    const rows = LAP.listOf(r.json);
    if (L.saringUlang && !rows.length && r.json && !Array.isArray(r.json) && (r.json.id || r.json.number)) { const e = new Error(L.ep + ' mengembalikan satu dokumen, bukan daftar'); e.status = 502; throw e; }
    const sig = rows.length ? JSON.stringify(rows[0]).slice(0, 300) : '';
    if (page > 1 && sig && sig === first) break; if (page === 1) first = sig;
    out.push(...rows);
    const pc = r.json?.page_context || r.json?.meta || {}; const tp = Number(pc.total_pages || pc.last_page) || 0, total = Number(r.json?.count ?? pc.total);
    const adaTotal = Number.isFinite(total) && total > 0;
    if (L.saringUlang ? (!rows.length || (tp ? page >= tp : adaTotal ? out.length >= total : rows.length < per)) : (rows.length < per || (tp && page >= tp) || (adaTotal && out.length >= total))) break;
  }
  if (L.saringUlang) simpanDaftar(a, jenis, d1, out);
  return out;
}
const LAP_STAT = { dariMemo: 0 };
// daftar dokumen satu laporan "saringUlang" (seluruh periode, disaring di sini) + rinciannya
async function ambilSaring(a, jenis, d1, d2, { segar = false, cepat = false } = {}) {
  const L = LAP.LAPORAN[jenis];
  let mentah = LAP.saringPeriode([{ dari: d1, sampai: d2, catatan: await lapHalaman(a, jenis, d1, d2, { segar }) }]), rinci = null;
  if (L.saringDok) mentah = mentah.filter(L.saringDok);
  // daftar dokumen Zahir bisa memuat line_items yang tidak sama dengan detailnya (mis. dobel untuk dokumen Disetujui):
  // untuk riwayat sample, baris barang selalu dari detail dokumen
  if (L.rincianSelalu) {
    mentah = mentah.map(({ line_items, ...r }) => r);
    // dokumen yang sudah diubah bisa muncul dua kali di daftar Zahir (versi lama & baru): satu nomor = satu dokumen, ambil yang terakhir diubah
    const waktu = r => String(r.updated?.time || r.updated_at || r.created?.time || ''), m = new Map(), ganda = [];
    for (const r of mentah) { const k = String(r.number || r.id || ''); const ada = m.get(k); if (ada) ganda.push(`${k} (${ada.id === r.id ? 'id sama' : 'id beda'})`); if (!ada || waktu(r) >= waktu(ada)) m.set(k, r); }
    if (ganda.length) { console.warn(`[sample] ${jenis}: dokumen ganda di daftar Zahir:`, ganda.slice(0, 10).join(', ')); mentah = [...m.values()]; }
  }
  if (L.rincianPerDokumen) {
    rinci = await LAP.lengkapiRincian(mentah, id => zfetch(a.url(L.ep + '/' + encodeURIComponent(id)), a.headers), { simpanan: RINCIAN, luar: SIMPAN_RINCI, paralel: PARALEL_RINCI, kunci: idOf(a.base, a.headers.slug, a.headers.company, a.url('')), batasMs: cepat ? 0 : 25000 });
    mentah = rinci.catatan;
  }
  return { mentah, rinci };
}
// ---- Harga jual barang (pricelist): unit_price + multiprice (selling_prices) dari data produk; disimpan 10 menit ----
const HARGA_SIMPAN = new Map();
const ringkasMulti = s => ({ satuan: s.unit?.name || s.unit?.code || '', kelPelanggan: s.customer_classification?.name || '', dept: s.department?.name || '', proyek: s.project?.name || '',
  qtyMin: s.quantity?.minimum ?? null, qtyMaks: s.quantity?.maximum ?? null, hariMin: s.due_days?.minimum ?? null, hariMaks: s.due_days?.maximum ?? null,
  harga: Number(s.price?.amount ?? s.price ?? s.amount) || 0, diskon: Number(s.price?.rate) || 0, mata_uang: s.currency?.code || '' });
async function daftarHarga(a, segar = false) {
  const k = idOf(a.token, a.base, a.slug, a.company, 'harga'), ada = HARGA_SIMPAN.get(k);
  if (ada && !segar && Date.now() - ada.at < 10 * 60 * 1000) return ada.list;
  const per = 500, mentah = [], lihat = new Set();
  for (let page = 1; page <= 60; page++) {
    const r = await zfetch(a.url('/api/v2/products', `per_page=${per}&page=${page}&includes[selling_prices]=true`), a.headers);
    if (r.status >= 300) { if (page > 1) break; throw Object.assign(new Error('/api/v2/products: ' + (pesanZ(r.json) || 'HTTP ' + r.status)), { status: r.status === 401 ? 401 : 502 }); }
    const rows = LAP.listOf(r.json); let baru = 0;
    for (const x of rows) if (x && x.id && !lihat.has(x.id)) { lihat.add(x.id); mentah.push(x); baru++; }
    const pc = r.json?.page_context || r.json?.meta || {}, tp = Number(pc.total_pages || pc.last_page) || 0;
    if (!baru || (tp ? page >= tp : rows.length < per)) break;
  }
  const list = mentah.filter(x => x.is_salable !== false && x.is_active !== false).map(x => ({
    id: x.id, code: x.code_formatted || x.code || '', name: x.name || '', kelompok: x.category?.name || x.product_category?.name || '',
    satuan: x.unit?.name || x.unit?.code || '', harga: Number(x.unit_price) || 0, termasukPajak: !!x.is_unit_price_after_tax, hargaPajak: Number(x.unit_price_after_tax) || 0,
    aktif: x.is_active !== false, jasa: !!x.is_service,
    // daftar produk mungkin tidak menyertakan selling_prices: null = belum diketahui (diambil dari detail saat dibuka)
    multi: Array.isArray(x.selling_prices) ? x.selling_prices.filter(Boolean).map(ringkasMulti) : null }));
  HARGA_SIMPAN.set(k, { at: Date.now(), list }); if (HARGA_SIMPAN.size > 50) HARGA_SIMPAN.delete(HARGA_SIMPAN.keys().next().value);
  return list;
}
app.get('/harga-jual/:id', async (req, res) => {
  const a = await requireAuth(req, res); if (!a) return;
  let izin; try { izin = await izinDari(req, a.token); } catch (e) { return balasGalat(res, e); }
  if (!AKSES.bolehLaporan(izin, 'harga')) return res.status(403).json({ error: 'Peran Anda tidak memiliki akses ke menu Harga Jual' });
  const id = String(req.params.id || ''); if (!UUID.test(id)) return res.status(400).json({ error: 'Produk tidak valid' });
  try {
    const r = await zfetch(a.url('/api/v2/products/' + id), a.headers), x = r.json?.data && !r.json.id ? r.json.data : r.json;
    if (r.status >= 300 || !x) return res.status(502).json({ error: 'Produk: ' + (pesanZ(r.json) || 'HTTP ' + r.status) });
    if (izin.kelompok && !izin.kelompok.map(s => s.toLowerCase()).includes(String(x.category?.name || '').toLowerCase())) return res.status(403).json({ error: 'Kelompok produk ini tidak diizinkan untuk Anda' });
    res.json({ id, harga: Number(x.unit_price) || 0, multi: (x.selling_prices || []).filter(Boolean).map(ringkasMulti) });
  } catch (e) { balasGalat(res, e); }
});
// ---- Top Pembelian per pemasok: /api/v2/reports/product_purchased?supplier[id]=… untuk tiap pemasok ----
const PEMASOK = new Map(), BELI_SIMPAN = new Map();   // daftar pemasok per perusahaan (10 menit); hasil per pemasok & rentang (2 menit)
async function semuaHalaman(a, ep, qs, maksHal = 40, per = 500, info = null) {
  const hasil = [];
  for (let page = 1; page <= maksHal; page++) {
    const r = await zfetch(a.url(ep, `${qs}&per_page=${per}&page=${page}`), a.headers);
    if (info && page === 1) Object.assign(info, { status: r.status, kunci: r.json && typeof r.json === 'object' ? Object.keys(r.json).slice(0, 8).join(',') : typeof r.json, count: r.json?.count ?? r.json?.page_context?.total ?? '', pesan: pesanZ(r.json) });
    if (r.status >= 300) { if (page > 1) break; throw Object.assign(new Error(`${ep}: ${pesanZ(r.json) || 'HTTP ' + r.status}`), { status: r.status === 401 ? 401 : 502 }); }
    const rows = LAP.listOf(r.json); hasil.push(...rows);
    // Zahir bisa membatasi per_page (mis. 100): ikuti total_pages bila ada, bukan jumlah baris per halaman
    const pc = r.json?.page_context || r.json?.meta || {}, tp = Number(pc.total_pages || pc.last_page) || 0;
    if (!rows.length || (tp ? page >= tp : rows.length < per)) break;
  }
  return hasil;
}
async function pembelianPerPemasok(a, d1, d2, segar, deptId = '') {
  const co = idOf(a.base, a.headers.slug, a.headers.company, a.url('')), rentang = `period=daily&date[$gte]=${d1}&date[$lte]=${d2}` + (deptId ? `&department[id]=${encodeURIComponent(deptId)}` : '');
  const ep = LAP.LAPORAN.pembelian.ep, baris = (x, sup) => ({ tanggal: d1, nomor: '', transaction_id: sup.id, contact_id: sup.id, kode_pelanggan: sup.code || '', nama_pelanggan: sup.name || '',
    product_id: String(x.product?.id || x.product?.code || ''), kode_produk: String(x.product?.code || ''), nama_produk: String(x.product?.name || ''), kelompok: String(x.category?.name || ''),
    satuan: String(x.unit?.name || x.unit?.code || ''), qty: Number(x.quantity) || 0, nilai: Number(x.purchase_amount ?? x.amount) || 0 });
  // total semua pemasok dulu: bila periode ini tanpa pembelian, tidak perlu memanggil per pemasok
  const total = await semuaHalaman(a, ep, rentang);
  if (!total.length) return { rows: [], pemasok: 0 };
  let ps = PEMASOK.get(co + '|' + d1 + '|' + d2) || PEMASOK.get(co), sumberFaktur = false;
  if (!ps || segar && Date.now() - ps.at > 60000 || Date.now() - ps.at > 600000) {
    // beberapa cara berurutan; berhenti di yang pertama memberi hasil. Cara terakhir: semua kontak, disaring yang bertanda pemasok.
    const cara = [['isort[name]=1&is_supplier=true', 100, null], ['is_supplier=true', 50, null], ['isort[name]=1', 100, x => x.is_supplier === true || x.is_supplier === 1 || /supplier|pemasok|vendor/i.test(JSON.stringify(x.type || x.contact_type || x.classification || ''))]];
    let list = [], diag = [];
    for (const [qs, per, saringK] of cara) {
      const info = {};
      try { let rr = (await semuaHalaman(a, '/api/v2/contacts', qs, 60, per, info)).filter(x => x && x.id); if (saringK) rr = rr.filter(saringK); list = rr.map(x => ({ id: x.id, code: x.code || '', name: x.name || x.company_name || '' })); }
      catch (e) { info.galat = e.message; }
      diag.push(`${qs}: HTTP ${info.status ?? '?'}, kunci [${info.kunci || ''}], count ${info.count ?? ''}${info.pesan ? ', ' + info.pesan : ''}${info.galat ? ', ' + info.galat : ''} → ${list.length}`);
      if (list.length) break;
    }
    // kontak bisa tidak terbaca lewat API (count 0 walau tanpa filter): ambil pemasok dari laporan faktur pembelian periode ini
    if (!list.length) {
      try {
        const mentah = await lapHalaman(a, 'pembelianFaktur', d1, d2, { segar });
        const m = new Map(); for (const r of LAP.seragam(mentah.flatMap(x => LAP.pecah(x)), {})) if (UUID.test(String(r.customer_id || ''))) m.set(r.customer_id, { id: r.customer_id, code: r.kode_pelanggan || '', name: r.nama_pelanggan || '' });
        list = [...m.values()]; sumberFaktur = true;
        diag.push(`faktur pembelian: ${mentah.length} baris → ${list.length} pemasok`);
      } catch (e) { diag.push('faktur pembelian: ' + e.message); }
    }
    console.log('[pembelian] daftar pemasok: ' + diag.join(' | '));
    if (!list.length) throw Object.assign(new Error('Daftar pemasok dari Zahir kosong. Jawaban Zahir — ' + diag.join(' ; ')), { status: 502 });
    PEMASOK.set(sumberFaktur ? co + '|' + d1 + '|' + d2 : co, ps = { at: Date.now(), list });   // dari faktur: hanya berlaku untuk rentang ini
  }
  const rows = [], dibeli = new Map();
  for (const sup of ps.list) {   // berurutan: Zahir memutus permintaan paralel
    const k = co + '|' + sup.id + '|' + d1 + '|' + d2 + '|' + deptId; let isi = BELI_SIMPAN.get(k);
    if (!isi || segar || Date.now() - isi.at > 120000) { isi = { at: Date.now(), rows: await semuaHalaman(a, ep, `${rentang}&supplier[id]=${encodeURIComponent(sup.id)}`) }; BELI_SIMPAN.set(k, isi); if (BELI_SIMPAN.size > 5000) BELI_SIMPAN.delete(BELI_SIMPAN.keys().next().value); }
    for (const x of isi.rows) { const b = baris(x, sup); if (!b.qty && !b.nilai) continue; rows.push(b); const kk = b.product_id + '|' + b.satuan, m = dibeli.get(kk) || { qty: 0, nilai: 0 }; m.qty += b.qty; m.nilai += b.nilai; dibeli.set(kk, m); }
  }
  // selisih total vs jumlah per pemasok (mis. pemasok yang sudah dihapus / tidak terbaca) dicatat sebagai "(pemasok lain)"
  for (const x of total) { const b = baris(x, { id: '_lain', code: '', name: '(pemasok lain)' }), m = dibeli.get(b.product_id + '|' + b.satuan) || { qty: 0, nilai: 0 };
    b.qty -= m.qty; b.nilai -= m.nilai; if (Math.abs(b.qty) > 1e-6 || Math.abs(b.nilai) > 0.5) rows.push(b); }
  const ada = new Set(rows.map(r => r.contact_id)).size;
  for (const r of rows) if (r.contact_id === '_lain') r.kode_pelanggan = `${ps.list.length} pemasok dicek, ${ada - (rows.some(x => x.contact_id === '_lain') ? 1 : 0)} ada pembelian`;
  console.log(`[pembelian] ${d1}..${d2}: ${ps.list.length} pemasok dicek, ${ada} dengan pembelian`);
  return { rows, pemasok: ps.list.length };
}
app.get('/laporan/:jenis', async (req, res) => {
  const a = await requireAuth(req, res); if (!a) return;
  const jenis = req.params.jenis; if (!LAP.LAPORAN[jenis]) return res.status(404).json({ error: 'Laporan tidak dikenal' });
  let izin; try { izin = await izinDari(req, a.token); } catch (e) { return balasGalat(res, e); }
  if (!AKSES.bolehLaporan(izin, jenis)) return res.status(403).json({ error: 'Peran Anda tidak memiliki akses ke laporan ini' });
  const d1 = String(req.query.dari || ''), d2 = String(req.query.sampai || '');
  if (!TGL.test(d1) || !TGL.test(d2) || d1 > d2) return res.status(400).json({ error: 'Periode tidak valid' });
  // cepat=1: hanya daftar dokumen (rincian yang sudah tersimpan tetap dipakai; sisanya ditandai qty belum termuat). segar=1: lewati simpanan daftar.
  const cepat = req.query.cepat === '1', segar = req.query.segar === '1', t0 = Date.now(); let tDaftar = 0, tRincian = 0;
  try {
    if (jenis === 'harga') return kirimJson(req, res, { waktu: { total: Date.now() - t0 }, rows: saringMaster('produk', await daftarHarga(a, segar), izin) });
    if (jenis === 'pembelian') {
      let h;
      if (izin.departemen) {   // laporan Produk Dibeli disaring per departemen yang diizinkan
        h = { rows: [], pemasok: 0 };
        for (const dp of izin.departemen.filter(x => UUID.test(String(x.id || '')))) { const x = await pembelianPerPemasok(a, d1, d2, segar, dp.id); h.rows.push(...x.rows); h.pemasok = Math.max(h.pemasok, x.pemasok); }
      } else h = await pembelianPerPemasok(a, d1, d2, segar);
      return kirimJson(req, res, { waktu: { total: Date.now() - t0 }, rows: [], baris: AKSES.saringBaris(h.rows, izin, { sales: false, dept: false }), pemasok: h.pemasok });
    }
    if (jenis === 'sample') {
      // tiga sumber: penyesuaian (Sample In & Sample Out lama), pindah gudang (Sample Out), pemakaian. Sumber tambahan yang gagal tidak menggagalkan semuanya.
      let mentah = [], belum = new Set(), info = null; const peringatan = [], gagal = [];
      const aS = await konteksLayanan(a);
      for (const [sub, tag] of [['sample', 'adj'], ['sampleTf', 'tf'], ['samplePakai', 'pakai']]) {
        try {
          const h = await ambilSaring(aS, sub, d1, d2, { segar, cepat });
          mentah.push(...h.mentah.map(d => ({ ...d, _sumber: tag })));
          if (h.rinci) { h.rinci.belum.forEach(n => belum.add(n)); info = info ? { ...info, terambil: (info.terambil || 0) + (h.rinci.info.terambil || 0), kurang: (info.kurang || 0) + (h.rinci.info.kurang || 0) } : h.rinci.info; }
        } catch (e) {
          // akun Zahir bisa tidak punya izin melihat salah satu jenis dokumen: lanjutkan dengan jenis lain, beri tahu pengguna
          gagal.push(e); peringatan.push(`${NAMA_SUMBER_S[tag]}: ${e.message}`); console.warn('[sample] ' + sub + ':', e.message);
        }
      }
      if (gagal.length === 3) throw gagal[0];
      tDaftar = Date.now() - t0;
      let rows = AKSES.saringBaris(LAP.sampleBaris(mentah), izin);
      { const lihat = new Set(), awal = rows.length; rows = rows.filter(r => { const k = (r.nomor || r.transaction_id) + '|' + r.baris; if (lihat.has(k)) return false; lihat.add(k); return true; }); if (rows.length < awal) console.warn(`[sample] ${awal - rows.length} baris ganda dibuang`); }
      if (izin.hpp === false) rows = rows.map(r => ({ ...r, harga: null, nilai: null }));
      for (const r of rows) if (belum.has(r.nomor)) r.qty_belum = true;
      return kirimJson(req, res, { waktu: { total: Date.now() - t0, daftar: tDaftar, rincian: tRincian }, rows, peta: {}, peringatan: peringatan.length ? peringatan : undefined, mentah: izin.salesman ? undefined : mentah.length, rincian: info && !izin.salesman ? info : undefined });
    }
    // daftar per bulan; laporan yang filter tanggalnya tidak pasti (penawaran, sample) diambil SEKALI untuk seluruh periode lalu disaring di sini
    const potong = LAP.LAPORAN[jenis].saringUlang ? [[d1, d2]] : bulanan(d1, d2);
    const bagian = []; for (const [x, y] of potong) bagian.push({ dari: x, sampai: y, catatan: await lapHalaman(a, jenis, x, y, { segar }) });
    tDaftar = Date.now() - t0;
    let mentah = LAP.LAPORAN[jenis].saringUlang ? LAP.saringPeriode(bagian) : bagian.flatMap(b => b.catatan), rinci = null;
    if (LAP.LAPORAN[jenis].saringDok) mentah = mentah.filter(LAP.LAPORAN[jenis].saringDok);   // mis. hanya dokumen Sample In/Out, sebelum rincian diambil
    if (LAP.LAPORAN[jenis].rincianPerDokumen) {
      rinci = await LAP.lengkapiRincian(mentah, id => zfetch(a.url(LAP.LAPORAN[jenis].ep + '/' + encodeURIComponent(id)), a.headers), { simpanan: RINCIAN, luar: SIMPAN_RINCI, paralel: PARALEL_RINCI, kunci: idOf(a.base, a.headers.slug, a.headers.company, a.url('')), batasMs: cepat ? 0 : 25000 });
      mentah = rinci.catatan; tRincian = Date.now() - t0 - tDaftar;
    }
    const peta = {}; const baris = rinci ? LAP.seragamDokumen(mentah, peta, { asli: jenis === 'penawaran' }) : LAP.seragam(mentah.flatMap(r => LAP.pecah(r)), peta);
    const rows = AKSES.saringBaris(jenis === 'pindah' ? LAP.perBaris(baris) : LAP.perDokumen(baris), izin);
    if (rinci) for (const r of rows) if (rinci.belum.has(r.nomor)) r.qty_belum = true;
    // contoh data mentah tidak tersaring, jadi saat manajemen akses aktif hanya untuk Admin
    const bolehContoh = req.query.cek === '1' && (!izin.aktif || izin.admin);
    const waktu = { total: Date.now() - t0, daftar: tDaftar, rincian: tRincian, cepat };
    res.setHeader('Server-Timing', `daftar;dur=${tDaftar}, rincian;dur=${tRincian}, total;dur=${waktu.total}`);
    kirimJson(req, res, { waktu, rows, baris: jenis === 'pindah' ? undefined : AKSES.saringBaris(LAP.penawaranBaris(baris), izin), peta, mentah: izin.salesman ? undefined : mentah.length, rincian: rinci && !izin.salesman ? rinci.info : undefined, contoh: bolehContoh ? mentah.slice(0, 2) : undefined, period: PERIOD_OK.get(jenis + '|' + hostOf(a.base)) ?? null });
  } catch (e) { res.status(e.status || 500).json({ error: e.message }); }
});

// ---------- input Sample In / Sample Out (Inventory Adjustment Zahir) ----------
// Satu-satunya bagian dashboard yang MENULIS ke Zahir. Dokumen dibuat atas nama akun Zahir yang sedang login,
// jadi hak akses akun itu di Zahir tetap berlaku. Sample In = qty positif, Sample Out = qty negatif.
// perlu: 'input' (buat dokumen baru), 'edit' (ubah dokumen), 'salah-satu' (data master untuk form)
async function wajibSample(req, res, perlu = 'input') {
  const a = await requireAuth(req, res); if (!a) return null;
  try {
    const i = await izinDari(req, a.token), boleh = perlu === 'hapus' ? i.sampleDelete : perlu === 'input' ? i.sample : perlu === 'edit' ? i.sampleEdit : (i.sample || i.sampleEdit || i.admin);   // admin: daftar proyek untuk halaman Tim & Akses
    if (!boleh) throw Object.assign(new Error(perlu === 'hapus' ? 'Peran Anda tidak memiliki izin menghapus sample' : perlu === 'edit' ? 'Peran Anda tidak memiliki izin mengubah sample' : 'Peran Anda tidak memiliki izin input sample'), { status: 403 });
    return { a: await konteksLayanan(a), izin: i };
  }
  catch (e) { balasGalat(res, e); return null; }
}
const MASTER = {
  gudang: '/api/v2/warehouses', departemen: '/api/v2/departments', proyek: '/api/v2/projects',
  akun: '/api/v2/accounts', produk: '/api/v2/products', satuan: '/api/v2/units', kelompok: '/api/v2/product_categories',
};
// daftar departemen & satuan untuk filter laporan: boleh untuk semua pengguna yang sudah masuk (bukan data sensitif)
const MASTER_FILTER = new Set(['departemen', 'satuan']);
const ringkasMaster = (jenis, x) => {
  const st = String(x.status?.name || x.status || '').toLowerCase();
  const o = { id: x.id, code: x.code_formatted || x.code || '', name: x.name || x.alias_name || '', aktif: x.is_active === false ? false : !/inactive|nonaktif|tidak aktif/.test(st) };
  if (jenis === 'produk') {
    const units = new Map(); if (x.unit?.id) units.set(x.unit.id, { id: x.unit.id, name: x.unit.name || x.unit.code, konversi: 1 });
    for (const c of x.unit_conversions || []) if (c?.unit?.id && !units.has(c.unit.id)) units.set(c.unit.id, { id: c.unit.id, name: c.unit.name || c.unit.code, konversi: Number(c.conversion_value ?? c.conversion) || 1 });
    Object.assign(o, { units: [...units.values()], hpp: [x.unit_cogs, x.unit_cost].map(Number).find(v => Number.isFinite(v) && v > 0) || 0, persediaan: x.default_account?.inventory?.id || '', jasa: !!x.is_service, stok: x.is_tracked_as_inventory !== false, kelompok: x.category?.name || x.product_category?.name || '' });
  }
  return o;
};
// data master mentah (sudah diringkas) per akun Zahir + database, disimpan 10 menit; segar=1 mengambil ulang
const MASTER_SIMPAN = new Map(), UMUR_MASTER = 10 * 60 * 1000;
async function masterMentah(a, jenis, segar = false) {
  const ep = MASTER[jenis], k = idOf(a.token, a.base, a.slug, a.company, jenis), ada = MASTER_SIMPAN.get(k);
  if (ada && !segar && Date.now() - ada.at < UMUR_MASTER) return ada.list;
  const per = 500, mentah = [], lihat = new Set();
  for (let page = 1; page <= 40; page++) {
    const r = await zfetch(a.url(ep, new URLSearchParams({ per_page: per, page }).toString()), a.headers);
    if (r.status >= 300) { if (page > 1) break; throw Object.assign(new Error(`${ep}: ${pesanZ(r.json) || 'HTTP ' + r.status}`), { status: r.status === 404 ? 404 : 502 }); }
    const rows = LAP.listOf(r.json); let baru = 0;
    for (const x of rows) if (x && x.id && !lihat.has(x.id)) { lihat.add(x.id); mentah.push(x); baru++; }
    const pc = r.json?.page_context || r.json?.meta || {}, tp = Number(pc.total_pages || pc.last_page) || 0;
    if (!baru || (tp ? page >= tp : rows.length < per)) break;   // halaman terakhir (ikuti total_pages: Zahir bisa membatasi per_page), atau API mengabaikan page
  }
  let list = mentah.map(x => ringkasMaster(jenis, x));
  if (jenis === 'produk') list = list.filter(x => !x.jasa);
  MASTER_SIMPAN.set(k, { at: Date.now(), list }); if (MASTER_SIMPAN.size > 300) MASTER_SIMPAN.delete(MASTER_SIMPAN.keys().next().value);
  return list;
}
async function masterCari(a, jenis, q) {
  const r = await zfetch(a.url(MASTER[jenis], new URLSearchParams({ per_page: 50, page: 1, search: q }).toString()), a.headers);
  if (r.status >= 300) throw Object.assign(new Error(`${MASTER[jenis]}: ${pesanZ(r.json) || 'HTTP ' + r.status}`), { status: r.status === 404 ? 404 : 502 });
  let list = LAP.listOf(r.json).filter(x => x && x.id).map(x => ringkasMaster(jenis, x));
  const kk = q.toLowerCase(), cocok = list.filter(x => (x.code + ' ' + x.name).toLowerCase().includes(kk));   // bila Zahir mengabaikan search
  if (cocok.length || jenis !== 'produk') list = cocok;
  return jenis === 'produk' ? list.filter(x => !x.jasa) : list;
}
async function bawaanSample(a, segar) {
  const k = idOf(a.token, a.base, a.slug, a.company, 'bawaan'), ada = MASTER_SIMPAN.get(k);
  if (ada && !segar && Date.now() - ada.at < UMUR_MASTER) return ada.list;
  const r = await zfetch(a.url('/api/v2/defaults/inventory_adjustments'), a.headers);
  if (r.status >= 300) throw Object.assign(new Error(pesanZ(r.json) || 'HTTP ' + r.status), { status: r.status });
  const isi = r.json?.data || r.json; MASTER_SIMPAN.set(k, { at: Date.now(), list: isi }); return isi;
}
// batasan pengguna: kelompok produk & departemen tertentu saja; HPP disembunyikan bila tidak diizinkan; salesman hanya proyeknya sendiri
function saringMaster(jenis, list, izin) {
  if (jenis === 'gudang' || jenis === 'produk') list = list.filter(x => x.aktif !== false);   // gudang & barang nonaktif tidak dimunculkan
  if (jenis === 'produk' && izin.kelompok) { const k = new Set(izin.kelompok.map(x => x.toLowerCase())); list = list.filter(x => k.has(String(x.kelompok || '').toLowerCase())); }
  if (jenis === 'produk' && izin.hpp === false) list = list.map(x => ({ ...x, hpp: 0 }));
  if (jenis === 'departemen' && izin.departemen) { const d = new Set(izin.departemen.flatMap(x => [x.id, String(x.name || '').toLowerCase()])); list = list.filter(x => d.has(x.id) || d.has(String(x.name || '').toLowerCase())); }
  if (jenis === 'kelompok' && izin.kelompok) { const k = new Set(izin.kelompok.map(x => x.toLowerCase())); list = list.filter(x => k.has(String(x.name || '').toLowerCase())); }
  if (jenis === 'proyek' && izin.salesman) { const boleh = new Set(izin.salesman.map(String)); list = list.filter(x => boleh.has(String(x.id)) || boleh.has(String(x.name))); }
  return list;
}
app.get('/master/:jenis', async (req, res) => {
  let ok;
  if (MASTER_FILTER.has(req.params.jenis) && req.query.untuk === 'filter') {
    const a = await requireAuth(req, res); if (!a) return;
    try { ok = { a, izin: await izinDari(req, a.token) }; } catch (e) { return balasGalat(res, e); }
  } else { ok = await wajibSample(req, res, 'salah-satu'); if (!ok) return; }
  const { a, izin } = ok;
  const jenis = req.params.jenis;
  try {
    // harga pokok rata-rata terkini satu produk (unit_cogs di detail produk Zahir, satuan dasar)
    if (jenis === 'hpp') {
      if (izin.hpp === false) return res.status(403).json({ error: 'Peran Anda tidak boleh melihat HPP' });
      const id = String(req.query.id || ''); if (!UUID.test(id)) return res.status(400).json({ error: 'Produk tidak valid' });
      const r = await zfetch(a.url('/api/v2/products/' + id), a.headers), x = r.json?.data && !r.json.id ? r.json.data : r.json;
      if (r.status >= 300 || !x) return res.status(502).json({ error: 'HPP: ' + (pesanZ(r.json) || 'HTTP ' + r.status) });
      return res.json({ id, hpp: [x.unit_cogs, x.unit_cost].map(Number).find(v => Number.isFinite(v) && v > 0) || 0 });
    }
    const segar = req.query.segar === '1';
    if (jenis === 'bawaan') { try { return res.json(await bawaanSample(a, segar)); } catch (e) { return res.status(e.status || 502).json({ error: e.message }); } }
    // semua data form Sample dalam SATU permintaan (diambil berurutan di server, masing-masing disimpan 10 menit)
    if (jenis === 'semua') {
      const out = {};
      for (const [k, jn] of [['gudang', 'gudang'], ['dept', 'departemen'], ['proyek', 'proyek'], ['akun', 'akun'], ['produk', 'produk']]) out[k] = saringMaster(jn, await masterMentah(a, jn, segar), izin);
      try { out.bawaan = await bawaanSample(a, segar); } catch { out.bawaan = {}; }
      return kirimJson(req, res, out);
    }
    if (!MASTER[jenis]) return res.status(404).json({ error: 'Data master tidak dikenal' });
    const q = String(req.query.q || '').trim().slice(0, 60);
    let list = q ? await masterCari(a, jenis, q) : await masterMentah(a, jenis, segar);
    list = saringMaster(jenis, list, izin);
    kirimJson(req, res, { results: list });
  } catch (e) { balasGalat(res, e); }
});
// stok tersedia (semua gudang) & stok minimum per produk untuk peringatan di Top Barang; disimpan 10 menit
const STOK_MIN_S = new Map();
app.get('/stok-min', async (req, res) => {
  const a = await requireAuth(req, res); if (!a) return;
  let izin; try { izin = await izinDari(req, a.token); } catch (e) { return balasGalat(res, e); }
  if (!AKSES.bolehLaporan(izin, 'penjualan')) return res.status(403).json({ error: 'Peran Anda tidak memiliki akses ke laporan ini' });
  const ids = String(req.query.ids || '').split(',').filter(x => UUID.test(x)).slice(0, 30), stok = {};
  try {
    for (const id of ids) {   // berurutan: Zahir memutus permintaan paralel
      const k = idOf(a.base, a.slug, a.company, id), ada = STOK_MIN_S.get(k);
      if (ada && Date.now() - ada.at < 10 * 60 * 1000) { stok[id] = ada.v; continue; }
      const r = await zfetch(a.url('/api/v2/products/' + id), a.headers), x = r.json?.data && !r.json.id ? r.json.data : r.json;
      const v = r.status < 300 && x ? { tersedia: Number(x.quantity?.available ?? x.quantity?.on_hand) || 0, minimum: Number(x.minimum_stock) || 0, satuan: x.unit?.name || x.unit?.code || '' } : null;
      stok[id] = v; if (v) { STOK_MIN_S.set(k, { at: Date.now(), v }); if (STOK_MIN_S.size > 5000) STOK_MIN_S.delete(STOK_MIN_S.keys().next().value); }
    }
    kirimJson(req, res, { stok });
  } catch (e) { balasGalat(res, e); }
});
// stok tersedia per produk di satu gudang pada tanggal tertentu (seperti kolom stok di form Zahir):
// /api/v2/products?warehouse[id]=..&date=.. mengisi quantity.available (satuan dasar produk)
app.get('/stok', async (req, res) => {
  const ok = await wajibSample(req, res, 'salah-satu'); if (!ok) return; const { a } = ok;
  const gudang = String(req.query.gudang || ''), tgl = String(req.query.tanggal || '');
  if (!/^[\w-]{1,64}$/.test(gudang)) return res.status(400).json({ error: 'Gudang tidak valid' });
  const tanggal = /^\d{4}-\d{2}-\d{2}$/.test(tgl) ? tgl : new Date().toISOString().slice(0, 10);
  try {
    const stok = {}, per = 500;
    for (let page = 1; page <= 40; page++) {
      const r = await zfetch(a.url('/api/v2/products', `per_page=${per}&page=${page}&warehouse[id]=${encodeURIComponent(gudang)}&date=${tanggal}`), a.headers);
      if (r.status >= 300) { if (page > 1) break; return res.status(502).json({ error: 'Stok: ' + (pesanZ(r.json) || 'HTTP ' + r.status) }); }
      const rows = LAP.listOf(r.json);
      for (const x of rows) {
        if (!x || !x.id || x.id in stok || x.is_service || x.is_tracked_as_inventory === false) continue;
        const q = x.quantity || {}, v = [q.available, q.on_hand].filter(n => n != null && n !== '').map(Number).find(Number.isFinite);
        stok[x.id] = v === undefined ? null : v;
      }
      const pc = r.json?.page_context || r.json?.meta || {}, tp = Number(pc.total_pages || pc.last_page) || 0;
      if (!rows.length || (tp ? page >= tp : rows.length < per)) break;
    }
    kirimJson(req, res, { gudang, tanggal, stok });
  } catch (e) { balasGalat(res, e); }
});
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SIMPAN_SAMPLE = new Map();   // kunci idempoten → hasil, supaya klik ganda / kirim ulang tidak membuat dua dokumen
// sumber dokumen Zahir: adj = Inventory Adjustment (Sample In; Sample Out lama), tf = Inventory Transfer / Pindah Gudang (Sample Out),
// pakai = Inventory Consumption / Pemakaian Barang. Bentuk tf & pakai mengikuti form web Zahir (BELUM diuji ke server Zahir asli).
const SUMBER_S = { adj: '/api/v2/inventory_adjustments', tf: '/api/v2/inventory_transfers', pakai: '/api/v2/inventory_consumptions' };
// Sample Pemakaian dicatat sebagai penyesuaian qty negatif (Inventory Consumption gagal dibuat lewat API Zahir)
const SUMBER_JENIS = { in: 'adj', out: 'tf', pakai: 'adj' };
const NAMA_SUMBER_S = { adj: 'Penyesuaian Persediaan (Sample In & Sample Pemakaian)', tf: 'Pindah Gudang (Sample Out)', pakai: 'Inventory Consumption (Sample Pemakaian lama)' };
const AWAL_S = { in: 'Sample In', out: 'Sample Out', pakai: 'Sample Pemakaian' };
const DESK_SAMPLE_X = /^\s*sample\s*(in|out|pemakaian)\b[\s,.:;-]*/i;
function payloadSample(b, sumber = SUMBER_JENIS[b.jenis]) {
  const salah = m => { throw Object.assign(new Error(m), { status: 400 }); };
  const id = (v, apa, wajib = true) => { v = String(v || '').trim(); if (!v) { if (wajib) salah(apa + ' wajib dipilih'); return null; } if (!UUID.test(v)) salah(apa + ' tidak valid'); return { id: v }; };
  if (!['in', 'out', 'pakai'].includes(b.jenis)) salah('Jenis harus Sample In, Sample Out, atau Sample Pemakaian');
  if (sumber === 'tf' && b.jenis !== 'out' || sumber === 'pakai' && b.jenis !== 'pakai' || !SUMBER_S[sumber]) salah('Jenis tidak cocok dengan dokumen');
  if (sumber !== 'adj') return payloadSampleLain(b, sumber, salah, id);
  if (!TGL.test(String(b.tanggal || ''))) salah('Tanggal tidak valid');
  const baris = Array.isArray(b.baris) ? b.baris : []; if (!baris.length) salah('Isi minimal satu barang'); if (baris.length > 200) salah('Terlalu banyak baris (maks. 200)');
  const tanda = b.jenis === 'in' ? 1 : -1;
  const gudang = id(b.gudang, 'Gudang'), departemen = id(b.departemen, 'Departemen', false), proyek = id(b.proyek, 'Proyek', false);
  const line_items = baris.map((x, i) => {
    const qty = Number(x.qty); if (!Number.isFinite(qty) || qty <= 0) salah(`Baris ${i + 1}: jumlah harus lebih dari 0`);
    const o = { line_number: i + 1, product: id(x.produk, `Baris ${i + 1}: produk`), account: id(x.akun, `Baris ${i + 1}: akun`), unit: id(x.satuan, `Baris ${i + 1}: satuan`), quantity: tanda * qty, warehouse: gudang };
    if (departemen) o.department = departemen; if (proyek) o.project = proyek;
    if (x.harga !== '' && x.harga != null) { const h = Number(x.harga); if (!Number.isFinite(h) || h < 0) salah(`Baris ${i + 1}: harga pokok tidak valid`); o.unit_cost = h; }
    return o;
  });
  // deskripsi SELALU diawali "Sample In" / "Sample Out": penanda dokumen buatan dashboard untuk menu Riwayat Sample
  const awal = AWAL_S[b.jenis], tambahan = String(b.deskripsi || '').trim().replace(DESK_SAMPLE_X, '').slice(0, 220);
  const p = { date: b.tanggal, description: awal + (tambahan ? ', ' + tambahan : ''), warehouse: gudang, line_items };
  const nomor = String(b.nomor || '').trim().slice(0, 50); if (nomor) p.number = nomor;
  if (departemen) p.department = departemen; if (proyek) p.project = proyek;
  p.status = 'approved';   // langsung terposting (Disetujui) di Zahir; stok langsung berubah
  // baris yang sudah ada di Zahir (saat edit) membawa id-nya supaya diperbarui, bukan ditambah
  line_items.forEach((o, i) => { const lid = String(baris[i].id || ''); if (UUID.test(lid)) o.id = lid; });
  return p;
}
// Sample Out (pindah gudang: dari gudang → ke gudang) dan Sample Pemakaian (inventory consumption): qty selalu positif, tanpa akun & harga
function payloadSampleLain(b, sumber, salah, id) {
  if (!TGL.test(String(b.tanggal || ''))) salah('Tanggal tidak valid');
  const baris = Array.isArray(b.baris) ? b.baris : []; if (!baris.length) salah('Isi minimal satu barang'); if (baris.length > 200) salah('Terlalu banyak baris (maks. 200)');
  const tf = sumber === 'tf', gudang = id(b.gudang, tf ? 'Gudang asal' : 'Gudang'), ke = tf ? id(b.keGudang, 'Gudang tujuan') : null;
  if (tf && ke.id === gudang.id) salah('Gudang asal dan gudang tujuan tidak boleh sama');
  const departemen = id(b.departemen, 'Departemen', false), proyek = id(b.proyek, 'Proyek', false);
  const line_items = baris.map((x, i) => {
    const qty = Math.abs(Number(x.qty)); if (!Number.isFinite(qty) || qty <= 0) salah(`Baris ${i + 1}: jumlah harus lebih dari 0`);
    const o = { line_number: i + 1, product: id(x.produk, `Baris ${i + 1}: produk`), unit: id(x.satuan, `Baris ${i + 1}: satuan`), quantity: qty };
    if (tf) Object.assign(o, { origin_warehouse: gudang, destination_warehouse: ke, unit_price: 0 }); else { o.warehouse = gudang; if (departemen) o.department = departemen; }
    if (proyek) o.project = proyek;
    const lid = String(x.id || ''); if (UUID.test(lid)) o.id = lid;
    return o;
  });
  const tambahan = String(b.deskripsi || '').trim().replace(DESK_SAMPLE_X, '').slice(0, 220);
  // Inventory Consumption berstatus draft tidak terbentuk di Zahir (POST membalas 400 "tidak dapat ditemukan"); form web Zahir memakai "submitted"
  const p = { date: b.tanggal, description: AWAL_S[b.jenis] + (tambahan ? ', ' + tambahan : ''), line_items, status: sumber === 'pakai' ? 'submitted' : 'approved' };   // pindah gudang langsung terposting
  if (tf) Object.assign(p, { origin_warehouse: gudang, destination_warehouse: ke }); else p.warehouse = gudang;
  const nomor = String(b.nomor || '').trim().slice(0, 50); if (nomor) p.number = nomor;
  if (departemen) p.department = departemen; if (proyek) p.project = proyek;
  return p;
}
// ---- ubah dokumen sample yang sudah dibuat dari dashboard ----
const DESK_SAMPLE_S = /^\s*sample\s*(in|out|pemakaian)\b/i;
const statusDok = d => String(d?.status?.name || d?.status || '');
async function ambilDokSample(a, izin, id, sumber = 'adj') {
  if (!UUID.test(String(id || ''))) throw Object.assign(new Error('Id dokumen tidak valid'), { status: 400 });
  if (!Object.hasOwn(SUMBER_S, sumber)) throw Object.assign(new Error('Jenis dokumen tidak dikenal'), { status: 400 });
  const r = await zfetch(a.url(SUMBER_S[sumber] + '/' + encodeURIComponent(id)), a.headers);
  if (r.status >= 300) throw Object.assign(new Error(`Dokumen tidak bisa diambil dari Zahir (HTTP ${r.status}): ${pesanZ(r.json) || ''}`.trim()), { status: r.status === 404 ? 404 : 502 });
  const d = r.json?.data && !r.json.id ? r.json.data : r.json;
  if (!d || !DESK_SAMPLE_S.test(String(d.description || ''))) throw Object.assign(new Error('Hanya dokumen sample yang dibuat dari dashboard yang bisa diubah di sini'), { status: 403 });
  d._sumber = sumber;
  if (izin.salesman) { const boleh = new Set(izin.salesman.map(String)); if (!boleh.has(String(d.project?.id || '')) && !boleh.has(String(d.project?.name || ''))) throw Object.assign(new Error('Dokumen ini bukan milik proyek Anda'), { status: 403 }); }
  return d;
}
const ringkasDokSample = d => ({
  id: d.id, sumber: d._sumber || 'adj', nomor: d.number || '', tanggal: String(d.date || '').slice(0, 10), status: statusDok(d), deskripsi: d.description || '',
  jenis: d._sumber === 'tf' ? 'out' : d._sumber === 'pakai' || /^\s*sample\s*pemakaian\b/i.test(String(d.description || '')) ? 'pakai' : (d.line_items || []).some(x => x && Number(x.quantity) < 0) ? 'out' : 'in',
  gudang: (d._sumber === 'tf' ? d.origin_warehouse?.id || d.line_items?.[0]?.origin_warehouse?.id : d.warehouse?.id) || '',
  keGudang: d._sumber === 'tf' ? d.destination_warehouse?.id || d.line_items?.[0]?.destination_warehouse?.id || '' : '',
  keGudangNama: d._sumber === 'tf' ? d.destination_warehouse?.name || d.line_items?.[0]?.destination_warehouse?.name || '' : '',
  departemen: d.department?.id || '', proyek: d.project?.id || '',
  baris: (d.line_items || []).filter(Boolean).map(x => ({ id: x.id || '', produk: { id: x.product?.id || '', code: x.product?.code || '', name: x.product?.name || '' }, akun: x.account?.id || '',
    satuan: x.unit?.id || '', satuanNama: x.unit?.name || x.unit?.code || '', qty: Math.abs(Number(x.quantity) || 0), harga: x.unit_cost ?? '' })),
});
app.get('/sample/:id', async (req, res) => {
  const ok = await wajibSample(req, res, 'edit'); if (!ok) return;
  try { const d = ringkasDokSample(await ambilDokSample(ok.a, ok.izin, req.params.id, String(req.query.sumber || 'adj'))); if (ok.izin.hpp === false) d.baris.forEach(x => { x.harga = ''; }); res.json(d); } catch (e) { balasGalat(res, e); }
});
app.delete('/sample/:id', async (req, res) => {
  const ok = await wajibSample(req, res, 'hapus'); if (!ok) return;
  const { a, izin } = ok;
  try {
    const sumber = String(req.query.sumber || 'adj');
    const d = await ambilDokSample(a, izin, req.params.id, sumber);
    if (d.id !== req.params.id || String(d.number || '') !== req.body?.nomor)
      return res.status(409).json({ error: 'Dokumen tidak cocok. Muat ulang daftar transaksi.' });
    const kelompok = izin.kelompok?.map(x => x.toLowerCase());
    const proyek = izin.salesman && izin.proyek;
    const boleh = x => deptBoleh(izin, x.department?.id || d.department?.id) &&
      (!proyek || (x.project?.id || d.project?.id) === proyek);
    if (!boleh(d) || !d.line_items?.length || !d.line_items.every(x => boleh(x) &&
        (!kelompok || kelompok.includes(String(x.product?.category?.name || x.product?.product_category?.name || '').toLowerCase()))))
      return res.status(403).json({ error: 'Tidak dapat memastikan hak akses untuk seluruh isi dokumen.' });
    const r = await zfetch(a.url(SUMBER_S[sumber] + '/' + encodeURIComponent(d.id)), a.headers, 'DELETE', { reason: 'Koreksi' });
    if (r.status >= 300 || r.json?.error)
      return res.status(r.status === 403 ? 403 : 502).json({ error: `Zahir menolak penghapusan (HTTP ${r.status}): ${pesanZ(r.json) || 'Periksa izin dan status dokumen.'}` });
    for (const k of RINCIAN.keys()) if (k.endsWith('|' + d.id)) RINCIAN.delete(k);
    console.log(`[sample] ${d.id} dihapus oleh ${izin.email || a.user || '-'}`);
    res.json({ id: d.id });
  } catch (e) { balasGalat(res, e); }
});
app.put('/sample/:id', async (req, res) => {
  const ok = await wajibSample(req, res, 'edit'); if (!ok) return; const { a, izin } = ok;
  try {
    const b = req.body || {}, sumber = String(b.sumber || 'adj');
    if (!deptBoleh(izin, b.departemen)) return res.status(403).json({ error: 'Departemen harus salah satu departemen yang diizinkan untuk Anda' });
    const lama = await ambilDokSample(a, izin, req.params.id, sumber);
    if (izin.hpp === false && sumber === 'adj') await isiHargaServer(a, b, lama);
    const payload = payloadSample(b, sumber);
    if (izin.salesman && !(b.proyek && izin.salesman.map(String).includes(String(b.proyek)))) return res.status(403).json({ error: 'Proyek (salesman) harus proyek Anda sendiri' });
    if (a.layanan) { const m = /dicatat oleh\s+(\S+)\s*$/i.exec(String(lama.description || '')); payload.description = tandaiPencatat(payload.description, m ? m[1] : izin.email); }
    delete payload.status;   // ubah isi saja, status dokumen di Zahir tetap
    payload.reason = String(b.alasan || '').trim().slice(0, 200) || 'Koreksi';   // Zahir mewajibkan alasan saat dokumen diubah
    const url = a.url(SUMBER_S[sumber] + '/' + encodeURIComponent(lama.id));
    let r = await zfetch(url, a.headers, 'PUT', payload);
    if (r.status === 405) r = await zfetch(url, a.headers, 'PATCH', payload);
    const doc = r.json?.data && !r.json.id ? r.json.data : r.json;
    if (r.status >= 300) {
      console.warn(`[sample] ubah gagal (HTTP ${r.status}) oleh ${izin.email || a.user || '-'}:`, JSON.stringify(r.json).slice(0, 500));
      return res.status(r.status >= 400 ? (r.status === 401 ? 403 : r.status) : 502).json({ error: `Zahir menolak perubahan (HTTP ${r.status}): ${pesanZ(r.json) || 'tanpa pesan'}` });
    }
    console.log(`[sample] ${lama.number || lama.id} diubah oleh ${izin.email || a.user || '-'}`);
    for (const k of [...RINCIAN.keys()]) if (k.endsWith('|' + lama.id)) RINCIAN.delete(k);   // rincian tersimpan dokumen ini sudah usang
    res.json({ id: doc?.id || lama.id, nomor: doc?.number || lama.number || '', status: statusDok(doc) });
  } catch (e) { balasGalat(res, e); }
});
// Zahir memproses pindah gudang / pemakaian di belakang: POST bisa gagal (400 "... dengan 'id : X' tidak dapat ditemukan",
// atau 425 "sedang diproses") padahal dokumennya tetap terbentuk. Sebelum melapor gagal, cek apakah dokumennya sudah ada.
const jeda = ms => new Promise(r => setTimeout(r, ms));
async function cariTerbentuk(a, ep, r, payload) {
  if (![400, 404, 425, 500, 502, 503, 504].includes(r.status)) return null;
  const pesan = pesanZ(r.json), m = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i.exec(pesan);
  for (let i = 0; i < 6; i++) {
    await jeda(i ? 2000 : 1200);
    try {
      if (m) { const g = await zfetch(a.url(ep + '/' + m[1]), a.headers); const d = g.json?.data && !g.json.id ? g.json.data : g.json; if (g.status < 300 && d && d.id) return d; }
      // cari per nomor hanya bila Zahir tidak menyebut id dan nomornya tidak diganti Zahir (is_set_next_number):
      // nomor yang sudah dipakai dokumen lain akan cocok dengan dokumen LAMA
      else if (r.status === 425 && payload.number && !payload.is_set_next_number) {
        const g = await zfetch(a.url(ep, new URLSearchParams({ search: payload.number, per_page: 20 }).toString()), a.headers);
        const d = g.status < 300 && LAP.listOf(g.json).find(x => x && x.id && String(x.number || '') === payload.number); if (d) return d;
      }
    } catch {}
  }
  return null;
}
// pengguna tanpa izin HPP tidak mengirim harga: server mengisinya (baris lama: harga dokumen; baris baru: unit_cogs produk × konversi satuan)
const deptBoleh = (izin, id) => !izin.departemen || izin.departemen.some(d => d.id && d.id === String(id || ''));
async function isiHargaServer(a, b, lama = null) {
  if (!Array.isArray(b.baris)) return;
  const lamaH = new Map(((lama && lama.line_items) || []).filter(x => x && x.id).map(x => [x.id, x.unit_cost])), detail = new Map();
  for (const x of b.baris) {
    if (x.id && lamaH.has(x.id) && lamaH.get(x.id) != null) { x.harga = Number(lamaH.get(x.id)); continue; }
    if (!UUID.test(String(x.produk || ''))) continue;
    if (!detail.has(x.produk)) { const r = await zfetch(a.url('/api/v2/products/' + x.produk), a.headers); detail.set(x.produk, r.status < 300 ? (r.json?.data && !r.json.id ? r.json.data : r.json) : null); }
    const p = detail.get(x.produk) || {}, hpp = [p.unit_cogs, p.unit_cost].map(Number).find(n => Number.isFinite(n) && n > 0) || 0;
    const k = (p.unit_conversions || []).find(c => c?.unit?.id === x.satuan), konv = Number(k?.conversion_value ?? k?.conversion) || 1, h = Math.round(hpp * konv * 100) / 100;
    x.harga = b.jenis === 'in' ? Math.max(h, 0.01) : h > 0 ? h : undefined;
  }
}
app.post('/sample', async (req, res) => {
  const ok = await wajibSample(req, res); if (!ok) return; const { a, izin } = ok;
  try {
    const b = req.body || {};
    if (!deptBoleh(izin, b.departemen)) return res.status(403).json({ error: 'Departemen harus salah satu departemen yang diizinkan untuk Anda' });
    if (izin.hpp === false && SUMBER_JENIS[b.jenis] === 'adj') await isiHargaServer(a, b);
    const payload = payloadSample(b);
    if (a.layanan) payload.description = tandaiPencatat(payload.description, izin.email);
    // salesman: dokumen sample wajib memakai proyeknya sendiri (supaya tidak mencatat atas nama salesman lain)
    if (izin.salesman && !(b.proyek && izin.salesman.map(String).includes(String(b.proyek)))) return res.status(403).json({ error: 'Proyek (salesman) harus proyek Anda sendiri' });
    const kunci = idOf(a.owner, String(b.kunci || '').slice(0, 64));
    if (b.kunci && SIMPAN_SAMPLE.has(kunci)) return res.json({ ...SIMPAN_SAMPLE.get(kunci), ulang: true });
    // endpoint simpan menurut jenis; khusus penyesuaian: bila server Zahir tidak mengenalnya, coba endpoint "defaults"
    // (hanya bila rute tidak ada: 405, atau 404 tanpa rincian "record not found" — 404 dengan rincian berarti data rujukan tidak ditemukan)
    const sumber = SUMBER_JENIS[b.jenis];
    // form web Zahir selalu mengirim nomor (next_reference_number dari /defaults); tanpa nomor, Zahir bisa menolak dengan HTTP 425
    const nomorOtomatis = !payload.number;
    if (sumber !== 'adj') payload.is_confirm_number_exists = true;   // seperti form web Zahir
    if (sumber !== 'adj' && !payload.number) {
      try { const d = await zfetch(a.url('/api/v2/defaults/' + SUMBER_S[sumber].split('/').pop()), a.headers); const dd = d.json?.data || d.json || {}; const n = dd.next_reference_number || dd.number; if (d.status < 300 && n) payload.number = String(n); } catch {}
    }
    let ep = SUMBER_S[sumber], r = await zfetch(a.url(ep), a.headers, 'POST', payload);
    // 409 "Nomer referensi X sudah digunakan ... kami akan siapkan nomer yang baru": web Zahir mengirim ulang body yang sama + is_set_next_number
    if (sumber !== 'adj' && nomorOtomatis && r.status === 409 && /ref_number_use_autonumber|sudah digunakan/i.test(JSON.stringify(r.json || ''))) {
      console.warn(`[sample] ${ep} nomor ${payload.number} sudah dipakai, pakai nomor berikutnya dari Zahir`);
      payload.is_set_next_number = true;
      r = await zfetch(a.url(ep), a.headers, 'POST', payload);
      if (r.status < 300) { const d = r.json?.data && !r.json.id ? r.json.data : r.json; if (d?.number) payload.number = String(d.number); }
    }
    if (sumber === 'adj' && (r.status === 405 || (r.status === 404 && !r.json?.error?.detail))) {
      const r2 = await zfetch(a.url('/api/v2/defaults/inventory_adjustments'), a.headers, 'POST', payload);
      if (r2.status !== 404 && r2.status !== 405) { r = r2; ep = '/api/v2/defaults/inventory_adjustments'; }
    }
    let doc = r.json?.data && !r.json.id ? r.json.data : r.json;
    if ((r.status >= 300 || !doc || !doc.id) && sumber !== 'adj') {
      const ada = await cariTerbentuk(a, ep, r, payload);
      if (ada) { console.warn(`[sample] ${ep} HTTP ${r.status} tetapi dokumen ${ada.number || ada.id} terbentuk:`, pesanZ(r.json)); doc = ada; r = { status: 200, json: ada }; }
    }
    if (r.status >= 300 || !doc || !doc.id) {
      console.warn(`[sample] gagal (${ep}, HTTP ${r.status}) oleh ${izin.email || a.user || '-'}:`, JSON.stringify(r.json).slice(0, 500));
      const sibuk = sumber !== 'adj' ? ` (nomor ${payload.number || 'otomatis'}). Cek dulu di Zahir apakah dokumennya sudah terbentuk; bila belum, tunggu sebentar lalu simpan lagi.` : '';
      return res.status(r.status >= 400 ? (r.status === 401 ? 403 : r.status) : 502).json({ error: `Zahir menolak (HTTP ${r.status}): ${pesanZ(r.json) || (doc && !doc.id ? 'dokumen tidak dibuat' : 'tanpa pesan')}${sibuk}`, detail: r.json?.error?.detail || undefined });
    }
    const hasil = { id: doc.id, sumber, nomor: doc.number || '', status: statusDok(doc), tanggal: doc.date || payload.date, total_qty: doc.total_quantity ?? payload.line_items.reduce((s, x) => s + x.quantity, 0), endpoint: ep };
    console.log(`[sample] ${AWAL_S[b.jenis]} ${hasil.nomor} dibuat oleh ${izin.email || a.user || '-'}`);
    if (b.kunci) { SIMPAN_SAMPLE.set(kunci, hasil); if (SIMPAN_SAMPLE.size > 500) SIMPAN_SAMPLE.delete(SIMPAN_SAMPLE.keys().next().value); }
    res.json(hasil);
  } catch (e) { balasGalat(res, e); }
});

app.use((err, req, res, next) => { res.status(500).json({ error: err.message || String(err) }); });

// ---- menyalakan server ----
let srv = null;
function dengar(host, lan, onFail) {
  const s2 = app.listen(PORT, host);
  s2.once('listening', () => { srv = s2; HOST = host; LAN_ON = lan; LAN_ERR = ''; module.exports.srv = s2; console.log(`Dynamic Dashboard v${APP_VERSION} berjalan di http://localhost:${PORT}  (${host === '127.0.0.1' ? 'hanya komputer ini' : 'komputer lain di jaringan diizinkan'}, data: ${DATA_DIR})`); });
  s2.once('error', e => { LAN_ERR = e.code === 'EADDRINUSE' ? `Port ${PORT} sudah dipakai program lain.` : 'Gagal mendengar di ' + host + ': ' + e.message; console.error(LAN_ERR); if (onFail) onFail(e); });
  return s2;
}
// ganti alamat dengar tanpa jalan ulang; bila gagal, kembali ke alamat lama supaya aplikasi tidak pernah tanpa listener
function dengarUlang(host, lan) {
  const lama = { host: HOST, lan: LAN_ON }; const prev = srv; if (!prev) return;
  try { prev.closeIdleConnections?.(); } catch {}
  prev.close(() => dengar(host, lan, () => { saveSettings({ ...loadSettings(), lan: lama.lan }); dengar(lama.host, lama.lan); }));
  setTimeout(() => { try { prev.closeAllConnections?.(); } catch {} }, 1500);
}
const bukaBrowser = () => { if (process.platform === 'win32') { try { require('child_process').exec(`start "" "http://localhost:${PORT}"`); } catch {} } };
function mulai() {
  return dengar(HOST, LAN_ON, async e => {
    if (e.code === 'EADDRINUSE' && IS_PKG) {   // Dynamic Dashboard sudah berjalan → cukup buka browser
      try { const r = await fetch(`http://127.0.0.1:${PORT}/version`); const j = await r.json(); if (j && j.version) { bukaBrowser(); process.exit(0); } } catch {}
    }
    if (!IS_DESKTOP) { if (e.code === 'EADDRINUSE') console.error(`Jalankan di port lain, mis.:  set PORT=3511 && DynamicDashboard.exe`); process.exit(1); }
  });
}
if (require.main === module || IS_PKG) {
  const s0 = mulai(); s0.once('listening', () => { if (IS_PKG && process.env.OPEN_BROWSER !== '0') bukaBrowser(); });
}
module.exports = app;
module.exports.mulai = mulai;
module.exports.PORT = PORT;
