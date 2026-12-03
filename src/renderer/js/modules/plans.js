/* Plans : accès direct aux plans de toutes les installations (tuile « Plans » de l'accueil) */
'use strict';
App.route('plans', {
  title: p => { const i = p.inst && Ref.instOf(p.inst); return i ? 'Plans · ' + i.nom : 'Plans des installations'; },
  sub: 'PDF, images et plans SVG multicalques des répertoires de plans',
  async render(v, p) {
    const inst = p.inst && Ref.instOf(p.inst);
    if (inst) {
      v.innerHTML = `<div class="wrap"><div id="pl-pane"></div></div>`;
      return plansPane($('#pl-pane', v), inst);   // même affichage que l'onglet Plans de l'installation
    }
    const avec = Ref.inst.filter(i => i.rep_plans), sans = Ref.inst.filter(i => !i.rep_plans);
    v.innerHTML = `<div class="wrap">
      ${avec.length ? `<div class="bar"><input type="text" id="pl-q" placeholder="Rechercher une installation…" style="max-width:360px"><span class="sp"></span><span class="muted">${avec.length} installation(s) avec plans</span></div>
        <div class="tiles" id="pl-tiles">${avec.map(i => `<button class="tile" style="--tc:var(--c2);min-height:104px" data-inst="${esc(i.id)}" data-n="${esc(UI.norm(i.nom + ' ' + (i.code || '')))}">
          <div><div class="ic">🗺️</div><div class="tt">${esc(i.nom)}</div></div><div class="st" style="word-break:break-all">${esc(i.rep_plans)}</div></button>`).join('')}</div>`
        : `<div class="empty">Aucune installation n'a de répertoire de plans. Il se renseigne dans Configuration → Installations &amp; émissaires, onglet « Général » de l'installation.</div>`}
      ${sans.length && avec.length ? `<p class="muted small" style="margin-top:14px">Sans répertoire de plans : ${sans.map(i => esc(i.nom)).join(', ')}.</p>` : ''}
    </div>`;
    const q = $('#pl-q', v);
    if (q) q.oninput = () => { const t = UI.norm(q.value); $$('#pl-tiles .tile', v).forEach(b => { b.style.display = t && !b.dataset.n.includes(t) ? 'none' : ''; }); };
    $$('#pl-tiles .tile', v).forEach(b => b.onclick = () => App.go('plans', { inst: b.dataset.inst }));
  }
});
