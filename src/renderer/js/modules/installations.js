/* Installations : général, émissaires (choix des surveillances), balises (coefficients, EIP/AIP), plans */
'use strict';
const CLASSEMENTS = [{ v: 'EIP', l: 'EIP' }, { v: 'AIP', l: 'AIP' }, { v: 'Non EIP', l: 'Non EIP / non AIP' }];
const clsBadge = c => c ? `<span class="badge ${c === 'EIP' ? 'b-bad' : c === 'AIP' ? 'b-warn' : 'b-mut'}">${esc(c)}</span>` : '<span class="muted">—</span>';

App.route('installations', {
  title: 'Installations',
  async render(v) {
    v.innerHTML = `<div class="wrap"><div class="bar"><input type="text" id="q" placeholder="Rechercher…" style="max-width:380px"><span class="sp"></span><button class="btn pri" id="b-new">＋ Nouvelle installation</button></div><div id="lst"></div></div>`;
    const paint = () => {
      const q = UI.norm($('#q', v).value);
      const L = Ref.inst.filter(i => !q || UI.norm([i.nom, i.inb, i.batiment].join(' ')).includes(q));
      $('#lst', v).innerHTML = UI.table([
        { l: 'Installation', f: i => `<b>${esc(i.nom)}</b>` }, { l: 'INB / ICPE', k: 'inb' }, { l: 'Bâtiment', k: 'batiment' },
        { l: 'Émissaires', n: true, f: i => Ref.emisOfInst(i.id).length }, { l: 'Balises', n: true, f: i => Ref.balises.filter(b => b.installation_id === i.id).length }, { l: 'En suivi', n: true, f: i => Ref.cibles(i.id).length }, { l: 'Plans', f: i => i.rep_plans ? '📁' : '' }
      ], L, { click: true, empty: 'Aucune installation : utilise « ＋ Nouvelle installation ».' });
      $$('#lst tr.click', v).forEach(tr => tr.onclick = () => App.go('installation', { id: L[+tr.dataset.i].id }));
    };
    $('#q', v).oninput = paint;
    $('#b-new', v).onclick = () => App.go('installation', { id: null, tab: 'gen' });
    paint();
  }
});

const INST_FIELDS = [
  { k: 'nom', l: "Nom de l'installation", req: true }, { k: 'inb', l: 'INB / ICPE' }, { k: 'batiment', l: 'Bâtiment(s)' },
  { k: 'rep_plans', l: 'Répertoire des plans', t: 'dir', wide: true, ph: '\\\\serveur\\partage\\plans\\installation', hint: 'Dossier (local ou réseau) contenant les plans : PDF, images.' },
  { k: 'commentaire', l: 'Commentaire', t: 'textarea' }
];

App.route('installation', {
  title: p => p.id ? ((Ref.instOf(p.id) || {}).nom || 'Installation') : 'Nouvelle installation',
  async render(v, p) {
    const inst = p.id ? await api.get('installations', p.id) : {};
    const tab = p.tab || 'gen';
    const tabs = [['gen', 'Général'], ['emis', 'Émissaires'], ['bal', 'Balises'], ['plans', 'Plans']];
    v.innerHTML = `<div class="wrap"><div class="tabs">${tabs.map(([k, l]) => `<button data-t="${k}" class="${k === tab ? 'on' : ''}" ${!p.id && k !== 'gen' ? 'disabled style="opacity:.4"' : ''}>${l}</button>`).join('')}</div><div id="pane"></div></div>`;
    $$('.tabs button', v).forEach(b => b.onclick = () => { if (!p.id && b.dataset.t !== 'gen') return; App.setParams({ tab: b.dataset.t }); App.render(); });
    const pane = $('#pane', v);
    if (tab === 'gen') return genPane(pane, inst, p);
    if (tab === 'emis') return emisPane(pane, inst);
    if (tab === 'bal') return balPane(pane, inst);
    if (tab === 'plans') return plansPane(pane, inst);
  }
});

