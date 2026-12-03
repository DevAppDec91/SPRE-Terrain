/* Coquille de l'application : navigation, barre d'état (WiFi / base), opérateur, rafraîchissement */
'use strict';
const App = {
  routes: {}, stack: [], cur: null, config: {}, status: { db: {}, wifi: {} }, modalOpen: 0, dirty: false,

  route(name, def) { this.routes[name] = def; },

  async start() {
    const s = await api.status();
    this.config = s.config; this.status.db = s.db; this.status.wifi = s.wifi; this.version = s.version; this.dataDir = s.dataDir;
    window.VKBD_ENABLED = this.config.vkbd !== false;
    await Ref.load();
    this.fillOperators();
    $('#b-home').onclick = () => this.home();
    $('#b-back').onclick = () => this.back();
    $('#b-quit').onclick = async () => {
      const d = this.status.db || {};
      const msg = d.pending ? (d.reachable ? "Quitter l'application ? Les modifications en attente vont être envoyées sur la base réseau avant la fermeture."
        : "Quitter l'application ? Des modifications ne sont pas encore envoyées sur la base réseau (réseau inaccessible) : elles restent sur cette tablette et seront envoyées au prochain lancement avec le réseau.")
        : "Quitter l'application ?";
      if (await UI.confirm(msg, { ok: 'Quitter', title: 'Quitter SPRE Terrain' })) api.quit();
    };
    $('#st-wifi').onclick = () => this.go('config', { tab: 'wifi' });
    $('#st-db').onclick = () => this.go('config', { tab: 'base' });
    $('#op-sel').onchange = async e => { this.config = await api.setConfig({ operateur: e.target.value }); UI.toast('Opérateur : ' + (this.operatorName() || 'aucun')); };
    api.on('status', p => { Object.assign(this.status, p); this.paintStatus(); if (this.cur && this.routes[this.cur.name].onStatus) this.routes[this.cur.name].onStatus(this.status); });
    api.on('data-changed', () => this.onDataChanged());
    api.on('maj-progress', p => { if (this._majProgress) this._majProgress(p); });
    api.on('maj-dispo', r => { this.majDispo = r.dispo.version; UI.toast(`Mise à jour ${r.dispo.version} disponible : Configuration → Mise à jour.`, '', 8000); if (this.cur && this.cur.name === 'home') this.render(); });
    this.paintStatus();
    this.go('home');
  },

  operatorName() { return Ref.agentNom(Ref.agentOf(this.config.operateur)); },
  fillOperators() {
    const sel = $('#op-sel');
    const act = Ref.agents.filter(a => a.actif !== 0 && a.actif !== false);
    sel.innerHTML = `<option value="">👤 Opérateur…</option>` + act.map(a => `<option value="${a.id}">👤 ${esc(Ref.agentNom(a))}</option>`).join('');
    sel.value = this.config.operateur || '';
  },

  async onDataChanged() {
    await Ref.load(); this.fillOperators();
    if (this.modalOpen > 0 || this.dirty) { UI.toast('Données mises à jour depuis le réseau.'); return; }
    if (this.cur && this.routes[this.cur.name].live !== false) this.render();
    UI.toast('Données mises à jour depuis le réseau.');
  },

  go(name, params = {}, { replace = false } = {}) {
    if (!this.routes[name]) { UI.toast('Module introuvable : ' + name, 'bad'); return; }
    if (this.cur && !replace) this.stack.push(this.cur);
    if (window.VKBD) VKBD.hide();
    this.cur = { name, params };
    this.dirty = false;
    this.render();
  },
  back() { if (!this.stack.length) return this.home(); if (window.VKBD) VKBD.hide(); this.cur = this.stack.pop(); this.dirty = false; this.render(); },
  home() { this.stack = []; this.cur = null; this.go('home'); },

  async render() {
    const r = this.routes[this.cur.name], main = $('#view');
    main.className = r.full ? 'full' : '';
    main.scrollTop = 0;
    // conteneur neuf à chaque affichage : aucun écouteur ne survit d'une page à l'autre
    main.innerHTML = ''; const v = document.createElement('div'); v.className = 'view-in'; main.appendChild(v);
    const title = typeof r.title === 'function' ? r.title(this.cur.params) : r.title;
    $('#t-title').innerHTML = `<span class="logo-dot"></span>${esc(title || 'SPRE Terrain')}`;
    $('#t-sub').textContent = r.sub || (this.cur.name === 'home' ? `Radioprotection · surveillance des émissaires · v${this.version}` : 'SPRE Terrain');
    $('#b-back').hidden = this.cur.name === 'home';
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
    cd.title = (d.error || '') + (d.lastSync ? '\nDernière synchro : ' + UI.dateTime(d.lastSync) : '');
  }
};
