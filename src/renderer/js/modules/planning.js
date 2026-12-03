/* Planning des prélèvements des rejets — import du calendrier F12-SPRE-DIR-PR-006
   (seules la date et la colonne « collecte » sont prises en compte) et envoi vers les fiches de suivi */
'use strict';
const JOURS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
const MOIS_L = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const jour = iso => JOURS[new Date(iso + 'T12:00:00').getDay()];

App.route('planning', {
  title: 'Planning des prélèvements', sub: 'Calendrier F12-SPRE-DIR-PR-006 · date et colonne « collecte » · envoi vers les fiches de suivi',
  async render(v, p) {
    const L = (await api.list('imports', { where: { module: 'planning_f12' } })).sort((a, b) => String((b.donnees || {}).date).localeCompare(String((a.donnees || {}).date)));
    const cur = L.find(x => x.id === p.id) || L[0];
    v.innerHTML = `<div class="wrap"><div class="bar">
      ${L.length ? `<select id="pl-f" data-kb="none" style="max-width:420px">${L.map(x => `<option value="${x.id}" ${cur && x.id === cur.id ? 'selected' : ''}>${esc(x.nom)} · importé le ${UI.dateTime((x.donnees || {}).date)}</option>`).join('')}</select>` : ''}
      <span class="sp"></span>${cur ? '<button class="btn danger" id="pl-del">Supprimer ce planning</button><button class="btn" id="pl-xl">Export Excel</button><button class="btn" id="pl-pdf">PDF</button>' : ''}
      <button class="btn pri" id="pl-imp">Importer le calendrier F12 (Excel)</button></div><div id="pl-body"></div></div>`;
    $('#pl-imp', v).onclick = importF12;
    if (!cur) { $('#pl-body', v).innerHTML = `<div class="empty">Aucun planning. Importe le classeur « F12-SPRE-DIR-PR-006 Calendrier … Surveillance émissaires » : seules la date et la colonne « collecte » sont lues.</div>`; return; }
    $('#pl-f', v).onchange = e => { App.setParams({ id: e.target.value }); App.render(); };
    const d = cur.donnees || {};
    // plannings importés avant la 1.1.1 : mention « SG » retirée du libellé de collecte
    const C = (d.collectes || []).map(c => Object.assign({}, c, { collecte: String(c.collecte).replace(/\s*\+?\s*SG\b/gi, '').trim() }));
    const years = {}; C.forEach(c => { const y = c.date.slice(0, 4); years[y] = (years[y] || 0) + 1; });
    const mainY = Object.entries(years).sort((a, b) => b[1] - a[1])[0][0];
    const y = p.y && years[p.y] ? p.y : mainY;
    const shown = C.filter(c => c.date.startsWith(y));
    const byM = {}; shown.forEach(c => (byM[+c.date.slice(5, 7) - 1] = byM[+c.date.slice(5, 7) - 1] || []).push(c));
    $('#pl-body', v).innerHTML = `
      <div class="card"><div class="bar" style="margin:0 0 10px"><b style="font-size:17px">Collectes ${y}</b><span class="muted">${shown.length} date(s) de retrait + ramassage des échantillons</span><span class="sp"></span>
        <div class="seg" id="pl-y">${Object.keys(years).sort().map(k => `<button data-y="${k}" class="${k === y ? 'on' : ''}">${k} (${years[k]})</button>`).join('')}</div></div>
        <div class="tiles" style="grid-template-columns:repeat(auto-fill,minmax(230px,1fr))">${Object.keys(byM).sort((a, b) => a - b).map(m => `<div class="card" style="margin:0;padding:12px 14px"><b style="text-transform:capitalize">${MOIS_L[m]}</b>
          <table class="t" style="margin-top:6px"><tbody>${byM[m].map(c => `<tr><td>${jour(c.date)} ${UI.date(c.date)}</td><td><span class="badge b-mut">${esc(c.collecte)}</span></td><td class="right"><b>${esc(c.periode)}</b></td></tr>`).join('')}</tbody></table></div>`).join('')}</div></div>
      <div class="card"><h3>Envoyer le planning vers les fiches de suivi</h3><div id="pl-send"></div></div>`;
    $$('#pl-y button', v).forEach(b => b.onclick = () => { App.setParams({ y: b.dataset.y }); App.render(); });
    $('#pl-del', v).onclick = async () => { if (!await UI.confirm('Supprimer ce planning importé ? Les lignes déjà envoyées dans les fiches de suivi sont conservées.', { ok: 'Supprimer', danger: true })) return; await api.remove('imports', cur.id); App.cur.params = {}; App.render(); };
    $('#pl-xl', v).onclick = () => api.writeExcel(`Planning_prelevements_${y}.xlsx`, [{ name: 'Planning ' + y, cols: [12, 8, 10, 10], rows: [['Date', 'Jour', 'Collecte', 'Période (fiche de suivi)'], ...shown.map(c => [UI.date(c.date), jour(c.date), c.collecte, c.periode])] }]);
    $('#pl-pdf', v).onclick = () => pdfPlanning(shown, y, cur.nom);
    sendPanel($('#pl-send', v), C, y);
  }
});

