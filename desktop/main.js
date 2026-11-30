// Zahir Sales Dashboard — aplikasi desktop (Electron): jendela sendiri + ikon tray, membungkus server yang sama dengan versi web/exe.
const { app, BrowserWindow, Tray, Menu, shell, dialog, nativeImage } = require('electron');
const path = require('path'); const net = require('net'); const fs = require('fs');
if (!app.requestSingleInstanceLock()) app.quit();
else {
  let win = null, tray = null, port = 0;
  const ICON = path.join(__dirname, 'icons', process.platform === 'win32' ? 'icon.ico' : 'icon.png').replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep);
  const exeDir = path.dirname(process.execPath);
  const portable = app.isPackaged && (fs.existsSync(path.join(exeDir, 'portable.txt')) || fs.existsSync(path.join(exeDir, 'data'))) ? exeDir : null;
  if (app.isPackaged) app.setPath('userData', path.join(app.getPath('appData'), 'ZahirSalesDashboard'));
  const dataRoot = process.env.DATA_ROOT || portable || app.getPath('userData');
  const terpakai = p => new Promise(r => { const c = net.connect(p, '127.0.0.1'); c.once('connect', () => { c.destroy(); r(true); }); c.once('error', () => r(false)); });
  const portBebas = () => new Promise(res => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
  async function startServer() {
    let want = 3510; try { want = Number(JSON.parse(fs.readFileSync(path.join(dataRoot, 'data', 'settings.json'), 'utf8')).port) || 3510; } catch {}
    port = (await terpakai(want)) ? await portBebas() : want;
    Object.assign(process.env, { PORT: String(port), ZI_DESKTOP: '1', DATA_ROOT: dataRoot, OPEN_BROWSER: '0' });
    const mod = require(path.join(__dirname, '..', 'server.js'));
    mod.onQuit = () => app.quit();
    const s = mod.mulai(); await new Promise((res, rej) => { s.once('listening', res); s.once('error', rej); });
  }
  function createWindow() {
    win = new BrowserWindow({ width: 1366, height: 860, minWidth: 900, minHeight: 600, show: false, title: 'Zahir Sales Dashboard', icon: ICON, autoHideMenuBar: true, webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true } });
    win.loadURL(`http://127.0.0.1:${port}/`); win.once('ready-to-show', () => win.show());
    const luar = url => { if (/^https?:\/\//i.test(url)) shell.openExternal(url); };
    win.webContents.setWindowOpenHandler(({ url }) => { if (!url.startsWith(`http://127.0.0.1:${port}`)) { luar(url); return { action: 'deny' }; } return { action: 'allow' }; });
    win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(`http://127.0.0.1:${port}`)) { e.preventDefault(); luar(url); } });
    win.on('closed', () => { win = null; app.quit(); });
  }
  const tampil = () => { if (!win) createWindow(); else { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } };
  app.on('second-instance', tampil);
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(async () => {
    try { await startServer(); } catch (e) { dialog.showErrorBox('Zahir Sales Dashboard', 'Server tidak bisa dijalankan: ' + (e && e.stack || e)); app.exit(1); return; }
    const img = nativeImage.createFromPath(ICON); tray = new Tray(img.isEmpty() ? nativeImage.createEmpty() : img); tray.setToolTip('Zahir Sales Dashboard');
    tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Buka Zahir Sales Dashboard', click: tampil }, { label: 'Buka di browser', click: () => shell.openExternal(`http://127.0.0.1:${port}/`) }, { type: 'separator' }, { label: `Versi ${app.getVersion()}`, enabled: false }, { label: 'Keluar', click: () => app.quit() }]));
    tray.on('click', tampil); createWindow();
  });
}