function genPane(pane, inst, p) {
  pane.innerHTML = `<div class="card">${UI.form(INST_FIELDS, inst)}</div><div class="bar">${p.id ? '<button class="btn danger" id="b-del">Supprimer l\'installation</button>' : ''}<span class="sp"></span><button class="btn pri" id="b-save">Enregistrer</button></div>`;
  UI.bind(pane, () => { App.dirty = true; });
  $('#b-save', pane).onclick = async () => {
    const val = UI.read(pane, INST_FIELDS);
    if (!val.nom) return UI.toast("Le nom de l'installation est obligatoire.", 'bad');
    const s = await api.save('installations', Object.assign(p.id ? { id: p.id } : {}, val));
    await Ref.load(); App.dirty = false; UI.toast('Installation enregistrée.', 'ok');
    App.cur.params = { id: s.id, tab: p.id ? 'gen' : 'emis' }; App.render();
  };
  const del = $('#b-del', pane);
  if (del) del.onclick = async () => {
    // inventaire de tout ce qui dépend de l'installation
    const E = Ref.emisOfInst(p.id), B = Ref.balises.filter(x => x.installation_id === p.id), ids = new Set([...E, ...B].map(x => x.id));
    const S = (await api.list('suivi')).filter(r => ids.has(r.emissaire_id));
    const Z = (await api.list('zonage')).filter(r => r.installation_id === p.id);
    const Q = (await api.list('requalifs')).filter(r => ids.has(r.emissaire_id));
    const A = Ref.agents.filter(x => (x.installations || []).includes(p.id)), G = Ref.groupes.filter(x => (x.installations || []).includes(p.id));
    const lst = [[E.length, 'émissaire(s)'], [B.length, 'balise(s)'], [S.length, 'prélèvement(s) de suivi'], [Z.length, 'ligne(s) de zonage'], [Q.length, 'fiche(s) de requalification'], [A.length, 'affectation(s) d\'agents'], [G.length, 'groupe(s) d\'installations']].filter(x => x[0]);
    const motif = await UI.motif(`Supprimer l'installation « ${esc(inst.nom)} »`, lst.length ? `Seront aussi supprimés : <b>${lst.map(x => x[0] + ' ' + x[1]).join(', ')}</b>. Les suppressions restent visibles dans l'historique.` : '');
    if (!motif) return;
    const ctx = { motif: `suppression de l'installation ${inst.nom} : ${motif}` };
    for (const r of S) await api.remove('suivi', r.id, ctx);
    for (const r of Q) await api.remove('requalifs', r.id, ctx);
    for (const r of Z) await api.remove('zonage', r.id, ctx);
    for (const e of E) await api.remove('emissaires', e.id, ctx);
    for (const x of B) await api.remove('balises', x.id, ctx);
    for (const x of A) await api.save('agents', { id: x.id, installations: x.installations.filter(i => i !== p.id) }, ctx);
    for (const x of G) await api.save('groupes', { id: x.id, installations: x.installations.filter(i => i !== p.id) }, ctx);
    await api.remove('installations', p.id, { motif }); await Ref.load(); App.fillOperators(); App.back();
  };
}

/* Suppression d'un émissaire ou d'une balise avec ses prélèvements de suivi */
async function supprimerCible(table, c) {
  const S = await api.list('suivi', { where: { emissaire_id: c.id } });
  const motif = await UI.motif(`Supprimer « ${esc(c.nom)} »`, S.length ? `Ses <b>${S.length} prélèvement(s) de suivi</b> seront aussi supprimés (visibles dans l'historique).` : '');
  if (!motif) return false;
  for (const r of S) await api.remove('suivi', r.id, { motif: `suppression de ${c.nom} : ${motif}` });
  await api.remove(table, c.id, { motif });
  return true;
}

