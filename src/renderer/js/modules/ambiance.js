/* Contrôle d'ambiance : fiches de points de mesure (irradiation RG, contamination F / M)
   Colonnes : repère · mesure · zonage RP · zone attenante · critère de conformité (automatique) · conformité (automatique) · observation */
'use strict';
const AMB_ZONES = [{ v: 'ZNd', l: 'ZNd' }, { v: 'ZS', l: 'ZS' }, { v: 'ZCV', l: 'ZCV' }, { v: 'ZCJ', l: 'ZCJ' }];
const AMB_COLS = ['Repère point de mesure', 'Mesure', 'Zonage radioprotection', 'Zone attenante (oui/non)', 'Critère de conformité', 'Conformité (oui/non)', 'Observation'];

function ambCalc(l) {
  const c = Calc.critereAmbiance(l.repere, l.zonage, l.nature);
  return { c, ok: Calc.conformeAmbiance(l.mesure, c) };
}
const ambOui = v => v === true || /^(o|oui|y|yes|1|x)$/i.test(String(v ?? '').trim());
function ambBilan(f) {
  const L = (f.lignes || []).filter(l => String(l.repere || '').trim());
  const R = L.map(ambCalc);
  return { n: L.length, nc: R.filter(r => r.ok === false).length, inc: R.filter(r => r.ok === null).length };
}
const ldf = x => x === null || x === undefined || x === '' ? '—' : UI.fmt(+x, 4);
function matLib(m) { return m ? `${m.designation || 'Appareil'}${m.numero_serie ? ' n° ' + m.numero_serie : ''}` : ''; }
function matPerime(m, date) { return m && m.date_validite && m.date_validite < (date || UI.today()); }

App.route('ambiance', {
  title: p => p.id ? "Contrôle d'ambiance · fiche" : "Contrôle d'ambiance",
  sub: 'Irradiation (repères RG) et contamination (repères F, M) : critère et conformité calculés',
  async render(v, p) {
    if (p.id) return ficheAmbiance(v, p.id === 'new' ? null : await api.get('ambiance', p.id));
    const [fiches, mats] = await Promise.all([api.list('ambiance'), api.list('materiels')]);
    fiches.sort((a, b) => String(b.date).localeCompare(String(a.date)));
    v.innerHTML = `<div class="wrap"><div class="bar">
        <select id="a-inst" data-kb="none" style="max-width:320px"><option value="">Toutes les installations</option>${Ref.inst.map(i => `<option value="${esc(i.id)}" ${p.inst === i.id ? 'selected' : ''}>${esc(i.nom)}</option>`).join('')}</select>
        <span class="sp"></span><button class="btn pri" id="a-new">＋ Nouvelle fiche</button></div><div id="a-lst"></div></div>`;
    const paint = () => {
      const inst = $('#a-inst', v).value;
      const L = fiches.filter(f => !inst || f.installation_id === inst);
      $('#a-lst', v).innerHTML = UI.table([
        { l: 'Date', f: f => UI.date(f.date) }, { l: 'Installation', f: f => esc((Ref.instOf(f.installation_id) || {}).nom || '—') }, { l: 'Local / lieu', k: 'local' },
        { l: 'Opérateur', k: 'operateur' },
        { l: 'Matériel', f: f => [f.materiel_irra, f.materiel_conta].map(id => mats.find(m => m.id === id)).filter(Boolean).map(m => esc(matLib(m))).join('<br>') },
        { l: 'Points', n: 1, f: f => ambBilan(f).n },
        { l: 'Conformité', f: f => { const b = ambBilan(f); return b.nc ? `<span class="badge b-bad">${b.nc} non conforme(s)</span>` : b.n ? '<span class="badge b-ok">Conforme</span>' : '—'; } }
      ], L, { click: true, empty: fiches.length ? 'Aucune fiche pour cette installation.' : 'Aucune fiche : « ＋ Nouvelle fiche ».' });
      $$('#a-lst tr.click', v).forEach(tr => tr.onclick = () => App.go('ambiance', { id: L[+tr.dataset.i].id }));
    };
    $('#a-inst', v).onchange = () => { App.setParams({ inst: $('#a-inst', v).value }); paint(); };
    $('#a-new', v).onclick = () => App.go('ambiance', { id: 'new', inst: $('#a-inst', v).value });
    paint();
  }
});

