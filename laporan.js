// Membaca laporan API Zahir (/api/v2/reports/...) dan menyeragamkan barisnya untuk dasbor.
// Bentuk respons laporan Zahir BELUM TERVERIFIKASI: bisa datar (kunci "customer__name"), bisa bersarang
// (transaksi → baris rincian), bisa dikelompokkan per tanggal. Karena itu setiap catatan "dipecah" sampai baris terdalam,
// kuncinya diratakan (customer.name / customer__name → customer.name), lalu tiap kolom dasbor dicari dari daftar kandidat.
'use strict';

const LAPORAN = {
  // bukan API laporan: filter tanggalnya belum terverifikasi, jadi hasil disaring ulang di sini (lihat saringPeriode)
  penawaran: { ep: '/api/v2/sales_quotations', query: {}, period: [null], saringUlang: true, rincianPerDokumen: true },
  penjualan: { ep: '/api/v2/reports/sales_invoice_detail', query: { label_currency: 'Base Currency', display_currency: 'amount' }, period: ['daily', 'this-month', null] },
  pindah: { ep: '/api/v2/reports/inventory_transfer_detail', query: {}, period: ['daily', null] },
  // pembelian per pemasok: laporan Produk Dibeli (satu baris per produk, tanpa tanggal & pemasok), diambil per pemasok
  // dengan filter supplier[id] — lihat server.js pembelianPerPemasok. Bentuk respons terverifikasi: product, category, unit, quantity, purchase_amount.
  pembelian: { ep: '/api/v2/reports/product_purchased', query: {}, period: ['daily'], khusus: true },
  // cadangan sumber daftar pemasok bila /api/v2/contacts tidak terbaca; tidak bisa diminta langsung
  // daftar harga jual (pricelist) dari data produk Zahir, termasuk multiprice (selling_prices) — lihat server.js daftarHarga
  harga: { ep: '/api/v2/products', query: {}, period: [null], khusus: true },
  pembelianFaktur: { ep: '/api/v2/reports/purchases_invoice_detail', query: { label_currency: 'Base Currency', display_currency: 'amount' }, period: ['daily', 'this-month', null] },
  // riwayat Sample In / Sample Out yang dibuat dari dashboard: dokumen Inventory Adjustment berdeskripsi "Sample In…" / "Sample Out…"
  sample: { ep: '/api/v2/inventory_adjustments', query: {}, period: [null], saringUlang: true, rincianPerDokumen: true, rincianSelalu: true, saringDok: r => DESK_SAMPLE.test(String(r?.description || '')) },
  // sejak Sample Out = Pindah Gudang dan ada Sample Pemakaian (Inventory Consumption); dibaca bersama "sample", tidak bisa diminta langsung
  sampleTf: { ep: '/api/v2/inventory_transfers', query: {}, period: [null], saringUlang: true, rincianPerDokumen: true, rincianSelalu: true, saringDok: r => /^\s*sample\s*out\b/i.test(String(r?.description || '')) },
  samplePakai: { ep: '/api/v2/inventory_consumptions', query: {}, period: [null], saringUlang: true, rincianPerDokumen: true, rincianSelalu: true, saringDok: r => /^\s*sample\s*pemakaian\b/i.test(String(r?.description || '')) },
};
// deskripsi dokumen buatan form Sample selalu diawali "Sample In", "Sample Out" atau "Sample Pemakaian" (lihat server.js /sample)
const DESK_SAMPLE = /^\s*sample\s*(in|out|pemakaian)\b/i;

