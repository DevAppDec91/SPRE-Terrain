/* Accueil : rectangles cliquables par sous-ensemble */
'use strict';
App.route('home', {
  title: 'SPRE Terrain',
  async render(v) {
    const nb = { inst: Ref.inst.length, emis: Ref.emis.length, agents: Ref.agents.length, types: Ref.types.length, groupes: Ref.groupes.length };
    const [zon, req, plan, amb] = await Promise.all([api.list('zonage'), api.list('requalifs'), api.list('imports', { where: { module: 'planning_f12' } }), api.list('ambiance')]);
    plan.sort((a, b) => String((b.donnees || {}).date).localeCompare(String((a.donnees || {}).date)));
    const T = (route, ic, tt, st, c, bdg, params) =>
      `<button class="tile ${bdg === 'À venir' ? 'soon' : ''}" style="--tc:var(${c})" data-go="${route}" ${params ? `data-p='${esc(JSON.stringify(params))}'` : ''}>
        ${bdg !== undefined && bdg !== '' ? `<span class="bdg">${esc(bdg)}</span>` : ''}
        <div><div class="ic">${ic}</div><div class="tt">${tt}</div></div><div class="st">${st}</div></button>`;
    const d = App.status.db || {};
    v.innerHTML = `<div class="wrap">
      ${!d.netPath ? `<ul class="alerts"><li>Aucun emplacement de base réseau configuré : l'application fonctionne sur la base locale de cette tablette. <a href="#" data-go="config" data-p='{"tab":"base"}'>Configurer</a></li></ul>` : ''}
      <h2 class="sec">Terrain</h2>
      <div class="tiles big">
        ${T('suivi', '📈', 'Suivi des émissaires', 'Relevés de prélèvement, volumes, débits, conformité (F7-SPRE-DIR-PR-006)', '--c1', nb.emis + ' émissaire(s)')}
        ${T('planning', '🗓️', 'Planning des prélèvements', 'Calendrier F12 : dates de collecte, envoi vers les fiches de suivi', '--c3', plan.length ? (plan[0].donnees.collectes || []).length + ' collecte(s)' : '')}
        ${T('plans', '🗺️', 'Plans', 'Plans des installations : PDF, images, plans SVG multicalques', '--c5', Ref.inst.filter(i => i.rep_plans).length + ' installation(s)')}
        ${T('requalifs', '🧪', 'Requalification barboteurs', 'MARC 7000 (H3) / HAG 7000 (C14) · F11-SPRE-DIR-PR-006', '--c2', req.length + ' fiche(s)')}
        ${T('ambiance', '🌫️', "Contrôle d'ambiance", 'Points de mesure : irradiation (RG) et contamination (F, M), critères et conformité', '--c4', amb.length + ' fiche(s)')}
        ${T('reflexe', '⚡', 'Fiches réflexes', 'Import des fiches (module prévu)', '--c6', 'À venir')}
      </div>
      <h2 class="sec">Radioprotection</h2>
      <div class="tiles">
        ${T('zonage', '🧭', 'Zonage RP des installations', 'Tableau de zonage, import Excel, zone calculée', '--c5', zon.length + ' ligne(s)')}
        ${T('strategie', '🎯', 'Stratégie de mesure / MIARO', 'SD, LD, temps de comptage, BDF limite · rendements MIARO', '--c4', '')}
        ${T('outils', '☢️', 'Outils radioprotection', 'R&R : radionucléides · décroissance · débits de dose labo · parcours · RCA · interne · radon · rejets · source ponctuelle · act. surfacique · gamma', '--c3', OUTILS.length + ' outils')}
      </div>
      <h2 class="sec">Référentiel</h2>
      <div class="tiles">
        ${T('agents', '👥', 'Agents', 'Nom, prénom, matricule, affectations', '--c2', nb.agents)}
        ${T('installations', '🏭', 'Installations', 'Émissaires, surveillances, plans, balises (coefficient, EIP/AIP)', '--c1', nb.inst)}
        ${T('groupes', '🧩', "Groupes d'installations", 'Regroupements pour les affectations', '--c6', nb.groupes)}
        ${T('config', '📏', 'Matériel de mesure', 'Appareils : n° de série, validité, limites de détection', '--c4', '', { tab: 'materiel' })}
        ${T('types', '📋', 'Types de surveillance', 'PIAFF, barboteurs, aérosol, gaz, radon, irradiation…', '--c3', nb.types)}
      </div>
      <h2 class="sec">Système</h2>
      <div class="tiles">
        ${T('config', '⚙️', 'Configuration', 'Installations, émissaires, balises, surveillances, base réseau, WiFi, clavier', '--c6', '')}
        ${T('config', '⬆️', 'Mise à jour', App.majDispo ? 'Version ' + App.majDispo + ' disponible : installer' : 'Version installée : ' + App.version, App.majDispo ? '--c1' : '--c6', App.majDispo ? 'Nouvelle version' : '', { tab: 'maj' })}
        ${T('aide', '❓', 'Aide', "Mode d'emploi de l'application (touche F1 ou bouton ? sur chaque écran)", '--c6', '')}
        ${T('config', '🔄', 'Synchronisation', d.lastSync ? 'Dernière : ' + UI.dateTime(d.lastSync) : 'Jamais synchronisée', '--c6', d.mode === 'reseau' ? 'Réseau' : 'Local', { tab: 'base' })}
      </div></div>`;
    // tuiles des onglets non autorisés pour le profil : masquées (et rubriques vides retirées)
    $$('.tile[data-go]', v).forEach(t => { if (t.dataset.go !== 'aide' && App.niveau(t.dataset.go, t.dataset.p ? JSON.parse(t.dataset.p) : {}) === 0) t.remove(); });
    $$('.tiles', v).forEach(g => { if (!g.children.length) { if (g.previousElementSibling && g.previousElementSibling.matches('h2.sec')) g.previousElementSibling.remove(); g.remove(); } });
    if (App.droits.profil === 'visiteur') v.firstElementChild.insertAdjacentHTML('afterbegin', `<ul class="alerts"><li>Compte Windows « ${esc(App.droits.compte)} » absent de la liste des agents : consultation seulement. Bouton 🔑 pour le mode administrateur.</li></ul>`);
    v.onclick = e => {
      const t = e.target.closest('[data-go]'); if (!t) return;
      e.preventDefault();
      if (t.dataset.go === 'aide') return App.aide('index');
      App.go(t.dataset.go, t.dataset.p ? JSON.parse(t.dataset.p) : {});
    };
  }
});
