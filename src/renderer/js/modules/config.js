/* Configuration : base réseau (emplacement, test, synchro), WiFi, interface, journal */
'use strict';
App.route('config', {
  title: 'Configuration', live: false,
  async render(v, p) {
    // onglet réservé à l'administrateur (profil Administrateur ou mode administrateur)
    const tabs = [['inst', 'Installations & émissaires'], ['agents', 'Agents et droits'], ['visibilite', 'Visibilité'], ['groupes', "Groupes d'installations"], ['materiel', 'Matériel de mesure'], ['preleveurs', 'Barboteurs et PIAFF'],
      ['types', 'Types de surveillance'], ['base', 'Base de données'], ['wifi', 'WiFi'], ['ui', 'Interface'], ['maj', 'Mise à jour'], ['histo', 'Historique'], ['poste', 'Poste & journal']];
    const tab = tabs.some(([k]) => k === p.tab) ? p.tab : tabs[0][0];
    if (tab !== p.tab) App.setParams({ tab });
    v.innerHTML = `<div class="wrap"><div class="tabs">${tabs.map(([k, l]) => `<button data-t="${k}" class="${k === tab ? 'on' : ''}">${l}</button>`).join('')}</div><div id="pane"></div></div>`;
    $$('.tabs button', v).forEach(b => b.onclick = () => { App.setParams({ tab: b.dataset.t }); App.render(); });
    const pane = $('#pane', v);
    const cfg = await api.getConfig();
    if (tab === 'inst') {
      pane.innerHTML = `<p class="muted" style="margin-top:0">Installations, émissaires (nom / repère, classement EIP/AIP, moyens de surveillance PIAFF, barboteurs… avec pour chacun la coche « Remplir la fiche de suivi ») et balises (coefficient, EIP/AIP, moyens de surveillance facultatifs). Touchez une installation pour ouvrir ses onglets Émissaires, Balises et Plans.</p><div id="cfg-sub"></div>`;
      pane.insertAdjacentHTML('afterbegin', `<div class="card"><h3>Configuration par fichier Excel</h3><p class="muted" style="margin-top:0">Modèle avec les feuilles Installations, Émissaires, Balises, Moyens de surveillance, Agents et Groupes (listes déroulantes, exemples). Un aperçu est affiché avant tout enregistrement ; une cellule vide ne modifie pas la valeur existante.</p>
        <div class="bar" style="margin:0"><button class="btn" id="cx-mod">📄 Télécharger le modèle Excel</button><button class="btn pri" id="cx-imp">Importer la configuration (Excel)</button><button class="btn" id="cx-exp">Exporter la configuration actuelle</button></div></div>`);
      $('#cx-mod', pane).onclick = async () => { const f = await api.saveModele('Modele_configuration_SPRE_Terrain.xlsx'); if (f) UI.toast('Modèle enregistré.', 'ok'); };
      $('#cx-imp', pane).onclick = importConfig;
      $('#cx-exp', pane).onclick = () => api.writeExcel('Configuration_SPRE_Terrain_' + UI.today() + '.xlsx', ConfImport.exporter(refData()).map(sh => ({ name: sh.name, rows: sh.rows, cols: sh.rows[0].map(h => Math.max(12, Math.min(40, String(h).length + 2))) })));
      return App.routes.installations.render($('#cfg-sub', pane), {});
    }
    if (tab === 'types' || tab === 'groupes') { pane.innerHTML = '<div id="cfg-sub"></div>'; return App.routes[tab].render($('#cfg-sub', pane), {}); }
    ({ base: cfgBase, wifi: cfgWifi, ui: cfgUi, maj: cfgMaj, histo: cfgHisto, poste: cfgPoste, materiel: cfgMateriel, preleveurs: cfgPreleveurs, agents: cfgAgents, visibilite: cfgVisibilite })[tab](pane, cfg);
  },
  onStatus() { const f = App._cfgPaint; if (f) f(); }
});

function cfgBase(pane, cfg) {
  pane.innerHTML = `
    <div class="card"><h3>Emplacement de la base réseau</h3>
      <p class="muted" style="margin-top:0">Fichier SQLite partagé sur le réseau (ex. <code>\\\\serveur\\partage\\SPRE\\spre_terrain.sqlite</code>). La tablette travaille toujours sur sa base locale et la synchronise avec ce fichier dès que le réseau est accessible ; hors réseau, elle bascule automatiquement en mode local et envoie ses modifications à la reconnexion.</p>
      <div class="form"><div class="fld wide"><label for="c-net">Fichier de la base réseau</label><div class="inrow"><input id="c-net" type="text" value="${esc(cfg.netDbPath || '')}" placeholder="\\\\serveur\\partage\\SPRE\\spre_terrain.sqlite"><button class="btn" id="c-browse">Choisir le dossier…</button></div></div>
      <div class="fld"><label for="c-int">Synchronisation périodique (s)</label><input id="c-int" type="text" inputmode="numeric" data-kb="num" value="${esc(cfg.syncIntervalSec)}"></div></div>
      <div class="bar" style="margin-top:14px"><button class="btn" id="c-test">Tester l'emplacement</button><span id="c-tres"></span><span class="sp"></span><button class="btn pri" id="c-save">Enregistrer</button></div>
    </div>
    <div class="card"><h3>État</h3><div class="kv" id="c-st"></div>
      <div class="bar" style="margin-top:14px"><button class="btn pri" id="c-sync">Synchroniser maintenant</button><button class="btn" id="c-chk">Vérifier le réseau</button><span class="sp"></span>
      <button class="btn" id="c-exp">Copie de la base locale…</button><button class="btn" id="c-imp">Fusionner une base…</button></div></div>`;
  const paint = () => {
    const d = App.status.db || {};
    $('#c-st', pane).innerHTML = [
      ['Mode', d.mode === 'reseau' ? '<span class="badge b-ok">Réseau</span>' : '<span class="badge b-warn">Local</span>'],
      ['Base réseau', d.netPath ? esc(d.netPath) : '<span class="muted">non configurée</span>'],
      ['Accessible', d.netPath ? UI.yn(!!d.reachable) : '—'],
      ['Dernière synchronisation', UI.dateTime(d.lastSync)],
      ['Modifications locales en attente', d.pending ? '<span class="badge b-warn">Oui</span>' : '<span class="badge b-ok">Non</span>'],
      ['Synchronisation en cours', d.syncing ? 'Oui' : 'Non'],
      ['Message', esc(d.error || '—')],
      ['Horloge', d.horloge ? `<span class="badge b-bad">${esc(d.horloge)}</span>` : '<span class="badge b-ok">cohérente avec le serveur</span>'],
      ['Conflits depuis le démarrage', d.conflits ? `<span class="badge b-warn">${d.conflits}</span> (voir l'onglet Historique)` : '0']
    ].map(([k, x]) => `<span>${k}</span><span>${x}</span>`).join('');
  };
  App._cfgPaint = paint; paint();
  $('#c-browse', pane).onclick = async () => { const d = await api.openDir({ title: 'Dossier réseau de la base' }); if (d) $('#c-net', pane).value = d.replace(/[\\/]+$/, '') + (d.includes('/') && !d.includes('\\') ? '/' : '\\') + 'spre_terrain.sqlite'; };
  $('#c-test', pane).onclick = async () => {
    const r = await api.netTest($('#c-net', pane).value.trim());
    $('#c-tres', pane).innerHTML = !r.ok ? '<span class="badge b-bad">Dossier inaccessible</span>' : !r.writable ? '<span class="badge b-warn">Accessible en lecture seule</span>'
      : `<span class="badge b-ok">OK (${r.ms} ms) · ${r.exists ? 'base existante' : 'la base sera créée'}</span>`;
  };
  $('#c-save', pane).onclick = async () => {
    const netDbPath = $('#c-net', pane).value.trim();
    if (netDbPath && !/\.(sqlite|db)$/i.test(netDbPath)) return UI.toast('Indique le chemin complet du fichier (…\\spre_terrain.sqlite).', 'bad');
    App.config = await api.setConfig({ netDbPath, syncIntervalSec: Math.max(15, Calc.num($('#c-int', pane).value) || 60) });
    UI.toast('Configuration enregistrée.', 'ok');
  };
  $('#c-sync', pane).onclick = async () => { const r = await api.syncNow(); UI.toast(r.ok ? `Synchronisé : ${r.recues} reçue(s), ${r.envoyees} envoyée(s).` : r.msg, r.ok ? 'ok' : 'bad'); };
  $('#c-chk', pane).onclick = () => api.netCheck();
  $('#c-exp', pane).onclick = async () => { const f = await api.exportDb(); if (f) UI.toast('Copie enregistrée.', 'ok'); };
  $('#c-imp', pane).onclick = async () => { const r = await api.importDb(); if (r) { UI.toast(`Fusion : ${r.toA} ligne(s) reçue(s).`, 'ok'); await Ref.load(); } };
}