const normKunci = k => String(k).toLowerCase().replace(/__/g, '.');
// kunci skalar diratakan; array objek rincian dikembalikan terpisah sebagai "anak".
// Array salesman (employees[].contact) diringkas jadi nama-nama dipisah koma (+ id pertama) — bukan dianggap baris rincian.
const SALES_ARR = /^(employees?|salesm[ae]n|sales_persons?|salespersons?)$/;
const BUKAN_RINCIAN = /^(taxes|attachments?|files?|term_of_payments|payments|others|tags|links|addresses|histories|approvals?|logs|orders|used_promos|phones|emails|discounts|other_fields)$/;
// array milik data master (mis. product.unit_conversions, customer.contact_persons) bukan baris rincian transaksi
const MILIK_MASTER = /(^|\.)(customer|contact|supplier|product|item|account|currency|warehouse|department|project|unit|created|updated)\./;
function ratakan(o, pre, out, anak) {
  for (const [k0, v] of Object.entries(o || {})) {
    const nk = normKunci(k0), k = pre ? pre + '.' + nk : nk;
    if (Array.isArray(v)) {
      const obj = v.filter(x => x && typeof x === 'object');
      if (SALES_ARR.test(nk) && obj.length) {
        const nama = obj.map(x => (x.contact && (x.contact.name || x.contact.company_name)) || x.name || '').filter(Boolean);
        const id = obj.map(x => (x.contact && x.contact.id) || x.contact_id || x.id).find(x => x != null);
        if (nama.length) out[k + '.contact.name'] = [...new Set(nama)].join(', ');
        if (id != null) out[k + '.contact.id'] = id;
        const kode = obj.map(x => x.contact && x.contact.code).filter(Boolean); if (kode.length) out[k + '.contact.code'] = kode[0];
      } else if (obj.length) { if (!BUKAN_RINCIAN.test(nk) && !MILIK_MASTER.test(k)) anak.push([k, v]); }
      else if (v.length) out[k] = v.join(', ');
    }
    else if (v && typeof v === 'object') ratakan(v, k, out, anak);
    else out[k] = v;
  }
}
// pecah catatan bersarang menjadi baris terdalam. Kunci level luar disimpan dengan awalan "induk." (leluhur terdekat menang),
// supaya total dokumen (amount/total di header) tidak terbaca sebagai nilai baris rincian.
function pecah(rec, ctx = {}, depth = 0, out = []) {
  const datar = {}, anak = []; ratakan(rec, '', datar, anak);
  const gab = {}; for (const [k, v] of Object.entries(ctx)) gab[k.startsWith('induk.') ? k : 'induk.' + k] = v;
  Object.assign(gab, datar);
  // array rincian: pilih yang paling banyak elemennya (details / line_items / items / data …)
  const pilihan = anak.filter(([, v]) => v.length);
  const arr = pilihan.find(([k]) => /(^|\.)(details?|line_items|items|lines|data|transactions|results)$/.test(k)) || pilihan.sort((a, b) => b[1].length - a[1].length)[0];
  if (!arr || depth > 4) { out.push(gab); return out; }
  for (const x of arr[1]) if (x && typeof x === 'object') pecah(x, gab, depth + 1, out);
  return out;
}

