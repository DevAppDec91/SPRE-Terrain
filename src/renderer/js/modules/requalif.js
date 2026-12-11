/* Requalification des barboteurs — reprise de la fiche F11-SPRE-DIR-PR-006-A
   MARC 7000 (tritium) et HAG 7000 (carbone 14) */
'use strict';
const F11_ITEMS = [
  ['etat_general', 'État général BON'],
  ['biberons_ordre', 'PRÉSENCE des biberons par ordre croissant'],
  ['biberons_niveau', 'Niveau des biberons CORRECT'],
  ['liquide_froid', 'Vérification du niveau du liquide froid'],
  ['bouchon', "Vérification du bouchon d'admission d'air"],
  ['diffuseurs', 'Vérification des 4 diffuseurs'],
  ['affichage', "Vérification de l'affichage (07 pour BF)", 'Air + Four + Froid'],
  ['parametres', 'Vérification des paramètres *'],
  ['mecanisme', 'Mécanisme de montée / descente / verrouillage'],
  ['debit_bouchage', "Vérification du débit par bouchage de l'admission (après remise en lieu et place d'origine)"],
  ['raccordement', "Vérification du raccordement des tuyaux à l'admission et à l'échappement en lieu et place d'origine"]
];
const F11_SEQ = [
  ['seq07', 'Contrôle séquence 07 (BF)', 'marche normale'],
  ['seq_inf', 'Contrôle séquence inférieur à 07', 'tous défaut (temporisation de 5 minutes après l\'apparition du défaut)'],
  ['seq_arret', 'Contrôle séquence arrêt barboteur', 'mise sous tension'],
  ['seq_sup', 'Contrôle séquence supérieur à 07', 'tous défaut']
];
const F11_TCR = ['tcr', 'Vérification au TCR du retour en bon fonctionnement (icône en vert) ou rappel du PC FLS pour contrôle et reprise en compte'];
const F11_SIGN = [['operateur', 'Opérateur'], ['verificateur', 'Vérificateur (matériel non EIP)'], ['controleur', 'Contrôleur technique (matériel EIP)']];

App.route('requalifs', {
  title: 'Requalification des barboteurs', sub: 'F11-SPRE-DIR-PR-006 · MARC 7000 (H3) / HAG 7000 (C14)',
  async render(v) {
    const L = (await api.list('requalifs')).sort((a, b) => String(b.date).localeCompare(String(a.date)));
    v.innerHTML = `<div class="wrap"><div class="bar"><input type="text" id="q" placeholder="Rechercher (émissaire, n° de série…)" style="max-width:380px"><span class="sp"></span><button class="btn pri" id="b-new">＋ Nouvelle requalification</button></div><div id="lst"></div></div>`;
    const paint = () => {
      const q = UI.norm($('#q', v).value);
      const R = L.filter(r => !q || UI.norm([r.numero_serie, r.appareil, (r.donnees || {}).emissaire_txt, (r.donnees || {}).voie].join(' ')).includes(q));
      $('#lst', v).innerHTML = UI.table([
        { l: 'Date', f: r => `<b>${UI.date(r.date)}</b>` }, { l: 'Appareil', f: r => esc(r.appareil === 'MARC' ? 'MARC 7000 (H3)' : r.appareil === 'HAG' ? 'HAG 7000 (C14)' : r.appareil || '') },
        { l: 'N° de série', k: 'numero_serie' }, { l: 'Émissaire', f: r => esc((r.donnees || {}).emissaire_txt || '') }, { l: 'Bâtiment / INB', f: r => esc([(r.donnees || {}).batiment, (r.donnees || {}).inb].filter(Boolean).join(' · ')) },
        { l: 'Opérateur', f: r => esc((((r.donnees || {}).sign || {}).operateur || {}).nom || '') },
        { l: 'Validée', f: r => +r.verrouille ? '<span class="badge b-ok">🔒 Oui</span>' : '<span class="badge b-mut">Non</span>' },
        { l: 'État final', f: r => r.etat_final === 'Oui' ? '<span class="badge b-ok">Opérationnel</span>' : r.etat_final === 'Non' ? '<span class="badge b-bad">Non opérationnel</span>' : '<span class="badge b-warn">En cours</span>' }
      ], R, { click: true, empty: L.length ? 'Aucun résultat.' : 'Aucune fiche de requalification.' });
      $$('#lst tr.click', v).forEach(tr => tr.onclick = () => App.go('requalif', { id: R[+tr.dataset.i].id }));
    };
    $('#q', v).oninput = paint; $('#b-new', v).onclick = () => App.go('requalif', { id: null }); paint();
  }
});