function cfgWifi(pane, cfg) {
  pane.innerHTML = `
    <div class="card"><h3>Réseau WiFi</h3>
      <div class="form"><div class="fld"><label for="w-ssid">Réseau cible (SSID)</label><input id="w-ssid" type="text" value="${esc(cfg.wifiSsid || 'maxwell-ng')}"></div>
      <div class="fld"><span class="lbl">&nbsp;</span><label class="chk"><input type="checkbox" id="w-auto" ${cfg.wifiAuto ? 'checked' : ''}> Reconnexion automatique en cas de perte</label></div></div>
      <p class="small muted">La connexion utilise le profil WiFi enregistré dans Windows pour ce réseau (à créer une fois, avec le mot de passe ou le certificat fourni par l'informatique). L'état est vérifié toutes les 15 s ; si le réseau cible est visible et la tablette déconnectée, une reconnexion est lancée.</p>
      <div class="bar"><span class="sp"></span><button class="btn pri" id="w-save">Enregistrer</button></div></div>
    <div class="card"><h3>État</h3><div class="kv" id="w-st"></div>
      <div class="bar" style="margin-top:14px"><button class="btn" id="w-scan">Rechercher les réseaux</button><button class="btn pri" id="w-conn">Se connecter maintenant</button></div>
      <div id="w-lists" style="margin-top:10px"></div></div>`;
  const paint = () => {
    const w = App.status.wifi || {};
    $('#w-st', pane).insertAdjacentHTML && ($('#w-loc', pane) || $('#w-st', pane).insertAdjacentHTML('beforebegin', '<div id="w-loc"></div>'));
    $('#w-loc', pane).innerHTML = w.localisation ? `<ul class="alerts"><li class="bad">Windows refuse de donner l'état du WiFi : la <b>localisation</b> est désactivée (exigence de Windows 11 24H2 pour les commandes netsh). Activez « Services de localisation » et « Autoriser les applications de bureau à accéder à votre position ». <button class="btn sm" id="w-loc-b">Ouvrir les paramètres</button></li></ul>` : '';
    const lb = $('#w-loc-b', pane); if (lb) lb.onclick = () => api.wifiLocalisation();
    $('#w-st', pane).innerHTML = [
      ['Gestion WiFi', w.supported ? 'Windows (netsh)' : '<span class="badge b-mut">Indisponible sur ce système</span>'],
      ['Connecté', UI.yn(!!w.connected)], ['Réseau actuel', esc(w.ssid || '—')], ['Signal', w.signal ? w.signal + ' %' : '—'],
      ['Sur le réseau cible', UI.yn(!!w.onTarget)], ['Interface', esc(w.iface || '—')], ['Message', esc(w.message || '—')]
    ].map(([k, x]) => `<span>${k}</span><span>${x}</span>`).join('');
    $('#w-lists', pane).innerHTML = `<div class="form"><div class="fld"><span class="lbl">Réseaux visibles</span><div class="chips">${(w.visible || []).map(s => `<button class="c ${s === w.target ? 'on' : ''}" data-ssid="${esc(s)}">${esc(s)}</button>`).join('') || '<span class="muted small">—</span>'}</div></div>
      <div class="fld"><span class="lbl">Profils enregistrés dans Windows</span><div class="chips">${(w.profiles || []).map(s => `<span class="tag">${esc(s)}</span>`).join('') || '<span class="muted small">—</span>'}</div></div></div>`;
    $$('[data-ssid]', pane).forEach(b => b.onclick = () => { $('#w-ssid', pane).value = b.dataset.ssid; });
  };
  App._cfgPaint = paint; paint();
  $('#w-save', pane).onclick = async () => { App.config = await api.setConfig({ wifiSsid: $('#w-ssid', pane).value.trim() || 'maxwell-ng', wifiAuto: $('#w-auto', pane).checked }); UI.toast('WiFi enregistré.', 'ok'); };
  $('#w-scan', pane).onclick = async () => { await api.wifiScan(); };
  $('#w-conn', pane).onclick = async () => { UI.toast('Connexion en cours…'); await api.wifiConnect($('#w-ssid', pane).value.trim() || 'maxwell-ng'); };
  api.wifiScan();
}

function cfgUi(pane, cfg) {
  pane.innerHTML = `<div class="card"><h3>Interface tactile</h3><div class="form">
      <div class="fld"><span class="lbl">&nbsp;</span><label class="chk"><input type="checkbox" id="u-kb" ${cfg.vkbd !== false ? 'checked' : ''}> Clavier virtuel automatique (chiffres, calendrier, lettres)</label></div>
      <div class="fld"><span class="lbl">&nbsp;</span><label class="chk"><input type="checkbox" id="u-fs" ${cfg.fullscreen ? 'checked' : ''}> Plein écran</label></div>
      <div class="fld"><label>Taille de l'affichage</label><div class="seg" id="u-zoom"><button data-z="auto" class="${cfg.zoom === 'auto' || cfg.zoom === undefined ? 'on' : ''}">Automatique</button>${[0.8, 0.9, 1, 1.1, 1.25, 1.4].map(z => `<button data-z="${z}" class="${+cfg.zoom === z ? 'on' : ''}">${Math.round(z * 100)} %</button>`).join('')}</div><span class="small muted">Automatique : l'affichage s'adapte à la taille de l'écran et de la fenêtre (rotation de la tablette comprise).</span></div>
    </div><div class="bar" style="margin-top:14px"><button class="btn" id="u-logo">Logo des PDF (PNG)…</button><span class="sp"></span><button class="btn pri" id="u-save">Enregistrer</button></div></div>
    <div class="card"><h3>Essai du clavier</h3><div class="form"><div class="fld"><label>Texte</label><input type="text"></div><div class="fld"><label>Nombre</label><input type="text" inputmode="decimal" data-kb="num"></div><div class="fld"><label>Date</label><input type="date"></div></div></div>`;
  $$('#u-zoom button', pane).forEach(b => b.onclick = () => $$('#u-zoom button', pane).forEach(x => x.classList.toggle('on', x === b)));
  $('#u-logo', pane).onclick = async () => { if (await api.setLogo()) UI.toast('Logo enregistré.', 'ok'); };
  $('#u-save', pane).onclick = async () => {
    const z = $('#u-zoom .on', pane);
    App.config = await api.setConfig({ vkbd: $('#u-kb', pane).checked, fullscreen: $('#u-fs', pane).checked, zoom: !z || z.dataset.z === 'auto' ? 'auto' : +z.dataset.z });
    window.VKBD_ENABLED = App.config.vkbd !== false; if (!window.VKBD_ENABLED && window.VKBD) VKBD.hide();
    UI.toast('Préférences enregistrées.', 'ok');
  };
}

