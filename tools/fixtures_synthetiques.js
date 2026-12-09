'use strict';
/* Génère les classeurs de test synthétiques (aucune donnée réelle) dans test/fixtures :
   même mise en page que les fiches F7 / F12, le relevé de zonage et la liste des voies (feuille BDD).
   Usage : node tools/fixtures_synthetiques.js */
const path = require('path');
const XLSX = require('xlsx');
const OUT = path.join(__dirname, '..', 'test', 'fixtures');
const ROM = ['I', 'II', 'III', 'IV'];
const pad = n => String(n).padStart(2, '0');
const iso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
const jours = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

function ecrire(nom, feuilles) {
  const wb = XLSX.utils.book_new();
  for (const [n, rows, dateCols] of feuilles) {
    const ws = XLSX.utils.aoa_to_sheet(rows);
    // dates stockées comme de vraies dates Excel (comme dans les fiches d'origine)
    rows.forEach((R, r) => R.forEach((v, c) => {
      if ((dateCols === true || (dateCols || []).includes(c)) && typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
        const a = XLSX.utils.encode_cell({ r, c });
        ws[a] = { t: 'n', v: (Date.parse(v) / 864e5) + 25569, z: 'dd/mm/yyyy' };
      }
    }));
    XLSX.utils.book_append_sheet(wb, ws, n);
  }
  XLSX.writeFile(wb, path.join(OUT, nom));
  console.log('écrit', nom);
}

/* ---- F7 2026 : 48 périodes, 4 par mois ---- */
const dates26 = [];
for (let m = 1; m <= 12; m++) ROM.forEach((p, i) => dates26.push({ date: iso(2026, m, [2, 8, 15, 22][i]), periode: pad(m) + p }));
const duree = i => i === 0 ? 11 : jours(dates26[i - 1].date, dates26[i].date);
const piaff = [
  [null, null, null, null, null, null, null, null, null, null, 'OUI'],
  ['Emissaire', null, 'PIAFF Débit théorique', null, 3, 'm3/h', 0.2, 'Fichier avec report in situ des valeurs', null, null, 'NON'],
  [null, null, null, null, null, null, null, 'F7 SYNTHÉTIQUE – données de test', null, null, null],
  ['NON', 'PIAFF Volume horaire', null, 'OUI', 'PIAFF Volume metrique', null, null, null, null, null, null],
  [],
  ['Date du prélèvement', 'Période', 'Durée (J)', ' Lecture VOLUME horaire cumulé (m3)', 'Calcul VOLUME horaire période(m3)', 'VOLUME horaire attendue max (m3)', 'VOLUME horaire attendue  min (m3)', 'Conformité du volume horaire (oui/non)', 'Nom opérateur', 'COMMENTAIRES (ouvrir une fiche d\'anomalie si besoin)'],
  ...dates26.map((d, i) => [d.date, d.periode, duree(i), null, i ? '-' : null, duree(i) * 24 * 3 * 1.2, duree(i) * 24 * 3 * 0.8, i ? '-' : null, null, null])
];
const barb = [
  [],
  ['Emissaire', null, null, null, null, null, null, null, 'Barboteur', null, 'Soude', null, null, 'Fichier avec report in situ des valeurs'],
  [null, null, null, null, null, null, null, null, null, null, null, null, null, 'F7 SYNTHÉTIQUE – données de test'],
  ['Volume moyen attendu dans chaque biberon', null, null, 150, 'ml', 0.1],
  [],
  ['Critères de conformité du volume du biberon', null, null, null, null, '>', 135, 'ml'],
  [],
  ['Débit moyen d\'échantillonage', null, 0.02, 'm3/h', null, 0.1],
  [],
  ['Date du prélèvement', 'Période', 'Durée (J)', 'Lecture VOLUME cumulé (m3)', 'VOLUME calculé SUR LA PERIODE (m3)', 'VOLUME ATTENDU max (m3)', 'VOLUME ATTENDU Min (m3)', 'Conformité du débit\r\n(oui-non)', 'Volume Biberon 1 (ml)', 'Volume Biberon 2 (ml)', 'Volume Biberon 3 (ml)', 'Volume Biberon 4 (ml)', 'Conformité des volumes (oui/non)', 'Verification sequence  7\r\n (oui -non)', 'Conformité du prélèvement \r\n(oui-non)', 'Nom opérateur', 'N°FA ou Maintenance'],
  ...dates26.map((d, i) => [d.date, d.periode, duree(i), null, '-', duree(i) * 24 * 0.02 * 1.1, duree(i) * 24 * 0.02 * 0.9, '-', 150, 150, 150, 150, 'Oui', 'Non', null, null, null])
];
ecrire('F7_synthetique.xlsx', [['PIAFF avec report in situ', piaff, [0]], ['BARBOTEUR  avec report in situ', barb, [0]]]);