App.route('requalif', {
  title: p => p.id ? 'Fiche de requalification' : 'Nouvelle requalification', sub: 'Formulaire à remplir impérativement lors de l\'intervention · F11-SPRE-DIR-PR-006-A',
  async render(v, p) {
    const rec = p.id ? await api.get('requalifs', p.id) : null;
    const d = Object.assign({ checks: {}, obs: {}, sign: {} }, rec ? rec.donnees : {});
    if (!rec) { d.date = UI.today(); d.sign = { operateur: { date: UI.today(), nom: App.operatorName() } }; }
    const r = rec || {};
    const verrou = !!(rec && +rec.verrouille);   // fiche validée : lecture seule
    // émissaires équipés d'un barboteur
    const barbTypes = Ref.types.filter(t => ((t.profil || {}).nb_biberons || 0) > 0).map(t => t.id);
    const emisOpts = Ref.emis.filter(e => (e.surveillances || []).some(s => barbTypes.includes(s.type_id)))
      .map(e => ({ v: e.id, l: `${(Ref.instOf(e.installation_id) || {}).nom || '?'} · ${e.nom}` }));
    const instEmis = id => (Ref.emisOf(id) || {}).installation_id || null;
    const head = [
      { k: 'pms', l: 'PMS SPRE concernée' }, { k: 'pms_acc', l: 'PMS SPRE accompagnant' }, { k: 'date', l: 'Intervention du', t: 'date' },
      { k: 'emissaire_id', l: 'Émissaire (référentiel)', t: 'select', opts: emisOpts },
      { k: 'appareil', l: "Type d'appareil", t: 'seg', opts: [{ v: 'MARC', l: 'MARC 7000' }, { v: 'HAG', l: 'HAG 7000' }] },
      Ref.preleveurs(null, barbTypes).length ? { k: 'numero_serie', l: 'N° de série (barboteur)', t: 'select', opts: Ref.optsPreleveurs(Ref.preleveurs(instEmis(r.emissaire_id || d.emissaire_id), barbTypes), r.numero_serie || d.numero_serie) }
        : { k: 'numero_serie', l: 'N° de série', hint: 'Liste des barboteurs : Configuration → Barboteurs et PIAFF.' }, { k: 'voie', l: 'Nom de la voie' }, { k: 'batiment', l: 'Bâtiment' }, { k: 'inb', l: 'INB' }, { k: 'icpe', l: 'ICPE' },
      { k: 'lieu', l: 'Lieu de prélèvement' }, { k: 'local', l: 'N° local' }, { k: 'emissaire_txt', l: 'Émissaire E :' }
    ];
    const vals = Object.assign({}, d, { appareil: r.appareil || d.appareil, numero_serie: r.numero_serie || d.numero_serie, emissaire_id: r.emissaire_id || d.emissaire_id, date: r.date || d.date });
    const ynSeg = (k, val) => `<div class="seg" data-t="seg" data-k="${k}" data-v="${esc(val || '')}"><button type="button" data-v="Oui" class="v-oui ${val === 'Oui' ? 'on' : ''}">OUI</button><button type="button" data-v="Non" class="v-non ${val === 'Non' ? 'on' : ''}">NON</button></div>`;
    const rowItem = ([k, l, def]) => `<tr><td>${esc(l)}</td><td>${ynSeg('c_' + k, d.checks[k])}</td><td><input type="text" data-k="o_${k}" value="${esc(d.obs[k] ?? def ?? '')}"></td></tr>`;
    v.innerHTML = `<div class="wrap f11">
      <div class="card"><h3>Identification</h3>${UI.form(head, vals)}</div>
      <div class="card"><h3>Paramètres</h3><div class="tbl-wrap" style="max-height:none"><table class="t"><thead><tr><th style="width:44%">Paramètre</th><th style="width:170px">OUI / NON</th><th>Observations</th></tr></thead><tbody>
        ${F11_ITEMS.map(rowItem).join('')}
        ${F11_SEQ.map(([k, l, def]) => `<tr><td>${esc(l)}</td><td>${ynSeg('c_' + k, d.checks[k])}</td><td><input type="text" data-k="o_${k}" value="${esc(d.obs[k] ?? def)}"></td></tr>`).join('')}
        ${rowItem(F11_TCR)}
      </tbody></table></div><p class="small muted">* MARC 7000 = 30 l/h · HAG 7000 = 20 l/h</p></div>
      <div class="card"><h3>Observations</h3><textarea data-k="observations" rows="4">${esc(d.observations || '')}</textarea></div>
      <div class="card"><h3>État final</h3><div style="display:flex;align-items:center;gap:16px;flex-wrap:wrap"><span style="font-size:17px;font-style:italic">L'appareil est opérationnel :</span>${ynSeg('etat_final', r.etat_final || d.etat_final)}<span id="ef-warn"></span></div></div>
      <div class="card"><h3>Visas</h3><div id="cls-note" class="small muted" style="margin-bottom:8px"></div>
        <div class="tbl-wrap" style="max-height:none"><table class="t"><thead><tr><th></th><th>Date</th><th>Nom</th><th>Fonction</th><th style="width:300px">Visa</th></tr></thead><tbody>
        ${F11_SIGN.map(([k, l]) => { const s = d.sign[k] || {}; return `<tr data-sig="${k}"><td><b>${esc(l)}</b></td><td><input type="date" data-k="s_${k}_date" value="${esc(s.date || '')}"></td><td><input type="text" data-k="s_${k}_nom" value="${esc(s.nom || '')}" list="dl-ag"></td><td><input type="text" data-k="s_${k}_fonction" value="${esc(s.fonction || '')}"></td>
          <td><canvas class="sig" data-sigc="${k}"></canvas><button type="button" class="btn sm" data-clr="${k}" style="margin-top:4px">Effacer</button></td></tr>`; }).join('')}
        </tbody></table></div><datalist id="dl-ag">${Ref.agents.map(a => `<option value="${esc(Ref.agentNom(a))}">`).join('')}</datalist></div>
      <div class="bar">${p.id && !verrou ? '<button class="btn danger" id="b-del">Supprimer</button>' : ''}${p.id ? '<button class="btn" id="b-histo">Historique</button>' : ''}<span class="sp"></span>
        ${verrou ? '<button class="btn danger" id="b-unlock">Déverrouiller pour correction</button>' : '<button class="btn" id="b-valid">Valider et verrouiller</button>'}<button class="btn" id="b-pdf">PDF</button><button class="btn pri" id="b-save"${verrou ? ' style="display:none"' : ''}">Enregistrer</button></div></div>`;
    const pads = {};
    $$('canvas[data-sigc]', v).forEach(c => pads[c.dataset.sigc] = UI.signature(c, (d.sign[c.dataset.sigc] || {}).visa));
    $$('[data-clr]', v).forEach(b => b.onclick = () => pads[b.dataset.clr].clear());
    majSeries();
    UI.bind(v, k => { App.dirty = true; if (k === 'emissaire_id') { majSeries(); fillFromEmis(); } if (k === 'numero_serie') typeDeSerie(); check(); });

    // barboteurs proposés : ceux de l'installation de l'émissaire choisi (Configuration → Barboteurs et PIAFF)
    function majSeries() {
      const sel = $('select[data-k=numero_serie]', v); if (!sel) return;
      const e = Ref.emisOf($('[data-k=emissaire_id]', v).value), cur = sel.value, o = Ref.optsPreleveurs(Ref.preleveurs(instEmis(e && e.id), barbTypes), cur);
      // barboteur actuellement monté sur l'émissaire, même s'il n'est pas dans la liste
      ((e && e.surveillances) || []).filter(x => barbTypes.includes(x.type_id) && x.appareil && !o.some(y => y.v === x.appareil)).forEach(x => o.unshift({ v: x.appareil, l: x.appareil + ' (monté sur ' + e.nom + ')' }));
      sel.innerHTML = '<option value=""></option>' + o.map(x => `<option value="${esc(x.v)}" ${x.v === cur ? 'selected' : ''}>${esc(x.l)}</option>`).join('');
    }
    // type d'appareil (MARC 7000 / HAG 7000) déduit du barboteur choisi
    function typeDeSerie() {
      const ns = $('[data-k=numero_serie]', v).value, a = Ref.prelev.find(x => x.numero_serie === ns && barbTypes.includes(x.type_id)); if (!a) return;
      const t = Ref.typeOf(a.type_id) || {}, txt = (a.modele || '') + ' ' + (t.code || '') + ' ' + (t.nom || '');
      const ap = /hag|c14/i.test(txt) ? 'HAG' : /marc|h3/i.test(txt) ? 'MARC' : '', seg = $('[data-k=appareil]', v);
      if (ap && seg) { seg.dataset.v = ap; $$('button', seg).forEach(b => b.classList.toggle('on', b.dataset.v === ap)); }
    }
    function fillFromEmis() {
      const id = $('[data-k=emissaire_id]', v).value, e = Ref.emisOf(id); if (!e) return;
      const inst = Ref.instOf(e.installation_id) || {};
      const set = (k, val) => { const i = $(`[data-k=${k}]`, v); if (i && !i.value && val) i.value = val; };
      set('batiment', inst.batiment); set('inb', inst.inb); set('emissaire_txt', e.repere || e.nom); set('voie', e.nom);
      const s = (e.surveillances || []).find(x => barbTypes.includes(x.type_id));
      if (s) {
        set('numero_serie', s.appareil);
        const t = Ref.typeOf(s.type_id), seg = $('[data-k=appareil]', v);
        const ap = /c14|hag/i.test((t.code || '') + (t.nom || '') + ((t.profil || {}).appareil || '')) ? 'HAG' : /h3|marc/i.test((t.code || '') + (t.nom || '') + ((t.profil || {}).appareil || '')) ? 'MARC' : '';
        if (ap && !seg.dataset.v) { seg.dataset.v = ap; $$('button', seg).forEach(b => b.classList.toggle('on', b.dataset.v === ap)); }
      }
    }
    function collect() {
      const o = UI.read(v, head);
      const dd = { pms: o.pms, pms_acc: o.pms_acc, voie: o.voie, batiment: o.batiment, inb: o.inb, icpe: o.icpe, lieu: o.lieu, local: o.local, emissaire_txt: o.emissaire_txt, checks: {}, obs: {}, sign: {} };
      for (const [k] of [...F11_ITEMS, ...F11_SEQ, F11_TCR]) { dd.checks[k] = $(`[data-k=c_${k}]`, v).dataset.v || ''; dd.obs[k] = $(`[data-k=o_${k}]`, v).value.trim(); }
      dd.observations = $('[data-k=observations]', v).value.trim();
      for (const [k] of F11_SIGN) dd.sign[k] = { date: $(`[data-k=s_${k}_date]`, v).value, nom: $(`[data-k=s_${k}_nom]`, v).value.trim(), fonction: $(`[data-k=s_${k}_fonction]`, v).value.trim(), visa: pads[k].value() };
      return { id: p.id || undefined, date: o.date, emissaire_id: o.emissaire_id || null, appareil: o.appareil, numero_serie: o.numero_serie, etat_final: $('[data-k=etat_final]', v).dataset.v || '', donnees: dd };
    }
    function check() {
      const c = collect(), all = [...F11_ITEMS, ...F11_SEQ, F11_TCR];
      const nonRemp = all.filter(([k]) => !c.donnees.checks[k]).length, non = all.filter(([k]) => c.donnees.checks[k] === 'Non').length;
      const e = Ref.emisOf(c.emissaire_id);
      const eip = e && e.classement === 'EIP';
      $('#cls-note', v).innerHTML = e ? (eip ? '<span class="badge b-bad">Matériel EIP</span> visa du contrôleur technique requis.' : '<span class="badge b-mut">Matériel non EIP</span> visa du vérificateur requis.') : '';
      let w = '';
      if (c.etat_final === 'Oui' && non) w = `<span class="badge b-warn">${non} point(s) « NON » : vérifier avant de déclarer l'appareil opérationnel</span>`;
      else if (nonRemp) w = `<span class="badge b-mut">${nonRemp} point(s) non renseigné(s)</span>`;
      $('#ef-warn', v).innerHTML = w;
      return { c, nonRemp, non, eip };
    }
    if (!verrou) fillFromEmis();
    check();
    if (verrou) {
      // fiche validée : tous les champs en lecture seule, visas figés
      v.querySelector('.wrap').insertAdjacentHTML('afterbegin', `<ul class="alerts"><li class="ok">Fiche validée et verrouillée${(d.validation || {}).par ? ' par ' + esc(d.validation.par) : ''}${(d.validation || {}).le ? ' le ' + UI.dateTime(d.validation.le) : ''}. Toute correction passe par « Déverrouiller pour correction » (motif conservé dans l'historique).</li></ul>`);
      $$('input, textarea, select', v).forEach(e => { e.disabled = true; });
      $$('.seg button, [data-clr]', v).forEach(e => { e.disabled = true; e.style.pointerEvents = 'none'; });
      $$('canvas.sig', v).forEach(c => { c.style.pointerEvents = 'none'; });
    }
    let motifCorrection = p.motif || null;   // motif saisi au déverrouillage, repris à l'enregistrement
    $('#b-save', v).onclick = async () => {
      const { c, nonRemp } = check();
      if (!c.date) return UI.toast("Date d'intervention obligatoire.", 'bad');
      if (c.etat_final && nonRemp && !await UI.confirm(`${nonRemp} point(s) ne sont pas renseignés. Enregistrer quand même ?`)) return;
      if (rec && (rec.donnees || {}).validation && !motifCorrection) { motifCorrection = await UI.motif('Corriger une fiche déjà validée', ''); if (!motifCorrection) return; }
      c.donnees.validation = (rec && rec.donnees && rec.donnees.validation) || undefined;
      const s = await api.save('requalifs', c, { motif: motifCorrection });
      App.dirty = false; UI.toast('Fiche enregistrée.', 'ok');
      App.cur.params = { id: s.id }; App.render();
    };
    const bv = $('#b-valid', v);
    if (bv) bv.onclick = async () => {
      const { c, nonRemp, eip } = check();
      const sg = c.donnees.sign, manque = [];
      if (!c.date) manque.push("date d'intervention");
      if (nonRemp) manque.push(nonRemp + ' point(s) de contrôle');
      if (!c.etat_final) manque.push('état final');
      if (!sg.operateur.nom || !sg.operateur.visa) manque.push("nom et visa de l'opérateur");
      const v2 = eip ? sg.controleur : sg.verificateur;
      if (!v2.nom || !v2.visa) manque.push(eip ? 'nom et visa du contrôleur technique (matériel EIP)' : 'nom et visa du vérificateur');
      if (manque.length) return UI.info('Validation impossible', `<p>À compléter avant de valider :</p><ul>${manque.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`);
      if (!await UI.confirm('Valider et verrouiller cette fiche ? Elle ne sera plus modifiable sans motif tracé.', { ok: 'Valider et verrouiller' })) return;
      c.verrouille = 1; c.donnees.validation = { par: App.operatorName() || sg.operateur.nom, le: new Date().toISOString() };
      const s = await api.save('requalifs', c, { motif: 'validation de la fiche' });
      UI.toast('Fiche validée et verrouillée.', 'ok'); App.cur.params = { id: s.id }; App.render();
    };
    const bu = $('#b-unlock', v);
    if (bu) bu.onclick = async () => {
      const m = await UI.motif('Déverrouiller la fiche pour correction', 'La fiche redevient modifiable. Le motif est conservé dans l\'historique.');
      if (!m) return;
      await api.save('requalifs', { id: rec.id, verrouille: 0 }, { motif: 'déverrouillage : ' + m });
      App.cur.params = { id: rec.id, motif: m }; App.render();
    };
    const bh = $('#b-histo', v);
    if (bh) bh.onclick = () => UI.historique('requalifs', p.id, 'fiche de requalification');
    $('#b-pdf', v).onclick = async () => { const { c } = check(); pdfF11(c); };
    const del = $('#b-del', v);
    if (del) del.onclick = async () => { const m = await UI.motif('Supprimer la fiche de requalification', ''); if (!m) return; await api.remove('requalifs', p.id, { motif: m }); App.back(); };
  }
});