const K = {
  tanggal: ['date', 'transaction_date', 'tanggal', 'transaction.date', 'induk.date', 'induk.transaction_date', 'induk.tanggal'],
  nomor: ['number', 'transaction_number', 'transaction.number', 'nomor', 'nojurnal', 'no', 'document_number', 'induk.number', 'induk.transaction_number', 'induk.nomor', 'induk.nojurnal'],
  status: ['status.name', 'status', 'transaction_status', 'induk.status.name', 'induk.status'],
  customer_id: ['customer.id', 'contact.id', 'supplier.id', 'vendor.id', 'induk.customer.id', 'induk.contact.id', 'induk.supplier.id'],
  kode_pelanggan: ['customer.code', 'contact.code', 'supplier.code', 'vendor.code', 'customer_code', 'contact_code', 'supplier_code', 'induk.customer.code', 'induk.contact.code', 'induk.supplier.code'],
  nama_pelanggan: ['customer.name', 'contact.name', 'supplier.name', 'vendor.name', 'customer_name', 'contact_name', 'supplier_name', 'vendor_name', 'customer.company_name', 'nama_pelanggan', 'nama_pemasok', 'customer', 'contact', 'supplier',
    'induk.customer.name', 'induk.contact.name', 'induk.supplier.name', 'induk.customer_name', 'induk.contact_name', 'induk.supplier_name'],
  // Salesman = PROYEK Zahir (tiap salesman dibuatkan satu proyek). Dipakai juga untuk otorisasi Tim & Akses (cakupan tim/sendiri),
  // jadi id proyek didahulukan; nama proyek hanya cadangan bila id tidak ada di respons.
  salesman_id: ['project.id', 'project_id', 'induk.project.id', 'induk.project_id'],
  nama_salesman: ['project.name', 'project_name', 'nama_proyek', 'project', 'induk.project.name', 'induk.project_name', 'induk.project'],
  // Area = DEPARTEMEN Zahir
  nama_area: ['department.name', 'department_name', 'nama_departemen', 'department', 'induk.department.name', 'induk.department_name', 'induk.department'],
  nama_dept: ['department.name', 'department_name', 'department', 'induk.department.name', 'induk.department_name'],
  product_id: ['product.id', 'item.id'],
  kode_produk: ['product.code', 'product_code', 'item.code', 'kode_barang', 'kode_produk'],
  nama_produk: ['product.name', 'product_name', 'item.name', 'nama_barang', 'nama_produk', 'product'],
  kelompok: ['product.product_category.name', 'product.category.name', 'product_category.name', 'category.name', 'product_category_name', 'category_name', 'kelompok'],
  satuan: ['unit.name', 'unit.code', 'unit_name', 'unit_code', 'satuan', 'unit'],
  qty: ['jumlah', 'jumlah.value', 'quantity', 'qty', 'quantity_origin', 'qty_origin', 'kuantitas', 'total_quantity'],
  harga: ['unit_price', 'price', 'harga', 'unit_price_origin'],
  diskon: ['discount.amount', 'discount_amount', 'diskon'],
  nilai: ['amount', 'subtotal_after_discount', 'subtotal', 'sub_total', 'total', 'amount_origin', 'nilai', 'total_amount', 'line_total'],
  gudang_asal: ['origin_warehouse.name', 'from_warehouse.name', 'source_warehouse.name', 'warehouse_from.name', 'origin_warehouse_name', 'from_warehouse_name', 'origin_warehouse', 'from_warehouse', 'gudang_asal',
    'induk.origin_warehouse.name', 'induk.from_warehouse.name', 'induk.source_warehouse.name', 'induk.origin_warehouse_name', 'induk.from_warehouse_name'],
  gudang_tujuan: ['destination_warehouse.name', 'to_warehouse.name', 'target_warehouse.name', 'warehouse_to.name', 'destination_warehouse_name', 'to_warehouse_name', 'destination_warehouse', 'to_warehouse', 'gudang_tujuan',
    'induk.destination_warehouse.name', 'induk.to_warehouse.name', 'induk.target_warehouse.name', 'induk.destination_warehouse_name', 'induk.to_warehouse_name'],
  keterangan: ['description', 'note', 'notes', 'keterangan', 'memo', 'induk.description', 'induk.note', 'induk.keterangan'],
};
const isi = v => v != null && v !== '' && typeof v !== 'object';
// cadangan bila nama kolom qty/nilai di laporan berbeda dari kandidat: cari kunci baris (bukan induk) yang namanya mengandung kata itu
const POLA = { qty: /(^|[._])(quantity|qty|jumlah|kuantitas)([._]|$)/, nilai: /(^|[._])(amount|subtotal|sub_total|total|nilai)([._]|$)/ };
function cari(row, nama) {
  // qty: kolom "jumlah" laporan Zahir didahulukan; kandidat bernilai 0 dilewati bila ada kandidat lain yang terisi
  if (nama === 'qty') {
    let nol = null;
    const coba = (k, v) => { if (!isi(v)) return null; if (angka(v) !== 0) return { v, k }; if (!nol) nol = { v, k }; return null; };
    for (const c of K.qty) { const x = coba(c, row[c]); if (x) return x; }
    for (const [k, v] of Object.entries(row)) if (!/^(induk|product|item)\./.test(k) && POLA.qty.test(k) && !/(tax|pajak|discount|diskon|price|harga|amount|nilai|total)/.test(k)) { const x = coba(k, v); if (x) return x; }
    return nol || { v: '', k: null };
  }
  for (const c of K[nama]) if (isi(row[c])) return { v: row[c], k: c };
  if (POLA[nama]) for (const [k, v] of Object.entries(row)) if (!k.startsWith('induk.') && POLA[nama].test(k) && isi(v) && !/(tax|pajak|discount|diskon|price|harga)/.test(k)) return { v, k };
  return { v: '', k: null };
}
function angka(v) {
  if (typeof v === 'number') return v; let s = String(v ?? '').replace(/\s/g, '').replace(/^Rp\.?/i, ''); if (!s) return 0;
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); else if (/^-?\d+,\d+$/.test(s)) s = s.replace(',', '.'); else s = s.replace(/,/g, '');
  const n = Number(s); return Number.isFinite(n) ? n : 0;
}
const tgl10 = v => { const m = /(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); if (m) return `${m[1]}-${m[2]}-${m[3]}`; const d = /(\d{1,2})[/-](\d{1,2})[/-](\d{4})/.exec(String(v || '')); return d ? `${d[3]}-${d[2].padStart(2, '0')}-${d[1].padStart(2, '0')}` : ''; };

