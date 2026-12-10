/* Suivi des émissaires — fiche F7-SPRE-DIR-PR-006 rendue adaptable au type de prélèvement
   (PIAFF, barboteurs C14/H3, aérosol, gaz : compteur ; radon, irradiation : relevé de valeur)
   + changement d'appareil en cours de période (volume ancien + nouveau, contrôle de conformité) */
'use strict';

function suiviCtx(p) {
  const emis = Ref.cibleOf(p.emis);
  const surv = emis ? (emis.surveillances || []).find(s => s.type_id === p.type) : null;
  const type = Ref.typeOf(p.type);
  const prof = type ? Calc.profilEffectif(type.profil, surv) : null;
  return { emis, surv, type, prof, inst: emis ? Ref.instOf(emis.installation_id) : null, table: Ref.tableOf(emis), lib: emis && emis.kind === 'balise' ? 'Balise' : 'Émissaire' };
}
const U = prof => prof.compteur === 'horaire' ? 'h' : 'm³';

App.route('suivi', {
  title: 'Suivi des émissaires', sub: 'F7-SPRE-DIR-PR-006 · fiche adaptée au type de prélèvement',
  async render(v, p) {
    // sélections par défaut
    if (p.emis && !p.inst) p.inst = (Ref.cibleOf(p.emis) || {}).installation_id;
    if (!p.inst && Ref.inst.length === 1) p.inst = Ref.inst[0].id;
    const emisL = p.inst ? Ref.cibles(p.inst) : [];
    if (p.emis && !emisL.some(e => e.id === p.emis)) p.emis = null;
    if (!p.emis && emisL.length === 1) p.emis = emisL[0].id;
    const emis = Ref.cibleOf(p.emis);
    const survL = emis ? Ref.survsEnSuivi(emis) : [];
    if (emis && (!p.type || !survL.some(s => s.type_id === p.type))) p.type = survL[0] ? survL[0].type_id : null;
    if (!p.annee) p.annee = new Date().getFullYear();
    App.setParams(p);

    const all = p.emis && p.type ? await api.list('suivi', { where: { emissaire_id: p.emis, type_id: p.type } }) : [];
    const years = new Set([new Date().getFullYear(), +p.annee]); all.forEach(r => { const y = +String(r.date || '').slice(0, 4); if (y) years.add(y); });

    v.innerHTML = `<div class="wrap">
      <div class="card"><div class="form">
        <div class="fld"><label>Installation</label><select id="s-inst" data-kb="none"><option value=""></option>${Ref.inst.map(i => `<option value="${i.id}" ${i.id === p.inst ? 'selected' : ''}>${esc(i.nom)}</option>`).join('')}</select></div>
        <div class="fld"><label>Émissaire / balise</label><select id="s-emis" data-kb="none"><option value=""></option>${[['emissaire', 'Émissaires'], ['balise', 'Balises']].map(([k, l]) => { const L = emisL.filter(e => e.kind === k); return L.length ? `<optgroup label="${l}">${L.map(e => `<option value="${e.id}" ${e.id === p.emis ? 'selected' : ''}>${esc(e.nom)}${e.numero ? ' (' + esc(e.numero) + ')' : ''}</option>`).join('')}</optgroup>` : ''; }).join('')}</select></div>
        <div class="fld"><label>Surveillance</label><div class="seg" id="s-type">${survL.map(s => `<button data-v="${s.type_id}" class="${s.type_id === p.type ? 'on' : ''}">${esc(Ref.typeOf(s.type_id).nom)}</button>`).join('') || '<span class="muted small" style="padding:12px">—</span>'}</div></div>
        <div class="fld"><label>Année</label><select id="s-an" data-kb="none">${[...years].sort().map(y => `<option ${y === +p.annee ? 'selected' : ''}>${y}</option>`).join('')}</select></div>
      </div></div><div id="s-body"></div></div>`;
    $('#s-inst', v).onchange = e => { App.cur.params = { inst: e.target.value, annee: p.annee }; App.render(); };
    $('#s-emis', v).onchange = e => { App.cur.params = { inst: p.inst, emis: e.target.value, annee: p.annee }; App.render(); };
    $$('#s-type button', v).forEach(b => b.onclick = () => { App.setParams({ type: b.dataset.v }); App.render(); });
    $('#s-an', v).onchange = e => { App.setParams({ annee: +e.target.value }); App.render(); };

    const body = $('#s-body', v);
    if (!Ref.inst.length) { body.innerHTML = `<div class="empty">Aucune installation. Crée d'abord les installations et leurs émissaires (Référentiel → Installations).</div>`; return; }
    if (!emis) { body.innerHTML = `<div class="empty">${emisL.length ? 'Choisis une installation puis un émissaire ou une balise.' : 'Aucun moyen de surveillance avec « Remplir la fiche de suivi » coché pour cette installation (Configuration → Installations & émissaires).'}</div>`; return; }
    if (!p.type) { body.innerHTML = `<div class="empty">Aucun moyen de surveillance avec « Remplir la fiche de suivi » coché pour cet élément. <button class="btn" id="go-e">Définir les surveillances</button></div>`; $('#go-e', body).onclick = () => App.go('installation', { id: emis.installation_id, tab: emis.kind === 'balise' ? 'bal' : 'emis' }); return; }

    const ctx = suiviCtx(p), prof = ctx.prof;
    const res = Calc.calcSuivi(all, prof);
    const shown = res.filter(o => String(o.row.date || '').startsWith(String(p.annee)));
    const alerts = [];
    if (prof.compteur === 'metrique' && !prof.debit_th) alerts.push(['bad', "Débit théorique non défini pour cet émissaire : les volumes attendus ne peuvent pas être calculés. Renseigne-le dans l'émissaire."]);
    shown.forEach(o => o.alertes.forEach(a => alerts.push(['', `${UI.date(o.row.date)} (${esc(o.row.periode || '')}) : ${a}`])));
    const nc = shown.filter(o => o.conforme === false).length, done = shown.filter(o => o.conforme !== null).length;

    body.innerHTML = `
      <div class="card"><div class="kv" style="grid-template-columns:repeat(4,auto 1fr)">
        <span>Surveillance</span><span>${esc(ctx.type.nom)}</span>
        <span>Appareil</span><span>${esc(ctx.surv.appareil || '—')}</span>
        ${prof.compteur === 'aucun' ? `<span>Relevé</span><span>valeur${prof.unite_valeur ? ' (' + esc(prof.unite_valeur) + ')' : ''}</span><span></span><span></span>` : `
        <span>Compteur</span><span>${prof.compteur === 'horaire' ? 'horaire (h)' : 'volumétrique (m³)'}</span>
        <span>Débit théorique</span><span>${prof.debit_th ? UI.fmt(prof.debit_th, 4) + ' m³/h' : '—'}</span>
        <span>Tolérance volume</span><span>± ${UI.fmt(prof.tolerance * 100, 1)} %</span>
        ${prof.nb_biberons ? `<span>Biberons</span><span>${prof.nb_biberons} × ${UI.fmt(prof.vol_biberon)} ml, &gt; ${UI.fmt(prof.vol_biberon * (1 - prof.tol_biberon))} ml</span><span>Liquide</span><span>${esc(prof.liquide || '—')}</span>` : ''}`}
        <span>Bilan ${p.annee}</span><span>${done} contrôlé(s) · ${nc ? `<span class="badge b-bad">${nc} non conforme(s)</span>` : '<span class="badge b-ok">aucune non-conformité</span>'}</span>
      </div></div>
      ${alerts.length ? `<ul class="alerts">${alerts.slice(0, 12).map(([c, t]) => `<li class="${c}">${t}</li>`).join('')}</ul>` : ''}
      <div class="bar"><button class="btn pri" id="b-add">＋ Prélèvement</button><button class="btn" id="b-plan">Générer le planning</button><button class="btn ${p.edplan ? 'pri' : ''}" id="b-edplan">${p.edplan ? '✓ Fin de la modification du planning' : 'Modifier le planning'}</button><button class="btn" id="b-supp">Supprimer des dates…</button><button class="btn" id="b-imp">Importer une fiche F7 (Excel)</button><span class="sp"></span>
        <button class="btn" id="b-xl">Export Excel</button><button class="btn" id="b-pdf">PDF</button><button class="btn" id="b-plan12">Planning F12</button><button class="btn" id="b-emis">Paramètres ${ctx.lib.toLowerCase()}</button></div>
      <div id="s-tab"></div>`;
    $('#s-tab', body).innerHTML = p.edplan ? planningEditable(shown, prof, res) : suiviTable(shown, prof);
    if (p.edplan) brancherPlanningEditable($('#s-tab', body), ctx, shown, res, prof);
    else $$('#s-tab tr.click', body).forEach(tr => tr.onclick = () => editPrelevement(ctx, all, shown[+tr.dataset.i].row, p));
    $('#b-edplan', body).onclick = () => { App.setParams({ edplan: p.edplan ? 0 : 1 }); App.render(); };
    $('#b-supp', body).onclick = () => supprimerDates(ctx, all, p);
    $('#b-add', body).onclick = () => editPrelevement(ctx, all, null, p);
    $('#b-plan', body).onclick = () => genPlanning(ctx, all, p);
    $('#b-imp', body).onclick = () => importF7(ctx, all, p);
    $('#b-xl', body).onclick = () => exportSuivi(ctx, shown, p);
    $('#b-pdf', body).onclick = () => pdfSuivi(ctx, shown, p);
    $('#b-emis', body).onclick = () => App.go('installation', { id: ctx.emis.installation_id, tab: ctx.table === 'balises' ? 'bal' : 'emis' });
    $('#b-plan12', body).onclick = () => App.go('planning');
    const t = $('#s-tab tr.today', body), w = $('#s-tab .tbl-wrap', body); if (t && w) w.scrollTop = Math.max(0, t.offsetTop - w.clientHeight / 2);
  }
});

