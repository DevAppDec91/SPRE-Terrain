/* Modules intégrés : outils de radioprotection (R&R v0.26.1, et Radioprotection v1.16 pour les outils absents de R&R), stratégie de mesure / MIARO,
   et modules prévus (contrôle d'ambiance, fiches réflexes) avec import Excel générique */
'use strict';

/* Pages intégrées servies par app://embed : origine distincte, sans accès à l'API de l'application.
   Elles chargent elles-mêmes le clavier virtuel ; ?kb=0 le désactive. Échanges uniquement par messages. */
const EMBED = 'app://embed/';
const kb = () => (window.VKBD_ENABLED === false ? '&kb=0' : '');
function injectVkbd() { /* clavier inclus dans les pages intégrées */ }

/* [clé, page intégrée, outil dans la page, icône, titre, description]
   rr = R&R · Radioprotection et radionucléides v0.26.1 (module = ancre) ; rp = Radioprotection v1.16 (outils absents de R&R) */
const OUTILS = [
  ['dpui', 'rr', 'dpui', '⚛', 'Radionucléides', 'Fiches radionucléides seuls ou avec descendants, émissions, DPUI'],
  ['activite', 'rr', 'activite', '⏱', 'Activité et décroissance', 'Filiation père → fils, Ci ↔ Bq, activité ↔ masse'],
  ['labo', 'rr', 'labo', '🧪', 'Débits de dose en laboratoire', 'Solutions dans les récipients courants, peau, distance'],
  ['parcours', 'rr', 'parcours', '➝', 'Parcours des particules', 'Portée des électrons et des alpha dans l\'air et la matière'],
  ['rca', 'rr', 'rca', '☁', 'RCA et LDCA', 'Contamination atmosphérique : mélanges et zonage'],
  ['volumique', 'rr', 'volumique', '▣', "Activité volumique d'un local", 'Local ventilé ou non, émission ponctuelle ou continue'],
  ['interne', 'rr', 'interne', '🫁', 'Exposition interne', 'Dose par inhalation à partir d\'un APA'],
  ['radon', 'rr', 'radon', '◌', 'Dose radon', 'Radon 222 et descendants à vie courte'],
  ['rejets', 'rr', 'rejets', '⌂', 'Rejets à la cheminée', 'Tritium et C14 par barboteur, aérosols, halogènes'],
  ['t-dos', 'rp', 't-dos', '◉', 'Débit de dose (source ponctuelle)', 'Source ponctuelle, écrans, TVL (Radioprotection v1.16)'],
  ['t-sur', 'rp', 't-sur', '▤', 'Activité surfacique', 'Contamination surfacique, rendements (Radioprotection v1.16)'],
  ['t-gf', 'rp', 't-gf', 'γ', 'Gamma', 'GammaFinder : identification par énergie de raie (Radioprotection v1.16)'],
  ['methodes', 'rr', 'methodes', '📖', 'Méthodes et références', 'Formules, hypothèses et sources des données'],
  ['params', 'rr', 'params', '⚙', 'Paramètres', 'Géométries des récipients et distances (débits de dose)']
];
/* anciennes clés (Radioprotection v1.16) remplacées par les modules R&R */
const OUTILS_ALIAS = { 't-nuc': 'dpui', 't-dec': 'activite', 't-dl': 'labo' };
const outilSrc = o => o[1] === 'rr' ? `${EMBED}rr.html?outil=${encodeURIComponent(o[2])}${kb()}` : `${EMBED}radioprotection.html?outil=${encodeURIComponent(o[2])}${kb()}`;
App.route('outils', {
  title: 'Outils radioprotection', sub: 'R&R · Radioprotection et radionucléides v0.26.1 (et Radioprotection v1.16)',
  async render(v, p) {
    const cle = OUTILS_ALIAS[p.t] || p.t, cur = OUTILS.find(o => o[0] === cle);
    if (!cur) {
      v.innerHTML = `<div class="wrap"><div class="tiles big">${OUTILS.map(([id, , , ic, tt, st], i) =>
        `<button class="tile" style="--tc:var(--c${(i % 5) + 1})" data-t="${id}"><div><div class="ic">${ic}</div><div class="tt">${esc(tt)}</div></div><div class="st">${esc(st)}</div></button>`).join('')}</div></div>`;
      $$('.tile', v).forEach(t => t.onclick = () => App.go('outils', { t: t.dataset.t }));
      return;
    }
    v.innerHTML = `<div class="frame-bar"><div class="seg" style="overflow-x:auto;flex-wrap:nowrap;max-width:100%;min-width:0">${OUTILS.map(([id, , , ic, tt]) => `<button data-t="${id}" class="${id === cle ? 'on' : ''}" style="white-space:nowrap;flex:0 0 auto;width:auto">${ic} ${esc(tt)}</button>`).join('')}</div></div>
      <iframe class="embed" id="rp-frame" src="${outilSrc(cur)}"></iframe>`;
    let fr = $('#rp-frame', v), page = cur[1]; injectVkbd(fr);
    $$('.frame-bar button', v).forEach(b => b.onclick = () => {
      const o = OUTILS.find(x => x[0] === b.dataset.t);
      $$('.frame-bar button', v).forEach(x => x.classList.toggle('on', x === b));
      App.setParams({ t: o[0] });
      if (o[1] === page) fr.contentWindow.postMessage({ type: 'outil', id: o[2] }, 'app://embed');   // même page : changement d'outil sans rechargement
      else { page = o[1]; fr.src = outilSrc(o); }
    });
  }
});
App.routes.outils.full = true;
// plein écran uniquement pour un outil ouvert
const _outRender = App.routes.outils.render;
App.routes.outils.render = function (v, p) { document.getElementById('view').className = p.t ? 'full' : ''; return _outRender(v, p); };

