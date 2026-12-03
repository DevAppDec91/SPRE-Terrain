'use strict';
const { app, BrowserWindow, ipcMain, protocol, net, dialog, shell, Menu, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { pathToFileURL } = require('url');
const { Store, uuid } = require('./db');
const { Wifi } = require('./wifi');
const seed = require('./seed');
const maj = require('./updater');

const ROOT = path.join(__dirname, '..');           // src/
const UI = path.join(ROOT, 'renderer');
const SHARED = path.join(ROOT, 'shared');

/* ---------- Dossier de données : à côté de l'exécutable portable, sinon profil utilisateur ---------- */
/* Dossier de données : à côté du programme (SPRE_Terrain.exe) s'il est accessible en écriture,
   sinon dans le profil utilisateur. En développement : profil utilisateur. */
function pickDataDir() {
  if (process.env.SPRE_DATA_DIR) return process.env.SPRE_DATA_DIR;
  if (app.isPackaged) {
    const d = path.join(path.dirname(process.execPath), 'SPRE_Terrain_donnees');
    try { fs.mkdirSync(d, { recursive: true }); const t = path.join(d, '.ecriture'); fs.writeFileSync(t, 'ok'); fs.unlinkSync(t); return d; } catch (e) { /* dossier protégé */ }
  }
  return path.join(app.getPath('userData'), 'donnees');
}
const DATA_DIR = pickDataDir();
fs.mkdirSync(DATA_DIR, { recursive: true });
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');
const LOG_FILE = path.join(DATA_DIR, 'journal.log');

const DEFAULT_CONFIG = {
  deviceName: os.hostname(),
  deviceId: null,
  netDbPath: '',                 // ex. \\serveur\partage\SPRE\spre_terrain.sqlite
  syncIntervalSec: 60,
  wifiSsid: 'einstein',
  wifiAuto: true,
  vkbd: true,                    // clavier virtuel
  vkbdLayout: 'azerty',
  fullscreen: true,
  zoom: 1,
  operateur: '',                 // agent connecté (id)
  majSource: 'github',           // mise à jour : 'github' ou 'dossier'
  majDossier: '',                // dossier (réseau) contenant les zips de mise à jour
  majAuto: true,                 // recherche automatique au démarrage
  pdfDir: ''
};
let CONFIG = Object.assign({}, DEFAULT_CONFIG);
try { Object.assign(CONFIG, JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'))); } catch (e) { /* première ouverture */ }
if (!CONFIG.deviceId) CONFIG.deviceId = 'T-' + uuid().slice(0, 8);
function saveConfig() { fs.writeFileSync(CONFIG_FILE, JSON.stringify(CONFIG, null, 2)); }
saveConfig();

/* ---------- Journal ---------- */
const LOG = [];
function log(msg) {
  const line = new Date().toLocaleString('fr-FR') + ' · ' + msg;
  LOG.push(line); if (LOG.length > 300) LOG.shift();
  try { fs.appendFileSync(LOG_FILE, line + os.EOL); } catch (e) {}
  send('log', line);
}

/* ---------- Protocole app:// (même origine pour l'appli et les modules intégrés) ---------- */
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);

function inside(base, p) { const r = path.relative(base, p); return r && !r.startsWith('..') && !path.isAbsolute(r); }

function registerProtocol() {
  protocol.handle('app', async (req) => {
    const u = new URL(req.url);
    const rel = decodeURIComponent(u.pathname).replace(/^\/+/, '');
    if (u.host === 'ui') {
      if (rel === 'embed/strategie_mesure_donnees.json') {
        const d = store.getParam('strategie_data', null);
        if (!d) return new Response('absent', { status: 404 });
        return new Response(JSON.stringify(d), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
      }
      if (rel === 'embed/logo_cea.png') {
        const f = path.join(DATA_DIR, 'logo.png');
        if (fs.existsSync(f)) return net.fetch(pathToFileURL(f).toString());
        return new Response('', { status: 404 });
      }
      const f = path.join(UI, rel || 'index.html');
      if (!inside(UI, f) || !fs.existsSync(f)) return new Response('Introuvable', { status: 404 });
      return net.fetch(pathToFileURL(f).toString());
    }
    if (u.host === 'shared') {
      const f = path.join(SHARED, rel);
      if (!inside(SHARED, f)) return new Response('', { status: 403 });
      return net.fetch(pathToFileURL(f).toString());
    }
    if (u.host === 'plan') {
      // fichiers de plans : uniquement dans les répertoires de plans déclarés pour les installations
      const p = u.searchParams.get('p') || '';
      const dirs = store.list('installations').map(i => i.rep_plans).filter(Boolean).map(d => path.resolve(d));
      const f = path.resolve(p);
      if (!dirs.some(d => inside(d, f) || d === f) || !fs.existsSync(f)) return new Response('Accès refusé', { status: 403 });
      return net.fetch(pathToFileURL(f).toString());
    }
    return new Response('', { status: 404 });
  });
}

/* ---------- Base de données et WiFi ---------- */
let win = null;
function send(ch, payload) { if (win && !win.isDestroyed()) win.webContents.send(ch, payload); }
let lastDb = null, lastWifi = null;
const store = new Store({
  localPath: path.join(DATA_DIR, 'spre_terrain_local.sqlite'),
  deviceId: CONFIG.deviceId,
  netPath: CONFIG.netDbPath,
  onStatus: s => { lastDb = s; send('status', { db: s }); },
  onData: () => send('data-changed', {}),
  log
});
const wifi = new Wifi({
  ssid: CONFIG.wifiSsid, auto: CONFIG.wifiAuto, log,
  onStatus: s => {
    const prev = lastWifi; lastWifi = s; send('status', { wifi: s });
    // le WiFi revient : on vérifie tout de suite l'accès à la base réseau
    if (s.onTarget && (!prev || !prev.onTarget)) setTimeout(() => store.check(), 3000);
  }
});

let checkTimer = null, syncTimer = null;
function startLoops() {
  clearInterval(checkTimer); clearInterval(syncTimer);
  checkTimer = setInterval(() => store.check(), 10000);
  syncTimer = setInterval(() => { if (store.status.reachable) store.sync('périodique'); }, Math.max(15, +CONFIG.syncIntervalSec || 60) * 1000);
}

/* ---------- Fenêtre ---------- */
function createWindow() {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  win = new BrowserWindow({
    width: Math.min(1366, width), height: Math.min(900, height), minWidth: 800, minHeight: 560,
    title: 'SPRE Terrain', backgroundColor: '#f3f4f6', show: false, autoHideMenuBar: true,
    fullscreen: !!CONFIG.fullscreen,
    icon: path.join(UI, 'img', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, plugins: true, spellcheck: false }
  });
  Menu.setApplicationMenu(null);
  win.once('ready-to-show', () => { win.show(); if (!CONFIG.fullscreen) win.maximize(); });
  win.webContents.on('did-finish-load', () => win.webContents.setZoomFactor(+CONFIG.zoom || 1));
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('app://')) e.preventDefault(); });
  win.loadURL('app://ui/index.html');
}

