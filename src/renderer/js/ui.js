/* Outils d'interface communs : formatage, fenêtres, formulaires, cache du référentiel */
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = s => s === null || s === undefined ? '' : String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const UI = {
  fmt(x, d = 2) {
    if (x === null || x === undefined || x === '' || !isFinite(x)) return '—';
    if (Math.abs(x) > 0 && Math.abs(x) < 0.01) return x.toLocaleString('fr-FR', { maximumSignificantDigits: 2 });
    return Number(x).toLocaleString('fr-FR', { maximumFractionDigits: d });
  },
  date(iso) { if (!iso) return ''; const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso); return m ? `${m[3]}/${m[2]}/${m[1]}` : iso; },
  dateTime(iso) { if (!iso) return '—'; const d = new Date(iso); return isNaN(d) ? iso : d.toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }); },
  today() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; },
  yn(v) { return v === true || v === 'Oui' ? '<span class="badge b-ok">Oui</span>' : v === false || v === 'Non' ? '<span class="badge b-bad">Non</span>' : '<span class="muted">—</span>'; },
  norm(s) { return String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); },

  toast(msg, cls = '', ms = 2600) {
    const t = document.createElement('div'); t.className = 'toast ' + cls; t.textContent = msg;
    const box = $('#toasts'); box.appendChild(t); setTimeout(() => t.remove(), ms);
    while (box.children.length > 2) box.firstChild.remove();
  },

  modal({ title, body = '', wide = false, buttons = [], onClose }) {
    const bg = document.createElement('div'); bg.className = 'modal-bg';
    bg.innerHTML = `<div class="modal ${wide ? 'wide' : ''}"><div class="mh"><b>${esc(title)}</b><button class="btn sm" data-x>Fermer ✕</button></div><div class="mb">${body}</div><div class="mf"></div></div>`;
    const mf = $('.mf', bg);
    const api = { el: bg, body: $('.mb', bg), close() { if (window.VKBD) VKBD.hide(); bg.remove(); App.modalOpen--; if (onClose) onClose(); } };
    buttons.forEach(b => {
      if (b === '|') { const s = document.createElement('span'); s.className = 'sp'; mf.appendChild(s); return; }
      const e = document.createElement('button'); e.className = 'btn ' + (b.cls || ''); e.textContent = b.label;
      e.onclick = async () => { if (b.onClick) { const r = await b.onClick(api); if (r === false) return; } api.close(); };
      mf.appendChild(e);
    });
    if (!buttons.length) mf.remove();
    $('[data-x]', bg).onclick = () => api.close();
    document.body.appendChild(bg); App.modalOpen++;
    return api;
  },
  confirm(msg, { ok = 'Confirmer', danger = false, title = 'Confirmation' } = {}) {
    return new Promise(res => {
      let done = false;
      UI.modal({ title, body: `<p style="font-size:17px;margin:4px 0 8px">${msg}</p>`, onClose: () => { if (!done) res(false); },
        buttons: [{ label: 'Annuler', onClick: () => { done = true; res(false); } }, { label: ok, cls: danger ? 'danger' : 'pri', onClick: () => { done = true; res(true); } }] });
    });
  },
  info(title, html) { UI.modal({ title, body: html, buttons: [{ label: 'OK', cls: 'pri' }] }); },

  /* ----- formulaires -----
     champ : { k, l, t: text|num|date|time|textarea|select|multi|check|yn|dir|seg|ro|html, opts, wide, hint, ph } */
  opts(o) { return (o || []).map(x => typeof x === 'object' ? x : { v: x, l: x }); },
  field(f, v) {
    const id = 'f_' + f.k + '_' + Math.random().toString(36).slice(2, 7);
    const lab = f.l ? `<label for="${id}">${esc(f.l)}</label>` : '';
    const hint = f.hint ? `<span class="hint">${f.hint}</span>` : '';
    const cls = 'fld' + (f.wide || f.t === 'textarea' || f.t === 'multi' ? ' wide' : '');
    const val = v === null || v === undefined ? '' : v;
    let inp = '';
    switch (f.t || 'text') {
      case 'num': inp = `<input id="${id}" type="text" inputmode="decimal" data-kb="num" data-k="${f.k}" value="${esc(typeof val === 'number' ? String(val).replace('.', ',') : val)}" placeholder="${esc(f.ph || '')}">`; break;
      case 'date': inp = `<input id="${id}" type="date" data-k="${f.k}" value="${esc(val)}">`; break;
      case 'time': inp = `<input id="${id}" type="time" data-k="${f.k}" value="${esc(val)}">`; break;
      case 'textarea': inp = `<textarea id="${id}" data-k="${f.k}" rows="${f.rows || 3}" placeholder="${esc(f.ph || '')}">${esc(val)}</textarea>`; break;
      case 'select': inp = `<select id="${id}" data-k="${f.k}" data-kb="none">${f.empty !== false ? '<option value=""></option>' : ''}${UI.opts(f.opts).map(o => `<option value="${esc(o.v)}" ${String(o.v) === String(val) ? 'selected' : ''}>${esc(o.l)}</option>`).join('')}</select>`; break;
      case 'multi': { const sel = Array.isArray(v) ? v.map(String) : [];
        inp = `<div class="chips" data-k="${f.k}" data-t="multi">${UI.opts(f.opts).map(o => `<button type="button" class="c ${sel.includes(String(o.v)) ? 'on' : ''}" data-v="${esc(o.v)}">${esc(o.l)}</button>`).join('') || '<span class="muted small">Aucun choix disponible.</span>'}</div>`; break; }
      case 'seg': case 'yn': { const o = f.t === 'yn' ? [{ v: 'Oui', l: 'OUI' }, { v: 'Non', l: 'NON' }] : UI.opts(f.opts);
        inp = `<div class="seg" data-k="${f.k}" data-t="seg" data-v="${esc(val)}">${o.map(x => `<button type="button" data-v="${esc(x.v)}" class="${String(x.v) === String(val) ? 'on' : ''} ${f.t === 'yn' ? 'v-' + String(x.v).toLowerCase() : ''}">${esc(x.l)}</button>`).join('')}</div>`; break; }
      case 'check': return `<div class="${cls}"><span class="lbl">&nbsp;</span><label class="chk"><input type="checkbox" data-k="${f.k}" ${v ? 'checked' : ''}> ${esc(f.l)}</label>${hint}</div>`;
      case 'dir': inp = `<div class="inrow"><input id="${id}" type="text" data-k="${f.k}" value="${esc(val)}" placeholder="${esc(f.ph || '')}"><button type="button" class="btn" data-dir="${f.k}">Parcourir…</button></div>`; break;
      case 'ro': inp = `<input id="${id}" type="text" readonly data-k="${f.k}" data-kb="none" value="${esc(val)}">`; break;
      case 'html': return `<div class="${cls}">${lab}${f.html || ''}</div>`;
      default: inp = `<input id="${id}" type="text" data-k="${f.k}" value="${esc(val)}" placeholder="${esc(f.ph || '')}" ${f.list ? `list="${f.list}"` : ''}>`;
    }
    return `<div class="${cls}" data-fld="${f.k}">${lab}${inp}${hint}</div>`;
  },
  form(fields, values = {}) { return `<div class="form">${fields.map(f => UI.field(f, values[f.k])).join('')}</div>`; },
  bind(root, onChange) {
    root.addEventListener('click', async e => {
      const c = e.target.closest('.chips[data-t=multi] .c');
      if (c) { c.classList.toggle('on'); onChange && onChange(c.parentElement.dataset.k); return; }
      const s = e.target.closest('.seg[data-t=seg] button');
      if (s) {
        const seg = s.parentElement, was = s.classList.contains('on');
        $$('button', seg).forEach(b => b.classList.remove('on'));
        if (!was || seg.dataset.req) { s.classList.add('on'); seg.dataset.v = s.dataset.v; } else seg.dataset.v = '';
        onChange && onChange(seg.dataset.k); return;
      }
      const d = e.target.closest('[data-dir]');
      if (d) { const inp = $(`[data-k="${d.dataset.dir}"]`, root); const p = await api.openDir({ defaultPath: inp.value || undefined }); if (p) { inp.value = p; onChange && onChange(d.dataset.dir); } }
    });
    if (onChange) { root.addEventListener('input', e => { if (e.target.dataset.k) onChange(e.target.dataset.k); }); root.addEventListener('change', e => { if (e.target.dataset.k) onChange(e.target.dataset.k); }); }
  },
  read(root, fields) {
    const o = {};
    for (const f of fields) {
      const el = $(`[data-k="${f.k}"]`, root); if (!el) continue;
      const t = f.t || 'text';
      if (t === 'num') o[f.k] = Calc.num(el.value);
      else if (t === 'multi') o[f.k] = $$('.c.on', el).map(b => b.dataset.v);
      else if (t === 'seg' || t === 'yn') o[f.k] = el.dataset.v || '';
      else if (t === 'check') o[f.k] = el.checked;
      else if (t === 'html' || t === 'ro') continue;
      else o[f.k] = el.value.trim();
    }
    return o;
  },

  /* tableau simple avec recherche */
  table(cols, rows, { click, empty = 'Aucune donnée.' } = {}) {
    if (!rows.length) return `<div class="empty">${empty}</div>`;
    return `<div class="tbl-wrap"><table class="t"><thead><tr>${cols.map(c => `<th class="${c.n ? 'n' : ''}">${c.l}</th>`).join('')}</tr></thead><tbody>${rows.map((r, i) =>
      `<tr class="${click ? 'click' : ''}" data-i="${i}">${cols.map(c => `<td class="${c.n ? 'n' : ''}">${c.f ? c.f(r) : esc(r[c.k])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  },

  /* signature tactile sur canvas */
  signature(canvas, dataUrl) {
    const ctx = canvas.getContext('2d');
    const fit = () => { const r = canvas.getBoundingClientRect(); canvas.width = r.width * 2; canvas.height = r.height * 2; ctx.scale(2, 2); ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.strokeStyle = '#111'; if (canvas._img) ctx.drawImage(canvas._img, 0, 0, r.width, r.height); };
    if (dataUrl) { const im = new Image(); im.onload = () => { canvas._img = im; fit(); }; im.src = dataUrl; }
    requestAnimationFrame(fit);
    let drawing = false, last = null;
    const pos = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    let has = !!dataUrl;
    canvas.addEventListener('pointerdown', e => { drawing = true; last = pos(e); canvas.setPointerCapture(e.pointerId); has = true; });
    canvas.addEventListener('pointermove', e => { if (!drawing) return; const p = pos(e); ctx.beginPath(); ctx.moveTo(...last); ctx.lineTo(...p); ctx.stroke(); last = p; });
    canvas.addEventListener('pointerup', () => { drawing = false; });
    return {
      clear() { canvas._img = null; has = false; ctx.clearRect(0, 0, canvas.width, canvas.height); },
      value() { return has ? canvas.toDataURL('image/png') : ''; }
    };
  },

  /* impression / PDF : contenu placé dans #print-root puis rendu par Electron */
  async pdf(html, name, opts = {}) {
    const pr = $('#print-root'); pr.innerHTML = `<div class="pr">${html}</div>`;
    await new Promise(r => setTimeout(r, 150));
    try { const f = await api.savePdf(name, opts); if (f) UI.toast('PDF enregistré.', 'ok'); }
    catch (e) { UI.toast('PDF impossible : ' + e.message, 'bad'); }
    finally { pr.innerHTML = ''; }
  },
  async logoUrl() {
    try { const r = await fetch('app://ui/embed/logo_cea.png', { cache: 'no-store' }); return r.ok ? 'app://ui/embed/logo_cea.png?' + Date.now() : ''; } catch (e) { return ''; }
  }
};

/* ----- Cache du référentiel (installations, émissaires, types, agents, groupes) ----- */
const Ref = {
  inst: [], emis: [], balises: [], types: [], agents: [], groupes: [],
  async load() {
    const [inst, emis, types, agents, groupes, balises] = await Promise.all(['installations', 'emissaires', 'types_surveillance', 'agents', 'groupes', 'balises'].map(t => api.list(t)));
    this.balises = balises.sort((a, b) => String(a.nom || '').localeCompare(String(b.nom || ''), 'fr'));
    const byNom = (a, b) => String(a.nom || '').localeCompare(String(b.nom || ''), 'fr');
    this.inst = inst.sort(byNom); this.emis = emis.sort(byNom); this.agents = agents.sort(byNom); this.groupes = groupes.sort(byNom);
    this.types = types.sort((a, b) => (+a.ordre || 99) - (+b.ordre || 99) || byNom(a, b));
  },
  instOf(id) { return this.inst.find(x => x.id === id); },
  emisOf(id) { return this.emis.find(x => x.id === id); },
  typeOf(id) { return this.types.find(x => x.id === id); },
  agentOf(id) { return this.agents.find(x => x.id === id); },
  agentNom(a) { return a ? `${(a.nom || '').toUpperCase()} ${a.prenom || ''}`.trim() : ''; },
  emisOfInst(id) { return this.emis.filter(e => e.installation_id === id); },
  /* ancienne coche globale (v1.1.x) : sert de valeur par défaut aux moyens de surveillance enregistrés avant la v1.2 */
  enSuivi(o, kind) { return o.suivi === null || o.suivi === undefined || o.suivi === '' ? kind === 'emissaire' : !!+o.suivi || o.suivi === true; },
  /* « Remplir la fiche de suivi » : coche de chaque moyen de surveillance (PIAFF, Barboteur C14…) */
  survEnSuivi(c, s) { return s.suivi === null || s.suivi === undefined || s.suivi === '' ? this.enSuivi(c, c.kind || 'emissaire') : s.suivi === true || !!+s.suivi; },
  survsEnSuivi(c) { return (c.surveillances || []).filter(s => this.typeOf(s.type_id) && this.survEnSuivi(c, s)); },
  /* émissaires et balises (cibles d'une fiche de suivi) */
  cibles(instId, onlySuivi = true) {
    const E = this.emis.filter(e => !instId || e.installation_id === instId).map(e => Object.assign({ kind: 'emissaire' }, e));
    const B = this.balises.filter(b => !instId || b.installation_id === instId).map(b => Object.assign({ kind: 'balise' }, b));
    return E.concat(B).filter(c => !onlySuivi || this.survsEnSuivi(c).length > 0);
  },
  cibleOf(id) {
    const e = this.emisOf(id); if (e) return Object.assign({ kind: 'emissaire' }, e);
    const b = this.balises.find(x => x.id === id); return b ? Object.assign({ kind: 'balise' }, b) : null;
  },
  tableOf(c) { return c && c.kind === 'balise' ? 'balises' : 'emissaires'; }
};
