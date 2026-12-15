/* Tests de la logique : calculs F7, zonage, import F7, fusion des bases, analyse netsh */
'use strict';
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path'), vm = require('vm');
const Calc = require('../src/shared/calc');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const near = (a, b, m, eps = 1e-9) => ok(Math.abs(a - b) < eps, `${m} : ${a} ≠ ${b}`);

/* ---- F7 PIAFF (valeurs de contrôle reprises des valeurs calculées du classeur F7) ---- */
const piaff = Calc.profilEffectif({ compteur: 'metrique', debit_th: 3, tolerance: 0.2 }, {});
let r = Calc.calcSuivi([
  { date: '2026-01-02', releve: 1000, duree_init: 11 },
  { date: '2026-01-08', releve: 1432 },          // 6 j → attendu 345,6 à 518,4 m³ ; 432 m³ conforme
  { date: '2026-01-15', releve: 1432 + 700 },    // 7 j → 403,2 à 604,8 ; 700 non conforme
], piaff);
near(r[1].duree, 6, 'durée'); near(r[1].vmax, 518.4, 'vmax 6 j', 1e-6); near(r[1].vmin, 345.6, 'vmin 6 j', 1e-6);
ok(r[1].conf_volume === true && r[1].conforme === true, 'PIAFF conforme');
near(r[2].vmax, 604.8, 'vmax 7 j', 1e-6); ok(r[2].conf_volume === false, 'PIAFF non conforme');
near(r[2].debit_reel, 700 / (7 * 24), 'débit réel'); near(r[2].debit_sara, 700 / 168, 'débit SARA = réel si non conforme'); near(r[1].debit_sara, 3, 'débit SARA = théorique si conforme');
near(r[0].vmax, 950.4, 'première ligne : durée saisie 11 j', 1e-6);

/* PIAFF compteur horaire */
const ph = Calc.profilEffectif({ compteur: 'metrique', debit_th: 3, tolerance: 0.2 }, { compteur: 'horaire' });
r = Calc.calcSuivi([{ date: '2026-01-01', releve: 10 }, { date: '2026-01-08', releve: 10 + 160 }], ph);
near(r[1].vmax, 7 * 24 * 1.2, 'vmax horaire'); ok(r[1].conf_volume, 'horaire conforme'); near(r[1].debit_reel, 3 * 160 / 168, 'débit réel horaire');

/* ---- Barboteur C14 (soude 0,02 m³/h, ± 10 %, 4 biberons > 135 ml, séquence 07) ---- */
const barb = Calc.profilEffectif({ compteur: 'metrique', debit_th: 0.02, tolerance: 0.1, nb_biberons: 4, vol_biberon: 150, tol_biberon: 0.1, sequence: true, bornes_strictes: true }, {});
r = Calc.calcSuivi([
  { date: '2026-01-02', releve: 50 },
  { date: '2026-01-09', releve: 50 + 3.36, biberons: [150, 148, 140, 136], sequence: 'Oui' },   // 7 j × 24 × 0,02 = 3,36
  { date: '2026-01-16', releve: 53.36 + 3.36, biberons: [150, 135, 150, 150], sequence: 'Oui' }, // biberon = 135 : non conforme (> strict)
  { date: '2026-01-23', releve: 56.72 + 3.36, biberons: [150, 150, 150, 150], sequence: 'Non' }
], barb);
ok(r[1].conforme === true, 'barboteur conforme'); near(r[1].vb_min, 135, 'VBmin');
ok(r[2].conf_biberons === false && r[2].conforme === false, 'biberon à 135 ml non conforme');
ok(r[3].conf_volume === true && r[3].conforme === false, 'séquence 07 Non → prélèvement non conforme');

