/* Base SQLite (sql.js / WebAssembly : aucune compilation native, fonctionne en appli portable).
   - Une base locale (toujours utilisée pour lire/écrire : l'appli reste utilisable hors réseau)
   - Une base réseau (fichier .sqlite sur un partage) synchronisée avec la base locale :
     fusion ligne par ligne, la modification la plus récente gagne (champ updated_at),
     suppressions logiques (deleted = 1) pour qu'elles se propagent.
   - Verrou fichier (.lock) pendant l'écriture réseau pour que deux tablettes n'écrasent pas la base en même temps. */
'use strict';
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');

/* Schéma : colonnes métier de chaque table (les colonnes id, updated_at, deleted, origin sont communes).
   json : colonnes contenant des objets / tableaux (sérialisés en texte). */
const SCHEMA = {
  agents:        { cols: ['nom', 'prenom', 'matricule', 'installations', 'groupes', 'fonction', 'actif'], json: ['installations', 'groupes'] },
  groupes:       { cols: ['nom', 'installations', 'commentaire'], json: ['installations'] },
  installations: { cols: ['nom', 'inb', 'batiment', 'rep_plans', 'classement', 'commentaire'], json: [] },
  emissaires:    { cols: ['installation_id', 'nom', 'repere', 'classement', 'surveillances', 'commentaire', 'suivi'], json: ['surveillances'] },
  balises:       { cols: ['installation_id', 'nom', 'type', 'numero', 'emplacement', 'coefficient', 'classement', 'commentaire', 'suivi', 'surveillances',
                          'capteur', 'tcr', 'eip_delai', 'rca_ref', 'kr', 'kd', 'kp', 'kt', 'kc', 'c', 'x', 's1', 's2', 's3', 'sexp', 'sli'], json: ['surveillances'] },
  types_surveillance: { cols: ['code', 'nom', 'profil', 'ordre'], json: ['profil'] },
  suivi:         { cols: ['emissaire_id', 'type_id', 'annee', 'date', 'periode', 'releve', 'changement', 'ancien_appareil', 'ancien_final',
                          'nouvel_appareil', 'nouveau_initial', 'biberons', 'sequence', 'conforme_manuel', 'valeur', 'operateur', 'commentaire', 'fa', 'duree_init'],
                   json: ['biberons'] },
  requalifs:     { cols: ['date', 'emissaire_id', 'appareil', 'numero_serie', 'donnees', 'etat_final'], json: ['donnees'] },
  zonage:        { cols: ['installation_id', 'donnees', 'ordre'], json: ['donnees'] },
  imports:       { cols: ['module', 'nom', 'donnees'], json: ['donnees'] },
  params:        { cols: ['valeur'], json: ['valeur'] }
};
const META = ['id', 'updated_at', 'deleted', 'origin'];

let SQL = null;
async function initSql() {
  if (SQL) return SQL;
  const initSqlJs = require('sql.js/dist/sql-wasm.js');
  const wasmBinary = fs.readFileSync(require.resolve('sql.js/dist/sql-wasm.wasm'));
  SQL = await initSqlJs({ wasmBinary });
  return SQL;
}

function ensureSchema(db) {
  for (const [t, def] of Object.entries(SCHEMA)) {
    db.run(`CREATE TABLE IF NOT EXISTS ${t} (id TEXT PRIMARY KEY, updated_at TEXT NOT NULL, deleted INTEGER NOT NULL DEFAULT 0, origin TEXT, ${def.cols.map(c => `"${c}"`).join(', ')})`);
    // colonnes ajoutées dans une version ultérieure
    const have = new Set(select(db, `PRAGMA table_info(${t})`).map(r => r.name));
    for (const c of def.cols) if (!have.has(c)) db.run(`ALTER TABLE ${t} ADD COLUMN "${c}"`);
  }
  db.run('CREATE TABLE IF NOT EXISTS meta_local (k TEXT PRIMARY KEY, v TEXT)');
}

function select(db, sql, params) {
  const st = db.prepare(sql);
  try {
    if (params) st.bind(params);
    const rows = [];
    while (st.step()) rows.push(st.getAsObject());
    return rows;
  } finally { st.free(); }
}

