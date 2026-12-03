/* Visionneuse de plans SVG multicalques (Inkscape, Illustrator, AutoCAD/QGIS exportés en SVG)
   1. liste des calques trouvés dans le fichier → choix des calques à ouvrir
   2. affichage avec zoom / déplacement tactile, calques activables à la volée */
'use strict';
const SvgPlan = (() => {
  const INK = 'http://www.inkscape.org/namespaces/inkscape';
  const isInkLayer = g => g.getAttributeNS(INK, 'groupmode') === 'layer' || g.getAttribute('inkscape:groupmode') === 'layer';
  const decodeAi = s => String(s).replace(/_x([0-9A-Fa-f]{2})_/g, (m, h) => String.fromCharCode(parseInt(h, 16))).replace(/_\d+_$/, '').replace(/_/g, ' ').trim();
  function layerName(g, n) {
    const t = g.querySelector(':scope > title');
    return g.getAttributeNS(INK, 'label') || g.getAttribute('inkscape:label') || g.getAttribute('data-name') || (t && t.textContent.trim()) || (g.id ? decodeAi(g.id) : '') || g.getAttribute('aria-label') || `Calque ${n}`;
  }
  const hiddenAttr = g => g.getAttribute('display') === 'none' || /display\s*:\s*none/.test(g.getAttribute('style') || '') || g.getAttribute('visibility') === 'hidden';

  /* Calques : groupes Inkscape (avec sous-calques), sinon groupes de premier niveau */
  function findLayers(svg) {
    const out = [];
    const walk = (node, depth, parent) => {
      for (const c of Array.from(node.children)) {
        if (c.tagName.toLowerCase() !== 'g') continue;
        if (isInkLayer(c)) { const L = { el: c, depth, parent, name: layerName(c, out.length + 1), visible: !hiddenAttr(c) }; out.push(L); walk(c, depth + 1, L); }
        else if (depth === 0) walk(c, depth, parent);   // calques Inkscape parfois enveloppés dans un groupe
      }
    };
    walk(svg, 0, null);
    if (out.length) return out;
    let top = Array.from(svg.children).filter(c => c.tagName.toLowerCase() === 'g');
    if (top.length === 1) { const inner = Array.from(top[0].children).filter(c => c.tagName.toLowerCase() === 'g'); if (inner.length > 1) top = inner; }
    if (top.length < 2) return [];
    return top.map((g, i) => ({ el: g, depth: 0, parent: null, name: layerName(g, i + 1), visible: !hiddenAttr(g) }));
  }

  /* Le fichier vient d'un dossier de plans : on retire tout ce qui pourrait s'exécuter */
  function sanitize(svg, dir) {
    svg.querySelectorAll('script, foreignObject, iframe, embed, object').forEach(e => e.remove());
    const all = [svg, ...svg.querySelectorAll('*')];
    for (const el of all) {
      for (const a of Array.from(el.attributes)) {
        const n = a.name.toLowerCase();
        if (n.startsWith('on')) el.removeAttribute(a.name);
        else if ((n === 'href' || n === 'xlink:href') && /^\s*javascript:/i.test(a.value)) el.removeAttribute(a.name);
        else if ((n === 'href' || n === 'xlink:href') && el.tagName.toLowerCase() === 'image' && !/^(data:|#|app:)/i.test(a.value)) {
          // image liée par un chemin relatif : servie depuis le dossier du plan
          const rel = decodeURIComponent(a.value.replace(/^file:\/\/\/?/i, ''));
          const abs = /^[a-zA-Z]:[\\/]|^\\\\|^\//.test(rel) ? rel : dir.replace(/[\\/]+$/, '') + (dir.includes('\\') ? '\\' : '/') + rel.replace(/\//g, dir.includes('\\') ? '\\' : '/');
          el.setAttribute(a.name, 'app://plan/?p=' + encodeURIComponent(abs));
        }
      }
    }
  }
  function setVis(L, on) { L.el.setAttribute('display', on ? 'inline' : 'none'); L.el.style.display = on ? 'inline' : 'none'; L.visible = on; }
  const memKey = p => 'spre.svg.calques:' + p;
  function mem(p) { try { return JSON.parse(localStorage.getItem(memKey(p)) || 'null'); } catch (e) { return null; } }
  function memSet(p, names) { try { localStorage.setItem(memKey(p), JSON.stringify(names)); } catch (e) {} }

  async function open(file) {
    let txt;
    try { const r = await fetch('app://plan/?p=' + encodeURIComponent(file.path)); if (!r.ok) throw new Error('accès refusé'); txt = await r.text(); }
    catch (e) { return UI.toast('Lecture du plan impossible : ' + e.message, 'bad'); }
    // attributs de gestion d'événements retirés avant même l'analyse du fichier (puis nettoyage complet du document)
    txt = txt.replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*')/gi, '');
    const doc = new DOMParser().parseFromString(txt, 'image/svg+xml');
    const svg = doc.documentElement;
    if (doc.querySelector('parsererror') || svg.tagName.toLowerCase() !== 'svg') return UI.toast('Fichier SVG illisible.', 'bad');
    const dir = file.path.replace(/[\\/][^\\/]*$/, '');
    sanitize(svg, dir);
    const layers = findLayers(svg);
    if (!layers.length) return viewer(file, svg, layers);
    const prev = mem(file.path);
    const checked = L => prev ? prev.includes(L.name) : L.visible;
    const m = UI.modal({ title: 'Calques à ouvrir · ' + file.name,
      body: `<p class="muted" style="margin-top:0">${layers.length} calque(s) dans ce plan. Cochez ceux à afficher (modifiable ensuite dans la visionneuse).</p>
        <div class="bar"><button class="btn sm" data-all="1">Tout cocher</button><button class="btn sm" data-all="0">Tout décocher</button><span class="sp"></span><span class="muted small" id="sv-n"></span></div>
        <div class="svl-list">${layers.map((L, i) => `<label class="chk svl-item" style="padding-left:${L.depth * 26}px"><input type="checkbox" data-l="${i}" ${checked(L) ? 'checked' : ''}> ${esc(L.name)}${L.visible ? '' : ' <span class="badge b-mut">masqué dans le fichier</span>'}</label>`).join('')}</div>`,
      buttons: [{ label: 'Annuler' }, { label: 'Ouvrir les calques sélectionnés', cls: 'pri', onClick: mm => {
        const on = new Set($$('[data-l]', mm.body).filter(c => c.checked).map(c => +c.dataset.l));
        if (!on.size) { UI.toast('Sélectionnez au moins un calque.', 'bad'); return false; }
        layers.forEach((L, i) => setVis(L, on.has(i)));
        memSet(file.path, layers.filter((L, i) => on.has(i)).map(L => L.name));
        setTimeout(() => viewer(file, svg, layers), 0);
      } }] });
    const count = () => { $('#sv-n', m.body).textContent = $$('[data-l]', m.body).filter(c => c.checked).length + ' / ' + layers.length + ' sélectionné(s)'; };
    $$('[data-all]', m.body).forEach(b => b.onclick = () => { $$('[data-l]', m.body).forEach(c => c.checked = b.dataset.all === '1'); count(); });
    // cocher un calque parent coche / décoche ses sous-calques
    m.body.addEventListener('change', e => {
      const i = +e.target.dataset.l; if (isNaN(i)) return;
      layers.forEach((L, j) => { let p = L.parent; while (p) { if (p === layers[i]) $(`[data-l="${j}"]`, m.body).checked = e.target.checked; p = p.parent; } });
      count();
    });
    count();
  }

  function viewer(file, svg, layers) {
    // dimensions de référence
    const vb = (svg.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);
    let W = vb.length === 4 && vb[2] > 0 ? vb[2] : parseFloat(svg.getAttribute('width')) || 1000;
    let H = vb.length === 4 && vb[3] > 0 ? vb[3] : parseFloat(svg.getAttribute('height')) || 700;
    if (!svg.getAttribute('viewBox')) svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('width', W); svg.setAttribute('height', H);
    svg.removeAttribute('style');
    const m = UI.modal({ title: file.name, wide: true,
      body: `<div class="svl-wrap">${layers.length ? `<aside class="svl-side"><div class="bar" style="margin:0 0 8px"><b>Calques</b><span class="sp"></span><button class="btn sm" data-all="1">Tous</button><button class="btn sm" data-all="0">Aucun</button></div>
          <div class="svl-list">${layers.map((L, i) => `<label class="chk svl-item" style="padding-left:${L.depth * 22}px"><input type="checkbox" data-l="${i}" ${L.visible ? 'checked' : ''}> ${esc(L.name)}</label>`).join('')}</div></aside>` : ''}
        <div class="svl-view"><div class="svl-tools"><button class="btn sm" data-z="in">＋</button><button class="btn sm" data-z="out">－</button><button class="btn sm" data-z="fit">Ajuster</button><button class="btn sm" data-z="1">100 %</button></div><div class="svl-stage"></div></div></div>`,
      buttons: [{ label: 'Ouvrir avec Windows', onClick: () => { api.openPath(file.path); return false; } }, '|', { label: 'Fermer', cls: 'pri' }] });
    m.el.querySelector('.modal').style.height = 'calc(100vh - 40px - var(--vkbd-h))';
    const stage = $('.svl-stage', m.body), view = $('.svl-view', m.body);
    stage.appendChild(document.importNode(svg, true));
    const live = stage.querySelector('svg');
    const liveLayers = layers.length ? findLayers(live) : [];
    let s = 1, tx = 0, ty = 0;
    const apply = () => { stage.style.transform = `translate(${tx}px,${ty}px) scale(${s})`; };
    const fit = () => { const r = view.getBoundingClientRect(); s = Math.min(r.width / W, r.height / H) * 0.96; tx = (r.width - W * s) / 2; ty = (r.height - H * s) / 2; apply(); };
    const zoomAt = (f, cx, cy) => { const ns = Math.max(0.02, Math.min(80, s * f)); tx = cx - (cx - tx) * (ns / s); ty = cy - (cy - ty) * (ns / s); s = ns; apply(); };
    requestAnimationFrame(fit);
    $$('[data-z]', m.body).forEach(b => b.onclick = () => { const r = view.getBoundingClientRect(); const z = b.dataset.z;
      if (z === 'fit') fit(); else if (z === '1') { s = 1; tx = (r.width - W) / 2; ty = (r.height - H) / 2; apply(); } else zoomAt(z === 'in' ? 1.4 : 1 / 1.4, r.width / 2, r.height / 2); });
    view.addEventListener('wheel', e => { e.preventDefault(); const r = view.getBoundingClientRect(); zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX - r.left, e.clientY - r.top); }, { passive: false });
    // déplacement au doigt / à la souris, zoom à deux doigts
    const pts = new Map(); let last = null, pinch = null;
    view.addEventListener('pointerdown', e => { if (e.target.closest('.svl-tools')) return; view.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); last = [e.clientX, e.clientY]; pinch = null; });
    view.addEventListener('pointermove', e => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      const r = view.getBoundingClientRect();
      if (pts.size === 2) {
        const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), c = [(a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top];
        if (pinch) { zoomAt(d / pinch.d, c[0], c[1]); tx += c[0] - pinch.c[0]; ty += c[1] - pinch.c[1]; apply(); }
        pinch = { d, c };
      } else if (last) { tx += e.clientX - last[0]; ty += e.clientY - last[1]; last = [e.clientX, e.clientY]; apply(); }
    });
    const up = e => { pts.delete(e.pointerId); pinch = null; last = pts.size === 1 ? [...pts.values()][0] : null; };
    view.addEventListener('pointerup', up); view.addEventListener('pointercancel', up);
    // calques à la volée
    const side = $('.svl-side', m.body);
    if (side) {
      const sync = () => { $$('[data-l]', side).forEach(c => setVis(liveLayers[+c.dataset.l], c.checked)); memSet(file.path, liveLayers.filter(L => L.visible).map(L => L.name)); };
      side.addEventListener('change', sync);
      $$('[data-all]', side).forEach(b => b.onclick = () => { $$('[data-l]', side).forEach(c => c.checked = b.dataset.all === '1'); sync(); });
    }
  }
  return { open, findLayers, sanitize };
})();
