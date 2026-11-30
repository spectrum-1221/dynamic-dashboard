// Berkas pendamping hasil build. Windows: ZahirSalesDashboard.exe sudah mandiri; ditambah BACA DULU + skrip Inno Setup (untuk Setup.exe)
const fs = require('fs'), path = require('path');
const os = process.argv[2] || 'win'; const root = path.join(__dirname, '..'); const out = path.join(root, 'dist', os);
const ver = require('../package.json').version;
if (os === 'win') {
  fs.writeFileSync(path.join(out, 'portable.txt'), 'Data Zahir Sales Dashboard disimpan di folder ini (data\\).\r\n');
  fs.writeFileSync(path.join(out, 'BACA DULU.txt'), [
    `Zahir Sales Dashboard ${ver} — Windows`, '',
    'ZahirSalesDashboard.exe adalah satu file mandiri. Dobel-klik, browser terbuka otomatis ke http://localhost:3510,',
    'lalu login dengan akun Zahir Online / Zahir ERP dan pilih perusahaan.', '',
    'KREDENSIAL CLIENT API ZAHIR (bila Zahir mewajibkan)',
    '  Tidak ada kredensial yang ditanam di exe. Isi kolom "Client API Zahir" di halaman login, atau buat client.txt',
    '  (client_id:client_secret) di samping ZahirSalesDashboard.exe, atau set variabel lingkungan ZAHIR_CLIENT_B64.', '',
    'AKSES JARINGAN',
    '  Bawaan hanya komputer ini. Centang "Izinkan akses dari komputer lain di jaringan" di halaman login (Lokasi server).',
    '  Alamat untuk komputer lain (http://IP:3510) langsung ditampilkan. Setiap pengguna tetap login dengan akun Zahir masing-masing.', '',
    'DATA',
    '  Aplikasi tidak menyimpan data Zahir. Yang disimpan hanya pengaturan dan jejak audit impor (terenkripsi) di folder data\\.', '',
    'Variabel lingkungan (opsional): PORT=3501  ZI_LAN=1  ZAHIR_CLIENT_B64=...  ZAHIR_ALLOWED_HOSTS=server.kantor.co.id', ''].join('\r\n'));
  fs.writeFileSync(path.join(out, 'installer.iss'), [
    '; Kompilasi di Windows dengan Inno Setup 6:  iscc installer.iss',
    '#define AppName "Zahir Sales Dashboard"', `#define AppVersion "${ver}"`, '#define AppExe "ZahirSalesDashboard.exe"', '',
    '[Setup]', 'AppId={{8A41D2C7-3E19-4F6B-A0C5-71D9E2B4F608}', 'AppName={#AppName}', 'AppVersion={#AppVersion}', 'AppPublisher=Zahir Sales Dashboard',
    'DefaultDirName={autopf}\\Zahir Sales Dashboard', 'DefaultGroupName=Zahir Sales Dashboard', 'OutputDir=.', 'OutputBaseFilename=ZahirSalesDashboard-Setup-{#AppVersion}',
    'SetupIconFile=..\\..\\build\\icon.ico', 'UninstallDisplayIcon={app}\\{#AppExe}', 'Compression=lzma2/max', 'SolidCompression=yes', 'WizardStyle=modern', 'PrivilegesRequiredOverridesAllowed=dialog', '',
    '[Tasks]', 'Name: "desktopicon"; Description: "Buat shortcut di Desktop"; GroupDescription: "Shortcut:"', '',
    '[Dirs]', 'Name: "{app}\\data"; Permissions: users-modify', '',
    '[Files]', 'Source: "{#AppExe}"; DestDir: "{app}"; Flags: ignoreversion', 'Source: "BACA DULU.txt"; DestDir: "{app}"; Flags: ignoreversion',
    'Source: "portable.txt"; DestDir: "{app}"; Flags: ignoreversion', 'Source: "client.txt"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist', '',
    '[Icons]', 'Name: "{group}\\Zahir Sales Dashboard"; Filename: "{app}\\{#AppExe}"', 'Name: "{group}\\Hapus Zahir Sales Dashboard"; Filename: "{uninstallexe}"',
    'Name: "{autodesktop}\\Zahir Sales Dashboard"; Filename: "{app}\\{#AppExe}"; Tasks: desktopicon', '',
    '[Run]', 'Filename: "{app}\\{#AppExe}"; Description: "Jalankan Zahir Sales Dashboard sekarang"; Flags: nowait postinstall skipifsilent', ''].join('\r\n'));
} else {
  fs.writeFileSync(path.join(out, 'README.txt'), `Zahir Sales Dashboard ${ver} — Linux\nchmod +x zahir-sales-dashboard && PORT=3510 ./zahir-sales-dashboard\nData: ~/.zahir-sales-dashboard/data. Variabel: PORT, ZI_LAN, DATA_ROOT, ZAHIR_CLIENT_B64, ZAHIR_ALLOWED_HOSTS.\n`);
}
console.log('Pendamping disalin ke', out);
