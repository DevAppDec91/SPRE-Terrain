/* Import / export de la configuration (modèle Excel « Modele_configuration_SPRE_Terrain.xlsx »)
   installations, émissaires, balises, moyens de surveillance, agents, groupes.
   Fonctions pures (testables) : le résultat est une liste d'enregistrements à sauvegarder. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ConfImport = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const N = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\*/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  /* clé de rapprochement des noms (installation, émissaire, balise, groupe, matricule) : casse, accents et espaces ignorés,
     ponctuation conservée (« 6---1I » et « 6--1I » sont deux voies différentes) */
  const NK = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const T = v => v === null || v === undefined ? '' : String(v).trim();
  /* profil d'agent : Saisie / Lecture seule / Administrateur (ancienne colonne « Autorisation de modification » : Oui → Administrateur, Non → Saisie) */
  const UI_PROFIL = v => { const t = T(v).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (/^(admin|administrateur|oui|o|x|1)$/.test(t)) return 'admin'; if (/^(saisie|non|n|0)$/.test(t)) return 'saisie'; if (/^(lecture|lecture seule|consultation)$/.test(t)) return 'lecture'; return null; };
  const num = v => { if (v === null || v === undefined || v === '') return null; const x = typeof v === 'number' ? v : parseFloat(String(v).replace(/\s/g, '').replace(',', '.')); return isFinite(x) ? x : null; };
  const isEx = v => /^exemple\b/i.test(T(v));

  /* Colonnes du modèle : [clé, en-tête] — l'ordre est celui du modèle */
  const SHEETS = {
    installations: { nom: 'Installations', cols: [['nom', "Nom de l'installation *"], ['inb', 'INB / ICPE'], ['batiment', 'Bâtiment(s)'], ['rep_plans', 'Répertoire des plans'], ['commentaire', 'Commentaire']] },
    emissaires: { nom: 'Émissaires', cols: [['inst', 'Installation *'], ['nom', "Nom / repère de l'émissaire *"], ['classement', 'Classement EIP / AIP'], ['commentaire', 'Commentaire']] },
    /* Balises (voies de radioprotection) : 20 premières colonnes dans l'ordre de la « Liste des voies de radioprotection du CEA PSAC » (feuille BDD),
       pour pouvoir y coller directement les lignes de ce fichier */
    balises: { nom: 'Balises', alias: ['BDD'], cols: [['inst', 'INSTALLATION *', ['Installation *']], ['type', 'TYPE', ['Type']], ['nom', 'NOM DE LA BALISE *', ['Nom / repère de la balise *']],
      ['capteur', 'Capteur'], ['tcr', 'RELIEE A UN TCR'], ['eip_delai', 'EIP'], ['rca_ref', 'RCA ref (Bq/m3)'], ['kr', 'Kr (µCi/m3)'], ['kd', 'Kd'], ['kp', 'Kp'], ['kt', 'Kt'], ['kc', 'Kc'],
      ['c', 'C'], ['x', 'X'], ['s1', 'S1'], ['s2', 'S2'], ['s3', 'S3'], ['sexp', 'SEXP'], ['sli', 'SLI'], ['classement', 'EIP/AIP', ['Classement EIP / AIP']],
      ['numero', 'N° de série'], ['emplacement', 'Emplacement (local)'], ['commentaire', 'Commentaire']],
      extra: [['coefficient', 'Coefficient (ancien champ)', ['Coefficient']]] },   // ancien modèle (v1) : encore lu à l'import
    moyens: { nom: 'Moyens de surveillance', cols: [['inst', 'Installation *'], ['element', 'Élément *'], ['kind', "Type d'élément *"], ['moyen', 'Moyen de surveillance *'], ['suivi', 'Remplir la fiche de suivi'], ['appareil', 'Appareil / n° de série'], ['compteur', 'Type de compteur'], ['debit_th', 'Débit théorique (m³/h)'], ['tolerance', 'Tolérance volume (%)'], ['liquide', 'Liquide'], ['mise_service', 'Mise en service']] },
    agents: { nom: 'Agents', cols: [['nom', 'Nom *'], ['prenom', 'Prénom *'], ['matricule', 'Matricule *'], ['fonction', 'Fonction'], ['actif', 'Actif'], ['installations', 'Installations (séparées par ;)'], ['groupes', 'Groupes (séparés par ;)'], ['identifiant', 'Identifiant Windows'], ['profil', 'Profil (Saisie / Lecture seule / Administrateur)', ['Profil', 'Autorisation de modification']]] },
    groupes: { nom: 'Groupes', cols: [['nom', 'Nom du groupe *'], ['installations', 'Installations (séparées par ;)'], ['commentaire', 'Commentaire']] }
  };

  function readSheet(sheets, key) {
    const def = SHEETS[key];
    const sh = sheets.find(s => N(s.name) === N(def.nom)) || sheets.find(s => (def.alias || []).some(a => N(s.name) === N(a)));
    if (!sh || !sh.rows.length) return { found: false, rows: [] };
    const head = (sh.rows[0] || []).map(N);
    const idx = {}; const missing = [];
    def.cols.concat(def.extra || []).forEach(([k, h, al]) => { let i = head.indexOf(N(h)); for (const a of (al || [])) if (i < 0) i = head.indexOf(N(a)); idx[k] = i; if (i < 0 && h.endsWith('*')) missing.push(h); });
    const rows = [];
    for (let r = 1; r < sh.rows.length; r++) {
      const R = sh.rows[r] || [];
      if (!R.some(c => T(c) !== '')) continue;
      if (isEx(R[0])) continue;
      const o = { _ligne: r + 1 };
      def.cols.concat(def.extra || []).forEach(([k]) => { o[k] = idx[k] >= 0 ? R[idx[k]] : null; });
      rows.push(o);
    }
    return { found: true, rows, missing, feuille: sh.name };
  }
  const yes = v => { const t = N(v); return t === '' ? null : ['oui', 'o', 'yes', 'x', '1', 'vrai', 'true'].includes(t); };
  const compteur = v => { const t = N(v); if (!t) return ''; if (t.includes('horaire') || t === 'h') return 'horaire'; if (t.includes('volum') || t.includes('m3') || t.includes('metrique')) return 'metrique'; if (t.includes('aucun')) return 'aucun'; return null; };
  const classement = v => { const t = N(v); if (!t) return ''; if (t === 'eip') return 'EIP'; if (t === 'aip') return 'AIP'; if (t.startsWith('non')) return 'Non EIP'; return null; };
  /* types de voies de la liste PSAC (casse homogénéisée) */
  const TYPES_BALISE = ['AEROSOL BG', 'AEROSOL A', 'GAZ', 'IRRADIATION GAMMA', 'IRRADIATION NEUTRON', 'IODE', 'TRITIUM', 'CONTAMINATION', 'AUTRE'];
  const typeBalise = v => { const t = T(v); if (!t) return ''; return TYPES_BALISE.find(x => N(x) === N(t)) || t; };
  /* champs « voie de radioprotection » d'une balise : [clé, en-tête PSAC, libellé, nature] */
  const VOIE = [['capteur', 'Capteur', 'Capteur', 't'], ['tcr', 'RELIEE A UN TCR', 'Reliée à un TCR', 'yn'], ['eip_delai', 'EIP', 'EIP (délai)', 't'],
    ['rca_ref', 'RCA ref (Bq/m3)', 'RCA réf. (Bq/m³)', 'n'], ['kr', 'Kr (µCi/m3)', 'Kr (µCi/m³)', 'n'], ['kd', 'Kd', 'Kd', 'n'], ['kp', 'Kp', 'Kp', 'n'], ['kt', 'Kt', 'Kt', 'n'],
    ['kc', 'Kc', 'Kc', 'n'], ['c', 'C', 'C', 'n'], ['x', 'X', 'X', 'nt'], ['s1', 'S1', 'Seuil S1', 't'], ['s2', 'S2', 'Seuil S2', 't'], ['s3', 'S3', 'Seuil S3', 't'],
    ['sexp', 'SEXP', 'SEXP', 'nt'], ['sli', 'SLI', 'SLI', 'nt']];
  const kindOf = v => { const t = N(v); return t.startsWith('emis') ? 'emissaire' : t.startsWith('bal') ? 'balise' : null; };
  const list = v => T(v).split(/[;\n]/).map(x => x.trim()).filter(Boolean);
  /* n'écrit que les cellules renseignées (une cellule vide ne modifie pas la valeur existante) */
  function put(o, k, v) { if (v !== null && v !== undefined && v !== '') o[k] = v; }

  /* data : { inst, emis, balises, agents, groupes, types } (listes actuelles de l'application) */
  function plan(sheets, data, uuid, opts = {}) {
    const errors = [], warn = [], counts = {};
    const cnt = (t, k) => { counts[t] = counts[t] || { crees: 0, maj: 0 }; counts[t][k]++; };
    const out = new Map();   // id -> { table, obj }
    const save = (table, obj, isNew) => { const cur = out.get(obj.id); out.set(obj.id, { table, obj: Object.assign(cur ? cur.obj : {}, obj) }); if (isNew !== undefined) cnt(table, isNew ? 'crees' : 'maj'); };
    const E = (feuille, ligne, msg) => errors.push(`${feuille}, ligne ${ligne} : ${msg}`);
    const S = {}; for (const k of Object.keys(SHEETS)) { S[k] = readSheet(sheets, k); if (S[k].found && S[k].missing.length) errors.push(`Feuille « ${SHEETS[k].nom} » : colonne(s) manquante(s) ${S[k].missing.join(', ')}.`); }
    if (!Object.values(S).some(s => s.found)) { errors.push("Aucune feuille du modèle trouvée (Installations, Émissaires, Balises, Moyens de surveillance, Agents, Groupes)."); return { ops: [], errors, warn, counts }; }

    /* --- installations --- */
    const inst = new Map(data.inst.map(i => [NK(i.nom), Object.assign({}, i)]));
    for (const r of S.installations.rows) {
      const nom = T(r.nom); if (!nom) { E('Installations', r._ligne, "nom de l'installation manquant."); continue; }
      let cur = inst.get(NK(nom)); const isNew = !cur;
      if (!cur) { cur = { id: uuid(), nom }; inst.set(NK(nom), cur); }
      const o = { id: cur.id, nom: isNew ? nom : cur.nom };
      put(o, 'inb', T(r.inb)); put(o, 'batiment', T(r.batiment)); put(o, 'rep_plans', T(r.rep_plans)); put(o, 'commentaire', T(r.commentaire));
      save('installations', o, isNew);
    }
    const manquantes = new Set();
    const instId = (nom, feuille, ligne) => {
      let i = inst.get(NK(nom));
      if (!i && T(nom) && opts.creerInstallations) { i = { id: uuid(), nom: T(nom) }; inst.set(NK(nom), i); save('installations', { id: i.id, nom: i.nom }, true); }
      if (!i) { if (T(nom)) manquantes.add(T(nom)); E(feuille, ligne, `installation « ${T(nom)} » inconnue (ni dans la feuille Installations, ni dans l'application).`); }
      return i ? i.id : null;
    };

    /* --- groupes --- */
    const grp = new Map(data.groupes.map(g => [NK(g.nom), Object.assign({}, g)]));
    for (const r of S.groupes.rows) {
      const nom = T(r.nom); if (!nom) { E('Groupes', r._ligne, 'nom du groupe manquant.'); continue; }
      let cur = grp.get(NK(nom)); const isNew = !cur;
      if (!cur) { cur = { id: uuid(), nom }; grp.set(NK(nom), cur); }
      const o = { id: cur.id, nom: isNew ? nom : cur.nom }; put(o, 'commentaire', T(r.commentaire));
      if (T(r.installations)) o.installations = list(r.installations).map(n => instId(n, 'Groupes', r._ligne)).filter(Boolean);
      save('groupes', o, isNew);
    }

    /* --- émissaires et balises --- */
    const elems = { emissaire: new Map(), balise: new Map() };
    data.emis.forEach(e => elems.emissaire.set(e.installation_id + '|' + NK(e.nom), Object.assign({}, e, { surveillances: (e.surveillances || []).map(s => Object.assign({}, s)) })));
    data.balises.forEach(b => elems.balise.set(b.installation_id + '|' + NK(b.nom), Object.assign({}, b, { surveillances: (b.surveillances || []).map(s => Object.assign({}, s)) })));
    for (const [key, kind, table, feuille] of [['emissaires', 'emissaire', 'emissaires', 'Émissaires'], ['balises', 'balise', 'balises', 'Balises']]) {
      for (const r of S[key].rows) {
        const nom = T(r.nom); const iid = instId(r.inst, feuille, r._ligne);
        if (!nom) { E(feuille, r._ligne, 'nom / repère manquant.'); continue; }
        if (!iid) continue;
        const k = iid + '|' + NK(nom); let cur = elems[kind].get(k); const isNew = !cur;
        if (!cur) { cur = { id: uuid(), nom, installation_id: iid, surveillances: [] }; elems[kind].set(k, cur); }
        const o = { id: cur.id, nom: isNew ? nom : cur.nom, installation_id: iid };
        const cl = classement(r.classement); if (cl === null) E(feuille, r._ligne, `classement « ${T(r.classement)} » non reconnu (EIP, AIP ou Non EIP).`); else put(o, 'classement', cl);
        put(o, 'commentaire', T(r.commentaire));
        if (kind === 'balise') {
          put(o, 'type', typeBalise(r.type)); put(o, 'numero', T(r.numero)); put(o, 'emplacement', T(r.emplacement)); put(o, 'capteur', T(r.capteur)); put(o, 'eip_delai', T(r.eip_delai));
          if (T(r.tcr)) { const y = yes(r.tcr); if (y === null) E(feuille, r._ligne, `« Reliée à un TCR » : OUI ou NON attendu.`); else o.tcr = y ? 'Oui' : 'Non'; }
          for (const k of ['rca_ref', 'kr', 'kd', 'kp', 'kt', 'kc', 'c', 'coefficient']) if (T(r[k])) { const c = num(r[k]); if (c === null) E(feuille, r._ligne, `${k === 'coefficient' ? 'coefficient' : VOIE.find(v => v[0] === k)[2]} « ${T(r[k])} » non numérique.`); else o[k] = c; }
          // X, SEXP, SLI : nombre, ou texte (« Sans objet ») ; S1, S2, S3 : texte avec unité (« 1 LDO », « 1 800 Bq/m3 »)
          for (const k of ['x', 'sexp', 'sli']) if (T(r[k])) { const c = num(r[k]); o[k] = c !== null && /^[\s\d.,eE+-]+$/.test(T(r[k])) ? c : T(r[k]); }
          for (const k of ['s1', 's2', 's3']) put(o, k, T(r[k]));
        }
        if (isNew) o.surveillances = [];
        save(table, o, isNew);
      }
    }

    /* --- moyens de surveillance --- */
    const typeOf = v => data.types.find(t => N(t.nom) === N(v) || N(t.code) === N(v));
    for (const r of S.moyens.rows) {
      const F = 'Moyens de surveillance', kind = kindOf(r.kind);
      const iid = instId(r.inst, F, r._ligne); if (!iid) continue;
      if (!kind) { E(F, r._ligne, `type d'élément « ${T(r.kind)} » : Émissaire ou Balise attendu.`); continue; }
      const el = elems[kind].get(iid + '|' + NK(r.element));
      if (!el) { E(F, r._ligne, `${kind === 'balise' ? 'balise' : 'émissaire'} « ${T(r.element)} » inconnu(e) pour l'installation « ${T(r.inst)} ».`); continue; }
      const t = typeOf(r.moyen); if (!t) { E(F, r._ligne, `moyen de surveillance « ${T(r.moyen)} » inconnu (voir Configuration → Types de surveillance).`); continue; }
      let s = el.surveillances.find(x => x.type_id === t.id); const isNew = !s;
      if (!s) { s = { type_id: t.id, suivi: 1 }; el.surveillances.push(s); }
      const y = yes(r.suivi); if (y !== null) s.suivi = y ? 1 : 0;
      if (T(r.appareil)) s.appareil = T(r.appareil);
      const c = compteur(r.compteur); if (c === null) E(F, r._ligne, `type de compteur « ${T(r.compteur)} » non reconnu.`); else if (c) s.compteur = c;
      if (T(r.debit_th)) { const d = num(r.debit_th); if (d === null) E(F, r._ligne, 'débit théorique non numérique.'); else s.debit_th = d; }
      if (T(r.tolerance)) { const d = num(r.tolerance); if (d === null) E(F, r._ligne, 'tolérance non numérique.'); else s.tolerance = d >= 1 ? d / 100 : d; }
      if (T(r.liquide)) s.liquide = T(r.liquide);
      if (T(r.mise_service)) { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(T(r.mise_service)) || /^(\d{2})\/(\d{2})\/(\d{4})/.exec(T(r.mise_service)); if (!m) E(F, r._ligne, 'date de mise en service non reconnue.'); else s.mise_service = m[1].length === 4 ? `${m[1]}-${m[2]}-${m[3]}` : `${m[3]}-${m[2]}-${m[1]}`; }
      save(kind === 'balise' ? 'balises' : 'emissaires', { id: el.id, surveillances: el.surveillances });
      cnt('moyens', isNew ? 'crees' : 'maj');
    }

    /* --- agents --- */
    const ag = new Map(data.agents.map(a => [NK(a.matricule), a]));
    for (const r of S.agents.rows) {
      const mat = T(r.matricule);
      if (!mat || !T(r.nom) || !T(r.prenom)) { E('Agents', r._ligne, 'nom, prénom et matricule obligatoires.'); continue; }
      const cur = ag.get(NK(mat)); const isNew = !cur;
      const o = { id: cur ? cur.id : uuid(), nom: T(r.nom), prenom: T(r.prenom), matricule: mat };
      put(o, 'fonction', T(r.fonction));
      put(o, 'identifiant', T(r.identifiant));
      const pf = T(r.profil); if (pf) { const z = UI_PROFIL(pf); if (z) o.profil = z; else errors.push(`Agents, ligne ${r._ligne} : profil « ${pf} » (Saisie, Lecture seule ou Administrateur)`); }
      const a = yes(r.actif); if (a !== null) o.actif = a ? 1 : 0; else if (isNew) o.actif = 1;
      if (T(r.installations)) o.installations = list(r.installations).map(n => instId(n, 'Agents', r._ligne)).filter(Boolean);
      if (T(r.groupes)) o.groupes = list(r.groupes).map(n => { const g = grp.get(NK(n)); if (!g) E('Agents', r._ligne, `groupe « ${n} » inconnu.`); return g ? g.id : null; }).filter(Boolean);
      if (isNew) ag.set(NK(mat), o);
      save('agents', o, isNew);
    }
    const order = ['installations', 'groupes', 'emissaires', 'balises', 'agents'];
    const ops = [...out.values()].sort((a, b) => order.indexOf(a.table) - order.indexOf(b.table));
    return { ops, errors, warn, counts, manquantes: [...manquantes] };
  }

  /* Export de la configuration actuelle au format du modèle (aller-retour possible) */
  function exporter(data) {
    const instNom = id => (data.inst.find(i => i.id === id) || {}).nom || '';
    const pct = v => v === null || v === undefined || v === '' ? '' : Math.round(v * 10000) / 100;
    const H = k => SHEETS[k].cols.map(c => c[1]);
    const moy = [];
    for (const [kind, L] of [['Émissaire', data.emis], ['Balise', data.balises]]) for (const e of L) for (const s of (e.surveillances || [])) {
      const t = data.types.find(x => x.id === s.type_id); if (!t) continue;
      const suivi = s.suivi === undefined || s.suivi === null || s.suivi === '' ? (e.suivi === undefined || e.suivi === null || e.suivi === '' ? kind === 'Émissaire' : !!+e.suivi) : !!+s.suivi;
      moy.push([instNom(e.installation_id), e.nom, kind, t.nom, suivi ? 'Oui' : 'Non', s.appareil || '', s.compteur === 'horaire' ? 'Horaire (h)' : s.compteur === 'metrique' ? 'Volumétrique (m³)' : '', s.debit_th ?? '', pct(s.tolerance), s.liquide || '', s.mise_service || '']);
    }
    return [
      { name: 'Installations', rows: [H('installations'), ...data.inst.map(i => [i.nom, i.inb || '', i.batiment || '', i.rep_plans || '', i.commentaire || ''])] },
      { name: 'Émissaires', rows: [H('emissaires'), ...data.emis.map(e => [instNom(e.installation_id), e.nom, e.classement || '', e.commentaire || ''])] },
      { name: 'Balises', rows: [H('balises'), ...data.balises.map(b => SHEETS.balises.cols.map(([k]) => k === 'inst' ? instNom(b.installation_id) : (b[k] ?? '')))] },
      { name: 'Moyens de surveillance', rows: [H('moyens'), ...moy] },
      { name: 'Agents', rows: [H('agents'), ...data.agents.map(a => [a.nom, a.prenom, a.matricule, a.fonction || '', a.actif === 0 || a.actif === false ? 'Non' : 'Oui', (a.installations || []).map(instNom).filter(Boolean).join(' ; '), (a.groupes || []).map(id => (data.groupes.find(g => g.id === id) || {}).nom).filter(Boolean).join(' ; '), a.identifiant || '', ({ saisie: 'Saisie', lecture: 'Lecture seule', admin: 'Administrateur' })[a.profil || (a.modification ? 'admin' : 'saisie')]])] },
      { name: 'Groupes', rows: [H('groupes'), ...data.groupes.map(g => [g.nom, (g.installations || []).map(instNom).filter(Boolean).join(' ; '), g.commentaire || ''])] }
    ];
  }

  return { SHEETS, plan, exporter, N, VOIE, TYPES_BALISE };
});