function suiviCols(prof) {
  const u = U(prof), f = UI.fmt;
  const C = [
    { l: 'Date', f: o => `<b>${UI.date(o.row.date)}</b>` }, { l: 'Période', f: o => esc(o.row.periode || '') }
  ];
  if (prof.compteur === 'aucun') {
    C.push({ l: `Valeur${prof.unite_valeur ? ' (' + esc(prof.unite_valeur) + ')' : ''}`, n: true, f: o => f(Calc.num(o.row.valeur), 4) });
  } else {
    C.push({ l: 'Durée (j)', n: true, f: o => f(o.duree, 2) },
      { l: `Relevé (${u})`, n: true, f: o => (o.row.changement ? '<span title="Changement d\'appareil">⇄ </span>' : '') + f(Calc.num(o.row.releve), 3) },
      { l: `Volume période (${u})`, n: true, f: o => o.volume === null ? '—' : `<b>${f(o.volume, 3)}</b>` + (o.row.changement && o.vol_ancien !== undefined ? `<div class="small muted">${f(o.vol_ancien, 2)} + ${f(o.vol_nouveau, 2)}</div>` : '') },
      { l: `Attendu max (${u})`, n: true, f: o => f(o.vmax, 3) }, { l: `Attendu min (${u})`, n: true, f: o => f(o.vmin, 3) },
      { l: 'Conf. volume', f: o => UI.yn(o.conf_volume) },
      { l: 'Débit réel (m³/h)', n: true, f: o => f(o.debit_reel, 4) }, { l: 'Débit SARA (m³/h)', n: true, f: o => f(o.debit_sara, 4) });
    for (let i = 0; i < prof.nb_biberons; i++) C.push({ l: `Bib. ${i + 1} (ml)`, n: true, f: o => f(Calc.num((o.row.biberons || [])[i]), 1) });
    if (prof.nb_biberons) C.push({ l: 'Conf. biberons', f: o => UI.yn(o.conf_biberons) });
    if (prof.sequence) C.push({ l: 'Séq. 07', f: o => UI.yn(o.row.sequence || null) });
  }
  C.push({ l: 'Conforme', f: o => UI.yn(o.conforme) }, { l: 'Opérateur', f: o => esc(o.row.operateur || '') },
    { l: 'Commentaire / FA', f: o => esc([o.row.commentaire, o.row.fa ? 'FA ' + o.row.fa : ''].filter(Boolean).join(' · ')) + (o.alertes.length ? ' <span title="' + esc(o.alertes.join('\n')) + '">⚠</span>' : '') });
  return C;
}
function suiviTable(shown, prof) {
  if (!shown.length) return `<div class="empty">Aucun prélèvement pour cette année. Utilise « ＋ Prélèvement », « Générer le planning » ou importe une fiche F7.</div>`;
  const C = suiviCols(prof), today = UI.today();
  let marked = false;
  return `<div class="tbl-wrap"><table class="t"><thead><tr>${C.map(c => `<th class="${c.n ? 'n' : ''}">${c.l}</th>`).join('')}</tr></thead><tbody>${shown.map((o, i) => {
    const planned = Calc.num(o.row.releve) === null && Calc.num(o.row.valeur) === null;
    let cls = 'click' + (planned ? ' plan' : '');
    if (!marked && o.row.date >= today) { cls += ' today'; marked = true; }
    return `<tr class="${cls}" data-i="${i}">${C.map(c => `<td class="${c.n ? 'n' : ''}">${c.f(o)}</td>`).join('')}</tr>`;
  }).join('')}</tbody></table></div>`;
}