/* ---- Changement d'appareil ---- */
r = Calc.calcSuivi([
  { date: '2026-03-02', releve: 1200 },
  { date: '2026-03-09', changement: 1, ancien_final: 1400, nouveau_initial: 5, releve: 5 + 300 }
], piaff);
near(r[1].vol_ancien, 200, 'volume ancien'); near(r[1].vol_nouveau, 300, 'volume nouveau'); near(r[1].volume, 500, 'volume total');
ok(r[1].conf_volume === true, 'conformité sur le volume cumulé ancien + nouveau');
r = Calc.calcSuivi([{ date: '2026-03-02', releve: 1200 }, { date: '2026-03-09', releve: 20 }], piaff);
ok(r[1].volume < 0 && r[1].alertes.length, 'relevé en baisse sans changement déclaré → alerte');
r = Calc.calcSuivi([{ date: '2026-03-02', releve: 1200 }, { date: '2026-03-09' }, { date: '2026-03-16', releve: 1200 + 1000 }], piaff);
near(r[2].duree, 7, 'durée de la période (depuis la date précédente)'); ok(r[2].volume === null && r[2].conf_volume === null && r[2].alertes.length, 'relevé précédent manquant : volume de la période non calculable, pas de conformité');
r = Calc.calcSuivi([{ date: '2026-03-02', releve: 1000 }, { date: '2026-03-09', releve: 1500 }, { date: '2026-03-16', releve: 2004 }], piaff);
ok(r[2].volume === 504 && r[2].conf_volume === true && Calc.calcSuivi([{ date: '2026-03-02', releve: 1000 }, { date: '2026-03-09', releve: 1500 }, { date: '2026-03-16', releve: 1700 }], piaff)[2].conf_volume === false, 'conformité sur le volume de la période (relevé − relevé précédent), non sur le relevé cumulé');

/* ---- Périodes ---- */
ok(Calc.periodeAuto('2026-01-15', ['2026-01-02', '2026-01-08']) === '01III', 'période 01III');
ok(Calc.periodeAuto('2026-02-02', ['2026-01-02', '2026-01-08']) === '02I', 'période 02I');

/* ---- Zonage (valeurs du classeur Zonage.xlsx) ---- */
ok(Calc.zoneRP(255, 0.5) === 'ZS', 'zonage 255 → ZS'); ok(Calc.zoneRP(680, 1.5) === 'ZS', 'zonage 680 → ZS'); ok(Calc.zoneRP(3060, 10) === 'ZCV', 'zonage 3060 → ZCV');
ok(Calc.zoneRP('< 17', 0) === 'ZND', '< 17 → ZND'); ok(Calc.zoneRP(5000, 1500) === 'ZCJ', 'ZCJ'); ok(Calc.zoneRP(5000, 50000) === 'ZCO', 'ZCO'); ok(Calc.zoneRP(5000, 200000) === 'ZCR', 'ZCR');