async function pdfF11(c) {
  const d = c.donnees, logo = await UI.logoUrl();
  const bx = on => `<span class="box">${on ? '✕' : ''}</span>`;
  const yn = v => `<td style="text-align:center">${v === 'Oui' ? '✕' : ''}</td><td style="text-align:center">${v === 'Non' ? '✕' : ''}</td>`;
  const html = `<div class="ph">${logo ? `<img src="${logo}">` : ''}<div style="flex:1;text-align:center"><h1>FORMULAIRE DE REQUALIFICATION</h1><b>DES BARBOTEURS RÉALISÉE PAR LE SPRE EN HNO</b><div style="font-size:12pt;font-weight:700;margin-top:4px">MARC 7000 (Tritium) et HAG 7000 (Carbone 14)</div><div style="font-size:8pt">Formulaire à remplir impérativement lors de l'intervention</div></div></div>
    <table><tr><td>PMS SPRE concernée : <b>${esc(d.pms || '')}</b></td><td>PMS SPRE accompagnant : <b>${esc(d.pms_acc || '')}</b></td><td>Intervention du : <b>${UI.date(c.date)}</b></td></tr></table>
    <table><tr><td>Type d'appareil : MARC ${bx(c.appareil === 'MARC')} HAG ${bx(c.appareil === 'HAG')}</td><td>N° de série : <b>${esc(c.numero_serie || '')}</b></td><td colspan="2">Nom de la voie : <b>${esc(d.voie || '')}</b></td></tr>
      <tr><td>Bâtiment : <b>${esc(d.batiment || '')}</b> &nbsp; INB : <b>${esc(d.inb || '')}</b></td><td>ICPE : <b>${esc(d.icpe || '')}</b></td><td>Lieu de prélèvement : <b>${esc(d.lieu || '')}</b> &nbsp; N° local : <b>${esc(d.local || '')}</b></td><td>Émissaire E : <b>${esc(d.emissaire_txt || '')}</b></td></tr></table>
    <table><thead><tr><th style="width:42%">Paramètre</th><th style="width:8%">OUI</th><th style="width:8%">NON</th><th>Observations</th></tr></thead><tbody>
      ${[...F11_ITEMS, ...F11_SEQ, F11_TCR].map(([k, l]) => `<tr><td>${esc(l)}</td>${yn(d.checks[k])}<td>${esc(d.obs[k] || '')}</td></tr>`).join('')}
    </tbody></table><div style="font-size:7.5pt">* MARC 7000 = 30 l/h &nbsp;&nbsp; * HAG 7000 = 20 l/h</div>
    <table><tr><td style="height:22mm;vertical-align:top">OBSERVATIONS :<br>${esc(d.observations || '').replace(/\n/g, '<br>')}</td></tr></table>
    <table><tr><td style="width:22%;font-weight:700;font-style:italic;text-align:center">ÉTAT FINAL</td><td style="font-style:italic">L'appareil est opérationnel : &nbsp; OUI ${bx(c.etat_final === 'Oui')} &nbsp;&nbsp;&nbsp; NON ${bx(c.etat_final === 'Non')}</td></tr></table>
    <table><thead><tr><th></th><th>Date</th><th>Nom</th><th>Fonction</th><th>Visa</th></tr></thead><tbody>
      ${F11_SIGN.map(([k, l]) => { const s = d.sign[k] || {}; return `<tr><td>${esc(l)}</td><td>${UI.date(s.date)}</td><td>${esc(s.nom || '')}</td><td>${esc(s.fonction || '')}</td><td style="height:16mm">${s.visa ? `<img class="sigimg" src="${s.visa}">` : ''}</td></tr>`; }).join('')}
    </tbody></table><div class="foot">F11-SPRE-DIR-PR-006-A</div>`;
  UI.pdf(html, `F11_requalification_${c.appareil || ''}_${c.numero_serie || ''}_${c.date || ''}.pdf`.replace(/[\\/:*?"<>|\s]+/g, '_'));
}
