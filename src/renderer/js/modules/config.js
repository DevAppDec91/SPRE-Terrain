/* Configuration : base réseau (emplacement, test, synchro), WiFi, interface, journal */
'use strict';
App.route('config', {
  title: 'Configuration', live: false,
  async render(v, p) {
    const tab = p.tab || 'inst';
    const tabs = [['inst', 'Installations & émissaires'], ['types', 'Types de surveillance'], ['base', 'Base de données'], ['wifi', 'WiFi'], ['ui', 'Interface'], ['maj', 'Mise à jour'], ['histo', 'Historique'], ['poste', 'Poste & journal']];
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
    if (tab === 'types') { pane.innerHTML = '<div id="cfg-sub"></div>'; return App.routes.types.render($('#cfg-sub', pane), {}); }
    ({ base: cfgBase, wifi: cfgWifi, ui: cfgUi, maj: cfgMaj, histo: cfgHisto, poste: cfgPoste })[tab](pane, cfg);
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
      <div class="fld"><label>Taille de l'affichage</label><div class="seg" id="u-zoom">${[0.8, 0.9, 1, 1.1, 1.25, 1.4].map(z => `<button data-z="${z}" class="${+cfg.zoom === z ? 'on' : ''}">${Math.round(z * 100)} %</button>`).join('')}</div></div>
    </div><div class="bar" style="margin-top:14px"><button class="btn" id="u-logo">Logo des PDF (PNG)…</button><span class="sp"></span><button class="btn pri" id="u-save">Enregistrer</button></div></div>
    <div class="card"><h3>Essai du clavier</h3><div class="form"><div class="fld"><label>Texte</label><input type="text"></div><div class="fld"><label>Nombre</label><input type="text" inputmode="decimal" data-kb="num"></div><div class="fld"><label>Date</label><input type="date"></div></div></div>`;
  $$('#u-zoom button', pane).forEach(b => b.onclick = () => $$('#u-zoom button', pane).forEach(x => x.classList.toggle('on', x === b)));
  $('#u-logo', pane).onclick = async () => { if (await api.setLogo()) UI.toast('Logo enregistré.', 'ok'); };
  $('#u-save', pane).onclick = async () => {
    const z = $('#u-zoom .on', pane);
    App.config = await api.setConfig({ vkbd: $('#u-kb', pane).checked, fullscreen: $('#u-fs', pane).checked, zoom: z ? +z.dataset.z : 1 });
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
      <div class="bar" style="margin-top:12px"><span class="muted small">GitHub : releases « SPRE Terrain » du dépôt decmike91/suivi-tache. Dossier réseau : utile si les tablettes n'ont pas accès à Internet.</span><span class="sp"></span><button class="btn" id="mj-save">Enregistrer</button></div></div>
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
      const x = await api.majInstaller(); if (!x.ok) UI.info('Installation impossible', `<p>${esc(x.msg)}</p>`); else res.innerHTML = '<ul class="alerts"><li>Installation en cours : l\'application redémarre…</li></ul>';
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
