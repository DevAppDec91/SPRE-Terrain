/* Contrôle d'ambiance : contrôles mensuels d'une installation (points de mesure irradiation RG, contamination F / M)
   - en-tête : installation, mois et année, local, agents (le premier = agent reconnu qui débute le contrôle, + 2 autres), appareils
   - tableau : repère · mesure (pavé numérique + unité) · zonage RP · zone attenante · critère (automatique) · conformité (automatique) · observation
   - cycle : « Nouveau contrôle » (si le dernier est validé) → « Enregistrer » (+ automatique toutes les 10 min) → « Valider » (clôturé)
   - points de contrôle de chaque installation : importés d'Excel (colonne Installation) et repris dans chaque nouveau contrôle */
'use strict';
const AMB_ZONES = ['ZNd', 'ZS', 'ZCV', 'ZCJ'];
const AMB_COLS = ['Repère point de mesure', 'Mesure', 'Zonage radioprotection', 'Zone attenante (oui/non)', 'Critère de conformité', 'Conformité (oui/non)', 'Observation'];
const AMB_AUTO_MS = 10 * 60 * 1000;
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const moisLib = m => { const x = /^(\d{4})-(\d{2})$/.exec(m || ''); return x ? MOIS[+x[2] - 1] + ' ' + x[1] : '—'; };

function ambCalc(l) {
  const unite = l.unite || Calc.uniteDefaut(l.repere);
  const c = Calc.critereAmbiance(l.repere, l.zonage, Calc.natureAmbiance(unite, l.nature));
  return { c, unite, ok: Calc.conformeAmbiance(l.mesure, c, unite) };
}
const ambOui = v => v === true || /^(o|oui|y|yes|1|x)$/i.test(String(v ?? '').trim());
const ambMesureTxt = l => { const u = l.unite || Calc.uniteDefaut(l.repere); return /^<Sd/.test(u) ? u.replace('<Sd', '< Sd') + (String(l.mesure ?? '').trim() ? ' (' + l.mesure + ')' : '') : String(l.mesure ?? '').trim() ? `${l.mesure} ${u}`.trim() : ''; };
function ambBilan(f) {
  const L = (f.lignes || []).filter(l => String(l.repere || '').trim());
  const R = L.map(ambCalc);
  return { n: L.length, nc: R.filter(r => r.ok === false).length, inc: R.filter(r => r.ok === null).length, vides: L.filter(l => !ambMesureTxt(l)).length };
}
const ldf = x => x === null || x === undefined || x === '' ? '—' : UI.fmt(+x, 4);
function matLib(m) { return m ? `${m.designation || 'Appareil'}${m.numero_serie ? ' n° ' + m.numero_serie : ''}` : ''; }
function matPerime(m, date) { return m && m.date_validite && m.date_validite < (date || UI.today()); }
/* appareil sélectionnable : en service et date de validité renseignée et non dépassée */
const matValide = (m, date) => m && m.actif !== 0 && m.actif !== false && !!m.date_validite && m.date_validite >= (date || UI.today());
const enCoursDe = (L, inst) => L.find(f => f.installation_id === inst && f.statut !== 'valide');
const ambAgents = f => (f.agents || []).map(id => Ref.agentNom(Ref.agentOf(id))).filter(Boolean);
const statutBadge = f => f.statut === 'valide' ? '<span class="badge b-ok">Validé</span>' : '<span class="badge b-warn">En cours</span>';

