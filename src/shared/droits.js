/* Droits d'accès par onglet et par profil (partagé entre le processus principal, qui les applique, et l'interface).
   Profils :
   - visiteur : compte Windows absent de la liste des agents → consultation (zonage RP, installations, plans)
   - agent    : compte Windows présent dans la liste des agents → saisie des données de terrain
   - modif    : agent avec la case « Autorisation de modification » → modification du référentiel et de la configuration
   - admin    : mode administrateur (mot de passe) → tout, quel que soit le compte
   Niveaux : 0 = pas d'accès (tuile masquée), 1 = consultation, 2 = saisie / modification. */
(function (root) {
  'use strict';
  const PROFILS = [
    { id: 'visiteur', nom: 'Hors liste des agents' },
    { id: 'agent', nom: 'Agent' },
    { id: 'modif', nom: 'Agent autorisé à modifier' },
    { id: 'admin', nom: 'Administrateur' }
  ];
  const NIVEAUX = ['Aucun accès', 'Consultation', 'Saisie'];
  /* onglet : [libellé, visiteur, agent, modif] (admin = 2 partout) */
  const ONGLETS = {
    suivi:        ['Suivi des émissaires (F7)', 0, 2, 2],
    planning:     ['Planning des prélèvements (F12)', 0, 2, 2],
    plans:        ['Plans', 1, 1, 2],
    requalifs:    ['Requalification barboteurs (F11)', 0, 2, 2],
    ambiance:     ["Contrôle d'ambiance", 0, 2, 2],
    reflexe:      ['Fiches réflexes', 0, 1, 2],
    zonage:       ['Zonage RP', 1, 1, 2],
    strategie:    ['Stratégie de mesure / MIARO', 0, 1, 2],
    outils:       ['Outils radioprotection', 0, 1, 1],
    installations:['Installations, émissaires, balises', 1, 1, 2],
    agents:       ['Agents et groupes', 0, 1, 2],
    types:        ['Types de surveillance', 0, 1, 2],
    materiel:     ['Matériel de mesure', 0, 1, 2],
    config:       ['Configuration (poste, base, WiFi…)', 0, 1, 2],
    maj:          ["Mise à jour de l'application", 0, 0, 2]
  };
  const IDX = { visiteur: 1, agent: 2, modif: 3 };

  /* matrice par défaut, éventuellement corrigée par celle enregistrée (paramètre partagé « droits ») */
  function matrice(enregistree) {
    const m = {};
    for (const [o, d] of Object.entries(ONGLETS)) {
      m[o] = { admin: 2 };
      for (const p of ['visiteur', 'agent', 'modif']) {
        const v = enregistree && enregistree[o] && enregistree[o][p];
        m[o][p] = v === 0 || v === 1 || v === 2 ? v : d[IDX[p]];
      }
    }
    return m;
  }
  function niveau(m, profil, onglet) {
    if (profil === 'admin') return 2;
    const o = m[onglet]; return o ? (o[profil] || 0) : 0;
  }

  /* routes de l'interface → onglet */
  const ROUTES = { suivi: 'suivi', planning: 'planning', plans: 'plans', requalifs: 'requalifs', requalif: 'requalifs', ambiance: 'ambiance', reflexe: 'reflexe',
    zonage: 'zonage', strategie: 'strategie', outils: 'outils', installations: 'installations', installation: 'installations',
    agents: 'agents', groupes: 'agents', types: 'types', config: 'config' };
  /* tables de la base → onglets autorisés à les modifier (l'un d'eux en saisie suffit) */
  const TABLES = {
    suivi: ['suivi', 'planning'], requalifs: ['requalifs'], ambiance: ['ambiance'], ambiance_points: ['ambiance'], zonage: ['zonage'],
    installations: ['installations'], emissaires: ['installations'], balises: ['installations'],
    agents: ['agents'], groupes: ['agents'], types_surveillance: ['types'], materiels: ['materiel']
  };
  /* imports (fichiers Excel conservés) : selon le module */
  const IMPORTS = { planning_f12: ['planning'], ambiance: ['ambiance'], reflexe: ['reflexe'] };
  /* paramètres partagés */
  function ongletsParam(cle) {
    if (cle === 'droits' || /^admin/.test(cle)) return null;            // réservé à l'administrateur
    if (/strategie|miaro/i.test(cle)) return ['strategie'];
    return ['config'];
  }
  function peutEcrire(m, profil, table, obj) {
    if (profil === 'admin') return true;
    let o = TABLES[table];
    if (table === 'imports') o = IMPORTS[(obj && obj.module) || ''] || ['config'];
    if (!o) return false;
    return o.some(x => niveau(m, profil, x) >= 2);
  }

  const api = { PROFILS, NIVEAUX, ONGLETS, ROUTES, TABLES, matrice, niveau, peutEcrire, ongletsParam };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Droits = api;
})(this);