async function cfgPoste(pane, cfg) {
  const s = await api.status();
  pane.innerHTML = `<div class="card"><h3>Poste</h3><div class="form"><div class="fld"><label for="p-name">Nom du poste</label><input id="p-name" type="text" value="${esc(cfg.deviceName || '')}"></div>
      <div class="fld"><label>Identifiant</label><input type="text" readonly data-kb="none" value="${esc(cfg.deviceId)}"></div></div>
      <div class="kv" style="margin-top:12px"><span>Version</span><span>${esc(s.version)}</span><span>Dossier des données</span><span>${esc(s.dataDir)}</span></div>
      <div class="bar" style="margin-top:14px"><button class="btn" id="p-dir">Ouvrir le dossier des données</button><button class="btn" id="p-lnk">Créer un raccourci sur le Bureau</button><span class="sp"></span><button class="btn danger" id="p-quit">Quitter l'application</button><button class="btn pri" id="p-save">Enregistrer</button></div></div>
    <div class="card"><h3>Journal</h3><div id="p-log" style="font:13px/1.5 Consolas,monospace;max-height:45vh;overflow:auto;background:var(--field);border-radius:10px;padding:10px">${s.log.slice().reverse().map(esc).join('<br>') || '—'}</div></div>`;
  $('#p-dir', pane).onclick = () => api.openDataDir();
  $('#p-lnk', pane).onclick = async () => { const r = await api.createShortcut(); UI.toast(r.ok ? 'Raccourci « SPRE Terrain » créé sur le Bureau.' : (r.msg || 'Création du raccourci impossible.'), r.ok ? 'ok' : 'bad'); };
  $('#p-quit', pane).onclick = async () => { if (await UI.confirm("Quitter l'application ? Les modifications en attente sont envoyées si le réseau est accessible.", { ok: 'Quitter' })) api.quit(); };
  $('#p-save', pane).onclick = async () => { App.config = await api.setConfig({ deviceName: $('#p-name', pane).value.trim() }); UI.toast('Enregistré.', 'ok'); };
  App._cfgPaint = null;
}

/* ---------- Import / export de la configuration (modèle Excel) ---------- */
function refData() { return { inst: Ref.inst, emis: Ref.emis, balises: Ref.balises, agents: Ref.agents, groupes: Ref.groupes, types: Ref.types }; }
async function importConfig() {
  const x = await lireExcel(); if (!x) return;
  await Ref.load();
  const r0 = ConfImport.plan(x.sheets, refData(), () => crypto.randomUUID());
  // installations absentes (ex. fichier PSAC importé tel quel) : proposer de les créer
  if (r0.manquantes.length && await UI.confirm(`${r0.manquantes.length} installation(s) citée(s) dans le fichier n'existent pas encore : ${r0.manquantes.slice(0, 25).map(esc).join(', ')}${r0.manquantes.length > 25 ? '…' : ''}.<br><br>Les créer pendant l'import ?`, { ok: 'Créer les installations', title: 'Installations manquantes' }))
    return importPlan(x, ConfImport.plan(x.sheets, refData(), () => crypto.randomUUID(), { creerInstallations: true }));
  return importPlan(x, r0);
}
function importPlan(x, r) {
  const LIB = { installations: 'Installations', groupes: "Groupes d'installations", emissaires: 'Émissaires', balises: 'Balises', moyens: 'Moyens de surveillance', agents: 'Agents' };
  const rows = Object.keys(LIB).filter(k => r.counts[k]).map(k => `<tr><td>${LIB[k]}</td><td class="n">${r.counts[k].crees}</td><td class="n">${r.counts[k].maj}</td></tr>`).join('');
  const nOps = r.ops.length;
  UI.modal({ title: 'Import de la configuration · ' + x.name, wide: true,
    body: `${rows ? `<div class="tbl-wrap" style="max-height:none"><table class="t"><thead><tr><th>Données</th><th class="n">Créations</th><th class="n">Mises à jour</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<div class="empty">Aucune ligne à importer.</div>'}
      ${r.errors.length ? `<h3 style="margin:16px 0 8px">${r.errors.length} ligne(s) en erreur (non importées)</h3><ul class="alerts">${r.errors.slice(0, 60).map(e => `<li class="bad">${esc(e)}</li>`).join('')}${r.errors.length > 60 ? `<li>… et ${r.errors.length - 60} autre(s)</li>` : ''}</ul>` : '<ul class="alerts" style="margin-top:12px"><li class="ok">Aucune erreur détectée.</li></ul>'}`,
    buttons: [{ label: 'Annuler' }, ...(nOps ? [{ label: r.errors.length ? 'Importer les lignes valides' : 'Importer', cls: 'pri', onClick: async () => {
      const byT = {}; r.ops.forEach(o => (byT[o.table] = byT[o.table] || []).push(o.obj));
      for (const t of ['installations', 'groupes', 'emissaires', 'balises', 'agents']) if (byT[t]) await api.saveMany(t, byT[t]);
      await Ref.load(); App.fillOperators(); UI.toast('Configuration importée.', 'ok'); App.render();
    } }] : [])] });
}

/* ---------- Mise à jour de l'application ---------- */
const mo = n => n ? (n / 1048576).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' Mo' : '—';
async function cfgMaj(pane, cfg) {
  const e = await api.majEtat();
  pane.innerHTML = `
    <div class="card"><h3>Version installée</h3><div class="kv">
      <span>SPRE Terrain</span><span>${esc(e.actuelle)}</span><span>Moteur Electron</span><span>${esc(e.electron)}</span>
      <span>Dossier du programme</span><span>${esc(e.dossierProgramme)}</span>
      <span>Installation automatique</span><span>${e.installable ? (e.ecriture ? '<span class="badge b-ok">possible</span>' : '<span class="badge b-bad">dossier du programme en lecture seule</span>') : '<span class="badge b-mut">uniquement dans l\'application Windows</span>'}</span>
      <span>Version précédente conservée</span><span>${e.precedente ? esc(e.precedente) : '—'}</span></div></div>
    <div class="card"><h3>Où chercher les mises à jour</h3><div class="form">
      <div class="fld"><label>Source</label><div class="seg" id="mj-src"><button data-v="github" class="${cfg.majSource !== 'dossier' ? 'on' : ''}">GitHub (Internet)</button><button data-v="dossier" class="${cfg.majSource === 'dossier' ? 'on' : ''}">Dossier réseau</button></div></div>
      <div class="fld wide" id="mj-dir-f"><label for="mj-dir">Dossier contenant les fichiers SPRE_Terrain-x.y.z-mise-a-jour.zip (et .sha256)</label><div class="inrow"><input id="mj-dir" type="text" value="${esc(cfg.majDossier || '')}" placeholder="\\\\serveur\\partage\\SPRE\\mises_a_jour"><button class="btn" id="mj-dir-b">Parcourir…</button></div></div>
      <div class="fld"><span class="lbl">&nbsp;</span><label class="chk"><input type="checkbox" id="mj-auto" ${cfg.majAuto !== false ? 'checked' : ''}> Rechercher automatiquement au démarrage</label></div></div>
      <div class="bar" style="margin-top:12px"><span class="muted small">GitHub : releases « SPRE Terrain » du dépôt DevAppDec91/SPRE-Terrain. Dossier réseau : utile si les tablettes n'ont pas accès à Internet.</span><span class="sp"></span><button class="btn" id="mj-save">Enregistrer</button></div></div>
    <div class="card"><h3>Rechercher et installer</h3>
      <div class="bar"><button class="btn pri" id="mj-chk">Rechercher une mise à jour</button><button class="btn" id="mj-file">Installer depuis un fichier zip…</button><span class="sp"></span>${e.precedente ? `<button class="btn danger" id="mj-back">Revenir à la version ${esc(e.precedente)}</button>` : ''}</div>
      <div id="mj-res"></div></div>`;
  const src = () => $('#mj-src .on', pane).dataset.v;
  const showDir = () => { $('#mj-dir-f', pane).style.display = src() === 'dossier' ? '' : 'none'; };
  $$('#mj-src button', pane).forEach(b => b.onclick = () => { $$('#mj-src button', pane).forEach(x => x.classList.toggle('on', x === b)); showDir(); });
  showDir();
  $('#mj-dir-b', pane).onclick = async () => { const d = await api.openDir({ title: 'Dossier des mises à jour' }); if (d) $('#mj-dir', pane).value = d; };
  const save = async () => { App.config = await api.setConfig({ majSource: src(), majDossier: $('#mj-dir', pane).value.trim(), majAuto: $('#mj-auto', pane).checked }); };
  $('#mj-save', pane).onclick = async () => { await save(); UI.toast('Réglages de mise à jour enregistrés.', 'ok'); };
  const res = $('#mj-res', pane);
  const pret = (r) => {
    res.innerHTML = `<ul class="alerts"><li class="ok">Version ${esc(r.version)} téléchargée et contrôlée${r.sha ? ' (empreinte SHA-256 vérifiée)' : ''}${r.plusRecente ? '' : ' — attention : elle n\'est pas plus récente que la version installée'}.</li></ul>
      <div class="bar"><span class="muted">L'application va se fermer, remplacer son code (app.asar ; le programme .exe et vos données ne changent pas) puis redémarrer. Les modifications en attente sont d'abord envoyées sur la base réseau.</span><span class="sp"></span><button class="btn pri" id="mj-go">Installer et redémarrer</button></div>`;
    $('#mj-go', res).onclick = async () => {
      if (!await UI.confirm(`Installer la version ${esc(r.version)} et redémarrer SPRE Terrain ?`, { ok: 'Installer et redémarrer' })) return;
      let x = await api.majInstaller();
      if (!x.ok && x.ancienne) { if (!await UI.confirm(`${esc(x.msg)}<br>Installer quand même cette version plus ancienne ? (retour en arrière volontaire)`, { ok: 'Installer la version ancienne', title: 'Version plus ancienne' })) return; x = await api.majInstaller(true); }
      if (!x.ok) UI.info('Installation impossible', `<p>${esc(x.msg)}</p>`); else res.innerHTML = '<ul class="alerts"><li>Installation en cours : l\'application redémarre…</li></ul>';
    };
  };
  const telecharger = async (info) => {
    res.innerHTML = `<div class="subcard"><b>Téléchargement de la version ${esc(info.version)}…</b><div style="height:14px;background:var(--line);border-radius:8px;margin-top:10px;overflow:hidden"><div id="mj-bar" style="height:100%;width:0;background:var(--accent)"></div></div><div class="small muted" id="mj-txt"></div></div>`;
    try { pret(await api.majTelecharger(info)); } catch (err) { res.innerHTML = `<ul class="alerts"><li class="bad">Échec : ${esc(String(err.message || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))}</li></ul>`; }
  };
  App._majProgress = p => { const b = $('#mj-bar', pane); if (!b) return; const pc = p.t ? Math.round(100 * p.d / p.t) : 0; b.style.width = pc + '%'; $('#mj-txt', pane).textContent = `${mo(p.d)} / ${mo(p.t)}`; };
  $('#mj-chk', pane).onclick = async () => {
    await save();
    res.innerHTML = '<div class="muted">Recherche…</div>';
    const r = await api.majCheck();
    if (r.erreur) { res.innerHTML = `<ul class="alerts"><li class="bad">Recherche impossible (${r.source === 'dossier' ? 'dossier réseau' : 'GitHub'}) : ${esc(r.erreur)}</li></ul>`; return; }
    if (!r.dispo) { res.innerHTML = '<ul class="alerts"><li>Aucun fichier de mise à jour trouvé.</li></ul>'; return; }
    if (!r.nouvelle) { res.innerHTML = `<ul class="alerts"><li class="ok">SPRE Terrain est à jour (version ${esc(r.actuelle)} ; dernière publiée : ${esc(r.dispo.version)}).</li></ul>`; return; }
    res.innerHTML = `<div class="subcard"><b style="font-size:17px">Version ${esc(r.dispo.version)} disponible</b> <span class="muted">(installée : ${esc(r.actuelle)}) · ${esc(r.dispo.nom)} · ${mo(r.dispo.taille)}${r.dispo.date ? ' · ' + UI.dateTime(r.dispo.date) : ''}</span>
      ${r.dispo.notes ? `<div class="small" style="white-space:pre-wrap;max-height:180px;overflow:auto;margin-top:8px">${esc(r.dispo.notes.replace(/[*#`]/g, '').trim())}</div>` : ''}
      <div class="bar" style="margin:10px 0 0"><span class="sp"></span><button class="btn pri" id="mj-dl">Télécharger et vérifier</button></div></div>`;
    $('#mj-dl', res).onclick = () => telecharger(r.dispo);
  };
  $('#mj-file', pane).onclick = async () => { try { const r = await api.majFichier(); if (r) pret(r); } catch (err) { res.innerHTML = `<ul class="alerts"><li class="bad">${esc(String(err.message || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))}</li></ul>`; } };
  const back = $('#mj-back', pane);
  if (back) back.onclick = async () => { if (!await UI.confirm(`Revenir à la version ${esc(e.precedente)} et redémarrer ?`, { ok: 'Revenir et redémarrer', danger: true })) return; const x = await api.majRetour(); if (!x.ok) UI.info('Retour impossible', `<p>${esc(x.msg)}</p>`); };
  App._cfgPaint = null;
}

