/* Référentiel : agents, groupes d'installations, types de surveillance (liste de choix) */
'use strict';

/* Page liste + fiche d'édition générique */
function crudPage({ table, title, newLabel, cols, fields, searchText, sort, prepare, afterSave, intro }) {
  return {
    title,
    async render(v) {
      let rows = await api.list(table);
      if (sort) rows.sort(sort);
      v.innerHTML = `<div class="wrap">${intro || ''}<div class="bar"><input type="text" id="q" placeholder="Rechercher…" style="max-width:380px"><span class="sp"></span>
        <button class="btn pri" id="b-new">＋ ${esc(newLabel)}</button></div><div id="lst"></div></div>`;
      const paint = () => {
        const q = UI.norm($('#q', v).value);
        const L = rows.filter(r => !q || UI.norm(searchText(r)).includes(q));
        $('#lst', v).innerHTML = UI.table(cols, L, { click: true, empty: rows.length ? 'Aucun résultat.' : 'Aucune donnée : utilise « ＋ ' + esc(newLabel) + ' ».' });
        $$('#lst tr.click', v).forEach(tr => tr.onclick = () => edit(L[+tr.dataset.i]));
      };
      const edit = (row) => {
        const isNew = !row; row = row || {};
        const F = fields(row);
        const m = UI.modal({
          title: isNew ? newLabel : title + ' · modification', body: UI.form(F, prepare ? prepare(row) : row), wide: F.length > 8,
          buttons: [
            ...(isNew ? [] : [{ label: 'Historique', onClick: () => { UI.historique(table, row.id, row.nom || ''); return false; } },
              { label: 'Supprimer', cls: 'danger', onClick: async () => {
              if (table === 'types_surveillance') {
                // un type utilisé par un émissaire, une balise ou des relevés ne peut pas être supprimé
                const u = Ref.cibles(null, false).filter(c => (c.surveillances || []).some(s => s.type_id === row.id)).length;
                const n = (await api.list('suivi', { where: { type_id: row.id } })).length;
                if (u || n) { UI.info('Suppression impossible', `<p>Ce type de surveillance est utilisé par ${u} émissaire(s) / balise(s) et ${n} prélèvement(s). Retirez-le d'abord des émissaires et balises concernés.</p>`); return false; }
              }
              if (!await UI.confirm('Supprimer cet élément ?', { ok: 'Supprimer', danger: true })) return false; await api.remove(table, row.id); await Ref.load(); App.fillOperators(); UI.toast('Supprimé.'); App.render(); } }]),
            '|', { label: 'Annuler' },
            { label: 'Enregistrer', cls: 'pri', onClick: async (mm) => {
              const val = UI.read(mm.body, F);
              const err = F.find(f => f.req && (val[f.k] === '' || val[f.k] === null || (Array.isArray(val[f.k]) && !val[f.k].length)));
              if (err) { UI.toast('Champ obligatoire : ' + err.l, 'bad'); return false; }
              const saved = await api.save(table, Object.assign({}, isNew ? {} : { id: row.id }, val));
              if (afterSave) await afterSave(saved);
              await Ref.load(); App.fillOperators(); UI.toast('Enregistré.', 'ok'); App.render();
            } }]
        });
        UI.bind(m.body);
      };
      $('#q', v).oninput = paint; $('#b-new', v).onclick = () => edit(null);
      paint();
    }
  };
}

/* Code PIN d'un agent : demandé quand il est choisi comme opérateur (identification pour la traçabilité) */
async function gererPin(a) {
  UI.modal({ title: 'Code PIN · ' + Ref.agentNom(a), body: `<p class="muted" style="margin-top:0">Le code (4 à 8 chiffres) est demandé quand cet agent est choisi comme opérateur. Il n'est jamais enregistré en clair.</p>
    <div class="form"><div class="fld"><label for="pin-a">Nouveau code</label><input id="pin-a" type="password" inputmode="numeric" data-kb="num" maxlength="8"></div><div class="fld"><label for="pin-b">Confirmation</label><input id="pin-b" type="password" inputmode="numeric" data-kb="num" maxlength="8"></div></div>`,
    buttons: [...(a.pin_defini ? [{ label: 'Retirer le code', cls: 'danger', onClick: async () => { await api.pinRetirer(a.id); await Ref.load(); UI.toast('Code PIN retiré.'); App.render(); } }] : []), '|', { label: 'Annuler' },
      { label: 'Enregistrer', cls: 'pri', onClick: async mm => {
        const x = $('#pin-a', mm.body).value.trim(), y = $('#pin-b', mm.body).value.trim();
        if (!/^\d{4,8}$/.test(x)) { UI.toast('4 à 8 chiffres.', 'bad'); return false; }
        if (x !== y) { UI.toast('Les deux saisies diffèrent.', 'bad'); return false; }
        await api.pinDefinir(a.id, x); await Ref.load(); UI.toast('Code PIN enregistré.', 'ok'); App.render();
      } }] });
}
const instOpts = () => Ref.inst.map(i => ({ v: i.id, l: i.nom + (i.inb ? ' (' + i.inb + ')' : '') }));
const affect = r => [...(r.installations || []).map(id => (Ref.instOf(id) || {}).nom).filter(Boolean).map(n => `<span class="tag">${esc(n)}</span>`),
  ...(r.groupes || []).map(id => (Ref.groupes.find(g => g.id === id) || {}).nom).filter(Boolean).map(n => `<span class="tag" style="background:#e8eefc">▣ ${esc(n)}</span>`)].join('') || '<span class="muted">—</span>';

