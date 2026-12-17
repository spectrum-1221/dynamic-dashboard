# Dynamic Dashboard v1.5.1

Dasbor kinerja sales dan pergerakan sample untuk Zahir ERP / Zahir Online. Polanya sama dengan Zahir Dashboard:
- login dengan akun Zahir, lalu pilih perusahaan;
- semua data diambil dari **laporan API Zahir**; tidak ada custom query yang dipasang;
- aplikasi hanya membaca data transaksi, tidak mengubahnya.

## Menu

| Menu | Isi | Sumber |
|---|---|---|
| Analitik | Penjualan vs nilai penawaran, kinerja per salesman, perubahan penjualan per pelanggan dan barang (butuh tombol Bandingkan). Rasio penjualan ÷ penawaran adalah perbandingan nilai, **bukan** konversi per dokumen | `sales_quotations` + `sales_invoice_detail` |
| Penawaran Harga | KPI penawaran; nilai per salesman; grafik tren per salesman (satu garis per salesman; bisa diganti ke Total); daftar penawaran atau ringkasan per salesman × area | API `GET /api/v2/sales_quotations`; bila daftar tidak memuat `line_items`, qty diambil dari `/api/v2/sales_quotations/{id}`. Nilai memakai `subtotal` (mata uang dasar), bukan `subtotal_origin` |
| Top Pelanggan | Top 15 pelanggan menurut nilai/qty barang **terjual**, dan penjualan per salesman. Laporan: Top 15 / Top 15 per salesman / Semua. Klik baris untuk melihat fakturnya | API `GET /api/v2/reports/sales_invoice_detail` |
| Top Barang | Sama seperti Top Pelanggan, untuk barang terjual | API `sales_invoice_detail` |
| Barang Diminta | Semua pindah gudang, **tanpa syarat gudang** (sample = barang diminta). Top 15 barang menurut frekuensi (jumlah dokumen) atau qty, rekap per gudang tujuan, dan rincian dari gudang → ke gudang | API `GET /api/v2/reports/inventory_transfer_detail` |

**Input Sample** (menu Sample): satu-satunya fitur yang **menulis** ke Zahir, atas nama akun Zahir yang sedang login, sebagai Draft.
- **Sample In**: *Inventory Adjustment* (`POST /api/v2/inventory_adjustments`, cadangan `/api/v2/defaults/inventory_adjustments`), qty positif.
- **Sample Out**: *Pindah Gudang* (`POST /api/v2/inventory_transfers`) dari gudang asal ke gudang tujuan. Dokumen Sample Out lama (Inventory Adjustment qty negatif) tetap tampil dan bisa diubah.
- **Sample Pemakaian**: *Inventory Consumption* (`POST /api/v2/inventory_consumptions`).
Bentuk data pindah gudang dan pemakaian mengikuti form web Zahir; belum diuji ke server Zahir asli. Nilai Sample Out memakai HPP produk bila Zahir menyertakannya di rincian dokumen; bila tidak, tampil "—". Gudang, departemen, proyek, akun, dan produk diambil dari data master Zahir; nilai bawaan dari `GET /api/v2/defaults/inventory_adjustments`. Saat Tim & Akses aktif, hanya peran dengan centang **Input sample** (dan akses menu Barang Diminta) yang bisa memakainya; saat tidak aktif, semua pengguna bisa. Dokumen sample tidak muncul di laporan Barang Diminta, karena laporan itu membaca pindah gudang.

**Filter global:** periode, salesman, area (= departemen Zahir; namanya bisa diganti di Pengaturan), dan gudang tujuan.

**Laporan detail** di setiap menu:
- bisa diurutkan dan dicari;
- punya baris total;
- bisa diunduh sebagai CSV atau Excel (.xlsx), dicetak, atau dijadikan PDF lengkap dengan kartu dan grafik (lewat "Simpan sebagai PDF" di dialog cetak).

## Laporan API Zahir

Cara pengambilan:
- **Rentang:** diambil per bulan, semua halaman, dengan `date[$gte]`, `date[$lte]`, `page`, dan `per_page=500`.
- **Penawaran & penjualan:** ditambah `label_currency=Base Currency&display_currency=amount`.
- **Parameter `period`:** dicoba berurutan (penawaran & penjualan: `daily` → `this-month` → tanpa period; pindah gudang: `daily` → tanpa period). Yang diterima Zahir diingat selama aplikasi berjalan.

Bentuk respons laporan **BELUM TERVERIFIKASI**. Karena itu aplikasi membacanya secara longgar:
- data bersarang (transaksi → rincian), datar (`customer__name`), atau dikelompokkan per tanggal sama-sama dipecah sampai baris rincian;
- setiap kolom dasbor dicari dari beberapa nama kandidat, misalnya `customer.name` / `contact.name`, `project.name` (salesman), `department.name` (area), `product.code`, `quantity`, `amount`, `origin_warehouse.name` / `from_warehouse.name`, `destination_warehouse.name` / `to_warehouse.name`;
- daftar kandidatnya ada di `laporan.js`.

Menu **Pengaturan → Cek respons API** menampilkan kolom Zahir yang terbaca untuk tiap kolom dasbor, beserta contoh respons mentah. Bila ada kolom yang tidak terbaca (misalnya salesman kosong), kirimkan isi layar itu untuk disesuaikan.

## Salesman

Salesman diambil dari **proyek** Zahir (`project.id` / `project.name`) pada transaksi: penawaran (`sales_quotations`) dan faktur penjualan (`sales_invoice_detail`). Setiap salesman dibuatkan satu proyek, sehingga proyek inilah yang dipakai untuk otorisasi Tim & Akses (salesman A tidak bisa melihat data salesman B). Proyek pada baris barang didahulukan; bila kosong dipakai proyek di kepala dokumen. Untuk penawaran, satu dokumen dihitung milik proyek baris pertamanya.

