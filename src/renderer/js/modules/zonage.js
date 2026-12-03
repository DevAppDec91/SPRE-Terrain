/* Zonage radioprotection des installations — import du classeur Excel (modèle Zonage.xlsx), zone calculée */
'use strict';
const ZCOLS = [
  ['fiche', 'N° FICHE zonage', 1], ['bat', 'N° BAT', 1], ['installation', 'Installation', 1], ['batiment', 'Batiment', 1], ['designation', 'DESIGNATION DES ZONES', 1],
  ['situation', 'Situation travail', 1], ['rn', 'Radionucléide', 1], ['scellee', 'Scellée', 1], ['ns_poudre', 'Non scellée Poudre', 1], ['ns_liquide', 'Non scellée Liquide', 1],
  ['dispersion', 'Mode de dispersion et d’incorporation', 1], ['activite', 'Activité (Bq)', 1], ['commentaires', 'Commentaires', 1],
  ['local', 'Local'], ['niveau', 'Niveau'], ['inst', 'Inst'], ['type_zone', 'Type de zone'], ['description', 'Description'], ['phase', "Phase d'exploit."],
  ['zone_rp', 'Zonage radioprotection correspondant'], ['exposition', "Type d'exposition"], ['zonage_dechets', 'Zonage déchets'],
  ['ded_amb', 'DeD ambiant µSv/h'], ['ded_max', 'DeD max µSv/h'], ['point_irradiant', 'Point irradiant*'], ['contam_surf', 'Contamination surfacique'],
  ['contam_atmo', 'Contamination atmosphérique'], ['dose_mens', 'Dose mensuelle'], ['extremites', 'Extrémités'], ['radon', 'Radon']
];
const ZFICHE = ZCOLS.filter(c => c[2]).map(c => c[0]);
const zoneOf = d => d.zone_force || Calc.zoneRP(d.dose_mens, d.ded_amb);
const zoneChip = z => { const Z = Calc.ZONES[z]; return Z ? `<span class="zone" style="background:${Z.c}" title="${esc(Z.lib)}">${z}</span>` : esc(z || ''); };

