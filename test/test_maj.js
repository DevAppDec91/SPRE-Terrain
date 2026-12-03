/* Tests du processus de mise à jour (recherche, contrôle, extraction d'app.asar, script d'installation) */
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const { execFileSync } = require('child_process');
const M = require('../src/main/updater');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'spre-maj-'));

/* app.asar minimal (format asar) contenant un package.json */
function fauxAsar(pkg) {
  const data = Buffer.from(JSON.stringify(pkg));
  const str = Buffer.from(JSON.stringify({ files: { 'package.json': { size: data.length, offset: '0' }, 'src': { files: {} } } }));
  const pad = Math.ceil(str.length / 4) * 4, hp = Buffer.alloc(8 + pad);
  hp.writeUInt32LE(4 + pad, 0); hp.writeUInt32LE(str.length, 4); str.copy(hp, 8);
  const head = Buffer.alloc(8); head.writeUInt32LE(4, 0); head.writeUInt32LE(hp.length, 4);
  return Buffer.concat([head, hp, data]);
}
function fauxZip(nom, pkg, { complet = false } = {}) {
  const d = path.join(tmp, 'z_' + Math.random().toString(36).slice(2)); fs.mkdirSync(path.join(d, 'SPRE_Terrain', 'resources'), { recursive: true });
  fs.writeFileSync(path.join(d, 'SPRE_Terrain', 'resources', 'app.asar'), fauxAsar(pkg));
  if (complet) fs.writeFileSync(path.join(d, 'SPRE_Terrain', 'SPRE_Terrain.exe'), 'MZ');
  const z = path.join(tmp, nom); execFileSync('zip', ['-q', '-r', z, 'SPRE_Terrain'], { cwd: d });
  return z;
}
const sha = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