async function ficheAmbiance(v, rec) {
  const mats = (await api.list('materiels')).filter(m => m.actif !== 0 && m.actif !== false);
  const f = rec ? JSON.parse(JSON.stringify(rec)) : { date: UI.today(), installation_id: (App.cur.params || {}).inst || '', operateur: App.operatorName(), lignes: [] };
  if (!f.lignes || !f.lignes.length) f.lignes = [{ repere: '', mesure: '', zonage: '', attenante: 'Non', nature: 'bg', observation: '' }];
  const ro = App.niveau('ambiance') < 2;
  const matOpts = type => mats.filter(m => m.type === type).map(m => ({ v: m.id, l: matLib(m) + (matPerime(m, f.date) ? ' — validité dépassée' : '') }));
  const H = [
    { k: 'installation_id', l: 'Installation', t: 'select', opts: Ref.inst.map(i => ({ v: i.id, l: i.nom })) },
    { k: 'date', l: 'Date du contrôle', t: 'date' },
    { k: 'local', l: 'Local / lieu' },
    { k: 'operateur', l: 'Opérateur' },
    { k: 'materiel_irra', l: 'Appareil irradiation', t: 'select', opts: matOpts('irradiation') },
    { k: 'materiel_conta', l: 'Appareil contamination', t: 'select', opts: matOpts('contamination') },
    { k: 'commentaire', l: 'Commentaire', t: 'textarea', rows: 2 }
  ];
  v.innerHTML = `<div class="wrap">
    <div class="bar"><button class="btn" id="f-ret" data-ro-ok="1">← Liste des fiches</button><span class="sp"></span>
      ${rec ? '<button class="btn" id="f-hist">Historique</button>' : ''}<button class="btn" id="f-imp">Importer Excel</button><button class="btn" id="f-xl">Export Excel</button><button class="btn" id="f-pdf">PDF</button>
      ${rec ? '<button class="btn danger" id="f-del">Supprimer</button>' : ''}<button class="btn pri" id="f-save">Enregistrer</button></div>
    <div class="card" id="f-head">${UI.form(H, f)}<div id="f-mat" class="small muted" style="margin-top:6px"></div></div>
    <div class="card" style="margin-top:14px"><div class="bar" style="margin:0 0 8px"><b>Points de mesure</b><span class="sp"></span><span id="f-bilan"></span></div>
      <div class="tbl-wrap" style="max-height:none"><table class="t amb"><thead><tr>${AMB_COLS.map(c => `<th>${esc(c)}</th>`).join('')}<th></th></tr></thead><tbody id="f-L"></tbody></table></div>
      <div class="bar" style="margin-top:8px"><button class="btn" id="f-add">＋ Point de mesure</button><span class="muted small">RG… : irradiation (µSv/h, critère selon le zonage) · F… / M… : contamination (Bq/cm², α ou β/γ) · « &lt;0,02 » ou « &lt;LD » : inférieur à la limite de détection</span></div></div></div>`;
  const head = $('#f-head', v);
  UI.bind(head);

  const ligneHtml = (l, i) => {
    const { c, ok } = ambCalc(l);
    return `<tr data-i="${i}">
      <td><input data-c="repere" value="${esc(l.repere || '')}" style="min-width:90px" placeholder="RG1, F1, M1…"></td>
      <td><input data-c="mesure" value="${esc(l.mesure ?? '')}" inputmode="decimal" data-kb="num" style="width:96px"> <span class="muted small">${esc(c.unite)}</span></td>
      <td><select data-c="zonage" data-kb="none"><option value=""></option>${AMB_ZONES.map(z => `<option ${l.zonage === z.v ? 'selected' : ''}>${z.v}</option>`).join('')}</select></td>
      <td><div class="seg" data-c="attenante">${['Oui', 'Non'].map(x => `<button type="button" data-v="${x}" class="${(ambOui(l.attenante) ? 'Oui' : 'Non') === x ? 'on' : ''}">${x}</button>`).join('')}</div></td>
      <td>${c.type === 'conta' ? `<div class="seg" data-c="nature">${[['a', 'α'], ['bg', 'β/γ']].map(([k, t]) => `<button type="button" data-v="${k}" class="${(l.nature === 'a' ? 'a' : 'bg') === k ? 'on' : ''}">${t}</button>`).join('')}</div> ` : ''}<span class="${c.seuil === null ? 'muted' : ''}">${esc(c.lib)}</span></td>
      <td>${ok === true ? '<span class="badge b-ok">OUI</span>' : ok === false ? '<span class="badge b-bad">NON</span>' : '<span class="muted">—</span>'}</td>
      <td><input data-c="observation" value="${esc(l.observation || '')}" style="min-width:160px"></td>
      <td><button class="ibtn sm" data-del="${i}" title="Supprimer le point">✕</button></td></tr>`;
  };
  const bilan = () => { const b = ambBilan(f); $('#f-bilan', v).innerHTML = `${b.n} point(s)` + (b.nc ? ` · <span class="badge b-bad">${b.nc} non conforme(s)</span>` : b.n ? ' · <span class="badge b-ok">tous conformes</span>' : '') + (b.inc ? ` · <span class="muted">${b.inc} sans critère ou sans mesure</span>` : ''); };
  const paint = () => { $('#f-L', v).innerHTML = f.lignes.map(ligneHtml).join(''); bilan(); };
  const repeindre = (i) => { const tr = $(`#f-L tr[data-i="${i}"]`, v); const foc = document.activeElement && document.activeElement.dataset.c; tr.outerHTML = ligneHtml(f.lignes[i], i); bilan();
    if (foc) { const el = $(`#f-L tr[data-i="${i}"] [data-c="${foc}"]`, v); if (el && el.tagName === 'INPUT') { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } } };
  const matInfo = () => {
    const d = $('[data-k=date]', head).value, ids = [$('[data-k=materiel_irra]', head).value, $('[data-k=materiel_conta]', head).value];
    $('#f-mat', v).innerHTML = ids.map(id => mats.find(m => m.id === id)).filter(Boolean).map(m => `<div>${esc(matLib(m))} : ${m.type === 'irradiation' ? `LD γ ${ldf(m.ld_gamma)} µSv/h` : `LD α ${ldf(m.ld_alpha)} · LD β ${ldf(m.ld_beta)} Bq/cm² · référence ${esc(m.ref_radioelement || '—')}`}
      · validité ${m.date_validite ? UI.date(m.date_validite) : '—'} ${matPerime(m, d) ? '<span class="badge b-bad">validité dépassée</span>' : ''}</div>`).join('');
  };
  head.addEventListener('change', matInfo); matInfo();
  const tb = $('#f-L', v);
  tb.addEventListener('input', e => {
    const tr = e.target.closest('tr[data-i]'), k = e.target.dataset.c; if (!tr || !k) return;
    const i = +tr.dataset.i; f.lignes[i][k] = e.target.value;
    if (k === 'repere' || k === 'mesure') repeindre(i);
  });
  tb.addEventListener('change', e => { const tr = e.target.closest('tr[data-i]'), k = e.target.dataset.c; if (tr && k === 'zonage') { f.lignes[+tr.dataset.i].zonage = e.target.value; repeindre(+tr.dataset.i); } });
  tb.addEventListener('click', e => {
    const s = e.target.closest('.seg[data-c] button');
    if (s) { const i = +s.closest('tr').dataset.i; f.lignes[i][s.parentElement.dataset.c] = s.dataset.v; App.dirty = true; repeindre(i); return; }
    const d = e.target.closest('[data-del]');
    if (d && !ro) { f.lignes.splice(+d.dataset.del, 1); if (!f.lignes.length) f.lignes.push({ attenante: 'Non', nature: 'bg' }); paint(); }
  });
  $('#f-add', v).onclick = () => { const prec = f.lignes[f.lignes.length - 1] || {}; f.lignes.push({ repere: '', mesure: '', zonage: prec.zonage || '', attenante: 'Non', nature: 'bg', observation: '' }); paint(); const L = $$('#f-L [data-c=repere]', v); L[L.length - 1].focus(); };
  const lire = () => {
    Object.assign(f, UI.read(head, H));
    f.lignes = f.lignes.filter(l => String(l.repere || '').trim() || String(l.mesure ?? '').trim() || String(l.observation || '').trim())
      .map(l => Object.assign({}, l, { attenante: ambOui(l.attenante) ? 'Oui' : 'Non', nature: l.nature === 'a' ? 'a' : 'bg' }));
    return f;
  };
  $('#f-ret', v).onclick = () => App.go('ambiance', { inst: f.installation_id }, { replace: true });
  $('#f-save', v).onclick = async () => {
    lire();
    if (!f.installation_id) return UI.toast("Choisir l'installation.", 'bad');
    if (!f.date) return UI.toast('Date obligatoire.', 'bad');
    const perime = [f.materiel_irra, f.materiel_conta].map(id => mats.find(m => m.id === id)).filter(m => matPerime(m, f.date));
    if (perime.length && !await UI.confirm(`Validité dépassée le ${UI.date(f.date)} : ${perime.map(matLib).join(', ')}. Enregistrer quand même ?`, { ok: 'Enregistrer' })) return;
    const o = { installation_id: f.installation_id, date: f.date, local: f.local, operateur: f.operateur, materiel_irra: f.materiel_irra || null, materiel_conta: f.materiel_conta || null, lignes: f.lignes, commentaire: f.commentaire };
    const s = await api.save('ambiance', rec ? Object.assign({ id: rec.id }, o) : o);
    UI.toast('Fiche enregistrée.', 'ok'); App.go('ambiance', { id: s.id, inst: f.installation_id }, { replace: true });
  };
  if (rec) {
    $('#f-del', v).onclick = async () => {
      const motif = await UI.motif('Supprimer la fiche de contrôle d\'ambiance', `Fiche du ${UI.date(rec.date)} (${ambBilan(rec).n} point(s)).`); if (motif === null) return;
      await api.remove('ambiance', rec.id, { motif }); UI.toast('Fiche supprimée.'); App.go('ambiance', { inst: rec.installation_id }, { replace: true });
    };
    $('#f-hist', v).onclick = () => UI.historique('ambiance', rec.id, "Contrôle d'ambiance du " + UI.date(rec.date));
  }
  $('#f-xl', v).onclick = () => { lire(); api.writeExcel(ambNom(f) + '.xlsx', [{ name: "Contrôle d'ambiance", cols: [16, 12, 12, 12, 30, 12, 36], rows: ambLignesExport(f) }]); };
  $('#f-pdf', v).onclick = () => { lire(); pdfAmbiance(f, mats); };
  $('#f-imp', v).onclick = async () => {
    const x = await lireExcel(); if (!x) return;
    const L = ambLireExcel(x.sheets); if (!L.length) return UI.info('Import impossible', `<p>Aucune ligne reconnue. Le tableau doit avoir les colonnes : ${AMB_COLS.map(esc).join(', ')} (repère en colonne 1).</p>`);
    const garder = f.lignes.filter(l => String(l.repere || '').trim());
    const rempl = !garder.length || await UI.confirm(`${L.length} point(s) lus dans « ${x.name} ». Remplacer les ${garder.length} point(s) déjà saisis ?`, { ok: 'Remplacer', title: 'Import Excel' });
    f.lignes = rempl ? L : garder.concat(L); paint(); App.dirty = true;
    UI.toast(L.length + ' point(s) importé(s) : critères et conformités recalculés. Enregistrer la fiche pour les conserver.', 'ok', 5000);
  };
  paint();
}

