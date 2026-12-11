/* Droits d'accès (partagé entre le processus principal, qui les applique, et l'interface).
   Profil de l'agent (fiche agent, Configuration → Agents et droits) :
   - saisie  : consulte et modifie les onglets visibles
   - lecture : consulte seulement les onglets visibles
   - admin   : tout, y compris l'onglet Configuration (agents, droits, groupes, matériel, types, base, mises à jour…)
   Compte Windows absent de la liste des agents : « visiteur » (consultation des onglets visibles pour lui).
   Le mode administrateur (mot de passe) donne le profil admin quel que soit le compte.
   Visibilité : table (Configuration → Visibilité) qui indique, pour chaque profil, les onglets et les éléments de chaque
   onglet affichés. Niveau d'un onglet : 0 = masqué, 1 = consultation, 2 = saisie. */
(function (root) {
  'use strict';
  const PROFILS = [
    { id: 'visiteur', nom: 'Hors liste des agents' },
    { id: 'lecture', nom: 'Lecture seule' },
    { id: 'saisie', nom: 'Saisie' },
    { id: 'admin', nom: 'Administrateur' }
  ];
  const PROFILS_AGENT = PROFILS.filter(p => p.id !== 'visiteur');
  const NIVEAUX = ['Masqué', 'Consultation', 'Saisie'];
  /* outils radioprotection (clés des modules : mêmes que la page Outils) */
  const OUTILS_RP = [['dpui', 'Radionucléides'], ['activite', 'Activité et décroissance'], ['labo', 'Débits de dose en laboratoire'], ['parcours', 'Parcours des particules'],
    ['rca', 'RCA et LDCA'], ['volumique', "Activité volumique d'un local"], ['interne', 'Exposition interne'], ['radon', 'Dose radon'], ['rejets', 'Rejets à la cheminée'],
    ['t-dos', 'Débit de dose (source ponctuelle)'], ['t-sur', 'Activité surfacique'], ['t-gf', 'Gamma'], ['methodes', 'Méthodes et références'], ['params', 'Paramètres']];
  /* onglets et éléments : [clé, libellé, sélecteurs des éléments dans la page] ; admin : onglet réservé à l'administrateur */
  const ONGLETS = [
    { id: 'suivi', lib: 'Suivi des émissaires et balises (F7)', el: [
      ['balises', 'Fiches des balises', '#s-emis optgroup[label="Balises"]'],
      ['planning', 'Générer le planning, planning F12', '#b-plan, #b-plan12'], ['editions', 'Export Excel et PDF', '.fiche-surv [data-xl], .fiche-surv [data-pdf]']] },
    { id: 'planning', lib: 'Planning des prélèvements (F12)', el: [
      ['import', 'Importer le calendrier F12', '#pl-imp'], ['envoi', 'Envoyer vers les fiches de suivi', '#pl-go'], ['editions', 'Export Excel et PDF', '#pl-xl, #pl-pdf']] },
    { id: 'plans', lib: 'Plans', el: [] },
    { id: 'requalifs', lib: 'Requalification barboteurs (F11)', el: [['pdf', 'PDF', '#b-pdf'], ['historique', 'Historique', '#b-histo']] },
    { id: 'ambiance', lib: "Contrôle d'ambiance", el: [
      ['points', 'Points de contrôle des installations', '#a-pts'], ['excel', 'Import / export Excel', '#a-xl, #a-imp, #f-imp, #f-xl'], ['pdf', 'PDF', '#f-pdf'], ['historique', 'Historique', '#f-hist']] },
    { id: 'reflexe', lib: 'Fiches réflexes', el: [] },
    { id: 'zonage', lib: 'Zonage RP', el: [['import', 'Importer Excel', '#b-imp'], ['editions', 'Export Excel et PDF', '#b-xl, #b-pdf']] },
    { id: 'strategie', lib: 'Stratégie de mesure / MIARO', el: [
      ['strat', 'Stratégie de mesure', '.frame-bar [data-t=strat]'], ['donnees', 'Appareils et rendements MIARO', '.frame-bar [data-t=donnees]'], ['miaro', 'MIARO Contamination', '.frame-bar [data-t=miaro]']] },
    { id: 'outils', lib: 'Outils radioprotection', el: OUTILS_RP.map(([k, l]) => [k, l, `.tile[data-t="${k}"], .frame-bar [data-t="${k}"]`]) },
    { id: 'installations', lib: 'Installations, émissaires, balises', el: [
      ['emis', 'Émissaires', '.tabs [data-t=emis]'], ['bal', 'Balises', '.tabs [data-t=bal]'], ['plans', 'Plans', '.tabs [data-t=plans]'], ['excel', 'Export Excel', '#b-xl']] },
    { id: 'config', lib: 'Configuration (agents et droits, groupes, matériel, types, base, WiFi, mises à jour…)', admin: true, el: [] }
  ];
  const PAR_ID = Object.fromEntries(ONGLETS.map(o => [o.id, o]));
  /* visibilité par défaut : hors liste → zonage, installations, plans ; lecture et saisie → tout */
  const VIS_VISITEUR = ['zonage', 'installations', 'plans'];
  function cles() { const L = []; for (const o of ONGLETS) { if (o.admin) continue; L.push(o.id); for (const e of o.el) L.push(o.id + '.' + e[0]); } return L; }
  function visibilite(enregistree) {
    const v = {};
    for (const k of cles()) {
      const o = k.split('.')[0], e = enregistree && enregistree[k];
      v[k] = {};
      for (const p of ['visiteur', 'lecture', 'saisie']) {
        const d = p === 'visiteur' ? VIS_VISITEUR.includes(o) : true;
        v[k][p] = e && typeof e[p] === 'boolean' ? e[p] : d;
      }
      // tuile de l'onglet affichée sur la page d'accueil, pour tous les profils, administrateur compris
      // (permet de retirer de l'accueil un module en cours de développement)
      if (!k.includes('.')) v[k].accueil = e && typeof e.accueil === 'boolean' ? e.accueil : true;
    }
    return v;
  }
  const surAccueil = (vis, onglet) => { const o = PAR_ID[onglet]; return !o || o.admin || !vis[onglet] || vis[onglet].accueil !== false; };
  const visible = (vis, profil, cle) => profil === 'admin' || !!(vis[cle] && vis[cle][profil]);
  function niveau(vis, profil, onglet) {
    if (profil === 'admin') return 2;
    const o = PAR_ID[onglet]; if (!o || o.admin) return 0;
    if (!visible(vis, profil, onglet)) return 0;
    return profil === 'saisie' ? 2 : 1;
  }
  /* éléments masqués d'un onglet pour un profil : sélecteurs à cacher dans la page */
  function masques(vis, profil, onglet) {
    const o = PAR_ID[onglet]; if (!o || profil === 'admin') return [];
    return o.el.filter(e => !visible(vis, profil, onglet + '.' + e[0])).map(e => e[2]);
  }
  /* profil d'un agent (anciennes fiches : case « autorisation de modification » → admin, sinon saisie) */
  const profilAgent = a => !a ? 'visiteur' : ['saisie', 'lecture', 'admin'].includes(a.profil) ? a.profil : a.modification ? 'admin' : 'saisie';

  /* routes de l'interface → onglet */
  const ROUTES = { suivi: 'suivi', planning: 'planning', plans: 'plans', requalifs: 'requalifs', requalif: 'requalifs', ambiance: 'ambiance', reflexe: 'reflexe',
    zonage: 'zonage', strategie: 'strategie', outils: 'outils', installations: 'installations', installation: 'installations',
    agents: 'config', groupes: 'config', types: 'config', config: 'config' };
  /* tables de la base → onglets autorisés à les modifier (l'un d'eux en saisie suffit) */
  const TABLES = {
    suivi: ['suivi', 'planning'], requalifs: ['requalifs'], ambiance: ['ambiance'], ambiance_points: ['ambiance'], zonage: ['zonage'],
    installations: ['installations'], emissaires: ['installations'], balises: ['installations'],
    agents: ['config'], groupes: ['config'], types_surveillance: ['config'], materiels: ['config'], preleveurs: ['config']
  };
  const IMPORTS = { planning_f12: ['planning'], ambiance: ['ambiance'], reflexe: ['reflexe'] };
  function ongletsParam(cle) {
    if (cle === 'droits' || cle === 'visibilite' || /^admin/.test(cle)) return null;   // réservé à l'administrateur
    if (/strategie|miaro/i.test(cle)) return ['strategie'];
    return ['config'];
  }
  function peutEcrire(vis, profil, table, obj) {
    if (profil === 'admin') return true;
    let o = TABLES[table];
    if (table === 'imports') o = IMPORTS[(obj && obj.module) || ''] || ['config'];
    if (!o) return false;
    return o.some(x => niveau(vis, profil, x) >= 2);
  }

  const api = { PROFILS, PROFILS_AGENT, NIVEAUX, ONGLETS, OUTILS_RP, ROUTES, TABLES, cles, visibilite, visible, surAccueil, niveau, masques, profilAgent, peutEcrire, ongletsParam };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Droits = api;
})(this);