App.route('zonage', {
  title: 'Zonage RP des installations', sub: 'Import Excel · zone calculée à partir de la dose mensuelle et du débit de dose ambiant',
  async render(v, p) {
    const all = (await api.list('zonage')).sort((a, b) => (+a.ordre || 0) - (+b.ordre || 0));
    const insts = [...new Set(all.map(r => (r.donnees || {}).installation).filter(Boolean))].sort();
    v.innerHTML = `<div class="wrap"><div class="bar">
      <select id="z-inst" data-kb="none" style="max-width:260px"><option value="">Toutes les installations</option>${insts.map(i => `<option ${i === p.inst ? 'selected' : ''}>${esc(i)}</option>`).join('')}</select>
      <input type="text" id="q" placeholder="Rechercher (local, zone, désignation…)" style="max-width:320px" value="${esc(p.q || '')}">
      <span class="sp"></span><button class="btn" id="b-imp">Importer Excel</button><button class="btn" id="b-xl">Export Excel</button><button class="btn" id="b-pdf">PDF</button><button class="btn pri" id="b-new">＋ Ligne</button></div>
      <div class="small muted" style="margin:-4px 0 10px">Zone = SI(dose mensuelle &lt; 80 → ZND ; &lt; 1 250 → ZS ; &lt; 4 000 → ZCV ; sinon selon DeD ambiant : &lt; 2 000 → ZCJ ; &lt; 100 000 → ZCO ; sinon ZCR) — formule du classeur de zonage. ${Object.entries(Calc.ZONES).map(([k]) => zoneChip(k)).join(' ')}</div>
      <div id="lst"></div></div>`;
    const paint = () => {
      const q = UI.norm($('#q', v).value), fi = $('#z-inst', v).value;
      App.setParams({ inst: fi, q: $('#q', v).value });
      const L = all.filter(r => { const d = r.donnees || {}; return (!fi || d.installation === fi) && (!q || UI.norm(Object.values(d).join(' ') + ' ' + zoneOf(d)).includes(q)); });
      if (!L.length) { $('#lst', v).innerHTML = `<div class="empty">${all.length ? 'Aucun résultat.' : 'Aucun zonage : importe le classeur Excel (« Importer Excel »).'}</div>`; return; }
      let h = `<div class="tbl-wrap"><table class="t"><thead><tr><th>Local</th><th>Niveau</th><th>Description</th><th>Type de zone</th><th>Phase</th><th>Zone RP</th><th>Exposition</th><th>Déchets</th><th class="n">DeD amb. (µSv/h)</th><th class="n">DeD max (µSv/h)</th><th class="n">Dose mens.</th><th>Contam. surf.</th><th>Contam. atmo.</th><th>Extr.</th><th>Radon</th></tr></thead><tbody>`;
      let lastF = null;
      L.forEach((r, i) => {
        const d = r.donnees || {}, fk = ZFICHE.map(k => d[k] ?? '').join('|');
        if (fk !== lastF) {
          lastF = fk;
          h += `<tr class="grp"><td colspan="15">Fiche ${esc(d.fiche ?? '—')} · ${esc(d.bat || '')} · ${esc(d.installation || '')} · bât. ${esc(d.batiment || '')} · <b>${esc(d.designation || '')}</b>
            <div class="small" style="font-weight:400">${esc(d.situation || '')}${d.rn ? ' · RN : ' + esc(d.rn) : ''}${d.dispersion ? ' · ' + esc(d.dispersion) : ''}${d.scellee ? ' · scellée' : ''}${d.ns_poudre ? ' · non scellée poudre' : ''}${d.ns_liquide ? ' · non scellée liquide' : ''}${d.commentaires ? ' · ' + esc(d.commentaires) : ''}</div></td></tr>`;
        }
        const z = zoneOf(d), imp = d.zone_rp && d.zone_rp !== z && !d.zone_force;
        h += `<tr class="click" data-i="${i}"><td><b>${esc(d.local || '')}</b></td><td>${esc(d.niveau || '')}</td><td>${esc(d.description || '')}</td><td>${esc(d.type_zone || '')}</td><td>${esc(d.phase || '')}</td>
          <td>${zoneChip(z)}${d.zone_force ? ' <span title="Zone imposée">✎</span>' : ''}${imp ? ` <span class="badge b-warn" title="Valeur du fichier : ${esc(d.zone_rp)}">≠ ${esc(d.zone_rp)}</span>` : ''}</td>
          <td>${esc(d.exposition || '')}</td><td>${esc(d.zonage_dechets || '')}</td><td class="n">${UI.fmt(Calc.num(d.ded_amb), 3)}</td><td class="n">${UI.fmt(Calc.num(d.ded_max), 3)}</td><td class="n">${esc(d.dose_mens ?? '')}</td>
          <td>${esc(d.contam_surf || '')}</td><td>${esc(d.contam_atmo || '')}</td><td>${esc(d.extremites || '')}</td><td>${esc(d.radon || '')}</td></tr>`;
      });
      $('#lst', v).innerHTML = h + '</tbody></table></div>';
      $$('#lst tr.click', v).forEach(tr => tr.onclick = () => editZ(L[+tr.dataset.i], all));
    };
    $('#q', v).oninput = paint; $('#z-inst', v).onchange = paint;
    $('#b-new', v).onclick = () => editZ(null, all, $('#z-inst', v).value);
    $('#b-imp', v).onclick = () => importZonage(all);
    $('#b-xl', v).onclick = () => exportZonage(all.filter(r => !$('#z-inst', v).value || (r.donnees || {}).installation === $('#z-inst', v).value));
    $('#b-pdf', v).onclick = () => pdfZonage(all.filter(r => !$('#z-inst', v).value || (r.donnees || {}).installation === $('#z-inst', v).value));
    paint();
  }
});