App.route('agents', crudPage({
  table: 'agents', title: 'Agents', newLabel: 'Nouvel agent',
  sort: (a, b) => String(a.nom).localeCompare(String(b.nom), 'fr'),
  searchText: r => [r.nom, r.prenom, r.matricule, r.identifiant, r.fonction].join(' '),
  cols: [
    { l: 'Nom', f: r => `<b>${esc((r.nom || '').toUpperCase())}</b>` }, { l: 'Prénom', k: 'prenom' }, { l: 'Matricule', k: 'matricule' }, { l: 'Fonction', k: 'fonction' },
    { l: 'Affectations (installations / ▣ groupes)', f: affect },
    { l: 'Identifiant Windows', f: r => esc(r.identifiant || '') },
    { l: 'Profil', f: r => { const p = Droits.profilAgent(r); return `<span class="badge ${p === 'admin' ? 'b-warn' : p === 'saisie' ? 'b-ok' : ''}">${esc((Droits.PROFILS.find(x => x.id === p) || {}).nom || p)}</span>`; } },
    { l: 'Actif', f: r => r.actif === 0 || r.actif === false ? '<span class="badge b-mut">Non</span>' : '<span class="badge b-ok">Oui</span>' }
  ],
  prepare: r => Object.assign({ actif: true }, r, { actif: r.actif === undefined || r.actif === null ? true : !!r.actif, profil: Droits.profilAgent(r) }),
  afterSave: async () => App.fillOperators(),
  fields: () => [
    { k: 'nom', l: 'Nom', req: true }, { k: 'prenom', l: 'Prénom', req: true }, { k: 'matricule', l: 'Matricule', req: true }, { k: 'fonction', l: 'Fonction' },
    { k: 'identifiant', l: 'Identifiant Windows (compte de session)', hint: "Compte ouvert sur la tablette (ex. ab123456). À défaut, le matricule est comparé au compte." },
    { k: 'actif', l: 'Agent actif', t: 'check' },
    { k: 'profil', l: 'Profil', t: 'seg', opts: Droits.PROFILS_AGENT.map(p => ({ v: p.id, l: p.nom })), hint: 'Saisie : consulte et modifie les onglets visibles · Lecture seule : consulte · Administrateur : tout, y compris la Configuration' },
    { k: 'installations', l: 'Installations affectées', t: 'multi', opts: instOpts() },
    { k: 'groupes', l: "Groupes d'installations affectés", t: 'multi', opts: Ref.groupes.map(g => ({ v: g.id, l: g.nom })) }
  ]
}));

App.route('groupes', crudPage({
  table: 'groupes', title: "Groupes d'installations", newLabel: 'Nouveau groupe',
  searchText: r => r.nom + ' ' + (r.commentaire || ''),
  cols: [{ l: 'Groupe', f: r => `<b>${esc(r.nom)}</b>` }, { l: 'Installations', f: r => (r.installations || []).map(id => (Ref.instOf(id) || {}).nom).filter(Boolean).map(n => `<span class="tag">${esc(n)}</span>`).join('') || '—' }, { l: 'Commentaire', k: 'commentaire' }],
  fields: () => [{ k: 'nom', l: 'Nom du groupe', req: true }, { k: 'commentaire', l: 'Commentaire' }, { k: 'installations', l: 'Installations du groupe', t: 'multi', opts: instOpts() }]
}));

