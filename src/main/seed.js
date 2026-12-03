/* Données initiales (types de surveillance, données de la stratégie de mesure).
   Horodatage fixe très ancien et identifiants fixes : toute modification réelle (sur n'importe quelle tablette)
   reste prioritaire lors de la synchronisation. */
'use strict';
const fs = require('fs');
const path = require('path');
const SEED_TIME = '2000-01-01T00:00:00.000Z';

const TYPES = [
  { id: 'ts-piaff', code: 'PIAFF', nom: 'PIAFF', ordre: 1,
    profil: { compteur: 'metrique', debit_th: 3, tolerance: 0.2, nb_biberons: 0, sequence: false, bornes_strictes: false,
              note: 'Fiche F7 « PIAFF » : débit théorique 3 m³/h, tolérance ± 20 %.' } },
  { id: 'ts-barb-c14', code: 'BARB_C14', nom: 'Barboteur C14', ordre: 2,
    profil: { compteur: 'metrique', debit_th: 0.02, tolerance: 0.1, nb_biberons: 4, vol_biberon: 150, tol_biberon: 0.1, sequence: true, liquide: 'Soude', bornes_strictes: true, appareil: 'HAG 7000',
              note: 'HAG 7000 (carbone 14) : 20 l/h, soude. Fiche F7 « BARBOTEUR ».' } },
  { id: 'ts-barb-h3', code: 'BARB_H3', nom: 'Barboteur H3', ordre: 3,
    profil: { compteur: 'metrique', debit_th: 0.03, tolerance: 0.1, nb_biberons: 4, vol_biberon: 150, tol_biberon: 0.1, sequence: true, liquide: 'Eau', bornes_strictes: true, appareil: 'MARC 7000',
              note: 'MARC 7000 (tritium) : 30 l/h, eau. Fiche F7 « BARBOTEUR ».' } },
  { id: 'ts-aerosol', code: 'AEROSOL', nom: 'Aérosol', ordre: 4,
    profil: { compteur: 'metrique', debit_th: null, tolerance: 0.2, nb_biberons: 0, sequence: false, note: 'Débit théorique à renseigner pour chaque émissaire.' } },
  { id: 'ts-gaz', code: 'GAZ', nom: 'Gaz', ordre: 5,
    profil: { compteur: 'metrique', debit_th: null, tolerance: 0.2, nb_biberons: 0, sequence: false, note: 'Débit théorique à renseigner pour chaque émissaire.' } },
  { id: 'ts-radon', code: 'RADON', nom: 'Radon', ordre: 6,
    profil: { compteur: 'aucun', unite_valeur: 'Bq/m³', nb_biberons: 0, sequence: false, note: 'Relevé d\'une valeur, conformité saisie par l\'opérateur.' } },
  { id: 'ts-irradiation', code: 'IRRADIATION', nom: 'Irradiation', ordre: 7,
    profil: { compteur: 'aucun', unite_valeur: 'µSv', nb_biberons: 0, sequence: false, note: 'Relevé d\'une valeur (dosimètre / débit de dose), conformité saisie par l\'opérateur.' } }
];

function put(store, table, obj) {
  if (store.get(table, obj.id)) return false;
  const { SCHEMA } = require('./db');
  const row = { id: obj.id, updated_at: SEED_TIME, deleted: 0, origin: 'seed' };
  for (const c of SCHEMA[table].cols) {
    const v = obj[c];
    row[c] = v === undefined ? null : (SCHEMA[table].json.includes(c) ? JSON.stringify(v) : v);
  }
  const cols = Object.keys(row);
  store.db.run(`INSERT INTO ${table} (${cols.map(c => `"${c}"`).join(',')}) VALUES (${cols.map(() => '?').join(',')})`, cols.map(c => row[c]));
  return true;
}

function run(store, root) {
  for (const t of TYPES) put(store, 'types_surveillance', t);
  try {
    const d = JSON.parse(fs.readFileSync(path.join(__dirname, 'default_strategie.json'), 'utf8'));
    put(store, 'params', { id: 'strategie_data', valeur: d });
  } catch (e) { /* facultatif */ }
}
module.exports = { run, TYPES, SEED_TIME };
