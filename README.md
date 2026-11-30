# Zahir Sales Dashboard v1.5.1

Dasbor kinerja sales dan pergerakan sample untuk Zahir ERP / Zahir Online. Polanya sama dengan Zahir Dashboard:
- login dengan akun Zahir, lalu pilih perusahaan;
- semua data diambil dari **laporan API Zahir**; tidak ada custom query yang dipasang;
- aplikasi hanya membaca data transaksi, tidak mengubahnya.

## Menu

| Menu | Isi | Sumber |
|---|---|---|
| Penawaran Harga | KPI penawaran; nilai per salesman; matriks salesman × area (proyek); daftar penawaran atau ringkasan per salesman × area | API `GET /api/v2/reports/sales_quotation_detail` |
| Top Pelanggan | Top 15 pelanggan menurut nilai/qty barang **terjual**, dan penjualan per salesman. Laporan: Top 15 / Top 15 per salesman / Semua. Klik baris untuk melihat fakturnya | API `GET /api/v2/reports/sales_invoice_detail` |
| Top Barang | Sama seperti Top Pelanggan, untuk barang terjual | API `sales_invoice_detail` |
| Barang Diminta | Semua pindah gudang, **tanpa syarat gudang** (sample = barang diminta). Top 15 barang menurut frekuensi (jumlah dokumen) atau qty, rekap per gudang tujuan, dan rincian dari gudang → ke gudang | API `GET /api/v2/reports/inventory_transfer_detail` |

**Filter global:** periode, salesman, area (= proyek Zahir; namanya bisa diganti di Pengaturan), dan gudang tujuan.

**Laporan detail** di setiap menu:
- bisa diurutkan dan dicari;
- punya baris total;
- bisa diunduh sebagai CSV atau dicetak.

## Laporan API Zahir

Cara pengambilan:
- **Rentang:** diambil per bulan, semua halaman, dengan `date[$gte]`, `date[$lte]`, `page`, dan `per_page=500`.
- **Penawaran & penjualan:** ditambah `label_currency=Base Currency&display_currency=amount`.
- **Parameter `period`:** dicoba berurutan (penawaran & penjualan: `daily` → `this-month` → tanpa period; pindah gudang: `daily` → tanpa period). Yang diterima Zahir diingat selama aplikasi berjalan.

Bentuk respons laporan **BELUM TERVERIFIKASI**. Karena itu aplikasi membacanya secara longgar:
- data bersarang (transaksi → rincian), datar (`customer__name`), atau dikelompokkan per tanggal sama-sama dipecah sampai baris rincian;
- setiap kolom dasbor dicari dari beberapa nama kandidat, misalnya `customer.name` / `contact.name`, `salesman.name`, `project.name`, `product.code`, `quantity`, `amount`, `origin_warehouse.name` / `from_warehouse.name`, `destination_warehouse.name` / `to_warehouse.name`;
- daftar kandidatnya ada di `laporan.js`.

Menu **Pengaturan → Cek respons API** menampilkan kolom Zahir yang terbaca untuk tiap kolom dasbor, beserta contoh respons mentah. Bila ada kolom yang tidak terbaca (misalnya salesman kosong), kirimkan isi layar itu untuk disesuaikan.

## Salesman

Salesman diambil dari field `employees[].contact` pada transaksi, yaitu penawaran (`sales_quotation_detail`) dan faktur penjualan (`sales_invoice_detail`). Ini sama dengan filter `employees[contact][id]` di API Zahir. Bila satu penawaran punya beberapa salesman, namanya digabung dengan koma dan yang dipakai untuk menyaring adalah salesman pertama.

## Menjalankan

- **Windows (.exe):** `npm install` lalu `npm run build:win`. Hasilnya `dist/win/ZahirSalesDashboard.exe`. Dobel-klik, lalu browser terbuka ke `http://localhost:3510`.
- **Desktop:** `npm run build:desktop`.
- **Pengembangan:** `npm install` lalu `npm start`.

Akses dari komputer lain diatur dengan centang di halaman login, bagian *Lokasi server*.

Variabel lingkungan:
- `PORT`
- `ZI_LAN=1`
- `ZAHIR_CLIENT_B64` (atau berkas `client.txt` di samping exe)
- `ZAHIR_ALLOWED_HOSTS`
- `DATA_ROOT`

## Pengaturan (per perusahaan, disimpan di browser)

- **Nama untuk proyek:** bawaan *Area*.