// baris rincian → kolom dasbor; peta mencatat kunci sumber yang terpakai (untuk layar "Cek respons API")
function seragam(baris, peta) {
  return baris.map(r => {
    const o = {};
    for (const f of Object.keys(K)) { const x = cari(r, f); o[f] = x.v; if (x.k && !peta[f]) peta[f] = x.k; }
    o.tanggal = tgl10(o.tanggal); o.qty = angka(o.qty); o.harga = angka(o.harga); o.diskon = angka(o.diskon);
    o.nilai = isi(o.nilai) ? angka(o.nilai) : o.qty * o.harga - o.diskon;
    for (const f of ['salesman_id', 'customer_id', 'product_id', 'nomor', 'status', 'kode_pelanggan', 'nama_pelanggan', 'nama_salesman', 'nama_area', 'nama_dept', 'kode_produk', 'nama_produk', 'kelompok', 'satuan', 'gudang_asal', 'gudang_tujuan', 'keterangan']) o[f] = String(o[f] ?? '').trim();
    return o;
  }).filter(o => o.nomor || o.kode_produk || o.nama_produk);
}
// Untuk catatan per dokumen (sales_quotations): harga pada line_items memakai mata uang dokumen, sedangkan `subtotal`
// kepala dokumen sudah dalam mata uang dasar (`subtotal_origin` = mata uang dokumen). Nilai dokumen mengikuti `subtotal`,
// dan nilai tiap barang dibagi sebanding; sisa pembulatan masuk ke baris terakhir.
// asli: nilai tetap dalam mata uang dokumen (sesuai input, mis. USD), tanpa dibagi ke subtotal mata uang dasar
function seragamDokumen(catatan, peta, { asli = false } = {}) {
  return catatan.flatMap(rec => {
    const baris = seragam(pecah(rec), peta), mu = String(rec?.currency?.code || rec?.currency?.symbol || '').trim().toUpperCase();
    for (const b of baris) { b.mata_uang = mu; if (asli) b.nilai_asli = b.nilai; }   // nilai_asli = sesuai input (mis. USD), hanya untuk tampilan
    if (!isi(rec?.subtotal) || !baris.length) return baris;
    const total = angka(rec.subtotal), jumlah = baris.reduce((s, b) => s + b.nilai, 0);
    let sisa = total;
    baris.forEach((b, i) => { b.nilai = i === baris.length - 1 ? sisa : jumlah ? b.nilai * total / jumlah : 0; sisa -= b.nilai; });
    peta.nilai = 'subtotal';
    return baris;
  });
}
// penawaran: satu baris per dokumen
function perDokumen(rows) {
  const m = new Map();
  for (const r of rows) {
    const k = r.nomor || (r.tanggal + '|' + r.nama_pelanggan); let d = m.get(k);
    if (!d) { d = { transaction_id: k, tanggal: r.tanggal, nomor: r.nomor, status: r.status, keterangan: r.keterangan, contact_id: r.customer_id || r.kode_pelanggan || r.nama_pelanggan, kode_pelanggan: r.kode_pelanggan, nama_pelanggan: r.nama_pelanggan,
      salesman_id: r.salesman_id || r.nama_salesman, nama_salesman: r.nama_salesman, project_id: r.nama_area, nama_area: r.nama_area, nama_dept: r.nama_dept, qty: 0, jumlah_item: 0, nilai: 0, nilai_asli: 0, mata_uang: r.mata_uang || '' }; m.set(k, d); }
    d.qty += r.qty; d.jumlah_item++; d.nilai += r.nilai; d.nilai_asli += r.nilai_asli ?? r.nilai;
    // barang di dalam penawaran (untuk top barang yang sering ditawarkan & rincian per dokumen)
    if (r.kode_produk || r.nama_produk) (d.items || (d.items = [])).push({ product_id: r.product_id || r.kode_produk || r.nama_produk, kode_produk: r.kode_produk, nama_produk: r.nama_produk, satuan: r.satuan, kelompok: r.kelompok, qty: r.qty, nilai: r.nilai, nilai_asli: r.nilai_asli, mata_uang: r.mata_uang || '' });
  }
  return [...m.values()];
}
// baris barang per dokumen (penawaran / faktur penjualan) untuk top pelanggan & barang per salesman
function penawaranBaris(rows) {
  return rows.filter(r => r.kode_produk || r.nama_produk).map(r => ({ transaction_id: r.nomor, tanggal: r.tanggal, no_invoice: r.nomor, status: r.status,
    contact_id: r.customer_id || r.kode_pelanggan || r.nama_pelanggan, kode_pelanggan: r.kode_pelanggan, nama_pelanggan: r.nama_pelanggan,
    salesman_id: r.salesman_id || r.nama_salesman, nama_salesman: r.nama_salesman, project_id: r.nama_area, nama_area: r.nama_area,
    product_id: r.product_id || r.kode_produk || r.nama_produk, kode_produk: r.kode_produk, nama_produk: r.nama_produk, kelompok: r.kelompok, satuan: r.satuan, qty: r.qty, nilai: r.nilai, nilai_asli: r.nilai_asli, mata_uang: r.mata_uang || '' }));
}
// pindah gudang: satu baris per dokumen × barang (gudang tujuan = tempat barang diminta)
function perBaris(rows) {
  return rows.map(r => ({ transaction_id: r.nomor, tanggal: r.tanggal, nomor: r.nomor, keterangan: r.keterangan, arah: 'masuk',
    gudang_asal: r.gudang_asal, warehouse_id: r.gudang_tujuan, nama_gudang: r.gudang_tujuan, project_id: r.nama_area, nama_area: r.nama_area,
    product_id: r.product_id || r.kode_produk || r.nama_produk, kode_produk: r.kode_produk, nama_produk: r.nama_produk, kelompok: r.kelompok, satuan: r.satuan, qty: r.qty, nilai: r.nilai }));
}
// bagian: [{ dari, sampai, catatan }] per bulan. Bila API mengabaikan filter tanggal, tiap bulan mengirim data yang sama:
// catatan yang sudah ada di bulan sebelumnya dibuang, dan catatan di luar periode yang diminta tidak dihitung.
function saringPeriode(bagian) {
  const sudah = new Set(), out = [];
  for (const b of bagian) {
    const kunci = b.catatan.map(r => JSON.stringify(r));
    b.catatan.forEach((r, i) => { if (!sudah.has(kunci[i])) out.push(r); });
    kunci.forEach(k => sudah.add(k));
  }
  const dari = bagian[0]?.dari, sampai = bagian[bagian.length - 1]?.sampai;
  const dalam = r => { const t = seragam(pecah(r), {})[0]?.tanggal; return !t || (t >= dari && t <= sampai); };
  return out.filter(dalam);
}
// Daftar transaksi bisa hanya berisi kepala dokumen (tanpa line_items, jadi tanpa qty): rinciannya diambil dari
// <endpoint>/{id}, satu per satu karena Zahir memutus permintaan paralel. Hasilnya disimpan sampai dokumen berubah.
const adaRincian = r => Array.isArray(r?.line_items) && r.line_items.some(x => x && x.quantity != null);
// hanya kolom yang dipakai yang disimpan; master barang pada respons detail sangat besar
const gdR = g => g && { id: g.id, name: g.name };
const ringkasItem = x => ({ id: x.id, quantity: x.quantity, unit: x.unit && { name: x.unit.name }, unit_price: x.unit_price, unit_cost: x.unit_cost, cost: x.cost, warehouse: gdR(x.warehouse), origin_warehouse: gdR(x.origin_warehouse), destination_warehouse: gdR(x.destination_warehouse), discount: x.discount && { amount: x.discount.amount }, subtotal_after_discount: x.subtotal_after_discount,
  description: x.description, project: x.project && { id: x.project.id, name: x.project.name }, department: x.department && { id: x.department.id, name: x.department.name },
  product: x.product && { id: x.product.id, code: x.product.code, name: x.product.name, unit_cogs: x.product.unit_cogs, unit_cost: x.product.unit_cost, category: x.product.category && { name: x.product.category.name } } });