function uuid() { return crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(16).toString('hex'); }

let lastStamp = '';
function stamp() {
  // horodatage strictement croissant sur ce poste (deux écritures dans la même ms restent ordonnées)
  let s = new Date().toISOString();
  if (s <= lastStamp) s = new Date(Date.parse(lastStamp) + 1).toISOString();
  lastStamp = s;
  return s;
}

function decode(table, row) {
  const def = SCHEMA[table];
  for (const c of def.json) {
    if (typeof row[c] === 'string' && row[c] !== '') { try { row[c] = JSON.parse(row[c]); } catch (e) { /* garde le texte */ } }
    else if (row[c] === '' || row[c] === undefined) row[c] = null;
  }
  return row;
}
function encodeVal(table, col, v) {
  if (v === undefined) return null;
  if (SCHEMA[table].json.includes(col)) return v === null ? null : JSON.stringify(v);
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v !== null && typeof v === 'object') return JSON.stringify(v);
  return v;
}

function upsertRaw(db, table, row) {
  const cols = META.concat(SCHEMA[table].cols);
  const sql = `INSERT OR REPLACE INTO ${table} (${cols.map(c => `"${c}"`).join(',')}) VALUES (${cols.map(() => '?').join(',')})`;
  db.run(sql, cols.map(c => row[c] === undefined ? null : row[c]));
}

/* Fusion bidirectionnelle a <-> b. Renvoie le nombre de lignes reçues par a et par b. */
function merge(a, b) {
  let toA = 0, toB = 0;
  for (const t of Object.keys(SCHEMA)) {
    const ra = new Map(select(a, `SELECT * FROM ${t}`).map(r => [r.id, r]));
    const rb = new Map(select(b, `SELECT * FROM ${t}`).map(r => [r.id, r]));
    for (const [id, x] of ra) {
      const y = rb.get(id);
      if (!y || x.updated_at > y.updated_at) { upsertRaw(b, t, x); toB++; }
    }
    for (const [id, y] of rb) {
      const x = ra.get(id);
      if (!x || y.updated_at > x.updated_at) { upsertRaw(a, t, y); toA++; }
    }
  }
  return { toA, toB };
}

/* ---------------- Gestionnaire de base ---------------- */
class Store {
  constructor(opts) {
    this.localPath = opts.localPath;
    this.deviceId = opts.deviceId;
    this.netPath = opts.netPath || '';
    this.onStatus = opts.onStatus || (() => {});
    this.onData = opts.onData || (() => {});
    this.log = opts.log || (() => {});
    this.db = null;
    this.status = { mode: 'local', reachable: false, netPath: this.netPath, lastSync: null, pending: false, syncing: false, error: null, lastCheck: null };
    this._saveTimer = null; this._syncTimer = null; this._syncing = null;
  }

  async open(seed) {
    await initSql();
    fs.mkdirSync(path.dirname(this.localPath), { recursive: true });
    if (fs.existsSync(this.localPath)) {
      try { this.db = new SQL.Database(fs.readFileSync(this.localPath)); }
      catch (e) {
        const bad = this.localPath + '.corrompu-' + Date.now();
        fs.renameSync(this.localPath, bad);
        this.log('Base locale illisible, mise de côté : ' + bad);
        this.db = new SQL.Database();
      }
    } else this.db = new SQL.Database();
    ensureSchema(this.db);
    const pend = select(this.db, "SELECT v FROM meta_local WHERE k='pending'")[0];
    this.status.pending = pend ? pend.v === '1' : false;
    const ls = select(this.db, "SELECT v FROM meta_local WHERE k='lastSync'")[0];
    this.status.lastSync = ls ? ls.v : null;
    if (seed) seed(this);
    this._writeLocal();
  }

  setMeta(k, v) { this.db.run('INSERT OR REPLACE INTO meta_local (k,v) VALUES (?,?)', [k, String(v)]); }