/* lecture d'un tableau Excel à 7 colonnes (la première ligne dont la colonne 1 contient « repère » sert d'en-tête) */
function ambLireExcel(sheets) {
  for (const sh of sheets || []) {
    const R = sh.rows || [];
    let h = R.findIndex(r => /rep[eè]re/i.test(String((r || [])[0] ?? '')));
    const L = [];
    for (const r of R.slice(h + 1)) {
      const rep = String((r || [])[0] ?? '').trim(); if (!rep) continue;
      const z = String(r[2] ?? '').trim(), crit = String(r[4] ?? '');
      L.push({ repere: rep, mesure: r[1] === null || r[1] === undefined ? '' : String(r[1]).replace('.', ','), zonage: (AMB_ZONES.find(x => x.v.toUpperCase() === z.toUpperCase().replace(/^ZNC$/, 'ZND')) || {}).v || z,
        attenante: ambOui(r[3]) ? 'Oui' : 'Non', nature: /alpha|α/i.test(crit) ? 'a' : 'bg', observation: String(r[6] ?? '').trim() });
    }
    if (L.length) return L;
  }
  return [];
}
function ambLignesExport(f) {
  return [AMB_COLS, ...(f.lignes || []).map(l => { const { c, ok } = ambCalc(l); const m = Calc.num(l.mesure); return [l.repere || '', m !== null && !/^</.test(String(l.mesure)) ? m : String(l.mesure ?? ''), l.zonage || '', ambOui(l.attenante) ? 'Oui' : 'Non', c.lib, ok === true ? 'Oui' : ok === false ? 'Non' : '', l.observation || '']; })];
}
const ambNom = f => `Controle_ambiance_${((Ref.instOf(f.installation_id) || {}).nom || 'installation').replace(/[^\w-]+/g, '_')}_${f.date || ''}`;
async function pdfAmbiance(f, mats) {
  const logo = await UI.logoUrl(), inst = (Ref.instOf(f.installation_id) || {}).nom || '';
  const M = [f.materiel_irra, f.materiel_conta].map(id => mats.find(m => m.id === id)).filter(Boolean);
  const rows = ambLignesExport(f).slice(1);
  const html = `<div class="ph">${logo ? `<img src="${logo}">` : ''}<div><div class="k">Radioprotection</div><h1>Contrôle d'ambiance</h1></div></div>
    <p><b>Installation :</b> ${esc(inst)} · <b>Local / lieu :</b> ${esc(f.local || '')} · <b>Date :</b> ${UI.date(f.date)} · <b>Opérateur :</b> ${esc(f.operateur || '')}</p>
    ${M.length ? `<p><b>Matériel :</b> ${M.map(m => `${esc(matLib(m))} (${m.type === 'irradiation' ? 'LD γ ' + ldf(m.ld_gamma) : 'LD α ' + ldf(m.ld_alpha) + ' / β ' + ldf(m.ld_beta) + ', réf. ' + esc(m.ref_radioelement || '—')}, validité ${UI.date(m.date_validite)})`).join(' · ')}</p>` : ''}
    <table><thead><tr>${AMB_COLS.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((x, i) => `<td ${i === 5 && x === 'Non' ? 'style="background:#fde2e2;font-weight:700"' : ''}>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table>
    ${f.commentaire ? `<p><b>Commentaire :</b> ${esc(f.commentaire)}</p>` : ''}
    <div class="foot">Édité le ${UI.date(UI.today())} · SPRE Terrain</div>`;
  UI.pdf(html, ambNom(f) + '.pdf', { landscape: true });
}