/* ---------- saisie d'un prélèvement ---------- */
function editPrelevement(ctx, all, row, p) {
  const prof = ctx.prof, isNew = !row, u = U(prof);
  row = row ? Object.assign({}, row) : { date: UI.today(), operateur: App.operatorName(), sequence: '' };
  // ligne déjà renseignée (relevé, valeur ou biberons saisis)
  const rempli = !isNew && (Calc.num(row.releve) !== null || Calc.num(row.valeur) !== null || (row.biberons || []).some(b => Calc.num(b) !== null) || !!row.sequence || !!row.conforme_manuel);
  const hasPrev = all.some(r => r.id !== row.id && r.date && row.date && r.date < row.date);
  const F = [{ k: 'date', l: 'Date du prélèvement', t: 'date', req: true }, { k: 'periode', l: 'Période', hint: 'Calculée automatiquement (mois + rang dans le mois) si vide' }];
  if (prof.compteur === 'aucun') {
    F.push({ k: 'valeur', l: `Valeur relevée${prof.unite_valeur ? ' (' + prof.unite_valeur + ')' : ''}`, t: 'num' }, { k: 'conforme_manuel', l: 'Conforme', t: 'yn' });
  } else {
    F.push({ k: 'releve', l: `Relevé du compteur (${u})`, t: 'num', hint: 'Lecture cumulée du compteur' + (row.changement ? ' du nouvel appareil' : '') });
    if (!hasPrev) F.push({ k: 'duree_init', l: 'Durée de la période (j)', t: 'num', hint: 'Première ligne : pas de relevé précédent' });
    F.push({ k: 'changement', l: "Changement d'appareil sur la période", t: 'check' });
    F.push({ k: 'html_chg', t: 'html', wide: true, html: `<div id="chg" class="subcard" style="display:none"><b>Changement d'appareil</b><span class="muted small"> — volume de la période = (relevé final de l'ancien − relevé précédent) + (relevé du nouveau − relevé initial du nouveau)</span>
      <div style="margin-top:8px">${UI.form([
        { k: 'ancien_appareil', l: 'Ancien appareil (n°)' }, { k: 'ancien_final', l: `Relevé final de l'ancien (${u})`, t: 'num' },
        { k: 'nouvel_appareil', l: 'Nouvel appareil (n°)' }, { k: 'nouveau_initial', l: `Relevé initial du nouveau (${u})`, t: 'num' },
        { k: 'maj_appareil', l: "Enregistrer le nouvel appareil sur l'émissaire / la balise", t: 'check' }],
        Object.assign({ ancien_appareil: ctx.surv.appareil, maj_appareil: true }, row))}</div></div>` });
    for (let i = 0; i < prof.nb_biberons; i++) F.push({ k: 'bib' + i, l: `Volume biberon ${i + 1} (ml)`, t: 'num' });
    if (prof.sequence) F.push({ k: 'sequence', l: 'Vérification séquence 07', t: 'yn' });
  }
  F.push({ k: 'operateur', l: 'Opérateur', list: 'dl-op' }, { k: 'fa', l: 'N° FA ou maintenance' }, { k: 'commentaire', l: "Commentaire (alarmes sur la période, anomalie…)", t: 'textarea' });
  const vals = Object.assign({}, row);
  (row.biberons || []).forEach((b, i) => vals['bib' + i] = b);
  vals.changement = !!row.changement;
  const m = UI.modal({
    title: (isNew ? 'Nouveau prélèvement' : 'Prélèvement du ' + UI.date(row.date)) + ' · ' + ctx.emis.nom + ' · ' + ctx.type.nom, wide: true,
    body: UI.form(F.filter(f => !['ancien_appareil', 'ancien_final', 'nouvel_appareil', 'nouveau_initial', 'maj_appareil'].includes(f.k)), vals) +
      `<datalist id="dl-op">${Ref.agents.map(a => `<option value="${esc(Ref.agentNom(a))}">`).join('')}</datalist><h3 style="margin:16px 0 0">Résultat</h3><div id="pv"></div>`,
    buttons: [...(isNew ? [] : [
        { label: 'Historique', onClick: () => { UI.historique('suivi', row.id, 'prélèvement du ' + UI.date(row.date)); return false; } },
        { label: 'Supprimer', cls: 'danger', onClick: async () => {
          let motif = null;
          if (rempli) { motif = await UI.motif('Supprimer un prélèvement renseigné', 'Ce prélèvement comporte des relevés : la suppression est tracée.'); if (!motif) return false; }
          else if (!await UI.confirm('Supprimer ce prélèvement ?', { ok: 'Supprimer', danger: true })) return false;
          await api.remove('suivi', row.id, { motif }); App.render(); } }]),
      '|', { label: 'Annuler' }, { label: 'Enregistrer', cls: 'pri', onClick: async mm => {
        const r = collect(mm.body);
        if (!r.date) { UI.toast('Date obligatoire.', 'bad'); return false; }
        if (all.some(x => x.id !== row.id && x.date === r.date)) { if (!await UI.confirm('Un prélèvement existe déjà à cette date. Enregistrer quand même ?')) return false; }
        if (!r.periode) r.periode = Calc.periodeAuto(r.date, all.filter(x => x.id !== row.id).map(x => x.date));
        const chk = $('[data-k=maj_appareil]', mm.body);
        // modification d'un prélèvement déjà renseigné : motif obligatoire (enregistrement qualité)
        let motif = null;
        if (rempli) { motif = await UI.motif('Modifier un prélèvement renseigné', `Prélèvement du ${UI.date(row.date)} saisi${row.operateur ? ' par ' + esc(row.operateur) : ''} : indiquez pourquoi il est modifié.`); if (!motif) return false; }
        await api.save('suivi', r, { motif });
        if (r.changement && chk && chk.checked && r.nouvel_appareil) {
          const e = await api.get(ctx.table, ctx.emis.id);
          const sv = (e.surveillances || []).map(s => s.type_id === ctx.type.id ? Object.assign({}, s, { appareil: r.nouvel_appareil }) : s);
          await api.save(ctx.table, { id: e.id, surveillances: sv }); await Ref.load();
          UI.toast('Nouvel appareil enregistré.');
        }
        UI.toast('Prélèvement enregistré.', 'ok'); App.render();
      } }]
  });
  const FALL = F.concat([{ k: 'ancien_appareil' }, { k: 'ancien_final', t: 'num' }, { k: 'nouvel_appareil' }, { k: 'nouveau_initial', t: 'num' }]);
  function collect(root) {
    const o = UI.read(root, FALL);
    const r = { id: row.id, emissaire_id: ctx.emis.id, type_id: ctx.type.id, annee: +String(o.date || '').slice(0, 4) || null,
      date: o.date, periode: o.periode, operateur: o.operateur, commentaire: o.commentaire, fa: o.fa };
    if (prof.compteur === 'aucun') Object.assign(r, { valeur: o.valeur, conforme_manuel: o.conforme_manuel });
    else {
      Object.assign(r, { releve: o.releve, changement: o.changement ? 1 : 0, duree_init: o.duree_init ?? row.duree_init ?? null, sequence: o.sequence ?? '' });
      if (o.changement) Object.assign(r, { ancien_appareil: o.ancien_appareil, ancien_final: o.ancien_final, nouvel_appareil: o.nouvel_appareil, nouveau_initial: o.nouveau_initial });
      else Object.assign(r, { ancien_appareil: null, ancien_final: null, nouvel_appareil: null, nouveau_initial: null });
      r.biberons = prof.nb_biberons ? Array.from({ length: prof.nb_biberons }, (_, i) => o['bib' + i]) : null;
    }
    return r;
  }
  const preview = () => {
    const chg = $('[data-k=changement]', m.body);
    if (chg) $('#chg', m.body).style.display = chg.checked ? '' : 'none';
    const r = collect(m.body);
    const per = $('[data-k=periode]', m.body);
    if (per && (!per.value || per.dataset.auto) && r.date) { per.value = Calc.periodeAuto(r.date, all.filter(x => x.id !== row.id).map(x => x.date)); per.dataset.auto = '1'; }
    const list = all.filter(x => x.id !== row.id).concat([Object.assign({}, r, { id: '__cur' })]);
    const o = Calc.calcSuivi(list, prof).find(x => x.row.id === '__cur');
    const f = UI.fmt, box = (l, val) => `<div><small>${l}</small><b>${val}</b></div>`;
    let h = '<div class="preview">';
    if (prof.compteur !== 'aucun') {
      h += box('Durée (j)', f(o.duree, 2)) + box(`Volume période (${u})`, f(o.volume, 3)) + box(`Attendu (${u})`, o.vmin === null ? '—' : `${f(o.vmin, 2)} à ${f(o.vmax, 2)}`) +
        box('Conformité volume', UI.yn(o.conf_volume)) + box('Débit réel (m³/h)', f(o.debit_reel, 4)) + box('Débit SARA (m³/h)', f(o.debit_sara, 4));
      if (r.changement && o.vol_ancien !== undefined) h += box(`Volume ancien appareil (${u})`, f(o.vol_ancien, 3)) + box(`Volume nouvel appareil (${u})`, f(o.vol_nouveau, 3));
      if (prof.nb_biberons) h += box(`Biberons (&gt; ${f(o.vb_min)} ml)`, UI.yn(o.conf_biberons));
    }
    h += box('Prélèvement conforme', UI.yn(o.conforme)) + '</div>';
    if (o.alertes.length) h += `<ul class="alerts" style="margin-top:10px">${o.alertes.map(a => `<li>${esc(a)}</li>`).join('')}</ul>`;
    if (o.conforme === false) h += `<ul class="alerts" style="margin-top:10px"><li class="bad">Prélèvement non conforme : ouvrir une fiche d'anomalie et la référencer dans « N° FA ».</li></ul>`;
    $('#pv', m.body).innerHTML = h;
  };
  UI.bind(m.body, k => { if (k === 'periode') delete $('[data-k=periode]', m.body).dataset.auto; preview(); });
  m.body.addEventListener('change', preview);
  if (!row.periode) $('[data-k=periode]', m.body).dataset.auto = '1';
  preview();
}