/* ---- Import F7 sur le vrai classeur ---- */
const { readExcel } = require('../src/main/excel');
const ctx = { console, Calc, document: {}, App: { route() {}, routes: {} }, api: {} };
vm.createContext(ctx);
for (const f of ['src/renderer/js/ui.js', 'src/renderer/js/modules/suivi.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), ctx, { filename: f });
const f7 = process.env.F7 || path.join(__dirname, 'fixtures', 'F7_synthetique.xlsx');
if (fs.existsSync(f7)) {
  const x = readExcel(f7);
  const pP = vm.runInContext('parseF7Sheet', ctx)(x.sheets[0].rows);
  ok(pP.params.debit_th === 3 && pP.params.tolerance === 0.2 && pP.params.compteur === 'metrique', 'paramètres PIAFF lus');
  ok(pP.rows.length === 48 && pP.rows[0].date === '2026-01-02' && pP.rows[1].periode === '01II', 'planning PIAFF lu (48 lignes)');
  const pB = vm.runInContext('parseF7Sheet', ctx)(x.sheets[1].rows);
  ok(pB.params.liquide === 'Soude' && pB.params.vol_biberon === 150 && pB.params.debit_th === 0.02 && pB.params.tolerance === 0.1, 'paramètres barboteur lus');
  ok(pB.rows[0].biberons.length === 4 && pB.rows[0].biberons[0] === 150, 'biberons lus');
}

/* ---- Calendrier F12 : date + colonne collecte ---- */
const rowsF12 = [
  [null, null, null, null, null, null, null, null],
  ['date', 'collecte', 'LARP  --> Inst', 'Inst ® SCRE', 'date', 'collecte', 'LARP  --> Inst', 'Inst ® SCRE'],
  ['2027-01-01', '1.I', null, null, '2027-02-01', '2.I', '1.III', null],
  ['2027-01-02', null, '12.III', 'SCRE', '2027-02-02', 'SG', null, null],
  ['2027-01-06', 'SG', null, null, '2027-02-07', '(7j)', null, null],
  ['2027-01-07', '1.II', null, null, '2027-02-16', '2.III + SG', null, null],
  [null, null, null, null, null, null, null, null],
  ['Colonne collecte : 1.II = date de retrait', null, null, null, null, null, null, null]
];
const f12 = Calc.parseF12(rowsF12);
ok(f12.blocs === 2 && f12.collectes.length === 4, 'F12 : 4 collectes sur 2 mois');
ok(f12.collectes.map(c => c.date + ':' + c.periode).join() === '2027-01-01:01I,2027-01-07:01II,2027-02-01:02I,2027-02-16:02III', 'F12 : dates et périodes');
ok(!f12.collectes.some(c => c.periode === '12III' || c.periode === '01III'), 'F12 : colonnes LARP et SCRE ignorées');
ok(f12.collectes[3].collecte === '2.III' && !f12.collectes.some(c => /SG/.test(c.collecte)), 'F12 : mentions SG retirées');
const F12 = process.env.F12 || path.join(__dirname, 'fixtures', 'F12_synthetique.xlsx');
if (fs.existsSync(F12)) {
  const t0 = Date.now(); const x12 = readExcel(F12);
  ok(Date.now() - t0 < 5000, 'lecture du classeur F12 rapide (feuille déclarée sur 1 048 576 lignes)');
  const r12 = Calc.parseF12(x12.sheets[0].rows), y27 = r12.collectes.filter(c => c.date.startsWith('2027'));
  ok(y27.length === 48 && new Set(y27.map(c => c.periode)).size === 48, 'F12 2027 : 48 collectes, une par période');
  ok(y27.find(c => c.date === '2027-04-30').periode === '05I', 'F12 : période de la collecte (05I le 30/04) et non du mois de la date');
}

/* ---- Modèle Excel de configuration : import / export ---- */
const CI = require('../src/shared/confimport');
const modele = path.join(__dirname, '..', 'src', 'renderer', 'modeles', 'Modele_configuration_SPRE_Terrain.xlsx');
const xm = readExcel(modele);
const sh = n => xm.sheets.find(s => s.name === n).rows;
ok(Object.values(CI.SHEETS).every(d => xm.sheets.some(s => s.name === d.nom) && d.cols.every(([k, h], i) => sh(d.nom)[0][i] === h)), 'modèle : feuilles et en-têtes conformes à l\'import');
const types = require('../src/main/seed').TYPES.map(t => Object.assign({}, t));
let n0 = 0; const uid = () => 'id' + (++n0);
let pl = CI.plan(xm.sheets, { inst: [], emis: [], balises: [], agents: [], groupes: [], types }, uid);
ok(pl.ops.length === 0 && pl.errors.length === 0, 'modèle vierge : lignes EXEMPLE ignorées');
sh('Installations').push(['OSIRIS', 'INB 40', '635F', '\\\\srv\\plans', '']);
sh('Émissaires').push(['OSIRIS', 'E12', 'EIP', ''], ['OSIRIS', 'E13', 'xyz', '']);
const rowBy = (feuille, o) => sh(feuille)[0].map(h => o[h] ?? '');
sh('Balises').push(rowBy('Balises', { 'INSTALLATION *': 'OSIRIS', 'NOM DE LA BALISE *': 'BAL-01', TYPE: 'aerosol bg', 'N° de série': 'SN1', 'Emplacement (local)': 'L102', 'EIP/AIP': 'AIP',
  Capteur: 'CFSB', 'RELIEE A UN TCR': 'OUI', 'RCA ref (Bq/m3)': 1160, 'Kr (µCi/m3)': '0,0313', Kd: 0.23, Kp: 1, Kc: 1, X: 'Sans objet', S1: '1 LDO', S2: '80 LDO', SEXP: 0, SLI: 3 }));
sh('Moyens de surveillance').push(['OSIRIS', 'E12', 'Émissaire', 'PIAFF', 'Oui', 'P-42', 'Horaire (h)', 3, 20, '', '2026-01-02'],
  ['OSIRIS', 'E12', 'Émissaire', 'Barboteur H3', 'Non', '', '', '', '', 'Eau', ''], ['OSIRIS', 'BAL-01', 'Balise', 'aerosol', '', '', '', 10, 0.15, '', ''],
  ['OSIRIS', 'E99', 'Émissaire', 'PIAFF', '', '', '', '', '', '', ''], ['OSIRIS', 'E12', 'Émissaire', 'Neutron', '', '', '', '', '', '', '']);
sh('Groupes').push(['Réacteurs', 'OSIRIS', '']);
sh('Agents').push(['Curie', 'Marie', 'A001', 'RP', '', 'OSIRIS', 'Réacteurs'], ['Sans', '', 'A002', '', '', '', '']);
pl = CI.plan(xm.sheets, { inst: [], emis: [], balises: [], agents: [], groupes: [], types }, uid);
const op = (t, f) => pl.ops.filter(o => o.table === t).map(o => o.obj).find(f);
const e12 = op('emissaires', o => o.nom === 'E12'), bal = op('balises', o => o.nom === 'BAL-01'), osi = op('installations', o => o.nom === 'OSIRIS');
ok(osi && e12 && e12.installation_id === osi.id && e12.classement === 'EIP', 'import : installation et émissaire liés');
ok(e12.surveillances.length === 2 && e12.surveillances[0].compteur === 'horaire' && Math.abs(e12.surveillances[0].tolerance - 0.2) < 1e-9 && e12.surveillances[1].suivi === 0, 'import : moyens de surveillance (compteur, tolérance %, coche fiche de suivi)');
ok(bal.type === 'AEROSOL BG' && bal.capteur === 'CFSB' && bal.tcr === 'Oui' && bal.classement === 'AIP' && bal.rca_ref === 1160 && bal.kr === 0.0313 && bal.kd === 0.23 && bal.x === 'Sans objet' && bal.s1 === '1 LDO' && bal.sli === 3 && bal.sexp === 0, 'import : balise (voie) avec capteur, TCR, coefficients et seuils');
ok(bal.surveillances[0].type_id === 'ts-aerosol' && bal.surveillances[0].suivi === 1 && bal.surveillances[0].tolerance === 0.15, 'import : moyen de surveillance de la balise par code');
const ag = op('agents', o => o.matricule === 'A001');
ok(ag.installations[0] === osi.id && ag.groupes.length === 1 && ag.actif === 1, 'import : agent affecté à installation et groupe');
ok(pl.errors.length === 4 && pl.errors.some(e => /E13|xyz/.test(e)) && pl.errors.some(e => /E99/.test(e)) && pl.errors.some(e => /Neutron/.test(e)) && pl.errors.some(e => /A002|obligatoires/.test(e)), 'import : erreurs signalées ligne par ligne');
// aller-retour : export de la configuration importée puis réimport = mises à jour seulement
const data = { inst: [], emis: [], balises: [], agents: [], groupes: [], types };
pl.ops.forEach(o => { const t = { installations: 'inst', emissaires: 'emis', balises: 'balises', agents: 'agents', groupes: 'groupes' }[o.table]; const L = data[t]; const i = L.findIndex(x => x.id === o.obj.id); if (i < 0) L.push(Object.assign({}, o.obj)); else Object.assign(L[i], o.obj); });
const exp = CI.exporter(data), pl2 = CI.plan(exp, data, uid);
ok(pl2.errors.length === 0 && Object.values(pl2.counts).every(c => c.crees === 0), 'export puis réimport : aucune création, aucune erreur');

/* ---- Liste des voies de radioprotection PSAC : lecture directe de la feuille BDD (sans enregistrement) ---- */
const PSAC = process.env.PSAC || path.join(__dirname, 'fixtures', 'Voies_synthetique.xlsx');
if (fs.existsSync(PSAC)) {
  const [NI, NB] = process.env.PSAC ? [23, 385] : [3, 8];   // liste réelle (variable PSAC) ou fixture synthétique
  const xp = readExcel(PSAC);
  const vide = { inst: [], emis: [], balises: [], agents: [], groupes: [], types };
  const p1 = CI.plan(xp.sheets, vide, uid);
  ok(p1.manquantes.length === NI && !p1.ops.length, 'PSAC : ' + NI + ' installations inconnues signalées, rien à enregistrer sans elles');
  const p2 = CI.plan(xp.sheets, vide, uid, { creerInstallations: true });
  const B = p2.ops.filter(o => o.table === 'balises').map(o => o.obj);
  ok(p2.counts.installations.crees === NI && B.length === NB && p2.counts.balises.maj === 0, `PSAC : ${NI} installations et ${B.length} balises préparées, aucune fusionnée à tort`);
  ok(B.some(b => b.nom === '6---1I') && B.some(b => b.nom === '6--1I'), 'PSAC : « 6---1I » et « 6--1I » restent deux voies distinctes');
  ok(B.every(b => !b.type || CI.TYPES_BALISE.includes(b.type)), 'PSAC : types homogénéisés (« iRRADIATION GAMMA » → IRRADIATION GAMMA)');
  const che = B.find(b => b.nom === 'CHE-G' && b.rca_ref === 27300000);
  ok(che && che.kr === 737 && che.kd === 0.045 && che.c === 1 && che.x === 1.8 && che.s2 === '80 LDO' && che.tcr === 'Oui', 'PSAC : coefficients et seuils de CHE-G lus');
  console.log('  PSAC :', p2.errors.length, 'ligne(s) en erreur', p2.errors.slice(0, 3));
}

/* ---- Fusion des bases locale / réseau ---- */
(async () => {
  const { Store } = require('../src/main/db');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'spre-'));
  const net = path.join(tmp, 'reseau', 'spre.sqlite'); fs.mkdirSync(path.dirname(net));
  const A = new Store({ localPath: path.join(tmp, 'a.sqlite'), deviceId: 'A', netPath: net });
  const B = new Store({ localPath: path.join(tmp, 'b.sqlite'), deviceId: 'B', netPath: net });
  await A.open(); await B.open();
  const ag = A.save('agents', { nom: 'Curie', prenom: 'Marie', matricule: '001', installations: ['i1'] });
  let s = await A.sync('test'); ok(s.ok && s.envoyees === 2, 'A envoie la ligne et son historique');
  s = await B.sync('test'); ok(s.ok && s.recues === 2 && B.get('agents', ag.id).nom === 'Curie', 'B reçoit l\'agent');
  { A.flush(); const ro = f => (fs.statSync(f).mode & 0o222) === 0;
    ok(ro(net) && ro(path.join(tmp, 'a.sqlite')), 'fichiers de base (réseau et local) en lecture seule entre deux enregistrements'); }
  ok(Array.isArray(B.get('agents', ag.id).installations), 'colonne JSON relue');
  // modifications hors réseau sur les deux postes, puis reconnexion
  B.netPath = path.join(tmp, 'absent', 'x.sqlite');
  await B.check(); ok(B.status.mode === 'local', 'bascule en mode local si le réseau est inaccessible');
  B.save('agents', { id: ag.id, prenom: 'Maria' });
  await new Promise(r => setTimeout(r, 5));
  A.save('agents', { id: ag.id, matricule: '002' });            // plus récente : gagne
  B.save('agents', { nom: 'Becquerel', prenom: 'Henri', matricule: '003' });
  ok(B.status.pending, 'modifications en attente');
  B.netPath = net; await B.check();                             // retour du réseau → synchro automatique
  ok(B.status.mode === 'reseau' && !B.status.pending, 'resynchronisation à la reconnexion');
  await A.sync('test');
  ok(A.list('agents').length === 2, 'A reçoit l\'agent créé hors réseau');
  ok(A.get('agents', ag.id).matricule === '002', 'la modification la plus récente gagne');
  B.remove('agents', ag.id); await B.sync('t'); await A.sync('t');
  ok(A.list('agents').length === 1, 'suppression propagée');
  ok(fs.existsSync(path.join(path.dirname(net), 'sauvegardes')), 'sauvegarde quotidienne de la base réseau');
  ok(!fs.existsSync(net + '.lock'), 'verrou libéré');

  /* ---- historique, conflits, horloge, synchronisation allégée ---- */
  A.auteur = () => 'CURIE Marie';
  const e1 = A.save('emissaires', { nom: 'E12', classement: 'EIP' });
  A.save('emissaires', { id: e1.id, classement: 'AIP' }, { motif: 'reclassement' });
  let H = A.historique({ ligne: e1.id });
  ok(H.length === 2 && H[0].action === 'modification' && H[0].auteur === 'CURIE Marie' && H[0].motif === 'reclassement' && H[0].avant.classement === 'EIP' && H[0].apres.classement === 'AIP' && !('nom' in H[0].apres), 'historique : auteur, motif, champs modifiés seulement');
  A.save('emissaires', { id: e1.id, classement: 'AIP' });
  ok(A.historique({ ligne: e1.id }).length === 2, 'historique : enregistrement sans changement non tracé');
  const rq = A.save('requalifs', { date: '2026-12-01', donnees: { sign: { operateur: { visa: 'data:image/png;base64,' + 'A'.repeat(5000) } } } });
  ok(/\[image \d+ Ko\]/.test(JSON.stringify(A.historique({ ligne: rq.id })[0].apres)), 'historique : signatures résumées (pas d\'image copiée)');
  assert.throws(() => A.save('historique', { action: 'x' })); n++;
  await A.sync('t'); await B.sync('t');
  // conflit : même émissaire modifié sur les deux postes avant synchronisation
  B.save('emissaires', { id: e1.id, commentaire: 'modifié sur B' });
  await new Promise(r => setTimeout(r, 5));
  A.save('emissaires', { id: e1.id, commentaire: 'modifié sur A' });
  await A.sync('t'); await B.sync('t');
  const C = B.historique({ ligne: e1.id, action: 'conflit' });
  ok(B.get('emissaires', e1.id).commentaire === 'modifié sur A' && C.length === 1 && C[0].apres.commentaire === 'modifié sur B', 'conflit : la version écartée est conservée dans l\'historique');
  await A.sync('t');
  ok(A.historique({ action: 'conflit' }).length === 1, 'conflit : historique transmis aux autres postes');
  ok(B.status.conflits === 1, 'conflit : signalé dans l\'état de synchronisation');
  // horloge : un poste en retard ne perd pas face à une modification plus ancienne
  const { observe, stamp } = require('../src/main/db');
  const futur = new Date(Date.now() + 3600e3).toISOString();
  observe(futur); ok(stamp() > futur, 'horloge hybride : jamais en arrière du plus récent horodatage vu');
  ok(observe(new Date(Date.now() + 3 * 86400e3).toISOString()) === false, 'horloge : horodatage à plus d\'un jour dans le futur signalé et ignoré');
  // synchronisation périodique : base réseau inchangée → pas de relecture
  await A.sync('t');
  const r2 = await A.sync('périodique');
  ok(r2.ok && r2.inchangee, 'synchronisation périodique : fichier réseau inchangé, pas de relecture');
  B.save('agents', { nom: 'X', prenom: 'Y', matricule: '9' }); await B.sync('t');
  const r3 = await A.sync('périodique');
  ok(r3.ok && !r3.inchangee && r3.recues >= 1, 'synchronisation périodique : fichier réseau modifié, relu');
  ok(A.status.horloge === null, 'horloge cohérente avec le serveur de fichiers');
  A.flush(); B.flush();

  /* ---- netsh (sortie Windows en français) ---- */
  const { parseInterfaces, parseNetworks, parseProfiles } = require('../src/main/wifi');
  const itf = parseInterfaces(`
Il existe 1 interface sur le système :

    Nom                    : Wi-Fi
    Description            : Intel(R) Wi-Fi 6 AX201 160MHz
    GUID                   : 1234
    Adresse physique       : aa:bb:cc:dd:ee:ff
    État                   : connecté
    SSID                   : einstein
    BSSID                  : 11:22:33:44:55:66
    Type de réseau         : Infrastructure
    Signal                 : 87%
    Profil                 : einstein
`);
  ok(itf.connected && itf.ssid === 'einstein' && itf.signal === 87, 'netsh interfaces (FR)');
  ok(!parseInterfaces('    Nom : Wi-Fi\n    État : déconnecté\n').connected, 'netsh déconnecté');
  ok(parseNetworks('SSID 1 : einstein\n    Type de réseau : Infrastructure\nSSID 2 : invites\n').join() === 'einstein,invites', 'netsh réseaux');
  const { localisationRequise } = require('../src/main/wifi');
  ok(localisationRequise("Les commandes de l'environnement réseau ont besoin de l'autorisation d'accéder à la localisation pour obtenir les informations WLAN.") && localisationRequise('Network shell commands need location permission to access WLAN information.') && !localisationRequise('SSID 1 : einstein'), 'netsh : refus lié à la localisation (Windows 11 24H2) détecté');
  { const W = require('../src/main/wifi'); const w = new W.Wifi({}); ok(W.SSID_DEFAUT === 'maxwell-ng' && w.target === 'maxwell-ng', 'WiFi : réseau cible par défaut maxwell-ng'); }
  ok(parseProfiles('Profils utilisateurs\n    Profil Tous les utilisateurs : einstein\n    All User Profile : maison\n').join() === 'einstein,maison', 'netsh profils');
  // ---- contrôle d'ambiance : critères et conformité
  {
    const t = (r, z, n, m) => { const c = Calc.critereAmbiance(r, z, n); return [c.seuil, Calc.conformeAmbiance(m, c)]; };
    ok(JSON.stringify(t('RG1', 'ZNd', 0, '0,4')) === '[0.5,true]' && t('RG1', 'ZNd', 0, '0,5')[1] === false, 'ambiance : RG en ZNd < 0,5 µSv/h (strict)');
    ok(t('RG2', 'ZS', 0, '2,4')[0] === 2.5 && t('rg3', 'ZCV', 0, '8')[1] === false && t('RG4', 'ZCJ', 0, '1999')[1] === true, 'ambiance : ZS 2,5 · ZCV 7,5 · ZCJ 2000');
    ok(t('F1', '', 'a', '0,03')[0] === 0.04 && t('M2', '', 'bg', '0,5')[1] === false && t('F3', 'ZS', undefined, '0,39')[0] === 0.4, 'ambiance : F/M alpha 0,04 · bêta/gamma 0,4 (défaut)');
    ok(t('F1', '', 'a', '<0,02')[1] === true && t('F1', '', 'bg', '<LD')[1] === true && t('F1', '', 'a', '<0,05')[1] === false, 'ambiance : valeurs « < LD »');
    ok(t('X1', 'ZS', 0, '1')[1] === null && t('RG1', '', 0, '1')[1] === null && t('RG1', 'ZS', 0, '')[1] === null, 'ambiance : sans critère ou sans mesure → indéterminé');
  }
  {
    const c = Calc.critereAmbiance('RG1', 'ZS'), f = Calc.critereAmbiance('F1', '', Calc.natureAmbiance('<Sd α', 'bg'));
    ok(Calc.conformeAmbiance('0,002', c, 'mSv/h') === true && Calc.conformeAmbiance('0,0025', c, 'mSv/h') === false, 'ambiance : mSv/h converti en µSv/h');
    ok(f.seuil === 0.04 && Calc.conformeAmbiance('', f, '<Sd α') === true && Calc.conformeAmbiance('1', c, 'Bq/cm²') === null, 'ambiance : < Sd α/β conforme, unité incohérente indéterminée');
    ok(Calc.uniteDefaut('rg4') === 'µSv/h' && Calc.uniteDefaut('M2') === 'Bq/cm²', 'ambiance : unité par défaut selon le repère');
  }
  // ---- droits : profils et table de visibilité
  {
    const D = require('../src/shared/droits'); const V = D.visibilite();
    ok(D.niveau(V, 'visiteur', 'zonage') === 1 && D.niveau(V, 'visiteur', 'installations') === 1 && D.niveau(V, 'visiteur', 'suivi') === 0, 'droits : hors liste = consultation zonage et installations');
    ok(D.niveau(V, 'saisie', 'suivi') === 2 && D.niveau(V, 'lecture', 'suivi') === 1 && D.niveau(V, 'saisie', 'zonage') === 2 && D.niveau(V, 'lecture', 'outils') === 1, 'droits : saisie écrit, lecture seule consulte');
    ok(D.niveau(V, 'saisie', 'config') === 0 && D.niveau(V, 'lecture', 'config') === 0 && D.niveau(V, 'admin', 'config') === 2, 'droits : Configuration réservée à l\'administrateur');
    ok(D.peutEcrire(V, 'saisie', 'ambiance') && !D.peutEcrire(V, 'lecture', 'ambiance') && !D.peutEcrire(V, 'saisie', 'agents') && !D.peutEcrire(V, 'saisie', 'materiels') && D.peutEcrire(V, 'admin', 'agents'), 'droits : tables du référentiel réservées à l\'administrateur');
    const V2 = D.visibilite({ zonage: { saisie: false }, 'outils.rca': { lecture: false }, x: { saisie: 1 } });
    ok(D.niveau(V2, 'saisie', 'zonage') === 0 && !D.peutEcrire(V2, 'saisie', 'zonage') && D.masques(V2, 'lecture', 'outils').length === 1 && D.masques(V2, 'saisie', 'outils').length === 0, 'droits : onglet ou élément masqué par la table de visibilité');
    const V3 = D.visibilite({ reflexe: { accueil: false } });
    ok(D.surAccueil(V, 'reflexe') && !D.surAccueil(V3, 'reflexe') && D.surAccueil(V3, 'config') && D.niveau(V3, 'admin', 'reflexe') === 2, 'visibilité : onglet retiré de l\'accueil pour tous (accès inchangé)');
    ok(D.profilAgent({ modification: 1 }) === 'admin' && D.profilAgent({}) === 'saisie' && D.profilAgent({ profil: 'lecture' }) === 'lecture' && D.profilAgent(null) === 'visiteur', 'droits : profil des agents (anciennes fiches comprises)');
    ok(D.ongletsParam('visibilite') === null && D.ongletsParam('admin_mdp') === null && D.ongletsParam('strategie_data')[0] === 'strategie', 'droits : paramètres réservés à l\'administrateur');
    const outilsPage = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'js', 'modules', 'embeds.js'), 'utf8');
    ok(D.OUTILS_RP.every(([k]) => outilsPage.includes(`['${k}', `)), 'droits : chaque outil de la page Outils figure dans la table de visibilité');
  }
  // ---- aide : sommaire complet, liens internes valides, pages de l'aide contextuelle existantes
  {
    const aide = require('../tools/build_aide');
    const e = aide.verifier();
    ok(!e.length, 'aide : sommaire et liens cohérents' + (e.length ? ' — ' + e.join(' ; ') : ''));
    const app = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'js', 'app.js'), 'utf8');
    const bloc = app.slice(app.indexOf('pageAide()'), app.indexOf('async aide('));
    const cites = [...bloc.matchAll(/'([a-z]+)'/g)].map(m => m[1]).filter(x => !['home', 'config', 'base', 'wifi', 'maj', 'histo', 'suivi', 'planning', 'plans', 'requalifs', 'zonage', 'strategie', 'outils', 'agents', 'installations', 'groupes', 'types'].includes(x) || fs.existsSync(path.join(__dirname, '..', 'src', 'aide', 'pages', x + '.html')));
    const manquantes = cites.filter(x => !fs.existsSync(path.join(__dirname, '..', 'src', 'aide', 'pages', x + '.html')));
    ok(cites.length >= 10 && !manquantes.length, 'aide contextuelle : toutes les pages visées existent' + (manquantes.length ? ' — ' + manquantes.join(', ') : ''));
  }
  // audit 1.16.1 : nombres saisis avec séparateur de milliers
  { const C = require('../src/shared/calc.js'); ok(C.num('1.234,5') === 1234.5 && C.num('1 234,5') === 1234.5 && C.num('12,5') === 12.5 && C.num('3.5') === 3.5, 'nombres : séparateurs de milliers et virgule décimale'); }
  // audit 1.16.1 : une colonne inconnue de cette version (ajoutée par une version plus récente) n'est pas effacée à la synchronisation
  { const D = require('../src/main/db.js'); const SQLx = await D.initSql(); const a = new SQLx.Database(), b = new SQLx.Database(); D.ensureSchema(a); D.ensureSchema(b);
    b.run('ALTER TABLE agents ADD COLUMN "colonne_future" TEXT');
    b.run(`INSERT INTO agents (id, updated_at, deleted, nom, colonne_future) VALUES ('ag1', '2026-01-01T00:00:00.000Z', 0, 'Ancien', 'à garder')`);
    a.run(`INSERT INTO agents (id, updated_at, deleted, nom) VALUES ('ag1', '2026-06-01T00:00:00.000Z', 0, 'Nouveau')`);
    D.merge(a, b); const r = D.select(b, "SELECT nom, colonne_future FROM agents WHERE id='ag1'")[0];
    ok(r.nom === 'Nouveau' && r.colonne_future === 'à garder', 'synchronisation : colonnes d\'une version plus récente conservées'); }
  console.log(`✓ ${n} vérifications réussies`);
})().catch(e => { console.error(e); process.exit(1); });