/* ---------- IPC ---------- */
function h(ch, fn) { ipcMain.handle(ch, async (e, ...a) => { try { return await fn(...a); } catch (err) { log('Erreur ' + ch + ' : ' + err.message); throw err; } }); }

h('db:list', (t, o) => store.list(t, o));
h('db:get', (t, id) => store.get(t, id));
h('db:save', (t, o) => store.save(t, o));
h('db:saveMany', (t, l) => store.saveMany(t, l));
h('db:remove', (t, id) => store.remove(t, id));
h('param:get', (k, d) => store.getParam(k, d));
h('param:set', (k, v) => store.setParam(k, v));
h('sync:now', () => store.status.reachable || CONFIG.netDbPath ? store.sync('manuelle') : { ok: false, msg: 'Aucun emplacement réseau configuré.' });
h('net:check', () => store.check());
h('status:get', () => ({ db: lastDb || store.status, wifi: lastWifi || wifi.status, config: CONFIG, dataDir: DATA_DIR, version: app.getVersion(), log: LOG.slice(-100) }));
h('config:get', () => CONFIG);
h('config:set', async (patch) => {
  const before = Object.assign({}, CONFIG);
  Object.assign(CONFIG, patch || {}); saveConfig();
  if (patch.netDbPath !== undefined && patch.netDbPath !== before.netDbPath) { log('Emplacement de la base réseau : ' + (CONFIG.netDbPath || '(aucun)')); await store.setNetPath(CONFIG.netDbPath); }
  if (patch.wifiSsid !== undefined || patch.wifiAuto !== undefined) wifi.configure({ ssid: CONFIG.wifiSsid, auto: CONFIG.wifiAuto });
  if (patch.syncIntervalSec !== undefined) startLoops();
  if (patch.fullscreen !== undefined && win) win.setFullScreen(!!CONFIG.fullscreen);
  if (patch.zoom !== undefined && win) win.webContents.setZoomFactor(+CONFIG.zoom || 1);
  return CONFIG;
});
h('net:test', async (p) => {
  // teste un emplacement avant de l'enregistrer
  const dir = path.dirname(p || '');
  const t0 = Date.now();
  const ok = await Promise.race([fs.promises.stat(dir).then(s => s.isDirectory()), new Promise(r => setTimeout(() => r(false), 6000))]).catch(() => false);
  let writable = false, exists = false;
  if (ok) {
    exists = fs.existsSync(p);
    const probe = path.join(dir, '.spre_test_' + CONFIG.deviceId);
    writable = await fs.promises.writeFile(probe, 'ok').then(() => fs.promises.unlink(probe)).then(() => true).catch(() => false);
  }
  return { ok, writable, exists, ms: Date.now() - t0 };
});
h('wifi:scan', () => wifi.scan());
h('wifi:connect', (s) => wifi.connect(s));
h('wifi:tick', () => wifi.tick());