/* ---------- Stratégie de mesure / MIARO ---------- */
App.route('strategie', {
  title: 'Stratégie de mesure / MIARO', sub: 'NF ISO 11929 / NF ISO 7503 · rendements MIARO', full: true,
  async render(v, p) {
    const t = p.t || 'strat';
    v.innerHTML = `<div class="frame-bar"><div class="seg"><button data-t="strat" class="${t === 'strat' ? 'on' : ''}">🎯 Stratégie de mesure</button><button data-t="donnees" class="${t === 'donnees' ? 'on' : ''}">📋 Appareils et rendements MIARO</button><button data-t="miaro" class="${t === 'miaro' ? 'on' : ''}">⌖ MIARO Contamination</button></div>
      <span style="flex:1"></span>${t !== 'miaro' ? `<button class="btn sm" id="b-imp">Importer un JSON dans la base</button><button class="btn sm pri" id="b-pub">Enregistrer dans la base</button>` : ''}</div>
      <iframe class="embed" id="st-frame" src="${t === 'miaro' ? EMBED + 'radioprotection.html?outil=t-miaro' + kb() : EMBED + 'strategie.html?x=1' + (t === 'donnees' ? '&onglet=data' : '') + kb()}"></iframe>`;
    const fr = $('#st-frame', v); injectVkbd(fr);
    $$('.frame-bar .seg button', v).forEach(b => b.onclick = () => { App.setParams({ t: b.dataset.t }); App.render(); });
    if (t === 'miaro') return;
    const reset = () => { fr.contentWindow.postMessage({ type: 'strategie-reset-local' }, 'app://embed'); };
    $('#b-imp', v).onclick = async () => {
      const j = await api.readJson(); if (!j) return;
      const d = j.data;
      if (!d || !Array.isArray(d.devices) || !Array.isArray(d.rns)) return UI.toast('Fichier invalide : appareils (devices) et radionucléides (rns) attendus.', 'bad');
      if (!await UI.confirm(`Remplacer les données de référence de la stratégie de mesure par « ${esc(j.name)} » (${d.devices.length} appareils, ${d.rns.length} radionucléides) pour tous les utilisateurs ?`, { ok: 'Remplacer' })) return;
      await api.setParam('strategie_data', d); UI.toast('Données importées dans la base.', 'ok'); reset();
    };
    $('#b-pub', v).onclick = () => {
      const onMsg = async e => {
        if (e.origin !== 'app://embed' || e.source !== fr.contentWindow || !e.data || e.data.type !== 'strategie-data') return;
        window.removeEventListener('message', onMsg);
        if (!e.data.modified) return UI.toast('Aucune modification par rapport aux données de la base.');
        if (!await UI.confirm('Enregistrer les données modifiées (onglet « Données appareils ») dans la base partagée ? Elles deviendront la référence pour tous les utilisateurs.', { ok: 'Enregistrer' })) return;
        await api.setParam('strategie_data', e.data.data); UI.toast('Données enregistrées dans la base.', 'ok'); reset();
      };
      window.addEventListener('message', onMsg);
      fr.contentWindow.postMessage({ type: 'strategie-get' }, 'app://embed');
    };
  }
});