// Rincian diambil PARALEL TERBATAS (bawaan 4 sekaligus). Bila Zahir menolak / memutus koneksi (429, 5xx, galat jaringan),
// jumlah paralel langsung turun ke 1 dan dokumen itu dicoba lagi — jadi tidak pernah lebih buruk dari cara berurutan.
// luar (opsional): simpanan bersama lintas server (Redis) { ambil(kunci[]) → Map, simpan([[kunci, nilai]]) }.
const ringkasDetail = j => ({ line_items: j.line_items.filter(Boolean).map(ringkasItem), subtotal: j.subtotal, currency: j.currency && { code: j.currency.code, symbol: j.currency.symbol }, employees: j.employees, project: j.project && { id: j.project.id, name: j.project.name }, department: j.department && { id: j.department.id, name: j.department.name }, warehouse: gdR(j.warehouse), origin_warehouse: gdR(j.origin_warehouse), destination_warehouse: gdR(j.destination_warehouse), created: j.created && { user: j.created.user && { name: j.created.user.name } } });
async function lengkapiRincian(catatan, ambil, { simpanan, kunci, batasMs = 25000, jam = Date.now, paralel = 4, luar = null }) {
  const mulai = jam(), info = { perlu: 0, terambil: 0, kurang: 0, galat: '', dariSimpanan: 0 }, belum = new Set(), hasil = new Map();
  const capOf = rec => String(rec.updated?.time || rec.updated_at || '');
  const masihBaru = (ada, cap) => ada && ada.cap === cap && jam() - ada.at < (cap ? 6 * 3600 * 1000 : 60000);   // tanpa cap waktu perubahan: hanya sebentar
  const perlu = [];
  for (const rec of catatan) {
    if (!rec || adaRincian(rec) || !rec.id) continue;
    info.perlu++;
    const k = kunci + '|' + rec.id, ada = simpanan.get(k);
    if (masihBaru(ada, capOf(rec))) hasil.set(rec.id, ada.d); else perlu.push(rec);
  }
  // simpanan bersama (Redis): hanya dokumen yang punya cap waktu perubahan, supaya suntingan tidak pernah terlewat
  if (luar && perlu.length) {
    try {
      const dariLuar = await luar.ambil(perlu.filter(r => capOf(r)).map(r => kunci + '|' + r.id + '|' + capOf(r)));
      for (let n = perlu.length - 1; n >= 0; n--) { const r = perlu[n], v = capOf(r) && dariLuar.get(kunci + '|' + r.id + '|' + capOf(r)); if (v) { hasil.set(r.id, v); simpanan.set(kunci + '|' + r.id, { cap: capOf(r), at: jam(), d: v }); perlu.splice(n, 1); info.dariSimpanan++; } }
    } catch (e) { info.galat = 'simpanan: ' + e.message; }
  }
  const antre = [...perlu], baru = [];
  let berhenti = false, gagalBeruntun = 0, lebar = Math.max(1, paralel); const cobaUlang = new Map();
  const pekerja = async no => {
    while (antre.length && !berhenti && no < lebar && jam() - mulai < batasMs) {
      const rec = antre.shift(); let r = null, j = null;
      try { r = await ambil(rec.id); j = r.json?.line_items ? r.json : r.json?.data; }
      // ditolak / koneksi putus: turunkan ke berurutan dan coba lagi dokumen ini (maks. 2 kali) — termasuk yang ditolak bersamaan
      catch (e) { info.galat = e.message; lebar = 1; if ((cobaUlang.get(rec.id) || 0) < 2) { cobaUlang.set(rec.id, (cobaUlang.get(rec.id) || 0) + 1); antre.unshift(rec); continue; } if (++gagalBeruntun >= 3) berhenti = true; continue; }
      if (r.status < 300 && adaRincian(j)) {
        const d = ringkasDetail(j), k = kunci + '|' + rec.id;
        hasil.set(rec.id, d); simpanan.delete(k); simpanan.set(k, { cap: capOf(rec), at: jam(), d }); gagalBeruntun = 0;
        if (simpanan.size > 20000) simpanan.delete(simpanan.keys().next().value);
        if (capOf(rec)) baru.push([kunci + '|' + rec.id + '|' + capOf(rec), d]);
      } else if ((r.status === 429 || r.status >= 500) && (cobaUlang.get(rec.id) || 0) < 2) { lebar = 1; cobaUlang.set(rec.id, (cobaUlang.get(rec.id) || 0) + 1); antre.unshift(rec); info.galat = 'HTTP ' + r.status + ' (diturunkan ke berurutan)'; }
      else {
        info.galat = r.status < 300 ? 'detail tidak memuat line_items' : 'HTTP ' + r.status;
        if (r.status === 401 || r.status === 403 || ++gagalBeruntun >= 3) berhenti = true;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(lebar, Math.max(1, antre.length)) }, (_, n) => pekerja(n)));
  if (luar && baru.length) { try { await luar.simpan(baru); } catch (e) { info.galat = 'simpanan: ' + e.message; } }
  const out = catatan.map(rec => {
    if (!rec || adaRincian(rec) || !rec.id) return rec;
    const d = hasil.get(rec.id);
    if (d) { info.terambil++; return { ...rec, line_items: d.line_items, subtotal: rec.subtotal ?? d.subtotal, employees: rec.employees?.length ? rec.employees : d.employees, project: rec.project || d.project, department: rec.department || d.department, warehouse: rec.warehouse || d.warehouse, origin_warehouse: rec.origin_warehouse || d.origin_warehouse, destination_warehouse: rec.destination_warehouse || d.destination_warehouse, created: rec.created || d.created }; }
    info.kurang++; belum.add(String(rec.number || '')); return rec;
  });
  return { catatan: out, info, belum };
}
const listOf = j => { const a = Array.isArray(j) ? j : (j && (j.results ?? j.data ?? j.items ?? j.rows)); if (Array.isArray(a)) return a; if (a && typeof a === 'object') { for (const v of Object.values(a)) if (Array.isArray(v)) return v; } return []; };