h('dialog:openFile', async (opts = {}) => {
  const r = await dialog.showOpenDialog(win, { title: opts.title, properties: ['openFile'], filters: opts.filters });
  return r.canceled ? null : r.filePaths[0];
});
h('dialog:openDir', async (opts = {}) => {
  const r = await dialog.showOpenDialog(win, { title: opts.title || 'Choisir un dossier', defaultPath: opts.defaultPath, properties: ['openDirectory', 'createDirectory'] });
  return r.canceled ? null : r.filePaths[0];
});
h('dialog:saveFile', async (opts = {}) => {
  const r = await dialog.showSaveDialog(win, { title: opts.title, defaultPath: opts.defaultPath ? path.join(CONFIG.pdfDir || app.getPath('documents'), opts.defaultPath) : undefined, filters: opts.filters });
  return r.canceled ? null : r.filePath;
});

h('excel:read', async (file) => {
  if (!file) {
    const r = await dialog.showOpenDialog(win, { title: 'Importer un fichier Excel', properties: ['openFile'], filters: [{ name: 'Excel', extensions: ['xlsx', 'xlsm', 'xls', 'csv'] }] });
    if (r.canceled) return null; file = r.filePaths[0];
  }
  return readExcel(file);
});
h('excel:write', async (defaultName, sheets) => {
  const XLSX = require('xlsx');
  const r = await dialog.showSaveDialog(win, { title: 'Exporter en Excel', defaultPath: path.join(app.getPath('documents'), defaultName), filters: [{ name: 'Excel', extensions: ['xlsx'] }] });
  if (r.canceled) return null;
  const wb = XLSX.utils.book_new();
  for (const s of sheets) {
    const ws = XLSX.utils.aoa_to_sheet(s.rows);
    if (s.cols) ws['!cols'] = s.cols.map(w => ({ wch: w }));
    XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31));
  }
  XLSX.writeFile(wb, r.filePath);
  log('Export Excel : ' + r.filePath);
  return r.filePath;
});
h('json:read', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Importer un fichier JSON', properties: ['openFile'], filters: [{ name: 'JSON', extensions: ['json'] }] });
  if (r.canceled) return null;
  return { name: path.basename(r.filePaths[0]), data: JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8')) };
});
h('file:list', async (dir) => {
  if (!dir) return [];
  const ok = await Promise.race([fs.promises.stat(dir).then(s => s.isDirectory()), new Promise(r => setTimeout(() => r(false), 5000))]).catch(() => false);
  if (!ok) return null;
  const out = [];
  async function walk(d, depth) {
    for (const e of await fs.promises.readdir(d, { withFileTypes: true })) {
      const f = path.join(d, e.name);
      if (e.isDirectory() && depth < 2) await walk(f, depth + 1);
      else if (e.isFile()) out.push({ name: path.relative(dir, f), path: f, ext: path.extname(e.name).toLowerCase().slice(1) });
      if (out.length > 500) return;
    }
  }
  await walk(dir, 0);
  return out.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
});
h('shell:open', (p) => shell.openPath(p));
h('pdf:save', async (name, opts = {}) => {
  const r = await dialog.showSaveDialog(win, { title: 'Enregistrer en PDF', defaultPath: path.join(CONFIG.pdfDir || app.getPath('documents'), name), filters: [{ name: 'PDF', extensions: ['pdf'] }] });
  if (r.canceled) return null;
  const buf = await win.webContents.printToPDF({ pageSize: 'A4', landscape: !!opts.landscape, printBackground: true, margins: { marginType: 'custom', top: 0.4, bottom: 0.4, left: 0.4, right: 0.4 } });
  fs.writeFileSync(r.filePath, buf);
  CONFIG.pdfDir = path.dirname(r.filePath); saveConfig();
  log('PDF enregistré : ' + r.filePath);
  shell.openPath(r.filePath);
  return r.filePath;
});
h('print', () => new Promise(res => win.webContents.print({ printBackground: true }, (ok) => res(ok))));
h('db:exportCopy', async () => {
  const r = await dialog.showSaveDialog(win, { title: 'Copie de la base locale', defaultPath: path.join(app.getPath('documents'), 'spre_terrain_' + new Date().toISOString().slice(0, 10) + '.sqlite'), filters: [{ name: 'SQLite', extensions: ['sqlite'] }] });
  if (r.canceled) return null;
  fs.writeFileSync(r.filePath, store.exportBuffer());
  return r.filePath;
});
h('db:importMerge', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Fusionner une base SQLite', properties: ['openFile'], filters: [{ name: 'SQLite', extensions: ['sqlite', 'db'] }] });
  if (r.canceled) return null;
  const res = await store.importDatabase(r.filePaths[0]);
  log(`Fusion de ${path.basename(r.filePaths[0])} : ${res.toA} ligne(s) reçue(s).`);
  return res;
});
h('logo:set', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Logo (PNG)', properties: ['openFile'], filters: [{ name: 'Image PNG', extensions: ['png'] }] });
  if (r.canceled) return null;
  fs.copyFileSync(r.filePaths[0], path.join(DATA_DIR, 'logo.png'));
  return true;
});
h('app:quit', () => app.quit());
h('modele:save', async (nom) => {
  const src = path.join(UI, 'modeles', path.basename(nom));
  if (!fs.existsSync(src)) throw new Error('Modèle introuvable');
  const r = await dialog.showSaveDialog(win, { title: 'Enregistrer le modèle Excel', defaultPath: path.join(app.getPath('documents'), path.basename(nom)), filters: [{ name: 'Excel', extensions: ['xlsx'] }] });
  if (r.canceled) return null;
  fs.copyFileSync(src, r.filePath); shell.openPath(r.filePath);
  log('Modèle enregistré : ' + r.filePath);
  return r.filePath;
});
h('app:shortcut', () => {
  // raccourci Bureau vers le programme Electron officiel, avec l'icône SPRE Terrain du dossier
  if (process.platform !== 'win32') return { ok: false, msg: 'Disponible uniquement sous Windows.' };
  const dir = path.dirname(process.execPath);
  const ico = path.join(dir, 'SPRE_Terrain.ico');
  const lnk = path.join(app.getPath('desktop'), 'SPRE Terrain.lnk');
  const ok = shell.writeShortcutLink(lnk, 'create', { target: process.execPath, cwd: dir, description: 'SPRE Terrain', icon: fs.existsSync(ico) ? ico : process.execPath, iconIndex: 0, appUserModelId: 'fr.spre.terrain' });
  log(ok ? 'Raccourci créé : ' + lnk : 'Création du raccourci impossible.');
  return { ok, path: lnk };
});
h('app:openDataDir', () => shell.openPath(DATA_DIR));