/* ---------- Émissaires ---------- */
function survTags(c) {
  return (c.surveillances || []).filter(s => Ref.typeOf(s.type_id)).map(s => { const on = Ref.survEnSuivi(c, s);
    return `<span class="tag" style="${on ? 'background:var(--ok-soft);color:var(--ok);font-weight:600' : ''}">${on ? '✓ ' : ''}${esc(survLabel(s))}${s.appareil ? ' · ' + esc(s.appareil) : ''}</span>`; }).join('') || '<span class="muted">—</span>';
}
function survLabel(s) { const t = Ref.typeOf(s.type_id); return t ? t.nom : '?'; }
async function emisPane(pane, inst) {
  const L = Ref.emisOfInst(inst.id);
  pane.innerHTML = `<div class="bar"><span class="muted">Chaque émissaire peut avoir plusieurs surveillances ; débit, tolérance et appareil se précisent par surveillance.</span><span class="sp"></span><button class="btn pri" id="b-new">＋ Nouvel émissaire</button></div>
    ${UI.table([
      { l: 'Émissaire (nom / repère)', f: e => `<b>${esc(e.nom)}</b>${e.repere && !String(e.nom).includes(e.repere) ? ' (' + esc(e.repere) + ')' : ''}` }, { l: 'Classement', f: e => clsBadge(e.classement) },
      { l: 'Moyens de surveillance (✓ = fiche de suivi)', f: e => survTags(Object.assign({ kind: 'emissaire' }, e)) },
      { l: '', f: e => Ref.survsEnSuivi(Object.assign({ kind: 'emissaire' }, e)).length ? `<button class="btn sm" data-suivi="${e.id}">Suivi →</button>` : '' }
    ], L, { click: true, empty: 'Aucun émissaire.' })}`;
  $$('tr.click', pane).forEach(tr => tr.onclick = (ev) => {
    const b = ev.target.closest('[data-suivi]');
    if (b) return App.go('suivi', { inst: inst.id, emis: b.dataset.suivi });
    editEmissaire(inst, L[+tr.dataset.i]);
  });
  $('#b-new', pane).onclick = () => editEmissaire(inst, null);
}