**Area** diambil dari **departemen** Zahir (`department.name`).

## Menjalankan

- **Windows (.exe):** `npm install` lalu `npm run build:win`. Hasilnya `dist/win/DynamicDashboard.exe`. Dobel-klik, lalu browser terbuka ke `http://localhost:3510`.
- **Desktop:** `npm run build:desktop`.
- **Pengembangan:** `npm install` lalu `npm start`.

Akses dari komputer lain diatur dengan centang di halaman login, bagian *Lokasi server*.

Variabel lingkungan:
- `PORT`
- `ZI_LAN=1`
- `ZAHIR_CLIENT_B64` (atau berkas `client.txt` di samping exe)
- `ZAHIR_ALLOWED_HOSTS`
- `DATA_ROOT`

## Tim & Akses

Hak akses per **peran** (ACL), diatur Admin di menu Tim & Akses:
- Tiap peran menentukan menu yang boleh dibuka, cakupan data (**Semua** atau **Proyek sendiri**), serta izin ekspor & cetak, input sample, edit sample, dan kelola akses.
- Peran bawaan: **Admin** (semua menu, semua data, semua izin), **Manajer** (semua menu, semua data, tanpa input/edit sample dan tanpa kelola akses), **Salesman** (hanya menu Sample, hanya data proyeknya sendiri, boleh input & edit sample). Peran bisa diubah, ditambah, atau dihapus (bila tidak dipakai).
- Tiap pengguna = email akun Zahir + satu peran (+ proyek Zahir-nya bila perannya "Proyek sendiri").
- Email di `ADMIN_EMAILS` selalu Admin penuh, apa pun isi pengaturan.
- Pengaturan versi lama (tanpa peran) otomatis memakai peran bawaan; penggunanya menjadi Salesman.
- Pembatasan menu, data, dan sample juga diperiksa di server, bukan hanya disembunyikan di tampilan.

Fitur ini **tidak aktif** sampai `ADMIN_EMAILS` diisi. Setelah aktif, semua pengguna harus login ulang, dan email yang belum didaftarkan Admin tidak bisa membuka data.

| Variabel | Keterangan |
|---|---|
| `ADMIN_EMAILS` | Email akun Zahir yang menjadi Admin, pisahkan dengan koma |
| `SESSION_SECRET` | Teks acak minimal 32 karakter. Wajib di Vercel |
| `REDIS_URL` | Disarankan: Redis (Vercel Marketplace "Redis" / Redis Cloud, `redis://` atau `rediss://`). Pengaturan Tim & Akses disimpan di sini sehingga **Simpan** langsung berlaku tanpa Redeploy |
| `AKSES_JSON` | Daftar peran & pengguna **tanpa database**. Atur di Tim & Akses, klik **Salin pengaturan**, tempel ke variabel ini di Vercel, lalu Redeploy. Bila Redis tersedia, Redis yang dipakai dan `AKSES_JSON` menjadi isi awal sekaligus cadangan saat Redis tidak bisa dihubungi. Di Vercel tanpa Redis dan tanpa variabel ini: belum ada pengguna terdaftar (hanya Admin yang bisa masuk) |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Opsional: Redis (Vercel Marketplace, Upstash) agar tombol Simpan langsung berlaku tanpa Redeploy. Di luar Vercel tanpa keduanya: disimpan di `akses.json` |
| `AKSES_LOGIN_HOSTS` | Disarankan: host Zahir yang dipercaya untuk identitas login, mis. host perusahaan Anda saja |
| `AKSES_KEY` | Opsional: nama kunci Redis |
| `RSA_PRIVATE_KEY_B64` | Di Vercel diperlukan agar kunci login sama di semua instance |
| `ZAHIR_LAYANAN_EMAIL`, `ZAHIR_LAYANAN_PASSWORD` | Opsional (Secret): akun Zahir untuk menu Sample. Bila diisi (dan `ADMIN_EMAILS` aktif), form, stok, simpan, edit & riwayat Sample memakai akun ini, sehingga akun pengguna tidak perlu izin Penyesuaian Persediaan / Pindah Gudang di Zahir. Pencatat asli ditulis di keterangan dokumen |
| `ZAHIR_LAYANAN_SLUG` | Disarankan bersama akun layanan: alamat database (slug) yang boleh memakai akun layanan |
| `ZAHIR_LAYANAN_CLIENT` | Opsional: client API Zahir untuk akun layanan bila berbeda dari bawaan |

Batasan:
- Peran dashboard tidak mengubah hak akses akun di API Zahir.
- Pengaturan berlaku untuk seluruh instalasi, bukan per perusahaan.
- Pembatasan menu di server berlaku per laporan; Top Pelanggan dan Top Barang memakai laporan yang sama.
- Larangan ekspor diterapkan di tampilan; data yang sudah tampil tetap bisa disalin.
- Data salesman dibatasi menurut proyek pada dokumen (id atau nama proyek); dokumen tanpa proyek tidak terlihat oleh salesman.
- Jangan menyimpan perubahan dari dua Admin bersamaan; pengecekan versinya tidak atomik.
- Mode `AKSES_JSON`: perubahan baru berlaku setelah teksnya ditempel di Vercel dan Redeploy. Teks berisi email pengguna, jadi hanya orang yang punya akses ke project Vercel yang bisa melihatnya.
- Server on-premise dengan domain sendiri perlu didaftarkan di `ZAHIR_ALLOWED_HOSTS` agar menerima client yang dikonfigurasi. Di Vercel, alamat lokal/privat ditolak.

## Pengaturan (per perusahaan, disimpan di browser)

- **Nama untuk departemen:** bawaan *Area*.