async function importF12() {
  const x = await api.readExcel(); if (!x) return;
  let best = null;
  for (const s of x.sheets) { const r = Calc.parseF12(s.rows); if (!best || r.collectes.length > best.r.collectes.length) best = { s, r }; }
  if (!best || !best.r.collectes.length) return UI.info('Import impossible', `<p>Aucune colonne « date » / « collecte » trouvée dans « ${esc(x.name)} ».</p>`);
  const { r } = best;
  const rec = await api.save('imports', { module: 'planning_f12', nom: x.name, donnees: { date: new Date().toISOString(), feuille: best.s.name, collectes: r.collectes.map(({ date, collecte, periode }) => ({ date, collecte, periode })) } });
  UI.toast(`${r.collectes.length} date(s) de collecte importée(s).`, 'ok');
  App.cur.params = { id: rec.id }; App.render();
}

function sendPanel(box, C, y) {
  const targets = [];
  for (const c of Ref.cibles(null)) for (const s of (c.surveillances || [])) { const t = Ref.typeOf(s.type_id); if (t) targets.push({ c, t, key: c.id + '|' + t.id }); }
  if (!targets.length) { box.innerHTML = `<div class="empty">Aucun émissaire ni balise avec « Remplir la fiche de suivi » coché et une surveillance définie (Configuration → Installations).</div>`; return; }
  const byInst = {}; targets.forEach(x => (byInst[x.c.installation_id] = byInst[x.c.installation_id] || []).push(x));
  const F = [{ k: 'du', l: 'Du', t: 'date' }, { k: 'au', l: 'Au', t: 'date' }];
  box.innerHTML = `<p class="muted" style="margin-top:0">Pour chaque fiche cochée, une ligne « date + période » est créée à chaque date de collecte (relevés à compléter ensuite sur le terrain). Les relevés déjà saisis ne sont jamais modifiés.</p>
    ${UI.form(F, { du: y + '-01-01', au: y + '-12-31' })}
    <div style="margin-top:12px">${Object.entries(byInst).map(([iid, L]) => `<div class="subcard"><div class="bar" style="margin:0 0 8px"><b>${esc((Ref.instOf(iid) || {}).nom || '—')}</b><span class="sp"></span><button class="btn sm" data-all="${iid}">Tout / rien</button></div>
      <div class="chips" data-t="multi" data-inst="${iid}">${L.map(x => `<button type="button" class="c on" data-v="${x.key}">${x.c.kind === 'balise' ? '📡 ' : ''}${esc(x.c.nom)} · ${esc(x.t.nom)}</button>`).join('')}</div></div>`).join('')}</div>
    <label class="chk"><input type="checkbox" id="pl-upd" checked> Corriger la période des lignes existantes à la même date</label>
    <label class="chk"><input type="checkbox" id="pl-rm"> Retirer, sur la plage choisie, les lignes planifiées <b>sans relevé</b> qui ne sont plus au planning (ancien planning)</label>
    <div class="bar" style="margin-top:6px"><span class="sp"></span><button class="btn pri" id="pl-go">Envoyer vers les fiches de suivi</button></div><div id="pl-res"></div>`;
  UI.bind(box);
  $$('[data-all]', box).forEach(b => b.onclick = () => { const cs = $$(`[data-inst="${b.dataset.all}"] .c`, box), on = cs.some(c => !c.classList.contains('on')); cs.forEach(c => c.classList.toggle('on', on)); });
  $('#pl-go', box).onclick = async () => {
    const o = UI.read(box, F);
    if (!o.du || !o.au || o.au < o.du) return UI.toast('Plage de dates invalide.', 'bad');
    const keys = $$('.chips .c.on', box).map(c => c.dataset.v);
    if (!keys.length) return UI.toast('Aucune fiche sélectionnée.', 'bad');
    const plan = C.filter(c => c.date >= o.du && c.date <= o.au);
    const upd = $('#pl-upd', box).checked, rm = $('#pl-rm', box).checked;
    if (!await UI.confirm(`Envoyer ${plan.length} date(s) de collecte (${UI.date(o.du)} → ${UI.date(o.au)}) vers ${keys.length} fiche(s) de suivi ?${rm ? '<br><b>Les lignes planifiées sans relevé absentes du planning seront retirées.</b>' : ''}`, { ok: 'Envoyer' })) return;
    const res = [];
    for (const k of keys) {
      const x = targets.find(t => t.key === k);
      const ex = await api.list('suivi', { where: { emissaire_id: x.c.id, type_id: x.t.id } });
      const byDate = new Map(ex.map(r => [r.date, r]));
      const add = [], mod = [];
      for (const c of plan) {
        const r = byDate.get(c.date);
        if (!r) add.push({ emissaire_id: x.c.id, type_id: x.t.id, annee: +c.date.slice(0, 4), date: c.date, periode: c.periode });
        else if (upd && r.periode !== c.periode) mod.push({ id: r.id, periode: c.periode });
      }
      let del = 0;
      if (rm) {
        const keep = new Set(plan.map(c => c.date));
        for (const r of ex) {
          const vide = Calc.num(r.releve) === null && Calc.num(r.valeur) === null && !(r.biberons || []).some(b => Calc.num(b) !== null) && !r.operateur && !r.commentaire && !r.fa;
          if (r.date >= o.du && r.date <= o.au && !keep.has(r.date) && vide) { await api.remove('suivi', r.id); del++; }
        }
      }
      if (add.length) await api.saveMany('suivi', add);
      if (mod.length) await api.saveMany('suivi', mod);
      res.push([x, add.length, mod.length, del]);
    }
    $('#pl-res', box).innerHTML = `<ul class="alerts"><li class="ok">Planning envoyé vers ${res.length} fiche(s) de suivi.</li></ul>` + UI.table([
      { l: 'Installation', f: r => esc((Ref.instOf(r[0].c.installation_id) || {}).nom || '') }, { l: 'Émissaire / balise', f: r => esc(r[0].c.nom) }, { l: 'Surveillance', f: r => esc(r[0].t.nom) },
      { l: 'Lignes créées', n: true, f: r => r[1] }, { l: 'Périodes corrigées', n: true, f: r => r[2] }, { l: 'Lignes retirées', n: true, f: r => r[3] }], res);
    UI.toast('Planning envoyé.', 'ok');
  };
}