function survBlock(s, t, instId) {
  const p = (t && t.profil) || {};
  // appareil : liste des PIAFF / barboteurs de l'installation (Configuration → Barboteurs et PIAFF)
  const LA = Ref.preleveurs(instId, t.id);
  const f = [
    { k: 'suivi', l: 'Remplir la fiche de suivi (fiche F7 et planning F12)', t: 'check', wide: true },
    LA.length ? { k: 'appareil', l: 'Appareil (n° de série)', t: 'select', opts: Ref.optsPreleveurs(LA, s.appareil) }
      : { k: 'appareil', l: 'Appareil / n° de série', ph: p.appareil || '', hint: 'Liste déroulante : ajouter les appareils dans Configuration → Barboteurs et PIAFF.' },
    ...(p.compteur !== 'aucun' ? [
      { k: 'compteur', l: 'Type de compteur', t: 'select', opts: COMPTEURS.filter(c => c.v !== 'aucun'), empty: true, hint: 'Vide : ' + ((COMPTEURS.find(c => c.v === p.compteur) || {}).l || '') },
      { k: 'debit_th', l: 'Débit théorique (m³/h)', t: 'num', ph: p.debit_th ? String(p.debit_th).replace('.', ',') : 'à renseigner' },
      { k: 'tolerance', l: 'Tolérance volume (%)', t: 'num', ph: p.tolerance !== undefined ? String(p.tolerance * 100).replace('.', ',') : '' }] : []),
    ...(p.nb_biberons > 0 ? [{ k: 'liquide', l: 'Liquide', t: 'select', opts: ['Eau', 'Soude'], ph: p.liquide }] : []),
    { k: 'mise_service', l: 'Mise en service', t: 'date' }
  ];
  const vals = Object.assign({}, s, { tolerance: s.tolerance !== undefined && s.tolerance !== null ? s.tolerance * 100 : null, suivi: s._suivi });
  return `<div class="subcard" data-surv="${t.id}"><b>${esc(t.nom)}</b> <span class="muted small">— ${profilResume(p)}</span><div style="margin-top:8px">${UI.form(f, vals)}</div></div>`;
}
/* Choix des surveillances (plusieurs) + paramètres par surveillance — commun aux émissaires et aux balises */
function survEditorHtml(survs) {
  const sel = new Set((survs || []).map(s => s.type_id));
  return `<div class="chips" data-sv-chips>${Ref.types.map(t => `<button type="button" class="c ${sel.has(t.id) ? 'on' : ''}" data-tid="${t.id}">${esc(t.nom)}</button>`).join('')}</div><div data-sv-blocks></div>`;
}
function survEditorBind(root, survs, owner) {
  const chips = $('[data-sv-chips]', root), blocks = $('[data-sv-blocks]', root);
  const paint = () => {
    const keep = {};
    $$('[data-surv]', blocks).forEach(b => { const o = {}; $$('[data-k]', b).forEach(i => o[i.dataset.k] = i.type === 'checkbox' ? i.checked : i.value); keep[b.dataset.surv] = o; });
    const on = $$('.c.on', chips).map(c => c.dataset.tid);
    blocks.innerHTML = on.map(tid => {
      const s = (survs || []).find(x => x.type_id === tid);
      // moyen existant : sa coche (ou l'ancienne coche globale) ; moyen ajouté : coché par défaut
      return survBlock(Object.assign({ type_id: tid }, s, { _suivi: s ? Ref.survEnSuivi(owner, s) : true }), Ref.typeOf(tid), owner.installation_id);
    }).join('');
    for (const [tid, o] of Object.entries(keep)) { const b = $(`[data-surv="${tid}"]`, blocks); if (b) for (const [k, val] of Object.entries(o)) { const i = $(`[data-k="${k}"]`, b); if (i) { if (i.type === 'checkbox') i.checked = val; else i.value = val; } } }
  };
  chips.addEventListener('click', ev => { const c = ev.target.closest('.c'); if (!c) return; c.classList.toggle('on'); paint(); });
  paint();
  return () => $$('[data-surv]', blocks).map(blk => {
    const tid = blk.dataset.surv, old = (survs || []).find(x => x.type_id === tid) || {};
    const o = Object.assign({}, old, { type_id: tid });
    for (const inp of $$('[data-k]', blk)) { const k = inp.dataset.k; o[k] = inp.type === 'checkbox' ? (inp.checked ? 1 : 0) : ['debit_th', 'tolerance'].includes(k) ? Calc.num(inp.value) : inp.value.trim(); }
    if (o.tolerance !== null && o.tolerance !== undefined) o.tolerance = o.tolerance / 100;
    return o;
  });
}
const SUIVI_HINT = 'Coché : ce moyen de surveillance apparaît dans « Suivi des émissaires » (fiche F7) et reçoit le planning F12.';
function editEmissaire(inst, e) {
  const isNew = !e; e = e || { surveillances: [] };
  const F = [{ k: 'nom', l: "Nom / repère de l'émissaire", req: true, ph: 'ex. E12' }, { k: 'classement', l: 'Classement EIP / AIP', t: 'select', opts: CLASSEMENTS }, { k: 'commentaire', l: 'Commentaire', wide: true }];
  // ancien champ « Repère » (v1.1 et avant) : repris dans le nom / repère unique
  const nomRep = e.repere && !String(e.nom || '').includes(e.repere) ? `${e.nom || ''} (${e.repere})`.trim() : e.nom;
  const body = `${UI.form(F, Object.assign({}, e, { nom: nomRep }))}
    <h3 style="margin:18px 0 8px">Moyens de surveillance (plusieurs choix possibles)</h3><p class="muted small" style="margin:-4px 0 8px">Pour chaque moyen ajouté, cochez « Remplir la fiche de suivi » s'il doit être suivi (fiche F7, planning F12).</p>${survEditorHtml(e.surveillances)}`;
  let readSurv = null;
  const m = UI.modal({
    title: isNew ? 'Nouvel émissaire · ' + inst.nom : 'Émissaire · ' + e.nom, body, wide: true,
    buttons: [...(isNew ? [] : [{ label: 'Historique', onClick: () => { UI.historique('emissaires', e.id, e.nom); return false; } },
      { label: 'Supprimer', cls: 'danger', onClick: async () => { if (!await supprimerCible('emissaires', e)) return false; await Ref.load(); App.render(); } }]),
      '|', { label: 'Annuler' },
      { label: 'Enregistrer', cls: 'pri', onClick: async (mm) => {
        const val = UI.read(mm.body, F);
        if (!val.nom) { UI.toast('Nom obligatoire.', 'bad'); return false; }
        await api.save('emissaires', Object.assign(isNew ? {} : { id: e.id }, val, { installation_id: inst.id, surveillances: readSurv(), repere: null }));
        await Ref.load(); UI.toast('Émissaire enregistré.', 'ok'); App.render();
      } }]
  });
  UI.bind(m.body);
  readSurv = survEditorBind(m.body, e.surveillances, Object.assign({ kind: 'emissaire', installation_id: inst.id }, e));
}