/* ---------- planning ---------- */
function genPlanning(ctx, all, p) {
  const y = +p.annee;
  const F = [{ k: 'debut', l: 'Premier prélèvement', t: 'date' }, { k: 'pas', l: 'Intervalle (jours)', t: 'num' }, { k: 'fin', l: "Jusqu'au", t: 'date' }];
  UI.modal({ title: 'Générer le planning ' + y + ' · ' + ctx.emis.nom, body: '<p class="muted">Crée les lignes de prélèvement (date + période) à compléter ensuite. Les dates déjà présentes sont conservées.</p>' + UI.form(F, { debut: `${y}-01-02`, pas: 7, fin: `${y}-12-31` }),
    buttons: [{ label: 'Annuler' }, { label: 'Générer', cls: 'pri', onClick: async mm => {
      const o = UI.read(mm.body, F);
      const d0 = Calc.dateMs(o.debut), d1 = Calc.dateMs(o.fin), pas = Math.max(1, Math.round(o.pas || 7));
      if (d0 === null || d1 === null || d1 < d0) { UI.toast('Dates invalides.', 'bad'); return false; }
      const exist = new Set(all.map(r => r.date)), dates = [];
      for (let d = d0; d <= d1; d += pas * 86400000) dates.push(new Date(d).toISOString().slice(0, 10));
      const allDates = [...exist, ...dates];
      const rows = dates.filter(d => !exist.has(d)).map(d => ({ emissaire_id: ctx.emis.id, type_id: ctx.type.id, annee: +d.slice(0, 4), date: d, periode: Calc.periodeAuto(d, allDates) }));
      await api.saveMany('suivi', rows);
      UI.toast(rows.length + ' ligne(s) créée(s).', 'ok'); App.render();
    } }] });
}