/* ---------- Historique des modifications (traçabilité) ---------- */
async function cfgHisto(pane) {
  pane.innerHTML = `<div class="bar"><select id="h-t" data-kb="none" style="max-width:260px"><option value="">Toutes les données</option>${Object.entries(UI.LIB_TABLES).map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select>
    <select id="h-a" data-kb="none" style="max-width:220px"><option value="">Toutes les actions</option><option value="création">Créations</option><option value="modification">Modifications</option><option value="suppression">Suppressions</option><option value="conflit">Conflits de synchronisation</option></select>
    <input type="text" id="h-q" placeholder="Rechercher (opérateur, motif, valeur…)" style="max-width:320px"><span class="sp"></span><button class="btn" id="h-xl">Export Excel</button></div><div id="h-l"></div>`;
  let L = [];
  const load = async () => { L = await api.historique({ table: $('#h-t', pane).value || undefined, action: $('#h-a', pane).value || undefined, limite: 1500 }); paint(); };
  const paint = () => { const q = UI.norm($('#h-q', pane).value); $('#h-l', pane).innerHTML = UI.histoTable(L.filter(h => !q || UI.norm([h.auteur, h.motif, h.poste, JSON.stringify(h.avant), JSON.stringify(h.apres)].join(' ')).includes(q)).slice(0, 500)); };
  $('#h-t', pane).onchange = load; $('#h-a', pane).onchange = load; $('#h-q', pane).oninput = paint;
  $('#h-xl', pane).onclick = () => api.writeExcel('Historique_SPRE_Terrain_' + UI.today() + '.xlsx', [{ name: 'Historique', cols: [20, 14, 18, 22, 12, 40, 60, 60],
    rows: [['Date', 'Action', 'Données', 'Opérateur', 'Poste', 'Motif', 'Avant', 'Après'], ...L.map(h => [UI.dateTime(h.updated_at), h.action, UI.LIB_TABLES[h.table_nom] || h.table_nom, h.auteur || '', h.poste || '', h.motif || '', JSON.stringify(h.avant || {}), JSON.stringify(h.apres || {})])] }]);
  App._cfgPaint = null;
  load();
}

