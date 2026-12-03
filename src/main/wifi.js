/* Gestion du WiFi sous Windows via netsh (aucune dépendance native).
   - état de l'interface (connecté ?, SSID, signal)
   - liste des réseaux visibles et des profils enregistrés
   - reconnexion automatique au réseau cible (« maxwell-ng » par défaut) en cas de perte
   La connexion utilise le profil WiFi enregistré dans Windows (créé une fois par l'informatique / l'utilisateur). */
'use strict';
const SSID_DEFAUT = 'maxwell-ng';   // réseau WiFi cible par défaut (anciennement « einstein »)
const { execFile } = require('child_process');
const IS_WIN = process.platform === 'win32';

function run(cmd, timeout = 15000) {
  return new Promise((resolve) => {
    if (!IS_WIN) return resolve({ ok: false, out: '' });
    // chcp 65001 : sortie en UTF-8 (sinon les accents de « État » arrivent illisibles)
    execFile('cmd.exe', ['/d', '/s', '/c', 'chcp 65001>nul & ' + cmd], { timeout, windowsHide: true, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 },
      (err, stdout) => resolve({ ok: !err, out: stdout || '', err: err ? err.message : null }));
  });
}
const q = s => '"' + String(s).replace(/"/g, '') + '"';

function parseInterfaces(out) {
  // Une ou plusieurs interfaces ; on retient la première interface WiFi
  const blocks = out.split(/\r?\n\s*\r?\n/).filter(b => /SSID|Nom|Name/.test(b));
  const res = { connected: false, ssid: null, signal: null, state: null, iface: null };
  for (const b of blocks) {
    const get = re => { const m = re.exec(b); return m ? m[1].trim() : null; };
    const name = get(/^\s*(?:Nom|Name)\s*:\s*(.+)$/m);
    const state = get(/^\s*(?:État|Etat|State|Ã‰tat)\s*:\s*(.+)$/mi);
    const ssid = get(/^\s*SSID\s*:\s*(.+)$/m);
    const sig = get(/^\s*Signal\s*:\s*(\d+)\s*%/m);
    if (!name && !state) continue;
    res.iface = name; res.state = state;
    res.connected = !!state && /connect/i.test(state) && !/d[ée]connect|disconnect/i.test(state);
    res.ssid = res.connected ? ssid : null;
    res.signal = sig ? +sig : null;
    break;
  }
  return res;
}
/* Windows 11 24H2 : sans l'autorisation de localisation, netsh wlan refuse de lire les informations WiFi */
function localisationRequise(out) { return /(location|localisation|emplacement)/i.test(out) && /(permission|autorisation|acc[eè]s)/i.test(out); }
function parseNetworks(out) {
  const list = [];
  const re = /^\s*SSID\s+\d+\s*:\s*(.*)$/gm; let m;
  while ((m = re.exec(out))) { const s = m[1].trim(); if (s && !list.includes(s)) list.push(s); }
  return list;
}
function parseProfiles(out) {
  const list = [];
  const re = /^\s*(?:Profil Tous les utilisateurs|All User Profile|Profil utilisateur|User Profile)\s*:\s*(.+)$/gmi; let m;
  while ((m = re.exec(out))) list.push(m[1].trim());
  return list;
}

class Wifi {
  constructor(opts) {
    this.target = opts.ssid || SSID_DEFAUT;
    this.auto = opts.auto !== false;
    this.onStatus = opts.onStatus || (() => {});
    this.log = opts.log || (() => {});
    this.reseauOk = opts.reseauOk || (() => false);   // base réseau joignable : la tablette est donc connectée
    this.status = { supported: IS_WIN, connected: false, ssid: null, signal: null, target: this.target, onTarget: false, visible: [], profiles: [], lastAttempt: null, message: IS_WIN ? '' : 'Gestion WiFi disponible uniquement sous Windows.' };
    this._timer = null; this._busy = false; this._fails = 0;
  }
  configure({ ssid, auto }) {
    if (ssid !== undefined) this.target = ssid || SSID_DEFAUT;
    if (auto !== undefined) this.auto = !!auto;
    this.status.target = this.target;
    return this.tick();
  }
  start(intervalMs = 15000) { this.stop(); this.tick(); this._timer = setInterval(() => this.tick(), intervalMs); }
  stop() { clearInterval(this._timer); }

  async refreshInterface() {
    const r = await run('netsh wlan show interfaces');
    Object.assign(this.status, parseInterfaces(r.out));
    this.status.localisation = localisationRequise(r.out);
    this.status.onTarget = this.status.connected && this.status.ssid === this.target;
    return this.status;
  }
  async scan() {
    const r = await run('netsh wlan show networks');
    this.status.visible = parseNetworks(r.out);
    if (localisationRequise(r.out)) this.status.localisation = true;
    const p = await run('netsh wlan show profiles');
    this.status.profiles = parseProfiles(p.out);
    this._emit();
    return this.status;
  }
  async connect(ssid) {
    const s = ssid || this.target;
    this.status.lastAttempt = new Date().toISOString();
    const r = await run(`netsh wlan connect name=${q(s)} ssid=${q(s)}`);
    this.log(`WiFi : tentative de connexion à « ${s} » ${r.ok ? 'envoyée' : 'refusée'}${r.ok ? '' : ' (' + (r.out.trim() || r.err) + ')'}.`);
    if (!r.ok) this.status.message = `Connexion à « ${s} » impossible : profil WiFi absent de Windows ? (${(r.out || '').trim().split(/\r?\n/).pop() || r.err})`;
    await new Promise(res => setTimeout(res, 4000));
    await this.refreshInterface();
    this._emit();
    return this.status;
  }
  async tick() {
    if (!IS_WIN || this._busy) { this._emit(); return this.status; }
    this._busy = true;
    try {
      await this.refreshInterface();
      if (this.status.onTarget) { this._fails = 0; this.status.message = `Connecté à « ${this.target} ».`; }
      else if (this.auto) {
        await this.scan();
        if (this.status.localisation) this.status.message = "Windows refuse la lecture des réseaux WiFi : activer la localisation (Paramètres → Confidentialité et sécurité → Localisation, y compris « Autoriser les applications de bureau »). Tentatives de connexion maintenues.";
        if (this.status.localisation && this.reseauOk()) { /* état WiFi illisible mais réseau joignable : ne pas déranger la connexion */ }
        else if (this.status.visible.includes(this.target) || this.status.localisation) {
          // espacement progressif des tentatives si échecs répétés (15 s → 2 min)
          const wait = Math.min(8, Math.pow(2, this._fails)) - 1;
          if (this._skip > 0) this._skip--;
          else {
            await this.connect(this.target);
            if (this.status.onTarget) { this._fails = 0; this.log(`WiFi : reconnecté à « ${this.target} ».`); }
            else { this._fails++; this._skip = wait; }
          }
        } else this.status.message = `Réseau « ${this.target} » non visible : recherche en cours…`;
      } else this.status.message = this.status.connected ? `Connecté à « ${this.status.ssid} » (reconnexion auto désactivée).` : 'Non connecté.';
    } catch (e) { this.status.message = 'Erreur WiFi : ' + e.message; }
    finally { this._busy = false; this._emit(); }
    return this.status;
  }
  _emit() { this.onStatus(Object.assign({}, this.status)); }
}

module.exports = { Wifi, SSID_DEFAUT, parseInterfaces, parseNetworks, parseProfiles, localisationRequise };