/* ---- Types de surveillance : liste de choix + profil de calcul de la fiche de suivi ---- */
const COMPTEURS = [{ v: 'metrique', l: 'Compteur volumétrique (m³)' }, { v: 'horaire', l: 'Compteur horaire (h)' }, { v: 'aucun', l: 'Pas de compteur (relevé de valeur)' }];
function profilResume(p) {
  p = p || {};
  if (p.compteur === 'aucun') return `Relevé de valeur${p.unite_valeur ? ' (' + esc(p.unite_valeur) + ')' : ''}`;
  let s = (p.compteur === 'horaire' ? 'Compteur horaire' : 'Compteur m³') + ` · débit ${p.debit_th ? UI.fmt(p.debit_th, 3) + ' m³/h' : 'à définir par émissaire'} · tolérance ± ${UI.fmt((p.tolerance || 0) * 100, 1)} %`;
  if (p.nb_biberons > 0) s += ` · ${p.nb_biberons} biberons de ${p.vol_biberon} ml (± ${UI.fmt((p.tol_biberon || 0) * 100, 1)} %)`;
  if (p.sequence) s += ' · séquence 07';
  if (p.liquide) s += ' · ' + esc(p.liquide);
  return s;
}
App.route('types', crudPage({
  table: 'types_surveillance', title: 'Types de surveillance', newLabel: 'Nouveau type',
  intro: '<p class="muted" style="margin-top:0">Liste des choix possibles de surveillance pour les émissaires. Le profil définit les colonnes et les calculs de la fiche de suivi (adaptation de la F7 au type de prélèvement). Le débit et la tolérance peuvent être précisés pour chaque émissaire.</p>',
  sort: (a, b) => (+a.ordre || 99) - (+b.ordre || 99),
  searchText: r => r.nom + ' ' + r.code,
  cols: [{ l: 'Ordre', k: 'ordre', n: true }, { l: 'Surveillance', f: r => `<b>${esc(r.nom)}</b>` }, { l: 'Code', k: 'code' }, { l: 'Profil de la fiche de suivi', f: r => `<span class="small">${profilResume(r.profil)}</span>` }],
  prepare: r => { const p = r.profil || {}; return Object.assign({}, r, p, { tolerance: p.tolerance !== undefined && p.tolerance !== null ? p.tolerance * 100 : null, tol_biberon: p.tol_biberon !== undefined && p.tol_biberon !== null ? p.tol_biberon * 100 : null, sequence: !!p.sequence, bornes_strictes: !!p.bornes_strictes }); },
  fields: () => [
    { k: 'nom', l: 'Nom', req: true }, { k: 'code', l: 'Code', req: true }, { k: 'ordre', l: "Ordre d'affichage", t: 'num' },
    { k: 'compteur', l: 'Type de relevé', t: 'select', opts: COMPTEURS, empty: false },
    { k: 'debit_th', l: 'Débit théorique par défaut (m³/h)', t: 'num' }, { k: 'tolerance', l: 'Tolérance sur le volume (%)', t: 'num' },
    { k: 'nb_biberons', l: 'Nombre de biberons (0 si sans objet)', t: 'num' }, { k: 'vol_biberon', l: 'Volume attendu par biberon (ml)', t: 'num' },
    { k: 'tol_biberon', l: 'Tolérance biberon (%)', t: 'num' }, { k: 'liquide', l: 'Liquide (Eau, Soude…)' }, { k: 'appareil', l: 'Appareil type (ex. MARC 7000)' },
    { k: 'unite_valeur', l: 'Unité de la valeur relevée (sans compteur)' },
    { k: 'sequence', l: 'Vérification de la séquence 07', t: 'check' }, { k: 'bornes_strictes', l: 'Bornes de volume strictes (barboteurs)', t: 'check' },
    { k: 'note', l: 'Note', t: 'textarea' }
  ],
  afterSave: async (saved) => {
    // les champs du profil sont regroupés dans la colonne « profil »
    const keys = ['compteur', 'debit_th', 'tolerance', 'nb_biberons', 'vol_biberon', 'tol_biberon', 'liquide', 'appareil', 'unite_valeur', 'sequence', 'bornes_strictes', 'note'];
    const m = $('.modal .mb'); const vals = {};
    for (const k of keys) {
      const el = m && $(`[data-k="${k}"]`, m); if (!el) continue;
      vals[k] = el.type === 'checkbox' ? el.checked : el.tagName === 'SELECT' ? el.value : (['debit_th', 'tolerance', 'nb_biberons', 'vol_biberon', 'tol_biberon'].includes(k) ? Calc.num(el.value) : el.value.trim());
    }
    if (vals.tolerance !== null && vals.tolerance !== undefined) vals.tolerance = vals.tolerance / 100;
    if (vals.tol_biberon !== null && vals.tol_biberon !== undefined) vals.tol_biberon = vals.tol_biberon / 100;
    vals.nb_biberons = vals.nb_biberons || 0;
    await api.save('types_surveillance', { id: saved.id, profil: Object.assign({}, saved.profil || {}, vals) });
  }
}));