/* ---------- Balises ---------- */
const BAL_TYPES = ConfImport.TYPES_BALISE;
/* Balises = voies de radioprotection (champs de la « Liste des voies de radioprotection du CEA PSAC ») */
const VOIE_F = ConfImport.VOIE.map(([k, , l, t]) => ({ k, l, t: t === 'n' ? 'num' : t === 'yn' ? 'seg' : 'text', opts: t === 'yn' ? [{ v: 'Oui', l: 'OUI' }, { v: 'Non', l: 'NON' }] : undefined, ph: t === 'nt' ? 'nombre ou « Sans objet »' : k.startsWith('s') && t === 't' ? 'ex. 1 LDO' : '' }));
const vnum = v => { const x = Calc.num(v); return x === null ? esc(v ?? '') : UI.fmt(x, 6); };
async function balPane(pane, inst) {
  const L = (await api.list('balises', { where: { installation_id: inst.id } })).sort((a, b) => String(a.nom).localeCompare(String(b.nom), 'fr'));
  pane.innerHTML = `<div class="bar"><span class="muted">${L.length} voie(s) / balise(s)</span><span class="sp"></span><button class="btn" id="b-xl">Exporter Excel</button><button class="btn pri" id="b-new">＋ Nouvelle balise</button></div>
    ${UI.table([
      { l: 'Balise', f: b => `<b>${esc(b.nom)}</b>` }, { l: 'Type', k: 'type' }, { l: 'Capteur', k: 'capteur' },
      { l: 'TCR', f: b => b.tcr === 'Oui' ? '<span class="badge b-ok">Oui</span>' : b.tcr === 'Non' ? '<span class="badge b-mut">Non</span>' : '' },
      { l: 'EIP / AIP', f: b => clsBadge(b.classement) + (b.eip_delai ? ` <span class="small muted">${esc(b.eip_delai)}</span>` : '') },
      { l: 'RCA réf. (Bq/m³)', n: true, f: b => vnum(b.rca_ref) }, { l: 'Kr (µCi/m³)', n: true, f: b => vnum(b.kr) }, { l: 'Kd', n: true, f: b => vnum(b.kd) },
      { l: 'Kp', n: true, f: b => vnum(b.kp) }, { l: 'Kt', n: true, f: b => vnum(b.kt) }, { l: 'Kc', n: true, f: b => vnum(b.kc) }, { l: 'C', n: true, f: b => vnum(b.c) }, { l: 'X', n: true, f: b => vnum(b.x) },
      { l: 'S1', k: 's1' }, { l: 'S2', k: 's2' }, { l: 'S3', k: 's3' }, { l: 'SEXP', n: true, f: b => vnum(b.sexp) }, { l: 'SLI', n: true, f: b => vnum(b.sli) },
      { l: 'Moyens de surveillance (✓ = fiche de suivi)', f: b => survTags(Object.assign({ kind: 'balise' }, b)) },
      { l: '', f: b => Ref.survsEnSuivi(Object.assign({ kind: 'balise' }, b)).length ? `<button class="btn sm" data-suivi="${b.id}">Suivi →</button>` : '' }
    ], L, { click: true, empty: 'Aucune balise. Saisissez-les ici ou importez-les avec le modèle Excel (Configuration → Installations & émissaires).' })}<datalist id="dl-bal">${BAL_TYPES.map(t => `<option value="${esc(t)}">`).join('')}</datalist>`;
  const F_ID = [{ k: 'nom', l: 'Nom de la balise', req: true }, { k: 'type', l: 'Type', list: 'dl-bal' }, VOIE_F[0], VOIE_F[1],
    { k: 'classement', l: 'EIP / AIP', t: 'select', opts: CLASSEMENTS }, VOIE_F[2], { k: 'numero', l: 'N° de série' }, { k: 'emplacement', l: 'Emplacement (local)' }];
  const F_K = VOIE_F.filter(f => ['rca_ref', 'kr', 'kd', 'kp', 'kt', 'kc', 'c', 'x'].includes(f.k));
  const F_S = VOIE_F.filter(f => ['s1', 's2', 's3', 'sexp', 'sli'].includes(f.k));
  const F_C = [{ k: 'commentaire', l: 'Commentaire', t: 'textarea' }];
  const edit = b => {
    const isNew = !b; b = b || {};
    // X, SEXP, SLI (nombre ou texte) : affichage avec virgule décimale
    b = Object.assign({}, b); for (const k of ['x', 'sexp', 'sli']) if (typeof b[k] === 'number') b[k] = String(b[k]).replace('.', ',');
    const F_OLD = Calc.num(b.coefficient) !== null ? [{ k: 'coefficient', l: 'Coefficient (ancien champ)', t: 'num' }] : [];
    const ALL = F_ID.concat(F_K, F_OLD, F_S, F_C);
    let readSurv = null;
    const m = UI.modal({ title: isNew ? 'Nouvelle balise' : 'Balise · ' + b.nom, wide: true,
      body: `<h3 style="margin:0 0 8px">Identification</h3>${UI.form(F_ID, b)}<h3 style="margin:18px 0 8px">Coefficients</h3>${UI.form(F_K.concat(F_OLD), b)}
        <h3 style="margin:18px 0 8px">Seuils</h3>${UI.form(F_S, b)}<div style="margin-top:12px">${UI.form(F_C, b)}</div>
        <h3 style="margin:18px 0 8px">Moyens de surveillance (facultatif)</h3><p class="muted small" style="margin:-4px 0 8px">Ajoutez un moyen et cochez « Remplir la fiche de suivi » si cette balise doit avoir une fiche de suivi.</p>${survEditorHtml(b.surveillances)}`,
      buttons: [...(isNew ? [] : [{ label: 'Historique', onClick: () => { UI.historique('balises', b.id, b.nom); return false; } },
        { label: 'Supprimer', cls: 'danger', onClick: async () => { if (!await supprimerCible('balises', b)) return false; await Ref.load(); App.render(); } }]),
        '|', { label: 'Annuler' }, { label: 'Enregistrer', cls: 'pri', onClick: async mm => {
          const val = UI.read(mm.body, ALL); if (!val.nom) { UI.toast('Nom obligatoire.', 'bad'); return false; }
          // X, SEXP, SLI : nombre ou texte (« Sans objet »)
          for (const k of ['x', 'sexp', 'sli']) { const raw = $(`[data-k=${k}]`, mm.body).value.trim(); const n = Calc.num(raw); val[k] = raw === '' ? null : n !== null && /^[\s\d.,eE+-]+$/.test(raw) ? n : raw; }
          await api.save('balises', Object.assign(isNew ? {} : { id: b.id }, val, { installation_id: inst.id, surveillances: readSurv() })); await Ref.load(); UI.toast('Balise enregistrée.', 'ok'); App.render();
        } }] });
    UI.bind(m.body);
    readSurv = survEditorBind(m.body, b.surveillances, Object.assign({ kind: 'balise', installation_id: inst.id }, b));
  };
  $$('tr.click', pane).forEach(tr => tr.onclick = ev => { const s2 = ev.target.closest('[data-suivi]'); if (s2) return App.go('suivi', { inst: inst.id, emis: s2.dataset.suivi }); edit(L[+tr.dataset.i]); });
  $('#b-new', pane).onclick = () => edit(null);
  $('#b-xl', pane).onclick = () => {
    const sh = ConfImport.exporter({ inst: [inst], emis: [], balises: L, agents: [], groupes: [], types: Ref.types }).find(x => x.name === 'Balises');
    api.writeExcel(`Balises_${inst.nom}.xlsx`, [{ name: 'Balises', rows: sh.rows, cols: sh.rows[0].map(h => Math.max(8, Math.min(26, String(h).length + 3))) }]);
  };
}