/* ---------- Mise à jour de l'application ---------- */
const MAJ_DIR = path.join(DATA_DIR, 'maj');
const ELECTRON_V = process.versions.electron;
let majPrete = null;          // { version, file } : app.asar extrait et contrôlé, prêt à installer
function majInfoBase() {
  const res = process.resourcesPath, bak = path.join(res, 'app.asar.bak');
  let bakVersion = null;
  try { if (fs.existsSync(bak)) bakVersion = maj.asarPackage(fs.readFileSync(bak)).version; } catch (e) {}
  return { actuelle: app.getVersion(), electron: ELECTRON_V, installable: app.isPackaged && process.platform === 'win32',
    ecriture: app.isPackaged ? maj.canWrite(res) : false, dossierProgramme: path.dirname(process.execPath), precedente: bakVersion, prete: majPrete ? majPrete.version : null };
}
async function majCheck() {
  const base = majInfoBase();
  try {
    let dispo = null;
    if (CONFIG.majSource === 'dossier') {
      if (!CONFIG.majDossier) throw new Error('aucun dossier de mise à jour configuré');
      dispo = await Promise.race([maj.checkDir(CONFIG.majDossier), new Promise((_, r) => setTimeout(() => r(new Error('dossier inaccessible')), 8000))]);
    } else dispo = await maj.checkGithub(net.fetch);
    return Object.assign(base, { dispo, nouvelle: !!dispo && maj.cmpVer(dispo.version, base.actuelle) > 0, source: CONFIG.majSource });
  } catch (e) { return Object.assign(base, { erreur: e.message, source: CONFIG.majSource }); }
}
h('maj:etat', () => majInfoBase());
h('maj:check', () => majCheck());
h('maj:telecharger', async (info) => {
  await fs.promises.mkdir(MAJ_DIR, { recursive: true });
  const zip = path.join(MAJ_DIR, info.nom);
  if (info.source === 'github') await maj.fetchTo(net.fetch, info.url, zip, (d, t) => send('maj-progress', { d, t }));
  else { send('maj-progress', { d: 0, t: info.taille }); await fs.promises.copyFile(info.chemin, zip); send('maj-progress', { d: info.taille, t: info.taille }); }
  const sha = await maj.shaOf(net.fetch, info);
  const r = await maj.prepare(zip, { current: app.getVersion(), electron: ELECTRON_V, expectedSha: sha, outDir: MAJ_DIR });
  fs.promises.unlink(zip).catch(() => {});
  majPrete = r; log(`Mise à jour ${r.version} téléchargée et contrôlée${sha ? ' (SHA-256 vérifié)' : ''}.`);
  return Object.assign({ sha: !!sha }, r);
});
h('maj:fichier', async () => {
  const d = await dialog.showOpenDialog(win, { title: 'Zip de mise à jour SPRE Terrain', properties: ['openFile'], filters: [{ name: 'Zip', extensions: ['zip'] }] });
  if (d.canceled) return null;
  const f = d.filePaths[0];
  let sha = null; try { const t = fs.readFileSync(f + '.sha256', 'utf8'); const m = /([0-9a-f]{64})/i.exec(t); sha = m ? m[1] : null; } catch (e) {}
  const r = await maj.prepare(f, { current: app.getVersion(), electron: ELECTRON_V, expectedSha: sha, outDir: MAJ_DIR });
  majPrete = r; log(`Mise à jour ${r.version} préparée depuis ${f}.`);
  return Object.assign({ sha: !!sha }, r);
});
function lancerScript(opts) {
  const base = majInfoBase();
  if (!base.installable) return { ok: false, msg: "Installation possible uniquement depuis l'application Windows (SPRE_Terrain.exe)." };
  if (!base.ecriture) return { ok: false, msg: `Le dossier du programme (${base.dossierProgramme}) n'est pas modifiable par cet utilisateur : copier app.asar à la main ou demander les droits.` };
  const script = path.join(app.getPath('temp'), 'spre_terrain_maj_' + Date.now() + '.cmd');
  fs.writeFileSync(script, maj.installScript(Object.assign({ pid: process.pid, exe: process.execPath, resources: process.resourcesPath }, opts)));
  require('child_process').spawn('cmd.exe', ['/d', '/c', script], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  setTimeout(() => app.quit(), 300);
  return { ok: true };
}
h('maj:installer', () => {
  if (!majPrete || !fs.existsSync(majPrete.file)) return { ok: false, msg: "Aucune mise à jour prête : la télécharger d'abord." };
  log(`Installation de la version ${majPrete.version} (redémarrage).`);
  return lancerScript({ newAsar: majPrete.file });
});
h('maj:retour', () => {
  if (!fs.existsSync(path.join(process.resourcesPath, 'app.asar.bak'))) return { ok: false, msg: 'Aucune version précédente conservée.' };
  log('Retour à la version précédente (redémarrage).');
  return lancerScript({ restore: true });
});
async function majAuto() {
  if (!CONFIG.majAuto) return;
  const r = await majCheck();
  if (r.nouvelle) { log(`Mise à jour disponible : version ${r.dispo.version}.`); send('maj-dispo', r); }
}

const { readExcel } = require('./excel');

/* ---------- Démarrage ---------- */
app.commandLine.appendSwitch('touch-events', 'enabled');
app.commandLine.appendSwitch('lang', 'fr-FR');   // dates jj/mm/aaaa, virgule décimale
const single = app.requestSingleInstanceLock();
if (!single) app.quit();
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

if (process.platform === 'win32') app.setAppUserModelId('fr.spre.terrain');
app.whenReady().then(async () => {
  registerProtocol();
  await store.open(s => seed.run(s, ROOT));
  log(`Démarrage SPRE Terrain ${app.getVersion()} · poste ${CONFIG.deviceName} (${CONFIG.deviceId}) · données : ${DATA_DIR}`);
  createWindow();
  wifi.start(15000);
  store.check();
  startLoops();
  setTimeout(majAuto, 20000); setInterval(majAuto, 6 * 3600 * 1000);
});

let quitting = false;
app.on('before-quit', async (e) => {
  if (quitting) return;
  e.preventDefault(); quitting = true;
  wifi.stop(); clearInterval(checkTimer); clearInterval(syncTimer);
  try { store.flush(); if (store.status.reachable && store.status.pending) await Promise.race([store.sync('fermeture'), new Promise(r => setTimeout(r, 8000))]); } catch (err) {}
  store.flush();
  app.exit(0);
});
app.on('window-all-closed', () => app.quit());

