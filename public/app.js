/* Dynamic Dashboard — antarmuka. Tanpa framework; sesi disimpan di sessionStorage (hilang saat tab ditutup). */
'use strict';
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n0 = v => Number(v || 0).toLocaleString('id-ID');
const S = { get: k => { try { return JSON.parse(sessionStorage.getItem('zsd.' + k)); } catch { return null; } }, set: (k, v) => { try { sessionStorage.setItem('zsd.' + k, JSON.stringify(v)); } catch {} }, del: k => { try { sessionStorage.removeItem('zsd.' + k); } catch {} } };
const L = { get: k => { try { return localStorage.getItem('zsd.' + k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem('zsd.' + k, v); } catch {} } };
let st = { server: null, token: null, client: '', me: null, coEndpoint: null, companies: [], dataBase: null, slug: '', company: null };

function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2600); }
function ask(msg) { return new Promise(res => { const d = $('#dlgAsk'); $('#askTxt').textContent = msg; d.querySelector('[data-yes]').onclick = () => { d.close(); res(true); }; d.querySelector('[data-no]').onclick = () => { d.close(); res(false); }; d.showModal(); }); }
$$('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());

async function post(url, body) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.error || ('HTTP ' + r.status)); Object.assign(e, { needHttpOk: j.needHttpOk, needHostOk: j.needHostOk, noClient: j.noClient, duplikat: j.duplikat, status: r.status }); throw e; }
  return j;
}
function hdr() { const h = { 'x-zahir-token': st.token, 'x-zahir-base': st.dataBase || st.server }; if (st.client) h['x-zahir-client'] = st.client; if (st.sesi) h['x-zahir-sesi'] = st.sesi; if (st.company?.id) h['x-zahir-company'] = st.company.id; if (st.slug) h['x-zahir-slug'] = st.slug; return h; }
async function api(url, opt = {}) {
  const r = await fetch(url, { ...opt, headers: { ...hdr(), ...(opt.body ? { 'Content-Type': 'application/json' } : {}), ...(opt.headers || {}) } });
  if (r.status === 401) { const j = await r.json().catch(() => ({})); keluar(j.error || 'Sesi berakhir — silakan login lagi'); throw new Error(j.error || 'Sesi berakhir'); }
  if (opt.raw) { if (!r.ok) throw new Error('HTTP ' + r.status); return r; }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.error || ('HTTP ' + r.status)); e.duplikat = j.duplikat; e.status = r.status; throw e; }
  return j;
}

/* ================= LOGIN ================= */
let VER = {};
fetch('/version').then(r => r.json()).then(v => { VER = v; $('#ver').textContent = v.version; $('#verApp').textContent = v.version; if (v.paket) { $('#loginQuit').classList.remove('hide'); $('#btnQuit').classList.remove('hide'); } }).catch(() => {});
// Lokasi server & akses jaringan — hanya tampil bila halaman dibuka di komputer server itu sendiri
async function muatSetelan() {
  try {
    const s = await (await fetch('/setelan')).json(); if (!s.bisaUbah) return;
    $('#srvBox').classList.remove('hide'); $('#srvUrl').textContent = s.url; $('#srvLan').checked = !!s.lan;
    const info = $('#srvLanInfo'); info.classList.toggle('hide', !s.lan); $('#srvLanNote').classList.toggle('hide', !!s.lan);
    if (s.lan) info.innerHTML = (s.lanUrls.length ? 'Buka dari komputer lain: ' + s.lanUrls.map(u => `<code>${esc(u.url)}</code>`).join(' · ') : 'Alamat IP jaringan komputer ini tidak terdeteksi.') + (s.lanError ? `<br><span class="err">${esc(s.lanError)}</span>` : '') + (s.firewall ? '<br>Bila tidak bisa dibuka dari komputer lain, izinkan port ' + s.port + ' di Windows Firewall.' : '');
  } catch {}
}
$('#srvLan').addEventListener('change', async e => {
  try { const r = await fetch('/setelan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lan: e.target.checked }) }); const j = await r.json(); if (!r.ok) throw new Error(j.error || 'Gagal'); toast(e.target.checked ? 'Komputer lain di jaringan sekarang bisa membuka aplikasi ini' : 'Akses dibatasi ke komputer ini saja'); setTimeout(muatSetelan, 1200); }
  catch (er) { e.target.checked = !e.target.checked; toast(er.message); }
});
muatSetelan();
async function tutupAplikasi() { if (!(await ask('Tutup Dynamic Dashboard? Server di komputer ini berhenti; jalankan lagi lewat ikon Dynamic Dashboard.'))) return; try { await fetch('/quit', { method: 'POST' }); } catch {} document.body.innerHTML = '<div style="font-family:sans-serif;padding:48px;text-align:center;color:#555"><h2>Dynamic Dashboard sudah ditutup</h2><p>Tab ini bisa ditutup. Untuk membuka lagi, klik ikon Dynamic Dashboard.</p></div>'; }
$('#btnQuit').onclick = tutupAplikasi; $('#btnQuitLogin').onclick = e => { e.preventDefault(); tutupAplikasi(); };
async function encPassword(pw) {
  const { jwk } = await (await fetch('/auth/pubkey')).json();
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt']);
  const buf = await crypto.subtle.encrypt({ name: 'RSA-OAEP' }, key, new TextEncoder().encode(pw));
  return btoa(String.fromCharCode(...new Uint8Array(buf)));
}
$('#server').value = L.get('server') || '';
$('#fLogin').addEventListener('submit', async e => {
  e.preventDefault(); $('#loginErr').textContent = '';
  const btn = $('#btnLogin'); btn.disabled = true; btn.textContent = 'Masuk…';
  try {
    if (!window.crypto?.subtle) throw new Error('Browser ini tidak bisa mengenkripsi password (halaman dibuka lewat http dari komputer lain). Buka lewat http://localhost atau https.');
    const body = { server: $('#server').value.trim(), username: $('#email').value.trim(), password_enc: await encPassword($('#password').value), client: $('#client').value.trim() || undefined };
    let r;
    for (let i = 0; i < 3; i++) {
      try { r = await post('/auth/login', body); break; }
      catch (er) {
        if (er.needHostOk && !body.allowHost) { if (!(await ask(`Alamat ${body.server} bukan domain Zahir Online. Pastikan ini memang server Zahir perusahaan Anda (mis. on-premise), karena email dan password akan dikirim ke sana.`))) throw new Error('Login dibatalkan.'); body.allowHost = true; continue; }
        if (er.needHttpOk && !body.allowHttp) { if (!(await ask('Alamat server memakai http:// tanpa enkripsi. Email, password, dan token akan lewat jaringan tanpa perlindungan. Tetap lanjutkan?'))) throw new Error('Login dibatalkan — gunakan https://.'); body.allowHttp = true; body.password_enc = await encPassword($('#password').value); continue; }
        if (er.noClient) $('#fClient').classList.remove('hide');
        throw er;
      }
    }
    st.server = r.server; st.token = r.me.access_token; st.me = r.me; st.client = r.client || $('#client').value.trim(); st.sesi = r.sesi || '';
    L.set('server', $('#server').value.trim()); $('#password').value = '';
    S.set('sess', { server: st.server, token: st.token, me: st.me, client: st.client, sesi: st.sesi });
    masuk(); if (location.hash === '#/perusahaan') rute(); else location.hash = '#/perusahaan';
  } catch (er) { $('#loginErr').textContent = er.message; }
  finally { btn.disabled = false; btn.textContent = 'Masuk'; }
});
function keluar(pesan) { S.del('sess'); S.del('co'); S.del('izin'); LOKAL.clear(); CACHE.clear(); LALU.clear(); DATA = null; IZIN = null; AK = null; AK_UBAH = false; st = { sesi: '', server: null, token: null, client: '', me: null, companies: [], dataBase: null, slug: '', company: null }; $('#app').classList.add('hide'); $('#pilihCo').classList.add('hide'); $('#login').classList.remove('hide'); $('#loginErr').textContent = pesan || ''; location.hash = ''; }
$('#btnLogout').onclick = () => keluar(); $('#btnLogoutCo').onclick = () => keluar(); $('#btnBatalCo').onclick = () => { location.hash = '#/' + (TERAKHIR || 'penawaran'); };
// menu profil (kanan atas): akun, perusahaan, Tim & Akses, Pengaturan, Keluar, versi
function profil(buka) { const m = $('#profilMenu'), b = $('#btnProfil'); buka = buka ?? m.classList.contains('hide'); m.classList.toggle('hide', !buka); b.setAttribute('aria-expanded', String(buka)); }
$('#btnProfil').onclick = e => { e.stopPropagation(); profil(); };
$('#profilMenu').addEventListener('click', e => { if (e.target.closest('a,button')) profil(false); });
document.addEventListener('click', e => { if (!e.target.closest('#profilMenu') && !e.target.closest('#btnProfil')) profil(false); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#profilMenu').classList.contains('hide')) { profil(false); $('#btnProfil').focus(); } });

function masuk() {
  $('#login').classList.add('hide');
  const nm = `${st.me?.first_name || ''} ${st.me?.last_name || ''}`.trim() || st.me?.name || st.me?.username || st.me?.email || '';
  $('#whoName').textContent = nm || '—'; $('#whoEmail').textContent = st.me?.email && st.me.email !== nm ? st.me.email : ''; $('#sName').textContent = nm; $('#sEmail').textContent = st.me?.email || '';
  $('#avatar').textContent = (nm.split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0]).join('') || '?').toUpperCase();
  tampilCo();
}
function tampilCo() { $('#whoCo').textContent = st.company?.name || 'Belum memilih perusahaan'; $('#coChip').textContent = st.company ? st.company.name : ''; }

/* ================= PERUSAHAAN ================= */
function pick(obj, keys, depth = 0, seen = new Set()) {
  if (!obj || typeof obj !== 'object' || depth > 4 || seen.has(obj)) return undefined; seen.add(obj);
  for (const k of keys) if (obj[k] != null && typeof obj[k] !== 'object') return obj[k];
  for (const v of Object.values(obj)) { const r = pick(v, keys, depth + 1, seen); if (r !== undefined) return r; }
  return undefined;
}
const findSlug = o => { const v = pick(o, ['slug', 'url', 'api_url', 'base_url', 'host', 'domain', 'subdomain']); return typeof v === 'string' && /^(https?:\/\/)?[\w.-]+\.[a-z]{2,}(:\d+)?/i.test(v) ? v : ''; };
const coName = c => c?.company?.name || c?.name || c?.company_name || '(tanpa nama)';
const coId = c => c?.company?.id || c?.id || c?.company_id;
// endpoint user_companies/{id} butuh id BARIS user_companies (id level atas), bukan company.id; company.id hanya cadangan
const idUserCo = c => [...new Set([c?.raw?.id, c?.raw?.user_company_id, c?.id, c?.raw?.company?.id, c?.raw?.company_id].filter(v => v != null && v !== '').map(String))];
// status mengikuti MEMBERSHIP seperti halaman Pilih Perusahaan di Zahir ERP; perusahaan non-aktif tidak ditampilkan
function normStatus(v) { const k = String(v ?? '').toLowerCase().replace(/[^a-z]/g, ''); if (!k) return ''; if (/inactive|notactive|nonactive|nonaktif|tidakaktif|disabled|suspend|deactiv/.test(k)) return 'INACTIVE'; if (k.includes('postsubscri')) return 'Post Subscribe'; if (k.includes('subscri') || k.includes('active')) return 'Active'; if (k.includes('trial')) return 'Trial'; if (k.includes('expire')) return 'Expired'; return String(v); }
const badge = s => s ? `<span class="badge ${s === 'Active' ? 'active' : s === 'Trial' ? 'trial' : /Expired|Post/.test(s) ? 'expired' : ''}">${esc(s)}</span>` : '';
const tglPendek = v => { if (!v) return ''; const d = new Date(v); return isNaN(d) ? esc(v) : d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }); };
let coSel = -1;
async function muatPerusahaan() {
  $('#coBody').innerHTML = '<tr><td colspan="5" class="muted">Mengambil daftar perusahaan…</td></tr>'; $('#coErr').textContent = ''; $('#coCnt').textContent = '—';
  try {
    const r = await post('/auth/companies', { server: st.server, token: st.token, client: st.client });
    st.coEndpoint = r.endpoint;
    st.companies = (r.results || []).map(c => ({ raw: c, id: coId(c), name: coName(c), slug: findSlug(c),
      version: pick(c, ['version', 'product_version', 'app_version', 'api_version']) ?? '', edition: pick(c, ['edition', 'product_type', 'product', 'package', 'variant_name']) ?? '',
      expired: pick(c.membership || c.company?.membership || {}, ['expired_at', 'expired_date', 'expiry_date', 'expire_at', 'end_date']) ?? pick(c, ['expired_at', 'expired_date', 'expiry_date', 'expire_at', 'end_date']) ?? '',
      status: normStatus(c.membership?.status ?? c.company?.membership?.status ?? pick(c, ['membership_status', 'status'])) }))
      .map(c => { const d = c.expired ? new Date(c.expired) : null; if (d && !isNaN(d) && d < new Date(new Date().toDateString()) && c.status !== 'INACTIVE') c.status = 'Expired'; return c; })
      .filter(c => c.status !== 'INACTIVE').sort((a, b) => a.name.localeCompare(b.name, 'id', { sensitivity: 'base' }));
    if (!st.companies.length) { $('#coBody').innerHTML = '<tr><td colspan="5" class="muted">Tidak ada data perusahaan untuk akun ini di server ini. Bila ini server satu database (on-premise), buka "Alamat database manual" di bawah.</td></tr>'; if ((r.notes || []).length) $('#coErr').textContent = 'Daftar perusahaan tidak bisa diambil (' + r.notes.join('; ') + ').'; $('.co-adv').open = true; $('#coCnt').textContent = '0 Perusahaan'; return; }
    gambarCo($('#coQ').value); $('#coQ').focus();
  } catch (e) { $('#coBody').innerHTML = ''; $('#coErr').textContent = e.message; }
}
function gambarCo(q) {
  q = (q || '').trim().toLowerCase();
  const items = st.companies.map((c, i) => ({ c, i })).filter(({ c }) => !q || (c.name + ' ' + c.slug).toLowerCase().includes(q));
  $('#coCnt').textContent = `${items.length} Perusahaan` + (q ? ` (dari ${st.companies.length})` : '');
  $('#coBody').innerHTML = items.length ? items.map(({ c, i }) => `<tr class="r${i === coSel ? ' sel' : ''}" data-i="${i}" tabindex="-1"><td><div class="nm">${esc(c.name)}</div><div class="sl">${esc(c.slug || c.id || '')}</div></td><td>${esc(c.version)}</td><td>${esc(String(c.edition).toUpperCase())}</td><td>${tglPendek(c.expired)}</td><td>${badge(c.status)}</td></tr>`).join('')
    : '<tr><td colspan="5" class="muted">Tidak ada perusahaan yang cocok.</td></tr>';
  $$('#coBody tr.r').forEach(tr => { tr.onclick = () => { coSel = +tr.dataset.i; $$('#coBody tr.r').forEach(x => x.classList.toggle('sel', x === tr)); }; tr.ondblclick = () => bukaPerusahaan(st.companies[+tr.dataset.i]); });
}
$('#coQ').addEventListener('input', e => { coSel = -1; gambarCo(e.target.value); });
$('#coQ').addEventListener('keydown', e => {
  const vis = $$('#coBody tr.r'); if (!vis.length) return; let idx = vis.findIndex(x => +x.dataset.i === coSel);
  if (e.key === 'ArrowDown') { e.preventDefault(); idx = Math.min(vis.length - 1, idx + 1); vis[idx].click(); vis[idx].scrollIntoView({ block: 'nearest' }); }
  if (e.key === 'ArrowUp') { e.preventDefault(); idx = Math.max(0, idx - 1); vis[idx].click(); vis[idx].scrollIntoView({ block: 'nearest' }); }
  if (e.key === 'Enter') { e.preventDefault(); if (idx < 0 && vis.length === 1) idx = 0; if (idx >= 0) bukaPerusahaan(st.companies[+vis[idx].dataset.i]); }
});
$('#btnReload').onclick = () => muatPerusahaan();
async function bukaPerusahaan(c) {
  $('#coErr').textContent = 'Membuka ' + c.name + '…';
  let detail = c.raw;
  try {
    const r = await fetch('/auth/company', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(st.sesi ? { 'x-zahir-sesi': st.sesi } : {}) }, body: JSON.stringify({ server: st.server, token: st.token, client: st.client, id: c.id, ids: idUserCo(c), endpoint: st.coEndpoint }) });
    if (r.ok) { detail = await r.json(); st.sesi = r.headers.get('x-zahir-sesi') || st.sesi; }
  } catch {}
  if (detail?.access_token) st.token = detail.access_token;
  st.slug = (findSlug(detail) || c.slug || '').replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  const nmDetail = coName(detail); st.company = { id: c.id, name: nmDetail !== '(tanpa nama)' ? nmDetail : c.name };   // detail user_companies bisa tanpa nama perusahaan st.dataBase = st.server;
  await pakaiDatabase();
}
$('#btnSingleDb').onclick = async e => { e.preventDefault(); let h = ''; try { h = new URL(st.server).hostname; } catch {} st.company = { id: null, name: h }; st.slug = h; st.dataBase = st.server; await pakaiDatabase(); };
$('#btnManualDb').onclick = async () => { const v = $('#manualDb').value.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, ''); if (!v) return; st.company = { id: null, name: v }; st.slug = v; st.dataBase = st.server; await pakaiDatabase(); };
async function cekSesi() { const r = await fetch('/sesi', { headers: hdr() }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status); }
async function pakaiDatabase() {
  try { await cekSesi(); }
  catch (e) {
    let ok = false;
    if (st.slug && /\./.test(st.slug)) { st.dataBase = 'https://' + st.slug; try { await cekSesi(); ok = true; } catch {} }
    if (!ok) { st.dataBase = st.server; $('#coErr').textContent = 'Tidak bisa membuka database ini: ' + e.message; return; }
  }
  $('#coErr').textContent = '';
  S.set('sess', { server: st.server, token: st.token, me: st.me, client: st.client, sesi: st.sesi });
  S.set('co', { dataBase: st.dataBase, slug: st.slug, company: st.company });
  tampilCo(); toast('Perusahaan aktif: ' + st.company.name); CACHE.clear(); LALU.clear(); IZIN = null; AK = null; AK_UBAH = false; muatSet(); if (location.hash === '#/penawaran') rute(); else location.hash = '#/penawaran';
}

/* ================= IZIN ================= */
let IZIN = null, IZIN_AT = 0;
const akunKini = () => st.me?.email || st.me?.username || st.me?.name || '';
async function muatIzin() { const i = await api('/akses/saya'); IZIN_AT = Date.now(); const beda = !!IZIN && JSON.stringify(IZIN) !== JSON.stringify(i); IZIN = i; S.set('izin', { u: akunKini(), i }); pakaiIzin(); return beda; }
document.querySelectorAll('.tn-menu a').forEach(el => { if (!el.title) el.title = el.textContent.trim(); });   // nama menu saat hanya ikon yang tampil
function pakaiIzin() {
  $$('[data-nav]').forEach(a => { const n = a.dataset.nav; if (n === 'akses') a.classList.toggle('hide', !!IZIN && IZIN.aktif && !IZIN.admin); else if (n !== 'pengaturan' && n !== 'perusahaan') a.classList.toggle('hide', !!IZIN && !bolehMenu(n)); });
  document.body.classList.toggle('tanpa-ekspor', !IZIN || !IZIN.ekspor);
  for (const [id, j] of [['#btnCsv', 'csv'], ['#btnXlsx', 'excel'], ['#btnPdf', 'pdf'], ['#btnCetak', 'cetak'], ['#btnCsvDrill', 'csv'], ['#btnXlsxDrill', 'excel']]) { const b = $(id); if (b) b.classList.toggle('hide', !!IZIN && !(IZIN.ekspor && (!Array.isArray(IZIN.eksporJenis) || IZIN.eksporJenis.includes(j)))); }
  document.body.classList.toggle('tanpa-hpp', !!IZIN && IZIN.hpp === false);
  if (typeof aturAksiSample === 'function') aturAksiSample();   // kartu input sample bergantung pada izin
}
// izin berubah/dicabut: buang semua data tersimpan lalu bangun ulang tampilan
// filter area: boleh lebih dari satu (seperti filter Excel). AREA_PILIH null = semua area
let AREA_PILIH = null;
const opsiArea = () => [...$('#fArea').options].filter(o => o.value).map(o => [o.value, o.textContent]);
function resetData() { CACHE.clear(); LALU.clear(); DATA = null; for (const s of ['#fSales', '#fArea', '#fGudang']) $(s).value = ''; AREA_PILIH = null; labelAreaBtn(); $('#kpis').innerHTML = ''; $('#charts').innerHTML = ''; $('#dBody').innerHTML = ''; $('#dHead').innerHTML = ''; $('#dFoot').innerHTML = ''; $$('dialog').forEach(d => d.open && d.close()); }
async function periksaIzin() {
  if (!st.token || !IZIN || !IZIN.aktif || Date.now() - IZIN_AT < 60000) return;
  IZIN_AT = Date.now();
  try { if (await muatIzin()) { resetData(); rute(); } }
  catch (e) { if (e.status === 403) { resetData(); IZIN = null; rute(); } }
}

/* ================= DASBOR ================= */
const num = v => Number(v) || 0;
const formatDigit = new Map();
function desimal(v, jenis, awal, digit = SET?.digit?.[jenis]) {
  const tetap = Number.isInteger(digit) && digit >= 0 && digit <= 6;
  const key = tetap ? digit : 'auto' + awal;
  if (!formatDigit.has(key)) formatDigit.set(key, new Intl.NumberFormat('id-ID', {
    minimumFractionDigits: tetap ? digit : 0, maximumFractionDigits: tetap ? digit : awal
  }));
  return formatDigit.get(key).format(num(v));
}
const persenAngka = v => desimal(v, 'persen', 1);
const rp = v => 'Rp ' + desimal(v, 'uang', 0);
function rpS(v) { v = num(v); const a = Math.abs(v), s = v < 0 ? '-' : ''; const f = (x, u) => s + 'Rp ' + desimal(x, 'uang', x < 10 ? 2 : 1) + ' ' + u;
  if (a >= 1e12) return f(a / 1e12, 'T'); if (a >= 1e9) return f(a / 1e9, 'M'); if (a >= 1e6) return f(a / 1e6, 'jt'); if (a >= 1e3) return f(a / 1e3, 'rb'); return s + 'Rp ' + desimal(a, 'uang', 0); }
const qf = v => desimal(v, 'qty', 2);
const pc = (a, b) => b ? persenAngka((a / b * 100)) + '%' : '—';
const BLN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const tgl = s => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? `${+m[3]} ${BLN[+m[2] - 1]} ${m[1]}` : (s || ''); };
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const TANPA = '(tanpa)';