/* ---------- Modules prévus : import Excel générique en attendant le format définitif ---------- */
function futureModule(key, title, intro) {
  return {
    title,
    async render(v, p) {
      const L = (await api.list('imports', { where: { module: key } })).sort((a, b) => String(b.nom).localeCompare(String(a.nom)));
      v.innerHTML = `<div class="wrap"><ul class="alerts"><li>${intro}</li></ul>
        <div class="bar"><span class="muted">${L.length} fichier(s) importé(s)</span><span class="sp"></span><button class="btn pri" id="b-imp">Importer un fichier Excel</button></div>
        ${UI.table([{ l: 'Fichier', f: r => `<b>${esc(r.nom)}</b>` }, { l: 'Feuilles', f: r => ((r.donnees || {}).sheets || []).map(s => `<span class="tag">${esc(s.name)} (${s.rows.length} l.)</span>`).join('') }, { l: 'Importé le', f: r => UI.dateTime((r.donnees || {}).date) }],
          L, { click: true, empty: 'Aucun fichier importé.' })}</div>`;
      $('#b-imp', v).onclick = async () => {
        const x = await lireExcel(); if (!x) return;
        const sheets = x.sheets.map(s => ({ name: s.name, rows: s.rows.filter(r => r.some(c => c !== null && c !== '')).slice(0, 2000) }));
        await api.save('imports', { module: key, nom: x.name, donnees: { date: new Date().toISOString(), sheets } });
        UI.toast('Fichier importé.', 'ok'); App.render();
      };
      $$('tr.click', v).forEach(tr => tr.onclick = () => {
        const r = L[+tr.dataset.i], sh = (r.donnees || {}).sheets || [];
        const m = UI.modal({ title: r.nom, wide: true, body: `<div class="tabs">${sh.map((s, i) => `<button data-i="${i}" class="${i ? '' : 'on'}">${esc(s.name)}</button>`).join('')}</div><div id="sv"></div>`,
          buttons: [{ label: 'Supprimer', cls: 'danger', onClick: async () => { if (!await UI.confirm('Supprimer ce fichier importé ?', { ok: 'Supprimer', danger: true })) return false; await api.remove('imports', r.id); App.render(); } }, '|', { label: 'Fermer', cls: 'pri' }] });
        const show = i => { const s = sh[i] || { rows: [] }; $('#sv', m.body).innerHTML = `<div class="tbl-wrap" style="max-height:60vh"><table class="t"><tbody>${s.rows.map((row, j) => `<tr>${row.map(c => j === 0 ? `<th>${esc(c ?? '')}</th>` : `<td>${esc(c ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`; $$('.tabs button', m.body).forEach(b => b.classList.toggle('on', +b.dataset.i === i)); };
        $$('.tabs button', m.body).forEach(b => b.onclick = () => show(+b.dataset.i)); show(0);
      });
    }
  };
}
App.route('reflexe', futureModule('reflexe', 'Fiches réflexes', "Module prévu ultérieurement : les fiches réflexes peuvent déjà être importées depuis un fichier Excel et consultées sur la tablette. La mise en forme dédiée sera ajoutée ensuite."));
