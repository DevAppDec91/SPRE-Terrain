/* Modules intégrés : outils de radioprotection (extraits de Radioprotection v1.16), stratégie de mesure / MIARO,
   et modules prévus (contrôle d'ambiance, fiches réflexes) avec import Excel générique */
'use strict';

/* Injecte le clavier virtuel dans une page intégrée (même origine app://) */
function injectVkbd(frame) {
  frame.addEventListener('load', () => {
    try {
      const d = frame.contentDocument; if (!d || d.getElementById('vk')) return;
      const s = d.createElement('script'); s.src = 'app://ui/js/vkbd.js'; d.head.appendChild(s);
    } catch (e) { /* page d'une autre origine */ }
  });
}

const OUTILS = [
  ['t-nuc', '⚛', 'Nucléides', 'Fiches radionucléides, émissions, DPUI, recherche par raie'],
  ['t-dec', '⏱', 'Décroissance', 'Activité à une date, filiation'],
  ['t-dos', '◉', 'Débit de dose', 'Source ponctuelle, écrans, TVL'],
  ['t-dl', '🧪', 'Dose labo', 'Dose en manipulation de laboratoire'],
  ['t-sur', '▤', 'Activité surfacique', 'Contamination surfacique, rendements'],
  ['t-gf', 'γ', 'Gamma', 'GammaFinder : identification par énergie de raie']
];
App.route('outils', {
  title: 'Outils radioprotection', sub: 'Extraits de Radioprotection v1.16',
  async render(v, p) {
    if (!p.t) {
      v.innerHTML = `<div class="wrap"><div class="tiles big">${OUTILS.map(([id, ic, tt, st], i) =>
        `<button class="tile" style="--tc:var(--c${(i % 5) + 1})" data-t="${id}"><div><div class="ic">${ic}</div><div class="tt">${tt}</div></div><div class="st">${st}</div></button>`).join('')}</div></div>`;
      $$('.tile', v).forEach(t => t.onclick = () => App.go('outils', { t: t.dataset.t }));
      return;
    }
    v.innerHTML = `<div class="frame-bar"><div class="seg">${OUTILS.map(([id, ic, tt]) => `<button data-t="${id}" class="${id === p.t ? 'on' : ''}">${ic} ${tt}</button>`).join('')}</div></div>
      <iframe class="embed" id="rp-frame" src="app://ui/embed/radioprotection.html?outil=${encodeURIComponent(p.t)}"></iframe>`;
    const fr = $('#rp-frame', v); injectVkbd(fr);
    $$('.frame-bar button', v).forEach(b => b.onclick = () => {
      $$('.frame-bar button', v).forEach(x => x.classList.toggle('on', x === b));
      App.setParams({ t: b.dataset.t });
      try { fr.contentWindow.tab(b.dataset.t); } catch (e) { fr.src = 'app://ui/embed/radioprotection.html?outil=' + b.dataset.t; }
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
    v.innerHTML = `<div class="frame-bar"><div class="seg"><button data-t="strat" class="${t === 'strat' ? 'on' : ''}">🎯 Stratégie de mesure</button><button data-t="miaro" class="${t === 'miaro' ? 'on' : ''}">⌖ MIARO Contamination</button></div>
      <span style="flex:1"></span>${t === 'strat' ? `<button class="btn sm" id="b-imp">Importer un JSON dans la base</button><button class="btn sm pri" id="b-pub">Enregistrer dans la base</button>` : ''}</div>
      <iframe class="embed" id="st-frame" src="${t === 'strat' ? 'app://ui/embed/strategie.html' : 'app://ui/embed/radioprotection.html?outil=t-miaro'}"></iframe>`;
    const fr = $('#st-frame', v); injectVkbd(fr);
    $$('.frame-bar .seg button', v).forEach(b => b.onclick = () => { App.setParams({ t: b.dataset.t }); App.render(); });
    if (t !== 'strat') return;
    const reset = () => { try { fr.contentWindow.postMessage({ type: 'strategie-reset-local' }, '*'); } catch (e) { fr.src = fr.src; } };
    $('#b-imp', v).onclick = async () => {
      const j = await api.readJson(); if (!j) return;
      const d = j.data;
      if (!d || !Array.isArray(d.devices) || !Array.isArray(d.rns)) return UI.toast('Fichier invalide : appareils (devices) et radionucléides (rns) attendus.', 'bad');
      if (!await UI.confirm(`Remplacer les données de référence de la stratégie de mesure par « ${esc(j.name)} » (${d.devices.length} appareils, ${d.rns.length} radionucléides) pour tous les utilisateurs ?`, { ok: 'Remplacer' })) return;
      await api.setParam('strategie_data', d); UI.toast('Données importées dans la base.', 'ok'); reset();
    };
    $('#b-pub', v).onclick = () => {
      const onMsg = async e => {
        if (!e.data || e.data.type !== 'strategie-data') return;
        window.removeEventListener('message', onMsg);
        if (!e.data.modified) return UI.toast('Aucune modification par rapport aux données de la base.');
        if (!await UI.confirm('Enregistrer les données modifiées (onglet « Données appareils ») dans la base partagée ? Elles deviendront la référence pour tous les utilisateurs.', { ok: 'Enregistrer' })) return;
        await api.setParam('strategie_data', e.data.data); UI.toast('Données enregistrées dans la base.', 'ok'); reset();
      };
      window.addEventListener('message', onMsg);
      fr.contentWindow.postMessage({ type: 'strategie-get' }, '*');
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
        const x = await api.readExcel(); if (!x) return;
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
App.route('ambiance', futureModule('ambiance', "Contrôle d'ambiance", "Module prévu ultérieurement : l'import du fichier Excel de contrôle d'ambiance est déjà possible (stockage et consultation dans la base partagée). Les calculs et la saisie seront ajoutés quand le format du fichier sera arrêté."));
App.route('reflexe', futureModule('reflexe', 'Fiches réflexes', "Module prévu ultérieurement : les fiches réflexes peuvent déjà être importées depuis un fichier Excel et consultées sur la tablette. La mise en forme dédiée sera ajoutée ensuite."));