/* ---- F12 2027 : un bloc de 4 colonnes par mois, 4 collectes par mois.
   La collecte 5.I tombe le 30/04 (dans le bloc d'avril) ; décembre 2026 répété en tête. ---- */
const blocs = [];
for (let m = 1; m <= 12; m++) {
  const L = [];
  ROM.forEach((p, i) => {
    if (m === 5 && i === 0) return;                         // 5.I déjà dans le bloc d'avril
    const j = [1, 8, 15, 22][i] + (i === 0 && m === 1 ? 0 : 0);
    L.push([iso(2027, m, j), (i === 2 ? m + '.' + p + ' + SG' : m + '.' + p), i === 1 ? (m === 1 ? '12.III' : (m - 1) + '.III') : null, i === 3 ? 'SCRE' : null]);
    if (i === 1) L.push([iso(2027, m, j + 2), '(7j)', null, null]);
  });
  if (m === 4) L.push(['2027-04-30', '5.I', null, null]);
  blocs.push(L);
}
blocs[0].unshift(['2026-12-22', '12.IV', null, null]);       // fin d'année précédente : ignorée par le filtre 2027
const hauteur = Math.max(...blocs.map(b => b.length));
const f12 = [['CALENDRIER SYNTHÉTIQUE 2027 – données de test'], blocs.flatMap(() => ['date', 'collecte', 'LARP  --> Inst', 'Inst ® SCRE'])];
for (let r = 0; r < hauteur; r++) f12.push(blocs.flatMap(b => b[r] || [null, null, null, null]));
f12.push([], ['Colonne collecte : 1.II = date de retrait des échantillons de la période II de janvier']);
ecrire('F12_synthetique.xlsx', [['Calendrier 2027', f12, blocs.flatMap((b, i) => [i * 4])]]);

/* ---- Relevé de zonage ---- */
const zon = [
  ['N° FICHE zonage', 'N° BAT', 'Installation', 'Batiment', 'DESIGNATION DES ZONES  ', 'Situation travail', 'Radionucléide', 'Scellée', 'Non scellée Poudre', 'Non scellée Liquide', 'Mode de dispersion et d’incorporation', 'Activité (Bq)', 'Commentaires', 'Local', 'Niveau', 'Inst', 'Type de zone', 'Description', 'Phase d\'exploit.', 'Zonage radioprotection correspondant', 'Type d\'exposition', 'Zonage déchets', 'DeD ambiant µSv/h', 'DeD max µSv/h', 'Point irradiant*', 'Contamination surfacique', 'Contamination atmosphérique', 'Dose mensuelle', 'Extrémités', 'Radon'],
  [1, 'INB 00', 'INSTALLATION TEST', 'B000', 'CUVE T1', 'Maintenance fictive de la cuve T1', 'Co-60 ; Cs-137', 'X', null, 'X', 'aérosol', null, 'Données synthétiques', '1A', '0m', 'INB 00', 'Local entier', 'T1 - Entrée', 'Permanent', 'ZS', 'Organisme Entier', 'ZNC', 0.5, 1.5, null, 'NON', 'S.O.', 255, 'non', 'non'],
  [null, null, null, null, null, null, null, null, null, null, null, null, null, '002', '-2m', 'INB 00', 'Local entier', 'T1 - Pompes', 'Permanent', 'ZS', 'Organisme Entier', 'ZC', 1.5, 4, null, 'NON', 'S.O.', 680, 'non', 'non'],
  [null, null, null, null, null, null, null, null, null, null, null, null, null, '002', '-4m', 'INB 00', 'Local entier', 'T1 - Cuve', 'Permanent', 'ZCV', 'Organisme Entier', 'ZC', 10, 18, 'NON', 'NON', 'S.O.', 3060, 'non', 'non']
];
ecrire('Zonage_synthetique.xlsx', [['Feuil1', zon]]);