/* ---------- import d'une fiche F7 (classeur Excel existant) ---------- */
function parseF7Sheet(rows) {
  const N = UI.norm;
  const out = { params: {}, rows: [] };
  // paramètres de l'en-tête
  const nextVals = (r, c) => rows[r].slice(c + 1).filter(x => x !== null && x !== '');
  for (let r = 0; r < Math.min(12, rows.length); r++) {
    rows[r].forEach((cell, c) => {
      const t = N(cell);
      if (t === 'piaff debit theorique') { const nv = nextVals(r, c).filter(x => typeof x === 'number'); if (nv[0] !== undefined) out.params.debit_th = nv[0]; if (nv[1] !== undefined) out.params.tolerance = nv[1]; }
      if (t === 'piaff volume horaire') { const a = N(rows[r][0]); if (a === 'oui') out.params.compteur = 'horaire'; else if (a === 'non') out.params.compteur = 'metrique'; }
      if (t === 'barboteur') { const l = nextVals(r, c).find(x => /^(eau|soude)$/i.test(String(x))); if (l) out.params.liquide = l; }
      if (t.startsWith('volume moyen attendu dans chaque biberon')) { const nv = nextVals(r, c).filter(x => typeof x === 'number'); if (nv[0] !== undefined) out.params.vol_biberon = nv[0]; if (nv[1] !== undefined) out.params.tol_biberon = nv[1]; }
      if (t.startsWith('debit moyen d echantillonage') || t.startsWith('debit moyen d echantillonnage')) { const nv = nextVals(r, c).filter(x => typeof x === 'number'); if (nv[0] !== undefined) out.params.debit_th = nv[0]; if (nv[1] !== undefined) out.params.tolerance = nv[1]; }
    });
  }
  const hr = rows.findIndex(r => N(r[0]).startsWith('date du prelevement'));
  if (hr < 0) return null;
  const map = {}; const bib = [];
  rows[hr].forEach((h, c) => {
    const t = N(h);
    if (!t) return;
    if (t === 'periode') map.periode = c;
    else if (t.startsWith('duree')) map.duree = c;
    else if (t.includes('lecture volume')) map.releve = c;
    else if (/^volume biberon (\d)/.test(t)) bib[+t.match(/^volume biberon (\d)/)[1] - 1] = c;
    else if (t.includes('verification sequence')) map.sequence = c;
    else if (t === 'nom operateur') map.operateur = c;
    else if (t.startsWith('commentaires')) map.commentaire = c;
    else if (t.startsWith('n fa') || t.includes('fa ou maintenance')) map.fa = c;
  });
  for (let r = hr + 1; r < rows.length; r++) {
    const R = rows[r], d = R[0];
    if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(d)) continue;
    const g = k => map[k] === undefined ? null : R[map[k]];
    const seq = String(g('sequence') ?? '').trim();
    out.rows.push({
      date: d.slice(0, 10), periode: g('periode') ? String(g('periode')) : '', releve: typeof g('releve') === 'number' ? g('releve') : Calc.num(g('releve')),
      duree: typeof g('duree') === 'number' ? g('duree') : null,
      biberons: bib.length ? bib.map(c => Calc.num(R[c])) : null,
      sequence: /^oui$/i.test(seq) ? 'Oui' : /^non$/i.test(seq) ? 'Non' : '',
      operateur: g('operateur') ? String(g('operateur')) : '', commentaire: g('commentaire') ? String(g('commentaire')) : '', fa: g('fa') ? String(g('fa')) : ''
    });
  }
  return out;
}
async function importF7(ctx, all, p) {
  const x = await lireExcel();
  if (!x) return;
  const wantBarb = ctx.prof.nb_biberons > 0;
  const choose = () => new Promise(res => {
    if (x.sheets.length === 1) return res(x.sheets[0]);
    let picked = null;
    const m = UI.modal({ title: 'Feuille à importer · ' + x.name, onClose: () => res(picked),
      body: `<p class="muted">Surveillance : <b>${esc(ctx.type.nom)}</b>. Choisis la feuille correspondante.</p><div class="tiles">${x.sheets.map((s, i) => `<button class="tile" style="--tc:var(${/barbot/i.test(s.name) === wantBarb ? '--c1' : '--c6'});min-height:90px" data-i="${i}"><div class="tt" style="font-size:16px">${esc(s.name)}</div></button>`).join('')}</div>` });
    $$('.tile', m.body).forEach(t => t.onclick = () => { picked = x.sheets[+t.dataset.i]; m.close(); });
  });
  const sh = await choose(); if (!sh) return;
  const res = parseF7Sheet(sh.rows);
  if (!res || !res.rows.length) return UI.info('Import impossible', `<p>La feuille « ${esc(sh.name)} » ne ressemble pas à une fiche F7 (ligne « Date du prélèvement » introuvable).</p>`);
  const pr = res.params, withVal = res.rows.filter(r => r.releve !== null).length;
  const exist = new Map(all.map(r => [r.date, r]));
  const prm = [];
  if (pr.debit_th !== undefined) prm.push(`Débit théorique : <b>${UI.fmt(pr.debit_th, 4)} m³/h</b>`);
  if (pr.tolerance !== undefined) prm.push(`Tolérance : <b>± ${UI.fmt(pr.tolerance * 100, 1)} %</b>`);
  if (pr.compteur) prm.push(`Compteur : <b>${pr.compteur === 'horaire' ? 'horaire' : 'volumétrique'}</b>`);
  if (pr.liquide) prm.push(`Liquide : <b>${esc(pr.liquide)}</b>`);
  if (pr.vol_biberon !== undefined) prm.push(`Biberons : <b>${UI.fmt(pr.vol_biberon)} ml ± ${UI.fmt((pr.tol_biberon || 0) * 100)} %</b>`);
  UI.modal({ title: 'Import F7 · ' + sh.name, wide: true,
    body: `<div class="kv"><span>Fichier</span><span>${esc(x.name)}</span><span>Lignes trouvées</span><span>${res.rows.length} (dont ${withVal} avec relevé)</span><span>Déjà présentes (même date)</span><span>${res.rows.filter(r => exist.has(r.date)).length}</span></div>
      ${prm.length ? `<div class="subcard">Paramètres lus dans la fiche : ${prm.join(' · ')}<label class="chk"><input type="checkbox" id="imp-par" checked> Appliquer ces paramètres à « ${esc(ctx.emis.nom)} » / ${esc(ctx.type.nom)}</label></div>` : ''}
      <label class="chk"><input type="checkbox" id="imp-upd" checked> Mettre à jour les lignes existantes de même date</label>`,
    buttons: [{ label: 'Annuler' }, { label: 'Importer', cls: 'pri', onClick: async mm => {
      const upd = $('#imp-upd', mm.body).checked;
      const list = [];
      res.rows.forEach((r, i) => {
        const old = exist.get(r.date);
        if (old && !upd) return;
        const o = { emissaire_id: ctx.emis.id, type_id: ctx.type.id, annee: +r.date.slice(0, 4), date: r.date, periode: r.periode || Calc.periodeAuto(r.date, res.rows.map(z => z.date)),
          releve: r.releve, operateur: r.operateur, commentaire: r.commentaire, fa: r.fa, sequence: r.sequence, biberons: r.biberons };
        if (i === 0 && r.duree !== null) o.duree_init = r.duree;
        if (old) o.id = old.id;
        list.push(o);
      });
      await api.saveMany('suivi', list);
      const ap = $('#imp-par', mm.body);
      if (ap && ap.checked) {
        const e = await api.get(ctx.table, ctx.emis.id);
        const keys = ['debit_th', 'tolerance', 'compteur', 'liquide', 'vol_biberon', 'tol_biberon'];
        const sv = (e.surveillances || []).map(s => { if (s.type_id !== ctx.type.id) return s; const n = Object.assign({}, s); keys.forEach(k => { if (pr[k] !== undefined) n[k] = pr[k]; }); return n; });
        await api.save(ctx.table, { id: e.id, surveillances: sv }); await Ref.load();
      }
      UI.toast(list.length + ' ligne(s) importée(s).', 'ok'); App.render();
    } }] });
}