// ---- pengaturan per perusahaan (browser ini) ----
const SET_AWAL = { area: 'Area' };
let SET = null, TERAKHIR = '';
const coKey = () => String(st.company?.id ?? st.slug ?? 'x');
function muatSet() { try { SET = { ...SET_AWAL, ...JSON.parse(L.get('set.' + coKey()) || '{}') }; } catch { SET = { ...SET_AWAL }; } $('#fAreaLbl').textContent = labelArea(); $('#fArea').options[0].textContent = 'Semua ' + labelArea().toLowerCase(); labelAreaBtn(); }
const labelArea = () => (SET && SET.area) || 'Area';
function isiDigit() {
  for (const el of $$('[data-digit]')) {
    const jenis = el.dataset.digit;
    const pilihan = SET.digit?.[jenis];
    el.innerHTML = '<option value="">Otomatis</option>' + Array.from({ length: 7 }, (_, i) => `<option value="${i}">${i} digit</option>`).join('');
    el.value = Number.isInteger(pilihan) && pilihan >= 0 && pilihan <= 6 ? String(pilihan) : '';
    el.onchange = () => {
      const n = el.value === '' ? null : Number(el.value);
      const contoh = desimal(jenis === 'persen' ? 12.345678 : 1234.567891, jenis, { qty: 2, uang: 0, persen: 1 }[jenis], n);
      el.nextElementSibling.textContent = 'Contoh ' + (jenis === 'uang' ? 'Rp ' : '') + contoh + (jenis === 'persen' ? '%' : '');
    };
    el.onchange();
  }
}
const bacaDigit = () => Object.fromEntries($$('[data-digit]').map(el => [el.dataset.digit, el.value === '' ? null : Number(el.value)]));
$('#btnSimpanSet').onclick = () => { L.set('set.' + coKey(), JSON.stringify({ digit: bacaDigit(), area: $('#sArea').value.trim() || SET_AWAL.area })); muatSet(); toast('Pengaturan disimpan'); };
// cek respons laporan API: kolom mana yang terbaca + contoh data mentah (untuk menyesuaikan bila format laporan Zahir berbeda)
async function cekLaporan(jenis) {
  const { dari, sampai } = periode(); const el = $('#cekHasil'); el.textContent = 'Mengambil…';
  try {
    const j = await api(`/laporan/${jenis}?dari=${dari}&sampai=${sampai}&cek=1`);
    const kosong = ['tanggal', 'nomor', 'nama_pelanggan', 'nama_salesman', 'nama_area', 'kode_produk', 'nama_produk', 'qty', 'nilai', 'gudang_asal', 'gudang_tujuan'].filter(f => !j.peta[f]);
    el.textContent = `Periode ${dari} s/d ${sampai} · ${j.mentah} catatan mentah → ${j.rows.length} baris · period=${j.period ?? '(tanpa)'}${j.rincian ? `\nRincian per dokumen: perlu ${j.rincian.perlu}, terambil ${j.rincian.terambil}, belum ${j.rincian.kurang}${j.rincian.galat ? ' (' + j.rincian.galat + ')' : ''}` : ''}\n\nKolom terbaca:\n` + Object.entries(j.peta).map(([k, v]) => `  ${k.padEnd(16)} ← ${v}`).join('\n') + (kosong.length ? `\n\nTidak ditemukan: ${kosong.join(', ')}` : '') + '\n\nContoh respons Zahir:\n' + JSON.stringify(j.contoh || [], null, 2);
  } catch (e) { el.textContent = 'Gagal: ' + e.message; }
}
$('#btnCekPen').onclick = () => cekLaporan('penawaran'); $('#btnCekJual').onclick = () => cekLaporan('penjualan'); $('#btnCekPin').onclick = () => cekLaporan('pindah');

function banner(html) { const b = $('#banner'); b.innerHTML = html; b.classList.toggle('hide', !html); }