/* ---------- Matériel de mesure ---------- */
const RADIOELEMENTS = ['Co60', 'Cs137', 'Am241', 'Pu239', 'Sr90'];
async function cfgMateriel(pane) {
  const L = (await api.list('materiels')).sort((a, b) => String(a.type).localeCompare(String(b.type)) || String(a.designation).localeCompare(String(b.designation)));
  const auj = UI.today();
  pane.innerHTML = `<p class="muted" style="margin-top:0">Appareils utilisés pour les contrôles d'ambiance. Irradiation : limite de détection gamma. Contamination : limites de détection alpha et bêta, radioélément de référence. Un appareil dont la date de validité est dépassée est signalé dans les fiches.</p>
    <div class="bar"><input type="text" id="m-q" placeholder="Rechercher…" style="max-width:320px"><span class="sp"></span><button class="btn" id="m-exp" data-ro-ok="1">Exporter (Excel)</button><button class="btn" id="m-imp">Importer (Excel)</button><button class="btn pri" id="m-new">＋ Ajouter un appareil</button></div><div id="m-lst"></div>`;
  const paint = () => {
    const q = UI.norm($('#m-q', pane).value);
    const R = L.filter(m => !q || UI.norm([m.designation, m.numero_serie, m.type, m.ref_radioelement].join(' ')).includes(q));
    $('#m-lst', pane).innerHTML = UI.table([
      { l: 'Désignation', k: 'designation' }, { l: 'Type de mesure', f: m => m.type === 'irradiation' ? 'Irradiation' : m.type === 'contamination' ? 'Contamination' : '—' },
      { l: 'N° de série', k: 'numero_serie' },
      { l: 'Validité', f: m => m.date_validite ? (m.date_validite < auj ? `<span class="badge b-bad">${UI.date(m.date_validite)}</span>` : UI.date(m.date_validite)) : '—' },
      { l: 'LD γ (µSv/h)', n: 1, f: m => m.type === 'irradiation' ? esc(UI.fmt(m.ld_gamma, 3)) : '' },
      { l: 'LD α (Bq/cm²)', n: 1, f: m => m.type === 'contamination' ? esc(UI.fmt(m.ld_alpha, 3)) : '' },
      { l: 'LD β (Bq/cm²)', n: 1, f: m => m.type === 'contamination' ? esc(UI.fmt(m.ld_beta, 3)) : '' },
      { l: 'Référence', f: m => m.type === 'contamination' ? esc(m.ref_radioelement || '') : '' },
      { l: 'Actif', f: m => UI.yn(m.actif !== 0 && m.actif !== false) }
    ], R, { click: true, empty: L.length ? 'Aucun résultat.' : 'Aucun appareil : « ＋ Ajouter un appareil ».' });
    $$('#m-lst tr.click', pane).forEach(tr => tr.onclick = () => editMateriel(R[+tr.dataset.i]));
  };
  $('#m-q', pane).oninput = paint; $('#m-new', pane).onclick = () => editMateriel(null);
  $('#m-exp', pane).onclick = () => api.writeExcel('Materiel_de_mesure_' + UI.today() + '.xlsx', [{ name: 'Matériel de mesure', cols: MAT_COLS.map(c => c[2]), rows: [MAT_COLS.map(c => c[1]), ...L.map(m => [
    m.designation || '', m.type === 'contamination' ? 'Contamination' : 'Irradiation', m.numero_serie || '', m.date_validite || '', m.type === 'irradiation' ? m.ld_gamma ?? '' : '',
    m.type === 'contamination' ? m.ld_alpha ?? '' : '', m.type === 'contamination' ? m.ld_beta ?? '' : '', m.type === 'contamination' ? m.ref_radioelement || '' : '', m.commentaire || '', m.actif === 0 || m.actif === false ? 'Non' : 'Oui'])] }]);
  $('#m-imp', pane).onclick = () => importerMateriel(L);
  paint();
}
function editMateriel(row) {
  const isNew = !row; row = row ? Object.assign({}, row) : { type: 'irradiation', actif: true };
  if (row.actif === undefined || row.actif === null) row.actif = true;
  const F = [
    { k: 'designation', l: 'Désignation (modèle)', req: true }, { k: 'type', l: 'Type de mesure', t: 'seg', opts: [{ v: 'irradiation', l: 'Irradiation' }, { v: 'contamination', l: 'Contamination' }] },
    { k: 'numero_serie', l: 'Numéro de série', req: true }, { k: 'date_validite', l: 'Date de validité', t: 'date' },
    { k: 'ld_gamma', l: 'Limite de détection gamma (µSv/h)', t: 'num' },
    { k: 'ld_alpha', l: 'Limite de détection alpha (Bq/cm²)', t: 'num' }, { k: 'ld_beta', l: 'Limite de détection bêta (Bq/cm²)', t: 'num' },
    { k: 'ref_radioelement', l: 'Radioélément de référence', t: 'seg', opts: RADIOELEMENTS },
    { k: 'commentaire', l: 'Commentaire', t: 'textarea', rows: 2 }, { k: 'actif', l: 'Appareil en service', t: 'check' }
  ];
  const m = UI.modal({ title: isNew ? 'Nouvel appareil de mesure' : 'Appareil · ' + (row.designation || ''), wide: true, body: UI.form(F, row),
    buttons: [...(isNew ? [] : [{ label: 'Historique', onClick: () => { UI.historique('materiels', row.id, row.designation || ''); return false; } },
      { label: 'Retirer', cls: 'danger', onClick: async () => {
        const motif = await UI.motif("Retirer l'appareil", `${esc(row.designation || '')} n° ${esc(row.numero_serie || '')}. Les fiches existantes gardent la référence.`); if (motif === null) return false;
        await api.remove('materiels', row.id, { motif }); UI.toast('Appareil retiré.'); App.render(); } }]),
      '|', { label: 'Annuler' }, { label: 'Enregistrer', cls: 'pri', onClick: async mm => {
        const val = UI.read(mm.body, F);
        const err = F.find(f => f.req && !val[f.k]); if (err) { UI.toast('Champ obligatoire : ' + err.l, 'bad'); return false; }
        if (!val.type) { UI.toast('Choisir le type de mesure.', 'bad'); return false; }
        if (val.type === 'irradiation') { val.ld_alpha = null; val.ld_beta = null; val.ref_radioelement = ''; } else val.ld_gamma = null;
        val.actif = val.actif ? 1 : 0;
        await api.save('materiels', Object.assign(isNew ? {} : { id: row.id }, val)); UI.toast('Enregistré.', 'ok'); App.render();
      } }] });
  const vis = () => { const t = $('[data-k=type]', m.body).dataset.v; ['ld_gamma'].forEach(k => { $(`[data-fld=${k}]`, m.body).style.display = t === 'irradiation' ? '' : 'none'; }); ['ld_alpha', 'ld_beta', 'ref_radioelement'].forEach(k => { $(`[data-fld=${k}]`, m.body).style.display = t === 'contamination' ? '' : 'none'; }); };
  UI.bind(m.body, vis); vis();
}

/* ---------- Matériel de mesure : import / export Excel (clé : numéro de série) ---------- */
const MAT_COLS = [['designation', 'Désignation', 22], ['type', 'Type de mesure (Irradiation / Contamination)', 16], ['numero_serie', 'Numéro de série', 16], ['date_validite', 'Date de validité', 14],
  ['ld_gamma', 'LD gamma (µSv/h)', 12], ['ld_alpha', 'LD alpha (Bq/cm²)', 12], ['ld_beta', 'LD bêta (Bq/cm²)', 12], ['ref_radioelement', 'Radioélément de référence', 14], ['commentaire', 'Commentaire', 30], ['actif', 'En service (Oui / Non)', 10]];
function dateIso(v) {
  if (v === null || v === undefined || v === '') return '';
  if (typeof v === 'number') return new Date(Math.round((v - 25569) * 864e5)).toISOString().slice(0, 10);
  const t = String(v).trim(); let m;
  if ((m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t))) return `${m[1]}-${m[2]}-${m[3]}`;
  if ((m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(t))) return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return null;
}
async function importerMateriel(L) {
  const x = await lireExcel(); if (!x) return;
  const sh = x.sheets.find(s => (s.rows || []).some(r => (r || []).some(c => /s[eé]rie/i.test(String(c ?? ''))))) || x.sheets[0];
  const R = sh.rows || [], h = R.findIndex(r => (r || []).some(c => /s[eé]rie/i.test(String(c ?? ''))));
  if (h < 0) return UI.info('Import impossible', '<p>Colonne « Numéro de série » introuvable. Utilisez le fichier produit par « Exporter (Excel) ».</p>');
  const H = R[h].map(c => UI.norm(c));
  const col = re => H.findIndex(x => re.test(x));
  const C = { designation: col(/designation|modele/), type: col(/type/), numero_serie: col(/serie/), date_validite: col(/validite/), ld_gamma: col(/gamma/), ld_alpha: col(/alpha/), ld_beta: col(/beta/), ref_radioelement: col(/reference|radioelement/), commentaire: col(/comment/), actif: col(/service|actif/) };
  const ops = [], err = []; let crees = 0, maj = 0;
  R.slice(h + 1).forEach((r, k) => {
    const g = c => C[c] >= 0 ? (r || [])[C[c]] : undefined, lig = h + k + 2;
    const ns = String(g('numero_serie') ?? '').trim(); if (!ns) return;
    if (/^exemple/i.test(String(g('designation') ?? ''))) return;
    const t = UI.norm(g('type')), type = /conta/.test(t) ? 'contamination' : /irra/.test(t) ? 'irradiation' : null;
    const ex = L.find(m => UI.norm(m.numero_serie) === UI.norm(ns));
    if (!type && !ex) { err.push(`ligne ${lig} : type de mesure « ${g('type') ?? ''} » (Irradiation ou Contamination)`); return; }
    const o = Object.assign({}, ex || {}, { numero_serie: ns });
    if (type) o.type = type;
    if (String(g('designation') ?? '').trim()) o.designation = String(g('designation')).trim();
    const d = dateIso(g('date_validite')); if (d === null) err.push(`ligne ${lig} : date de validité « ${g('date_validite')} » non reconnue`); else if (d) o.date_validite = d;
    for (const k2 of ['ld_gamma', 'ld_alpha', 'ld_beta']) { const v = g(k2); if (v !== undefined && v !== null && String(v).trim() !== '') { const n = Calc.num(v); if (n === null) err.push(`ligne ${lig} : ${k2.replace('ld_', 'LD ')} « ${v} »`); else o[k2] = n; } }
    const rf = String(g('ref_radioelement') ?? '').trim();
    if (rf) { const z = RADIOELEMENTS.find(e => UI.norm(e) === UI.norm(rf).replace(/[^a-z0-9]/g, '')); if (z) o.ref_radioelement = z; else err.push(`ligne ${lig} : radioélément « ${rf} » (${RADIOELEMENTS.join(', ')})`); }
    if (String(g('commentaire') ?? '').trim()) o.commentaire = String(g('commentaire')).trim();
    const a = String(g('actif') ?? '').trim(); if (a) o.actif = /^(o|oui|1|x|y)/i.test(a) ? 1 : 0; else if (!ex) o.actif = 1;
    if (!o.designation) o.designation = ns;
    if (o.type === 'irradiation') { o.ld_alpha = null; o.ld_beta = null; o.ref_radioelement = ''; } else o.ld_gamma = null;
    ex ? maj++ : crees++; ops.push(o);
  });
  if (!ops.length) return UI.info('Import', `<p>Aucun appareil à importer.</p>${err.length ? `<ul class="alerts">${err.map(e => `<li class="bad">${esc(e)}</li>`).join('')}</ul>` : ''}`);
  UI.modal({ title: 'Import du matériel de mesure · ' + x.name, body: `<p>${crees} création(s), ${maj} mise(s) à jour (appareils reconnus par leur numéro de série).</p>${err.length ? `<ul class="alerts">${err.slice(0, 40).map(e => `<li class="bad">${esc(e)}</li>`).join('')}</ul>` : ''}`,
    buttons: [{ label: 'Annuler' }, { label: 'Importer', cls: 'pri', onClick: async () => { try { await api.saveMany('materiels', ops); UI.toast('Matériel importé.', 'ok'); App.render(); } catch (e) { UI.toast(UI.errMsg(e), 'bad'); return false; } } }] });
}