function editZ(r, all, inst) {
  const isNew = !r; const d = Object.assign({}, isNew ? { installation: inst || '' } : r.donnees);
  const F = ZCOLS.filter(c => c[0] !== 'zone_rp').map(([k, l]) => ({ k, l, t: ['ded_amb', 'ded_max', 'activite'].includes(k) ? 'num' : ['situation', 'commentaires'].includes(k) ? 'textarea' : 'text' }));
  F.push({ k: 'zone_force', l: 'Zone imposée (sinon calculée)', t: 'select', opts: Object.entries(Calc.ZONES).map(([k, z]) => ({ v: k, l: k + ' — ' + z.lib })) });
  const m = UI.modal({ title: isNew ? 'Nouvelle ligne de zonage' : 'Zonage · local ' + (d.local || ''), wide: true,
    body: `<div class="subcard" id="zcalc"></div><h3 style="margin:14px 0 8px">Fiche</h3>${UI.form(F.filter(f => ZFICHE.includes(f.k)), d)}<h3 style="margin:14px 0 8px">Local</h3>${UI.form(F.filter(f => !ZFICHE.includes(f.k)), d)}`,
    buttons: [...(isNew ? [] : [{ label: 'Supprimer', cls: 'danger', onClick: async () => { if (!await UI.confirm('Supprimer cette ligne ?', { ok: 'Supprimer', danger: true })) return false; await api.remove('zonage', r.id); App.render(); } }]),
      ...(isNew ? [] : [{ label: 'Dupliquer (nouveau local)', onClick: async mm => { const o = Object.assign({}, d, UI.read(mm.body, F)); ['local', 'niveau', 'description'].forEach(k => o[k] = ''); await api.save('zonage', { donnees: o, ordre: (+r.ordre || 0) + 0.5, installation_id: r.installation_id }); App.render(); } }]),
      '|', { label: 'Annuler' }, { label: 'Enregistrer', cls: 'pri', onClick: async mm => {
        const o = Object.assign({}, d, UI.read(mm.body, F));
        o.zone_rp = Calc.zoneRP(o.dose_mens, o.ded_amb);
        const inst = Ref.inst.find(i => UI.norm(i.nom) === UI.norm(o.installation));
        await api.save('zonage', Object.assign(isNew ? { ordre: all.length + 1 } : { id: r.id }, { donnees: o, installation_id: inst ? inst.id : null }));
        UI.toast('Zonage enregistré.', 'ok'); App.render();
      } }] });
  const calc = () => { const o = UI.read(m.body, F); $('#zcalc', m.body).innerHTML = `Zone calculée : ${zoneChip(Calc.zoneRP(o.dose_mens, o.ded_amb))} ${o.zone_force ? ' · zone imposée : ' + zoneChip(o.zone_force) : ''}`; };
  UI.bind(m.body, calc); calc();
}