/* ---------- Plans ---------- */
async function plansPane(pane, inst) {
  if (!inst.rep_plans) { pane.innerHTML = `<div class="empty">Aucun répertoire de plans défini. Renseigne-le dans l'onglet « Général ».</div>`; return; }
  pane.innerHTML = `<div class="muted">Lecture de ${esc(inst.rep_plans)}…</div>`;
  const files = await api.listFiles(inst.rep_plans);
  if (files === null) { pane.innerHTML = `<ul class="alerts"><li class="bad">Répertoire inaccessible : ${esc(inst.rep_plans)} (réseau indisponible ?)</li></ul>`; return; }
  const ok = ['pdf', 'png', 'jpg', 'jpeg', 'gif', 'bmp', 'svg', 'webp'];
  pane.innerHTML = `<div class="bar"><span class="muted">${files.length} fichier(s) dans ${esc(inst.rep_plans)}</span><span class="sp"></span><button class="btn" id="b-open">Ouvrir le dossier</button></div>
    <div class="tiles">${files.map((f, i) => `<button class="tile" style="--tc:var(--c2);min-height:96px" data-i="${i}"><div><div class="ic" style="font-size:26px">${f.ext === 'pdf' ? '📄' : f.ext === 'svg' ? '🗺️' : ok.includes(f.ext) ? '🖼️' : '📎'}</div><div class="tt" style="font-size:15px;word-break:break-all">${esc(f.name)}</div></div></button>`).join('') || '<div class="empty">Dossier vide.</div>'}</div>`;
  $('#b-open', pane).onclick = () => api.openPath(inst.rep_plans);
  $$('.tile', pane).forEach(t => t.onclick = () => {
    const f = files[+t.dataset.i];
    if (f.ext === 'svg') return SvgPlan.open(f);
    if (!ok.includes(f.ext)) return api.openPath(f.path);
    const url = 'app://plan/?p=' + encodeURIComponent(f.path);
    const m = UI.modal({ title: f.name, wide: true, body: f.ext === 'pdf' ? `<iframe src="${url}" style="width:100%;height:72vh;border:0"></iframe>` : `<img src="${url}" style="max-width:100%;display:block;margin:auto">`,
      buttons: [{ label: 'Ouvrir avec Windows', onClick: () => { api.openPath(f.path); return false; } }, '|', { label: 'Fermer', cls: 'pri' }] });
    m.el.querySelector('.modal').style.height = 'calc(100vh - 40px)';
  });
}
