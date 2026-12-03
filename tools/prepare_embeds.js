/* Prépare les pages intégrées à partir des fichiers d'origine (dossier sources/) :
   - Radioprotection_v1-16.html → src/renderer/embed/radioprotection.html
       ouverture directe d'un outil par ?outil=t-nuc (en-tête et barre d'onglets masqués)
   - strategie_mesure_v2.5.html → src/renderer/embed/strategie.html
       données de référence lues dans la base SPRE Terrain, échange avec l'appli par postMessage, sans polices en ligne
   Usage : node tools/prepare_embeds.js */
'use strict';
const fs = require('fs'), path = require('path');
const R = p => path.join(__dirname, '..', p);
function rep(s, a, b) { const n = s.split(a).length - 1; if (n !== 1) throw new Error('Motif trouvé ' + n + ' fois : ' + a.slice(0, 60)); return s.replace(a, () => b); }

/* ---- Radioprotection ---- */
let rp = fs.readFileSync(R('sources/Radioprotection_v1-16.html'), 'utf8');
const rpPatch = `<script src="app://ui/js/vkbd.js"></script>
<script>
/* SPRE Terrain : page servie par app://embed (origine distincte de l'application, sans accès à son API).
   Changement d'outil demandé par l'application : message { type: 'outil', id } */
window.addEventListener('message',function(e){if(e.origin!=='app://ui')return;var m=e.data||{};if(m.type==='outil'&&document.getElementById(m.id)){try{tab(m.id)}catch(x){}}});
/* ouverture directe d'un outil (?outil=t-xxx), en-tête et onglets masqués */
(function(){var q=new URLSearchParams(location.search),o=q.get('outil');if(!o||!document.getElementById(o))return;
var st=document.createElement('style');
st.textContent='header,nav#tabs{display:none!important}body{padding-bottom:12px!important}main{padding-top:6px}';
document.head.appendChild(st);document.documentElement.style.setProperty('--navh','0px');
try{tab(o)}catch(e){}
function sz(){document.documentElement.style.setProperty('--modh',Math.max(320,window.innerHeight-4)+'px')}
window.addEventListener('resize',sz);sz();setTimeout(sz,300);
})();
</script>
</body>`;
const i = rp.lastIndexOf('</body>');
rp = rp.slice(0, i) + rpPatch + rp.slice(i + 7);
fs.writeFileSync(R('src/renderer/embed/radioprotection.html'), rp);

/* ---- Stratégie de mesure ---- */
let st = fs.readFileSync(R('sources/strategie_mesure_v2.5.html'), 'utf8');
st = st.replace(/<link rel="preconnect"[^>]*>\s*/g, '').replace(/<link href="https:\/\/fonts\.googleapis\.com[^>]*>\s*/g, '');
st = rep(st, '<p class="note"><b>Données partagées par tous les utilisateurs :</b>',
  '<p class="note"><b>SPRE Terrain :</b> les données de référence sont celles de la base de l\'application (partagée entre tablettes via la base réseau). Pour publier tes modifications à tous les utilisateurs, utilise le bouton « Enregistrer dans la base » de la barre au-dessus ; pour charger un fichier JSON, « Importer un JSON dans la base ».</p>\n      <p class="note" style="display:none"><b>Données partagées par tous les utilisateurs :</b>');
st = rep(st, '</body>', '<script src="app://ui/js/vkbd.js"></script>\n</body>');
st = rep(st, 'loadRef().then(init);', `window.addEventListener('message', e => {
  if (e.origin !== 'app://ui') return;   // seule l'application peut piloter la page
  const m = e.data || {};
  if (m.type === 'strategie-get') e.source.postMessage({ type: 'strategie-data', data: DATA, modified: isModified() }, 'app://ui');
  if (m.type === 'strategie-reset-local') { storeDel(STORE_DATA); location.reload(); }
});
loadRef().then(init);`);
fs.writeFileSync(R('src/renderer/embed/strategie.html'), st);
console.log('Pages intégrées prêtes.');