App.route('ambiance', {
  title: p => p.id ? "Contrôle d'ambiance · " + (p.id === 'new' ? 'nouveau contrôle' : 'contrôle') : "Contrôle d'ambiance",
  sub: 'Irradiation (repères RG) et contamination (repères F, M) : critère et conformité calculés',
  async render(v, p) {
    if (p.id) return ficheAmbiance(v, p.id === 'new' ? null : await api.get('ambiance', p.id));
    const [fiches, mats, pts] = await Promise.all([api.list('ambiance'), api.list('materiels'), api.list('ambiance_points')]);
    fiches.sort((a, b) => String(b.mois || '').localeCompare(String(a.mois || '')) || String(b.date || '').localeCompare(String(a.date || '')));
    const enCoursL = fiches.filter(f => f.statut !== 'valide');
    const instF = p.inst || '', ecF = instF ? enCoursDe(fiches, instF) : null;
    v.innerHTML = `<div class="wrap"><div class="bar">
        <select id="a-inst" data-kb="none" style="max-width:320px"><option value="">Toutes les installations</option>${Ref.inst.map(i => `<option value="${esc(i.id)}" ${p.inst === i.id ? 'selected' : ''}>${esc(i.nom)}</option>`).join('')}</select>
        <span class="sp"></span><button class="btn" id="a-xl" data-ro-ok="1">Exporter (Excel)</button>${App.niveau('ambiance') >= 2 ? '<button class="btn" id="a-imp" data-ro-ok="1">Importer (Excel)</button>' : ''}<button class="btn" id="a-pts" data-ro-ok="1">Points de contrôle (${pts.length})</button>
        ${ecF ? `<button class="btn pri" id="a-rep" data-ro-ok="1">Reprendre le contrôle en cours</button>` : ''}
        <button class="btn ${ecF ? '' : 'pri'}" id="a-new" ${ecF ? 'disabled title="Le dernier contrôle de cette installation doit être validé avant d\'en débuter un nouveau."' : ''}>＋ Nouveau contrôle</button></div>
      ${enCoursL.length ? `<p class="muted small" style="margin-top:0">Contrôle(s) en cours : ${enCoursL.map(f => `<a href="#" data-ec="${esc(f.id)}">${esc((Ref.instOf(f.installation_id) || {}).nom || '?')} · ${esc(moisLib(f.mois))}</a>`).join(' · ')}. Un nouveau contrôle d'une installation n'est possible qu'après la validation de son contrôle en cours.</p>` : ''}
      <div id="a-lst"></div></div>`;
    const paint = () => {
      const inst = $('#a-inst', v).value;
      const L = fiches.filter(f => !inst || f.installation_id === inst);
      $('#a-lst', v).innerHTML = UI.table([
        { l: 'Mois', f: f => esc(moisLib(f.mois)) }, { l: 'Installation', f: f => esc((Ref.instOf(f.installation_id) || {}).nom || '—') },
        { l: 'Agents', f: f => esc(ambAgents(f).join(', ') || f.operateur || '') },
        { l: 'Matériel', f: f => [f.materiel_irra, f.materiel_conta].map(id => mats.find(m => m.id === id)).filter(Boolean).map(m => esc(matLib(m))).join('<br>') },
        { l: 'Points', n: 1, f: f => ambBilan(f).n },
        { l: 'Conformité', f: f => { const b = ambBilan(f); return b.nc ? `<span class="badge b-bad">${b.nc} non conforme(s)</span>` : b.n ? '<span class="badge b-ok">Conforme</span>' : '—'; } },
        { l: 'Statut', f: statutBadge }
      ], L, { click: true, empty: fiches.length ? 'Aucun contrôle pour cette installation.' : 'Aucun contrôle : « ＋ Nouveau contrôle ».' });
      $$('#a-lst tr.click', v).forEach(tr => tr.onclick = () => App.go('ambiance', { id: L[+tr.dataset.i].id }));
    };
    $('#a-inst', v).onchange = () => { App.setParams({ inst: $('#a-inst', v).value }); App.render(); };
    $('#a-new', v).onclick = () => App.go('ambiance', { id: 'new', inst: $('#a-inst', v).value });
    if (ecF) $('#a-rep', v).onclick = () => App.go('ambiance', { id: ecF.id });
    $$('[data-ec]', v).forEach(a => a.onclick = e => { e.preventDefault(); App.go('ambiance', { id: a.dataset.ec }); });
    $('#a-pts', v).onclick = () => pointsControle(pts);
    $('#a-xl', v).onclick = () => exporterControles(fiches.filter(f => !$('#a-inst', v).value || f.installation_id === $('#a-inst', v).value), mats);
    if ($('#a-imp', v)) $('#a-imp', v).onclick = () => importerControles(fiches, mats);
    paint();
  }
});

/* ---------- Contrôle ---------- */
async function ficheAmbiance(v, rec) {
  const [mats0, toutes] = await Promise.all([api.list('materiels'), api.list('ambiance')]);
  const auj = UI.today();
  // appareils proposés : validité en cours (l'appareil déjà choisi dans un contrôle existant reste affiché)
  const mats = mats0.filter(m => matValide(m, auj) || (rec && [rec.materiel_irra, rec.materiel_conta].includes(m.id)));
  if (!rec && (App.cur.params || {}).inst) {
    const d = enCoursDe(toutes, App.cur.params.inst);
    if (d) { UI.toast('Un contrôle est déjà en cours pour cette installation : il doit être validé avant d\'en débuter un nouveau.', 'bad', 5000); return App.go('ambiance', { id: d.id }, { replace: true }); }
  }
  const f = rec ? JSON.parse(JSON.stringify(rec)) : { date: auj, mois: auj.slice(0, 7), installation_id: (App.cur.params || {}).inst || '', agents: [App.operatorId()].filter(Boolean), statut: 'en_cours', lignes: [] };
  f.agents = [0, 1, 2].map(i => (f.agents || [])[i] || '');
  if (!f.lignes || !f.lignes.length) f.lignes = [];
  const valide = f.statut === 'valide';
  const ro = valide || App.niveau('ambiance') < 2;
  let modifie = false, derniereSauvegarde = rec ? rec.updated_at : null, idCourant = rec ? rec.id : null;
  // ① Nouveau contrôle : quand le dernier contrôle de l'installation est validé
  const peutNouveau = !!rec && valide && !enCoursDe(toutes, rec.installation_id);

  const agentsOpts = Ref.agents.filter(a => a.actif !== 0 && a.actif !== false || f.agents.includes(a.id)).map(a => ({ v: a.id, l: Ref.agentNom(a) }));
  const matOpts = type => mats.filter(m => m.type === type).map(m => ({ v: m.id, l: matLib(m) + (matPerime(m, auj) ? ' — validité dépassée' : ' — valide jusqu\'au ' + UI.date(m.date_validite)) }));
  const [an0, mo0] = (f.mois || auj.slice(0, 7)).split('-');
  const ans = []; for (let y = +auj.slice(0, 4) + 1; y >= +auj.slice(0, 4) - 5; y--) ans.push(String(y));
  if (!ans.includes(an0)) ans.push(an0);
  const sel = (id, opts, val, vide) => `<select id="${id}" data-kb="none" ${ro ? 'disabled' : ''}>${vide !== false ? `<option value="">${vide || ''}</option>` : ''}${opts.map(o => `<option value="${esc(o.v)}" ${String(o.v) === String(val || '') ? 'selected' : ''}>${esc(o.l)}</option>`).join('')}</select>`;

  v.innerHTML = `<div class="wrap">
    <div class="bar"><button class="btn" id="f-ret" data-ro-ok="1">← Contrôles</button>
      <button class="btn" id="f-new" data-ro-ok="1" ${peutNouveau ? '' : 'disabled'} title="${peutNouveau ? '' : 'Disponible quand le dernier contrôle de l\'installation est validé.'}">① Nouveau contrôle</button>
      <button class="btn" id="f-save" ${ro ? 'disabled' : ''}>② Enregistrer</button>
      <button class="btn pri" id="f-val" ${ro ? 'disabled' : ''}>③ Valider le contrôle</button>
      <span class="sp"></span>
      ${rec ? '<button class="btn" id="f-hist" data-ro-ok="1">Historique</button>' : ''}${ro ? '' : '<button class="btn" id="f-imp">Importer Excel</button>'}<button class="btn" id="f-xl" data-ro-ok="1">Export Excel</button><button class="btn" id="f-pdf" data-ro-ok="1">PDF</button>
      ${valide && App.droits.admin ? '<button class="btn danger" id="f-rouv" data-ro-ok="1">Repasser en cours</button>' : ''}
      ${rec && (!valide || App.droits.admin) ? '<button class="btn danger" id="f-del">Supprimer</button>' : ''}</div>
    <div id="f-etat" class="small" style="margin:-4px 0 10px"></div>
    <div class="card" id="f-head"><div class="form">
      <div class="fld"><label for="h-inst">Installation</label>${sel('h-inst', Ref.inst.map(i => ({ v: i.id, l: i.nom })), f.installation_id, 'Choisir l\'installation…')}</div>
      <div class="fld"><label for="h-mois">Mois et année du contrôle</label><div class="inrow">${sel('h-mois', MOIS.map((m, i) => ({ v: String(i + 1).padStart(2, '0'), l: m })), mo0, false)}${sel('h-an', ans.map(y => ({ v: y, l: y })), an0, false)}</div></div>
      <div class="fld"><label for="h-ag0">Agent qui a débuté le contrôle</label>${sel('h-ag0', agentsOpts, f.agents[0], 'Agent…')}</div>
      <div class="fld"><label for="h-ag1">2ᵉ agent (facultatif)</label>${sel('h-ag1', agentsOpts, f.agents[1], '—')}</div>
      <div class="fld"><label for="h-ag2">3ᵉ agent (facultatif)</label>${sel('h-ag2', agentsOpts, f.agents[2], '—')}</div>
      <div class="fld"><label for="h-mi">Appareil de mesure — irradiation</label>${sel('h-mi', matOpts('irradiation'), f.materiel_irra, 'Choisir l\'appareil…')}</div>
      <div class="fld"><label for="h-mc">Appareil de mesure — contamination</label>${sel('h-mc', matOpts('contamination'), f.materiel_conta, 'Choisir l\'appareil…')}</div>
      <div class="fld wide"><label for="h-com">Commentaire</label><textarea id="h-com" rows="2" ${ro ? 'disabled' : ''}>${esc(f.commentaire || '')}</textarea></div>
    </div><div id="f-mat" class="small muted" style="margin-top:6px"></div></div>
    <div class="card" style="margin-top:14px"><div class="bar" style="margin:0 0 8px"><b>Points de mesure</b><span class="sp"></span><span id="f-bilan"></span></div>
      <div class="tbl-wrap" style="max-height:none"><table class="t amb"><thead><tr>${AMB_COLS.map(c => `<th>${esc(c)}</th>`).join('')}<th></th></tr></thead><tbody id="f-L"></tbody></table></div>
      ${ro ? '' : `<div class="bar" style="margin-top:8px"><button class="btn" id="f-add">＋ Point de mesure</button><button class="btn" id="f-reprise">Reprendre les points de l'installation</button><span class="muted small">RG… : irradiation (critère selon le zonage) · F… / M… : contamination (α ou β/γ). Touchez une mesure pour le pavé numérique et l'unité.</span></div>`}</div></div>`;
  const etat = () => {
    $('#f-etat', v).innerHTML = valide ? `${statutBadge(f)} Contrôle clôturé le ${UI.dateTime(f.valide_le)}${f.valide_par ? ' par ' + esc(f.valide_par) : ''} : plus de modification possible${App.droits.admin ? '' : ' (seul le mode administrateur peut le repasser en cours)'}.`
      : `${statutBadge(f)} ${derniereSauvegarde ? 'Enregistré : ' + UI.dateTime(derniereSauvegarde) : 'Pas encore enregistré'}${modifie ? ' · <b>modifications non enregistrées</b>' : ''} · enregistrement automatique toutes les 10 minutes.`;
  };
  const marquer = () => { if (!modifie) { modifie = true; etat(); } App.dirty = true; };

  /* ---- lignes ---- */
  const ligneHtml = (l, i) => {
    const { c, ok, unite } = ambCalc(l), txt = ambMesureTxt(l);
    return `<tr data-i="${i}">
      <td><input data-c="repere" value="${esc(l.repere || '')}" style="min-width:90px" placeholder="RG1, F1, M1…" ${ro ? 'disabled' : ''}></td>
      <td><button type="button" class="btn mes" data-mes="${i}" data-ro-ok="1" ${ro ? 'disabled' : ''} style="min-width:120px;justify-content:flex-start">${txt ? esc(txt) : '<span class="muted">Saisir…</span>'}</button></td>
      <td><select data-c="zonage" data-kb="none" ${ro ? 'disabled' : ''}><option value=""></option>${AMB_ZONES.map(z => `<option ${l.zonage === z ? 'selected' : ''}>${z}</option>`).join('')}</select></td>
      <td><div class="seg" data-c="attenante">${['Oui', 'Non'].map(x => `<button type="button" data-v="${x}" ${ro ? 'disabled' : ''} class="${(ambOui(l.attenante) ? 'Oui' : 'Non') === x ? 'on' : ''}">${x}</button>`).join('')}</div></td>
      <td>${c.type === 'conta' && !/^<Sd/.test(unite) ? `<div class="seg" data-c="nature">${[['a', 'α'], ['bg', 'β/γ']].map(([k, t]) => `<button type="button" data-v="${k}" ${ro ? 'disabled' : ''} class="${(l.nature === 'a' ? 'a' : 'bg') === k ? 'on' : ''}">${t}</button>`).join('')}</div> ` : ''}<span class="${c.seuil === null ? 'muted' : ''}">${esc(c.lib)}</span></td>
      <td>${ok === true ? '<span class="badge b-ok">OUI</span>' : ok === false ? '<span class="badge b-bad">NON</span>' : '<span class="muted">—</span>'}</td>
      <td><input data-c="observation" value="${esc(l.observation || '')}" style="min-width:160px" ${ro ? 'disabled' : ''}></td>
      <td>${ro ? '' : `<button class="ibtn sm" data-del="${i}" title="Supprimer le point">✕</button>`}</td></tr>`;
  };
  const bilan = () => { const b = ambBilan(f); $('#f-bilan', v).innerHTML = `${b.n} point(s)` + (b.nc ? ` · <span class="badge b-bad">${b.nc} non conforme(s)</span>` : b.n && !b.inc ? ' · <span class="badge b-ok">tous conformes</span>' : '') + (b.inc ? ` · <span class="muted">${b.inc} sans mesure ou sans critère</span>` : ''); };
  const paint = () => { $('#f-L', v).innerHTML = f.lignes.length ? f.lignes.map(ligneHtml).join('') : `<tr><td colspan="8" class="muted">Aucun point : « ＋ Point de mesure », « Reprendre les points de l'installation » ou « Importer Excel ».</td></tr>`; bilan(); };
  const repeindre = i => { const tr = $(`#f-L tr[data-i="${i}"]`, v); const foc = document.activeElement && document.activeElement.dataset.c; tr.outerHTML = ligneHtml(f.lignes[i], i); bilan();
    if (foc) { const el = $(`#f-L tr[data-i="${i}"] [data-c="${foc}"]`, v); if (el && el.tagName === 'INPUT') { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } } };
  const matInfo = () => {
    $('#f-mat', v).innerHTML = [$('#h-mi', v).value, $('#h-mc', v).value].map(id => mats.find(m => m.id === id)).filter(Boolean).map(m => `<div>${esc(matLib(m))} : ${m.type === 'irradiation' ? `LD γ ${ldf(m.ld_gamma)} µSv/h` : `LD α ${ldf(m.ld_alpha)} · LD β ${ldf(m.ld_beta)} Bq/cm² · référence ${esc(m.ref_radioelement || '—')}`}
      · validité ${m.date_validite ? UI.date(m.date_validite) : '—'} ${matPerime(m, auj) ? '<span class="badge b-bad">validité dépassée</span>' : ''}</div>`).join('');
  };
  const pointsInstallation = async (inst, silencieux) => {
    const P = (await api.list('ambiance_points', { where: { installation_id: inst } })).sort((a, b) => (+a.ordre || 0) - (+b.ordre || 0));
    if (!P.length) { if (!silencieux) UI.toast("Aucun point de contrôle configuré pour cette installation (liste des contrôles → Points de contrôle).", 'bad', 5000); return; }
    const deja = f.lignes.filter(l => String(l.repere || '').trim()).length;
    if (deja && !await UI.confirm(`Remplacer les ${deja} point(s) saisis par les ${P.length} point(s) configurés pour l'installation ?`, { ok: 'Remplacer' })) return;
    f.lignes = P.map(p => ({ repere: p.repere, mesure: '', unite: p.unite || Calc.uniteDefaut(p.repere), zonage: p.zonage || '', attenante: ambOui(p.attenante) ? 'Oui' : 'Non', nature: p.nature === 'a' ? 'a' : 'bg', observation: p.observation || '' }));
    paint(); marquer(); UI.toast(P.length + ' point(s) de l\'installation repris.', 'ok');
  };

  /* ---- lecture / enregistrement ---- */
  const lire = () => {
    f.installation_id = $('#h-inst', v).value; f.mois = $('#h-an', v).value + '-' + $('#h-mois', v).value;
    f.agents = ['#h-ag0', '#h-ag1', '#h-ag2'].map(s => $(s, v).value).filter((x, i, a) => x && a.indexOf(x) === i);
    f.materiel_irra = $('#h-mi', v).value || null; f.materiel_conta = $('#h-mc', v).value || null; f.commentaire = $('#h-com', v).value.trim();
    f.operateur = f.agents.map(id => Ref.agentNom(Ref.agentOf(id))).filter(Boolean).join(', ');
    f.lignes = f.lignes.filter(l => String(l.repere || '').trim() || String(l.mesure ?? '').trim() || String(l.observation || '').trim())
      .map(l => Object.assign({}, l, { attenante: ambOui(l.attenante) ? 'Oui' : 'Non', nature: Calc.natureAmbiance(l.unite, l.nature) === 'a' ? 'a' : 'bg', unite: l.unite || Calc.uniteDefaut(l.repere) }));
    return f;
  };
  const enregistrer = async ({ silencieux, statut } = {}) => {
    lire();
    if (!f.installation_id) { if (!silencieux) UI.toast("Choisir l'installation.", 'bad'); return null; }
    const o = { installation_id: f.installation_id, date: f.date || auj, mois: f.mois, agents: f.agents, operateur: f.operateur, materiel_irra: f.materiel_irra, materiel_conta: f.materiel_conta,
      lignes: f.lignes, commentaire: f.commentaire, statut: statut || 'en_cours' };
    if (statut === 'valide') Object.assign(o, { valide_par: App.operatorName() || f.operateur, valide_le: new Date().toISOString() });
    const s = await api.save('ambiance', idCourant ? Object.assign({ id: idCourant }, o) : o);
    idCourant = s.id; derniereSauvegarde = s.updated_at || new Date().toISOString(); modifie = false; App.dirty = false;
    App.setParams({ id: s.id }); if (!silencieux) etat();
    return s;
  };
  if (!ro) {
    App.pageTimer(async () => { if (modifie) { try { await enregistrer({ silencieux: true }); etat(); UI.toast('Contrôle enregistré automatiquement.'); } catch (e) { UI.toast(UI.errMsg(e), 'bad'); } } }, AMB_AUTO_MS);
    App.avantQuitter(async () => { if (modifie && $('#h-inst', v) && $('#h-inst', v).value) await enregistrer({ silencieux: true }); });
  }

  /* ---- événements ---- */
  const head = $('#f-head', v);
  head.addEventListener('change', async e => {
    if (e.target.id === 'h-inst' && e.target.value) {
      const d = enCoursDe(toutes, e.target.value);
      if (d && d.id !== idCourant) {
        e.target.value = f.installation_id || '';
        if (await UI.confirm(`Un contrôle est déjà en cours pour ${esc((Ref.instOf(d.installation_id) || {}).nom || '')} (${esc(moisLib(d.mois))}). Il doit être validé avant d'en débuter un nouveau. Ouvrir le contrôle en cours ?`, { ok: 'Ouvrir le contrôle en cours', title: 'Contrôle en cours' })) { modifie = false; App.go('ambiance', { id: d.id }, { replace: true }); }
        return;
      }
    }
    marquer(); matInfo();
    if (e.target.id === 'h-inst' && e.target.value && !f.lignes.some(l => String(l.repere || '').trim())) await pointsInstallation(e.target.value, true);
  });
  head.addEventListener('input', marquer);
  const tb = $('#f-L', v);
  tb.addEventListener('input', e => {
    const tr = e.target.closest('tr[data-i]'), k = e.target.dataset.c; if (!tr || !k) return;
    const i = +tr.dataset.i; f.lignes[i][k] = e.target.value; marquer();
    if (k === 'repere') { if (!f.lignes[i].mesure) f.lignes[i].unite = Calc.uniteDefaut(e.target.value); repeindre(i); }
  });
  tb.addEventListener('change', e => { const tr = e.target.closest('tr[data-i]'), k = e.target.dataset.c; if (tr && k === 'zonage') { f.lignes[+tr.dataset.i].zonage = e.target.value; marquer(); repeindre(+tr.dataset.i); } });
  tb.addEventListener('click', async e => {
    if (ro) return;
    const s = e.target.closest('.seg[data-c] button');
    if (s) { const i = +s.closest('tr').dataset.i; f.lignes[i][s.parentElement.dataset.c] = s.dataset.v; marquer(); repeindre(i); return; }
    const m = e.target.closest('[data-mes]');
    if (m) { const i = +m.dataset.mes, r = await paveMesure(f.lignes[i]); if (r) { Object.assign(f.lignes[i], r); marquer(); repeindre(i); } return; }
    const d = e.target.closest('[data-del]');
    if (d) { f.lignes.splice(+d.dataset.del, 1); marquer(); paint(); }
  });
  if (!ro) {
    $('#f-add', v).onclick = () => { const prec = f.lignes[f.lignes.length - 1] || {}; f.lignes.push({ repere: '', mesure: '', unite: '', zonage: prec.zonage || '', attenante: 'Non', nature: 'bg', observation: '' }); marquer(); paint(); const L = $$('#f-L [data-c=repere]', v); L[L.length - 1].focus(); };
    $('#f-reprise', v).onclick = () => { const inst = $('#h-inst', v).value; if (!inst) return UI.toast("Choisir d'abord l'installation.", 'bad'); pointsInstallation(inst); };
    $('#f-save', v).onclick = async () => { try { if (await enregistrer()) UI.toast('Contrôle enregistré.', 'ok'); } catch (e) { UI.toast(UI.errMsg(e), 'bad'); } };
    $('#f-val', v).onclick = async () => {
      lire();
      const manque = [];
      if (!f.installation_id) manque.push("l'installation"); if (!f.agents.length) manque.push("l'agent");
      const horsVal = [f.materiel_irra, f.materiel_conta].map(id => mats0.find(m => m.id === id)).filter(m => m && !matValide(m, auj));
      if (horsVal.length) manque.push('un appareil dont la validité est en cours (à la place de ' + horsVal.map(matLib).join(', ') + ')'); if (!f.materiel_irra && !f.materiel_conta) manque.push("l'appareil de mesure");
      const b = ambBilan(f); if (!b.n) manque.push('au moins un point de mesure');
      if (manque.length) return UI.info('Validation impossible', `<p>À compléter : ${manque.join(', ')}.</p>`);
      const perime = [f.materiel_irra, f.materiel_conta].map(id => mats.find(m => m.id === id)).filter(m => matPerime(m, auj));
      const avert = [b.vides ? `${b.vides} point(s) sans mesure` : '', b.nc ? `${b.nc} point(s) non conforme(s)` : '', perime.length ? 'validité dépassée : ' + perime.map(matLib).join(', ') : ''].filter(Boolean);
      if (!await UI.confirm(`Valider le contrôle de ${esc((Ref.instOf(f.installation_id) || {}).nom || '')} (${esc(moisLib(f.mois))}, ${b.n} point(s)) ? Il sera clôturé : plus aucune modification possible (sauf mode administrateur).${avert.length ? '<br><br><b>Attention :</b> ' + avert.map(esc).join(' · ') : ''}`, { ok: 'Valider et clôturer', title: 'Validation du contrôle' })) return;
      try { await enregistrer({ statut: 'valide' }); UI.toast('Contrôle validé et clôturé.', 'ok'); App.render(); } catch (e) { UI.toast(UI.errMsg(e), 'bad'); }
    };
    $('#f-imp', v).onclick = async () => {
      const x = await lireExcel(); if (!x) return;
      const T = ambLireTableau(x.sheets);
      if (!T.length) return UI.info('Import impossible', `<p>Aucune ligne reconnue. Colonnes attendues : ${['Installation (facultatif)', ...AMB_COLS].map(esc).join(', ')} ; la ligne d'en-tête contient « Repère ».</p>`);
      const insts = [...new Set(T.map(l => l.installation).filter(Boolean))];
      if (insts.length && !$('#h-inst', v).value) { const i = Ref.inst.find(z => UI.norm(z.nom) === UI.norm(insts[0])); if (i) $('#h-inst', v).value = i.id; }
      const cur = $('#h-inst', v).value, nomCur = (Ref.instOf(cur) || {}).nom;
      const L = T.filter(l => !l.installation || !nomCur || UI.norm(l.installation) === UI.norm(nomCur));
      if (!L.length) return UI.info('Import', `<p>Le fichier ne contient pas de point pour l'installation ${esc(nomCur || '')} (installations du fichier : ${insts.map(esc).join(', ')}).</p>`);
      const garder = f.lignes.filter(l => String(l.repere || '').trim());
      const rempl = !garder.length || await UI.confirm(`${L.length} point(s) lus dans « ${esc(x.name)} ». Remplacer les ${garder.length} point(s) déjà saisis ?`, { ok: 'Remplacer', title: 'Import Excel' });
      f.lignes = (rempl ? [] : garder).concat(L.map(l => { const o = Object.assign({}, l); delete o.installation; return o; })); paint(); marquer(); matInfo();
      UI.toast(L.length + ' point(s) importé(s) : critères et conformités recalculés.', 'ok', 5000);
    };
  }
  $('#f-ret', v).onclick = () => App.go('ambiance', { inst: f.installation_id }, { replace: true });
  $('#f-new', v).onclick = () => { if (peutNouveau) App.go('ambiance', { id: 'new', inst: f.installation_id }, { replace: true }); };
  if (rec) {
    $('#f-hist', v).onclick = () => UI.historique('ambiance', rec.id, "Contrôle d'ambiance " + moisLib(rec.mois));
    const del = $('#f-del', v);
    if (del) del.onclick = async () => {
      const motif = await UI.motif("Supprimer le contrôle d'ambiance", `${esc((Ref.instOf(rec.installation_id) || {}).nom || '')} · ${esc(moisLib(rec.mois))} (${ambBilan(rec).n} point(s)).`); if (motif === null) return;
      modifie = false; await api.remove('ambiance', rec.id, { motif }); UI.toast('Contrôle supprimé.'); App.go('ambiance', { inst: rec.installation_id }, { replace: true });
    };
  }
  const rouv = $('#f-rouv', v);
  if (rouv) rouv.onclick = async () => {
    const motif = await UI.motif('Repasser le contrôle « en cours »', `Contrôle validé le ${UI.dateTime(f.valide_le)}${f.valide_par ? ' par ' + esc(f.valide_par) : ''}.`); if (motif === null) return;
    try { await api.save('ambiance', { id: rec.id, statut: 'en_cours', valide_par: null, valide_le: null }, { motif }); UI.toast('Contrôle repassé en cours.', 'ok'); App.render(); } catch (e) { UI.toast(UI.errMsg(e), 'bad'); }
  };
  $('#f-xl', v).onclick = () => { if (!ro) lire(); api.writeExcel(ambNom(f) + '.xlsx', [{ name: "Contrôle d'ambiance", cols: [24, 16, 18, 12, 30, 12, 36], rows: ambLignesExport(f) }]); };
  $('#f-pdf', v).onclick = () => { if (!ro) lire(); pdfAmbiance(f, mats); };
  matInfo(); etat(); paint();
  if (!rec && f.installation_id) await pointsInstallation(f.installation_id, true);
}

/* ---------- Pavé numérique de saisie d'une mesure, avec l'unité ---------- */
function paveMesure(l) {
  return new Promise(res => {
    let val = String(l.mesure ?? '').trim(), unite = l.unite || Calc.uniteDefaut(l.repere) || 'µSv/h', fini = false;
    const touches = ['7', '8', '9', '4', '5', '6', '1', '2', '3', ',', '0', '⌫'];
    const m = UI.modal({ title: 'Mesure · ' + (l.repere || 'point'), body: `
      <div class="pave-aff" id="pv-aff"></div>
      <div class="pave">${touches.map(t => `<button type="button" class="btn" data-t="${t}">${t}</button>`).join('')}<button type="button" class="btn" data-t="<">&lt; (inférieur à)</button><button type="button" class="btn" data-t="C">Effacer</button></div>
      <div class="lbl" style="margin:12px 0 6px">Unité</div><div class="seg pave-u">${Calc.UNITES_AMBIANCE.map(u => `<button type="button" data-u="${esc(u)}">${esc(u.replace('<Sd', '< Sd'))}</button>`).join('')}</div>
      <p class="muted small" style="margin-bottom:0">« < Sd α » / « < Sd β » : résultat inférieur au seuil de décision (contamination), valeur facultative.</p>`,
      buttons: ['|', { label: 'Annuler' }, { label: 'OK', cls: 'pri', onClick: () => { fini = true; res({ mesure: val, unite, ...(/^<Sd/.test(unite) ? { nature: Calc.natureAmbiance(unite, l.nature) } : {}) }); } }],
      onClose: () => { if (!fini) res(null); } });
    m.el.dataset.roOk = 1;
    const peindre = () => { $('#pv-aff', m.body).textContent = (val || (/^<Sd/.test(unite) ? '' : '0')) + ' ' + unite.replace('<Sd', '< Sd'); $$('.pave-u button', m.body).forEach(b => b.classList.toggle('on', b.dataset.u === unite)); };
    m.body.addEventListener('click', e => {
      const t = e.target.closest('[data-t]'), u = e.target.closest('[data-u]');
      if (t) { const k = t.dataset.t; if (k === '⌫') val = val.slice(0, -1); else if (k === 'C') val = ''; else if (k === '<') val = val.startsWith('<') ? val.slice(1) : '<' + val; else if (k === ',') { if (!val.includes(',')) val = (val.replace('<', '') ? val : val + '0') + ','; } else val += k; }
      if (u) unite = u.dataset.u;
      peindre();
    });
    peindre();
  });
}

/* ---------- Points de contrôle des installations (configuration importée d'Excel) ---------- */
const AMB_PTS_ENTETE = ['Installation', 'Repère point de mesure', 'Zonage radioprotection', 'Zone attenante (oui/non)', 'Critère (alpha / bêta-gamma)', 'Unité', 'Observation'];
function pointsControle(pts) {
  const parInst = Ref.inst.map(i => ({ i, n: pts.filter(p => p.installation_id === i.id).length })).filter(x => x.n);
  const peut = App.niveau('ambiance') >= 2;
  const m = UI.modal({ title: "Points de contrôle d'ambiance des installations", wide: true, body: `
    <p class="muted" style="margin-top:0">Liste des points de chaque installation, reprise automatiquement dans chaque nouveau contrôle. Fichier Excel : une ligne par point avec les colonnes <b>Installation</b>, Repère point de mesure, Zonage radioprotection, Zone attenante (oui/non), Critère (alpha ou bêta/gamma, facultatif), Unité (facultatif), Observation. L'installation concernée est indiquée dans la colonne Installation ; l'import remplace les points des installations présentes dans le fichier.</p>
    ${parInst.length ? UI.table([{ l: 'Installation', f: x => esc(x.i.nom) }, { l: 'Points', n: 1, f: x => x.n }, { l: 'Repères', f: x => esc(pts.filter(p => p.installation_id === x.i.id).sort((a, b) => (+a.ordre || 0) - (+b.ordre || 0)).map(p => p.repere).join(', ')) }], parInst) : '<div class="empty">Aucun point configuré.</div>'}`,
    buttons: [{ label: 'Modèle Excel', onClick: () => { api.writeExcel('Modele_points_controle_ambiance.xlsx', [{ name: 'Points de contrôle', cols: [22, 18, 14, 14, 18, 12, 30], rows: [AMB_PTS_ENTETE, ['EXEMPLE OSIRIS', 'RG1', 'ZS', 'Non', '', 'µSv/h', 'Entrée du hall'], ['EXEMPLE OSIRIS', 'F1', 'ZS', 'Non', 'bêta-gamma', 'Bq/cm²', 'Frottis sol']] }]); return false; } },
      { label: 'Exporter', onClick: () => { api.writeExcel('Points_controle_ambiance.xlsx', [{ name: 'Points de contrôle', cols: [22, 18, 14, 14, 18, 12, 30], rows: [AMB_PTS_ENTETE, ...pts.slice().sort((a, b) => String(a.installation_id).localeCompare(String(b.installation_id)) || (+a.ordre || 0) - (+b.ordre || 0)).map(p => [(Ref.instOf(p.installation_id) || {}).nom || '', p.repere, p.zonage || '', ambOui(p.attenante) ? 'Oui' : 'Non', Calc.typeAmbiance(p.repere) === 'conta' ? (p.nature === 'a' ? 'alpha' : 'bêta-gamma') : '', p.unite || '', p.observation || ''])] }]); return false; } },
      '|', { label: 'Fermer' }, ...(peut ? [{ label: 'Importer (Excel)', cls: 'pri', onClick: async () => { await importerPoints(pts); } }] : [])] });
  m.el.dataset.roOk = 1;
}
async function importerPoints(pts) {
  const x = await lireExcel(); if (!x) return;
  const T = ambLireTableau(x.sheets).filter(l => l.repere);
  if (!T.length) return UI.info('Import impossible', "<p>Aucun point reconnu : la ligne d'en-tête doit contenir « Repère » (et « Installation »).</p>");
  let defaut = null;
  if (T.some(l => !l.installation)) {
    const r = await new Promise(res => { let ok = false; UI.modal({ title: 'Installation concernée', body: `<p>Certaines lignes n'indiquent pas d'installation. Installation à utiliser pour ces lignes :</p><select id="pi-i" data-kb="none">${Ref.inst.map(i => `<option value="${esc(i.id)}">${esc(i.nom)}</option>`).join('')}</select>`,
      buttons: [{ label: 'Annuler' }, { label: 'Continuer', cls: 'pri', onClick: mm => { ok = true; res($('#pi-i', mm.body).value); } }], onClose: () => { if (!ok) res(null); } }); });
    if (!r) return; defaut = r;
  }
  const inconnues = new Set(), parInst = new Map();
  for (const l of T) {
    const inst = l.installation ? Ref.inst.find(i => UI.norm(i.nom) === UI.norm(l.installation)) : Ref.instOf(defaut);
    if (!inst) { inconnues.add(l.installation); continue; }
    if (!parInst.has(inst.id)) parInst.set(inst.id, []);
    parInst.get(inst.id).push(l);
  }
  if (!parInst.size) return UI.info('Import impossible', `<p>Installations inconnues : ${[...inconnues].map(esc).join(', ')}.</p>`);
  if (!await UI.confirm(`Importer ${[...parInst.values()].reduce((s, L) => s + L.length, 0)} point(s) pour ${[...parInst.keys()].map(id => esc(Ref.instOf(id).nom)).join(', ')} ? Les points déjà configurés pour ces installations seront remplacés.${inconnues.size ? '<br><br>Installations inconnues ignorées : ' + [...inconnues].map(esc).join(', ') : ''}`, { ok: 'Importer', title: 'Points de contrôle' })) return;
  for (const [id, L] of parInst) {
    for (const p of pts.filter(p => p.installation_id === id)) await api.remove('ambiance_points', p.id);
    await api.saveMany('ambiance_points', L.map((l, k) => ({ installation_id: id, repere: l.repere, zonage: l.zonage, attenante: l.attenante, nature: l.nature, unite: l.unite || Calc.uniteDefaut(l.repere), observation: l.observation, ordre: k + 1 })));
  }
  UI.toast('Points de contrôle importés.', 'ok'); App.render();
}

/* Lecture d'un tableau de points : en-têtes reconnus par leur nom (Installation facultative), sinon les 7 colonnes dans l'ordre */
function ambLireTableau(sheets) {
  const uniteDe = t => { const s = String(t || ''); if (/sd\s*(α|a\b|alpha)/i.test(s)) return '<Sd α'; if (/sd\s*(β|b\b|beta|bêta)/i.test(s)) return '<Sd β'; if (/msv/i.test(s)) return 'mSv/h'; if (/[µu]sv/i.test(s)) return 'µSv/h'; if (/bq/i.test(s)) return 'Bq/cm²'; return ''; };
  for (const sh of sheets || []) {
    const R = sh.rows || [];
    const h = R.findIndex(r => (r || []).some(c => /rep[eè]re/i.test(String(c ?? ''))));
    const H = h >= 0 ? R[h].map(c => UI.norm(c)) : [];
    const avecNoms = H.some(x => /installation/.test(x));
    const col = (re, def) => { const i = H.findIndex(x => re.test(x)); return i >= 0 ? i : (avecNoms ? -1 : def); };
    const C = { installation: H.findIndex(x => /installation/.test(x)), repere: col(/repere/, 0), mesure: col(/^mesure|valeur/, 1), unite: col(/unite/, -1), attenante: col(/attenante/, 3),
      zonage: col(/zonage|zone rp|^zone$/, 2), critere: col(/critere|nature/, 4), observation: col(/observ/, 6) };
    const L = [];
    for (const r of R.slice(h + 1)) {
      const g = k => C[k] >= 0 ? (r || [])[C[k]] : null;
      const rep = String(g('repere') ?? '').trim(); if (!rep) continue;
      const brut = g('mesure'), txt = brut === null || brut === undefined ? '' : String(brut).trim();
      const unite = uniteDe(g('unite')) || uniteDe(txt) || Calc.uniteDefaut(rep);
      const mesure = /^<\s*sd/i.test(txt) ? '' : txt.replace(/[^\d.,<\-eE]/g, '').replace(/[eE]$/, '').replace('.', ',').replace(/^,|,$/g, '');
      const z = String(g('zonage') ?? '').trim(), zz = AMB_ZONES.find(x => x.toUpperCase() === z.toUpperCase().replace(/^ZNC$/, 'ZND'));
      L.push({ installation: String(g('installation') ?? '').trim(), repere: rep, mesure, unite, zonage: zz || z, attenante: ambOui(g('attenante')) ? 'Oui' : 'Non',
        nature: /alpha|α/i.test(String(g('critere') ?? '')) || unite === '<Sd α' ? 'a' : 'bg', observation: String(g('observation') ?? '').trim() });
    }
    if (L.length) return L;
  }
  return [];
}
function ambLignesExport(f) {
  return [AMB_COLS, ...(f.lignes || []).map(l => { const { c, ok } = ambCalc(l); return [l.repere || '', ambMesureTxt(l), l.zonage || '', ambOui(l.attenante) ? 'Oui' : 'Non', c.lib, ok === true ? 'Oui' : ok === false ? 'Non' : '', l.observation || '']; })];
}
const ambNom = f => `Controle_ambiance_${((Ref.instOf(f.installation_id) || {}).nom || 'installation').replace(/[^\w-]+/g, '_')}_${f.mois || f.date || ''}`;
async function pdfAmbiance(f, mats) {
  const logo = await UI.logoUrl(), inst = (Ref.instOf(f.installation_id) || {}).nom || '';
  const M = [f.materiel_irra, f.materiel_conta].map(id => mats.find(m => m.id === id)).filter(Boolean);
  const rows = ambLignesExport(f).slice(1);
  const html = `<div class="ph">${logo ? `<img src="${logo}">` : ''}<div><div class="k">Radioprotection</div><h1>Contrôle d'ambiance · ${esc(moisLib(f.mois))}</h1></div></div>
    <p><b>Installation :</b> ${esc(inst)} · <b>Agents :</b> ${esc(ambAgents(f).join(', ') || f.operateur || '')} · <b>Statut :</b> ${f.statut === 'valide' ? `validé le ${UI.dateTime(f.valide_le)}${f.valide_par ? ' par ' + esc(f.valide_par) : ''}` : 'en cours'}</p>
    ${M.length ? `<p><b>Matériel :</b> ${M.map(m => `${esc(matLib(m))} (${m.type === 'irradiation' ? 'LD γ ' + ldf(m.ld_gamma) + ' µSv/h' : 'LD α ' + ldf(m.ld_alpha) + ' / β ' + ldf(m.ld_beta) + ' Bq/cm², réf. ' + esc(m.ref_radioelement || '—')}, validité ${UI.date(m.date_validite)})`).join(' · ')}</p>` : ''}
    <table><thead><tr>${AMB_COLS.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((x, i) => `<td ${i === 5 && x === 'Non' ? 'style="background:#fde2e2;font-weight:700"' : ''}>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table>
    ${f.commentaire ? `<p><b>Commentaire :</b> ${esc(f.commentaire)}</p>` : ''}
    <div class="foot">Édité le ${UI.date(UI.today())} · SPRE Terrain</div>`;
  UI.pdf(html, ambNom(f) + '.pdf', { landscape: true });
}

/* ---------- Tableau Excel des contrôles : une ligne par point de mesure (export / import) ---------- */
const AMB_TAB = ['Installation', 'Mois (AAAA-MM)', 'Statut (En cours / Validé)', 'Agents (séparés par ;)', 'Appareil irradiation (n° de série)', 'Appareil contamination (n° de série)',
  'Repère point de mesure', 'Mesure', 'Unité', 'Zonage radioprotection', 'Zone attenante (oui/non)', 'Critère (alpha / bêta-gamma)', 'Critère de conformité', 'Conformité (oui/non)', 'Observation', 'Validé le', 'Validé par'];
function exporterControles(L, mats) {
  const ns = id => (mats.find(m => m.id === id) || {}).numero_serie || '';
  const rows = [AMB_TAB];
  for (const f of L.slice().sort((a, b) => String(a.mois).localeCompare(String(b.mois)))) {
    const base = [(Ref.instOf(f.installation_id) || {}).nom || '', f.mois || '', f.statut === 'valide' ? 'Validé' : 'En cours', ambAgents(f).join(' ; '), ns(f.materiel_irra), ns(f.materiel_conta)];
    const fin = [f.valide_le ? String(f.valide_le).slice(0, 10) : '', f.valide_par || ''];
    const lignes = (f.lignes || []).length ? f.lignes : [{}];
    for (const l of lignes) {
      const { c, ok, unite } = l.repere ? ambCalc(l) : { c: { lib: '' }, ok: null, unite: '' };
      rows.push([...base, l.repere || '', /^<Sd/.test(unite) ? '' : (l.mesure ?? ''), unite ? unite.replace('<Sd', '< Sd') : '', l.zonage || '', l.repere ? (ambOui(l.attenante) ? 'Oui' : 'Non') : '',
        c.type === 'conta' ? (Calc.natureAmbiance(unite, l.nature) === 'a' ? 'alpha' : 'bêta-gamma') : '', c.lib, ok === true ? 'Oui' : ok === false ? 'Non' : '', l.observation || '', ...fin]);
    }
  }
  api.writeExcel('Controles_ambiance_' + UI.today() + '.xlsx', [{ name: "Contrôles d'ambiance", cols: [20, 10, 10, 26, 16, 16, 14, 10, 9, 10, 10, 12, 26, 10, 28, 11, 18], rows }]);
}
async function importerControles(fiches, mats) {
  const x = await lireExcel(); if (!x) return;
  const sh = x.sheets.find(s => (s.rows || []).some(r => (r || []).some(c => /rep[eè]re/i.test(String(c ?? ''))))); if (!sh) return UI.info('Import impossible', "<p>Aucune ligne d'en-tête avec « Repère ». Utilisez le fichier produit par « Exporter (Excel) ».</p>");
  const R = sh.rows, h = R.findIndex(r => (r || []).some(c => /rep[eè]re/i.test(String(c ?? '')))), H = R[h].map(c => UI.norm(c));
  const col = re => H.findIndex(z => re.test(z));
  const C = { inst: col(/^installation/), mois: col(/^mois/), statut: col(/^statut/), agents: col(/^agents?/), mi: col(/irradiation/), mc: col(/contamination/), repere: col(/repere/), mesure: col(/^mesure/),
    unite: col(/^unite/), zonage: col(/zonage/), att: col(/attenante/), nat: col(/alpha|beta|nature/), obs: col(/observ/), vle: col(/valide le/), vpar: col(/valide par/) };
  if (C.inst < 0 || C.mois < 0) return UI.info('Import impossible', '<p>Colonnes « Installation » et « Mois » obligatoires.</p>');
  const moisDe = v => { if (typeof v === 'number') return new Date(Math.round((v - 25569) * 864e5)).toISOString().slice(0, 7); const t = String(v ?? '').trim(); let m;
    if ((m = /^(\d{4})-(\d{1,2})/.exec(t))) return m[1] + '-' + m[2].padStart(2, '0'); if ((m = /^(\d{1,2})[/.-](\d{4})$/.exec(t))) return m[2] + '-' + m[1].padStart(2, '0');
    const i = MOIS.findIndex(n => UI.norm(t).startsWith(UI.norm(n))); if (i >= 0 && (m = /(\d{4})/.exec(t))) return m[1] + '-' + String(i + 1).padStart(2, '0'); return null; };
  const uniteDe = t => { const z = String(t || ''); if (/sd\s*(α|a\b|alpha)/i.test(z)) return '<Sd α'; if (/sd\s*(β|b\b|beta|bêta)/i.test(z)) return '<Sd β'; if (/msv/i.test(z)) return 'mSv/h'; if (/[µu]sv/i.test(z)) return 'µSv/h'; if (/bq/i.test(z)) return 'Bq/cm²'; return ''; };
  const groupes = new Map(), err = [];
  R.slice(h + 1).forEach((r, k) => {
    const g = c => C[c] >= 0 ? (r || [])[C[c]] : null, lig = h + k + 2;
    const instN = String(g('inst') ?? '').trim(); if (!instN) return;
    const inst = Ref.inst.find(i => UI.norm(i.nom) === UI.norm(instN)); if (!inst) { err.push(`ligne ${lig} : installation « ${instN} » inconnue`); return; }
    const mois = moisDe(g('mois')); if (!mois) { err.push(`ligne ${lig} : mois « ${g('mois') ?? ''} » (AAAA-MM attendu)`); return; }
    const cle = inst.id + '|' + mois;
    if (!groupes.has(cle)) {
      const agents = String(g('agents') ?? '').split(/[;,]/).map(n => n.trim()).filter(Boolean).map(n => Ref.agents.find(a => UI.norm(Ref.agentNom(a)) === UI.norm(n) || UI.norm(a.matricule) === UI.norm(n))).filter(Boolean).map(a => a.id).slice(0, 3);
      const mat = (c, type) => { const ns = String(g(c) ?? '').trim(); if (!ns) return null; const m = mats.find(z => UI.norm(z.numero_serie) === UI.norm(ns) && z.type === type); if (!m) err.push(`ligne ${lig} : appareil ${type} n° « ${ns} » inconnu`); return m ? m.id : null; };
      groupes.set(cle, { installation_id: inst.id, mois, statut: /valid/i.test(String(g('statut') ?? '')) ? 'valide' : 'en_cours', agents, materiel_irra: mat('mi', 'irradiation'), materiel_conta: mat('mc', 'contamination'),
        valide_le: dateIsoAmb(g('vle')), valide_par: String(g('vpar') ?? '').trim() || null, lignes: [] });
    }
    const rep = String(g('repere') ?? '').trim(); if (!rep) return;
    const brut = g('mesure'), txt = brut === null || brut === undefined ? '' : String(brut).trim();
    const unite = uniteDe(g('unite')) || uniteDe(txt) || Calc.uniteDefaut(rep);
    const z = String(g('zonage') ?? '').trim();
    groupes.get(cle).lignes.push({ repere: rep, mesure: txt.replace(/[^\d.,<\-eE]/g, '').replace(/[eE]$/, '').replace('.', ','), unite, zonage: AMB_ZONES.find(q => q.toUpperCase() === z.toUpperCase().replace(/^ZNC$/, 'ZND')) || z,
      attenante: ambOui(g('att')) ? 'Oui' : 'Non', nature: /alpha|α/i.test(String(g('nat') ?? '')) || unite === '<Sd α' ? 'a' : 'bg', observation: String(g('obs') ?? '').trim() });
  });
  if (!groupes.size) return UI.info('Import', `<p>Aucun contrôle à importer.</p>${err.length ? `<ul class="alerts">${err.slice(0, 40).map(e => `<li class="bad">${esc(e)}</li>`).join('')}</ul>` : ''}`);
  const plan = [...groupes.values()].map(gp => {
    const ex = fiches.find(f => f.installation_id === gp.installation_id && f.mois === gp.mois);
    return { gp, ex, action: !ex ? 'créer' : ex.statut === 'valide' && !App.droits.admin ? 'ignoré (contrôle existant validé)' : 'remplacer' };
  });
  const lib = p => `${esc((Ref.instOf(p.gp.installation_id) || {}).nom)} · ${esc(moisLib(p.gp.mois))} · ${p.gp.lignes.length} point(s) · ${p.gp.statut === 'valide' ? 'validé' : 'en cours'}`;
  UI.modal({ title: "Import des contrôles d'ambiance · " + x.name, wide: true, body: `<p>Un contrôle par couple installation / mois. Un contrôle existant en cours est remplacé ; un contrôle validé n'est remplacé qu'en mode administrateur. Un seul contrôle en cours par installation.</p>
      <ul>${plan.map(p => `<li>${lib(p)} : <b>${p.action}</b></li>`).join('')}</ul>${err.length ? `<ul class="alerts">${err.slice(0, 40).map(e => `<li class="bad">${esc(e)}</li>`).join('')}</ul>` : ''}`,
    buttons: [{ label: 'Annuler' }, { label: 'Importer', cls: 'pri', onClick: async () => {
      const ko = []; let n = 0;
      for (const p of plan.filter(q => q.action !== 'ignoré (contrôle existant validé)')) {
        const gp = p.gp, o = Object.assign({}, gp, { operateur: gp.agents.map(id => Ref.agentNom(Ref.agentOf(id))).join(', '), date: gp.mois + '-01' });
        if (o.statut !== 'valide') { o.valide_le = null; o.valide_par = null; } else if (!o.valide_le) o.valide_le = new Date().toISOString();
        try {
          if (p.ex) { if (p.ex.statut === 'valide') await api.save('ambiance', { id: p.ex.id, statut: 'en_cours' }, { motif: 'import Excel' }); await api.save('ambiance', Object.assign({ id: p.ex.id }, o), { motif: 'import Excel' }); }
          else await api.save('ambiance', o, { motif: 'import Excel' });
          n++;
        } catch (e) { ko.push(`${(Ref.instOf(gp.installation_id) || {}).nom} ${moisLib(gp.mois)} : ${UI.errMsg(e)}`); }
      }
      if (ko.length) UI.info('Import partiel', `<p>${n} contrôle(s) importé(s).</p><ul class="alerts">${ko.map(e => `<li class="bad">${esc(e)}</li>`).join('')}</ul>`); else UI.toast(n + ' contrôle(s) importé(s).', 'ok');
      App.render();
    } }] }).el.dataset.roOk = 1;
}
function dateIsoAmb(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return new Date(Math.round((v - 25569) * 864e5)).toISOString();
  const t = String(v).trim(); let m;
  if ((m = /^(\d{4}-\d{2}-\d{2})/.exec(t))) return m[1] + 'T12:00:00.000Z';
  if ((m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/.exec(t))) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}T12:00:00.000Z`;
  return null;
}