/* ---------- Barboteurs et PIAFF : appareils de prélèvement de chaque installation (n° de série) ----------
   Liste proposée dans les émissaires / balises (appareil d'une surveillance), au changement d'appareil
   dans le suivi et dans la requalification des barboteurs. */
const PRL_COLS = [['inst', 'Installation', 24], ['type', 'Surveillance (PIAFF, Barboteur C14…)', 24], ['modele', 'Modèle (ex. MARC 7000)', 18], ['numero_serie', 'Numéro de série', 18],
  ['etat', 'État (En service / En stock / En réparation / Réformé)', 18], ['commentaire', 'Commentaire', 30]];
const etatLib = v => (Ref.ETATS_PRELEV.find(e => e.v === v) || Ref.ETATS_PRELEV[0]).l;
async function cfgPreleveurs(pane) {
  await Ref.load();
  const L = Ref.prelev.slice().sort((a, b) => String((Ref.instOf(a.installation_id) || {}).nom || '').localeCompare(String((Ref.instOf(b.installation_id) || {}).nom || ''), 'fr')
    || String((Ref.typeOf(a.type_id) || {}).nom || '').localeCompare(String((Ref.typeOf(b.type_id) || {}).nom || ''), 'fr') || String(a.numero_serie).localeCompare(String(b.numero_serie), 'fr', { numeric: true }));
  pane.innerHTML = `<p class="muted" style="margin-top:0">PIAFF et barboteurs de chaque installation, avec leur numéro de série. Cette liste est proposée en liste déroulante pour l'appareil d'une surveillance (émissaires, balises), pour le remplacement lors d'un changement d'appareil (suivi des émissaires) et pour la requalification des barboteurs. Un appareil réformé n'est plus proposé.</p>
    <div class="bar"><select id="p-inst" data-kb="none" style="max-width:280px"><option value="">Toutes les installations</option>${Ref.inst.map(i => `<option value="${i.id}">${esc(i.nom)}</option>`).join('')}</select>
      <input type="text" id="p-q" placeholder="Rechercher…" style="max-width:280px"><span class="sp"></span><button class="btn" id="p-exp" data-ro-ok="1">Exporter (Excel)</button><button class="btn" id="p-imp">Importer (Excel)</button><button class="btn pri" id="p-new">＋ Ajouter un appareil</button></div><div id="p-lst"></div>`;
  const paint = () => {
    const q = UI.norm($('#p-q', pane).value), fi = $('#p-inst', pane).value;
    const R = L.filter(a => (!fi || a.installation_id === fi) && (!q || UI.norm([a.numero_serie, a.modele, (Ref.typeOf(a.type_id) || {}).nom, a.commentaire].join(' ')).includes(q)));
    $('#p-lst', pane).innerHTML = UI.table([
      { l: 'Installation', f: a => esc((Ref.instOf(a.installation_id) || {}).nom || '—') }, { l: 'Surveillance', f: a => esc((Ref.typeOf(a.type_id) || {}).nom || '—') },
      { l: 'Modèle', k: 'modele' }, { l: 'N° de série', f: a => `<b>${esc(a.numero_serie || '')}</b>` },
      { l: 'État', f: a => a.etat === 'reforme' ? `<span class="badge b-bad">${etatLib(a.etat)}</span>` : a.etat === 'reparation' ? `<span class="badge b-warn">${etatLib(a.etat)}</span>` : etatLib(a.etat) },
      { l: 'Monté sur', f: a => { const af = Ref.affectation(a.numero_serie); return af ? esc(af.cible.nom + ' · ' + ((Ref.typeOf(af.surv.type_id) || {}).nom || '')) : '<span class="muted">—</span>'; } },
      { l: 'Commentaire', k: 'commentaire' }
    ], R, { click: true, empty: L.length ? 'Aucun résultat.' : 'Aucun appareil : « ＋ Ajouter un appareil » ou « Importer (Excel) ».' });
    $$('#p-lst tr.click', pane).forEach(tr => tr.onclick = () => editPreleveur(R[+tr.dataset.i], L));
  };
  $('#p-q', pane).oninput = paint; $('#p-inst', pane).onchange = paint;
  $('#p-new', pane).onclick = () => editPreleveur(null, L, $('#p-inst', pane).value);
  $('#p-exp', pane).onclick = () => api.writeExcel('Barboteurs_PIAFF_' + UI.today() + '.xlsx', [{ name: 'Barboteurs et PIAFF', cols: PRL_COLS.map(c => c[2]), rows: [PRL_COLS.map(c => c[1]),
    ...L.map(a => [(Ref.instOf(a.installation_id) || {}).nom || '', (Ref.typeOf(a.type_id) || {}).nom || '', a.modele || '', a.numero_serie || '', etatLib(a.etat), a.commentaire || ''])] }]);
  $('#p-imp', pane).onclick = () => importerPreleveurs(L);
  paint();
}
function editPreleveur(row, L, instId) {
  const isNew = !row; row = row ? Object.assign({}, row) : { installation_id: instId || (Ref.inst.length === 1 ? Ref.inst[0].id : ''), etat: 'service' };
  const F = [
    { k: 'installation_id', l: 'Installation', t: 'select', opts: Ref.inst.map(i => ({ v: i.id, l: i.nom })), req: true },
    { k: 'type_id', l: 'Surveillance (PIAFF, Barboteur C14…)', t: 'select', opts: Ref.types.map(t => ({ v: t.id, l: t.nom })), req: true },
    { k: 'modele', l: 'Modèle', ph: 'ex. MARC 7000, HAG 7000' }, { k: 'numero_serie', l: 'Numéro de série', req: true },
    { k: 'etat', l: 'État', t: 'seg', opts: Ref.ETATS_PRELEV }, { k: 'commentaire', l: 'Commentaire', t: 'textarea', rows: 2, wide: true }
  ];
  UI.modal({ title: isNew ? 'Nouvel appareil de prélèvement' : 'Appareil · ' + (row.numero_serie || ''), wide: true, body: UI.form(F, row),
    buttons: [...(isNew ? [] : [{ label: 'Historique', onClick: () => { UI.historique('preleveurs', row.id, row.numero_serie || ''); return false; } },
      { label: 'Retirer', cls: 'danger', onClick: async () => {
        const motif = await UI.motif("Retirer l'appareil de la liste", `n° ${esc(row.numero_serie || '')}. Les fiches existantes gardent le numéro de série.`); if (motif === null) return false;
        await api.remove('preleveurs', row.id, { motif }); await Ref.load(); UI.toast('Appareil retiré.'); App.render(); } }]),
      '|', { label: 'Annuler' }, { label: 'Enregistrer', cls: 'pri', onClick: async mm => {
        const val = UI.read(mm.body, F);
        const err = F.find(f => f.req && !val[f.k]); if (err) { UI.toast('Champ obligatoire : ' + err.l, 'bad'); return false; }
        val.numero_serie = String(val.numero_serie).trim(); val.etat = val.etat || 'service';
        if (L.some(a => a.id !== row.id && UI.norm(a.numero_serie) === UI.norm(val.numero_serie) && a.type_id === val.type_id)) { UI.toast('Ce numéro de série existe déjà pour cette surveillance.', 'bad'); return false; }
        await api.save('preleveurs', Object.assign(isNew ? {} : { id: row.id }, val)); await Ref.load(); UI.toast('Enregistré.', 'ok'); App.render();
      } }] });
}
async function importerPreleveurs(L) {
  const x = await lireExcel(); if (!x) return;
  const sh = x.sheets.find(s => (s.rows || []).some(r => (r || []).some(c => /s[eé]rie/i.test(String(c ?? ''))))) || x.sheets[0];
  const R = sh.rows || [], h = R.findIndex(r => (r || []).some(c => /s[eé]rie/i.test(String(c ?? ''))));
  if (h < 0) return UI.info('Import impossible', '<p>Colonne « Numéro de série » introuvable. Utilisez le fichier produit par « Exporter (Excel) ».</p>');
  const H = R[h].map(c => UI.norm(c)), col = re => H.findIndex(v => re.test(v));
  const C = { inst: col(/installation/), type: col(/surveillance|type/), modele: col(/modele/), numero_serie: col(/serie/), etat: col(/etat/), commentaire: col(/comment/) };
  const parNom = (L2, v) => L2.find(o => UI.norm(o.nom) === UI.norm(v) || (o.code && UI.norm(o.code) === UI.norm(v)));
  const ops = [], err = []; let crees = 0, maj = 0;
  R.slice(h + 1).forEach((r, k) => {
    const g = c => C[c] >= 0 ? String((r || [])[C[c]] ?? '').trim() : '', lig = h + k + 2;
    const ns = g('numero_serie'); if (!ns) return;
    const inst = parNom(Ref.inst, g('inst')), type = parNom(Ref.types, g('type'));
    if (!inst) { err.push(`ligne ${lig} : installation « ${g('inst')} » inconnue`); return; }
    if (!type) { err.push(`ligne ${lig} : surveillance « ${g('type')} » inconnue (${Ref.types.map(t => t.nom).join(', ')})`); return; }
    const e = UI.norm(g('etat')), etat = /reform/.test(e) ? 'reforme' : /repar/.test(e) ? 'reparation' : /stock/.test(e) ? 'stock' : 'service';
    const ex = L.find(a => UI.norm(a.numero_serie) === UI.norm(ns) && a.type_id === type.id) || ops.find(a => UI.norm(a.numero_serie) === UI.norm(ns) && a.type_id === type.id);
    const o = Object.assign(ex && !ops.includes(ex) ? { id: ex.id } : {}, { installation_id: inst.id, type_id: type.id, numero_serie: ns, etat });
    if (g('modele')) o.modele = g('modele'); else if (ex) o.modele = ex.modele || '';
    if (g('commentaire')) o.commentaire = g('commentaire');
    if (ops.includes(ex)) return; ex ? maj++ : crees++; ops.push(o);
  });
  if (!ops.length) return UI.info('Import', `<p>Aucun appareil à importer.</p>${err.length ? `<ul class="alerts">${err.map(e => `<li class="bad">${esc(e)}</li>`).join('')}</ul>` : ''}`);
  UI.modal({ title: 'Import des barboteurs et PIAFF · ' + x.name, body: `<p>${crees} création(s), ${maj} mise(s) à jour (appareils reconnus par leur numéro de série et leur surveillance).</p>${err.length ? `<ul class="alerts">${err.slice(0, 40).map(e => `<li class="bad">${esc(e)}</li>`).join('')}</ul>` : ''}`,
    buttons: [{ label: 'Annuler' }, { label: 'Importer', cls: 'pri', onClick: async () => { try { await api.saveMany('preleveurs', ops); await Ref.load(); UI.toast('Liste importée.', 'ok'); App.render(); } catch (e) { UI.toast(UI.errMsg(e), 'bad'); return false; } } }] });
}

