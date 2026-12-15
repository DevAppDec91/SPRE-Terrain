'use strict';
const { app, BrowserWindow, ipcMain, protocol, net, dialog, shell, Menu, screen, utilityProcess } = require('electron');
// une seule instance : la seconde s'arrête avant de toucher aux fichiers de données
if (!app.requestSingleInstanceLock()) { app.exit(0); process.exit(0); }
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const Droits = require('../shared/droits');
const { pathToFileURL } = require('url');
const { Store, uuid } = require('./db');
const { Wifi, SSID_DEFAUT } = require('./wifi');
const seed = require('./seed');
const maj = require('./updater');

const ROOT = path.join(__dirname, '..');           // src/
const UI = path.join(ROOT, 'renderer');
const AIDE = path.join(ROOT, 'aide');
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
  wifiSsid: SSID_DEFAUT,   // 'maxwell-ng'
  wifiAuto: true,
  vkbd: true,                    // clavier virtuel
  vkbdLayout: 'azerty',
  fullscreen: true,
  zoom: 'auto',   // taille de l'affichage : 'auto' (selon la taille de l'écran) ou facteur fixe
  operateur: '',                 // agent connecté (id)
  majSource: 'github',           // mise à jour : 'github' ou 'dossier'
  majDossier: '',                // dossier (réseau) contenant les zips de mise à jour
  majAuto: true,                 // recherche automatique au démarrage
  pdfDir: ''
};
let CONFIG = Object.assign({}, DEFAULT_CONFIG);
try { Object.assign(CONFIG, JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'))); } catch (e) { /* première ouverture */ }
if (!CONFIG.deviceId) CONFIG.deviceId = 'T-' + uuid().slice(0, 8);
/* 1.8.0 : le réseau par défaut devient « maxwell-ng ». Les tablettes qui avaient gardé l'ancien défaut « einstein »
   (écrit dans config.json au premier lancement) basculent une seule fois ; un autre réseau choisi n'est pas touché. */
/* 1.13.0 : taille d'affichage automatique par défaut (les postes restés sur 100 % y passent une fois) */
if (!CONFIG.zoomMigre) { if (CONFIG.zoom === undefined || +CONFIG.zoom === 1) CONFIG.zoom = 'auto'; CONFIG.zoomMigre = 1; }
if (!CONFIG.wifiSsidMigre) { if (!CONFIG.wifiSsid || CONFIG.wifiSsid === 'einstein') CONFIG.wifiSsid = SSID_DEFAUT; CONFIG.wifiSsidMigre = 1; }
/* écriture atomique : une coupure pendant l'enregistrement ne laisse pas un config.json vide (réglages perdus) */
function saveConfig() {
  try { const tmp = CONFIG_FILE + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(CONFIG, null, 2)); fs.renameSync(tmp, CONFIG_FILE); }
  catch (e) { try { fs.writeFileSync(CONFIG_FILE, JSON.stringify(CONFIG, null, 2)); } catch (e2) { /* journal pas encore prêt */ } }
}
/* nom de fichier proposé à l'enregistrement : sans caractères interdits par Windows ni chemin */
const nomFichier = n => String(n || 'fichier').replace(/[\\/:*?"<>|\x00-\x1f]+/g, '_').replace(/[. ]+$/, '').slice(0, 150) || 'fichier';
saveConfig();

/* ---------- Journal ---------- */
const LOG = [];
function log(msg) {
  const line = new Date().toLocaleString('fr-FR') + ' · ' + msg;
  LOG.push(line); if (LOG.length > 300) LOG.shift();
  try {
    if (fs.existsSync(LOG_FILE) && fs.statSync(LOG_FILE).size > 2 * 1048576) fs.renameSync(LOG_FILE, LOG_FILE + '.1');   // rotation à 2 Mo
    fs.appendFileSync(LOG_FILE, line + os.EOL);
  } catch (e) {}
  send('log', line);
}

/* ---------- Protocole app:// (même origine pour l'appli et les modules intégrés) ---------- */
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);

function inside(base, p) { const r = path.relative(base, p); return r && !r.startsWith('..') && !path.isAbsolute(r); }
/* répertoires de plans déclarés pour les installations */
function dossiersPlans() { return store.list('installations').map(i => i.rep_plans).filter(Boolean).map(d => path.resolve(d)); }
function dansPlans(f) { return dossiersPlans().some(d => inside(d, f) || d === f); }
/* fichiers produits par l'application pendant la session (PDF, Excel, modèles…) : seuls fichiers ouvrables hors plans */
const PRODUITS = new Set();
const EXECUTABLES = /\.(exe|com|bat|cmd|ps1|psm1|vbs|vbe|js|jse|wsf|wsh|msi|msp|scr|hta|cpl|lnk|url|jar|reg|pif|appref-ms)$/i;

function registerProtocol() {
  protocol.handle('app', async (req) => {
    const u = new URL(req.url);
    const rel = decodeURIComponent(u.pathname).replace(/^\/+/, '');
    if (u.host === 'embed') {
      // pages intégrées (Radioprotection, Stratégie) : origine distincte de app://ui, sans accès à l'API de l'application
      if (rel === 'strategie_mesure_donnees.json') {
        const d = store.getParam('strategie_data', null);
        if (!d) return new Response('absent', { status: 404 });
        return new Response(JSON.stringify(d), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
      }
      if (rel === 'logo_cea.png') { const f = path.join(DATA_DIR, 'logo.png'); return fs.existsSync(f) ? net.fetch(pathToFileURL(f).toString()) : new Response(null, { status: 204 }); }
      const f = path.join(UI, 'embed', rel);
      if (!inside(path.join(UI, 'embed'), f) || !fs.existsSync(f)) return new Response('Introuvable', { status: 404 });
      return net.fetch(pathToFileURL(f).toString());
    }
    if (u.host === 'aide') {
      // pages de l'aide (affichage intégré quand le fichier .chm ne peut pas être ouvert) : HTML et CSS uniquement
      const base = path.join(AIDE, 'pages'), f = path.join(base, rel || 'index.html');
      if (!inside(base, f) || !/\.(html|css)$/.test(f) || !fs.existsSync(f)) return new Response('Introuvable', { status: 404 });
      return net.fetch(pathToFileURL(f).toString());
    }
    if (u.host === 'ui') {
      if (rel.startsWith('embed/')) return new Response('', { status: 404 });   // servies par app://embed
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
      const f = path.resolve(p);
      if (!dansPlans(f) || !fs.existsSync(f)) return new Response('Accès refusé', { status: 403 });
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
  onData: () => { send('data-changed', {}); try { envoyerDroits(); } catch (e) {} },
  log,
  auteur: () => { try { return auteurCourant(); } catch (e) { return COMPTE; } }
});
const wifi = new Wifi({
  ssid: CONFIG.wifiSsid, auto: CONFIG.wifiAuto, log, reseauOk: () => store.status.reachable,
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
/* Redimensionnement automatique : l'interface est dessinée pour 1280 × 800 (points) ; le facteur d'agrandissement suit
   la taille de la fenêtre (écran de la tablette, rotation, fenêtre redimensionnée), borné entre 0,75 et 1,8. */
function facteurZoom() {
  const z = CONFIG.zoom;
  if (z !== 'auto' && z !== undefined && z !== null && +z > 0) return +z;
  if (!win || win.isDestroyed()) return 1;
  const [w, h] = win.getContentSize();
  return Math.round(Math.max(0.75, Math.min(1.8, Math.min(w / 1280, h / 800))) * 100) / 100;
}
function appliquerZoom() { if (win && !win.isDestroyed()) win.webContents.setZoomFactor(facteurZoom()); }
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
  win.webContents.on('did-finish-load', appliquerZoom);
  let tz = null; const rezoom = () => { clearTimeout(tz); tz = setTimeout(appliquerZoom, 150); };
  ['resize', 'maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen', 'restore'].forEach(ev => win.on(ev, rezoom));
  win.webContents.on('did-navigate-in-page', appliquerZoom);
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('app://')) e.preventDefault(); });
  win.loadURL('app://ui/index.html');
}

/* ---------- IPC ---------- */
function h(ch, fn) { ipcMain.handle(ch, async (e, ...a) => { try { return await fn(...a); } catch (err) { log('Erreur ' + ch + ' : ' + err.message); throw err; } }); }

/* ---------- Identité (compte Windows) et droits ----------
   L'opérateur est l'agent dont l'identifiant (ou le matricule) correspond au compte Windows ouvert.
   Les droits de chaque profil par onglet viennent du paramètre partagé « droits » (Configuration → Droits).
   Ils sont appliqués ici : l'interface ne fait que masquer ce qui n'est pas autorisé. */
const COMPTE = String(process.env.SPRE_UTILISATEUR || (() => { try { return os.userInfo().username; } catch (e) { return process.env.USERNAME || ''; } })()).trim();
let adminJusqua = 0, adminEchecs = 0, adminBloqueJusqua = 0;
const ADMIN_DUREE = 30 * 60 * 1000;
const adminActif = () => Date.now() < adminJusqua;
function agentCourant() {
  const c = COMPTE.toLowerCase(); if (!c) return null;
  return store.list('agents').find(a => a.actif !== 0 && a.actif !== false && [a.identifiant, a.matricule].some(x => x && String(x).trim().toLowerCase() === c)) || null;
}
function profilCourant(a = agentCourant()) { return adminActif() ? 'admin' : Droits.profilAgent(a); }
const estAdmin = () => profilCourant() === 'admin';
const matriceDroits = () => Droits.visibilite(store.getParam('visibilite', null));
function auteurCourant() {
  const a = agentCourant();
  const nom = a ? `${String(a.nom || '').toUpperCase()} ${a.prenom || ''}`.trim() : `compte ${COMPTE || '?'}`;
  return adminActif() ? nom + ' (administrateur)' : nom;
}
function identite() {
  const a = agentCourant();
  return { compte: COMPTE, agent: a ? { id: a.id, nom: a.nom, prenom: a.prenom } : null, profil: profilCourant(a), admin: adminActif(), adminJusqua,
    adminDefini: !!store.getParam('admin_mdp', null), visibilite: matriceDroits() };
}
function exiger(ok, quoi) {
  if (ok) { if (adminActif()) adminJusqua = Date.now() + ADMIN_DUREE; return; }   // activité en mode administrateur : prolonge la session
  log(`Action refusée (${quoi}) au profil ${profilCourant()} — compte ${COMPTE}.`);
  throw new Error(`Droits insuffisants pour ${quoi}. Votre profil ne le permet pas : demandez le profil « Saisie » ou passez en mode administrateur.`);
}
const exigerOnglet = (o, quoi) => exiger(Droits.niveau(matriceDroits(), profilCourant(), o) >= 2, quoi);
const exigerTable = (t, obj) => exiger(Droits.peutEcrire(matriceDroits(), profilCourant(), t, obj), 'modifier « ' + t + ' »');
let notifDroits = '';
function envoyerDroits() { const d = identite(); const k = JSON.stringify(d); if (k !== notifDroits) { notifDroits = k; send('droits', d); } }
setInterval(() => { if (adminJusqua && !adminActif()) { adminJusqua = 0; log('Mode administrateur terminé (inactivité).'); } envoyerDroits(); }, 15000);

const mdpHash = (mdp, sel) => crypto.pbkdf2Sync(String(mdp), 'spre-admin:' + sel, 200000, 32, 'sha256').toString('hex');
h('droits:get', () => identite());
h('admin:connexion', (mdp) => {
  if (Date.now() < adminBloqueJusqua) throw new Error('Trop d\'essais : réessayez dans quelques secondes.');
  const enr = store.getParam('admin_mdp', null);
  if (!enr) throw new Error('Aucun mot de passe administrateur n\'est encore défini.');
  const ok = crypto.timingSafeEqual(Buffer.from(enr.hash, 'hex'), Buffer.from(mdpHash(mdp || '', enr.sel), 'hex'));
  if (!ok) { if (++adminEchecs >= 5) { adminBloqueJusqua = Date.now() + 30000; adminEchecs = 0; } log(`Mot de passe administrateur erroné (compte ${COMPTE}).`); envoyerDroits(); return false; }
  adminEchecs = 0; adminJusqua = Date.now() + ADMIN_DUREE; log(`Mode administrateur ouvert (compte ${COMPTE}).`); envoyerDroits(); return true;
});
h('admin:deconnexion', () => { adminJusqua = 0; log('Mode administrateur fermé.'); envoyerDroits(); return true; });
h('admin:definir', (mdp) => {
  // premier mot de passe : possible tant qu'aucun n'existe ; ensuite, seulement en mode administrateur
  if (store.getParam('admin_mdp', null)) exiger(estAdmin(), 'changer le mot de passe administrateur');
  if (String(mdp || '').length < 6) throw new Error('le mot de passe doit comporter au moins 6 caractères');
  const sel = crypto.randomBytes(16).toString('hex');
  store.save('params', { id: 'admin_mdp', valeur: { sel, hash: mdpHash(mdp, sel) } }, { motif: 'mot de passe administrateur défini' });
  adminJusqua = Date.now() + ADMIN_DUREE; log(`Mot de passe administrateur défini (compte ${COMPTE}).`); envoyerDroits(); return true;
});
h('droits:set', (vis) => {
  exiger(estAdmin(), 'modifier la table de visibilité');
  store.save('params', { id: 'visibilite', valeur: Droits.visibilite(vis) }, { motif: 'table de visibilité modifiée' }); envoyerDroits(); return identite();
});

/* empreintes des codes PIN : jamais transmises à l'interface (remplacées par « pin_defini ») */
const sansPin = a => { if (!a || !Object.prototype.hasOwnProperty.call(a, 'pin_hash')) return a; const r = Object.assign({}, a, { pin_defini: !!a.pin_hash }); delete r.pin_hash; return r; };
const sansPinHisto = h => { if (h.table_nom !== 'agents') return h; for (const k of ['avant', 'apres']) if (h[k] && typeof h[k] === 'object' && 'pin_hash' in h[k]) h[k] = Object.assign({}, h[k], { pin_hash: h[k].pin_hash ? '[code défini]' : null }); return h; };
h('db:list', (t, o) => t === 'agents' ? store.list(t, o).map(sansPin) : store.list(t, o));
h('db:get', (t, id) => t === 'agents' ? sansPin(store.get(t, id)) : store.get(t, id));
/* contrôle d'ambiance validé : clôturé, plus modifiable ; seul le mode administrateur peut le repasser « en cours » */
function exigerAmbianceOuverte(t, o, suppression) {
  if (t !== 'ambiance' || !o) return;
  const cur = o.id ? store.get('ambiance', o.id) : null;
  if (cur && cur.statut === 'valide') exiger(estAdmin() && (suppression || o.statut === 'en_cours' || o.statut === undefined), 'modifier un contrôle d\'ambiance validé (mode administrateur : « Repasser en cours »)');
  // un seul contrôle en cours par installation : vérifié à la création, au changement d'installation et à la réouverture
  // (un contrôle déjà en cours reste modifiable même si une autre tablette hors réseau en a ouvert un second)
  const inst = o.installation_id || (cur && cur.installation_id), statut = o.statut || (cur && cur.statut);
  const ouverture = !cur || cur.statut === 'valide' || (o.installation_id && o.installation_id !== cur.installation_id);
  if (!suppression && ouverture && inst && statut !== 'valide' && store.list('ambiance').some(x => x.installation_id === inst && x.id !== o.id && x.statut !== 'valide'))
    throw new Error('Un contrôle d\'ambiance est déjà en cours pour cette installation : il doit être validé avant d\'en débuter un nouveau.');
}
// le code PIN ne s'écrit que par pin:definir / pin:retirer (jamais par un enregistrement de fiche agent)
const sansPinEcrit = (t, o) => { if (t === 'agents' && o) { o = Object.assign({}, o); delete o.pin_hash; delete o.pin_defini; } return o; };
h('db:save', (t, o, ctx) => { o = sansPinEcrit(t, o); exigerTable(t, o); exigerAmbianceOuverte(t, o); const r = store.save(t, o, ctx); return t === 'agents' ? sansPin(r) : r; });
h('db:saveMany', (t, l, ctx) => { l = (l || []).map(o => sansPinEcrit(t, o)); for (const o of l) { exigerTable(t, o); exigerAmbianceOuverte(t, o); } const r = store.saveMany(t, l, ctx); return t === 'agents' ? r.map(sansPin) : r; });
h('db:remove', (t, id, ctx) => { exigerTable(t, t === 'imports' ? store.get(t, id) : null); exigerAmbianceOuverte(t, { id }, true); return store.remove(t, id, ctx); });
h('db:historique', (o) => store.historique(o).map(sansPinHisto));
/* code PIN des opérateurs : dérivation lente (PBKDF2), sel = identifiant de l'agent */
const pinHash = (id, pin) => 'pbkdf2$' + crypto.pbkdf2Sync(String(pin), 'spre-terrain:' + id, 120000, 32, 'sha256').toString('hex');
h('pin:definir', (id, pin) => {
  exigerOnglet('config', 'modifier un agent');
  if (!/^\d{4,8}$/.test(String(pin || ''))) throw new Error('le code PIN doit comporter 4 à 8 chiffres');
  store.save('agents', { id, pin_hash: pinHash(id, pin) }, { motif: 'code PIN défini' }); return true;
});
h('pin:retirer', (id) => {
  exigerOnglet('config', 'modifier un agent'); store.save('agents', { id, pin_hash: null }, { motif: 'code PIN retiré' }); return true; });
h('pin:verifier', (id, pin) => {
  const a = store.get('agents', id); if (!a) return false;
  const att = Buffer.from(pinHash(id, pin)), enr = Buffer.from(String(a.pin_hash || ''));
  const ok = !a.pin_hash || (enr.length === att.length && crypto.timingSafeEqual(enr, att));
  if (!ok) log(`Code PIN erroné pour ${a.nom} ${a.prenom}.`);
  return ok;
});
h('param:get', (k, d) => /^admin/.test(String(k)) ? d : store.getParam(k, d));   // empreinte du mot de passe administrateur : jamais transmise à l'interface
h('param:set', (k, v) => {
  const o = Droits.ongletsParam(String(k));
  exiger(o ? o.some(x => Droits.niveau(matriceDroits(), profilCourant(), x) >= 2) : estAdmin(), 'modifier le paramètre « ' + k + ' »');
  return store.setParam(k, v);
});
h('sync:now', () => store.status.reachable || CONFIG.netDbPath ? store.sync('manuelle') : { ok: false, msg: 'Aucun emplacement réseau configuré.' });
h('net:check', () => store.check());
h('status:get', () => ({ db: lastDb || store.status, wifi: lastWifi || wifi.status, config: CONFIG, dataDir: DATA_DIR, version: app.getVersion(), log: LOG.slice(-100) }));
h('config:get', () => CONFIG);
const CONFIG_MODIFIABLE = ['deviceName', 'netDbPath', 'syncIntervalSec', 'wifiSsid', 'wifiAuto', 'vkbd', 'vkbdLayout', 'fullscreen', 'zoom', 'operateur', 'majSource', 'majDossier', 'majAuto'];
h('config:set', async (patch, pin) => {
  const before = Object.assign({}, CONFIG);
  patch = Object.fromEntries(Object.entries(patch || {}).filter(([k]) => CONFIG_MODIFIABLE.includes(k) && k !== 'operateur'));   // opérateur : compte Windows
  if (Object.keys(patch).some(k => /^maj/.test(k))) exigerOnglet('config', 'régler la mise à jour');
  if (Object.keys(patch).some(k => !/^maj/.test(k))) exigerOnglet('config', 'modifier la configuration');
  if (patch.operateur) {
    const a = store.get('agents', patch.operateur);
    if (!a) throw new Error('agent inconnu');
    const att = Buffer.from(pinHash(a.id, pin || '')), enr = Buffer.from(String(a.pin_hash || ''));
    if (a.pin_hash && !(enr.length === att.length && crypto.timingSafeEqual(enr, att))) throw new Error('code PIN incorrect');
    log(`Opérateur : ${String(a.nom).toUpperCase()} ${a.prenom}.`);
  }
  Object.assign(CONFIG, patch); saveConfig();
  if (patch.netDbPath !== undefined && patch.netDbPath !== before.netDbPath) { log('Emplacement de la base réseau : ' + (CONFIG.netDbPath || '(aucun)')); await store.setNetPath(CONFIG.netDbPath); }
  if (patch.wifiSsid !== undefined || patch.wifiAuto !== undefined) wifi.configure({ ssid: CONFIG.wifiSsid, auto: CONFIG.wifiAuto });
  if (patch.syncIntervalSec !== undefined) startLoops();
  if (patch.fullscreen !== undefined && win) win.setFullScreen(!!CONFIG.fullscreen);
  if (patch.zoom !== undefined) appliquerZoom();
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
h('wifi:localisation', () => shell.openExternal('ms-settings:privacy-location'));

h('dialog:openFile', async (opts = {}) => {
  const r = await dialog.showOpenDialog(win, { title: opts.title, properties: ['openFile'], filters: opts.filters });
  return r.canceled ? null : r.filePaths[0];
});
h('dialog:openDir', async (opts = {}) => {
  const r = await dialog.showOpenDialog(win, { title: opts.title || 'Choisir un dossier', defaultPath: opts.defaultPath, properties: ['openDirectory', 'createDirectory'] });
  return r.canceled ? null : r.filePaths[0];
});
h('dialog:saveFile', async (opts = {}) => {
  const r = await dialog.showSaveDialog(win, { title: opts.title, defaultPath: opts.defaultPath ? path.join(CONFIG.pdfDir || app.getPath('documents'), nomFichier(path.basename(String(opts.defaultPath)))) : undefined, filters: opts.filters });
  return r.canceled ? null : r.filePath;
});

/* Lecture / écriture Excel dans un processus isolé et limité dans le temps */
function excelIsole(msg, delai = 60000) {
  return new Promise((resolve, reject) => {
    const child = utilityProcess.fork(path.join(__dirname, 'excel_worker.js'), [], { serviceName: 'SPRE Terrain - Excel' });
    const t = setTimeout(() => { child.kill(); reject(new Error('lecture du fichier Excel trop longue (arrêtée après ' + delai / 1000 + ' s)')); }, delai);
    child.once('message', m => { clearTimeout(t); child.kill(); m.ok ? resolve(m.data) : reject(new Error(m.error)); });
    child.once('exit', code => { clearTimeout(t); reject(new Error('le traitement du fichier Excel s\'est arrêté (code ' + code + ')')); });
    child.postMessage(msg);
  });
}
h('excel:read', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Importer un fichier Excel', properties: ['openFile'], filters: [{ name: 'Excel', extensions: ['xlsx', 'xlsm', 'xls', 'csv'] }] });
  if (r.canceled) return null;
  const x = await excelIsole({ op: 'read', file: r.filePaths[0] });
  if (x.tronque) log(`Import Excel ${x.name} : lecture limitée aux ${x.maxLignes} premières lignes.`);
  return x;
});
h('excel:write', async (defaultName, sheets) => {
  const r = await dialog.showSaveDialog(win, { title: 'Exporter en Excel', defaultPath: path.join(app.getPath('documents'), nomFichier(defaultName)), filters: [{ name: 'Excel', extensions: ['xlsx'] }] });
  if (r.canceled) return null;
  await excelIsole({ op: 'write', file: r.filePath, sheets });
  PRODUITS.add(path.resolve(r.filePath));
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
  if (!dossiersPlans().includes(path.resolve(dir))) throw new Error("dossier non déclaré comme répertoire de plans d'une installation");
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
/* Aide : le fichier .chm est dans app.asar (mis à jour avec l'application) ; il est recopié dans le dossier des données
   pour que le visualiseur d'aide de Windows (hh.exe) puisse le lire, puis ouvert à la page de l'écran en cours. */
h('aide:ouvrir', (page) => {
  page = /^[a-z0-9_-]{1,40}$/.test(String(page || '')) ? page : 'index';
  const src = path.join(AIDE, 'SPRE_Terrain_aide.chm');
  const hh = path.join(process.env.SystemRoot || 'C:\\Windows', 'hh.exe');
  if (process.platform !== 'win32' || !fs.existsSync(src) || !fs.existsSync(hh)) return { chm: false };
  const dir = path.join(DATA_DIR, 'aide'), dest = path.join(dir, 'SPRE_Terrain_aide.chm');
  try {
    fs.mkdirSync(dir, { recursive: true });
    const buf = fs.readFileSync(src);
    // écrit (et non copié) : pas de marque « fichier venant d'Internet » qui bloquerait l'affichage des pages
    if (!fs.existsSync(dest) || !fs.readFileSync(dest).equals(buf)) fs.writeFileSync(dest, buf);
  } catch (e) { if (!fs.existsSync(dest)) { log('Aide : copie impossible (' + e.message + ')'); return { chm: false }; } }   // aide déjà ouverte : fichier verrouillé
  require('child_process').spawn(hh, [`ms-its:${dest}::/${page}.html`], { detached: true, stdio: 'ignore', windowsHide: false }).unref();
  return { chm: true };
});
h('shell:open', (p) => {
  // uniquement : dossiers / fichiers de plans, dossier des données, fichiers produits par l'application ; jamais un programme
  const f = path.resolve(String(p || ''));
  const ok = dansPlans(f) || dossiersPlans().includes(f) || f === path.resolve(DATA_DIR) || PRODUITS.has(f);
  if (!ok) throw new Error('ouverture non autorisée : ' + f);
  if (EXECUTABLES.test(f)) throw new Error('ouverture des programmes et scripts refusée : ' + path.basename(f));
  return shell.openPath(f);
});
h('pdf:save', async (name, opts = {}) => {
  const r = await dialog.showSaveDialog(win, { title: 'Enregistrer en PDF', defaultPath: path.join(CONFIG.pdfDir || app.getPath('documents'), nomFichier(name)), filters: [{ name: 'PDF', extensions: ['pdf'] }] });
  if (r.canceled) return null;
  const buf = await win.webContents.printToPDF({ pageSize: 'A4', landscape: !!opts.landscape, printBackground: true, margins: { marginType: 'custom', top: 0.4, bottom: 0.4, left: 0.4, right: 0.4 } });
  fs.writeFileSync(r.filePath, buf); PRODUITS.add(path.resolve(r.filePath));
  CONFIG.pdfDir = path.dirname(r.filePath); saveConfig();
  log('PDF enregistré : ' + r.filePath);
  shell.openPath(r.filePath);
  return r.filePath;
});
h('print', () => new Promise(res => win.webContents.print({ printBackground: true }, (ok) => res(ok))));
h('db:exportCopy', async () => {
  exiger(estAdmin(), 'exporter une copie complète de la base');
  const r = await dialog.showSaveDialog(win, { title: 'Copie de la base locale', defaultPath: path.join(app.getPath('documents'), 'spre_terrain_' + new Date().toISOString().slice(0, 10) + '.sqlite'), filters: [{ name: 'SQLite', extensions: ['sqlite'] }] });
  if (r.canceled) return null;
  fs.writeFileSync(r.filePath, store.exportBuffer()); PRODUITS.add(path.resolve(r.filePath));
  return r.filePath;
});
h('db:importMerge', async () => {
  exiger(estAdmin(), 'fusionner une autre base');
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
const MARQUEUR = path.join(DATA_DIR, 'demarrage_ok.txt');
h('app:pret', () => { try { fs.writeFileSync(MARQUEUR, app.getVersion() + ' ' + new Date().toISOString()); } catch (e) {} return true; });
h('modele:save', async (nom) => {
  const src = path.join(UI, 'modeles', path.basename(nom));
  if (!fs.existsSync(src)) throw new Error('Modèle introuvable');
  const r = await dialog.showSaveDialog(win, { title: 'Enregistrer le modèle Excel', defaultPath: path.join(app.getPath('documents'), path.basename(nom)), filters: [{ name: 'Excel', extensions: ['xlsx'] }] });
  if (r.canceled) return null;
  fs.copyFileSync(src, r.filePath); PRODUITS.add(path.resolve(r.filePath)); shell.openPath(r.filePath);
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
let majDispo = null;          // dernière version trouvée par majCheck (jamais fournie par la page)
const majCache = {};          // réponse GitHub mise en cache (ETag) : limite de 60 requêtes / h par adresse IP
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
    } else dispo = await maj.checkGithub(net.fetch, majCache);
    majDispo = dispo;
    return Object.assign(base, { dispo, nouvelle: !!dispo && maj.cmpVer(dispo.version, base.actuelle) > 0, source: CONFIG.majSource });
  } catch (e) { return Object.assign(base, { erreur: e.message, source: CONFIG.majSource }); }
}
h('maj:etat', () => majInfoBase());
h('maj:check', () => majCheck());
h('maj:telecharger', async () => {
  exigerOnglet('config', 'mettre à jour l\'application');
  const info = majDispo;
  if (!info) throw new Error("rechercher d'abord une mise à jour");
  await fs.promises.mkdir(MAJ_DIR, { recursive: true });
  const zip = path.join(MAJ_DIR, path.basename(info.nom));
  if (info.source === 'github') await maj.fetchTo(net.fetch, info.url, zip, (d, t) => send('maj-progress', { d, t }));
  else { send('maj-progress', { d: 0, t: info.taille }); await fs.promises.copyFile(info.chemin, zip); send('maj-progress', { d: info.taille, t: info.taille }); }
  const sha = await maj.shaOf(net.fetch, info);
  const r = await maj.prepare(zip, { current: app.getVersion(), electron: ELECTRON_V, expectedSha: sha, outDir: MAJ_DIR, signature: () => maj.sigOf(net.fetch, info) });
  fs.promises.unlink(zip).catch(() => {});
  majPrete = r; log(`Mise à jour ${r.version} téléchargée et contrôlée${sha ? ' (SHA-256 vérifié)' : ''}.`);
  return Object.assign({ sha: !!sha }, r);
});
h('maj:fichier', async () => {
  exigerOnglet('config', 'mettre à jour l\'application');
  const d = await dialog.showOpenDialog(win, { title: 'Zip de mise à jour SPRE Terrain', properties: ['openFile'], filters: [{ name: 'Zip', extensions: ['zip'] }] });
  if (d.canceled) return null;
  const f = d.filePaths[0];
  let sha = null; try { const t = fs.readFileSync(f + '.sha256', 'utf8'); const m = /([0-9a-f]{64})/i.exec(t); sha = m ? m[1] : null; } catch (e) {}
  const sigFichier = v => { for (const c of [path.join(path.dirname(f), maj.nomSig(v)), f + '.sig']) { try { return fs.readFileSync(c, 'utf8'); } catch (e) {} } return null; };
  const r = await maj.prepare(f, { current: app.getVersion(), electron: ELECTRON_V, expectedSha: sha, outDir: MAJ_DIR, signature: sigFichier });
  majPrete = r; log(`Mise à jour ${r.version} préparée depuis ${f}.`);
  return Object.assign({ sha: !!sha }, r);
});
function lancerScript(opts) {
  const base = majInfoBase();
  if (!base.installable) return { ok: false, msg: "Installation possible uniquement depuis l'application Windows (SPRE_Terrain.exe)." };
  if (!base.ecriture) return { ok: false, msg: `Le dossier du programme (${base.dossierProgramme}) n'est pas modifiable par cet utilisateur : copier app.asar à la main ou demander les droits.` };
  const script = path.join(app.getPath('temp'), 'spre_terrain_maj_' + Date.now() + '.cmd');
  fs.writeFileSync(script, maj.installScript(Object.assign({ pid: process.pid, exe: process.execPath, resources: process.resourcesPath, marqueur: MARQUEUR }, opts)));
  const l = maj.lanceur(script);
  require('child_process').spawn(l.cmd, l.args, l.opts).unref();
  setTimeout(() => app.quit(), 300);
  return { ok: true };
}
h('maj:installer', (confirmeAncienne) => {
  exigerOnglet('config', 'mettre à jour l\'application');
  if (!majPrete || !fs.existsSync(majPrete.file)) return { ok: false, msg: "Aucune mise à jour prête : la télécharger d'abord." };
  if (!majPrete.plusRecente && confirmeAncienne !== true) return { ok: false, ancienne: true, msg: `La version ${majPrete.version} n'est pas plus récente que la version installée (${app.getVersion()}).` };
  if (!majPrete.plusRecente) log(`Retour volontaire à la version ${majPrete.version} (installée : ${app.getVersion()}).`);
  log(`Installation de la version ${majPrete.version} (redémarrage).`);
  return lancerScript({ newAsar: majPrete.file });
});
h('maj:retour', () => {
  exigerOnglet('config', 'revenir à la version précédente');
  if (!fs.existsSync(path.join(process.resourcesPath, 'app.asar.bak'))) return { ok: false, msg: 'Aucune version précédente conservée.' };
  log('Retour à la version précédente (redémarrage).');
  return lancerScript({ restore: true });
});
async function majAuto() {
  if (!CONFIG.majAuto) return;
  const r = await majCheck();
  if (r.nouvelle) { log(`Mise à jour disponible : version ${r.dispo.version}.`); send('maj-dispo', r); }
}


/* ---------- Démarrage ---------- */
app.commandLine.appendSwitch('touch-events', 'enabled');
app.commandLine.appendSwitch('lang', 'fr-FR');   // dates jj/mm/aaaa, virgule décimale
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
  try { store.flush(); } catch (err) { /* l'application se ferme quand même */ }
  app.exit(0);
});
app.on('window-all-closed', () => app.quit());