  /* ---- accès données ---- */
  list(table, opts = {}) {
    if (!SCHEMA[table]) throw new Error('Table inconnue : ' + table);
    let sql = `SELECT * FROM ${table}`;
    const where = [], params = [];
    if (!opts.includeDeleted) where.push('deleted = 0');
    if (opts.where) for (const [k, v] of Object.entries(opts.where)) {
      if (!SCHEMA[table].cols.includes(k) && k !== 'id') throw new Error('Colonne inconnue : ' + k);
      where.push(`"${k}" = ?`); params.push(v);
    }
    if (where.length) sql += ' WHERE ' + where.join(' AND ');
    return select(this.db, sql, params).map(r => decode(table, r));
  }
  get(table, id) {
    const r = select(this.db, `SELECT * FROM ${table} WHERE id = ?`, [id])[0];
    return r ? decode(table, r) : null;
  }
  save(table, obj) {
    const def = SCHEMA[table];
    if (!def) throw new Error('Table inconnue : ' + table);
    const cur = obj.id ? this.get(table, obj.id) : null;
    const row = { id: obj.id || uuid(), updated_at: stamp(), deleted: 0, origin: this.deviceId };
    for (const c of def.cols) {
      const v = Object.prototype.hasOwnProperty.call(obj, c) ? obj[c] : (cur ? cur[c] : null);
      row[c] = encodeVal(table, c, v);
    }
    upsertRaw(this.db, table, row);
    this._changed();
    return this.get(table, row.id);
  }
  saveMany(table, list) { return list.map(o => this.save(table, o)); }
  remove(table, id) {
    const cur = this.get(table, id);
    if (!cur) return false;
    this.db.run(`UPDATE ${table} SET deleted = 1, updated_at = ?, origin = ? WHERE id = ?`, [stamp(), this.deviceId, id]);
    this._changed();
    return true;
  }
  getParam(key, def) {
    const r = this.get('params', key);
    return r && !r.deleted ? r.valeur : def;
  }
  setParam(key, valeur) { return this.save('params', { id: key, valeur }); }