/* ---------- Agents et droits : liste des agents avec leur profil (Saisie / Lecture seule / Administrateur) ---------- */
const PROFIL_LIB = Object.fromEntries(Droits.PROFILS.map(p => [p.id, p.nom]));
async function cfgAgents(pane) {
  const d = await api.droits();
  pane.innerHTML = `<div class="card"><h3>Votre accès</h3><p style="margin:0">Compte Windows <b>${esc(d.compte || '?')}</b> · ${d.agent ? 'agent <b>' + esc(Ref.agentNom(d.agent)) + '</b>' : '<b>absent de la liste des agents</b>'} · profil <b>${esc(PROFIL_LIB[d.profil] || d.profil)}</b>${d.admin ? ' (mode administrateur)' : ''}</p>
      <p class="muted small" style="margin-bottom:0">L'opérateur est l'agent dont l'<b>identifiant Windows</b> (à défaut le matricule) correspond au compte ouvert sur la tablette. Profils : <b>Saisie</b> (consultation et modification des onglets visibles), <b>Lecture seule</b> (consultation), <b>Administrateur</b> (tout, y compris la Configuration). Compte hors liste : consultation des onglets visibles « hors liste ». Ce qui est visible pour chaque profil se règle dans l'onglet <b>Visibilité</b>.</p>
      <div class="bar" style="margin:10px 0 0"><button class="btn" id="d-exp">Exporter les agents et la visibilité (Excel)</button><button class="btn" id="d-imp">Importer les agents et la visibilité (Excel)</button></div></div>
    <div id="cfg-ag"></div>
    <div class="card"><h3>Mot de passe administrateur</h3><p class="muted" style="margin-top:0">Le bouton 🔑 de la barre du haut ouvre le mode administrateur avec ce mot de passe, quel que soit le profil du compte (30 minutes sans modification).</p>
      <div class="form"><div class="fld"><label for="d-m1">Nouveau mot de passe</label><input id="d-m1" type="password" autocomplete="off"></div><div class="fld"><label for="d-m2">Confirmation</label><input id="d-m2" type="password" autocomplete="off"></div></div>
      <div class="bar" style="margin-top:12px"><span class="sp"></span><button class="btn" id="d-mdp">${d.adminDefini ? 'Changer le mot de passe' : 'Définir le mot de passe'}</button></div></div>`;
  await App.routes.agents.render($('#cfg-ag', pane), {});
  $('#d-exp', pane).onclick = () => exporterAgentsDroits(d.visibilite);
  $('#d-imp', pane).onclick = () => importerAgentsDroits();
  $('#d-mdp', pane).onclick = async () => {
    const x = $('#d-m1', pane).value, y = $('#d-m2', pane).value;
    if (x.length < 6) return UI.toast('Au moins 6 caractères.', 'bad');
    if (x !== y) return UI.toast('Les deux saisies diffèrent.', 'bad');
    try { await api.adminDefinir(x); $('#d-m1', pane).value = $('#d-m2', pane).value = ''; UI.toast('Mot de passe administrateur enregistré.', 'ok'); } catch (e) { UI.toast(UI.errMsg(e), 'bad'); }
  };
}