async function pdfPlanning(shown, y, nom) {
  const logo = await UI.logoUrl();
  const byM = {}; shown.forEach(c => (byM[+c.date.slice(5, 7) - 1] = byM[+c.date.slice(5, 7) - 1] || []).push(c));
  const html = `<div class="ph">${logo ? `<img src="${logo}">` : ''}<div style="flex:1"><div class="k">Surveillance réglementaire des rejets gazeux aux émissaires</div><h1>Planning des prélèvements ${y}</h1></div><div style="font-size:8pt;color:#555">D'après ${esc(nom)}</div></div>
    <div style="columns:3;column-gap:8mm">${Object.keys(byM).sort((a, b) => a - b).map(m => `<div style="break-inside:avoid;margin-bottom:4mm"><b style="text-transform:capitalize">${MOIS_L[m]} ${y}</b>
      <table><tr><th>Date</th><th>Collecte</th><th>Période</th></tr>${byM[m].map(c => `<tr><td>${jour(c.date)} ${UI.date(c.date)}</td><td>${esc(c.collecte)}</td><td>${esc(c.periode)}</td></tr>`).join('')}</table></div>`).join('')}</div>
    <p style="font-size:8pt">Collecte : date de retrait + ramassage des échantillons émissaires par le SPRE/SCRE (points de collecte).</p>
    <div class="foot">SPRE Terrain · F12-SPRE-DIR-PR-006 · édité le ${UI.date(UI.today())}</div>`;
  UI.pdf(html, `Planning_prelevements_${y}.pdf`);
}