// ---- periode & pengambilan data ----
function periode(h = HAL) {
  const t = new Date(), y = t.getFullYear(), m = t.getMonth(), v = h && h.tanpaFilter ? '12bulan' : $('#fPeriode').value;   // menu tanpa filter: 12 bulan terakhir
  if (v === 'bulan') return { dari: ymd(new Date(y, m, 1)), sampai: ymd(new Date(y, m + 1, 0)) };
  if (v === 'bulanlalu') return { dari: ymd(new Date(y, m - 1, 1)), sampai: ymd(new Date(y, m, 0)) };
  if (v === '3bulan') return { dari: ymd(new Date(y, m - 2, 1)), sampai: ymd(new Date(y, m + 1, 0)) };
  if (v === '12bulan') return { dari: ymd(new Date(y, m - 11, 1)), sampai: ymd(new Date(y, m + 1, 0)) };
  if (v === 'tahunlalu') return { dari: `${y - 1}-01-01`, sampai: `${y - 1}-12-31` };
  if (v === 'kustom') { const a = $('#fDari').value, b = $('#fSampai').value; if (a && b && a <= b) return { dari: a, sampai: b }; }
  return { dari: `${y}-01-01`, sampai: `${y}-12-31` };
}
// ---- perbandingan periode ----
// Periode yang masih berjalan dibandingkan sampai tanggal yang setara (mis. 1 Jan–hari ini vs 1 Jan–tanggal sama tahun lalu).
let BANDING = L.get('banding') === '1';
const LALU = new Map();   // data pembanding per menu+periode, supaya pindah menu lalu kembali tidak mengambil ulang
const UMUR_LALU = 5 * 60 * 1000;   // data pembanding jarang berubah, jadi tidak diambil ulang di tiap putaran auto refresh
const dariYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const akhirBulan = d => new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
const geserHari = (s, n) => { const d = dariYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
// geser n bulan; tanggal yang tidak ada di bulan tujuan dijepit ke akhir bulan. ujung=true: akhir bulan tetap menjadi akhir bulan
function geserBulan(s, n, ujung) {
  const d = dariYmd(s), t = new Date(d.getFullYear(), d.getMonth() + n, 1), maks = akhirBulan(t);
  t.setDate(ujung && d.getDate() === akhirBulan(d) ? maks : Math.min(d.getDate(), maks)); return ymd(t);
}
// mode pembanding (diingat di browser): auto = periode sebelumnya yang setara, th:YYYY = tanggal yang sama di tahun YYYY
// (year on year), kustom = rentang pilihan sendiri
let BAND = L.get('band') || 'auto';
const tahunDari = () => +periode().dari.slice(0, 4);
// pilihan pembanding mengikuti jenis periode: periode bulan → dibandingkan dengan bulan; selain itu dengan tahun
function isiBand() {
  const y = tahunDari(), s = $('#fBand'), th = [1, 2, 3, 4, 5].map(n => y - n), v = $('#fPeriode').value;
  if (BAND.startsWith('th:') && !th.includes(+BAND.slice(3))) th.push(+BAND.slice(3));
  const bulanan = v === 'bulan' || v === 'bulanlalu', d0 = periode().dari, namaBl = n => { const t = geserBulan(d0, -n); return BLN[+t.slice(5, 7) - 1] + ' ' + t.slice(0, 4); };
  s.innerHTML = bulanan
    ? `<option value="auto">vs bulan sebelumnya (${namaBl(1)})</option><option value="bl:12">vs ${namaBl(12)} (bulan sama tahun lalu)</option>` + [2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(n => `<option value="bl:${n}">vs ${namaBl(n)}</option>`).join('') + '<option value="kustom">vs rentang pilihan…</option>'
    : `<option value="auto">vs periode sebelumnya</option>` + th.filter(t => t < y).sort((a, b) => b - a).map((t, i) => `<option value="th:${t}">vs ${t}${t === y - 1 ? ' (tahun lalu · YoY)' : ''}</option>`).join('') + '<option value="kustom">vs rentang pilihan…</option>';
  s.value = [...s.options].some(o => o.value === BAND) ? BAND : 'auto';
  const tampak = BANDING && !(HAL && HAL.tanpaFilter);
  $('#fBandW').classList.toggle('hide', !tampak); $('#fBandKustom').classList.toggle('hide', !tampak || s.value !== 'kustom');
}
function pembanding() {
  const { dari, sampai } = periode(), v = $('#fPeriode').value, hariIni = ymd(new Date());
  if (dari > hariIni) return null;
  const akhir = sampai < hariIni ? sampai : hariIni;
  const BAND = $('#fBand').value || 'auto';   // pilihan yang berlaku untuk jenis periode ini (lihat isiBand)
  if (BAND.startsWith('bl:')) { const n = +BAND.slice(3); if (n > 0) return { akhir, dari: geserBulan(dari, -n), sampai: geserBulan(akhir, -n, true), maju: t => geserBulan(t, n) }; }
  if (BAND.startsWith('th:')) {   // year on year: tanggal yang sama, n tahun sebelumnya
    const n = (+dari.slice(0, 4) - +BAND.slice(3)) * 12;
    if (n > 0) return { akhir, dari: geserBulan(dari, -n), sampai: geserBulan(akhir, -n, true), maju: t => geserBulan(t, n) };
  }
  if (BAND === 'kustom') {   // rentang bebas: sumbu grafik digeser sesuai jarak tanggal awal
    const a = $('#fBDari').value, b = $('#fBSampai').value;
    if (a && b && a <= b) { const n = Math.round((dariYmd(dari) - dariYmd(a)) / 864e5); return { akhir, dari: a, sampai: b, maju: t => geserHari(t, n) }; }
  }
  let bulan = { bulan: 1, bulanlalu: 1, '3bulan': 3, '12bulan': 12, tahun: 12, tahunlalu: 12 }[v];
  if (v === 'kustom') {
    const a = dariYmd(dari), b = dariYmd(sampai);
    if (a.getDate() === 1 && b.getDate() === akhirBulan(b)) bulan = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth() + 1;
  }
  if (bulan) return { akhir, dari: geserBulan(dari, -bulan), sampai: geserBulan(akhir, -bulan, true), maju: t => geserBulan(t, bulan) };
  // rentang bebas: dibandingkan dengan rentang sama panjang tepat sebelumnya
  const n = Math.round((dariYmd(sampai) - dariYmd(dari)) / 864e5) + 1;
  return { akhir, dari: geserHari(dari, -n), sampai: geserHari(akhir, -n), maju: t => geserHari(t, n) };
}
const kunciLalu = (h, p) => [coKey(), h.cq, p.dari, p.sampai].join('|');
// data pembanding yang cocok dengan halaman + periode yang sedang tampil
let SEBAGIAN = false;   // true selama baru sebagian bulan yang masuk
function dataLalu() { const p = !SEBAGIAN && BANDING && HAL && pembanding(), d = p && LALU.get(kunciLalu(HAL, p)); return d ? { ...d, p } : null; }
// ambil data pembanding bila belum ada / sudah lama; mengembalikan true bila tampilan perlu digambar ulang
async function muatLalu(h) {
  if (h.tanpaFilter) return false;   // menu tanpa filter tidak memakai perbandingan periode
  const p = BANDING && pembanding(); if (!p) return false;
  const key = kunciLalu(h, p), lama = LALU.get(key) || null;
  if (lama && Date.now() - lama.at < UMUR_LALU) return false;
  try {
    const j = await ambilLap(h.cq.slice(4), p.dari, p.sampai);
    const rows = (h.pilih ? j[h.pilih] : j.rows) || [], sidik = JSON.stringify(rows);
    LALU.set(key, { key, rows, sidik, at: Date.now() }); if (LALU.size > 40) LALU.delete(LALU.keys().next().value);
    return !lama || lama.sidik !== sidik;
  } catch (e) {
    const ulang = Date.now() - UMUR_LALU + 30000;   // coba lagi 30 detik kemudian
    if (lama && !lama.gagal) { lama.at = ulang; return false; }
    LALU.set(key, { key, rows: [], gagal: e.message, at: ulang }); return !lama;
  }
}
let WAKTU_MUAT = 0;   // lama pemuatan terakhir (ms), ditampilkan di bawah filter agar kelambatan mudah dilaporkan
function infoPeriode() {
  const { dari, sampai } = periode(); let t = `${tgl(dari)} – ${tgl(sampai)}`;
  if (BANDING) {
    const p = pembanding(), d = dataLalu();
    if (!p) t += ' · periode belum berjalan, tidak ada pembanding';
    else t += ` · dibandingkan: ${tgl(dari)} – ${tgl(p.akhir)} vs ${tgl(p.dari)} – ${tgl(p.sampai)}` + (!d ? ' (mengambil…)' : d.gagal ? ` (pembanding gagal diambil: ${d.gagal})` : '');
  }
  if (WAKTU_MUAT && !MEMUAT) t += ` · dimuat dalam ${(WAKTU_MUAT / 1000).toLocaleString('id-ID', { maximumFractionDigits: 1 })} dtk`;
  $('#fInfo').textContent = t;
}
// persen naik/turun. poin=true untuk nilai yang sudah berupa persen (selisih dalam poin)
function delta(kini, lalu, poin) {
  const f = v => persenAngka(Math.abs(v));
  if (kini == null || lalu == null || (!poin && !lalu && kini)) return { cls: 'tetap', teks: '— tanpa pembanding' };
  const s = poin ? kini - lalu : lalu ? (kini - lalu) / Math.abs(lalu) * 100 : 0;
  if (Math.abs(s) < 0.05) return { cls: 'tetap', teks: '● tetap' };
  return { cls: s > 0 ? 'naik' : 'turun', teks: `${s > 0 ? '▲ naik' : '▼ turun'} ${f(s)}${poin ? ' poin' : '%'}` };
}
// pembuat baris perbandingan untuk kartu: hitung(rows) dijalankan pada periode ini (dipotong sampai tanggal setara) dan periode pembanding
function banding(rows, opsiSaring) {
  const d = dataLalu(); if (!d || d.gagal) return () => '';
  const kini = rows.filter(r => r.tanggal <= d.p.akhir), lalu = saring(d.rows, opsiSaring);
  return (hitung, fmt, poin) => { const a = hitung(kini), b = hitung(lalu), x = delta(a, b, poin);
    return `<div class="dl" title="${esc(`Periode ini: ${a == null ? '—' : fmt(a)} · pembanding: ${b == null ? '—' : fmt(b)}`)}"><em class="delta ${x.cls}">${esc(x.teks)}</em> dari ${esc(b == null ? '—' : fmt(b))}</div>`; };
}
const jumlah = k => rr => rr.reduce((s, r) => s + num(r[k]), 0);
const banyak = f => rr => new Set(rr.map(f)).size;

const CACHE = new Map(), WAKTU_PENUH = new Map();   // kapan seluruh periode terakhir diambil
// ---- pemuatan bertahap: satu permintaan per bulan (tetap berurutan), hasil sementara bisa langsung ditampilkan ----
// urutan ambil: bulan berjalan lalu mundur; bulan yang belum terjadi paling akhir
function urutanBulan(dari, sampai, hariIni = ymd(new Date())) {
  const semua = []; let [y, m] = dari.split('-').map(Number);
  for (;;) {
    const mm = String(m).padStart(2, '0'), a = `${y}-${mm}-01`, b = `${y}-${mm}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;
    if (a > sampai) break;
    semua.push({ dari: a < dari ? dari : a, sampai: b > sampai ? sampai : b });
    if (++m > 12) { m = 1; y++; }
  }
  return [...semua.filter(x => x.dari <= hariIni).reverse(), ...semua.filter(x => x.dari > hariIni)];
}
// gabungan selalu disusun urut waktu, apa pun urutan pengambilannya
function satukan(bagian) {
  const urut = [...bagian].sort((a, b) => a.r.dari.localeCompare(b.r.dari)).map(x => x.j);
  const out = { ...urut[0], rows: urut.flatMap(j => j.rows || []) };
  if (urut.some(j => j.baris)) out.baris = urut.flatMap(j => j.baris || []);
  const pr = [...new Set(urut.flatMap(j => j.peringatan || []))]; if (pr.length) out.peringatan = pr;
  return out;
}
// 'analitik' bukan laporan Zahir: gabungan penawaran (per dokumen) dan penjualan (per baris), diambil berurutan
async function ambilLap(jenis, dari, sampai, { cepat = false, segar = false, pakai } = {}) {
  const url = (j, c) => `/laporan/${j}?dari=${dari}&sampai=${sampai}${c ? '&cepat=1' : ''}${segar ? '&segar=1' : ''}`;
  if (jenis !== 'analitik') return api(url(jenis, cepat));
  // penjualan tidak punya tahap cepat; hasilnya dipakai ulang antar tahap lewat 'pakai'
  // penjualan yang sudah diambil untuk rentang yang MENCAKUP rentang ini dipakai ulang (disaring tanggalnya), tidak diambil lagi
  const dalam = x => x.tanggal >= dari && x.tanggal <= sampai, lama = !segar && pakai && [...pakai.values()].find(p => p.dari <= dari && p.sampai >= sampai);
  const pen = await api(url('penawaran', cepat)), jual = lama ? { ...lama.j, rows: (lama.j.rows || []).filter(dalam), baris: (lama.j.baris || []).filter(dalam) } : await api(url('penjualan'));
  if (pakai && !lama) pakai.set(dari + '|' + sampai, { dari, sampai, j: jual });
  const tandai = (rr, s) => (rr || []).map(r => ({ ...r, sumber: s, transaction_id: r.transaction_id ? s + ':' + r.transaction_id : '' }));
  return { rows: [...tandai(pen.rows, 'pen'), ...tandai(jual.baris, 'jual')] };
}
// cepat=true (hanya untuk laporan yang butuh rincian per dokumen): tahap 1 mengambil DAFTAR dokumen semua bulan lebih dulu, sehingga angka utama
// tampil jauh lebih cepat; tahap 2 melengkapi rincian (qty) bulan demi bulan, bulan berjalan dulu. Hasil akhirnya sama dengan pengambilan biasa.
// Permintaan ke Zahir tetap berurutan. Bulan pertama selalu mengambil daftar terbaru; bulan berikutnya boleh memakai simpanan server.
// kelompokkan bulan (urutan bulan berjalan dulu) menjadi potongan n bulan berurutan → lebih sedikit permintaan, tetap bertahap
function potongBulan(daftar, n) {
  const urutWaktu = [...daftar].sort((a, b) => a.dari.localeCompare(b.dari)), kelompok = [];
  for (let i = urutWaktu.length; i > 0; i -= n) { const g = urutWaktu.slice(Math.max(0, i - n), i); kelompok.push({ dari: g[0].dari, sampai: g[g.length - 1].sampai }); }
  return kelompok;   // potongan terbaru lebih dulu
}
async function ambilBertahap(jenis, dari, sampai, { kemajuan, batal, cepat = false } = {}) {
  if (jenis === 'harga') { if (kemajuan) kemajuan({ rows: [] }, 0, 1, 'bulan'); return ambilLap(jenis, dari, sampai, { segar: true }); }   // daftar harga tidak bergantung periode
  if (jenis === 'pembelian') { if (kemajuan) kemajuan({ rows: [], baris: [] }, 0, 1, 'bulan'); return ambilLap(jenis, dari, sampai, { segar: true }); }   // laporan Produk Dibeli tanpa tanggal per baris: seluruh periode sekaligus
  const daftar = urutanBulan(dari, sampai), pakai = new Map(); let awal = [], segar = true;
  const cek = () => { if (batal && batal()) throw new Error('Pengambilan dibatalkan'); };
  // tahap 1 (cepat): daftar dokumen SELURUH periode dalam SATU permintaan → angka utama langsung tampil
  if (cepat) { cek(); awal = [{ r: { dari, sampai }, j: await ambilLap(jenis, dari, sampai, { cepat: true, segar: true, pakai }) }]; segar = false; if (kemajuan) kemajuan(satukan(awal), 1, 1, 'daftar'); }
  // tahap 2: per 3 bulan (bulan berjalan dulu); rincian di server diambil paralel terbatas
  const potongan = potongBulan(daftar, cepat ? 3 : 2), bagian = [];
  for (const r of potongan) {
    cek(); bagian.push({ r, j: await ambilLap(jenis, r.dari, r.sampai, { segar, pakai }) }); segar = false;
    if (kemajuan && bagian.length < potongan.length) {
      // gabungkan potongan yang sudah lengkap dengan data tahap 1 untuk bulan yang belum (supaya angka tidak turun naik)
      const sudah = bagian.map(b => b.r), sisaAwal = cepat ? [{ r: { dari: '0', sampai: '0' }, j: { ...awal[0].j, rows: (awal[0].j.rows || []).filter(x => !sudah.some(s => x.tanggal >= s.dari && x.tanggal <= s.sampai)), baris: awal[0].j.baris && awal[0].j.baris.filter(x => !sudah.some(s => x.tanggal >= s.dari && x.tanggal <= s.sampai)) } }] : [];
      kemajuan(satukan([...bagian, ...sisaAwal]), bagian.length, potongan.length, cepat ? 'rincian' : 'bulan');
    }
  }
  return satukan(bagian);
}
// ---- data terakhir disimpan di browser (IndexedDB): saat dibuka / di-refresh angka LANGSUNG tampil, lalu diperbarui diam-diam ----
// Kunci memuat akun, izin, perusahaan, halaman & periode, jadi data orang/izin/perusahaan lain tidak pernah tertukar. Dihapus saat Keluar.
const LOKAL = (() => {
  let db = null;
  const buka = () => db || (db = new Promise((ok, gagal) => { try { const r = indexedDB.open('dynamic-dashboard', 1); r.onupgradeneeded = () => r.result.createObjectStore('lap'); r.onsuccess = () => ok(r.result); r.onerror = () => gagal(r.error); } catch (e) { gagal(e); } }));
  const tx = async (mode, fn) => { const d = await buka(); return new Promise((ok, gagal) => { const t = d.transaction('lap', mode), q = fn(t.objectStore('lap')); t.oncomplete = () => ok(q && q.result); t.onerror = () => gagal(t.error); }); };
  return {
    get: k => tx('readonly', o => o.get(k)).catch(() => null),
    set: (k, v) => tx('readwrite', o => o.put(v, k)).catch(() => {}),
    clear: () => tx('readwrite', o => o.clear()).catch(() => {}),
  };
})();
const UMUR_LOKAL = 7 * 864e5;
const kunciLokal = h => [st.me?.email || st.me?.username || st.me?.name || '', JSON.stringify(IZIN || {}), kunciData(h.cq)].join('|');
const jamPendek = t => new Date(t).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const PENDENGAR = new Map();
const halamanDari = name => (HAL && HAL.cq === name ? HAL : Object.values(PAGES).find(x => x.cq === name)) || HAL;
const kunciData = name => { const { dari, sampai } = periode(halamanDari(name)); return [coKey(), name, dari, sampai].join('|'); };
const SELESAI = new Set();   // kunci CACHE yang datanya sudah lengkap
function ambil(name, kemajuan) {
  const { dari, sampai } = periode(halamanDari(name)), key = kunciData(name);
  PENDENGAR.set(key, kemajuan);
  if (!CACHE.has(key)) {
    WAKTU_PENUH.set(key, Date.now());
    // berhenti bila keluar atau periode/perusahaan berubah; pindah menu TIDAK membatalkan (data tetap dimuat di latar belakang)
    const batal = () => !st.token || kunciData(name) !== key;
    CACHE.set(key, ambilBertahap(name.slice(4), dari, sampai, { batal, cepat: /^(penawaran|analitik)$/.test(name.slice(4)), kemajuan: (...x) => { const fn = PENDENGAR.get(key); if (fn) fn(...x); } })
      .then(j => { SELESAI.add(key); return j; }).catch(e => { CACHE.delete(key); throw e; }));
  }
  return CACHE.get(key);
}

// ---- komponen ----
// kartu KPI: ikon + nilai + keterangan; o.spark = deret per bulan/hari (garis kecil), o.hero = kartu utama yang lebih lebar
const kpi = (label, nilai, sub, full, o = {}) => `<div class="kpi${o.hero ? ' utama' : ''}${o.klik ? ' klik' : ''}"${o.id ? ` id="${o.id}"` : ''}${o.klik ? ` role="button" tabindex="0" title="${esc(o.klik)}"` : ''} style="--k:${o.warna || '#1E8A4C'}">
  <div class="kh"><span class="ki">${ikonK(o.ikon)}</span><span class="kl">${esc(label)}</span></div>
  <b${full ? ` title="${esc(full)}"` : ''}>${esc(nilai)}</b>${o.banding || ''}${sub ? `<small>${sub}</small>` : ''}${o.spark ? `<div class="ks">${spark(o.spark, o.hero ? '#ffffff' : (o.warna || '#1E8A4C'), o.hero ? 64 : 40)}</div>` : ''}</div>`;
// grafik batang horizontal (HTML): klik batang → callback(key)
// ---- grafik ----
// palet kategori (urutan dipakai donut & seri); dipilih agar tetap terbedakan dan cocok dengan biru Zahir
const PALET = ['#1E8A4C', '#E2533F', '#1B74B5', '#E39B2C', '#7A5BC7', '#1FA3B8', '#C9487A', '#6B7A8F'];
const GRAD = { 'var(--blue)': ['#1E8A4C', '#5CC08A'], 'var(--red)': ['#D9442F', '#F08A72'], 'var(--green)': ['#23874C', '#5BC487'], 'var(--amber)': ['#D48A1C', '#F2BE67'] };
// tooltip melayang untuk semua elemen ber-atribut data-tip
const TIP = (() => { const d = document.createElement('div'); d.className = 'tip'; document.body.appendChild(d); return d; })();
document.addEventListener('mouseover', e => { const t = e.target.closest && e.target.closest('[data-tip]'); if (!t) { TIP.classList.remove('on'); return; } TIP.innerHTML = t.dataset.tip; TIP.classList.add('on'); });
document.addEventListener('mousemove', e => { if (!TIP.classList.contains('on')) return; const w = TIP.offsetWidth, h = TIP.offsetHeight; let x = e.clientX + 14, y = e.clientY - h - 12; if (x + w > innerWidth - 8) x = e.clientX - w - 14; if (y < 8) y = e.clientY + 18; TIP.style.transform = `translate(${x}px,${y}px)`; });
const tipHtml = (judul, baris) => `<b>${esc(judul)}</b>` + baris.map(([k, v]) => `<span><i>${esc(k)}</i>${esc(v)}</span>`).join('');

// batang horizontal peringkat: nama + nilai di atas, batang bergradasi di bawah, porsi dari total; 3 teratas diberi lencana berwarna
function bars(items, { fmt = rpS, full = rp, warna = 'var(--blue)', klik, kosong = 'Tidak ada data pada periode ini.', rank = true, porsi = true, totalSemua, avatar } = {}) {
  if (!items.length) return `<div class="empty">${esc(kosong)}</div>`;
  const max = Math.max(...items.map(i => Math.abs(i.value)), 1), tot = totalSemua || items.reduce((s, i) => s + Math.abs(i.value), 0);
  const [c1, c2] = GRAD[warna] || [warna, warna];
  const bisa = klik !== false && items.some(i => i.key != null);
  return `<ol class="bars${bisa ? ' klik' : ''}${avatar ? ' ava' : ''}" style="--c1:${c1};--c2:${c2}">` + items.map((i, n) => {
    const w = Math.max(2, Math.abs(i.value) / max * 100);
    return `<li${bisa && i.key != null ? ` data-k="${esc(i.key)}" tabindex="0" role="button"` : ''} style="--d:${Math.min(n, 14) * 28}ms" data-tip="${esc(tipHtml(i.label, [['Nilai', full(i.value)], ...(i.sub ? [['', i.sub]] : []), ...(porsi && tot ? [['Porsi dari total', pc(Math.abs(i.value), tot)]] : [])]))}">
    ${rank ? `<span class="rk${n < 3 ? ' t' + (n + 1) : ''}">${n + 1}</span>` : ''}
    ${avatar ? `<span class="av ${avatar}" style="--h:${hue(i.label)}">${avatar === 'inisial' ? esc(inisial(i.label)) : ikonK(avatar === 'kotak' ? 'kotak' : 'orang')}</span>` : ''}<div class="bx"><div class="r1"><span class="lb"><b>${esc(i.label)}</b>${i.sub ? `<small>${esc(i.sub)}</small>` : ''}</span><span class="vl">${esc(fmt(i.value))}${porsi && tot ? `<small>${pc(Math.abs(i.value), tot)}</small>` : ''}</span></div>
    <span class="tr"><i style="width:${w.toFixed(2)}%"></i></span></div></li>`;
  }).join('') + '</ol>';
}
const inisial = t => String(t || '?').replace(/^(PT|CV|UD|TB|Toko|Ibu|Bpk|Pak)\.?\s+/i, '').split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0]).join('').toUpperCase() || '?';
const hue = t => { let h = 0; for (const c of String(t)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
// donat porsi + legenda yang bisa diklik (maks 7 irisan + "Lainnya")
function donut(items, { fmt = rpS, full = rp, judulTengah = 'Total', kosong = 'Tidak ada data.' } = {}) {
  const pos = items.filter(i => i.value > 0).sort((a, b) => b.value - a.value);
  if (!pos.length) return `<div class="empty">${esc(kosong)}</div>`;
  let iris = pos.slice(0, 7); const sisa = pos.slice(7); if (sisa.length) iris.push({ key: null, label: `Lainnya (${sisa.length})`, value: sisa.reduce((s, i) => s + i.value, 0), lain: true });
  const tot = iris.reduce((s, i) => s + i.value, 0), R = 70, r0 = 48, C = 2 * Math.PI * ((R + r0) / 2), sw = R - r0;
  let off = 0;
  const arcs = iris.map((i, n) => { const len = i.value / tot * C, gap = iris.length > 1 ? Math.min(2, len / 3) : 0; const warna = i.lain ? '#C5CED8' : PALET[n % PALET.length];
    const el = `<circle r="${(R + r0) / 2}" cx="90" cy="90" fill="none" stroke="${warna}" stroke-width="${sw}" stroke-dasharray="${Math.max(0, len - gap)} ${C}" stroke-dashoffset="${-off}" transform="rotate(-90 90 90)" class="arc" style="--d:${n * 60}ms" data-tip="${esc(tipHtml(i.label, [['Nilai', full(i.value)], ['Porsi', pc(i.value, tot)]]))}"/>`;
    off += len; i.warna = warna; return el; }).join('');
  return `<div class="donut"><svg viewBox="0 0 180 180" role="img" aria-label="Porsi">${arcs}<text x="90" y="86" text-anchor="middle" class="dt">${esc(judulTengah)}</text><text x="90" y="106" text-anchor="middle" class="dv">${esc(fmt(tot))}</text></svg>
    <ul class="lg">${iris.map(i => `<li${i.key != null ? ` data-k="${esc(i.key)}" tabindex="0" role="button"` : ''}><i style="background:${i.warna}"></i><span>${esc(i.label)}</span><b>${esc(fmt(i.value))}</b><small>${pc(i.value, tot)} dari total</small></li>`).join('')}</ul></div>`;
}
// pembagian waktu periode: per hari bila ≤ 45 hari, selain itu per bulan
function ember() {
  const { dari, sampai } = periode(); const harian = (new Date(sampai) - new Date(dari)) / 864e5 + 1 <= 45; const keys = [];
  if (harian) { for (let d = new Date(dari + 'T00:00:00'); ymd(d) <= sampai; d.setDate(d.getDate() + 1)) keys.push(ymd(d)); }
  else { let [y, m] = dari.split('-').map(Number); const [y2, m2] = sampai.split('-').map(Number); while (y < y2 || (y === y2 && m <= m2)) { keys.push(`${y}-${String(m).padStart(2, '0')}`); if (++m > 12) { m = 1; y++; } } }
  return { keys, harian, kunci: d => harian ? String(d).slice(0, 10) : String(d).slice(0, 7) };
}
function seri(rows, fn) { const e = ember(); const m = new Map(e.keys.map(k => [k, 0])); for (const r of rows) { const k = e.kunci(r.tanggal); if (m.has(k)) m.set(k, m.get(k) + fn(r)); } return e.keys.map(k => m.get(k)); }
const unik = f => { const lihat = new Set(); return r => { const k = f(r); if (lihat.has(k)) return 0; lihat.add(k); return 1; }; };
function spark(vals, warna = '#1E8A4C', h = 44) {
  if (!vals || vals.length < 2 || !vals.some(v => v)) return '';
  const W = 200, max = Math.max(...vals, 1), X = i => i / (vals.length - 1) * W, Y = v => h - 3 - v / max * (h - 8);
  const d = vals.map((v, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ',' + Y(v).toFixed(1)).join(' '); const gid = 's' + Math.random().toString(36).slice(2, 8);
  return `<svg class="spark" viewBox="0 0 ${W} ${h}" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${warna}" stop-opacity=".35"/><stop offset="1" stop-color="${warna}" stop-opacity="0"/></linearGradient></defs><path d="${d} L${W},${h} L0,${h} Z" fill="url(#${gid})"/><path d="${d}" fill="none" stroke="${warna}" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>`;
}
const IK = {
  dok: '<path d="M7 3.5h7l3.5 3.5v13.5H7z"/><path d="M14 3.5V7h3.5M9.5 11.5h5M9.5 15h5"/>',
  uang: '<rect x="3.5" y="6.5" width="17" height="11" rx="2"/><circle cx="12" cy="12" r="2.6"/><path d="M6.5 9.5v5M17.5 9.5v5"/>',
  orang: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3.5 19.5c0-3.2 2.5-5.5 5.5-5.5s5.5 2.3 5.5 5.5"/><path d="M15.5 5.5a3 3 0 0 1 0 6M18 14.2c1.6.7 2.5 2.4 2.5 4.3"/>',
  kotak: '<path d="M12 3.5l8 4v9l-8 4-8-4v-9z"/><path d="M4 7.5l8 4 8-4M12 11.5v9"/>',
  persen: '<path d="M6 18 18 6"/><circle cx="7.5" cy="7.5" r="2.5"/><circle cx="16.5" cy="16.5" r="2.5"/>',
  rata: '<path d="M4 18.5h16M6 15l4-5 3.5 3 5-6.5"/>',
  gudang: '<path d="M3.5 20V9l8.5-5 8.5 5v11"/><path d="M8 20v-6.5h8V20"/>',
  tumpuk: '<path d="M12 4l8.5 4.5L12 13 3.5 8.5z"/><path d="M3.5 12.5 12 17l8.5-4.5M3.5 16.5 12 21l8.5-4.5"/>',
};
const ikonK = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${IK[k] || IK.dok}</svg>`;
// tren per bulan (atau per hari bila periode ≤ 45 hari): area halus bergradasi + titik bertooltip
function tren(rows, nilaiFn, { fmt = rpS, full = rp, warna = '#1E8A4C', label = 'Nilai', hitung, nilaiLalu = nilaiFn, rowsLalu, el = '#cT .card-b', bulat = false } = {}) {
  const E = ember(), harian = E.harian, kunci = E.kunci, ember_ = E.keys; const ember2 = ember_;
  const nilai = new Map(ember2.map(k => [k, 0])), jml = new Map(ember2.map(k => [k, new Set()]));
  const d0 = rowsLalu ? dataLalu() : null, cmp = d0 && !d0.gagal ? d0 : null;
  let totKini = 0, totLalu = 0;
  for (const r of rows) { const k = kunci(r.tanggal); if (!nilai.has(k)) continue; const v = nilaiFn(r); nilai.set(k, nilai.get(k) + v); if (cmp && r.tanggal <= cmp.p.akhir) totKini += v; if (hitung) jml.get(k).add(hitung(r)); }
  const vals = ember2.map(k => nilai.get(k));
  // deret pembanding: tanggalnya digeser ke sumbu periode ini; hanya sampai tanggal setara
  let lalu = null;
  if (cmp) {
    const m = new Map(ember2.map(k => [k, 0]));
    for (const r of rowsLalu) { const k = kunci(cmp.p.maju(r.tanggal)); if (!m.has(k)) continue; const v = nilaiLalu(r); m.set(k, m.get(k) + v); totLalu += v; }
    lalu = ember2.map(k => k <= kunci(cmp.p.akhir) ? m.get(k) : null);
  }
  if (!vals.some(v => v) && !(lalu && lalu.some(v => v))) return '<div class="empty">Tidak ada data pada periode ini.</div>';
  const W = Math.max(320, (document.querySelector(el) || {}).clientWidth - 40 || 760), H = 230, pl = 56, pr = 14, pt = GRAFIK === 'bar' ? 30 : 14, pb = 30, iw = W - pl - pr, ih = H - pt - pb;
  const maks = (() => { const m = Math.max(...vals, ...(lalu || []).map(v => v || 0), 1); if (bulat) return Math.max(4, Math.ceil(m / 4) * 4); const p = Math.pow(10, Math.floor(Math.log10(m))); return Math.ceil(m / p * 2) / 2 * p; })();
  const bar = GRAFIK === 'bar', gl = GRAFIK === 'line', nE = ember2.length;
  const X = i => nE === 1 ? pl + iw / 2 : bar ? pl + (i + .5) * iw / nE : pl + i / (nE - 1) * iw, Y = v => pt + ih - v / maks * ih;
  const pts = vals.map((v, i) => [X(i), Y(v)]);
  // kurva monoton (Fritsch–Carlson): halus tapi tidak pernah melewati titik data (puncak tetap di titik puncak)
  const halus = p => { const n = p.length; if (n < 3) return p.map((q, i) => (i ? 'L' : 'M') + q[0] + ',' + q[1]).join(' ');
    const dx = [], m = [], t = []; for (let i = 0; i < n - 1; i++) { dx[i] = p[i + 1][0] - p[i][0]; m[i] = (p[i + 1][1] - p[i][1]) / dx[i]; }
    t[0] = m[0]; t[n - 1] = m[n - 2]; for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : 3 * (dx[i - 1] + dx[i]) / ((2 * dx[i] + dx[i - 1]) / m[i - 1] + (dx[i] + 2 * dx[i - 1]) / m[i]);
    let d = `M${p[0][0]},${p[0][1]}`; for (let i = 0; i < n - 1; i++) { const h = dx[i] / 3; d += ` C${p[i][0] + h},${p[i][1] + t[i] * h} ${p[i + 1][0] - h},${p[i + 1][1] - t[i + 1] * h} ${p[i + 1][0]},${p[i + 1][1]}`; } return d; };
  const garis = halus(pts), area = garis + ` L${pts[pts.length - 1][0]},${pt + ih} L${pts[0][0]},${pt + ih} Z`;
  const gid = 'g' + Math.random().toString(36).slice(2, 8);
  const ax = [0, .25, .5, .75, 1].map(f => `<line x1="${pl}" x2="${W - pr}" y1="${Y(maks * f)}" y2="${Y(maks * f)}"/><text x="${pl - 8}" y="${Y(maks * f) + 4}" text-anchor="end">${esc(fmt(maks * f).replace(/^Rp /, ''))}</text>`).join('');
  const langkah = Math.ceil(ember2.length / (harian ? 10 : 12));
  const lbl = k => harian ? String(+k.slice(8)) + (k.slice(8) === '01' || k === ember2[0] ? ' ' + BLN[+k.slice(5, 7) - 1] : '') : BLN[+k.slice(5, 7) - 1] + (k.endsWith('-01') || k === ember2[0] ? ' ' + k.slice(2, 4) : '');
  const xs = ember2.map((k, i) => i % langkah ? '' : `<text x="${X(i)}" y="${H - 8}" text-anchor="middle">${esc(lbl(k))}</text>`).join('');
  const lebar = bar ? iw / Math.max(1, nE) : iw / Math.max(1, nE - 1), bw2 = Math.min(44, lebar * .62);
  const hit = ember2.map((k, i) => `<g class="pt" data-b="${k}" data-tip="${esc(tipHtml(harian ? tgl(k) : BLN[+k.slice(5, 7) - 1] + ' ' + k.slice(0, 4), [[label, full(vals[i])], ...(lalu && lalu[i] != null ? [['Pembanding', full(lalu[i])], ['Perubahan', delta(vals[i], lalu[i]).teks]] : []), ...(hitung ? [['Dokumen', n0(jml.get(k).size)]] : [])]))}"><rect x="${X(i) - lebar / 2}" y="${pt}" width="${lebar}" height="${ih}" fill="transparent"/><line x1="${X(i)}" x2="${X(i)}" y1="${pt}" y2="${pt + ih}" class="guide"/>${bar ? (vals[i] > 0 ? `<rect class="bb" x="${X(i) - bw2 / 2}" y="${Y(vals[i])}" width="${bw2}" height="${Math.max(1, pt + ih - Y(vals[i]))}" rx="${Math.min(6, bw2 / 2)}" fill="url(#${gid}b)" style="--d:${Math.min(i, 24) * 18}ms"/>` : '') : `<circle cx="${X(i)}" cy="${Y(vals[i])}" r="4.5"/>`}</g>`).join('');
  const puncak = vals.indexOf(Math.max(...vals));
  // kolom tipis jumlah dokumen (skala sendiri, tanpa sumbu) di belakang garis nilai
  const cnt = hitung && !bar ? ember2.map(k => jml.get(k).size) : null, cmax = cnt ? Math.max(...cnt, 1) : 1, bw = Math.min(26, iw / Math.max(1, ember2.length) * .46);
  const kol = cnt ? cnt.map((c, i) => c ? `<rect class="kol" x="${X(i) - bw / 2}" y="${pt + ih - c / cmax * ih * .55}" width="${bw}" height="${c / cmax * ih * .55}" rx="${Math.min(5, bw / 2)}"/>` : '').join('') : '';
  const leg = `<div class="leg"><span>${bar ? `<i class="bb" style="background:${warna}"></i>` : `<i class="l" style="background:${warna}"></i>`}${esc(label)}</span>${cnt ? '<span><i class="b"></i>Jumlah dokumen</span>' : ''}${lalu ? `<span><i class="p"></i>Periode pembanding</span><span><em class="delta ${delta(totKini, totLalu).cls}">${esc(delta(totKini, totLalu).teks)}</em></span>` : ''}</div>`;
  const ptL = lalu ? lalu.map((v, i) => v == null ? null : [X(i), Y(v)]).filter(Boolean) : [];
  const garisL = ptL.length ? `<path class="lalu" d="${halus(ptL)}"/>${ptL.map(q => `<circle class="lalu-t" cx="${q[0]}" cy="${q[1]}" r="2.4"/>`).join('')}` : '';
  return leg + `<svg class="tren" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" style="--c:${warna}"><defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${warna}" stop-opacity=".28"/><stop offset="1" stop-color="${warna}" stop-opacity="0"/></linearGradient><linearGradient id="${gid}b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${warna}"/><stop offset="1" stop-color="${warna}" stop-opacity=".62"/></linearGradient></defs>
    <g class="ax">${ax}${xs}</g><g class="kols">${kol}</g>${bar ? '' : `${gl ? '' : `<path d="${area}" fill="url(#${gid})" class="ar"/>`}<path d="${garis}" class="ln" pathLength="1"/>${gl ? `<g class="dots">${pts.map(q => `<circle cx="${q[0]}" cy="${q[1]}" r="3.4"/>`).join('')}</g>` : ''}`}
    ${garisL}<g class="pk">${bar ? '' : `<circle cx="${pts[puncak][0]}" cy="${pts[puncak][1]}" r="6"/>`}<text x="${Math.min(W - pr - 4, Math.max(pl + 4, pts[puncak][0]))}" y="${bar ? pts[puncak][1] - 8 : Math.max(pt + 12, pts[puncak][1] - 16)}" text-anchor="middle">${esc(fmt(vals[puncak]))}</text></g>${hit}</svg>`;
}
// perbandingan per salesman: satu garis per salesman (maks 6 teratas + "Lainnya") pada sumbu waktu yang sama dengan grafik tren
let TREN_P = ['sales', 'dept', 'total'].includes(L.get('trenP')) ? L.get('trenP') : 'sales';   // pilihan grafik tren Penawaran Harga, diingat di browser
const atas_ = seri => seri[0].vals.map((_, i) => seri.reduce((t, x) => t + x.vals[i], 0));
// kunci/nama menentukan seri: salesman (bawaan) atau departemen/area; info = keterangan kecil di legenda (mis. area dominan salesman)
function trenSalesman(rows, nilaiFn, { fmt = rpS, full = rp, maksSeri = 6, el = '#cT .card-b', kunci = salesKey, nama = salesNama, info = r => r.nama_area, bulat = false } = {}) {
  const E = ember(), keys = E.keys;
  const urut = teratas(group(rows, kunci, r => ({ key: kunci(r), label: nama(r), value: 0, ar: new Map() }), (g, r) => { const v = nilaiFn(r); g.value += v; const x = info && info(r); if (x) g.ar.set(x, (g.ar.get(x) || 0) + v); }), g => g.value, 999).filter(g => g.value)
    .map(g => ({ ...g, area: [...g.ar].sort((a, b) => b[1] - a[1]).map(x => x[0])[0] || '' }));   // area = area dengan nilai terbesar
  if (!urut.length) return '<div class="empty">Tidak ada data pada periode ini.</div>';
  const pilih = urut.slice(0, maksSeri), sisa = urut.slice(maksSeri), idx = new Map(pilih.map((g, i) => [g.key, i]));
  const seriS = pilih.map((g, i) => ({ ...g, warna: PALET[i % PALET.length], vals: keys.map(() => 0) }));
  if (sisa.length) seriS.push({ key: null, label: `Lainnya (${sisa.length})`, warna: '#9AA7B5', lain: true, value: sisa.reduce((s, g) => s + g.value, 0), vals: keys.map(() => 0) });
  const pos = new Map(keys.map((k, i) => [k, i]));
  for (const r of rows) { const i = pos.get(E.kunci(r.tanggal)); if (i == null) continue; const n = idx.has(kunci(r)) ? idx.get(kunci(r)) : sisa.length ? seriS.length - 1 : -1; if (n >= 0) seriS[n].vals[i] += nilaiFn(r); }
  const W = Math.max(320, (document.querySelector(el) || {}).clientWidth - 40 || 760), H = 250, pl = 56, pr = 14, pt = 14, pb = 30, iw = W - pl - pr, ih = H - pt - pb, nE = keys.length;
  const maks = (() => { const m = Math.max(...(GRAFIK === 'area' ? atas_(seriS) : seriS.flatMap(s => s.vals)), 1); if (bulat) return Math.max(4, Math.ceil(m / 4) * 4); const p = Math.pow(10, Math.floor(Math.log10(m))); return Math.ceil(m / p * 2) / 2 * p; })();
  // jenis grafik mengikuti pilihan Line/Bar/Area; Bar = batang berkelompok (satu batang per salesman di tiap bulan/hari)
  const bar = GRAFIK === 'bar', tumpuk = GRAFIK === 'area', nS = seriS.length;
  // Area ditumpuk: batas atas tiap salesman = jumlah salesman di bawahnya + nilainya sendiri
  const atas = []; seriS.forEach((x, n) => { atas[n] = x.vals.map((v, i) => v + (n ? atas[n - 1][i] : 0)); });
  const X = i => nE === 1 || bar ? pl + (i + .5) * iw / nE : pl + i / (nE - 1) * iw, Y = v => pt + ih - v / maks * ih;
  const ax = [0, .25, .5, .75, 1].map(f => `<line x1="${pl}" x2="${W - pr}" y1="${Y(maks * f)}" y2="${Y(maks * f)}"/><text x="${pl - 8}" y="${Y(maks * f) + 4}" text-anchor="end">${esc(fmt(maks * f).replace(/^Rp /, ''))}</text>`).join('');
  const langkah = Math.ceil(nE / (E.harian ? 10 : 12));
  const lbl = k => E.harian ? String(+k.slice(8)) + (k.slice(8) === '01' || k === keys[0] ? ' ' + BLN[+k.slice(5, 7) - 1] : '') : BLN[+k.slice(5, 7) - 1] + (k.endsWith('-01') || k === keys[0] ? ' ' + k.slice(2, 4) : '');
  const xs = keys.map((k, i) => i % langkah ? '' : `<text x="${X(i)}" y="${H - 8}" text-anchor="middle">${esc(lbl(k))}</text>`).join('');
  // batang berkelompok: di tiap bulan/hari hanya salesman yang punya nilai yang digambar, urut seperti legenda, dan kelompoknya
  // dipusatkan di bawah label bulan (jadi tidak ada celah kosong / batang yang bergeser bila salesman lain tidak punya penawaran)
  const kel = iw / nE * .8, bw = Math.max(2, Math.min(34, (kel - (nS - 1) * 3) / nS));
  const batang = !bar ? '' : keys.map((_, i) => { const ada = seriS.filter(x => x.vals[i] > 0), lebarK = ada.length * bw + (ada.length - 1) * 3;
    return ada.map((x, j) => { const v = x.vals[i], bx = X(i) - lebarK / 2 + j * (bw + 3), h = Math.max(3, pt + ih - Y(v));   // nilai kecil tetap terlihat
      return `<rect class="bb" x="${bx.toFixed(1)}" y="${(pt + ih - h).toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="${Math.min(4, bw / 2).toFixed(1)}" fill="${x.warna}" style="--d:${Math.min(i, 24) * 18}ms"/>`; }).join(''); }).join('');
  const bidang = !tumpuk ? '' : seriS.map((x, n) => { const up = atas[n].map((v, i) => X(i).toFixed(1) + ',' + Y(v).toFixed(1)), dn = (n ? atas[n - 1] : x.vals.map(() => 0)).map((v, i) => X(i).toFixed(1) + ',' + Y(v).toFixed(1)).reverse();
    return `<path d="M${up.join(' L')} L${dn.join(' L')} Z" fill="${x.warna}" fill-opacity=".72" stroke="${x.warna}" stroke-width="1.5" class="ar"/>`; }).join('');
  const garis = bar ? batang : tumpuk ? bidang : seriS.map((s, n) => { const d = s.vals.map((v, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ',' + Y(v).toFixed(1)).join(' ');
    return `<path d="${d}" class="ln${s.lain ? ' lain' : ''}" pathLength="1" style="--c:${s.warna};animation-delay:${n * 80}ms"/>${nE <= 31 ? s.vals.map((v, i) => `<circle cx="${X(i)}" cy="${Y(v)}" r="2.6" fill="${s.warna}"/>`).join('') : ''}`; }).join('');
  const lebar = bar || nE === 1 ? iw / nE : iw / Math.max(1, nE - 1);
  const hit = keys.map((k, i) => { const isi = seriS.map(s => [s.label, s.vals[i]]).filter(x => x[1]).sort((a, b) => b[1] - a[1]); if (!isi.length) isi.push(['Tidak ada penawaran', 0]);
    return `<g class="pt" data-b="${k}" data-tip="${esc(tipHtml(E.harian ? tgl(k) : BLN[+k.slice(5, 7) - 1] + ' ' + k.slice(0, 4), isi.map(([l, v]) => [l, full(v)])))}"><rect x="${X(i) - lebar / 2}" y="${pt}" width="${lebar}" height="${ih}" fill="transparent"/><line x1="${X(i)}" x2="${X(i)}" y1="${pt}" y2="${pt + ih}" class="guide" style="--c:var(--muted)"/></g>`; }).join('');
  const tot = seriS.reduce((s, x) => s + x.value, 0);
  const leg = `<div class="leg leg-s">${seriS.map(s => `<span${s.key != null ? ` data-k="${esc(s.key)}" tabindex="0" role="button" title="Klik untuk menyaring"` : ''}><i class="kt" style="background:${s.warna}"></i>${esc(s.label)}${s.area ? ' · ' + esc(s.area) : ''} <small>(${esc(fmt(s.value))})</small></span>`).join('')}</div>`;
  return leg + `<svg class="tren tren-s" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><g class="ax">${ax}${xs}</g>${garis}${hit}</svg>`;
}
// grafik batang vertikal (kolom) per kategori: nilai di atas batang, nama di bawah; klik batang → callback(key)
function kolom(items, { fmt = rpS, full = rp, el, kosong = 'Tidak ada data pada periode ini.', maks = 12 } = {}) {
  if (!items.length) return `<div class="empty">${esc(kosong)}</div>`;
  let isi = items.slice(0, maks); const sisa = items.slice(maks);
  if (sisa.length) isi.push({ key: null, label: `Lainnya (${sisa.length})`, value: sisa.reduce((s, i) => s + i.value, 0), lain: true });
  const tot = isi.reduce((s, i) => s + Math.abs(i.value), 0), n = isi.length;
  const W = Math.max(280, (document.querySelector(el) || {}).clientWidth - 8 || 520), H = 250, pl = 8, pr = 8, pt = 26, pb = 46, iw = W - pl - pr, ih = H - pt - pb;
  const mx = Math.max(...isi.map(i => Math.abs(i.value)), 1), slot = iw / n, bw = Math.min(56, slot * .62);
  const potong = (t, m) => t.length > m ? t.slice(0, Math.max(1, m - 1)) + '…' : t, maxHuruf = Math.max(4, Math.floor(slot / 6.5));
  const batang = isi.map((i, k) => {
    const h = Math.max(4, Math.abs(i.value) / mx * ih), x = pl + k * slot + slot / 2, y = pt + ih - h, warna = i.lain ? '#9AA7B5' : PALET[k % PALET.length];
    return `<g class="kb"${i.key != null ? ` data-k="${esc(i.key)}" tabindex="0" role="button"` : ''} data-tip="${esc(tipHtml(i.label, [['Nilai', full(i.value)], ...(i.sub ? [['', i.sub]] : []), ['Porsi dari total', pc(Math.abs(i.value), tot)]]))}">
      <rect x="${(x - slot / 2).toFixed(1)}" y="${pt}" width="${slot.toFixed(1)}" height="${ih + pb}" fill="transparent"/>
      <rect class="bb" x="${(x - bw / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="${Math.min(6, bw / 2).toFixed(1)}" fill="${warna}" style="--d:${Math.min(k, 14) * 40}ms"/>
      <text class="kv" x="${x.toFixed(1)}" y="${(y - 7).toFixed(1)}" text-anchor="middle">${esc(fmt(i.value))}</text>
      <text class="kl" x="${x.toFixed(1)}" y="${(pt + ih + 18).toFixed(1)}" text-anchor="middle">${esc(potong(i.label, maxHuruf))}</text>
      <text class="kp" x="${x.toFixed(1)}" y="${(pt + ih + 34).toFixed(1)}" text-anchor="middle">${pc(Math.abs(i.value), tot)}</text></g>`;
  }).join('');
  return `<svg class="tren kolom" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Grafik batang"><line class="dasar" x1="${pl}" x2="${W - pr}" y1="${pt + ih}" y2="${pt + ih}"/>${batang}</svg>`;
}
// tampilan kartu "per salesman" di Penawaran Harga: batang | donat | daftar (diingat di browser)
let TAMPIL_S = ['kolom', 'donat', 'daftar'].includes(L.get('tampilS')) ? L.get('tampilS') : 'kolom';
// batang horizontal BERTUMPUK: tiap baris (mis. pelanggan) dipecah per kelompok (salesman / departemen) dengan warna berbeda.
// items: [{ key, label, sub, value, bagian: Map(kunciKelompok → nilai) }], kelompok: Map(kunciKelompok → nama)
function barsTumpuk(items, kelompok, { fmt = rpS, full = rp, maksWarna = 7, kosong = 'Tidak ada data pada periode ini.', namaKelompok = 'Salesman' } = {}) {
  if (!items.length) return `<div class="empty">${esc(kosong)}</div>`;
  const totK = new Map(); for (const it of items) for (const [k, v] of it.bagian) totK.set(k, (totK.get(k) || 0) + v);
  const urutK = [...totK].sort((a, b) => b[1] - a[1]).map(x => x[0]), berwarna = urutK.slice(0, maksWarna), adaLain = urutK.length > maksWarna;
  const warna = new Map(berwarna.map((k, i) => [k, PALET[i % PALET.length]]));
  const namaK = k => kelompok.get(k) || '(tanpa nama)';
  const max = Math.max(...items.map(i => Math.abs(i.value)), 1), tot = items.reduce((s, i) => s + Math.abs(i.value), 0);
  const leg = `<div class="leg leg-s">${berwarna.map(k => `<span data-g="${esc(k)}" tabindex="0" role="button" title="Klik untuk menyaring"><i class="kt" style="background:${warna.get(k)}"></i>${esc(namaK(k))} <small>(${esc(fmt(totK.get(k)))})</small></span>`).join('')}${adaLain ? `<span><i class="kt" style="background:#9AA7B5"></i>Lainnya (${urutK.length - maksWarna})</span>` : ''}</div>`;
  return leg + '<ol class="bars klik tumpuk-l" style="--c1:#1E8A4C;--c2:#5CC08A">' + items.map((it, n) => {
    const seg = berwarna.filter(k => it.bagian.get(k)).map(k => [k, it.bagian.get(k), warna.get(k)]);
    const lain = [...it.bagian].filter(([k]) => !warna.has(k)).reduce((s, [, v]) => s + v, 0); if (lain) seg.push([null, lain, '#9AA7B5']);
    const rinci = [...it.bagian].sort((a, b) => b[1] - a[1]).map(([k, v]) => [namaK(k), full(v) + ' · ' + pc(v, it.value)]);
    return `<li data-k="${esc(it.key)}" tabindex="0" role="button" style="--d:${Math.min(n, 14) * 28}ms" data-tip="${esc(tipHtml(it.label, [['Total', full(it.value)], ...rinci.slice(0, 8), ...(rinci.length > 8 ? [['', `+${rinci.length - 8} ${namaKelompok.toLowerCase()} lain`]] : [])]))}">
      <span class="rk${n < 3 ? ' t' + (n + 1) : ''}">${n + 1}</span><div class="bx"><div class="r1"><span class="lb"><b>${esc(it.label)}</b>${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</span><span class="vl">${esc(fmt(it.value))}<small>${pc(Math.abs(it.value), tot)}</small></span></div>
      <span class="tr tumpuk" style="width:${Math.max(2, Math.abs(it.value) / max * 100).toFixed(2)}%">${seg.map(([k, v, c]) => `<i style="flex:${Math.abs(v)} 0 0;background:${c}"></i>`).join('')}</span></div></li>`;
  }).join('') + '</ol>';
}
// klik satu bulan/hari pada grafik tren → klik(kunciBulan); kursor berubah jadi tangan
function ikatBulan(el, klik) { el.querySelectorAll('.pt[data-b]').forEach(g => { g.classList.add('klik'); g.onclick = () => klik(g.dataset.b); }); }
const dalamBulan = k => { const E = ember(); return r => E.kunci(r.tanggal) === k; };
const namaBulan = k => k.length > 7 ? tgl(k) : BLN[+k.slice(5, 7) - 1] + ' ' + k.slice(0, 4);
function ikatBars(el, klik) { if (!klik) return; el.querySelectorAll('[data-k]').forEach(li => { li.onclick = () => klik(li.dataset.k); li.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); klik(li.dataset.k); } }; }); }
const card = (id, judul, sub, tools = '', cls = '') => `<div class="card${cls ? ' ' + cls : ''}" id="${id}"><div class="card-h"><div><h3>${esc(judul)}</h3>${sub ? `<p class="muted small">${sub}</p>` : ''}</div>${tools}</div><div class="card-b"></div></div>`;
// jenis grafik tren (berlaku untuk semua menu, diingat di browser): area | line | bar
const JENIS_GRAFIK = [['line', 'Line'], ['bar', 'Bar'], ['area', 'Area']];
let GRAFIK = JENIS_GRAFIK.some(([v]) => v === L.get('grafik')) ? L.get('grafik') : 'bar';   // bawaan Bar (batang berkelompok per salesman)
const pilihGrafik = () => segHtml('gJenis', JENIS_GRAFIK, GRAFIK).replace('class="seg small"', 'class="seg small" title="Jenis grafik" aria-label="Jenis grafik"');
document.addEventListener('change', e => { if (e.target && e.target.name === 'gJenis') { GRAFIK = e.target.value; L.set('grafik', GRAFIK); gambarUlang(); } });
const segHtml = (id, opts, val) => `<div class="seg small" id="${id}" role="radiogroup">${opts.map(([v, t]) => `<label><input type="radio" name="${id}" value="${v}"${v === val ? ' checked' : ''}><span>${esc(t)}</span></label>`).join('')}</div>`;
function onSeg(id, fn) { $$(`#${id} input`).forEach(i => i.onchange = () => fn(i.value)); }
function group(rows, keyFn, init, add) { const m = new Map(); for (const r of rows) { const k = keyFn(r); let g = m.get(k); if (!g) { g = init(r, k); m.set(k, g); } add(g, r); } return [...m.values()]; }
const teratas = (arr, f, n = 15) => [...arr].sort((a, b) => f(b) - f(a)).slice(0, n);

// ---- laporan detail (tabel generik: urut, cari, total, CSV, cetak) ----
let RPT = { cols: [], rows: [], urut: null, turun: true, klik: null, judul: '' };
function laporan({ judul, sub, cols, rows, klik, mode }) {
  RPT = { cols, rows, urut: RPT.judul === judul ? RPT.urut : null, turun: RPT.judul === judul ? RPT.turun : true, klik, judul };
  $('#dTitle').textContent = judul; $('#dSub').innerHTML = sub || '';
  const m = $('#dMode'); m.classList.toggle('hide', !mode);
  if (mode) { m.innerHTML = mode.opts.map(([v, t]) => `<label><input type="radio" name="dMode" value="${v}"${v === mode.val ? ' checked' : ''}><span>${esc(t)}</span></label>`).join(''); $$('#dMode input').forEach(i => i.onchange = () => mode.fn(i.value)); }
  gambarLaporan();
}
function barisLaporan() {
  const q = $('#dCari').value.trim().toLowerCase();
  let rows = q ? RPT.rows.filter(r => RPT.cols.some(c => String(c.v ? c.v(r) : r[c.k] ?? '').toLowerCase().includes(q))) : RPT.rows;
  if (RPT.urut) { const c = RPT.cols.find(x => x.k === RPT.urut); const val = r => c.v ? c.v(r) : r[c.k]; rows = [...rows].sort((a, b) => { const x = val(a), y = val(b); const d = c.num ? num(x) - num(y) : String(x ?? '').localeCompare(String(y ?? ''), 'id', { numeric: true }); return RPT.turun ? -d : d; }); }
  return rows;
}
function gambarLaporan() {
  $('#dTbl').classList.toggle('sm-list', HAL?.cq === 'lap:sample');
  const rows = barisLaporan(), cols = RPT.cols, MAX = 1500;
  $('#dHead').innerHTML = '<tr>' + cols.map(c => `<th class="${c.num ? 'num' : ''}${c.k === RPT.urut ? ' on' : ''}" data-k="${c.k}">${esc(c.label)}${c.k === RPT.urut ? (RPT.turun ? ' ↓' : ' ↑') : ''}</th>`).join('') + '</tr>';
  const sel = (c, r) => { const v = c.v ? c.v(r) : r[c.k]; return c.html ? c.html(r) : esc(c.fmt ? c.fmt(v, r) : v ?? ''); };
  $('#dBody').innerHTML = rows.length ? rows.slice(0, MAX).map((r, i) => `<tr${RPT.klik ? ` class="click" data-i="${i}"` : ''}${r._grp ? ' data-grp="1"' : ''}>` + cols.map(c => `<td data-label="${esc(c.label)}" class="${c.num ? 'num' : ''}${c.cls ? ' ' + c.cls : ''}">${sel(c, r)}</td>`).join('') + '</tr>').join('')
    : `<tr><td colspan="${cols.length}" class="muted">Tidak ada data.</td></tr>`;
  const tot = cols.some(c => c.total);
  $('#dFoot').innerHTML = tot && rows.length ? '<tr>' + cols.map((c, i) => `<td data-label="${c.total ? esc(c.label) : ''}" class="${c.num ? 'num' : ''}">${i === 0 ? 'Total' : c.total ? esc(totalKol(c, rows)) : ''}</td>`).join('') + '</tr>' : '';
  $('#dMore').textContent = rows.length > MAX ? `Menampilkan ${n0(MAX)} dari ${n0(rows.length)} baris — unduh CSV untuk semuanya.` : `${n0(rows.length)} baris`;
  $$('#dHead th').forEach(th => th.onclick = () => { const k = th.dataset.k; if (RPT.urut === k) RPT.turun = !RPT.turun; else { RPT.urut = k; RPT.turun = !!cols.find(c => c.k === k).num; } gambarLaporan(); });
  if (RPT.klik) $$('#dBody tr.click').forEach(tr => tr.onclick = () => RPT.klik(rows[+tr.dataset.i]));
}
$('#dCari').addEventListener('input', () => gambarLaporan());
const csvSel = v => { const t = String(v ?? ''); return /[",;\r\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
// nilai sel untuk ekspor: angka tetap angka; kolom yang tampil sebagai persen / poin / teks diekspor seperti tampilannya
function nilaiEkspor(c, r) {
  const v = c.v ? c.v(r) : r[c.k];
  if (c.num && c.fmt) { const t = String(c.fmt(v, r) ?? ''); if (/%|poin|baru|^—$/.test(t)) return t; }
  return c.num ? (v === '' || v == null ? '' : num(v)) : String(v ?? '');
}
function unduhCsv(nama, cols, rows) {
  const isi = [cols.map(c => csvSel(c.label)).join(';'), ...rows.map(r => cols.map(c => { const v = nilaiEkspor(c, r); return csvSel(typeof v === 'number' ? String(v).replace('.', ',') : /^[=+\-@\t\r]/.test(String(v ?? '')) ? "'" + v : v); }).join(';'))].join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + isi], { type: 'text/csv;charset=utf-8' })); a.download = nama + '.csv'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
const namaBerkas = () => { const { dari, sampai } = periode(); return `${RPT.judul.replace(/[^\w]+/g, '-').toLowerCase()}-${dari}-sd-${sampai}`; };
$('#btnCsv').onclick = () => { if (siapEkspor('csv')) unduhCsv(namaBerkas(), RPT.cols, barisLaporan()); };
$('#btnCetak').onclick = () => { if (siapEkspor('cetak')) window.print(); };
$('#btnXlsx').onclick = unduhXlsx;
$('#btnPdf').onclick = cetakPdf;
pasangAkses();

// ---- rincian (drill) ----
let DRILL = null;
const siapEksporDrill = () => bolehEkspor('csv') || (toast('Peran Anda tidak memiliki izin ekspor CSV'), false);
const totalKol = (c, rows) => typeof c.total === 'function' ? c.total(rows) : (c.fmt || qf)(rows.reduce((s, r) => s + num(c.v ? c.v(r) : r[c.k]), 0));
// nilai dalam mata uang dokumen (penawaran: sesuai input, mis. USD); IDR / kosong = Rupiah
const uang = (v, mu) => { mu = String(mu || '').toUpperCase(); return !mu || mu === 'IDR' || mu === 'RP' ? rp(v) : mu + ' ' + desimal(v, 'uang', 2); };
// jumlah per mata uang, mis. "USD 1.300 + Rp 22.477.360" (mata uang berbeda tidak dijumlahkan)
const totalUang = list => { const m = new Map(); for (const r of list) { const k = String(r.mata_uang || 'IDR').toUpperCase(); m.set(k, (m.get(k) || 0) + num(r.nilai_asli ?? r.nilai)); } return m.size ? [...m].map(([k, v]) => uang(v, k)).join(' + ') : rp(0); };
const kolNilai = { k: 'nilai', label: 'Nilai', num: true, fmt: (v, r) => uang(r.nilai_asli ?? v, r.mata_uang), total: totalUang };
function rincian(judul, sub, cols, rows) {
  DRILL = { judul, cols, rows };
  $('#dlgTitle').textContent = judul; $('#dlgSub').innerHTML = sub || '';
  $('#drHead').innerHTML = '<tr>' + cols.map(c => `<th class="${c.num ? 'num' : ''}">${esc(c.label)}</th>`).join('') + '</tr>';
  $('#drBody').innerHTML = rows.slice(0, 2000).map(r => '<tr>' + cols.map(c => { const v = c.v ? c.v(r) : r[c.k]; return `<td class="${c.num ? 'num' : ''}${c.cls ? ' ' + c.cls : ''}">${esc(c.fmt ? c.fmt(v, r) : v ?? '')}</td>`; }).join('') + '</tr>').join('') || `<tr><td colspan="${cols.length}" class="muted">Tidak ada data.</td></tr>`;
  $('#drFoot').innerHTML = rows.length ? '<tr>' + cols.map((c, i) => `<td class="${c.num ? 'num' : ''}">${i === 0 ? n0(rows.length) + ' baris' : c.total ? esc(totalKol(c, rows)) : ''}</td>`).join('') + '</tr>' : '';
  $('#dlgData').showModal();
}
$('#btnXlsxDrill').onclick = () => {
  if (!DRILL) return; if (!bolehEkspor('excel')) return toast('Peran Anda tidak memiliki izin ekspor Excel');
  const { cols, rows, judul } = DRILL, tot = cols.some(c => c.total) && rows.length;
  const isi = [[judul], [$('#dlgSub').textContent], [], cols.map(c => c.label), ...rows.map(r => cols.map(c => nilaiEkspor(c, r))),
    ...(tot ? [cols.map((c, i) => i === 0 ? 'Total' : c.total ? (typeof c.total === 'function' ? c.total(rows) : rows.reduce((s, r) => s + num(c.v ? c.v(r) : r[c.k]), 0)) : '')] : [])];
  const el = document.createElement('a'); el.href = URL.createObjectURL(new Blob([buatXlsx([{ nama: 'Rincian', rows: isi }])], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  el.download = judul.replace(/[^\w]+/g, '-').toLowerCase().replace(/^-|-$/g, '') + '.xlsx'; document.body.appendChild(el); el.click(); el.remove(); setTimeout(() => URL.revokeObjectURL(el.href), 4000);
};
$('#btnCsvDrill').onclick = () => DRILL && siapEksporDrill() && unduhCsv(DRILL.judul.replace(/[^\w]+/g, '-').toLowerCase(), DRILL.cols, DRILL.rows);

// ---- filter satuan (seperti filter Excel) ----
// Disimpan sebagai daftar satuan yang DISEMBUNYIKAN, supaya satuan baru tetap tampil. Bawaan: PCS disembunyikan.
const kunciSatuan = s => String(s || '').trim().toUpperCase() || '(TANPA SATUAN)';
let SATUAN_X = new Set((() => { try { const v = JSON.parse(L.get('satuanX')); return Array.isArray(v) ? v : null; } catch { return null; } })() || ['PCS']);
let SATUAN_ADA = [];   // [satuan, jumlah baris] pada data halaman ini
const lolosSatuan = s => !SATUAN_X.has(kunciSatuan(s));
// daftar departemen & satuan dari data master Zahir, supaya filter menampilkan semuanya (bukan hanya yang ada di data periode ini)
let MASTER_F = { co: '', dept: [], satuan: [], memuat: false };
async function muatMasterFilter() {
  const co = coKey(); if (MASTER_F.co === co || MASTER_F.memuat || !st.token) return;
  MASTER_F.memuat = true;
  const ambil = async j => { try { return ((await api('/master/' + j + '?untuk=filter')).results || []).filter(x => x.aktif !== false).map(x => String(x.name || x.code || '').trim()).filter(Boolean); } catch { return []; } };
  try {
    const dept = await ambil('departemen'), satuan = await ambil('satuan');   // berurutan: Zahir memutus permintaan paralel
    if (coKey() !== co) return;
    MASTER_F = { co, dept, satuan, memuat: false };
    if (DATA) { isiPilihan($('#fArea'), gabungArea(DATA), 'Semua ' + labelArea().toLowerCase()); labelAreaBtn(); gambarUlang(); }
  } finally { MASTER_F.memuat = false; }
}
const gabungArea = rows => { const p = pasangan(rows, areaKey, areaNama), ada = new Set(p.map(x => x[0])); const tambah = (MASTER_F.co === coKey() ? MASTER_F.dept : []).filter(n => !ada.has('id:' + n)).map(n => ['id:' + n, n]); return tambah.length ? [...p, ...tambah].sort((a, b) => (a[0] === TANPA) - (b[0] === TANPA) || a[1].localeCompare(b[1], 'id')) : p; };
function isiSatuan(daftar) {
  const m = new Map(); for (const s of daftar) { const k = kunciSatuan(s); m.set(k, (m.get(k) || 0) + 1); }
  if (MASTER_F.co === coKey()) for (const s of MASTER_F.satuan) { const k = kunciSatuan(s); if (!m.has(k)) m.set(k, 0); }
  SATUAN_ADA = [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const sembunyi = SATUAN_ADA.filter(([k]) => SATUAN_X.has(k)).length, tampil_ = SATUAN_ADA.length - sembunyi;
  $('#fSatuanBtn').textContent = !sembunyi ? 'Satuan: semua' : tampil_ <= 2 ? 'Satuan: ' + (SATUAN_ADA.filter(([k]) => !SATUAN_X.has(k)).map(x => x[0]).join(', ') || '(tidak ada)') : `Satuan: ${tampil_} dari ${SATUAN_ADA.length}`;
  $('#fSatuanBtn').classList.toggle('aktif', !!sembunyi);
  if (!$('#fSatuanPop').classList.contains('hide')) gambarSatuan();
}
function gambarSatuan() {
  const q = ($('#fSatQ') || {}).value || '', semua = SATUAN_ADA.every(([k]) => !SATUAN_X.has(k));
  const daftar = SATUAN_ADA.filter(([k]) => k.toLowerCase().includes(q.toLowerCase()));
  const pop = $('#fSatuanPop');
  if (!$('#fSatQ')) pop.innerHTML = `<input type="search" id="fSatQ" placeholder="Cari satuan…" autocomplete="off"><div class="f-pop-l" id="fSatL"></div><div class="f-pop-a"><button type="button" class="btn small" data-sat="semua">Pilih semua</button><button type="button" class="btn small" data-sat="kosong">Kosongkan</button></div>`;
  $('#fSatL').innerHTML = `<label class="semua"><input type="checkbox" data-k="*"${semua ? ' checked' : ''}><span>(Pilih semua)</span></label>` + daftar.map(([k, n]) => `<label><input type="checkbox" data-k="${esc(k)}"${SATUAN_X.has(k) ? '' : ' checked'}><span>${esc(k)}</span><small>${n0(n)}</small></label>`).join('') + (daftar.length ? '' : '<p class="muted small">Tidak ada satuan.</p>');
  $('#fSatL .semua input').indeterminate = !semua && SATUAN_ADA.some(([k]) => !SATUAN_X.has(k));
}
function aturSatuan(fn) { fn(); L.set('satuanX', JSON.stringify([...SATUAN_X])); gambarSatuan(); gambarUlang(); }
$('#fSatuanBtn').onclick = e => { e.stopPropagation(); const pop = $('#fSatuanPop'), buka = pop.classList.contains('hide'); pop.classList.toggle('hide', !buka); $('#fSatuanBtn').setAttribute('aria-expanded', String(buka)); if (buka) { pop.innerHTML = ''; gambarSatuan(); $('#fSatQ').focus(); } };
$('#fSatuanPop').addEventListener('click', e => e.stopPropagation());
$('#fSatuanPop').addEventListener('input', e => { if (e.target.id === 'fSatQ') gambarSatuan(); });
$('#fSatuanPop').addEventListener('change', e => { const k = e.target.dataset && e.target.dataset.k; if (k == null) return;
  aturSatuan(() => { if (k === '*') { if (e.target.checked) SATUAN_X.clear(); else SATUAN_ADA.forEach(([s]) => SATUAN_X.add(s)); } else if (e.target.checked) SATUAN_X.delete(k); else SATUAN_X.add(k); }); });
$('#fSatuanPop').addEventListener('click', e => { const a = e.target.closest('[data-sat]'); if (!a) return; aturSatuan(() => { if (a.dataset.sat === 'semua') SATUAN_X.clear(); else SATUAN_ADA.forEach(([s]) => SATUAN_X.add(s)); }); });
document.addEventListener('click', () => { if (!$('#fSatuanPop').classList.contains('hide')) { $('#fSatuanPop').classList.add('hide'); $('#fSatuanBtn').setAttribute('aria-expanded', 'false'); } });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#fSatuanPop').classList.contains('hide')) { $('#fSatuanPop').classList.add('hide'); $('#fSatuanBtn').focus(); } });

// ---- filter ----
const salesKey = r => r.salesman_id ? 'id:' + r.salesman_id : TANPA;
const salesNama = r => r.nama_salesman || (r.salesman_id ? 'Salesman #' + r.salesman_id : 'Tanpa salesman');
const areaKey = r => r.project_id ? 'id:' + r.project_id : TANPA;
const areaNama = r => r.nama_area || (r.project_id ? labelArea() + ' #' + r.project_id : 'Tanpa ' + labelArea().toLowerCase());
function isiPilihan(sel, pairs, semua) {
  const cur = sel.value;
  if (SEBAGIAN && cur && !pairs.some(p => p[0] === cur)) pairs = [...pairs, [cur, sel.selectedOptions[0].textContent]];
  const ada = new Set(pairs.map(p => p[0]));
  sel.innerHTML = `<option value="">${esc(semua)}</option>` + pairs.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('');
  sel.value = ada.has(cur) ? cur : '';
}
const pasangan = (rows, k, t) => [...new Map(rows.map(r => [k(r), t(r)])).entries()].sort((a, b) => (a[0] === TANPA) - (b[0] === TANPA) || a[1].localeCompare(b[1], 'id'));
function saring(rows, { sales = true, gudang = null, area = true } = {}) {
  const s = $('#fSales').value, g = $('#fGudang').value;
  return rows.filter(r => (!sales || !s || salesKey(r) === s) && (!area || !AREA_PILIH || AREA_PILIH.has(areaKey(r))) && (!gudang || !g || gudang(r) === g));
}
['#fSales', '#fGudang'].forEach(x => $(x).addEventListener('change', () => gambarUlang()));

// ---- filter area: boleh lebih dari satu (seperti filter Excel). AREA_PILIH null = semua area ----
const pilihSatuArea = k => { AREA_PILIH = new Set([k]); labelAreaBtn(); gambarUlang(); };
function labelAreaBtn() {
  const b = $('#fAreaBtn'); if (!b) return; const A = labelArea(), semua = opsiArea();
  const nama = AREA_PILIH ? semua.filter(([k]) => AREA_PILIH.has(k)).map(x => x[1]) : [];
  b.textContent = !AREA_PILIH ? 'Semua ' + A.toLowerCase() : !nama.length ? A + ': (tidak ada)' : nama.length <= 2 ? nama.join(', ') : `${A}: ${nama.length} dari ${semua.length}`;
  b.title = !AREA_PILIH ? 'Saring ' + A.toLowerCase() + ' (boleh lebih dari satu)' : A + ': ' + (nama.join(', ') || '(tidak ada)');
  b.classList.toggle('aktif', !!AREA_PILIH);
  if (!$('#fAreaPop').classList.contains('hide')) gambarArea();
}
function gambarArea() {
  const pop = $('#fAreaPop');
  if (!$('#fAreaQ')) pop.innerHTML = `<input type="search" id="fAreaQ" placeholder="Cari ${esc(labelArea().toLowerCase())}…" autocomplete="off"><div class="f-pop-l" id="fAreaL"></div><div class="f-pop-a"><button type="button" class="btn small" data-ar="semua">Pilih semua</button><button type="button" class="btn small" data-ar="kosong">Kosongkan</button></div>`;
  const q = $('#fAreaQ').value.toLowerCase(), semua = opsiArea(), daftar = semua.filter(([, t]) => t.toLowerCase().includes(q));
  const centang = k => !AREA_PILIH || AREA_PILIH.has(k);
  $('#fAreaL').innerHTML = `<label class="semua"><input type="checkbox" data-k="*"${!AREA_PILIH ? ' checked' : ''}><span>(Pilih semua)</span></label>`
    + daftar.map(([k, t]) => `<label><input type="checkbox" data-k="${esc(k)}"${centang(k) ? ' checked' : ''}><span>${esc(t)}</span></label>`).join('') + (daftar.length ? '' : '<p class="muted small">Tidak ada yang cocok.</p>');
  $('#fAreaL .semua input').indeterminate = !!AREA_PILIH && AREA_PILIH.size > 0;
}
function aturArea(fn) { fn(); if (AREA_PILIH && AREA_PILIH.size === opsiArea().length) AREA_PILIH = null; labelAreaBtn(); gambarUlang(); }
$('#fAreaBtn').onclick = e => { e.stopPropagation(); const pop = $('#fAreaPop'), buka = pop.classList.contains('hide'); pop.classList.toggle('hide', !buka); $('#fAreaBtn').setAttribute('aria-expanded', String(buka)); if (buka) { pop.innerHTML = ''; gambarArea(); $('#fAreaQ').focus(); } };
$('#fAreaPop').addEventListener('click', e => { e.stopPropagation(); const a = e.target.closest('[data-ar]'); if (a) aturArea(() => { AREA_PILIH = a.dataset.ar === 'semua' ? null : new Set(); }); });
$('#fAreaPop').addEventListener('input', e => { if (e.target.id === 'fAreaQ') gambarArea(); });
$('#fAreaPop').addEventListener('change', e => { const k = e.target.dataset && e.target.dataset.k; if (k == null) return;
  aturArea(() => { if (k === '*') AREA_PILIH = e.target.checked ? null : new Set(); else { if (!AREA_PILIH) AREA_PILIH = new Set(opsiArea().map(x => x[0])); if (e.target.checked) AREA_PILIH.add(k); else AREA_PILIH.delete(k); } }); });
document.addEventListener('click', () => { if (!$('#fAreaPop').classList.contains('hide')) { $('#fAreaPop').classList.add('hide'); $('#fAreaBtn').setAttribute('aria-expanded', 'false'); } });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#fAreaPop').classList.contains('hide')) { $('#fAreaPop').classList.add('hide'); $('#fAreaBtn').focus(); } });
$('#fPeriode').addEventListener('change', () => { isiBand(); $('#fKustom').classList.toggle('hide', $('#fPeriode').value !== 'kustom'); if ($('#fPeriode').value === 'kustom' && !$('#fDari').value) { const p = periode(); $('#fDari').value = p.dari; $('#fSampai').value = p.sampai; } tampil(); });
['#fDari', '#fSampai'].forEach(x => $(x).addEventListener('change', () => { if ($('#fDari').value && $('#fSampai').value) tampil(); }));
$('#btnMuat').onclick = () => { LALU.clear(); for (const k of [...CACHE.keys()]) if (k.startsWith(coKey() + '|')) CACHE.delete(k); tampil(); };

// ---- halaman ----
const PAGES = {
  analitik: { judul: 'Analitik & Laporan', cq: 'lap:analitik', sales: true, render: pgAnalitik },
  penawaran: { judul: 'Penawaran Harga', cq: 'lap:penawaran', sales: true, satuan: true, render: pgPenawaran },
  pelanggan: { judul: 'Top 15 Pelanggan per Salesman', cq: 'lap:penjualan', pilih: 'baris', sales: true, render: pgPelanggan },
  barang: { judul: 'Top 15 Barang per Salesman', cq: 'lap:penjualan', pilih: 'baris', sales: true, satuan: true, render: pgBarang },
  diminta: { judul: 'Top 15 Barang Diminta (Pindah Gudang)', cq: 'lap:pindah', gudang: true, render: pgTransfer },
  harga: { judul: 'Harga Jual Barang (Pricelist)', cq: 'lap:harga', tanpaFilter: true, tanpaAuto: true, render: pgHarga },
  pembelian: { judul: 'Top 15 Pembelian per Pemasok', cq: 'lap:pembelian', pilih: 'baris', tanpaArea: true, tanpaAuto: true, render: pgPembelian },
  sample: { judul: 'Sample In / Out / Pemakaian', cq: 'lap:sample', tanpaFilter: true, render: pgSample },
};
const bolehMenu = n => !!IZIN && IZIN.menu.includes(n);
let HAL = null, DATA = null, VIEW = {};
function halaman(id) { $$('.page').forEach(p => p.classList.toggle('hide', p.id !== id)); }
async function rute() {
  if (!st.token) return;
  const seg = location.hash.replace(/^#\/?/, '').split('/')[0];
  const pilih = seg === 'perusahaan' || !st.company;
  $('#pilihCo').classList.toggle('hide', !pilih); $('#app').classList.toggle('hide', pilih);
  if (pilih) { $('#btnBatalCo').classList.toggle('hide', !st.company); if (!st.companies.length) muatPerusahaan(); else { gambarCo($('#coQ').value); $('#coQ').focus(); } return; }
  if (!SET) muatSet();
  if (!IZIN) {
    // izin terakhir di tab ini dipakai langsung (tanpa menunggu server); diperiksa ulang di belakang dan tampilan dibangun ulang bila berubah
    const s = S.get('izin');
    if (s && s.i && s.u === akunKini()) {
      IZIN = s.i; IZIN_AT = 0; pakaiIzin();
      muatIzin().then(beda => { if (beda) { resetData(); rute(); } }).catch(e => { if (e.status === 403) { S.del('izin'); resetData(); IZIN = null; rute(); } });
      return rute();
    }
    halaman('pgDash'); $('#filters').classList.add('hide'); resetData(); HAL = null;
    try { await muatIzin(); } catch (e) { pakaiIzin(); banner(esc(e.message)); return; }
    banner(''); return rute();
  }
  // menu yang tidak diizinkan dialihkan ke menu pertama yang boleh
  const tujuan = seg === 'pengaturan' || (seg === 'akses' && (!IZIN.aktif || IZIN.admin)) ? seg : PAGES[seg] && bolehMenu(seg) ? seg : IZIN.menu.includes('penawaran') ? 'penawaran' : IZIN.menu[0];
  $$('[data-nav]').forEach(a => a.classList.toggle('on', a.dataset.nav === tujuan));
  if (!tujuan) { HAL = null; resetData(); halaman('pgDash'); $('#filters').classList.add('hide'); banner('Peran Anda belum memiliki menu. Hubungi Admin dashboard.'); return; }
  if (tujuan === 'akses') { $('#pageTitle').textContent = 'Tim & Akses'; $('#filters').classList.add('hide'); banner(''); halaman('pgAkses'); bukaAkses(); return; }
  if (tujuan === 'pengaturan') { $('#pageTitle').textContent = 'Pengaturan'; $('#filters').classList.add('hide'); halaman('pgSet'); $('#sArea').value = SET.area; isiDigit(); return; }
  TERAKHIR = tujuan; HAL = PAGES[TERAKHIR];
  if (typeof aturAksiSample === 'function') aturAksiSample();
  $('#pageTitle').textContent = HAL.judul; $('#filters').classList.toggle('hide', !!HAL.tanpaFilter); $('.f-ket').classList.toggle('hide', !!HAL.tanpaFilter); halaman('pgDash');
  $('#fSalesW').classList.toggle('hide', !HAL.sales); $('#fAreaW').classList.toggle('hide', !!HAL.tanpaArea); $('#fGudangW').classList.toggle('hide', !HAL.gudang); $('#fSatuanW').classList.toggle('hide', !HAL.satuan); $('#fSatuanPop').classList.add('hide'); isiBand();
  $('#dCari').value = ''; window.scrollTo(0, 0);
  tampil();
}
window.addEventListener('hashchange', rute);
let NOMOR = 0, MEMUAT = false, SIDIK = '', SEGAR = null;
async function tampil() {
  if (!HAL) return; const no = ++NOMOR, h = HAL;
  WAKTU_MUAT = 0; infoPeriode();
  // data tersimpan di browser (bila ada) ditampilkan seketika; pengambilan dari Zahir tetap berjalan di belakang
  const simpanan = SELESAI.has(kunciData(h.cq)) && CACHE.has(kunciData(h.cq)) ? null : await LOKAL.get(kunciLokal(h)); if (no !== NOMOR) return;
  const dariSimpan = !!(simpanan && Array.isArray(simpanan.rows) && Date.now() - simpanan.at < UMUR_LOKAL), siap = SELESAI.has(kunciData(h.cq)) && CACHE.has(kunciData(h.cq));
  if (!siap) $('#kpis').innerHTML = '<div class="kpi utama load"><span class="kl">Mengambil data dari Zahir… 0%</span><b>&nbsp;</b><div class="pbar"><i style="width:2%"></i></div></div>' + '<div class="kpi load"><span class="kl">&nbsp;</span><b>&nbsp;</b></div>'.repeat(3);
  $('#charts').innerHTML = ''; $('#dBody').innerHTML = ''; $('#dHead').innerHTML = ''; $('#dFoot').innerHTML = ''; $('#dMore').textContent = '';
  // judul, keterangan & pilihan tampilan laporan menu sebelumnya jangan tertinggal selama data menu ini dimuat
  $('#dTitle').textContent = 'Laporan detail'; $('#dSub').innerHTML = ''; $('#dMode').classList.add('hide'); $('#dMode').innerHTML = '';
  MEMUAT = true; SIDIK = ''; SEBAGIAN = false; DATA = null; PERINGATAN = ''; banner('');
  if (dariSimpan) { pasangData(h, simpanan.rows, { simpan: false }); $('#autoInfo').textContent = `Data tersimpan ${jamPendek(simpanan.at)} · memperbarui dari Zahir…`; }
  let digambar = 0;
  const kemajuan = (sementara, n, total, tahap) => {
    if (no !== NOMOR) return;
    const rows = (h.pilih ? sementara[h.pilih] : sementara.rows) || [];
    const pct = tahap === 'daftar' ? 15 : Math.min(99, Math.round((tahap === 'rincian' ? 15 + 85 * n / total : 100 * n / total)));
    const info = (tahap === 'daftar' ? 'Mengambil daftar dokumen' : tahap === 'rincian' ? `Melengkapi rincian (qty) ${n} dari ${total} bagian` : `Memuat ${n} dari ${total} bagian`) + ` · ${pct}%`;
    if (dariSimpan) { $('#autoInfo').textContent = `Data tersimpan ${jamPendek(simpanan.at)} · ${info.toLowerCase()}…`; return; }   // jangan timpa data lengkap tersimpan dengan data parsial
    const judul = $('#kpis .load .kl'); if (judul && !digambar) { judul.textContent = info + '…'; const b = $('#kpis .load .pbar i'); if (b) b.style.width = pct + '%'; }
    // gambar saat data pertama masuk, lalu paling sering tiap 1,5 detik
    if (rows.length && Date.now() - digambar >= 1500) { digambar = Date.now(); SEBAGIAN = true; pasangData(h, rows); }
    if (digambar) banner(`<span class="pbar-t"><span class="pbar"><i style="width:${pct}%"></i></span></span>` + (tahap === 'rincian' ? `${info}… nilai penawaran sudah lengkap, <b>qty per dokumen</b> masih dilengkapi.` : `${info}… angka di layar <b>belum lengkap</b>.`));
  };
  const mulaiMuat = Date.now();
  try {
    // tunggu auto refresh yang masih berjalan, supaya permintaan ke Zahir tidak paralel
    if (SEGAR && !CACHE.has(kunciData(h.cq))) await SEGAR; if (no !== NOMOR) return;
    const j = await ambil(h.cq, kemajuan); if (no !== NOMOR) return; const rows = (h.pilih ? j[h.pilih] : j.rows) || []; pasangPeringatan(j);
    SEBAGIAN = false; pasangData(h, rows); if (dariSimpan) $('#autoInfo').textContent = 'Diperbarui ' + new Date().toLocaleTimeString('id-ID');
    // pembanding diambil setelah periode ini (berurutan, tidak paralel)
    const baru = await muatLalu(h); if (no !== NOMOR) return;
    if (baru) gambarUlang();
    WAKTU_MUAT = Date.now() - mulaiMuat; infoPeriode(); MEMUAT = false;
    muatLatar();   // menu lain dimuat di latar belakang supaya langsung siap saat dibuka
  } catch (e) {
    if (no !== NOMOR) return;
    // gagal memperbarui tapi data tersimpan sudah tampil: biarkan tampil dengan keterangan (kecuali sesi/izin berubah)
    if (dariSimpan && e.status !== 401 && e.status !== 403) { MEMUAT = false; banner(`Menampilkan data tersimpan (${esc(jamPendek(simpanan.at))}). Gagal memperbarui dari Zahir: ${esc(e.message)}`); return; }
    MEMUAT = false; SEBAGIAN = false; DATA = null;
    if (e.status === 403 && IZIN?.aktif) { CACHE.clear(); LALU.clear(); }
    $('#kpis').innerHTML = ''; $('#charts').innerHTML = ''; $('#dBody').innerHTML = ''; $('#dHead').innerHTML = ''; $('#dFoot').innerHTML = ''; $('#dMore').textContent = '';
    banner(`Data tidak bisa diambil: ${esc(e.message)}.` + (h.cq.startsWith('lap:') ? ' Data diambil dari API laporan Zahir; buka Pengaturan → "Cek respons API" untuk melihat jawaban Zahir.' : ''));
  }
}
// peringatan dari server (mis. sebagian jenis dokumen tidak boleh dibaca akun Zahir ini); tetap tampil setelah pembaruan otomatis
let PERINGATAN = '';
const pasangPeringatan = j => { const p = j && Array.isArray(j.peringatan) ? j.peringatan : []; PERINGATAN = p.length ? 'Sebagian data tidak bisa diambil dari Zahir, sisanya tetap ditampilkan.<br>' + p.map(x => '• ' + esc(x)).join('<br>') + '<br>Minta admin Zahir memberi izin <b>lihat</b> dokumen tersebut pada peran akun Zahir Anda.' : ''; };
function pasangData(h, rows, { simpan = true } = {}) {
  DATA = rows; SIDIK = JSON.stringify(rows); banner(PERINGATAN);
  if (simpan && !SEBAGIAN) LOKAL.set(kunciLokal(h), { rows, at: Date.now() });
  // pilihan filter dari data periode ini
  if (h.sales) isiPilihan($('#fSales'), pasangan(rows, salesKey, salesNama), 'Semua salesman');
  isiPilihan($('#fArea'), gabungArea(rows), 'Semua ' + labelArea().toLowerCase()); labelAreaBtn();
  muatMasterFilter();
  if (h.gudang) isiPilihan($('#fGudang'), pasangan(rows, r => r.warehouse_id || TANPA, r => r.nama_gudang || '(tanpa gudang)'), 'Semua gudang tujuan');
  gambarUlang();
}
function gambarUlang() { if (HAL && DATA) HAL.render(DATA); }

// ---- auto refresh ----
// Tiap putaran hanya BULAN BERJALAN yang diambil lalu digabung dengan data yang sudah ada; seluruh periode diambil ulang tiap 5 menit.
// Jeda dihitung SETELAH pengambilan selesai (permintaan tidak menumpuk), memanjang bila Zahir lambat atau error.
const JEDA_AUTO = 3000, JEDA_MAKS = 60000, UMUR_PENUH = 5 * 60 * 1000;
let jeda = JEDA_AUTO;
// bagian periode yang termasuk bulan berjalan; null bila periode tidak memuat bulan ini
function rentangBulanIni(dari, sampai, kini = new Date()) {
  const a = ymd(new Date(kini.getFullYear(), kini.getMonth(), 1)), b = ymd(new Date(kini.getFullYear(), kini.getMonth() + 1, 0));
  const x = dari > a ? dari : a, y = sampai < b ? sampai : b;
  return x <= y ? { dari: x, sampai: y } : null;
}
// ganti baris pada rentang r dengan yang baru. Dokumen yang tanggalnya dipindah ke rentang ini tidak boleh tercatat dua kali.
function gabungBaris(lama, baru, r) {
  const masuk = baru.filter(x => x.tanggal >= r.dari && x.tanggal <= r.sampai), ids = new Set(masuk.map(x => x.transaction_id).filter(Boolean));
  const sisa = lama.filter(x => !(x.tanggal >= r.dari && x.tanggal <= r.sampai) && !ids.has(x.transaction_id));
  return [...sisa.filter(x => !(x.tanggal > r.sampai)), ...masuk, ...sisa.filter(x => x.tanggal > r.sampai)];
}
const bolehSegar = () => $('#fAuto').checked && !!st.token && !!HAL && !HAL.tanpaAuto && !MEMUAT && !document.hidden
  && !$('#app').classList.contains('hide') && !$('#pgDash').classList.contains('hide') && !$$('dialog').some(d => d.open);
async function segarkan() {
  const no = NOMOR, h = HAL, co = coKey(); const { dari, sampai } = periode(); const key = [co, h.cq, dari, sampai].join('|');
  // hasil dibuang bila selama menunggu pengguna pindah halaman/periode/perusahaan, membuka rincian, atau keluar
  const basi = () => no !== NOMOR || h !== HAL || co !== coKey() || !bolehSegar();
  const mulai = Date.now();
  try {
    // data awal belum ada / gagal, atau sudah 5 menit → ambil seluruh periode; selain itu cukup bulan berjalan
    const simpan = SIDIK && CACHE.has(key) ? await CACHE.get(key) : null;
    const penuh = !simpan || mulai - (WAKTU_PENUH.get(key) || 0) >= UMUR_PENUH;
    const r = penuh ? { dari, sampai } : rentangBulanIni(dari, sampai);
    if (!r) {   // periode lampau: tidak ada yang perlu diambil sampai jadwal penuh; pembanding tetap diperiksa
      if (await muatLalu(h) && !basi()) { gambarUlang(); infoPeriode(); }
      jeda = JEDA_AUTO; return;
    }
    let j = penuh ? await ambilBertahap(h.cq.slice(4), dari, sampai, { batal: basi }) : await ambilLap(h.cq.slice(4), r.dari, r.sampai, { segar: true });
    jeda = Math.min(JEDA_MAKS, Math.max(JEDA_AUTO, Date.now() - mulai));
    if (basi()) return;
    if (penuh) WAKTU_PENUH.set(key, mulai);
    else { const k = h.pilih || 'rows'; j = { ...simpan, [k]: gabungBaris(simpan[k] || [], j[k] || [], r) }; }
    CACHE.set(key, Promise.resolve(j));
    const rows = (h.pilih ? j[h.pilih] : j.rows) || []; pasangPeringatan(j);
    const tetapPosisi = fn => { const y = window.scrollY, w = $('.tbl-wrap.rpt'), top = w.scrollTop, kiri = w.scrollLeft; fn(); w.scrollTop = top; w.scrollLeft = kiri; window.scrollTo(0, y); };
    if (JSON.stringify(rows) !== SIDIK) tetapPosisi(() => pasangData(h, rows)); else banner(PERINGATAN);
    const baru = await muatLalu(h); if (basi()) return;
    if (baru) tetapPosisi(gambarUlang);
    infoPeriode();
    $('#autoInfo').textContent = 'Diperbarui ' + new Date().toLocaleTimeString('id-ID');
  } catch (e) {
    if (basi()) return;   // dibatalkan karena pengguna pindah: bukan kegagalan
    if (e.status === 403 && IZIN?.aktif) { resetData(); IZIN = null; rute(); return; }
    jeda = Math.min(JEDA_MAKS, jeda * 2);
    $('#autoInfo').textContent = `Gagal memperbarui, dicoba lagi dalam ${Math.round(jeda / 1000)} detik`;
  }
}
// ---- muat data menu lain di LATAR BELAKANG sejak halaman dibuka: berurutan, satu menu sekaligus, menunggu bila halaman aktif sedang memuat ----
let LATAR = null;
const URUT_LATAR = ['penawaran', 'pelanggan', 'sample', 'diminta', 'analitik'];
function muatLatar() {
  if (LATAR || !st.token || !IZIN) return;
  LATAR = (async () => {
    for (const id of URUT_LATAR) {
      const h = PAGES[id]; if (!h || !bolehMenu(id)) continue;
      for (let i = 0; i < 600 && (MEMUAT || SEGAR); i++) await new Promise(x => setTimeout(x, 500));   // jangan bersamaan dengan halaman aktif
      const key = kunciData(h.cq); if (!st.token || CACHE.has(key)) continue;
      try { const j = await ambil(h.cq); const rows = (h.pilih ? j[h.pilih] : j.rows) || []; if (kunciData(h.cq) === key) LOKAL.set(kunciLokal(h), { rows, at: Date.now() }); } catch {}
    }
  })().finally(() => { LATAR = null; });
}
async function putaranAuto() {
  if (!document.hidden) await periksaIzin();
  if (bolehSegar() && !LATAR) { SEGAR = segarkan(); await SEGAR; SEGAR = null; }
  setTimeout(putaranAuto, jeda);
}
$('#fAuto').checked = L.get('auto') !== '0';
$('#fAuto').addEventListener('change', e => { L.set('auto', e.target.checked ? '1' : '0'); jeda = JEDA_AUTO; $('#autoInfo').textContent = ''; });
setTimeout(putaranAuto, JEDA_AUTO);

// ---- tombol bandingkan periode (berlaku di semua menu) ----
const tandaiBanding = () => { $('#btnBanding').setAttribute('aria-pressed', String(BANDING)); $('#btnBanding').classList.toggle('primary', BANDING); isiBand(); };
$('#fBand').onchange = () => {
  BAND = $('#fBand').value; L.set('band', BAND); isiBand();
  awalKustom(); tampil();
};
// rentang pembanding pilihan sendiri: awalnya tanggal setara tahun lalu
function awalKustom() {
  if (BAND !== 'kustom' || ($('#fBDari').value && $('#fBSampai').value)) return;
  const p = periode(), h = ymd(new Date()), akhir = p.sampai < h ? p.sampai : h;
  $('#fBDari').value = geserBulan(p.dari, -12); $('#fBSampai').value = geserBulan(akhir < p.dari ? p.sampai : akhir, -12, true);
  L.set('bandRentang', $('#fBDari').value + '|' + $('#fBSampai').value);
}
['#fBDari', '#fBSampai'].forEach(x => $(x).addEventListener('change', () => { L.set('bandRentang', $('#fBDari').value + '|' + $('#fBSampai').value); if ($('#fBDari').value && $('#fBSampai').value) tampil(); }));
{ const [a, b] = (L.get('bandRentang') || '|').split('|'); $('#fBDari').value = a || ''; $('#fBSampai').value = b || ''; awalKustom(); }
$('#btnBanding').onclick = () => { BANDING = !BANDING; L.set('banding', BANDING ? '1' : '0'); tandaiBanding(); tampil(); };
tandaiBanding();

// 1) Penawaran harga — per salesman × area
let TREN_J = ['sales', 'dept', 'total'].includes(L.get('trenJ')) ? L.get('trenJ') : 'sales';   // grafik jumlah penawaran
const daftarBarang = r => (r.items || []).map(x => x.nama_produk || x.kode_produk).filter(Boolean);
// baris barang di dalam penawaran (satu baris per dokumen × barang), dengan data dokumennya
const barisBarang = rr => rr.flatMap(d => (d.items || []).map(x => ({ ...x, tanggal: d.tanggal, nomor: d.nomor, transaction_id: d.transaction_id, contact_id: d.contact_id, nama_pelanggan: d.nama_pelanggan, kode_pelanggan: d.kode_pelanggan, salesman_id: d.salesman_id, nama_salesman: d.nama_salesman, project_id: d.project_id, nama_area: d.nama_area, status: d.status })));
// rincian dokumen penawaran: siapa pelanggannya dan barang apa saja
function rincianPenawaran(judul, rr) {
  const A = labelArea();
  rincian(judul, `${n0(rr.length)} penawaran · ${n0(new Set(rr.map(r => r.contact_id)).size)} pelanggan · ${n0(new Set(barisBarang(rr).map(x => x.product_id)).size)} jenis barang`,
    [{ k: 'tanggal', label: 'Tanggal', fmt: tgl, cls: 'nw' }, { k: 'nomor', label: 'Nomor', cls: 'nw' }, { k: 'nama_pelanggan', label: 'Pelanggan' }, { k: 's', label: 'Salesman', v: salesNama }, { k: 'a', label: A, v: areaNama },
      { k: 'barang', label: 'Barang ditawarkan', v: r => daftarBarang(r).join(', ') || (r.qty_belum ? '(belum termuat)' : '') }, { k: 'jumlah_item', label: 'Item', num: true, v: r => (r.items || []).length, fmt: n0, total: true }],
    [...rr].sort((a, b) => String(b.tanggal).localeCompare(String(a.tanggal))));
}
function rincianBarangTawar(judul, bb) {
  rincian(judul, `${n0(new Set(bb.map(x => x.transaction_id)).size)} penawaran · ${n0(new Set(bb.map(x => x.contact_id)).size)} pelanggan`,
    [{ k: 'tanggal', label: 'Tanggal', fmt: tgl, cls: 'nw' }, { k: 'nomor', label: 'Nomor', cls: 'nw' }, { k: 'nama_pelanggan', label: 'Pelanggan' }, { k: 's', label: 'Salesman', v: salesNama }, { k: 'qty', label: 'Qty', num: true, fmt: qf, total: true }, { k: 'satuan', label: 'Satuan' }],
    [...bb].sort((a, b) => String(b.tanggal).localeCompare(String(a.tanggal))));
}
function pgPenawaran(all) {
  const rows = saring(all), A = labelArea();
  const pel = new Set(rows.map(r => r.contact_id)).size;
  const st0 = group(rows, r => r.status || '—', (r, k) => ({ k, n: 0 }), (g) => g.n++).sort((a, b) => b.n - a.n).map(g => `${esc(g.k)} ${n0(g.n)}`).join(' · ');
  const semuaB = barisBarang(rows); isiSatuan(semuaB.map(x => x.satuan));
  const brg = semuaB.filter(x => lolosSatuan(x.satuan)), adaItem = rows.some(r => r.items), belum = rows.filter(r => !r.items && r.qty_belum).length;
  const B = banding(rows), jenisB = rr => new Set(barisBarang(rr).map(x => x.product_id)).size;
  $('#kpis').innerHTML = kpi('Jumlah penawaran', n0(rows.length), st0, '', { hero: true, ikon: 'dok', spark: seri(rows, () => 1), banding: B(rr => rr.length, n0) })
    + kpi('Pelanggan ditawari', n0(pel), new Set(rows.map(salesKey)).size + ' salesman', '', { ikon: 'orang', warna: '#E39B2C', banding: B(banyak(r => r.contact_id), n0) })
    + kpi('Barang ditawarkan', adaItem ? n0(new Set(semuaB.map(x => x.product_id)).size) : '…', adaItem ? 'jenis barang' : 'rincian barang sedang dimuat', '', { ikon: 'kotak', warna: '#2E9E5B', banding: adaItem ? B(jenisB, n0) : '' });
  const perSales = group(rows, salesKey, r => ({ key: salesKey(r), label: salesNama(r), value: 0, n: 0 }), (g, r) => { g.value++; g.n++; });
  const satuSales = !!$('#fSales').value, satuArea = !!AREA_PILIH && AREA_PILIH.size === 1;
  const pa = group(rows, areaKey, r => ({ key: areaKey(r), label: areaNama(r), value: 0, n: 0 }), (g, r) => { g.value++; g.n++; });
  const modeDari = v => v === 'sales' && !satuSales ? 'sales' : v === 'dept' && !satuArea ? 'dept' : 'total';
  const segTren = (id, m) => segHtml(id, [['sales', 'Per salesman'], ['dept', 'Per ' + A.toLowerCase()], ['total', 'Total']], m);
  const subMode = (m, akhir) => (m === 'sales' ? 'Komparasi per salesman' : m === 'dept' ? `Komparasi per ${A.toLowerCase()}` : satuSales ? $('#fSales').selectedOptions[0].textContent : 'Semua salesman') + akhir;
  // grafik tren nilai & jumlah penawaran: Per salesman / Per departemen (satu warna per seri) atau Total (bisa dibandingkan dengan periode lalu)
  const modeJ = modeDari(TREN_J);
  const metB = VIEW.penawaranB === 'qty' ? 'qty' : 'frek', fmtB = metB === 'nilai' ? rpS : metB === 'qty' ? qf : v => n0(v) + '×', fullB = metB === 'nilai' ? rp : metB === 'qty' ? v => qf(v) + ' qty' : v => n0(v) + ' penawaran';
  const sembunyi = SATUAN_ADA.filter(([k]) => SATUAN_X.has(k)).map(x => x[0]);
  $('#charts').innerHTML = card('cJ', 'Jumlah penawaran', subMode(modeJ, ' · klik bulan untuk melihat pelanggan & barang yang ditawarkan'), `<div class="alat-t">${segTren('gTrenJ', modeJ)}${pilihGrafik()}<button type="button" class="btn small" id="btnRinciJ">Lihat semua</button></div>`, 'span2')
    + card('cPP', 'Top 15 pelanggan', `Menurut jumlah penawaran · warna = salesman · klik untuk melihat penawarannya`)
    + card('cPB', 'Top 15 barang yang sering ditawarkan', (metB === 'frek' ? 'Frekuensi = jumlah penawaran yang memuat barang itu' : metB === 'qty' ? 'Total qty ditawarkan' : 'Nilai ditawarkan') + ' · klik untuk melihat penawarannya' + (sembunyi.length ? ` · satuan disembunyikan: ${esc(sembunyi.join(', '))}` : ''), segHtml('gMetB', [['frek', 'Frekuensi'], ['qty', 'Qty']], metB))
    + card('cA', 'Jumlah penawaran per salesman', 'Klik salesman untuk menyaring', segHtml('gTampilS', [['kolom', 'Batang'], ['donat', 'Donat'], ['daftar', 'Daftar']], TAMPIL_S)) + card('cD', `Porsi per ${A.toLowerCase()}`, 'Klik untuk menyaring');
  const pilihSales = k => { $('#fSales').value = k; gambarUlang(); }, pilihArea = pilihSatuArea;
  const grafikMode = (sel, m, nilaiFn, o) => { const el = $(sel);
    if (m === 'sales') { el.innerHTML = trenSalesman(rows, nilaiFn, { ...o, el: sel }); ikatBars(el, pilihSales); }
    else if (m === 'dept') { el.innerHTML = trenSalesman(rows, nilaiFn, { ...o, el: sel, kunci: areaKey, nama: areaNama, info: null }); ikatBars(el, pilihArea); }
    else el.innerHTML = tren(rows, nilaiFn, { ...o.total, el: sel, rowsLalu: saring(dataLalu()?.rows || []) });
    return el; };
  const cj = grafikMode('#cJ .card-b', modeJ, () => 1, { fmt: n0, full: v => n0(v) + ' penawaran', bulat: true, total: { fmt: n0, full: v => n0(v) + ' penawaran', label: 'Jumlah penawaran', warna: '#E8503A', bulat: true } });
  ikatBulan(cj, k => rincianPenawaran('Penawaran ' + namaBulan(k), rows.filter(dalamBulan(k))));
  $('#btnRinciJ').onclick = () => rincianPenawaran('Semua penawaran', rows);
  const ubahMode = (v, set) => { set(v); if (v === 'sales') $('#fSales').value = ''; if (v === 'dept') { AREA_PILIH = null; labelAreaBtn(); } gambarUlang(); };
  onSeg('gTrenJ', v => ubahMode(v, x => { TREN_J = x; L.set('trenJ', x); }));
  // top 15 pelanggan menurut jumlah penawaran, dipecah per salesman
  const perPel = group(rows, r => r.contact_id, r => ({ key: r.contact_id, label: r.nama_pelanggan || '(tanpa nama)', sub: r.kode_pelanggan || '', value: 0, nilai: 0, rr: [], bagian: new Map() }), (g, r) => { g.value++; g.nilai += num(r.nilai); g.rr.push(r); const k = salesKey(r); g.bagian.set(k, (g.bagian.get(k) || 0) + 1); });
  const t15P = teratas(perPel, g => g.value * 1e15 + g.nilai), namaS = new Map(rows.map(r => [salesKey(r), salesNama(r)]));
  const cpp = $('#cPP .card-b'); cpp.innerHTML = barsTumpuk(t15P, namaS, { fmt: n0, full: v => n0(v) + ' penawaran' });
  ikatBars(cpp, k => { const g = perPel.find(x => String(x.key) === k); rincianPenawaran('Penawaran untuk ' + (g ? g.label : ''), rows.filter(r => String(r.contact_id) === k)); });
  cpp.querySelectorAll('[data-g]').forEach(x => { x.onclick = () => pilihSales(x.dataset.g); });
  // top 15 barang yang paling sering ditawarkan (filter satuan berlaku di sini)
  const perB = group(brg, x => x.product_id, x => ({ key: x.product_id, label: x.nama_produk || x.kode_produk || '(tanpa nama)', kode: x.kode_produk, satuan: x.satuan, dok: new Set(), pel: new Set(), qty: 0, nilai: 0, it: [] }), (g, x) => { g.dok.add(x.transaction_id); g.pel.add(x.contact_id); g.qty += num(x.qty); g.nilai += num(x.nilai); g.it.push(x); });
  const nilaiB = g => metB === 'frek' ? g.dok.size : metB === 'qty' ? g.qty : g.nilai, t15B = teratas(perB, nilaiB);
  const cpb = $('#cPB .card-b');
  cpb.innerHTML = !adaItem ? `<div class="empty">${rows.length ? 'Rincian barang penawaran sedang dimuat…' : 'Tidak ada data pada periode ini.'}</div>`
    : bars(t15B.map(g => ({ key: g.key, label: g.label, sub: [g.kode, g.satuan, n0(g.pel.size) + ' pelanggan'].filter(Boolean).join(' · '), value: nilaiB(g) })), { fmt: fmtB, full: fullB, avatar: 'kotak', warna: 'var(--green)', porsi: metB !== 'frek', totalSemua: metB === 'qty' ? brg.reduce((s, x) => s + num(x.qty), 0) : 0, kosong: semuaB.length ? 'Semua barang tersaring oleh filter satuan.' : undefined });
  ikatBars(cpb, k => { const bb = brg.filter(x => String(x.product_id) === k); rincianBarangTawar(bb[0] ? (bb[0].nama_produk || bb[0].kode_produk) : 'Barang', bb); });
  onSeg('gMetB', v => { VIEW.penawaranB = v; gambarUlang(); });
  const fJ = { fmt: n0, full: v => n0(v) + ' penawaran' };
  const cd = $('#cD .card-b'); cd.innerHTML = donut(pa, { ...fJ, judulTengah: 'Total' }); ikatBars(cd, pilihArea);
  const ca = $('#cA .card-b'), dataS = teratas(perSales, g => g.value, 50);
  ca.innerHTML = TAMPIL_S === 'daftar' ? bars(dataS, { ...fJ, avatar: 'inisial' }) : TAMPIL_S === 'donat' ? donut(dataS, { ...fJ, judulTengah: 'Total' }) : kolom(dataS, { ...fJ, el: '#cA .card-b' });
  ikatBars(ca, pilihSales); onSeg('gTampilS', v => { TAMPIL_S = v; L.set('tampilS', v); gambarUlang(); });
  const mode = VIEW.penawaran || 'dok';
  const opsi = { opts: [['dok', 'Per dokumen'], ['pel', 'Per pelanggan'], ['brg', 'Per barang'], ['sa', `Per salesman × ${A.toLowerCase()}`]], val: mode, fn: v => { VIEW.penawaran = v; pgPenawaran(all); } };
  const subBelum = belum ? `Barang ${n0(belum)} dokumen belum termuat, jadi daftar barang belum lengkap.` : undefined;
  if (mode === 'sa') {
    const g = group(rows, r => salesKey(r) + '|' + areaKey(r), r => ({ sales: salesNama(r), area: areaNama(r), n: 0, pel: new Set(), nilai: 0, rr: [] }), (g, r) => { g.n++; g.pel.add(r.contact_id); g.nilai += num(r.nilai); g.rr.push(r); });
    laporan({ judul: 'Penawaran per salesman × ' + A.toLowerCase(), mode: opsi, rows: g.sort((a, b) => a.sales.localeCompare(b.sales, 'id') || b.nilai - a.nilai),
      cols: [{ k: 'sales', label: 'Salesman' }, { k: 'area', label: A }, { k: 'n', label: 'Penawaran', num: true, fmt: n0, total: true }, { k: 'pel', label: 'Pelanggan', num: true, v: r => r.pel.size, fmt: n0 }] });
  } else if (mode === 'pel') {
    laporan({ judul: 'Penawaran per pelanggan', sub: 'Urut menurut jumlah penawaran. Klik baris untuk melihat penawaran & barangnya.', mode: opsi, rows: teratas(perPel, g => g.value * 1e15 + g.nilai, 1e9).map((g, i) => ({ ...g, rank: i + 1, brg: new Set(barisBarang(rows.filter(r => r.contact_id === g.key)).map(x => x.product_id)).size, sl: [...g.bagian].sort((a, b) => b[1] - a[1]).map(([k]) => namaS.get(k)).join(', ') })),
      klik: g => rincianPenawaran('Penawaran untuk ' + g.label, rows.filter(r => r.contact_id === g.key)),
      cols: [{ k: 'rank', label: '#', num: true }, { k: 'sub', label: 'Kode', cls: 'nw', v: g => g.sub.split(' · ')[0] }, { k: 'label', label: 'Pelanggan' }, { k: 'sl', label: 'Salesman' }, { k: 'value', label: 'Penawaran', num: true, fmt: n0, total: true }, { k: 'brg', label: 'Jenis barang', num: true, fmt: n0 }] });
  } else if (mode === 'brg') {
    laporan({ judul: 'Barang yang ditawarkan', sub: (subBelum ? subBelum + ' ' : '') + 'Urut menurut frekuensi. Filter satuan berlaku. Klik baris untuk melihat penawarannya.', mode: opsi, rows: teratas(perB, g => g.dok.size * 1e15 + g.nilai, 1e9).map((g, i) => ({ ...g, rank: i + 1 })),
      klik: g => rincianBarangTawar(g.label, brg.filter(x => x.product_id === g.key)),
      cols: [{ k: 'rank', label: '#', num: true }, { k: 'kode', label: 'Kode', cls: 'nw' }, { k: 'label', label: 'Barang' }, { k: 'dok', label: 'Penawaran', num: true, v: g => g.dok.size, fmt: n0, total: true }, { k: 'pel', label: 'Pelanggan', num: true, v: g => g.pel.size, fmt: n0 }, { k: 'qty', label: 'Qty', num: true, fmt: qf, total: true }, { k: 'satuan', label: 'Satuan' }] });
  } else laporan({ judul: 'Daftar penawaran harga', mode: opsi, rows: [...rows].sort((a, b) => String(b.tanggal).localeCompare(String(a.tanggal))), klik: r => rincianPenawaran('Penawaran ' + (r.nomor || ''), [r]),
    cols: [{ k: 'tanggal', label: 'Tanggal', fmt: tgl, cls: 'nw' }, { k: 'nomor', label: 'Nomor', cls: 'nw' }, { k: 'nama_pelanggan', label: 'Pelanggan' }, { k: 'sales', label: 'Salesman', v: salesNama }, { k: 'area', label: A, v: areaNama }, { k: 'status', label: 'Status', html: r => r.status ? `<span class="st st-${esc(String(r.status).toLowerCase().replace(/[^a-z]/g, ''))}">${esc(r.status)}</span>` : '' }, { k: 'barang', label: 'Barang', v: r => { const d = daftarBarang(r); return d.length > 2 ? d.slice(0, 2).join(', ') + ` +${d.length - 2}` : d.join(', '); } }, { k: 'qty', label: 'Qty', num: true, v: r => r.qty_belum ? '' : r.qty, fmt: v => v === '' ? '…' : qf(v), total: true }],
    sub: rows.some(r => r.qty_belum) ? `Qty ${n0(rows.filter(r => r.qty_belum).length)} dokumen belum termuat (tanda …), jadi total qty belum lengkap.` : 'Klik baris untuk melihat barang yang ditawarkan.' });
}

// 2 & 3) Top 15 pelanggan / barang per salesman (faktur penjualan)
function pgTopJual(all, jenis) {
  const isP = jenis === 'pelanggan', A = labelArea();
  if (!isP) isiSatuan(saring(all).map(r => r.satuan));
  const rows = isP ? saring(all) : saring(all).filter(r => lolosSatuan(r.satuan));   // top barang: filter satuan berlaku ke seluruh halaman
  const kunci = isP ? r => r.contact_id || TANPA : r => r.product_id || TANPA;
  const nama = isP ? r => r.nama_pelanggan || '(tanpa nama)' : r => r.nama_produk || '(tanpa nama)';
  const kode = isP ? r => r.kode_pelanggan : r => r.kode_produk;
  const metrik = VIEW[jenis + 'M'] || (isP ? 'nilai' : 'qty');   // top barang: bawaan menurut qty terjual
  const total = rows.reduce((s, r) => s + num(r.nilai), 0), faktur = new Set(rows.map(r => r.transaction_id)).size;
  const buat = (rr) => group(rr, kunci, r => ({ key: kunci(r), kode: kode(r), nama: nama(r), kelompok: r.kelompok, satuan: r.satuan, nilai: 0, qty: 0, fk: new Set(), sl: new Map(), ar: new Map(), lawan: new Set(), akhir: '' }),
    (g, r) => { g.nilai += num(r.nilai); g.qty += num(r.qty); g.fk.add(r.transaction_id); g.sl.set(salesNama(r), (g.sl.get(salesNama(r)) || 0) + num(r.nilai)); g.ar.set(areaNama(r), (g.ar.get(areaNama(r)) || 0) + num(r.nilai)); g.lawan.add(isP ? r.product_id : r.contact_id); if (r.tanggal > g.akhir) g.akhir = r.tanggal; });
  const semua = buat(rows); const t15 = teratas(semua, g => g[metrik]);
  const porsi = t15.reduce((s, g) => s + g.nilai, 0);
  const utama = m => [...m.entries()].sort((a, b) => b[1] - a[1]).map(x => x[0]);
  const B = banding(rows), porsiTop = rr => { const t = jumlah('nilai')(rr); return t ? teratas(buat(rr), g => g[metrik]).reduce((s, g) => s + g.nilai, 0) / t * 100 : null; };
  $('#kpis').innerHTML = kpi(metrik === 'qty' ? 'Qty terjual' : 'Penjualan', metrik === 'qty' ? qf(rows.reduce((s, r) => s + num(r.qty), 0)) : rpS(total), metrik === 'qty' ? rpS(total) + ' penjualan' : 'sebelum pajak', rp(total), { hero: true, ikon: metrik === 'qty' ? 'tumpuk' : 'uang', spark: seri(rows, r => num(metrik === 'qty' ? r.qty : r.nilai)), banding: B(jumlah(metrik === 'qty' ? 'qty' : 'nilai'), metrik === 'qty' ? qf : rpS) })
    + kpi('Faktur', n0(faktur), 'faktur penjualan', '', { ikon: 'dok', warna: '#E8503A', spark: seri(rows, unik(r => r.transaction_id)), banding: B(banyak(r => r.transaction_id), n0) })
    + kpi(isP ? 'Pelanggan membeli' : 'Barang terjual', n0(semua.length), isP ? '' : 'jenis barang', '', { ikon: isP ? 'orang' : 'kotak', warna: '#2E9E5B', banding: B(banyak(kunci), n0) })
    + kpi('Porsi top 15', pc(porsi, total), rpS(porsi) + ' dari total', '', { id: 'kPorsi', klik: dataLalu() && !dataLalu().gagal ? `Klik untuk melihat ${isP ? 'pelanggan' : 'barang'} mana yang membuat porsi naik/turun` : '', ikon: 'persen', warna: '#E39B2C', banding: B(porsiTop, v => persenAngka(v) + '%', true) });
  klikKartu('#kPorsi.klik', () => detailPembanding({ rows, buat, metrik, isP, filterLalu: isP ? null : r => lolosSatuan(r.satuan) }));
  const komp = VIEW[jenis + 'K'] || 'sales';   // top pelanggan: komparasi per salesman / per departemen (warna berbeda)
  const tools = `<div class="alat-t">${isP ? segHtml(jenis + 'Komp', [['sales', 'Per salesman'], ['dept', 'Per ' + A.toLowerCase()]], komp) : ''}${segHtml(jenis + 'Met', isP ? [['nilai', 'Nilai'], ['qty', 'Qty']] : [['qty', 'Qty terjual'], ['nilai', 'Nilai']], metrik)}</div>`;
  const perSales = group(rows, salesKey, r => ({ key: salesKey(r), label: salesNama(r), value: 0, n: new Set() }), (g, r) => { g.value += num(r.nilai); g.n.add(kunci(r)); });
  $('#charts').innerHTML = card('cA', `Top 15 ${isP ? 'pelanggan' : 'barang'}` + ($('#fSales').value ? ' — ' + $('#fSales').selectedOptions[0].textContent : ''), isP ? `Dari faktur penjualan · warna = ${komp === 'dept' ? A.toLowerCase() : 'salesman'} · klik batang untuk melihat fakturnya` : 'Dari faktur penjualan. Klik batang untuk melihat fakturnya.' + (SATUAN_X.size && SATUAN_ADA.some(([k]) => SATUAN_X.has(k)) ? ` Satuan disembunyikan: ${esc(SATUAN_ADA.filter(([k]) => SATUAN_X.has(k)).map(x => x[0]).join(', '))}.` : ''), tools) + card('cB', 'Porsi penjualan per salesman', 'Klik salesman untuk melihat top 15-nya') + card('cT', metrik === 'qty' ? 'Tren qty terjual' : 'Tren penjualan', 'Per ' + (((new Date(periode().sampai) - new Date(periode().dari)) / 864e5) <= 45 ? 'hari' : 'bulan'), pilihGrafik(), 'span2');
  const fmt = metrik === 'qty' ? qf : rpS, full = metrik === 'qty' ? v => qf(v) + ' qty' : rp;
  const ca = $('#cA .card-b'); const lihat = k => rincianJual(rows.filter(r => kunci(r) === k), isP, jenis);
  if (isP) {
    const kK = komp === 'dept' ? areaKey : salesKey, nK = komp === 'dept' ? areaNama : salesNama, kelompok = new Map(), dalam = new Set(t15.map(g => g.key)), bagian = new Map(t15.map(g => [g.key, new Map()]));
    for (const r of rows) { const k = kunci(r); if (!dalam.has(k)) continue; const gk = kK(r); kelompok.set(gk, nK(r)); const m = bagian.get(k); m.set(gk, (m.get(gk) || 0) + num(metrik === 'qty' ? r.qty : r.nilai)); }
    ca.innerHTML = barsTumpuk(t15.map(g => ({ key: g.key, label: g.nama, sub: g.kode || '', value: g[metrik], bagian: bagian.get(g.key) })), kelompok, { fmt, full, namaKelompok: komp === 'dept' ? A : 'Salesman' });
    ikatBars(ca, lihat);
    ca.querySelectorAll('[data-g]').forEach(x => { x.onclick = () => { if (komp === 'dept') return pilihSatuArea(x.dataset.g); $('#fSales').value = x.dataset.g; gambarUlang(); }; });
    onSeg(jenis + 'Komp', v => { VIEW[jenis + 'K'] = v; pgTopJual(all, jenis); });
  } else { ca.innerHTML = bars(t15.map(g => ({ key: g.key, label: g.nama, sub: [g.kode, g.satuan].filter(Boolean).join(' · '), value: g[metrik] })), { fmt, full, avatar: 'kotak', totalSemua: metrik === 'qty' ? rows.reduce((s, r) => s + num(r.qty), 0) : total }); ikatBars(ca, lihat); }
  onSeg(jenis + 'Met', v => { VIEW[jenis + 'M'] = v; pgTopJual(all, jenis); });
  if (!isP) {
    muatStokMin(t15.map(g => g.key));
    const daftar = t15.map(g => ({ g, s: stokMin(g.key) })).filter(x => x.s && x.s.minimum > 0).sort((a, b) => pctStok(a.s) - pctStok(b.s));
    const belum = t15.some(g => STOK_MIN_P && !STOK_MIN.has(coKey() + '|' + g.key));
    $('#charts').insertAdjacentHTML('beforeend', card('cS', 'Peringatan stok minimum', 'Barang di Top 15 · stok semua gudang dibanding stok minimum di Zahir · merah = di bawah minimum, kuning = ≤ 120% minimum'));
    const kurang = daftar.filter(x => pctStok(x.s) <= 1.2);
    $('#cS .card-b').innerHTML = belum && !daftar.length ? '<div class="empty">Mengambil stok dari Zahir…</div>'
      : !daftar.length ? '<div class="empty">Stok minimum belum diisi di Zahir untuk barang-barang ini.</div>'
      : `<p class="muted small">${kurang.length ? `<b>${n0(kurang.length)}</b> barang laris perlu diisi ulang.` : 'Semua barang laris di atas stok minimum.'}</p><ol class="stokmin">` + daftar.map(({ g, s }) => { const st = statusStok(s); return `<li class="${st.c}"><span><b>${esc(g.nama)}</b><small>${esc([g.kode, s.satuan].filter(Boolean).join(' · '))}</small></span><span class="nw">${qf(s.tersedia)} / min ${qf(s.minimum)}</span><i>${esc(st.t)}</i></li>`; }).join('') + '</ol>';
  }
  const cb = $('#cB .card-b'); const pilihS = k => { $('#fSales').value = k; gambarUlang(); };
  cb.innerHTML = donut(perSales, { judulTengah: 'Penjualan' }); ikatBars(cb, pilihS);
  $('#cT .card-b').innerHTML = tren(rows, r => num(metrik === 'qty' ? r.qty : r.nilai), metrik === 'qty' ? { fmt: qf, full: v => qf(v) + ' qty', label: 'Qty terjual', warna: '#2E9E5B', hitung: r => r.transaction_id, rowsLalu: saring(dataLalu()?.rows || []) } : { label: 'Penjualan', hitung: r => r.transaction_id, rowsLalu: saring(dataLalu()?.rows || []) });
  // laporan detail
  const mode = VIEW[jenis] || 'top';
  const opsi = { opts: [['top', 'Top 15'], ['sales', 'Top 15 per salesman'], ['semua', 'Semua']], val: mode, fn: v => { VIEW[jenis] = v; pgTopJual(all, jenis); } };
  const colsDasar = [
    { k: 'kode', label: 'Kode', cls: 'nw' }, { k: 'nama', label: isP ? 'Pelanggan' : 'Barang' },
    ...(isP ? [] : [{ k: 'kelompok', label: 'Kelompok' }]),
    { k: 'sl', label: 'Salesman', v: r => utama(r.sl).join(', ') }, { k: 'ar', label: A, v: r => utama(r.ar).slice(0, 3).join(', ') + (r.ar.size > 3 ? ` +${r.ar.size - 3}` : '') },
    { k: 'fk', label: 'Faktur', num: true, v: r => r.fk.size, fmt: n0, total: true }, { k: 'lawan', label: isP ? 'Jenis barang' : 'Pelanggan', num: true, v: r => r.lawan.size, fmt: n0 },
    { k: 'qty', label: 'Qty', num: true, fmt: qf, total: true }, ...(isP ? [] : [{ k: 'satuan', label: 'Satuan' },
      { k: 'stok', label: 'Stok', num: true, v: r => stokMin(r.key)?.tersedia ?? '', fmt: v => v === '' ? '—' : qf(v) },
      { k: 'stokSt', label: 'Status stok', v: r => statusStok(stokMin(r.key))?.t || '', html: r => { const st = statusStok(stokMin(r.key)); return st ? `<span class="st st-stok-${st.c || 'na'}">${esc(st.t)}</span>` : '<span class="muted">—</span>'; } }]),
    { k: 'nilai', label: 'Nilai', num: true, fmt: rp, total: true }, { k: 'porsi', label: 'Porsi', num: true, v: r => total ? r.nilai / total * 100 : 0, fmt: v => persenAngka(v) + '%' }, { k: 'akhir', label: 'Terakhir', fmt: tgl, cls: 'nw' }];
  const klik = r => lihat(r.key);
  if (mode === 'sales') {
    const out = [];
    for (const s of teratas(perSales, g => g.value, 999)) { const rr = rows.filter(r => salesKey(r) === s.key); const tt = teratas(buat(rr), g => g[metrik]); tt.forEach((g, i) => out.push({ ...g, salesman: s.label, rank: i + 1, _s: s.key, _grp: i === 0 })); }
    laporan({ judul: `Top 15 ${isP ? 'pelanggan' : 'barang'} per salesman`, sub: 'Urut per salesman; peringkat di dalam salesman. Nilai = penjualan oleh salesman itu.', mode: opsi, rows: out,
      klik: r => rincianJual(rows.filter(x => kunci(x) === r.key && salesKey(x) === r._s), isP, jenis),
      cols: [{ k: 'salesman', label: 'Salesman', html: r => r.rank === 1 ? `<b>${esc(r.salesman)}</b>` : '' }, { k: 'rank', label: '#', num: true }, ...colsDasar.filter(c => c.k !== 'sl' && c.k !== 'porsi')] });
  } else {
    const list = mode === 'top' ? t15 : teratas(semua, g => g[metrik], 1e9);
    laporan({ judul: mode === 'top' ? `Top 15 ${isP ? 'pelanggan' : 'barang'}` : `Semua ${isP ? 'pelanggan' : 'barang'}`, sub: 'Diurutkan menurut ' + (metrik === 'qty' ? 'qty' : 'nilai') + ' penjualan. Klik baris untuk melihat fakturnya.', mode: opsi, klik,
      rows: list.map((g, i) => ({ ...g, rank: i + 1 })), cols: [{ k: 'rank', label: '#', num: true }, ...colsDasar] });
  }
}
function rincianJual(rr, isP, jenis) {
  if (!rr.length) return; const r0 = rr[0];
  rincian(isP ? r0.nama_pelanggan : r0.nama_produk, `${isP ? r0.kode_pelanggan : r0.kode_produk} · ${n0(new Set(rr.map(r => r.transaction_id)).size)} faktur · ${rp(rr.reduce((s, r) => s + num(r.nilai), 0))}`,
    [{ k: 'tanggal', label: 'Tanggal', fmt: tgl, cls: 'nw' }, { k: 'no_invoice', label: 'No. faktur', cls: 'nw' }, ...(isP ? [{ k: 'nama_produk', label: 'Barang' }] : [{ k: 'nama_pelanggan', label: 'Pelanggan' }]), { k: 's', label: 'Salesman', v: salesNama }, { k: 'a', label: labelArea(), v: areaNama }, { k: 'qty', label: 'Qty', num: true, fmt: qf, total: true }, { k: 'satuan', label: 'Satuan' }, { k: 'nilai', label: 'Nilai', num: true, fmt: rp, total: true }],
    [...rr].sort((a, b) => String(b.tanggal).localeCompare(String(a.tanggal))));
}
// label periode untuk judul kolom: tahun penuh → "2026", satu bulan → "Des 2026", selain itu rentang tanggal
function labelPeriode(dari, sampai) {
  if (dari.slice(0, 4) === sampai.slice(0, 4) && dari.slice(5) === '01-01') return dari.slice(0, 4) + (sampai.slice(5) === '12-31' ? '' : ' s.d. ' + tgl(sampai).replace(/ \d{4}$/, ''));
  if (dari.slice(0, 7) === sampai.slice(0, 7) && dari.slice(8) === '01') return BLN[+dari.slice(5, 7) - 1] + ' ' + dari.slice(0, 4) + (+sampai.slice(8) < 28 ? ' s.d. ' + +sampai.slice(8) : '');
  return tgl(dari) + ' – ' + tgl(sampai);
}
const persenUbah = (a, b) => !b ? (a ? 'baru' : '—') : ((a - b) / Math.abs(b) * 100 >= 0 ? '+' : '') + persenAngka(((a - b) / Math.abs(b) * 100)) + '%';
// #6: top 15 periode ini dibandingkan dengan periode pembanding, per barang / pelanggan (qty & nilai)
const klikKartu = (sel, fn) => { const el = $(sel); if (!el) return; el.onclick = fn; el.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); } }; };
const poin = v => (v > 0 ? '+' : '') + persenAngka(v) + ' poin';
// rincian kartu "Porsi top 15" saat Bandingkan aktif: porsi tiap item (nilai item ÷ total) di periode ini dan pembanding.
// Daftar = gabungan top 15 kedua periode, diurutkan dari yang paling menaikkan porsi; item yang keluar/masuk top 15 ikut terlihat.
function detailPembanding({ rows, buat, metrik, isP, filterLalu, opsiSaring, nama }) {
  const d = dataLalu(); if (!d || d.gagal) return toast('Data pembanding belum termuat');
  const kini = rows.filter(r => r.tanggal <= d.p.akhir), lalu = saring(d.rows, opsiSaring).filter(filterLalu || (() => true));
  const gK = buat(kini), gL = buat(lalu), mK = new Map(gK.map(x => [x.key, x])), mL = new Map(gL.map(x => [x.key, x]));
  const tK = gK.reduce((s, x) => s + x.nilai, 0), tL = gL.reduce((s, x) => s + x.nilai, 0);
  const topK = new Set(teratas(gK, x => x[metrik]).map(x => x.key)), topL = new Set(teratas(gL, x => x[metrik]).map(x => x.key));
  const pK = [...topK].reduce((s, k) => s + mK.get(k).nilai, 0) / (tK || 1) * 100, pL = [...topL].reduce((s, k) => s + mL.get(k).nilai, 0) / (tL || 1) * 100;
  const L1 = labelPeriode(periode().dari, d.p.akhir), L2 = labelPeriode(d.p.dari, d.p.sampai), apa = nama || (isP ? 'pelanggan' : 'barang');
  const out = [...new Set([...topK, ...topL])].map(k => { const a = mK.get(k) || {}, b = mL.get(k) || {}, x = a.key ? a : b;
    const porsiK = tK ? num(a.nilai) / tK * 100 : 0, porsiL = tL ? num(b.nilai) / tL * 100 : 0;
    return { kode: x.kode, nama: x.nama, satuan: x.satuan, qty: num(a.qty), qtyL: num(b.qty), nilai: num(a.nilai), nilaiL: num(b.nilai), porsiK, porsiL, dp: porsiK - porsiL,
      ket: topK.has(k) && topL.has(k) ? '' : topK.has(k) ? 'masuk top 15' : 'keluar top 15' }; }).sort((a, b) => b.dp - a.dp);
  rincian(`Porsi top 15 ${apa}: ${L1} vs ${L2}`,
    `Porsi top 15 ${pc(pK, 100)} vs ${pc(pL, 100)} (<b>${esc(poin(pK - pL))}</b>). Diurutkan dari ${esc(apa)} yang paling menaikkan porsi. Porsi = nilai ${esc(apa)} ÷ total periode itu.`,
    [{ k: 'kode', label: 'Kode', cls: 'nw' }, { k: 'nama', label: isP ? (nama ? 'Pemasok' : 'Pelanggan') : 'Barang' }, ...(isP ? [] : [{ k: 'satuan', label: 'Satuan' }]),
      { k: 'porsiK', label: 'Porsi ' + L1, num: true, fmt: v => pc(v, 100) }, { k: 'porsiL', label: 'Porsi ' + L2, num: true, fmt: v => pc(v, 100) }, { k: 'dp', label: 'Δ porsi', num: true, fmt: poin },
      { k: 'nilai', label: 'Nilai ' + L1, num: true, fmt: rp, total: true }, { k: 'nilaiL', label: 'Nilai ' + L2, num: true, fmt: rp, total: true }, { k: 'dn', label: 'Δ nilai', num: true, v: r => r.nilai, fmt: (v, r) => persenUbah(r.nilai, r.nilaiL), total: rr => persenUbah(rr.reduce((s, r) => s + r.nilai, 0), rr.reduce((s, r) => s + r.nilaiL, 0)) },
      { k: 'qty', label: 'Qty ' + L1, num: true, fmt: qf, total: true }, { k: 'qtyL', label: 'Qty ' + L2, num: true, fmt: qf, total: true }, { k: 'dq', label: 'Δ qty', num: true, v: r => r.qty, fmt: (v, r) => persenUbah(r.qty, r.qtyL), total: rr => persenUbah(rr.reduce((s, r) => s + r.qty, 0), rr.reduce((s, r) => s + r.qtyL, 0)) },
      { k: 'ket', label: 'Ket.' }],
    out);
}
// stok tersedia & stok minimum (detail produk Zahir, semua gudang) untuk barang di Top 15 — diambil sekali, disimpan selama halaman terbuka
const STOK_MIN = new Map(); let STOK_MIN_P = null;
const pctStok = s => s && s.minimum > 0 ? s.tersedia / s.minimum : null;
function statusStok(s) { if (!s) return null; if (!(s.minimum > 0)) return { t: 'Min. belum diisi', c: '' }; return s.tersedia <= s.minimum ? { t: 'Di bawah minimum', c: 'habis' } : s.tersedia <= s.minimum * 1.2 ? { t: 'Hampir habis', c: 'tipis' } : { t: 'Aman', c: 'aman' }; }
function muatStokMin(ids) {
  const perlu = [...new Set(ids)].filter(id => /^[0-9a-f-]{36}$/i.test(String(id)) && !STOK_MIN.has(coKey() + '|' + id)).slice(0, 30);
  if (!perlu.length || STOK_MIN_P) return;
  const co = coKey();
  STOK_MIN_P = api('/stok-min?ids=' + perlu.join(',')).then(j => { for (const id of perlu) STOK_MIN.set(co + '|' + id, (j.stok || {})[id] || null); if (co === coKey() && HAL && HAL.cq === 'lap:penjualan') gambarUlang(); })
    .catch(() => { for (const id of perlu) STOK_MIN.set(co + '|' + id, null); }).finally(() => { STOK_MIN_P = null; });
}
const stokMin = id => STOK_MIN.get(coKey() + '|' + id);
// ---- Harga jual barang (pricelist): harga jual di data produk + multiprice ----
const MULTI_DETAIL = new Map();   // multiprice per produk dari detail (bila daftar produk tidak menyertakannya)
const rentang = (a, b, sat = '') => a == null && b == null ? '' : `${a ?? 0}${b ? ' – ' + b : '+'}${sat ? ' ' + sat : ''}`;
const hargaMu = (v, mu) => uang(v, mu);
function pgHarga(all) {
  const mode = VIEW.harga || 'brg';
  const rows = all.filter(r => r.aktif !== false), multi = r => r.multi || MULTI_DETAIL.get(r.id) || null;
  const adaMulti = rows.filter(r => (multi(r) || []).length), belumTahu = rows.some(r => r.multi == null);
  $('#kpis').innerHTML = kpi('Barang dijual', n0(rows.length), 'barang aktif', '', { hero: true, ikon: 'kotak' })
    + kpi('Punya multiprice', belumTahu && !adaMulti.length ? '—' : n0(adaMulti.length), belumTahu ? 'klik barang untuk melihat multiprice-nya' : 'harga berbeda per satuan / kelompok pelanggan / jumlah', '', { ikon: 'persen', warna: '#E39B2C' })
    + kpi('Kelompok barang', n0(new Set(rows.map(r => r.kelompok).filter(Boolean)).size), '', '', { ikon: 'tumpuk', warna: '#2E9E5B' })
    + kpi('Tanpa harga jual', n0(rows.filter(r => !num(r.harga)).length), 'harga jual 0 di data produk', '', { ikon: 'dok', warna: '#E8503A' });
  $('#charts').innerHTML = '';
  const opsi = { opts: [['brg', 'Per barang'], ['multi', 'Per harga (multiprice)']], val: mode, fn: v => { VIEW.harga = v; pgHarga(all); } };
  const subNon = '';
  if (mode === 'multi') {
    const out = rows.flatMap(r => (multi(r) || []).map((m, i) => ({ ...m, kode: r.code, nama: r.name, kelompok: r.kelompok, id: r.id, _grp: i === 0 })));
    laporan({ judul: 'Multiprice per barang', mode: opsi, rows: out, klik: x => rincianHarga(rows.find(r => r.id === x.id)),
      sub: (belumTahu ? 'Daftar produk dari Zahir tidak menyertakan multiprice; buka barang (klik baris di tampilan Per barang) untuk mengambilnya. ' : '') + subNon,
      cols: [{ k: 'kode', label: 'Kode', cls: 'nw' }, { k: 'nama', label: 'Barang' }, { k: 'satuan', label: 'Satuan' }, { k: 'kelPelanggan', label: 'Kelompok pelanggan' }, { k: 'dept', label: 'Departemen' }, { k: 'proyek', label: 'Proyek' },
        { k: 'qty', label: 'Jumlah', v: x => rentang(x.qtyMin, x.qtyMaks) }, { k: 'hari', label: 'Jatuh tempo (hari)', v: x => rentang(x.hariMin, x.hariMaks) },
        { k: 'harga', label: 'Harga', num: true, fmt: (v, x) => hargaMu(v, x.mata_uang) }, { k: 'diskon', label: 'Diskon %', num: true, v: x => x.diskon || '', fmt: v => v === '' ? '' : String(v).replace('.', ',') + '%' }] });
  } else {
    laporan({ judul: 'Daftar harga jual', mode: opsi, rows: [...rows].sort((a, b) => String(a.code || a.name).localeCompare(String(b.code || b.name), 'id', { numeric: true })), klik: r => rincianHarga(r),
      sub: 'Harga jual = harga di data produk Zahir. Klik barang untuk melihat multiprice-nya. ' + subNon,
      cols: [{ k: 'code', label: 'Kode', cls: 'nw' }, { k: 'name', label: 'Nama barang' }, { k: 'kelompok', label: 'Kelompok' }, { k: 'satuan', label: 'Satuan' },
        { k: 'harga', label: 'Harga jual', num: true, fmt: rp }, { k: 'pajak', label: 'Termasuk pajak', v: r => r.termasukPajak ? 'Ya' : '' },
        { k: 'multi', label: 'Multiprice', num: true, v: r => multi(r) ? multi(r).length : '', fmt: v => v === '' ? '…' : v ? n0(v) + ' harga' : '—' },
] });
  }
}
async function rincianHarga(r) {
  if (!r) return;
  let m = r.multi || MULTI_DETAIL.get(r.id);
  if (!m) { try { toast('Mengambil multiprice dari Zahir…'); m = (await api('/harga-jual/' + encodeURIComponent(r.id))).multi || []; MULTI_DETAIL.set(r.id, m); } catch (e) { return toast('Multiprice tidak bisa diambil: ' + e.message); } }
  rincian(`${r.code && r.code !== r.name ? r.code + ' — ' : ''}${r.name}`, `Harga jual di data produk: <b>${esc(rp(r.harga))}</b> per ${esc(r.satuan || 'satuan')}${r.termasukPajak ? ' (termasuk pajak)' : ''} · ${m.length ? n0(m.length) + ' aturan multiprice' : 'tidak ada multiprice'}`,
    [{ k: 'satuan', label: 'Satuan' }, { k: 'kelPelanggan', label: 'Kelompok pelanggan', v: x => x.kelPelanggan || 'Semua' }, { k: 'dept', label: 'Departemen', v: x => x.dept || 'Semua' }, { k: 'proyek', label: 'Proyek', v: x => x.proyek || 'Semua' },
      { k: 'qty', label: 'Jumlah', v: x => rentang(x.qtyMin, x.qtyMaks) || 'Semua' }, { k: 'hari', label: 'Jatuh tempo (hari)', v: x => rentang(x.hariMin, x.hariMaks) || 'Semua' },
      { k: 'harga', label: 'Harga', num: true, fmt: (v, x) => hargaMu(v, x.mata_uang) }, { k: 'diskon', label: 'Diskon %', num: true, v: x => x.diskon || '', fmt: v => v === '' ? '' : String(v).replace('.', ',') + '%' }], m);
  if (HAL && HAL.cq === 'lap:harga') gambarUlang();
}
function pgPelanggan(all) { pgTopJual(all, 'pelanggan'); }
function pgBarang(all) { pgTopJual(all, 'barang'); }

// #7: Top 15 pembelian per pemasok — laporan Produk Dibeli Zahir (product_purchased) per pemasok, menurut nilai atau qty
function pgPembelian(all) {
  const SR = { sales: false, area: false }, rows = all, metrik = VIEW.pembelianM === 'qty' ? 'qty' : 'nilai';
  const kunci = r => r.contact_id || TANPA;
  const buat = rr => group(rr, kunci, r => ({ key: kunci(r), kode: r.kode_pelanggan, nama: r.nama_pelanggan || '(tanpa nama)', nilai: 0, qty: 0, brg: new Set(), sat: new Map() }),
    (g, r) => { g.nilai += num(r.nilai); g.qty += num(r.qty); g.brg.add(r.product_id); g.sat.set(r.satuan || '—', (g.sat.get(r.satuan || '—') || 0) + num(r.qty)); });
  const semua = buat(rows), t15 = teratas(semua, g => g[metrik]), total = rows.reduce((s, r) => s + num(r.nilai), 0), qty = rows.reduce((s, r) => s + num(r.qty), 0);
  const porsi = t15.reduce((s, g) => s + g.nilai, 0), B = banding(rows, SR), adaLalu = dataLalu() && !dataLalu().gagal;
  $('#kpis').innerHTML = kpi('Pembelian', rpS(total), 'sebelum pajak', rp(total), { hero: true, ikon: 'uang', banding: B(jumlah('nilai'), rpS) })
    + kpi('Qty dibeli', qf(qty), 'semua satuan', '', { ikon: 'tumpuk', warna: '#2E9E5B', banding: B(jumlah('qty'), qf) })
    + kpi('Pemasok', n0(semua.filter(g => g.key !== '_lain').length), n0(new Set(rows.map(r => r.product_id)).size) + ' jenis barang dibeli', '', { ikon: 'orang', warna: '#E8503A', banding: B(rr => new Set(rr.map(kunci).filter(k => k !== '_lain')).size, n0) })
    + kpi('Porsi top 15', pc(porsi, total), rpS(porsi) + ' dari total', '', { id: 'kPorsi', klik: adaLalu ? 'Klik untuk melihat pemasok mana yang membuat porsi naik/turun' : '', ikon: 'persen', warna: '#E39B2C', banding: B(rr => { const t = jumlah('nilai')(rr); return t ? teratas(buat(rr), g => g[metrik]).reduce((s, g) => s + g.nilai, 0) / t * 100 : null; }, v => persenAngka(v) + '%', true) });
  klikKartu('#kPorsi.klik', () => detailPembanding({ rows, buat, metrik, isP: true, nama: 'pemasok', opsiSaring: SR }));
  const fmt = metrik === 'qty' ? qf : rpS, full = metrik === 'qty' ? v => qf(v) + ' qty' : rp;
  const satU = g => [...g.sat].sort((a, b) => b[1] - a[1]).map(x => x[0]).slice(0, 2).join(', ');
  const perB = group(rows, r => r.product_id || TANPA, r => ({ key: r.product_id || TANPA, label: r.nama_produk || r.kode_produk || '(tanpa nama)', sub: [r.kode_produk, r.satuan].filter(Boolean).join(' · '), qty: 0, nilai: 0 }), (g, r) => { g.qty += num(r.qty); g.nilai += num(r.nilai); });
  $('#charts').innerHTML = card('cA', 'Top 15 pemasok', 'Dari laporan Produk Dibeli Zahir · klik batang untuk melihat barangnya', segHtml('pembelianMet', [['nilai', 'Nilai'], ['qty', 'Qty']], metrik))
    + card('cB', 'Top 15 barang dibeli', 'Menurut ' + (metrik === 'qty' ? 'qty' : 'nilai') + ' · klik untuk melihat pemasoknya');
  const lihatP = k => rincianBeli(rows.filter(r => kunci(r) === k), true), lihatB = k => rincianBeli(rows.filter(r => (r.product_id || TANPA) === k), false);
  const ca = $('#cA .card-b'); ca.innerHTML = bars(t15.map(g => ({ key: g.key, label: g.nama, sub: [g.kode, n0(g.brg.size) + ' barang', metrik === 'qty' ? satU(g) : ''].filter(Boolean).join(' · '), value: g[metrik] })), { fmt, full, avatar: 'inisial', totalSemua: metrik === 'qty' ? qty : total }); ikatBars(ca, lihatP);
  const cb = $('#cB .card-b'); cb.innerHTML = bars(teratas(perB, g => g[metrik]).map(g => ({ ...g, value: g[metrik] })), { fmt, full, avatar: 'kotak', warna: 'var(--green)', totalSemua: metrik === 'qty' ? qty : total }); ikatBars(cb, lihatB);
  onSeg('pembelianMet', v => { VIEW.pembelianM = v; gambarUlang(); });
  const mode = VIEW.pembelian || 'top';
  const opsi = { opts: [['top', 'Top 15'], ['semua', 'Semua pemasok']], val: mode, fn: v => { VIEW.pembelian = v; pgPembelian(all); } };
  const list = mode === 'top' ? t15 : teratas(semua, g => g[metrik], 1e9);
  laporan({ judul: mode === 'top' ? 'Top 15 pemasok' : 'Semua pemasok', sub: 'Diurutkan menurut ' + (metrik === 'qty' ? 'qty' : 'nilai') + ' pembelian. Klik baris untuk melihat barangnya. Data tidak diperbarui otomatis; tekan ⟳ untuk memuat ulang.', mode: opsi, klik: g => lihatP(g.key),
    rows: list.map((g, i) => ({ ...g, rank: i + 1 })),
    cols: [{ k: 'rank', label: '#', num: true }, { k: 'kode', label: 'Kode', cls: 'nw' }, { k: 'nama', label: 'Pemasok' }, { k: 'brg', label: 'Jenis barang', num: true, v: g => g.brg.size, fmt: n0 },
      { k: 'qty', label: 'Qty', num: true, fmt: qf, total: true }, { k: 'sat', label: 'Satuan', v: satU }, { k: 'nilai', label: 'Nilai', num: true, fmt: rp, total: true }, { k: 'porsi', label: 'Porsi', num: true, v: g => g.nilai, fmt: v => pc(v, total) }] });
}
function rincianBeli(rr, perPemasok) {
  if (!rr.length) return; const r0 = rr[0];
  rincian(perPemasok ? r0.nama_pelanggan : (r0.nama_produk || r0.kode_produk), `${(perPemasok ? r0.kode_pelanggan : r0.kode_produk) || ''} · ${n0(rr.length)} ${perPemasok ? 'barang' : 'pemasok'} · ${rp(rr.reduce((s, r) => s + num(r.nilai), 0))}`,
    [perPemasok ? { k: 'kode_produk', label: 'Kode', cls: 'nw' } : { k: 'kode_pelanggan', label: 'Kode', cls: 'nw' }, perPemasok ? { k: 'nama_produk', label: 'Barang' } : { k: 'nama_pelanggan', label: 'Pemasok' }, { k: 'kelompok', label: 'Kelompok' },
      { k: 'qty', label: 'Qty', num: true, fmt: qf, total: true }, { k: 'satuan', label: 'Satuan' }, { k: 'nilai', label: 'Nilai', num: true, fmt: rp, total: true }],
    [...rr].sort((a, b) => num(b.nilai) - num(a.nilai)));
}

// 4 & 5) Barang diminta / sample — semua pindah gudang (laporan inventory_transfer_detail), tanpa syarat gudang
function pgTransfer(all) {
  const jenis = 'diminta';
  const rows = saring(all, { sales: false, gudang: r => r.warehouse_id || TANPA });
  const metrik = VIEW[jenis + 'M'] || 'frek';
  const adaNilai = all.some(r => num(r.nilai));
  const buat = rr => group(rr, r => r.product_id || TANPA, r => ({ key: r.product_id || TANPA, kode: r.kode_produk, nama: r.nama_produk || '(tanpa nama)', kelompok: r.kelompok, satuan: r.satuan, qty: 0, nilai: 0, dok: new Set(), gd: new Map(), asal: new Map(), akhir: '' }),
    (g, r) => { g.qty += num(r.qty); g.nilai += num(r.nilai); g.dok.add(r.transaction_id); const nm = r.nama_gudang || '(tanpa gudang)'; g.gd.set(nm, (g.gd.get(nm) || 0) + num(r.qty)); if (r.gudang_asal) g.asal.set(r.gudang_asal, (g.asal.get(r.gudang_asal) || 0) + num(r.qty)); if (r.tanggal > g.akhir) g.akhir = r.tanggal; });
  const nilaiM = g => metrik === 'frek' ? g.dok.size : metrik === 'nilai' ? g.nilai : g.qty;
  const semua = buat(rows); const t15 = teratas(semua, nilaiM);
  const dok = new Set(rows.map(r => r.transaction_id)).size, qty = rows.reduce((s, r) => s + num(r.qty), 0), nilai = rows.reduce((s, r) => s + num(r.nilai), 0);
  const opsiS = { sales: false, gudang: r => r.warehouse_id || TANPA }, B = banding(rows, opsiS), rowsLalu = saring(dataLalu()?.rows || [], opsiS);
  $('#kpis').innerHTML = kpi('Permintaan barang', n0(dok), 'dokumen pindah gudang', '', { hero: true, ikon: 'gudang', spark: seri(rows, unik(r => r.transaction_id)), banding: B(banyak(r => r.transaction_id), n0) })
    + kpi('Jenis barang diminta', n0(semua.length), '', '', { ikon: 'kotak', warna: '#E8503A', banding: B(banyak(r => r.product_id || TANPA), n0) })
    + kpi('Total qty', qf(qty), '', '', { ikon: 'tumpuk', warna: '#2E9E5B', spark: seri(rows, r => num(r.qty)), banding: B(jumlah('qty'), qf) })
    + (adaNilai ? kpi('Nilai', rpS(nilai), '', rp(nilai), { ikon: 'uang', warna: '#E39B2C', banding: B(jumlah('nilai'), rpS) }) : kpi('Gudang tujuan', n0(new Set(rows.map(r => r.warehouse_id)).size), '', '', { ikon: 'gudang', warna: '#E39B2C', banding: B(banyak(r => r.warehouse_id), n0) }));
  const opsiM = [['frek', 'Frekuensi'], ['qty', 'Qty'], ...(adaNilai ? [['nilai', 'Nilai']] : [])];
  const perGd = group(rows, r => r.warehouse_id || TANPA, r => ({ key: r.warehouse_id || TANPA, label: r.nama_gudang || '(tanpa gudang)', value: 0, dok: new Set(), qty: 0 }), (g, r) => { g.qty += num(r.qty); g.dok.add(r.transaction_id); });
  perGd.forEach(g => g.value = metrik === 'frek' ? g.dok.size : g.qty);
  $('#charts').innerHTML = card('cA', 'Top 15 barang paling sering diminta', 'Frekuensi = jumlah dokumen pindah gudang yang memuat barang itu. Klik batang untuk melihat dokumennya.', segHtml(jenis + 'Met', opsiM, metrik))
    + card('cB', 'Porsi per gudang tujuan', 'Klik gudang untuk menyaring') + card('cT', 'Tren permintaan barang', metrik === 'qty' ? 'Qty diminta' : 'Jumlah dokumen pindah gudang', pilihGrafik(), 'span2');
  const fmt = metrik === 'nilai' ? rpS : metrik === 'frek' ? v => n0(v) + '×' : qf, full = metrik === 'nilai' ? rp : metrik === 'frek' ? v => n0(v) + ' dokumen' : v => qf(v) + ' qty';
  const lihat = k => rincianTransfer(rows.filter(r => (r.product_id || TANPA) === k));
  const ca = $('#cA .card-b'); ca.innerHTML = bars(t15.map(g => ({ key: g.key, label: g.nama, sub: [g.kode, g.satuan].filter(Boolean).join(' · '), value: nilaiM(g) })), { fmt, full, warna: 'var(--green)', avatar: 'kotak', porsi: metrik !== 'frek', totalSemua: metrik === 'qty' ? qty : metrik === 'nilai' ? nilai : 0 }); ikatBars(ca, lihat);
  onSeg(jenis + 'Met', v => { VIEW[jenis + 'M'] = v; pgTransfer(all); });
  const cb = $('#cB .card-b'); cb.innerHTML = donut(perGd, { fmt: metrik === 'frek' ? n0 : qf, full: metrik === 'frek' ? v => n0(v) + ' dokumen' : v => qf(v) + ' qty', judulTengah: metrik === 'frek' ? 'Dokumen' : 'Qty' });
  { const dokBln = new Set(); $('#cT .card-b').innerHTML = metrik === 'qty' ? tren(rows, r => num(r.qty), { fmt: qf, full: v => qf(v) + ' qty', label: 'Qty diminta', warna: '#2E9E5B', hitung: r => r.transaction_id, rowsLalu })
    : tren(rows, r => { const k = r.transaction_id; if (dokBln.has(k)) return 0; dokBln.add(k); return 1; }, { fmt: n0, full: v => n0(v) + ' dokumen', label: 'Permintaan', warna: '#2E9E5B', rowsLalu, nilaiLalu: unik(r => r.transaction_id) }); }
  ikatBars(cb, k => { $('#fGudang').value = k; gambarUlang(); });
  const mode = VIEW[jenis] || 'top';
  const opsi = { opts: [['top', 'Top 15'], ['gudang', 'Top 15 per gudang'], ['semua', 'Semua']], val: mode, fn: v => { VIEW[jenis] = v; pgTransfer(all); } };
  const utama = m => [...m.entries()].sort((a, b) => b[1] - a[1]).map(x => x[0]);
  const ring = m => utama(m).slice(0, 3).join(', ') + (m.size > 3 ? ` +${m.size - 3}` : '');
  const cols = [{ k: 'kode', label: 'Kode', cls: 'nw' }, { k: 'nama', label: 'Barang' }, ...(all.some(r => r.kelompok) ? [{ k: 'kelompok', label: 'Kelompok' }] : []),
    { k: 'asal', label: 'Dari gudang', v: r => ring(r.asal) }, { k: 'gd', label: 'Ke gudang', v: r => ring(r.gd) },
    { k: 'dok', label: 'Frekuensi', num: true, v: r => r.dok.size, fmt: n0, total: true }, { k: 'qty', label: 'Qty', num: true, fmt: qf, total: true }, { k: 'satuan', label: 'Satuan' },
    ...(adaNilai ? [{ k: 'nilai', label: 'Nilai', num: true, fmt: rp, total: true }] : []), { k: 'akhir', label: 'Terakhir', fmt: tgl, cls: 'nw' }];
  if (mode === 'gudang') {
    const out = []; for (const g of teratas(perGd, x => x.qty, 999)) { const tt = teratas(buat(rows.filter(r => (r.warehouse_id || TANPA) === g.key)), nilaiM); tt.forEach((x, i) => out.push({ ...x, gudang: g.label, rank: i + 1, _g: g.key, _grp: i === 0 })); }
    laporan({ judul: 'Top 15 barang diminta per gudang tujuan', mode: opsi, rows: out, klik: r => rincianTransfer(rows.filter(x => (x.product_id || TANPA) === r.key && (x.warehouse_id || TANPA) === r._g)),
      cols: [{ k: 'gudang', label: 'Gudang tujuan', html: r => r.rank === 1 ? `<b>${esc(r.gudang)}</b>` : '' }, { k: 'rank', label: '#', num: true }, ...cols.filter(c => c.k !== 'gd')] });
  } else {
    const list = mode === 'top' ? t15 : teratas(semua, nilaiM, 1e9);
    laporan({ judul: mode === 'top' ? 'Top 15 barang sering diminta' : 'Semua barang diminta', sub: 'Klik baris untuk melihat dokumen pindah gudangnya.', mode: opsi, klik: r => lihat(r.key), rows: list.map((g, i) => ({ ...g, rank: i + 1 })), cols: [{ k: 'rank', label: '#', num: true }, ...cols] });
  }
}
// Sample In / Sample Out (dokumen Inventory Adjustment yang dibuat dari dashboard)
const JENIS_S = { in: 'Sample In', out: 'Sample Out', pakai: 'Sample Pemakaian' };
// status dokumen Zahir → label Indonesia
const STATUS_S = s => { const k = String(s || '').toLowerCase(); return !k ? '—' : /draft/.test(k) ? 'Draft' : /await|wait|pending|menunggu|submit/.test(k) ? 'Menunggu persetujuan' : /approv|setuju/.test(k) ? 'Disetujui' : /reject|tolak/.test(k) ? 'Ditolak' : /void|batal/.test(k) ? 'Batal' : s; };
const badgeStatusS = s => { const t = STATUS_S(s); return `<span class="st sm-st ${t === 'Draft' ? 'st-draft' : t === 'Disetujui' ? 'st-approved' : t === 'Ditolak' || t === 'Batal' ? 'st-rejected' : t === '—' ? '' : 'st-tunggu'}">${esc(t)}</span>`; };
const kolEditS = () => IZIN?.sampleEdit || IZIN?.sampleDelete ? [{
  k: 'aksi', label: 'Aksi', v: () => '', html: r => {
    const id = esc(r.transaction_id), sumber = esc(r.sumber || 'adj');
    const ubah = IZIN.sampleEdit ? `<button class="btn small sm-edit" type="button" data-sm-edit="${id}" data-sm-sumber="${sumber}">Edit</button>` : '';
    const hapus = IZIN.sampleDelete ? `<button class="btn small sm-delete" type="button" data-sm-delete="${id}" data-sm-sumber="${sumber}" data-nomor="${esc(r.nomor || '')}" title="Hapus seluruh transaksi">Hapus</button>` : '';
    return `<div class="sm-tools">${ubah}${hapus}</div>`;
  }
}] : [];
const badgeS = j => `<span class="st sm-st st-${j === 'in' ? 'approved' : j === 'pakai' ? 'tunggu' : 'rejected'}">${JENIS_S[j] || j}</span>`;
const gudangS = r => r.ke_gudang ? `${r.nama_gudang || '—'} → ${r.ke_gudang}` : r.nama_gudang || '';
// menu Sample: kartu aksi Sample In / Sample Out + daftar transaksinya (tanpa kartu KPI & grafik)
const qtyHtml = v => { const n = num(v); return `<b class="qty-${n < 0 ? 'out' : 'in'}">${n > 0 ? '+' : n < 0 ? '−' : ''}${esc(qf(Math.abs(n)))}</b>`; };
const deskTambahan = t => String(t || '').replace(/^\s*sample\s*(in|out|pemakaian)\b[\s,.:;-]*/i, '').replace(/\s*·\s*dicatat oleh\s+\S+\s*$/i, '') || '—';
function pgSample(all) {
  { const lihat = new Set(); all = all.filter(r => { const k = (r.nomor || r.transaction_id) + '|' + r.baris; if (lihat.has(k)) return false; lihat.add(k); return true; }); }   // satu dokumen × baris dihitung sekali
  $('#kpis').innerHTML = ''; $('#charts').innerHTML = '';
  const fj = VIEW.sampleJ || 'semua', rows = fj === 'semua' ? all : all.filter(r => r.jenis === fj);   // tanpa filter atas: semua transaksi 12 bulan terakhir
  const mode = VIEW.sample || 'dok';
  const opsi = { opts: [['dok', 'Per dokumen'], ['baris', 'Per barang']], val: mode, fn: v => { VIEW.sample = v; pgSample(all); } };
  const urut = rr => [...rr].sort((a, b) => String(b.tanggal).localeCompare(String(a.tanggal)) || String(b.nomor).localeCompare(String(a.nomor), 'id', { numeric: true }) || a.baris - b.baris);
  const nDok = j => new Set(all.filter(r => j === 'semua' || r.jenis === j).map(r => r.transaction_id)).size;
  const { dari, sampai } = periode();
  const chip = (v, t) => `<button type="button" class="sm-chip${fj === v ? ' on' : ''}${v !== 'semua' ? ' ' + v : ''}" data-sj="${v}">${t}<span>${n0(nDok(v))}</span></button>`;
  const sub = `<span class="sm-chips">${chip('semua', 'Semua')}${chip('in', 'Sample In')}${chip('out', 'Sample Out')}${chip('pakai', 'Pemakaian')}</span><span class="sm-periode">12 bulan terakhir · ${esc(tgl(dari))} – ${esc(tgl(sampai))}</span>`;
  const jenisK = { k: 'jenis', label: 'Jenis', v: r => JENIS_S[r.jenis] || r.jenis, html: r => badgeS(r.jenis), cls: 'nw' };
  const qtyK = { k: 'qty', label: 'Qty', num: true, html: r => qtyHtml(r.qty), fmt: v => (num(v) > 0 ? '+' : '') + qf(v), total: fj !== 'semua' };   // total qty hanya bila In atau Out saja (campuran membingungkan)
  // nilai = qty × harga pokok (Sample Out: harga pokok diisi Zahir), bertanda sama dengan qty
  const lihatHpp = !IZIN || IZIN.hpp !== false;
  const nilaiK = { k: 'nilai', label: 'Nilai', num: true, fmt: v => num(v) < 0 ? '−' + rp(Math.abs(num(v))) : rp(v), html: r => r.sumber === 'tf' && !num(r.nilai) ? '<span class="muted" title="Harga pokok pindah gudang tidak tersedia dari Zahir">—</span>' : esc(num(r.nilai) < 0 ? '−' + rp(Math.abs(num(r.nilai))) : rp(r.nilai)), total: fj !== 'semua' };
  const klik = r => rincianSample(all.filter(x => x.transaction_id === r.transaction_id));
  if (mode === 'dok') {
    const g = group(rows, r => r.transaction_id, r => ({ ...r, brg: [], qty: 0, nilai: 0 }), (g, r) => { g.brg.push(r.nama_produk || r.kode_produk); g.qty += num(r.qty); g.nilai += num(r.nilai); });
    laporan({ judul: 'Transaksi sample', sub, mode: opsi, rows: urut(g), klik,
      cols: [{ k: 'tanggal', label: 'Tanggal', fmt: tgl, cls: 'nw' }, { k: 'nomor', label: 'Nomor', cls: 'nw' }, jenisK,
        { k: 'brg', label: 'Barang', v: r => r.brg.join(', '), html: r => `${esc(r.brg[0] || '—')}${r.brg.length > 1 ? ` <span class="muted">+${r.brg.length - 1} lainnya</span>` : ''}` },
        qtyK, ...(lihatHpp ? [nilaiK] : []), { k: 'status', label: 'Status', v: r => STATUS_S(r.status), html: r => badgeStatusS(r.status) }, { k: 'nama_gudang', label: 'Gudang', v: gudangS }, { k: 's', label: 'Salesman', v: salesNama }, { k: 'ket', label: 'Keterangan', v: r => deskTambahan(r.keterangan) }, { k: 'dibuat', label: 'Dibuat oleh' }, ...kolEditS()] });
  } else laporan({ judul: 'Transaksi sample', sub, mode: opsi, rows: urut(rows), klik,
    cols: [{ k: 'tanggal', label: 'Tanggal', fmt: tgl, cls: 'nw' }, { k: 'nomor', label: 'Nomor', cls: 'nw' }, jenisK, { k: 'kode_produk', label: 'Kode', cls: 'nw' }, { k: 'nama_produk', label: 'Barang' },
      qtyK, { k: 'satuan', label: 'Satuan' }, ...(lihatHpp ? [{ k: 'harga', label: 'Harga pokok', num: true, fmt: rp }, nilaiK] : []), { k: 'status', label: 'Status', v: r => STATUS_S(r.status), html: r => badgeStatusS(r.status) }, { k: 'nama_gudang', label: 'Gudang', v: gudangS }, { k: 's', label: 'Salesman', v: salesNama }, ...kolEditS()] });
  $$('#dSub [data-sj]').forEach(b => b.onclick = () => { VIEW.sampleJ = b.dataset.sj; pgSample(all); });
}
function rincianSample(rr) {
  if (!rr.length) return; const d = rr[0];
  rincian(`${JENIS_S[d.jenis] || ''} ${d.nomor}`.trim(), `${tgl(d.tanggal)} · ${gudangS(d) || '—'} · ${d.keterangan || ''}`,
    [{ k: 'baris', label: '#', num: true }, { k: 'kode_produk', label: 'Kode', cls: 'nw' }, { k: 'nama_produk', label: 'Barang' }, { k: 'qty', label: 'Qty', num: true, fmt: v => (num(v) > 0 ? '+' : '') + qf(v), total: true }, { k: 'satuan', label: 'Satuan' }, { k: 'harga', label: 'Harga pokok', num: true, fmt: rp }, { k: 'nilai', label: 'Nilai', num: true, fmt: rp, total: true }],
    [...rr].sort((a, b) => a.baris - b.baris));
}
function rincianTransfer(rr) {
  if (!rr.length) return; const r0 = rr[0];
  rincian(r0.nama_produk || '(tanpa nama)', `${r0.kode_produk || ''} · ${n0(new Set(rr.map(r => r.transaction_id)).size)} dokumen · ${qf(rr.reduce((s, r) => s + num(r.qty), 0))} ${r0.satuan || ''}`,
    [{ k: 'tanggal', label: 'Tanggal', fmt: tgl, cls: 'nw' }, { k: 'nomor', label: 'Nomor', cls: 'nw' }, { k: 'gudang_asal', label: 'Dari gudang' }, { k: 'nama_gudang', label: 'Ke gudang' }, { k: 'a', label: labelArea(), v: areaNama }, { k: 'keterangan', label: 'Keterangan' }, { k: 'qty', label: 'Qty', num: true, fmt: qf, total: true }, { k: 'satuan', label: 'Satuan' }],
    [...rr].sort((a, b) => String(b.tanggal).localeCompare(String(a.tanggal))));
}

/* ================= TEMA ================= */
function pasangTema(t) { document.documentElement.dataset.tema = t; L.set('tema', t); $('#btnTema').setAttribute('aria-pressed', String(t === 'gelap')); $('#btnTema').title = t === 'gelap' ? 'Tema terang' : 'Tema gelap'; }
pasangTema(L.get('tema') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'gelap' : 'terang'));
$('#btnTema').onclick = () => { pasangTema(document.documentElement.dataset.tema === 'gelap' ? 'terang' : 'gelap'); gambarUlang(); };

/* ================= MULAI ================= */
(function mulai() {
  const s = S.get('sess');
  if (s && s.token) {
    Object.assign(st, s); const c = S.get('co'); if (c) Object.assign(st, c);
    masuk(); rute();
  } else $('#login').classList.remove('hide');
})();