/* ---------- export ---------- */
function exportRows(ctx, shown) {
  const prof = ctx.prof, u = U(prof);
  const head = ['Date', 'Période'];
  if (prof.compteur === 'aucun') head.push('Valeur' + (prof.unite_valeur ? ' (' + prof.unite_valeur + ')' : ''));
  else {
    head.push('Durée (j)', `Relevé (${u})`, 'Changement appareil', `Volume période (${u})`, `Attendu max (${u})`, `Attendu min (${u})`, 'Conformité volume', 'Débit réel (m³/h)', 'Débit SARA (m³/h)');
    for (let i = 0; i < prof.nb_biberons; i++) head.push(`Biberon ${i + 1} (ml)`);
    if (prof.nb_biberons) head.push('Conformité biberons');
    if (prof.sequence) head.push('Séquence 07');
  }
  head.push('Conforme', 'Opérateur', 'N° FA', 'Commentaire');
  const yn = b => b === true ? 'Oui' : b === false ? 'Non' : '';
  const r3 = x => x === null || x === undefined ? null : Math.round(x * 10000) / 10000;
  const rows = shown.map(o => {
    const r = o.row, L = [UI.date(r.date), r.periode || ''];
    if (prof.compteur === 'aucun') L.push(Calc.num(r.valeur));
    else {
      L.push(r3(o.duree), Calc.num(r.releve), r.changement ? `${r.ancien_appareil || ''} (${r.ancien_final ?? ''}) → ${r.nouvel_appareil || ''} (${r.nouveau_initial ?? ''})` : '', r3(o.volume), r3(o.vmax), r3(o.vmin), yn(o.conf_volume), r3(o.debit_reel), r3(o.debit_sara));
      for (let i = 0; i < prof.nb_biberons; i++) L.push(Calc.num((r.biberons || [])[i]));
      if (prof.nb_biberons) L.push(yn(o.conf_biberons));
      if (prof.sequence) L.push(r.sequence || '');
    }
    L.push(yn(o.conforme), r.operateur || '', r.fa || '', r.commentaire || '');
    return L;
  });
  return { head, rows };
}
function exportSuivi(ctx, shown, p) {
  const { head, rows } = exportRows(ctx, shown);
  api.writeExcel(`F7_${ctx.emis.nom}_${ctx.type.code}_${p.annee}.xlsx`.replace(/[\\/:*?"<>|]/g, '_'), [{ name: ctx.type.nom, cols: head.map(h => Math.max(10, Math.min(30, h.length + 2))),
    rows: [['Suivi émissaire F7-SPRE-DIR-PR-006'], ['Installation', ctx.inst ? ctx.inst.nom : '', ctx.lib, ctx.emis.nom, 'Surveillance', ctx.type.nom, 'Année', p.annee],
      ['Débit théorique (m³/h)', ctx.prof.debit_th, 'Tolérance', ctx.prof.tolerance, 'Appareil', ctx.surv.appareil || ''], [], head, ...rows] }]);
}
async function pdfSuivi(ctx, shown, p) {
  const prof = ctx.prof;
  const { head, rows } = exportRows(ctx, shown);
  const logo = await UI.logoUrl();
  const cell = v => v === null || v === undefined ? '' : typeof v === 'number' ? UI.fmt(v, 3) : esc(v);
  const html = `<div class="ph">${logo ? `<img src="${logo}">` : ''}<div style="flex:1"><div class="k">Suivi des émissaires</div><h1>${esc(ctx.emis.nom)} · ${esc(ctx.type.nom)} · ${p.annee}</h1></div><div style="font-size:8pt;color:#555">F7-SPRE-DIR-PR-006</div></div>
    <div class="meta"><div><span>Installation : </span>${esc(ctx.inst ? ctx.inst.nom : '')}</div><div><span>Appareil : </span>${esc(ctx.surv.appareil || '—')}</div>
    ${prof.compteur === 'aucun' ? '' : `<div><span>Débit théorique : </span>${UI.fmt(prof.debit_th, 4)} m³/h</div><div><span>Tolérance : </span>± ${UI.fmt(prof.tolerance * 100, 1)} %</div>`}
    ${prof.nb_biberons ? `<div><span>Biberons : </span>${prof.nb_biberons} × ${UI.fmt(prof.vol_biberon)} ml (&gt; ${UI.fmt(prof.vol_biberon * (1 - prof.tol_biberon))} ml)</div><div><span>Liquide : </span>${esc(prof.liquide || '')}</div>` : ''}
    <div><span>Édité le : </span>${UI.date(UI.today())}</div></div>
    <table><thead><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(v => `<td class="${typeof v === 'number' ? 'n' : ''}">${cell(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>
    <p style="font-size:8pt">Ouvrir une fiche d'anomalie si le volume n'est pas dans l'intervalle de tolérance ; indiquer s'il y a eu des alarmes pendant la période.</p>
    <div class="foot">SPRE Terrain · F7-SPRE-DIR-PR-006 (version adaptable)</div>`;
  UI.pdf(html, `F7_${ctx.emis.nom}_${ctx.type.code}_${p.annee}.pdf`.replace(/[\\/:*?"<>|]/g, '_'), { landscape: true });
}
if (typeof module !== 'undefined') module.exports = { parseF7Sheet };

/* ---------- planning modifiable ligne par ligne : date de prélèvement et durée ----------
   La durée d'une ligne est l'écart avec la date précédente : modifier la date recalcule la durée (et celle de la ligne
   suivante) ; modifier la durée déplace la date (date précédente + durée). 1re ligne : durée initiale saisie. */
const ligneRemplie = r => Calc.num(r.releve) !== null || Calc.num(r.valeur) !== null || (r.biberons || []).some(b => Calc.num(b) !== null) || !!r.sequence || !!r.conforme_manuel;
function planningEditable(shown, prof, res) {
  if (!shown.length) return `<div class="empty">Aucune ligne pour cette année.</div>`;
  return `<p class="muted small" style="margin:0 0 8px">Modification du planning : changez la date (la durée est recalculée depuis la date précédente) ou la durée (la date est déplacée). Une ligne déjà relevée demande un motif.</p>
  <div class="tbl-wrap"><table class="t"><thead><tr><th>Date du prélèvement</th><th>Période</th><th class="n">Durée (j)</th><th>Relevé</th><th>Conforme</th></tr></thead><tbody>${shown.map((o, i) => {
    const premier = res.indexOf(o) === 0;
    return `<tr data-i="${i}"><td><input type="date" data-c="date" value="${esc(o.row.date || '')}" data-kb="date" style="max-width:180px"></td><td>${esc(o.row.periode || '')}</td>
      <td class="n"><input data-c="duree" value="${o.duree === null || o.duree === undefined ? '' : UI.fmt(o.duree, 2)}" inputmode="decimal" data-kb="num" style="width:90px;text-align:right" title="${premier ? 'Durée initiale (1re ligne)' : 'Écart avec la date précédente'}"></td>
      <td>${ligneRemplie(o.row) ? '<span class="badge b-ok">relevé</span>' : '<span class="muted">prévu</span>'}</td><td>${UI.yn(o.conforme)}</td></tr>`;
  }).join('')}</tbody></table></div>`;
}
function brancherPlanningEditable(el, ctx, shown, res, prof) {
  const jour = 864e5, iso = ms => new Date(ms).toISOString().slice(0, 10);
  el.addEventListener('change', async e => {
    const tr = e.target.closest('tr[data-i]'), c = e.target.dataset.c; if (!tr || !c) return;
    const o = shown[+tr.dataset.i], idx = res.indexOf(o), prev = idx > 0 ? res[idx - 1].row : null;
    let patch;
    if (c === 'date') {
      const d = e.target.value; if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return App.render();
      if (prev && d <= prev.date) { UI.toast(`La date doit être postérieure à la date précédente (${UI.date(prev.date)}).`, 'bad'); return App.render(); }
      const suiv = res[idx + 1]; if (suiv && d >= suiv.row.date) { UI.toast(`La date doit être antérieure à la date suivante (${UI.date(suiv.row.date)}).`, 'bad'); return App.render(); }
      patch = { date: d };
    } else {
      const n = Calc.num(e.target.value);
      if (n === null || n <= 0) { UI.toast('Durée en jours, supérieure à 0.', 'bad'); return App.render(); }
      if (!prev) patch = { duree_init: n };
      else {
        const d = iso(Date.parse(prev.date + 'T12:00:00Z') + Math.round(n) * jour);
        const suiv = res[idx + 1]; if (suiv && d >= suiv.row.date) { UI.toast(`Avec ${Math.round(n)} j, la date (${UI.date(d)}) dépasserait la date suivante (${UI.date(suiv.row.date)}).`, 'bad'); return App.render(); }
        patch = { date: d };
        if (Math.round(n) !== n) UI.toast('Durée arrondie au jour entier : ' + Math.round(n) + ' j.');
      }
    }
    let motif = null;
    if (ligneRemplie(o.row) && patch.date) { motif = await UI.motif('Modifier la date d\'une ligne déjà relevée', `${UI.date(o.row.date)} → ${UI.date(patch.date)} (${o.row.periode || ''})`); if (motif === null) return App.render(); }
    try { await api.save('suivi', Object.assign({ id: o.row.id }, patch), motif ? { motif } : undefined); UI.toast('Planning modifié.', 'ok'); } catch (err) { UI.toast(UI.errMsg(err), 'bad'); }
    App.render();
  });
}

/* ---------- suppression de dates par lot (surveillance affichée) ---------- */
function supprimerDates(ctx, all, p) {
  const L = all.slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
  if (!L.length) return UI.toast('Aucune date pour cette surveillance.');
  const an = String(p.annee);
  const m = UI.modal({ title: `Supprimer des dates · ${ctx.type.nom} · ${ctx.emis.nom || ctx.emis.repere || ''}`, wide: true, body: `
    <div class="form"><div class="fld"><label for="sd-du">Du</label><input type="date" id="sd-du" value="${an}-01-01" data-kb="date"></div><div class="fld"><label for="sd-au">Au</label><input type="date" id="sd-au" value="${an}-12-31" data-kb="date"></div>
      <div class="fld"><label class="chk"><input type="checkbox" id="sd-vides" checked> Seulement les lignes sans relevé (planning)</label></div></div>
    <div class="bar" style="margin:10px 0 6px"><button class="btn sm" id="sd-tout" type="button">Tout cocher</button><button class="btn sm" id="sd-rien" type="button">Tout décocher</button><span class="sp"></span><span id="sd-n" class="muted"></span></div>
    <div class="tbl-wrap" style="max-height:46vh"><table class="t"><thead><tr><th></th><th>Date</th><th>Période</th><th>État</th></tr></thead><tbody id="sd-L"></tbody></table></div>`,
    buttons: [{ label: 'Annuler' }, { label: 'Supprimer les dates cochées', cls: 'danger', onClick: async () => {
      const ids = $$('#sd-L input:checked', m.body).map(x => x.dataset.id); if (!ids.length) { UI.toast('Aucune date cochée.', 'bad'); return false; }
      const remplies = L.filter(r => ids.includes(r.id) && ligneRemplie(r));
      let motif = 'suppression de dates par lot';
      if (remplies.length) { const mo = await UI.motif('Supprimer des lignes déjà relevées', `${remplies.length} ligne(s) relevée(s) parmi les ${ids.length} à supprimer.`); if (mo === null) return false; motif = mo; }
      else if (!await UI.confirm(`Supprimer ${ids.length} date(s) du planning de ${esc(ctx.type.nom)} ?`, { ok: 'Supprimer', title: 'Suppression par lot' })) return false;
      for (const id of ids) await api.remove('suivi', id, { motif });
      UI.toast(ids.length + ' date(s) supprimée(s).', 'ok'); App.render();
    } }] });
  const paint = () => {
    const du = $('#sd-du', m.body).value || '0000', au = $('#sd-au', m.body).value || '9999', vides = $('#sd-vides', m.body).checked;
    const R = L.filter(r => r.date >= du && r.date <= au && (!vides || !ligneRemplie(r)));
    $('#sd-L', m.body).innerHTML = R.map(r => `<tr><td><input type="checkbox" data-id="${esc(r.id)}" checked style="width:22px;height:22px"></td><td>${UI.date(r.date)}</td><td>${esc(r.periode || '')}</td><td>${ligneRemplie(r) ? '<span class="badge b-warn">relevé</span>' : '<span class="muted">prévu</span>'}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">Aucune date dans cette sélection.</td></tr>';
    compte();
  };
  const compte = () => { $('#sd-n', m.body).textContent = $$('#sd-L input:checked', m.body).length + ' date(s) cochée(s)'; };
  ['#sd-du', '#sd-au', '#sd-vides'].forEach(id => $(id, m.body).addEventListener('change', paint));
  $('#sd-L', m.body).addEventListener('change', compte);
  $('#sd-tout', m.body).onclick = () => { $$('#sd-L input', m.body).forEach(x => { x.checked = true; }); compte(); };
  $('#sd-rien', m.body).onclick = () => { $$('#sd-L input', m.body).forEach(x => { x.checked = false; }); compte(); };
  paint();
}