async function importZonage(all) {
  const x = await api.readExcel(); if (!x) return;
  const sh = x.sheets.find(s => s.rows.some(r => r.some(c => UI.norm(c).startsWith('n fiche zonage')))) || x.sheets[0];
  const hr = sh.rows.findIndex(r => r.some(c => UI.norm(c).startsWith('n fiche zonage')));
  const header = sh.rows[hr >= 0 ? hr : 0] || [];
  const idx = {};
  ZCOLS.forEach(([k, l], pos) => {
    const c = header.findIndex(h => UI.norm(h) === UI.norm(l));
    idx[k] = c >= 0 ? c : (header.length >= ZCOLS.length ? pos : -1);
  });
  const missing = ZCOLS.filter(([k]) => idx[k] < 0).map(c => c[1]);
  const rows = []; let fiche = {};
  for (let r = (hr >= 0 ? hr : 0) + 1; r < sh.rows.length; r++) {
    const R = sh.rows[r]; if (!R.some(c => c !== null && c !== '')) continue;
    const d = {};
    ZCOLS.forEach(([k]) => { if (idx[k] >= 0) { const val = R[idx[k]]; if (val !== null && val !== '') d[k] = val; } });
    // les colonnes de la fiche (A à M) ne sont remplies que sur la 1re ligne : on les reporte sur les lignes suivantes
    if (ZFICHE.some(k => d[k] !== undefined)) fiche = Object.fromEntries(ZFICHE.map(k => [k, d[k] ?? null]));
    else Object.assign(d, fiche);
    if (!d.local && !d.description && !d.designation) continue;
    rows.push(d);
  }
  const insts = [...new Set(rows.map(d => d.installation).filter(Boolean))];
  UI.modal({ title: 'Import du zonage · ' + x.name, wide: true,
    body: `<div class="kv"><span>Feuille</span><span>${esc(sh.name)}</span><span>Lignes (locaux)</span><span>${rows.length}</span><span>Installations</span><span>${insts.map(esc).join(', ') || '—'}</span></div>
      ${missing.length ? `<ul class="alerts" style="margin-top:12px"><li>Colonnes absentes du fichier : ${missing.map(esc).join(', ')}</li></ul>` : ''}
      <div class="tbl-wrap" style="margin-top:12px;max-height:40vh"><table class="t"><thead><tr><th>Fiche</th><th>Installation</th><th>Local</th><th>Description</th><th class="n">DeD amb.</th><th class="n">Dose mens.</th><th>Zone fichier</th><th>Zone calculée</th></tr></thead><tbody>
      ${rows.slice(0, 200).map(d => `<tr><td>${esc(d.fiche ?? '')}</td><td>${esc(d.installation || '')}</td><td>${esc(d.local || '')}</td><td>${esc(d.description || '')}</td><td class="n">${esc(d.ded_amb ?? '')}</td><td class="n">${esc(d.dose_mens ?? '')}</td><td>${esc(d.zone_rp || '')}</td><td>${zoneChip(Calc.zoneRP(d.dose_mens, d.ded_amb))}</td></tr>`).join('')}</tbody></table></div>
      <label class="chk"><input type="checkbox" id="z-rep" checked> Remplacer le zonage existant des installations présentes dans le fichier (${insts.map(esc).join(', ')})</label>`,
    buttons: [{ label: 'Annuler' }, { label: `Importer ${rows.length} ligne(s)`, cls: 'pri', onClick: async mm => {
      if ($('#z-rep', mm.body).checked) for (const r of all) if (insts.includes((r.donnees || {}).installation)) await api.remove('zonage', r.id);
      const base = all.length;
      await api.saveMany('zonage', rows.map((d, i) => {
        const inst = Ref.inst.find(z => UI.norm(z.nom) === UI.norm(d.installation));
        return { donnees: d, ordre: base + i + 1, installation_id: inst ? inst.id : null };
      }));
      UI.toast(rows.length + ' ligne(s) importée(s).', 'ok'); App.render();
    } }] });
}
function zoneRowsForExport(L) {
  return [ZCOLS.map(c => c[1]), ...L.map(r => { const d = Object.assign({}, r.donnees); d.zone_rp = zoneOf(d); return ZCOLS.map(([k]) => d[k] ?? null); })];
}
function exportZonage(L) { api.writeExcel('Zonage_RP.xlsx', [{ name: 'Zonage', cols: ZCOLS.map(() => 14), rows: zoneRowsForExport(L) }]); }
async function pdfZonage(L) {
  const logo = await UI.logoUrl();
  const keys = ['installation', 'designation', 'local', 'niveau', 'description', 'phase', 'zone_rp', 'exposition', 'zonage_dechets', 'ded_amb', 'ded_max', 'dose_mens', 'contam_surf', 'contam_atmo', 'extremites', 'radon'];
  const lab = Object.fromEntries(ZCOLS.map(c => [c[0], c[1]]));
  const html = `<div class="ph">${logo ? `<img src="${logo}">` : ''}<div><div class="k">Radioprotection</div><h1>Zonage des installations</h1></div></div>
    <table><thead><tr>${keys.map(k => `<th>${esc(lab[k])}</th>`).join('')}</tr></thead><tbody>${L.map(r => { const d = Object.assign({}, r.donnees); d.zone_rp = zoneOf(d);
      return `<tr>${keys.map(k => `<td ${k === 'zone_rp' ? `style="background:${(Calc.ZONES[d.zone_rp] || {}).c};color:#fff;font-weight:700"` : ''}>${esc(d[k] ?? '')}</td>`).join('')}</tr>`; }).join('')}</tbody></table>
    <div class="foot">Édité le ${UI.date(UI.today())} · SPRE Terrain</div>`;
  UI.pdf(html, 'Zonage_RP.pdf', { landscape: true });
}