/* ---------- Visibilité : onglets et éléments affichés pour chaque profil ---------- */
const VIS_PROFILS = Droits.PROFILS.filter(p => p.id !== 'admin');
async function cfgVisibilite(pane) {
  const d = await api.droits(), V = JSON.parse(JSON.stringify(d.visibilite));
  const cb = (cle, p, on) => `<td style="text-align:center"><input type="checkbox" data-c="${esc(cle)}" data-p="${p}" ${on ? 'checked' : ''} style="width:22px;height:22px"></td>`;
  const ligne = (cle, lib, sous) => `<tr class="${sous ? '' : 'vis-onglet'}"><td style="${sous ? 'padding-left:28px' : 'font-weight:600'}">${esc(lib)}</td>${sous ? '<td></td>' : cb(cle, 'accueil', V[cle].accueil)}${VIS_PROFILS.map(p => cb(cle, p.id, V[cle][p.id])).join('')}<td style="text-align:center" class="muted">✓</td></tr>`;
  pane.innerHTML = `<div class="card"><h3>Ce qui est visible pour chaque profil</h3>
    <p class="muted" style="margin-top:0">Colonne <b>Accueil</b> : tuile de l'onglet affichée sur la page d'accueil, pour tout le monde (administrateur compris) ; décochée pour un module en cours de développement. Colonnes des profils : pour chaque onglet et chaque élément qu'il contient. Un onglet décoché est masqué (tuile de l'accueil comprise) ; un élément décoché est retiré de la page. Dans les onglets visibles, le profil <b>Saisie</b> peut modifier, <b>Lecture seule</b> et <b>Hors liste</b> consultent seulement. L'onglet Configuration n'est visible que pour l'administrateur. La table est partagée par toutes les tablettes.</p>
    <div class="tbl-wrap" style="max-height:none"><table class="t"><thead><tr><th>Onglet / élément</th><th style="text-align:center">Accueil</th>${VIS_PROFILS.map(p => `<th style="text-align:center">${esc(p.nom)}</th>`).join('')}<th style="text-align:center">Administrateur</th></tr></thead><tbody>
    ${Droits.ONGLETS.map(o => o.admin ? `<tr class="vis-onglet"><td style="font-weight:600">${esc(o.lib)}</td><td style="text-align:center" class="muted" title="Toujours affiché pour l'administrateur">✓</td>${VIS_PROFILS.map(() => '<td style="text-align:center" class="muted">—</td>').join('')}<td style="text-align:center" class="muted">✓</td></tr>`
      : ligne(o.id, o.lib, false) + o.el.map(e => ligne(o.id + '.' + e[0], e[1], true)).join('')).join('')}
    </tbody></table></div>
    <div class="bar" style="margin-top:12px"><button class="btn" id="v-def">Valeurs par défaut</button><span class="sp"></span><button class="btn pri" id="v-save">Enregistrer la visibilité</button></div></div>`;
  pane.addEventListener('change', e => {
    const c = e.target.dataset.c; if (!c) return;
    V[c][e.target.dataset.p] = e.target.checked;
    if (e.target.dataset.p === 'accueil') return;
    // onglet décoché : ses éléments suivent ; élément coché : l'onglet aussi
    if (!c.includes('.')) $$(`[data-c^="${c}."][data-p="${e.target.dataset.p}"]`, pane).forEach(x => { x.checked = e.target.checked; V[x.dataset.c][x.dataset.p] = e.target.checked; });
    else if (e.target.checked) { const t = $(`[data-c="${c.split('.')[0]}"][data-p="${e.target.dataset.p}"]`, pane); t.checked = true; V[t.dataset.c][t.dataset.p] = true; }
  });
  $('#v-def', pane).onclick = () => { const D = Droits.visibilite(); $$('[data-c]', pane).forEach(x => { x.checked = D[x.dataset.c][x.dataset.p]; V[x.dataset.c][x.dataset.p] = x.checked; }); UI.toast('Valeurs par défaut affichées : « Enregistrer la visibilité » pour les appliquer.'); };
  $('#v-save', pane).onclick = async () => { try { await api.droitsSet(V); UI.toast('Visibilité enregistrée (toutes les tablettes).', 'ok'); } catch (e) { UI.toast(UI.errMsg(e), 'bad'); } };
}

/* ---------- Agents et visibilité : export / import Excel ---------- */
function exporterAgentsDroits(V) {
  const ag = ConfImport.exporter(refData()).find(sh => sh.name === 'Agents');
  const rows = [['Clé', 'Onglet / élément', 'Accueil', ...VIS_PROFILS.map(p => p.nom)]];
  for (const o of Droits.ONGLETS) { if (o.admin) continue; rows.push([o.id, o.lib, V[o.id].accueil === false ? 'Non' : 'Oui', ...VIS_PROFILS.map(p => V[o.id][p.id] ? 'Oui' : 'Non')]); for (const e of o.el) { const k = o.id + '.' + e[0]; rows.push([k, '   ' + e[1], '', ...VIS_PROFILS.map(p => V[k][p.id] ? 'Oui' : 'Non')]); } }
  api.writeExcel('Agents_et_visibilite_SPRE_Terrain_' + UI.today() + '.xlsx', [
    { name: 'Agents', rows: ag.rows, cols: ag.rows[0].map(h => Math.max(12, Math.min(40, String(h).length + 2))) },
    { name: 'Visibilité', rows, cols: [24, 44, 10, ...VIS_PROFILS.map(() => 18)] }]);
}
function lireVisibilite(sheets) {
  const sh = (sheets || []).find(s => /visib|droit/i.test(s.name)); if (!sh) return null;
  const R = sh.rows || [], h = R.findIndex(r => (r || []).some(c => /^cl[eé]$/i.test(String(c ?? '').trim()))); if (h < 0) return null;
  const H = R[h].map(c => UI.norm(c)), cols = [...VIS_PROFILS.map(p => ({ p: p.id, i: H.findIndex(x => x === UI.norm(p.nom) || x === p.id) })), { p: 'accueil', i: H.findIndex(x => x === 'accueil') }];
  const V = {}, erreurs = [], connues = new Set(Droits.cles());
  for (const r of R.slice(h + 1)) {
    const k = String((r || [])[0] ?? '').trim(); if (!k) continue;
    if (!connues.has(k)) { erreurs.push('clé inconnue : ' + k); continue; }
    V[k] = {};
    for (const c of cols) if (c.i >= 0 && !(c.p === 'accueil' && k.includes('.'))) { const t = UI.norm(r[c.i]); if (/^(oui|o|x|1|vrai)/.test(t)) V[k][c.p] = true; else if (/^(non|n|0|faux)/.test(t)) V[k][c.p] = false; }
  }
  return { V, erreurs, n: Object.keys(V).length };
}
async function importerAgentsDroits() {
  const x = await lireExcel(); if (!x) return;
  await Ref.load();
  const agSheets = x.sheets.filter(s => /agent/i.test(s.name));
  const r = agSheets.length ? ConfImport.plan(agSheets, refData(), () => crypto.randomUUID()) : { ops: [], errors: [], counts: {} };
  const ops = r.ops.filter(o => o.table === 'agents');
  const vi = lireVisibilite(x.sheets);
  if (!ops.length && !vi) return UI.info('Import impossible', '<p>Le fichier doit contenir une feuille « Agents » (format du modèle de configuration) et / ou une feuille « Visibilité » (Clé, Onglet / élément, une colonne par profil).</p>');
  const c = r.counts.agents || { crees: 0, maj: 0 };
  const errs = [...r.errors, ...(vi ? vi.erreurs : [])];
  UI.modal({ title: 'Import des agents et de la visibilité · ' + x.name, wide: true, body: `
    <div class="kv"><span>Agents</span><span>${ops.length ? `${c.crees} création(s), ${c.maj} mise(s) à jour` : 'aucune feuille « Agents »'}</span>
    <span>Visibilité</span><span>${vi ? `${vi.n} ligne(s) : la table de visibilité sera mise à jour` : 'aucune feuille « Visibilité »'}</span></div>
    ${errs.length ? `<ul class="alerts" style="margin-top:12px">${errs.slice(0, 40).map(e => `<li class="bad">${esc(e)}</li>`).join('')}</ul>` : ''}`,
    buttons: [{ label: 'Annuler' }, { label: 'Importer', cls: 'pri', onClick: async () => {
      try {
        if (ops.length) await api.saveMany('agents', ops.map(o => o.obj));
        if (vi) { const cur = (await api.droits()).visibilite; for (const [k, v] of Object.entries(vi.V)) Object.assign(cur[k], v); await api.droitsSet(cur); }
        await Ref.load(); App.fillOperators(); UI.toast('Import terminé.', 'ok'); App.render();
      } catch (e) { UI.toast(UI.errMsg(e), 'bad'); return false; }
    } }] });
}
