/* Coquille de l'application : navigation, barre d'état (WiFi / base), opérateur, rafraîchissement */
'use strict';
const App = {
  routes: {}, stack: [], cur: null, config: {}, status: { db: {}, wifi: {} }, modalOpen: 0, dirty: false,

  route(name, def) { this.routes[name] = def; },

  /* Aide contextuelle : page du fichier d'aide correspondant à l'écran affiché */
  pageAide() {
    const c = this.cur || { name: 'home', params: {} }, t = (c.params || {}).tab;
    const P = { home: 'accueil', ambiance: 'ambiance', suivi: 'suivi', planning: 'planning', plans: 'plans', requalifs: 'requalif', zonage: 'zonage', strategie: 'strategie', outils: 'outils',
      agents: 'referentiel', installations: 'referentiel', groupes: 'referentiel', types: 'referentiel' };
    if (c.name === 'config') return { base: 'synchro', wifi: 'wifi', maj: 'maj', histo: 'tracabilite', agents: 'droits', visibilite: 'droits', materiel: 'ambiance', preleveurs: 'referentiel', groupes: 'referentiel', types: 'referentiel' }[t] || 'configuration';
    return P[c.name] || 'index';
  },
  async aide(page) {
    page = page || this.pageAide();
    let r = { chm: false };
    try { r = await api.aide(page); } catch (e) {}
    if (r.chm) return;
    // hors Windows ou fichier .chm absent : mêmes pages affichées dans l'application
    const m = UI.modal({ title: 'Aide de SPRE Terrain', wide: true, body: `<iframe src="app://aide/${page}.html" style="width:100%;height:72vh;border:0;background:#fff"></iframe>`,
      buttons: [{ label: 'Sommaire', onClick: () => { m.el.querySelector('iframe').src = 'app://aide/index.html'; return false; } }, '|', { label: 'Fermer', cls: 'pri' }] });
  },

  async start() {
    const s = await api.status();
    this.config = s.config; this.status.db = s.db; this.status.wifi = s.wifi; this.version = s.version; this.dataDir = s.dataDir;
    window.VKBD_ENABLED = this.config.vkbd !== false;
    await Ref.load();
    this.majDroits(await api.droits());
    $('#b-home').onclick = () => this.home();
    $('#b-back').onclick = () => this.back();
    $('#b-quit').onclick = async () => {
      const d = this.status.db || {};
      const msg = d.pending ? (d.reachable ? "Quitter l'application ? Les modifications en attente vont être envoyées sur la base réseau avant la fermeture."
        : "Quitter l'application ? Des modifications ne sont pas encore envoyées sur la base réseau (réseau inaccessible) : elles restent sur cette tablette et seront envoyées au prochain lancement avec le réseau.")
        : "Quitter l'application ?";
      if (await UI.confirm(msg, { ok: 'Quitter', title: 'Quitter SPRE Terrain' })) api.quit();
    };
    $('#b-aide').onclick = () => this.aide();
    document.addEventListener('keydown', e => { if (e.key === 'F1') { e.preventDefault(); this.aide(); } });
    // pastilles d'état : réglages pour l'administrateur, simple information pour les autres profils
    const etat = (el, tab, titre) => () => this.niveau('config') ? this.go('config', { tab }) : UI.info(titre, `<p>${esc($(el).title || $(el).textContent)}</p>`);
    $('#st-wifi').onclick = etat('#st-wifi', 'wifi', 'WiFi');
    $('#st-db').onclick = etat('#st-db', 'base', 'Base de données');
    $('#b-ident').onclick = () => this.infoIdentite();
    $('#b-admin').onclick = () => this.basculerAdmin();
    api.on('droits', d => this.majDroits(d));
    // une écriture refusée par le processus principal (droits) : message clair plutôt qu'une erreur silencieuse
    window.addEventListener('unhandledrejection', e => { const m = UI.errMsg(e.reason); if (m) { e.preventDefault(); UI.toast(/Droits insuffisants/.test(m) ? m : 'Erreur : ' + m, 'bad', 6000); console.warn(e.reason); } });
    // pages en consultation seule : boutons de modification masqués, y compris dans les fenêtres ouvertes ensuite
    new MutationObserver(() => this.lectureSeule()).observe(document.body, { childList: true, subtree: true });
    // toute saisie dans la page en cours la protège d'un rafraîchissement par la synchronisation
    const view = $('#view');
    view.addEventListener('input', () => { this.dirty = true; });
    view.addEventListener('click', e => { if (e.target.closest('.chips .c, .seg button, input[type=checkbox]')) this.dirty = true; });
    api.on('status', p => { Object.assign(this.status, p); this.paintStatus(); if (this.cur && this.routes[this.cur.name].onStatus) this.routes[this.cur.name].onStatus(this.status); });
    api.on('data-changed', () => this.onDataChanged());
    api.on('maj-progress', p => { if (this._majProgress) this._majProgress(p); });
    api.on('maj-dispo', r => { this.majDispo = r.dispo.version; UI.toast(`Mise à jour ${r.dispo.version} disponible : Configuration → Mise à jour.`, '', 8000); if (this.cur && this.cur.name === 'home') this.render(); });
    this.paintStatus();
    this.go('home');
    api.pret();   // marqueur « démarrage réussi » (contrôle après une mise à jour)
  },

  /* ---------- Identité (compte Windows) et droits ---------- */
  droits: { profil: 'visiteur', visibilite: Droits.visibilite(), compte: '' },
  operatorName() { const a = this.droits.agent; return a ? Ref.agentNom(a) : ''; },
  operatorId() { return (this.droits.agent || {}).id || ''; },
  async fillOperators() { try { this.majDroits(await api.droits()); } catch (e) {} },
  ongletDe(name) { return Droits.ROUTES[name] || null; },
  niveau(name, params) { const o = this.ongletDe(name, params); return o ? Droits.niveau(this.droits.visibilite, this.droits.profil, o) : 2; },
  peut(onglet) { return Droits.niveau(this.droits.visibilite, this.droits.profil, onglet) >= 2; },
  /* élément d'un onglet visible pour le profil (table de visibilité) ; ex. App.voit('outils', 'rca') */
  voit(onglet, el) { return Droits.visible(this.droits.visibilite, this.droits.profil, el ? onglet + '.' + el : onglet); },
  majDroits(d, force) {
    const avant = JSON.stringify([this.droits.profil, this.droits.visibilite]);
    this.droits = d;
    const b = $('#b-ident'), nom = this.operatorName();
    b.textContent = d.admin ? '🔑 ' + (nom || 'Administrateur') : nom ? '👤 ' + nom : '👁 Consultation';
    b.className = 'op-sel' + (d.admin ? ' admin' : d.profil === 'visiteur' ? ' visiteur' : '');
    $('#b-admin').classList.toggle('on', !!d.admin);
    $('#b-admin').title = d.admin ? 'Quitter le mode administrateur' : 'Mode administrateur';
    if (this.cur && (force || (avant !== JSON.stringify([d.profil, d.visibilite]) && !this.dirty && !this.modalOpen))) {
      if (this.niveau(this.cur.name, this.cur.params) === 0) this.home(); else this.render();
    }
  },
  lectureSeule() {
    if (!this.cur || this._ro_en_cours) return;
    // éléments masqués par la table de visibilité (onglet affiché)
    const og = this.ongletDe(this.cur.name);
    if (og) for (const sel of Droits.masques(this.droits.visibilite, this.droits.profil, og)) $$(sel, $('#view')).forEach(e => { if (e.style.display !== 'none') { e.style.display = 'none'; e.dataset.visMasque = 1; } });
    const ro = this.niveau(this.cur.name, this.cur.params) === 1;
    document.body.classList.toggle('ro', ro);
    if (!ro) return;
    this._ro_en_cours = true;
    const RE = /^\s*(＋|\+|Enregistrer|Supprimer|Importer|Modifier|Dupliquer|Valider|Déverrouiller|Générer|Envoyer|Nouvelle|Nouveau|Ajouter|Retirer|Créer|Restaurer|Corriger|Effacer|Remplacer|Changer|Définir|Paramètres)/i;
    $$('#view button, .modal-bg:not([data-ro-ok]) button').forEach(b => { if (!b.dataset.roOk && RE.test(b.textContent) && !b.hidden) { b.hidden = true; b.dataset.roMasque = 1; } });
    $$('.modal-bg:not([data-ro-ok]) .form input, .modal-bg:not([data-ro-ok]) .form select, .modal-bg:not([data-ro-ok]) .form textarea').forEach(i => { if (!i.dataset.roOk) { i.readOnly = true; if (i.tagName !== 'INPUT' || /checkbox|radio/.test(i.type)) i.disabled = true; } });
    this._ro_en_cours = false;
  },
  infoIdentite() {
    const d = this.droits, P = Droits.PROFILS.find(p => p.id === d.profil) || {};
    const lignes = Droits.ONGLETS.map(o => { const n = Droits.niveau(d.visibilite, d.profil, o.id); return `<tr><td>${esc(o.lib)}</td><td class="${n === 2 ? 'ok' : n ? '' : 'muted'}">${Droits.NIVEAUX[n]}</td></tr>`; }).join('');
    UI.info('Opérateur et droits', `<p>Compte Windows : <b>${esc(d.compte || '?')}</b><br>Agent : <b>${esc(this.operatorName() || 'aucun (compte absent de la liste des agents)')}</b><br>Profil : <b>${esc(P.nom || d.profil)}</b>${d.admin ? ` jusqu'à ${new Date(d.adminJusqua).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })} (prolongé à chaque modification)` : ''}</p>
      ${d.profil === 'visiteur' ? `<p class="muted">Pour saisir des données, un administrateur doit renseigner l'identifiant Windows « ${esc(d.compte)} » dans la fiche de l'agent (Configuration → Agents et droits).</p>` : ''}
      <table class="tbl"><thead><tr><th>Onglet</th><th>Accès</th></tr></thead><tbody>${lignes}</tbody></table>`);
  },
  rafraichirDroits() { setTimeout(async () => this.majDroits(await api.droits(), true), 60); },
  async basculerAdmin() {
    const d = this.droits;
    if (d.admin) { if (await UI.confirm('Quitter le mode administrateur ?', { ok: 'Quitter le mode admin' })) { await api.adminDeconnexion(); UI.toast('Mode administrateur fermé.'); this.rafraichirDroits(); } return; }
    if (!d.adminDefini) {
      const md = UI.modal({ title: 'Définir le mot de passe administrateur', body: `<p class="muted" style="margin-top:0">Aucun mot de passe administrateur n'existe encore. Celui-ci sera partagé par toutes les tablettes (base réseau). Au moins 6 caractères.</p>
        <div class="form"><div class="fld"><label for="ad-a">Mot de passe</label><input id="ad-a" type="password" autocomplete="off"></div><div class="fld"><label for="ad-b">Confirmation</label><input id="ad-b" type="password" autocomplete="off"></div></div>`,
        buttons: ['|', { label: 'Annuler' }, { label: 'Définir et ouvrir le mode admin', cls: 'pri', onClick: async mm => {
          const x = $('#ad-a', mm.body).value, y = $('#ad-b', mm.body).value;
          if (x.length < 6) { UI.toast('Au moins 6 caractères.', 'bad'); return false; }
          if (x !== y) { UI.toast('Les deux saisies diffèrent.', 'bad'); return false; }
          try { await api.adminDefinir(x); UI.toast('Mot de passe défini : mode administrateur ouvert.', 'ok'); this.rafraichirDroits(); } catch (e) { UI.toast(UI.errMsg(e), 'bad'); return false; }
        } }] });
      md.el.dataset.roOk = 1;
      return;
    }
    const ma = UI.modal({ title: 'Mode administrateur', body: `<p class="muted" style="margin-top:0">Toutes les modifications sont possibles, quel que soit le profil. Le mode se ferme après 30 minutes sans modification.</p>
      <div class="form"><div class="fld"><label for="ad-m">Mot de passe administrateur</label><input id="ad-m" type="password" autocomplete="off"></div></div>`,
      buttons: ['|', { label: 'Annuler' }, { label: 'Ouvrir', cls: 'pri', onClick: async mm => {
        try { if (!await api.adminConnexion($('#ad-m', mm.body).value)) { UI.toast('Mot de passe incorrect.', 'bad'); return false; } UI.toast('Mode administrateur ouvert.', 'ok'); this.rafraichirDroits(); }
        catch (e) { UI.toast(UI.errMsg(e), 'bad'); return false; }
      } }] });
    ma.el.dataset.roOk = 1;
  },

  async onDataChanged() {
    await Ref.load(); this.fillOperators();
    if (this.modalOpen > 0 || this.dirty) { UI.toast('Données mises à jour depuis le réseau.'); return; }
    if (this.cur && this.routes[this.cur.name].live !== false) this.render();
    UI.toast('Données mises à jour depuis le réseau.');
  },

  go(name, params = {}, { replace = false } = {}) {
    if (!this.routes[name]) { UI.toast('Module introuvable : ' + name, 'bad'); return; }
    if (this.niveau(name, params) === 0) { UI.toast("Accès non autorisé pour votre profil (bouton 👤 pour le détail, 🔑 pour le mode administrateur).", 'bad', 5000); return; }
    if (this.cur && !replace) this.stack.push(this.cur);
    if (window.VKBD) VKBD.hide();
    this.cur = { name, params };
    this.dirty = false;
    this.render();
  },
  back() { if (!this.stack.length) return this.home(); if (window.VKBD) VKBD.hide(); this.cur = this.stack.pop(); this.dirty = false; this.render(); },
  home() { this.stack = []; this.cur = null; this.go('home'); },

  /* minuterie et action de sortie propres à la page affichée (ex. enregistrement automatique) : arrêtées / exécutée au changement de page */
  pageTimer(fn, ms) { clearInterval(this._pageTimer); this._pageTimer = setInterval(fn, ms); },
  avantQuitter(fn) { this._avantQuitter = fn; },
  async render() {
    clearInterval(this._pageTimer); this._pageTimer = null;
    if (this._avantQuitter) { const f = this._avantQuitter; this._avantQuitter = null; try { await f(); } catch (e) { console.error(e); } }
    const r = this.routes[this.cur.name], main = $('#view');
    main.className = r.full ? 'full' : '';
    this.dirty = false;
    main.scrollTop = 0;
    // conteneur neuf à chaque affichage : aucun écouteur ne survit d'une page à l'autre
    main.innerHTML = ''; const v = document.createElement('div'); v.className = 'view-in'; main.appendChild(v);
    const title = typeof r.title === 'function' ? r.title(this.cur.params) : r.title;
    $('#t-title').innerHTML = `<span class="logo-dot"></span>${esc(title || 'SPRE Terrain')}`;
    $('#t-sub').textContent = r.sub || (this.cur.name === 'home' ? `Radioprotection · surveillance des émissaires · v${this.version}` : 'SPRE Terrain');
    $('#b-back').hidden = this.cur.name === 'home';
    if (this.niveau(this.cur.name, this.cur.params) === 1) { const bn = document.createElement('div'); bn.className = 'ro-bandeau'; bn.textContent = '👁 Consultation seule : votre profil ne permet pas de modifier cet onglet.'; main.insertBefore(bn, v); }
    try { await r.render(v, this.cur.params || {}); }
    catch (e) { console.error(e); v.innerHTML = `<div class="wrap"><ul class="alerts"><li class="bad">Erreur d'affichage : ${esc(e.message)}</li></ul></div>`; }
  },
  setParams(p) { if (this.cur) Object.assign(this.cur.params, p); },

  paintStatus() {
    const w = this.status.wifi || {}, d = this.status.db || {};
    const cw = $('#st-wifi');
    cw.className = 'chip-st ' + (!w.supported ? '' : w.onTarget ? 'ok' : w.connected ? 'warn' : 'bad');
    $('.txt', cw).textContent = !w.supported ? 'WiFi (n/d)' : w.connected ? `${w.ssid || 'WiFi'}${w.signal ? ' · ' + w.signal + ' %' : ''}` : 'Hors WiFi';
    cw.title = w.message || '';
    const cd = $('#st-db');
    const net = d.mode === 'reseau';
    cd.className = 'chip-st ' + (d.syncing ? 'syncing ' : '') + (!d.netPath ? 'warn' : net ? (d.pending ? 'warn' : 'ok') : 'bad');
    $('.txt', cd).textContent = !d.netPath ? 'Base locale' : net ? (d.pending ? 'Réseau · envoi…' : 'Réseau') : `Local${d.pending ? ' · modifs en attente' : ''}`;
    cd.title = (d.error || '') + (d.lastSync ? '\nDernière synchro : ' + UI.dateTime(d.lastSync) : '') + (d.horloge ? '\n' + d.horloge : '');
    if (d.horloge && !this._horlogeVue) { this._horlogeVue = true; UI.toast(d.horloge, 'bad', 10000); }
    if (d.conflits && d.conflits !== this._conflitsVus) { this._conflitsVus = d.conflits; UI.toast(`${d.conflits} conflit(s) de synchronisation : versions écartées conservées (Configuration → Historique).`, 'bad', 8000); }
  }
};