// riwayat sample: satu baris per dokumen × barang. Bentuk inventory_adjustments terverifikasi; inventory_transfers & inventory_consumptions
// mengikuti form web Zahir (origin_warehouse/destination_warehouse, warehouse). d._sumber: adj | tf | pakai.
function sampleBaris(catatan) {
  const out = [];
  for (const d of catatan) {
    if (!d || !Array.isArray(d.line_items)) continue;
    const sumber = d._sumber || 'adj', lihat = new Set();
    d.line_items.forEach((x, i) => {
      if (!x) return;
      if (x.id) { if (lihat.has(x.id)) return; lihat.add(x.id); }   // baris yang sama tidak dihitung dua kali
      const q = angka(x.quantity), qty = sumber === 'adj' ? q : -Math.abs(q);   // pindah gudang & pemakaian = barang keluar
      // pindah gudang tidak membawa harga pokok: pakai HPP produk bila Zahir menyertakannya di rincian
      const harga = angka(x.unit_cost ?? x.cost ?? x.unit_price) || (sumber !== 'adj' ? angka(x.product?.unit_cogs ?? x.product?.unit_cost) : 0), dept = x.department || d.department || {}, pr = x.project || d.project || {};
      const gd = (sumber === 'tf' ? x.origin_warehouse || d.origin_warehouse : x.warehouse || d.warehouse) || {}, ke = sumber === 'tf' ? x.destination_warehouse || d.destination_warehouse || {} : {};
      out.push({ transaction_id: String(d.id || d.number || ''), sumber, tanggal: tgl10(d.date), nomor: String(d.number || ''), jenis: sumber === 'tf' ? 'out' : sumber === 'pakai' || /^\s*sample\s*pemakaian\b/i.test(String(d.description || '')) ? 'pakai' : qty < 0 ? 'out' : 'in', baris: i + 1, ke_gudang: String(ke.name || ''),
        keterangan: String(d.description || ''), status: String(d.status?.name || d.status || ''), dibuat: (/dicatat oleh\s+(\S+)\s*$/i.exec(String(d.description || '')) || [])[1] || String(d.created?.user?.name || ''),
        warehouse_id: String(gd.id || gd.name || ''), nama_gudang: String(gd.name || ''), project_id: String(dept.name || ''), nama_area: String(dept.name || ''),
        salesman_id: String(pr.id || pr.name || ''), nama_salesman: String(pr.name || ''),
        product_id: String(x.product?.id || x.product?.code || ''), kode_produk: String(x.product?.code || ''), nama_produk: String(x.product?.name || ''), satuan: String(x.unit?.name || x.unit?.code || ''),
        qty, harga, nilai: qty * harga });
    });
  }
  return out;
}

module.exports = { sampleBaris, LAPORAN, saringPeriode, lengkapiRincian, seragamDokumen, pecah, seragam, perDokumen, perBaris, penawaranBaris, listOf, angka, K };