(async () => {
  ok(M.cmpVer('1.10.0', '1.9.3') === 1 && M.cmpVer('1.4.0', '1.4.0') === 0 && M.cmpVer('1.3.9', '1.4.0') === -1, 'comparaison de versions');
  ok(M.asarPackage(fauxAsar({ name: 'spre-terrain', version: '2.0.0' })).version === '2.0.0', 'lecture du package.json dans app.asar');
  const out = path.join(tmp, 'maj');
  const z1 = fauxZip('SPRE_Terrain-1.5.1-mise-a-jour.zip', { name: 'spre-terrain', version: '1.5.1', spre: { electron: '45.6.0' } });
  let r = await M.prepare(z1, { current: '1.5.0', electron: '45.6.0', expectedSha: sha(z1), outDir: out });
  ok(r.version === '1.5.1' && r.plusRecente && fs.existsSync(r.file) && M.asarPackage(fs.readFileSync(r.file)).version === '1.5.1', 'zip de mise à jour : app.asar extrait et contrôlé');
  ok(!/\.asar$/.test(r.file), "fichier préparé sans extension .asar (non ouvert comme archive par Electron)");
  await assert.rejects(M.prepare(z1, { current: '1.5.0', electron: '45.6.0', expectedSha: 'a'.repeat(64), outDir: out }), /SHA-256/); n++;
  await assert.rejects(M.prepare(z1, { current: '1.5.0', electron: '46.0.0', expectedSha: null, outDir: out }), /moteur Electron 45\.6\.0/); n++;
  const z2 = fauxZip('autre.zip', { name: 'mes-taches', version: '9.0.0' });
  await assert.rejects(M.prepare(z2, { current: '1.5.0', outDir: out }), /n'est pas une mise à jour de SPRE Terrain/); n++;
  const z3 = fauxZip('SPRE_Terrain-1.6.0-windows-x64.zip', { name: 'spre-terrain', version: '1.6.0' }, { complet: true });
  ok((await M.prepare(z3, { current: '1.5.0', outDir: out })).version === '1.6.0', 'le zip complet est aussi accepté (app.asar extrait)');
  fs.writeFileSync(path.join(tmp, 'pas_un_zip.zip'), 'xx'); await assert.rejects(M.prepare(path.join(tmp, 'pas_un_zip.zip'), { current: '1', outDir: out }), /zip illisible/); n++;

  // dossier réseau : la version la plus haute est retenue, avec son .sha256
  const dir = path.join(tmp, 'partage'); fs.mkdirSync(dir);
  for (const v of ['1.4.0', '1.10.2', '1.9.0']) fs.copyFileSync(z1, path.join(dir, `SPRE_Terrain-${v}-mise-a-jour.zip`));
  fs.writeFileSync(path.join(dir, 'SPRE_Terrain-1.10.2-mise-a-jour.zip.sha256'), sha(z1) + '  SPRE_Terrain-1.10.2-mise-a-jour.zip');
  fs.writeFileSync(path.join(dir, 'MesTaches-9.9.9.zip'), 'x');
  const d = await M.checkDir(dir);
  ok(d.version === '1.10.2' && d.shaChemin && d.taille > 0, 'dossier réseau : dernière version et empreinte trouvées');
  ok(await M.shaOf(null, d) === sha(z1), 'dossier réseau : empreinte lue');

  // GitHub : releases « spre-v* » seulement (celles de Mes Tâches sont ignorées)
  const rel = [
    { tag_name: 'v3.3.0', assets: [{ name: 'MesTaches-3.3.0-windows-x64.zip', browser_download_url: 'x' }] },
    { tag_name: 'spre-v1.4.0', assets: [{ name: 'SPRE_Terrain-1.4.0-mise-a-jour.zip', size: 5, browser_download_url: 'u140' }] },
    { tag_name: 'spre-v1.5.0', body: 'notes', html_url: 'h', assets: [{ name: 'SPRE_Terrain-1.5.0-mise-a-jour.zip', size: 6, browser_download_url: 'u150' }, { name: 'SPRE_Terrain-1.5.0-mise-a-jour.zip.sha256', browser_download_url: 's150' }, { name: 'SPRE_Terrain-1.5.0-windows-x64.zip' }] },
    { tag_name: 'spre-v9.0.0', draft: true, assets: [{ name: 'SPRE_Terrain-9.0.0-mise-a-jour.zip' }] }
  ];
  const g = await M.checkGithub(async () => ({ ok: true, json: async () => rel }));
  ok(g.version === '1.5.0' && g.url === 'u150' && g.shaUrl === 's150' && g.notes === 'notes', 'GitHub : dernière release SPRE Terrain (brouillons et Mes Tâches ignorés)');

  // téléchargement en flux avec progression
  const buf = fs.readFileSync(z1); let prog = 0;
  const fakeFetch = async () => new Response(buf, { headers: { 'content-length': String(buf.length) } });
  const dl = path.join(tmp, 'dl.zip'); await M.fetchTo(fakeFetch, 'x', dl, (a) => { prog = a; });
  ok(sha(dl) === sha(z1) && prog === buf.length, 'téléchargement complet avec progression');

  // script d'installation Windows
  const s = M.installScript({ pid: 1234, exe: 'C:\\Outils\\SPRE_Terrain\\SPRE_Terrain.exe', resources: 'C:\\Outils\\SPRE_Terrain\\resources', newAsar: 'C:\\d\\maj\\app-1.5.1.asar.new' });
  ok(/PID eq 1234/.test(s) && s.includes('copy /y "C:\\Outils\\SPRE_Terrain\\resources\\app.asar" "C:\\Outils\\SPRE_Terrain\\resources\\app.asar.bak"') && s.includes('copy /y "C:\\d\\maj\\app-1.5.1.asar.new" "C:\\Outils\\SPRE_Terrain\\resources\\app.asar"') && /start "" "C:\\Outils\\SPRE_Terrain\\SPRE_Terrain.exe"/.test(s), 'script : attente, sauvegarde, remplacement, relance');
  ok(!/SPRE_Terrain\.exe" "/.test(s) && !/copy[^\r\n]*SPRE_Terrain\.exe/.test(s), "script : le programme .exe n'est jamais remplacé");
  const sr = M.installScript({ pid: 1, exe: 'e.exe', resources: 'R', restore: true });
  ok(sr.includes('copy /y "R\\app.asar.bak" "R\\app.asar"') && !sr.includes('"R\\app.asar" "R\\app.asar.bak"'), 'script : retour à la version précédente');
  ok(s.includes('\r\n'), 'script : fins de ligne Windows');

  const pkg = require('../package.json');
  ok(pkg.spre && pkg.spre.electron === pkg.devDependencies.electron, 'package.json : moteur Electron déclaré pour le contrôle des mises à jour');
  console.log(`✓ ${n} vérifications réussies (mise à jour)`);
})().catch(e => { console.error(e); process.exit(1); });