/* ---- Liste des voies (feuille BDD) : 3 installations, 8 voies ---- */
const H = ['INSTALLATION', 'TYPE', 'NOM DE LA BALISE', 'Capteur', 'RELIEE A UN TCR', 'EIP', 'RCA ref (Bq/m3)', 'Kr (µCi/m3)', 'Kd', 'Kp', 'Kt', 'Kc', 'C', 'X', 'S1', 'S2', 'S3', 'SEXP', 'SLI', 'EIP/AIP'];
const V = o => H.map(h => o[h] ?? null);
const bdd = [H,
  V({ INSTALLATION: 'INB 50', TYPE: 'GAZ', 'NOM DE LA BALISE': 'CHE-G', Capteur: 'CD 10', 'RELIEE A UN TCR': 'OUI', 'RCA ref (Bq/m3)': 27300000, 'Kr (µCi/m3)': 737, Kd: 0.045, Kp: 1, C: 1, X: 1.8, S1: '1 LDO', S2: '80 LDO', 'EIP/AIP': 'EIP' }),
  V({ INSTALLATION: 'INB 50', TYPE: 'iRRADIATION GAMMA', 'NOM DE LA BALISE': '6---1I', Capteur: 'GIM 201', 'RELIEE A UN TCR': 'NON', Kp: 1, S1: '1 LDO', S2: '80 LDO' }),
  V({ INSTALLATION: 'INB 50', TYPE: 'IRRADIATION GAMMA', 'NOM DE LA BALISE': '6--1I', Capteur: 'GIM 201', 'RELIEE A UN TCR': 'NON', Kp: 1, S1: '1 LDO', S2: '80 LDO' }),
  V({ INSTALLATION: 'INB 50', TYPE: 'AEROSOL BG', 'NOM DE LA BALISE': 'AER-01', Capteur: 'CFSB', 'RELIEE A UN TCR': 'OUI', 'RCA ref (Bq/m3)': 1160, 'Kr (µCi/m3)': '0,0313', Kd: 0.23, Kp: 1, Kc: 1, X: 'Sans objet', S1: '1 LDO', S2: '80 LDO', SEXP: 0, SLI: 3, 'EIP/AIP': 'AIP' }),
  V({ INSTALLATION: 'LABO TEST', TYPE: 'GAZ', 'NOM DE LA BALISE': 'Tritiumètre T1', Capteur: 'CD 10', 'RELIEE A UN TCR': 'NON', Kp: 1, S1: '1 LDO', S2: '80 LDO' }),
  V({ INSTALLATION: 'LABO TEST', TYPE: 'AEROSOL A', 'NOM DE LA BALISE': 'AER-A1', Capteur: 'ABPM', 'RELIEE A UN TCR': 'OUI', Kp: 1, S1: '1 LDO', S2: '80 LDO' }),
  V({ INSTALLATION: 'BAT 999 - TEST', TYPE: 'IRRADIATION GAMMA', 'NOM DE LA BALISE': 'COBALT', Capteur: 'GIM 201 K', 'RELIEE A UN TCR': 'NON', Kp: 1, S1: '1 LDO', S2: '80 LDO' }),
  V({ INSTALLATION: 'BAT 999 - TEST', TYPE: 'IRRADIATION NEUTRON', 'NOM DE LA BALISE': 'NEUTRON-1', Capteur: 'NM', 'RELIEE A UN TCR': 'NON', Kp: 1, S1: '1 LDO', S2: '80 LDO' })
];
ecrire('Voies_synthetique.xlsx', [['BDD', bdd]]);

/* ---- Points de contrôle d'ambiance (colonne Installation) ---- */
ecrire('Points_ambiance_synthetique.xlsx', [['Points de contrôle', [
  ['Installation', 'Repère point de mesure', 'Zonage radioprotection', 'Zone attenante (oui/non)', 'Critère (alpha / bêta-gamma)', 'Unité', 'Observation'],
  ['OSIRIS', 'RG1', 'ZNd', 'Non', '', 'µSv/h', 'Entrée'],
  ['OSIRIS', 'RG2', 'ZS', 'Oui', '', 'µSv/h', 'Couloir'],
  ['OSIRIS', 'F1', 'ZS', 'Non', 'alpha', 'Bq/cm²', 'Frottis sol'],
  ['OSIRIS', 'M1', 'ZS', 'Non', 'bêta-gamma', 'Bq/cm²', 'Paillasse']]]]);
