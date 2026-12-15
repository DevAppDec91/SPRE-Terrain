/* Calculs métier partagés (interface + tests).
   - Suivi émissaire (fiche F7-SPRE-DIR-PR-006 rendue adaptable au type de prélèvement)
   - Zonage radioprotection (formule du fichier Zonage.xlsx) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Calc = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const DAY = 86400000;

  function num(v) {
    if (v === null || v === undefined || v === '') return null;
    let s = String(v).replace(/[\s\u00a0\u202f]/g, '');
    if (typeof v !== 'number' && s.includes(',') && s.includes('.')) s = s.replace(/\./g, '');   // « 1.234,5 » (séparateur de milliers)
    const x = typeof v === 'number' ? v : parseFloat(s.replace(',', '.'));
    return isFinite(x) ? x : null;
  }
  function dateMs(s) {
    if (!s) return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s));
    return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null;
  }
  const ROM = ['I', 'II', 'III', 'IV', 'V', 'VI'];

  /* Libellé de période façon planning F7 : mois sur 2 chiffres + rang romain du prélèvement dans le mois (« 01I », « 01II »…) */
  function periodeAuto(dateStr, autresDates) {
    const d = dateMs(dateStr); if (d === null) return '';
    const dt = new Date(d), y = dt.getUTCFullYear(), m = dt.getUTCMonth();
    let rang = 1;
    (autresDates || []).forEach(s => {
      const o = dateMs(s); if (o === null) return;
      const od = new Date(o);
      if (od.getUTCFullYear() === y && od.getUTCMonth() === m && o < d) rang++;
    });
    return String(m + 1).padStart(2, '0') + (ROM[rang - 1] || String(rang));
  }

  /* Profil effectif = profil du type de surveillance, surchargé par les paramètres propres à l'émissaire */
  function profilEffectif(profilType, paramsEmissaire) {
    const p = Object.assign({
      compteur: 'metrique', debit_th: null, tolerance: 0.2,
      nb_biberons: 0, vol_biberon: 150, tol_biberon: 0.1, sequence: false, bornes_strictes: false
    }, profilType || {});
    const e = paramsEmissaire || {};
    for (const k of ['compteur', 'debit_th', 'tolerance', 'nb_biberons', 'vol_biberon', 'tol_biberon', 'liquide']) {
      if (e[k] !== undefined && e[k] !== null && e[k] !== '') p[k] = e[k];
    }
    p.debit_th = num(p.debit_th); p.tolerance = num(p.tolerance) ?? 0;
    p.nb_biberons = Math.max(0, Math.round(num(p.nb_biberons) || 0));
    p.vol_biberon = num(p.vol_biberon); p.tol_biberon = num(p.tol_biberon) ?? 0;
    return p;
  }

  /* rows : [{date, releve, changement, ancien_final, nouveau_initial, biberons:[..], sequence:'Oui'|'Non'|'', duree_init}]
     Renvoie, dans l'ordre chronologique, pour chaque ligne les grandeurs calculées. */
  function calcSuivi(rows, profil) {
    const p = profil;
    const sorted = rows.slice().sort((a, b) => (dateMs(a.date) || 0) - (dateMs(b.date) || 0));
    let prev = null;       // ligne précédente (planning) : début de la période
    const out = [];
    for (const r of sorted) {
      const o = { row: r, alertes: [] };
      const d = dateMs(r.date);
      const releve = num(r.releve);
      // durée de la PÉRIODE : depuis la ligne précédente du planning (1re ligne : durée initiale saisie)
      o.duree = prev && d !== null ? (d - dateMs(prev.date)) / DAY : num(r.duree_init);
      // volume de la PÉRIODE = relevé − relevé de la ligne précédente ; la conformité porte sur ce volume,
      // jamais sur un volume cumulé sur plusieurs périodes (relevé précédent manquant : non calculable)
      const prevReleve = prev ? num(prev.releve) : null;
      if (prev && prevReleve === null && releve !== null && p.compteur !== 'aucun')
        o.alertes.push('Relevé manquant à la date précédente (' + prev.date + ') : volume de la période non calculable, conformité non évaluée.');
      o.volume = null;
      if (p.compteur !== 'aucun' && prev && prevReleve !== null && releve !== null) {
        const r0 = prevReleve;
        if (r.changement) {
          const af = num(r.ancien_final), ni = num(r.nouveau_initial);
          if (af === null || ni === null) o.alertes.push("Changement d'appareil : relevé final de l'ancien appareil et relevé initial du nouveau requis.");
          else {
            o.vol_ancien = af - r0; o.vol_nouveau = releve - ni;
            if (o.vol_ancien < 0) o.alertes.push("Relevé final de l'ancien appareil inférieur au relevé précédent.");
            if (o.vol_nouveau < 0) o.alertes.push("Relevé du nouvel appareil inférieur à son relevé initial.");
            o.volume = o.vol_ancien + o.vol_nouveau;
          }
        } else {
          o.volume = releve - r0;
          if (o.volume < 0) o.alertes.push('Volume négatif : relevé inférieur au précédent (changement d\'appareil non déclaré ?).');
        }
      }
      // Volumes attendus
      o.vmax = o.vmin = null;
      if (p.compteur !== 'aucun' && o.duree !== null && o.duree > 0) {
        const h = o.duree * 24, t = p.tolerance;
        if (p.compteur === 'horaire') { o.vmax = h * (1 + t); o.vmin = h * (1 - t); }
        else if (p.debit_th !== null) { o.vmax = h * p.debit_th * (1 + t); o.vmin = h * p.debit_th * (1 - t); }
      }
      o.conf_volume = null;
      if (o.volume !== null && o.vmax !== null) {
        o.conf_volume = p.bornes_strictes ? (o.volume < o.vmax && o.volume > o.vmin) : (o.volume <= o.vmax && o.volume >= o.vmin);
      }
      // Débit réel et débit à retenir (SARA)
      o.debit_reel = null; o.debit_sara = null;
      if (o.volume !== null && o.duree > 0) {
        const h = o.duree * 24;
        o.debit_reel = p.compteur === 'horaire' ? (p.debit_th !== null ? p.debit_th * o.volume / h : null) : o.volume / h;
        o.debit_sara = o.conf_volume === false ? o.debit_reel : p.debit_th;
      }
      // Biberons (barboteurs)
      o.conf_biberons = null;
      if (p.nb_biberons > 0) {
        o.vb_min = p.vol_biberon !== null ? p.vol_biberon * (1 - p.tol_biberon) : null;
        const vals = (r.biberons || []).slice(0, p.nb_biberons).map(num);
        const remplis = vals.filter(v => v !== null);
        if (remplis.length) {
          o.conf_biberons = remplis.length === p.nb_biberons && o.vb_min !== null && vals.every(v => v > o.vb_min);
          if (remplis.length < p.nb_biberons) o.alertes.push('Volumes de biberons incomplets.');
        }
      }
      // Conformité globale du prélèvement
      o.conforme = null;
      if (o.conf_volume !== null) {
        let ok = o.conf_volume;
        if (p.nb_biberons > 0) ok = ok && o.conf_biberons === true;
        if (p.sequence) ok = ok && r.sequence === 'Oui';
        o.conforme = ok;
      } else if (p.compteur === 'aucun' && r.conforme_manuel) {
        o.conforme = r.conforme_manuel === 'Oui';
      }
      out.push(o);
      prev = r;
    }
    return out;
  }

  /* Zonage : reprise de la formule du classeur Zonage.xlsx (colonne « Zonage radioprotection correspondant »)
     =IF(AB="< 17","ZND",IF(AB<80,"ZND",IF(AB<1250,"ZS",IF(AB<4000,"ZCV",IF(W<2000,"ZCJ",IF(W<100000,"ZCO","ZCR"))))))
     AB : dose mensuelle (µSv) ; W : débit de dose ambiant (µSv/h). */
  function zoneRP(dose, dedAmbiant) {
    if (typeof dose === 'string' && /^\s*</.test(dose)) return 'ZND';
    const ab = num(dose) ?? 0, w = num(dedAmbiant) ?? 0;
    if (ab < 80) return 'ZND';
    if (ab < 1250) return 'ZS';
    if (ab < 4000) return 'ZCV';
    if (w < 2000) return 'ZCJ';
    if (w < 100000) return 'ZCO';
    return 'ZCR';
  }
  const ZONES = {
    ZND: { lib: 'Zone non délimitée', c: '#9aa3ad' }, ZS: { lib: 'Zone surveillée bleue', c: '#3b82f6' },
    ZCV: { lib: 'Zone contrôlée verte', c: '#22a052' }, ZCJ: { lib: 'Zone contrôlée jaune', c: '#eab308' },
    ZCO: { lib: 'Zone contrôlée orange', c: '#f97316' }, ZCR: { lib: 'Zone contrôlée rouge', c: '#dc2626' }
  };

  /* Calendrier F12-SPRE-DIR-PR-006 (surveillance des émissaires) : un bloc de colonnes par mois
     « date | collecte | LARP → Inst | Inst → SCRE ». Seules la date et la colonne « collecte » sont prises en compte.
     Collecte « 1.II » = date de retrait + ramassage des échantillons de la période II de janvier → période « 01II ».
     « (9j) » = durée de la période et mentions « SG » : ignorées. */
  function parseF12(rows) {
    const N = v => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    const isDate = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v);
    const out = { collectes: [], remarques: [], blocs: 0 };
    for (let r = 0; r < rows.length; r++) {
      const R = rows[r] || [];
      for (let c = 0; c < R.length - 1; c++) {
        if (N(R[c]) !== 'date' || N(R[c + 1]) !== 'collecte') continue;
        out.blocs++;
        let lastCollecte = null;
        for (let k = r + 1; k < rows.length; k++) {
          const d = (rows[k] || [])[c];
          if (!isDate(d)) { if (d === null || d === undefined || d === '') continue; else break; }
          const v = String((rows[k] || [])[c + 1] ?? '').trim();
          if (!v) continue;
          const m = /^(\d{1,2})\s*\.\s*([IVX]+)(?![IVX])\s*(.*)$/i.exec(v);
          if (m && +m[1] >= 1 && +m[1] <= 12) {
            const mois = +m[1];
            lastCollecte = { date: d.slice(0, 10), collecte: mois + '.' + m[2].toUpperCase(), periode: String(mois).padStart(2, '0') + m[2].toUpperCase() };   // mentions « SG » retirées
            out.collectes.push(lastCollecte);
          } else {
            const j = /^\((\d+)\s*j\)$/i.exec(v);
            out.remarques.push({ date: d.slice(0, 10), texte: v, duree: j ? +j[1] : null });
          }
        }
      }
    }
    // un même jour n'apparaît qu'une fois (dernier mois de l'année précédente répété, etc.)
    const seen = new Map(); out.collectes.forEach(x => seen.set(x.date + '|' + x.periode, x));
    out.collectes = [...seen.values()].sort((a, b) => a.date.localeCompare(b.date));
    out.remarques.sort((a, b) => a.date.localeCompare(b.date));
    return out;
  }

  /* Contrôle d'ambiance : critère de conformité d'un point de mesure, choisi d'après son repère.
     - repère commençant par RG (irradiation, µSv/h) : selon le zonage RP du point
       ZNd < 0,5 · ZS < 2,5 · ZCV < 7,5 · ZCJ < 2000
     - repère commençant par F ou M (contamination surfacique, Bq/cm²) : alpha < 0,04 · bêta/gamma < 0,4
     nature : 'a' (alpha) ou 'bg' (bêta/gamma, par défaut) pour la contamination. */
  const SEUILS_IRRA = { ZND: 0.5, ZS: 2.5, ZCV: 7.5, ZCJ: 2000 };
  const SEUILS_CONTA = { a: 0.04, bg: 0.4 };
  const normZone = z => { const k = String(z || '').toUpperCase().replace(/[^A-Z]/g, ''); return k === 'ZNC' ? 'ZND' : k; };
  function typeAmbiance(repere) {
    const r = String(repere || '').trim().toUpperCase();
    if (/^RG/.test(r)) return 'irra';
    if (/^[FM]/.test(r)) return 'conta';
    return null;
  }
  function critereAmbiance(repere, zonage, nature) {
    const t = typeAmbiance(repere);
    if (t === 'irra') {
      const z = normZone(zonage), s = SEUILS_IRRA[z];
      return s === undefined ? { type: t, seuil: null, unite: 'µSv/h', lib: zonage ? 'Pas de critère pour ' + zonage : 'Zonage à préciser' }
        : { type: t, seuil: s, unite: 'µSv/h', lib: `< ${String(s).replace('.', ',')} µSv/h (${z === 'ZND' ? 'ZNd' : z})` };
    }
    if (t === 'conta') {
      const n = nature === 'a' ? 'a' : 'bg', s = SEUILS_CONTA[n];
      return { type: t, nature: n, seuil: s, unite: 'Bq/cm²', lib: `< ${String(s).replace('.', ',')} Bq/cm² ${n === 'a' ? 'alpha' : 'bêta/gamma'}` };
    }
    return { type: null, seuil: null, unite: '', lib: 'Repère sans critère (RG, F ou M attendu)' };
  }
  /* Unités de saisie d'une mesure. « < Sd α » / « < Sd β » : résultat inférieur au seuil de décision (contamination). */
  const UNITES_AMBIANCE = ['µSv/h', 'mSv/h', 'Bq/cm²', '<Sd α', '<Sd β'];
  const uniteDefaut = repere => typeAmbiance(repere) === 'irra' ? 'µSv/h' : typeAmbiance(repere) === 'conta' ? 'Bq/cm²' : '';
  /* nature de contamination imposée par l'unité (< Sd α → alpha, < Sd β → bêta/gamma), sinon le choix de la ligne */
  const natureAmbiance = (unite, nature) => unite === '<Sd α' ? 'a' : unite === '<Sd β' ? 'bg' : nature;
  /* conformité : mesure strictement inférieure au seuil. « < x » (inférieur à la limite de détection x) ou « <LD » : conforme si x ≤ seuil.
     unite : µSv/h ou mSv/h (irradiation, mSv/h converti), Bq/cm² ou < Sd α / β (contamination). Unité incohérente avec le repère : indéterminé. */
  function conformeAmbiance(mesure, crit, unite) {
    if (!crit || crit.seuil === null || crit.seuil === undefined) return null;
    if (unite) {
      if (crit.type === 'conta' && /^<Sd/.test(unite)) return true;
      if (crit.type === 'irra' && !/Sv\/h$/.test(unite)) return null;
      if (crit.type === 'conta' && unite !== 'Bq/cm²') return null;
      if (unite === 'mSv/h') { const v = num(String(mesure ?? '').replace(/^[<>≤]\s*/, '')); if (v === null) return null; return /^</.test(String(mesure).trim()) ? v * 1000 <= crit.seuil : v * 1000 < crit.seuil; }
    }
    const t = String(mesure ?? '').trim();
    if (!t) return null;
    if (/^<\s*(LD|SD)?\s*$/i.test(t)) return true;
    const inf = /^</.test(t), v = num(t.replace(/^[<>≤]\s*/, ''));
    if (v === null) return null;
    return inf ? v <= crit.seuil : v < crit.seuil;
  }

  return { num, dateMs, periodeAuto, profilEffectif, calcSuivi, zoneRP, ZONES, parseF12, typeAmbiance, critereAmbiance, conformeAmbiance, SEUILS_IRRA, SEUILS_CONTA, UNITES_AMBIANCE, uniteDefaut, natureAmbiance };
});