  _changed() {
    this.status.pending = true;
    this.setMeta('pending', '1');
    clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => this._writeLocal(), 250);
    if (this.status.reachable) { clearTimeout(this._syncTimer); this._syncTimer = setTimeout(() => this.sync('modification'), 1500); }
    this._emit();
  }
  _writeLocal() {
    const tmp = this.localPath + '.tmp';
    fs.writeFileSync(tmp, Buffer.from(this.db.export()));
    fs.renameSync(tmp, this.localPath);
  }
  flush() { clearTimeout(this._saveTimer); if (this.db) this._writeLocal(); }
  _emit() { this.status.netPath = this.netPath; this.onStatus(Object.assign({}, this.status)); }

  setNetPath(p) { this.netPath = (p || '').trim(); this.status.reachable = false; this.status.mode = 'local'; this._emit(); return this.check(); }

  /* ---- surveillance de l'accès réseau ---- */
  async check() {
    const was = this.status.reachable;
    let ok = false;
    if (this.netPath) {
      const dir = path.dirname(this.netPath);
      ok = await withTimeout(fsp.stat(dir).then(s => s.isDirectory()), 5000).catch(() => false);
    }
    this.status.reachable = !!ok;
    this.status.mode = ok ? 'reseau' : 'local';
    this.status.lastCheck = new Date().toISOString();
    if (!ok && this.netPath) this.status.error = 'Emplacement réseau inaccessible : travail sur la base locale.';
    if (ok && !was) { this.log('Réseau retrouvé : synchronisation.'); await this.sync('reconnexion'); }
    else this._emit();
    return this.status;
  }

  /* ---- synchronisation ---- */
  sync(reason) {
    if (this._syncing) return this._syncing;
    this._syncing = this._doSync(reason).finally(() => { this._syncing = null; });
    return this._syncing;
  }
  async _doSync(reason) {
    if (!this.netPath) { this.status.error = null; this._emit(); return { ok: false, msg: 'Aucun emplacement réseau configuré.' }; }
    this.status.syncing = true; this._emit();
    const lock = this.netPath + '.lock';
    let locked = false;
    try {
      const dir = path.dirname(this.netPath);
      const okDir = await withTimeout(fsp.stat(dir).then(s => s.isDirectory()), 5000).catch(() => false);
      if (!okDir) throw new Error('Emplacement réseau inaccessible.');
      locked = await acquireLock(lock, this.deviceId);
      if (!locked) throw new Error('Base réseau verrouillée par un autre poste, nouvel essai plus tard.');
      let net;
      const exists = await withTimeout(fsp.stat(this.netPath).then(() => true), 5000).catch(() => false);
      if (exists) {
        const buf = await withTimeout(fsp.readFile(this.netPath), 20000);
        net = new SQL.Database(buf);
      } else net = new SQL.Database();
      ensureSchema(net);
      const { toA, toB } = merge(this.db, net);
      if (toB > 0 || !exists) {
        await backupDaily(this.netPath);
        const tmp = this.netPath + '.tmp-' + this.deviceId;
        await withTimeout(fsp.writeFile(tmp, Buffer.from(net.export())), 30000);
        await withTimeout(fsp.rename(tmp, this.netPath), 10000);
      }
      net.close();
      this.status.lastSync = new Date().toISOString();
      this.status.pending = false; this.status.error = null;
      this.setMeta('pending', '0'); this.setMeta('lastSync', this.status.lastSync);
      this._writeLocal();
      this.status.reachable = true; this.status.mode = 'reseau';
      this.log(`Synchronisation (${reason || 'manuelle'}) : ${toA} ligne(s) reçue(s), ${toB} envoyée(s).`);
      if (toA > 0) this.onData();
      return { ok: true, recues: toA, envoyees: toB };
    } catch (e) {
      this.status.error = e.message;
      if (/inaccessible|ENOENT|EACCES|EPERM|délai/i.test(e.message)) { this.status.reachable = false; this.status.mode = 'local'; }
      this.log('Synchronisation impossible : ' + e.message);
      return { ok: false, msg: e.message };
    } finally {
      if (locked) await fsp.unlink(lock).catch(() => {});
      this.status.syncing = false; this._emit();
    }
  }

  exportBuffer() { return Buffer.from(this.db.export()); }
  async importDatabase(file) {
    // Fusionne une base externe (copie de sauvegarde, autre tablette) dans la base locale
    const other = new SQL.Database(await fsp.readFile(file));
    ensureSchema(other);
    const r = merge(this.db, other);
    other.close();
    if (r.toA) this._changed();
    this.onData();
    return r;
  }
}

function withTimeout(p, ms) {
  return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('délai dépassé')), ms))]);
}
async function acquireLock(lock, who) {
  for (let i = 0; i < 12; i++) {
    try {
      const fh = await withTimeout(fsp.open(lock, 'wx'), 5000);
      await fh.writeFile(JSON.stringify({ poste: who, date: new Date().toISOString() }));
      await fh.close();
      return true;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      const st = await fsp.stat(lock).catch(() => null);
      if (st && Date.now() - st.mtimeMs > 120000) { await fsp.unlink(lock).catch(() => {}); continue; } // verrou abandonné
      await new Promise(r => setTimeout(r, 500));
    }
  }
  return false;
}
async function backupDaily(netPath) {
  try {
    if (!fs.existsSync(netPath)) return;
    const dir = path.join(path.dirname(netPath), 'sauvegardes');
    const d = new Date().toISOString().slice(0, 10);
    const dest = path.join(dir, path.basename(netPath, '.sqlite') + '_' + d + '.sqlite');
    if (fs.existsSync(dest)) return;
    await fsp.mkdir(dir, { recursive: true });
    await fsp.copyFile(netPath, dest);
    // conserve 30 sauvegardes
    const files = (await fsp.readdir(dir)).filter(f => f.endsWith('.sqlite')).sort();
    for (const f of files.slice(0, Math.max(0, files.length - 30))) await fsp.unlink(path.join(dir, f)).catch(() => {});
  } catch (e) { /* sauvegarde facultative */ }
}

module.exports = { Store, SCHEMA, merge, ensureSchema, initSql, select, uuid };
