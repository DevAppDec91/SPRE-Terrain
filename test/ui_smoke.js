/* Test d'interface de bout en bout (Electron + Playwright, sous Xvfb) : xvfb-run node test/ui_smoke.js */
'use strict';
const { _electron: electron } = require('playwright-core');
const path = require('path'), fs = require('fs'), os = require('os');
const OUT = process.env.SHOTS || '/tmp/shots'; fs.mkdirSync(OUT, { recursive: true });
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'spre-ui-'));
const NET = path.join(DATA, 'partage'); fs.mkdirSync(NET);
const FX = n => path.join(__dirname, 'fixtures', n);   // classeurs synthétiques (tools/fixtures_synthetiques.js) ; variables F7/ZON/F12/PSAC pour les vrais fichiers
const ZON = process.env.ZON || FX('Zonage_synthetique.xlsx'), F12 = process.env.F12 || FX('F12_synthetique.xlsx'), PSAC = process.env.PSAC || FX('Voies_synthetique.xlsx');
const errors = [];
(async () => {
  fs.writeFileSync(path.join(DATA, 'config.json'), JSON.stringify({ fullscreen: false, deviceName: 'TEST' }));
  const app = await electron.launch({ executablePath: require('electron'), args: [process.env.APP_PATH || path.join(__dirname, '..'), '--no-sandbox'], env: Object.assign({}, process.env, { SPRE_DATA_DIR: DATA, SPRE_UTILISATEUR: 'mcurie' }) });
  const win = await app.firstWindow();
  win.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 90) + ' @ ' + JSON.stringify(m.location())); });
  win.on('pageerror', e => errors.push('pageerror: ' + e.message));
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.setFullScreen(false); w.setSize(1280, 800); });
  const shot = async n => { await win.waitForTimeout(400); await win.screenshot({ path: path.join(OUT, n + '.png') }); };
  const cfgTab = async t => { await win.click('#b-home'); await win.click('[data-go=config]'); await win.click(`.tabs button[data-t=${t}]`); };
  const mockOpen = f => app.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] }); }, f);
  await app.evaluate(({ dialog, shell }, out) => { dialog.showSaveDialog = async (w, o) => ({ canceled: false, filePath: out + '/' + String((o && o.defaultPath) || 'x').split(/[\\/]/).pop() }); shell.openPath = async () => ''; }, OUT);
  await win.waitForSelector('.tile');
  await shot('01_accueil');
  // compte Windows hors liste des agents : consultation (zonage, installations) ; puis mode administrateur
  if (await win.$('[data-go=suivi]') || !await win.$('[data-go=zonage]') || !/Consultation/.test(await win.textContent('#b-ident'))) throw new Error('profil hors liste : accueil inattendu');
  await win.click('#b-admin'); await win.waitForSelector('.modal #ad-a');
  await win.fill('#ad-a', 'motdepasse1'); await win.fill('#ad-b', 'motdepasse1'); await win.click('.modal .btn.pri');
  await win.waitForSelector('#b-ident.admin'); await win.waitForSelector('[data-go=suivi]'); await shot('01b_admin');

  // configuration de la base réseau
  await win.click('#st-db'); await win.waitForSelector('#c-net');
  await win.fill('#c-net', path.join(NET, 'spre_terrain.sqlite'));
  await win.click('#c-test'); await win.waitForTimeout(300);
  await win.click('#c-save'); await win.waitForTimeout(1500);
  await shot('02_config_base');

  // installation
  await win.click('#b-home'); await win.click('[data-go=installations]'); await win.click('#b-new');
  await win.fill('[data-k=nom]', 'OSIRIS'); await win.fill('[data-k=inb]', 'INB 40'); await win.fill('[data-k=batiment]', '635F');
  await win.click('#b-save'); await win.waitForSelector('#b-new');
  // émissaire avec 2 surveillances
  await win.click('#b-new'); if (await win.$('.modal [data-k=repere]')) throw new Error('champ Repère encore présent'); await win.fill('.modal [data-k=nom]', 'E1 Cheminée principale'); await win.selectOption('.modal [data-k=classement]', 'EIP');
  await win.click('.modal [data-sv-chips] >> text=PIAFF'); await win.click('.modal [data-sv-chips] >> text=Barboteur C14');
  await win.fill('.modal [data-surv=ts-piaff] [data-k=appareil]', 'PIAFF-0042');
  await win.fill('.modal [data-surv=ts-barb-c14] [data-k=appareil]', 'HAG-7000-118'); await win.click('.modal [data-sv-chips] >> text=Barboteur H3'); await win.uncheck('.modal [data-surv=ts-barb-h3] [data-k=suivi]');
  await shot('03_emissaire');
  await win.click('.modal .btn.pri'); await win.waitForTimeout(500);
  await shot('04_emissaires');

  // balise avec fiche de suivi
  await win.click('.tabs button[data-t=bal]'); await win.click('#b-new'); await win.fill('.modal [data-k=nom]', 'BAL-AERO-01'); if (await win.$('.modal [data-k=coefficient]')) throw new Error('ancien champ coefficient affiché'); await win.fill('.modal [data-k=type]', 'AEROSOL BG'); await win.fill('.modal [data-k=capteur]', 'CFSB'); await win.click('.modal [data-k=tcr] [data-v=Oui]'); await win.fill('.modal [data-k=rca_ref]', '1160'); await win.fill('.modal [data-k=kd]', '0,23'); await win.fill('.modal [data-k=x]', 'Sans objet'); await win.fill('.modal [data-k=s1]', '1 LDO');
  if (await win.$('.modal .form [data-k=suivi]:not([data-surv] *)')) throw new Error('coche « fiche de suivi » hors des moyens de surveillance'); await win.click('.modal [data-sv-chips] >> text=Aérosol'); await win.fill('.modal [data-surv=ts-aerosol] [data-k=debit_th]', '10');
  await shot('04b_balise'); await win.click('.modal .btn.pri'); await win.waitForTimeout(500); await shot('04c_balises');
  // plans SVG multicalques
  const PLANS = path.join(DATA, 'plans'); fs.mkdirSync(PLANS); for (const f of ['plan_inkscape.svg', 'plan_illustrator.svg']) fs.copyFileSync(path.join(__dirname, 'fixtures', f), path.join(PLANS, f));
  await win.click('.tabs button[data-t=gen]'); await win.fill('[data-k=rep_plans]', PLANS); await win.click('#b-save'); await win.waitForTimeout(500);
  await win.click('.tabs button[data-t=plans]'); await win.waitForSelector('.tile >> text=plan_inkscape.svg');
  await win.click('.tile >> text=plan_inkscape.svg'); await win.waitForSelector('.svl-item'); await shot('04d_svg_choix_calques');
  const noms = await win.$$eval('.modal .svl-item', l => l.map(x => x.textContent.trim())); console.log('calques :', noms.join(' | '));
  await win.uncheck('.modal .svl-item:has-text("Balises") input'); await win.click('.modal .btn.pri'); await win.waitForSelector('.svl-stage svg'); await win.waitForTimeout(500);
  await shot('04e_svg_vue');
  const etat = await win.evaluate(() => ({ script: !!document.querySelector('.svl-stage script'), onclick: !!document.querySelector('.svl-stage [onclick]'), balises: getComputedStyle(document.querySelector('.svl-stage #layer3')).display, fond: getComputedStyle(document.querySelector('.svl-stage #layer1')).display }));
  console.log('svg :', JSON.stringify(etat)); if (etat.script || etat.onclick || etat.balises !== 'none' || etat.fond === 'none') throw new Error('calques / nettoyage SVG incorrects');
  await win.check('.svl-side .svl-item:has-text("Réseaux") input'); await win.click('.svl-tools [data-z=in]'); await win.click('.svl-tools [data-z=in]'); await shot('04f_svg_zoom_calque');
  await win.click('.modal [data-x]');
  await win.click('.tile >> text=plan_illustrator.svg'); await win.waitForSelector('.svl-item');
  console.log('calques Illustrator :', (await win.$$eval('.modal .svl-item', l => l.map(x => x.textContent.trim()))).join(' | '));
  await win.click('.modal .btn.pri'); await win.waitForSelector('.svl-stage svg'); await win.click('.modal [data-x]');
  // agent
  await cfgTab('agents'); await win.click('#cfg-ag #b-new');
  await win.fill('.modal [data-k=nom]', 'Curie'); await win.fill('.modal [data-k=prenom]', 'Marie'); await win.fill('.modal [data-k=matricule]', 'A001');
  await win.click('.modal [data-k=installations] >> text=OSIRIS');
  await win.click('.modal .btn.pri'); await win.waitForTimeout(400);
  await win.click('#lst tr.click'); await win.fill('.modal [data-k=identifiant]', 'MCurie'); await win.click('.modal .btn.pri'); await win.waitForTimeout(500);
  if (!/CURIE Marie/.test(await win.textContent('#b-ident'))) throw new Error('opérateur non reconnu par son compte Windows');
  await shot('05_agents');

  // barboteurs et PIAFF de l'installation (liste déroulante des appareils)
  await cfgTab('preleveurs'); await win.waitForSelector('#p-new');
  for (const [ty, mo, ns] of [['PIAFF', 'PIAFF', 'PIAFF-0057'], ['PIAFF', 'PIAFF', 'PIAFF-0058'], ['Barboteur C14', 'HAG 7000', 'HAG-7000-200']]) {
    await win.click('#p-new'); await win.selectOption('.modal [data-k=installation_id]', { label: 'OSIRIS' }); await win.selectOption('.modal [data-k=type_id]', { label: ty });
    await win.fill('.modal [data-k=modele]', mo); await win.fill('.modal [data-k=numero_serie]', ns); await win.click('.modal .btn.pri'); await win.waitForTimeout(400);
  }
  const nbP = await win.$$eval('#p-lst tbody tr', T => T.length); console.log('barboteurs et PIAFF :', nbP); if (nbP !== 3) throw new Error('liste des barboteurs / PIAFF incomplète');
  await shot('05c_barboteurs_piaff');
  await win.evaluate(() => { const i = Ref.inst.find(x => x.nom === 'OSIRIS'); App.go('installation', { id: i.id, tab: 'emis' }); }); await win.waitForSelector('#view tr.click');
  await win.click('#view tr.click >> text=E1'); await win.waitForSelector('.modal [data-surv]');
  const optsA = await win.$$eval('.modal select[data-k=appareil] option', O => O.map(o => o.value).filter(Boolean)); console.log('appareils proposés (émissaire) :', optsA.join(', '));
  if (!optsA.includes('PIAFF-0058') || !optsA.includes('HAG-7000-200')) throw new Error('liste déroulante des appareils absente de l\'émissaire');
  await shot('05d_emissaire_appareils'); await win.click('.modal .btn >> text=Annuler');

  // suivi : planning généré puis saisie avec changement d'appareil
  await win.click('#b-home'); await win.click('[data-go=suivi]'); await win.waitForSelector('#s-emis'); await shot('05b_suivi_choix'); await win.selectOption('#s-emis', { label: 'E1 Cheminée principale' }); await win.waitForSelector('.fiche-surv'); const nbS = await win.$$eval('.fiche-surv h3', b => b.map(x => x.textContent)); if (nbS.length < 2) throw new Error('toutes les surveillances doivent être affichées sur la même page'); await win.click('.tabs [data-o=param]'); await win.waitForSelector('#b-plan');
  if (await win.$('#b-imp') || await win.$('#b-add')) throw new Error('boutons Importer F7 / + Prélèvement encore dans l\'onglet Paramètres');
  if (await win.$eval('.bar.une-ligne', b => b.scrollHeight > b.clientHeight + 4 || getComputedStyle(b).flexWrap !== 'nowrap')) throw new Error('boutons de l\'onglet Paramètres sur plusieurs lignes'); console.log('surveillances en suivi :', nbS.join(', ')); if (nbS.includes('Barboteur H3')) throw new Error('Barboteur H3 non coché mais présent dans le suivi');
  await win.click('#b-plan'); await win.waitForSelector('#gp-surv'); await win.uncheck('#gp-surv input[data-f="1"]'); await shot('06_generer_planning');
  await win.click('.modal .btn.pri'); await win.waitForTimeout(800);
  const rows = await win.$$eval('.fiche-surv[data-k="0"] tbody tr', r => r.length);
  console.log('lignes de suivi après génération du planning :', rows);
  // planning modifiable ligne par ligne : durée → date recalculée ; puis suppression de dates par lot
  await win.click('#b-edplan'); await win.waitForSelector('#s-plan input[data-c=duree]');
  const d3 = await win.$eval('#s-plan tr[data-i="2"] [data-c=date]', e => e.value);
  await win.fill('#s-plan tr[data-i="3"] [data-c=duree]', '10'); await win.press('#s-plan tr[data-i="3"] [data-c=duree]', 'Enter'); await win.waitForTimeout(300); await win.evaluate(() => { const e = document.querySelector('#s-plan tr[data-i="3"] [data-c=duree]'); if (e && e.value !== '10') return; if (e) e.dispatchEvent(new Event('change', { bubbles: true })); });
  await win.waitForTimeout(700);
  const d4 = await win.$eval('#s-plan tr[data-i="3"] [data-c=date]', e => e.value), att = new Date(Date.parse(d3 + 'T12:00:00Z') + 10 * 864e5).toISOString().slice(0, 10);
  console.log('planning modifié : ligne 4 →', d4, '(attendu', att + ')');
  if (d4 !== att) throw new Error('durée modifiée : date non recalculée');
  await shot('06b_planning_modifiable'); await win.click('#b-edplan'); await win.waitForSelector('.fiche-surv tr.click');
  await win.click('#b-supp'); await win.waitForSelector('#sd-L input');
  const nTot = await win.$$eval('#sd-L input', I => I.length); await win.fill('#sd-du', '2026-07-01'); const nPl = await win.$$eval('#sd-L input', I => I.length);
  await win.click('#sd-rien'); await win.click('#sd-tout'); const nCo = await win.$$eval('#sd-L input:checked', I => I.length);
  console.log('suppression : plage du 01/07 →', nPl, 'date(s) sur', nTot, '· tout cocher →', nCo); if (!(nPl < nTot) || nCo !== nPl) throw new Error('plage de dates / tout cocher sans effet');
  await win.fill('#sd-du', '2026-01-01'); await win.click('#sd-rien');
  await win.$$eval('#sd-L input', I => I.slice(-2).forEach(x => { x.checked = true; x.dispatchEvent(new Event('change', { bubbles: true })); }));
  await win.click('.modal .btn.danger'); await win.waitForSelector('.modal >> text=Suppression par lot'); await win.click('.modal .btn.pri >> text=Supprimer'); await win.waitForFunction(n => document.querySelectorAll('.fiche-surv[data-k="0"] tbody tr').length === n, rows - 2, { timeout: 8000 }).catch(() => {});
  const restant = await win.$$eval('.fiche-surv[data-k="0"] tbody tr', t => t.length); console.log('lignes après suppression par lot :', restant);
  if (restant !== rows - 2) throw new Error('suppression par lot : ' + restant + ' ligne(s)');
  // redimensionnement automatique : le facteur d'affichage suit la taille de la fenêtre
  const z1 = await win.evaluate(() => window.devicePixelRatio);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1920, 1200)); await win.waitForTimeout(700);
  const z2 = await win.evaluate(() => window.devicePixelRatio);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1280, 800)); await win.waitForTimeout(700);
  console.log('affichage automatique : facteur', z1, '→', z2, 'en 1920 × 1200');
  if (!(z2 > z1 * 1.3)) throw new Error('redimensionnement automatique inopérant');
  const pinOk = await win.evaluate(async () => { const a = (await api.list('agents'))[0]; await api.pinDefinir(a.id, '1234'); const b = await api.get('agents', a.id); return b.pin_defini === true && !('pin_hash' in b) && await api.pinVerifier(a.id, '1234') && !(await api.pinVerifier(a.id, '9999')); });
  console.log('code PIN (empreinte non transmise) :', pinOk); if (!pinOk) throw new Error('code PIN : pin_defini / vérification');
  const fuite = await win.evaluate(async () => (await api.list('agents')).some(a => 'pin_hash' in a) || (await api.historique({ table: 'agents' })).some(h => h.apres && typeof h.apres.pin_hash === 'string' && h.apres.pin_hash.startsWith('pbkdf2')));
  if (fuite) throw new Error('empreinte de code PIN transmise à l\'interface');
  // double appui sur « Enregistrer » : un seul enregistrement ; une erreur est affichée et la fenêtre reste ouverte
  await win.evaluate(() => { window.__n = 0; UI.modal({ title: 'Test', body: 'x', buttons: [{ label: 'Double', cls: 'pri', onClick: () => new Promise(r => { window.__n++; setTimeout(() => r(false), 400); }) }, { label: 'Erreur', onClick: async () => { throw new Error('échec simulé'); } }] }); });
  await win.click('.modal .btn >> text=Double'); await win.click('.modal .btn >> text=Double', { force: true }); await win.waitForTimeout(600);
  await win.click('.modal .btn >> text=Erreur'); await win.waitForTimeout(300);
  const dbl = await win.evaluate(() => ({ n: window.__n, ouverte: !!document.querySelector('.modal'), toast: [...document.querySelectorAll('.toast')].some(t => /échec simulé/.test(t.textContent)) }));
  console.log('double appui :', JSON.stringify(dbl)); if (dbl.n !== 1 || !dbl.ouverte || !dbl.toast) throw new Error('protection double appui / affichage des erreurs inopérant');
  await win.click('.modal [data-x]');
  // tous les onglets s'adaptent à la largeur de l'écran : pas de débordement horizontal de la page
  const retour = await win.evaluate(() => Object.assign({}, App.cur.params));
  for (const [w, h] of [[1024, 700], [1920, 1080]]) {
    await app.evaluate(({ BrowserWindow }, [W, H]) => BrowserWindow.getAllWindows()[0].setSize(W, H), [w, h]); await win.waitForTimeout(500);
    const deb = [];
    for (const r of await win.evaluate(() => Object.keys(App.routes))) {
      await win.evaluate(n => { try { App.go(n); } catch (e) { /* module sans accès */ } }, r); await win.waitForTimeout(350);
      const o = await win.evaluate(() => { const v = document.querySelector('#view'); return v.scrollWidth - v.clientWidth; });
      if (o > 2) deb.push(r + ' (+' + o + ' px)');
    }
    console.log(`adaptation ${w} × ${h} :`, deb.length ? 'débordement ' + deb.join(', ') : 'aucun débordement');
    if (deb.length) { await shot('zz_debordement_' + w); throw new Error('onglets non adaptés à ' + w + ' px : ' + deb.join(', ')); }
  }
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1280, 800)); await win.waitForTimeout(500);
  await win.evaluate(p => App.go('suivi', p), retour); await win.waitForSelector('.fiche-surv tbody tr');
  // saisie du 1er relevé puis du 2e avec changement d'appareil
  await win.click('.fiche-surv[data-k="0"] tbody tr:nth-child(1)'); await win.waitForSelector('.modal [data-k=releve]');
  const opAuto = await win.$eval('.modal [data-k=operateur]', e => e.value); console.log('opérateur automatique :', opAuto); if (!/CURIE/.test(opAuto)) throw new Error('opérateur non renseigné automatiquement');
  await win.click('.modal [data-k=releve]'); await win.waitForSelector('#vk.vk-on'); await shot('07_clavier_num');
  for (const k of ['1', '0', '0', '0']) await win.click(`#vk button[data-c="${k}"]`);
  await win.click('#vk [data-a=ok]');
  await win.click('.modal .btn.pri'); await win.waitForTimeout(500);
  await win.click('.fiche-surv[data-k="0"] tbody tr:nth-child(2)'); await win.waitForSelector('.modal [data-k=changement]');
  await win.check('.modal [data-k=changement]');
  const anc = await win.$eval('.modal [data-k=ancien_appareil]', e => e.value); if (anc !== 'PIAFF-0042') throw new Error('ancien appareil non prérempli : ' + anc); await win.fill('.modal [data-k=ancien_final]', '1250'); await win.selectOption('.modal [data-k=nouvel_appareil]', 'PIAFF-0057');
  await win.fill('.modal [data-k=nouveau_initial]', '0'); await win.fill('.modal [data-k=releve]', '210');
  await win.dispatchEvent('.modal [data-k=releve]', 'change');
  await shot('08_changement_appareil');
  await win.click('.modal .btn.pri'); await win.waitForTimeout(600);
  await shot('09_suivi_piaff');
  // date : calendrier
  await win.click('.fiche-surv[data-k="0"] [data-add]'); await win.click('.modal [data-k=date]'); await win.waitForSelector('#vk .vk-cal'); await shot('10_calendrier');
  await win.click('#vk [data-a=hide]'); await win.click('.modal [data-k=commentaire]'); await win.waitForSelector('#vk.vk-on .vk-row'); await shot('11_clavier_texte');
  await win.click('.modal [data-x]');
  // barboteur
  await win.click('.fiche-surv[data-k="1"] [data-add]'); await win.fill('.modal [data-k=date]', '2026-01-02'); await win.fill('.modal [data-k=releve]', '10');
  await win.click('.modal .btn.pri'); await win.waitForTimeout(400);
  await win.click('.fiche-surv[data-k="1"] [data-add]'); await win.fill('.modal [data-k=date]', '2026-01-09'); await win.fill('.modal [data-k=releve]', '13,3');
  for (let i = 0; i < 4; i++) await win.fill(`.modal [data-k=bib${i}]`, String(140 + i));
  await win.click('.modal [data-k=sequence] [data-v=Oui]'); await win.dispatchEvent('.modal [data-k=releve]', 'change');
  await shot('12_barboteur_saisie');
  await win.click('.modal .btn.pri'); await win.waitForTimeout(500);
  await win.click('.tabs [data-o=sel]'); await win.selectOption('#s-an', '2026'); await win.waitForTimeout(400);
  await shot('13_suivi_barboteur');
  await win.click('.fiche-surv[data-k="1"] [data-pdf]'); await win.waitForTimeout(2500);

  // requalification F11
  await win.click('#b-home'); await win.click('[data-go=requalifs]'); await win.click('#b-new'); await win.waitForSelector('[data-k=emissaire_id]');
  await win.selectOption('[data-k=emissaire_id]', { index: 1 }); await win.waitForTimeout(300);
  const optsR = await win.$$eval('select[data-k=numero_serie] option', O => O.map(o => o.value).filter(Boolean)); console.log('barboteurs proposés (requalification) :', optsR.join(', '));
  if (optsR.includes('HAG-7000-200')) { await win.selectOption('[data-k=numero_serie]', 'HAG-7000-200'); await win.waitForTimeout(200); if (await win.$eval('[data-k=appareil]', e => e.dataset.v) !== 'HAG') throw new Error('type d\'appareil non déduit du barboteur choisi'); }
  else throw new Error('liste des barboteurs absente de la requalification');
  for (const b of await win.$$('.f11 tbody .seg button[data-v=Oui]')) await b.click();
  await win.click('[data-k=etat_final] [data-v=Oui]');
  const c = await win.$('canvas[data-sigc=operateur]'); const bb = await c.boundingBox();
  await win.mouse.move(bb.x + 20, bb.y + 60); await win.mouse.down(); await win.mouse.move(bb.x + 120, bb.y + 30, { steps: 8 }); await win.mouse.move(bb.x + 220, bb.y + 80, { steps: 8 }); await win.mouse.up();
  await shot('14_f11'); await win.evaluate(() => document.querySelector('#view').scrollTo(0, 99999)); await shot('15_f11_bas');
  await win.click('#b-save'); await win.waitForTimeout(500);
  await win.click('#b-pdf'); await win.waitForTimeout(2500);

  // planning F12
  await win.click('#b-home'); await win.click('[data-go=planning]'); await mockOpen(F12);
  await win.click('#pl-imp'); await win.waitForSelector('#pl-go', { timeout: 60000 }); await shot('15b_planning');
  await win.click('#pl-go'); await win.click('.modal .btn.pri'); await win.waitForSelector('#pl-res .alerts'); await shot('15c_planning_envoi');
  console.log('envoi planning :', await win.$eval('#pl-res', e => e.innerText.replace(/\s+/g, ' ').slice(0, 300)));
  await win.evaluate(() => App.go('suivi', { annee: 2027 })); await win.waitForTimeout(800); await shot('15d_suivi_2027');
  // planning commun : la durée modifiée déplace la date de toutes les surveillances
  await win.selectOption('#s-emis', { label: 'E1 Cheminée principale' }); await win.waitForSelector('.fiche-surv');
  await win.evaluate(() => { App.setParams({ onglet: 'param', edplan: 1 }); App.render(); }); await win.waitForSelector('#s-plan tr[data-i="3"] [data-c=duree]');
  const p3 = await win.$eval('#s-plan tr[data-i="2"] [data-c=date]', e => e.value);
  await win.fill('#s-plan tr[data-i="3"] [data-c=duree]', '9'); await win.press('#s-plan tr[data-i="3"] [data-c=duree]', 'Enter'); await win.waitForTimeout(900);
  const p4 = new Date(Date.parse(p3 + 'T12:00:00Z') + 9 * 864e5).toISOString().slice(0, 10);
  const nb4 = await win.evaluate(async d => (await api.list('suivi', { where: { emissaire_id: App.cur.params.emis } })).filter(r => r.date === d).length, p4);
  console.log('planning commun :', p4, '→', nb4, 'surveillance(s) déplacée(s)'); if (nb4 < 2) throw new Error('modification du planning non appliquée à toutes les surveillances');
  await shot('15e_planning_commun');
  // zonage
  await win.click('#b-home'); await win.click('[data-go=zonage]'); await mockOpen(ZON); await win.click('#b-imp'); await win.waitForSelector('#z-rep');
  await win.click('.modal .btn.pri'); await win.waitForTimeout(600); await shot('16_zonage');

  // stratégie & outils
  await win.click('#b-home'); await win.click('[data-go=strategie]'); await win.waitForTimeout(2500); await shot('17_strategie');
  const fr = win.frameLocator('#st-frame');
  await fr.locator('#i-mb').click(); await win.waitForTimeout(400); await shot('18_strategie_clavier');
  await win.click('#b-home'); await win.click('[data-go=outils]'); await shot('19_outils');
  await win.click('.tile[data-t=activite]'); await win.waitForTimeout(3000); await shot('20_outil_decroissance');
  const rr = win.frames().find(f => f.url().startsWith('app://embed/rr.html'));
  const rrH = rr && await rr.$eval('#app h1', e => e.textContent); console.log('R&R :', rr && rr.url().replace(/\?.*/, ''), '·', rrH);
  if (!/Activité et décroissance/.test(rrH || '') || await rr.$eval('#side', e => getComputedStyle(e).display) !== 'none') throw new Error('module R&R non ouvert directement');
  await win.click('.frame-bar button[data-t=rca]'); await win.waitForTimeout(800);
  if (!/RCA/.test(await rr.$eval('#app h1', e => e.textContent))) throw new Error('changement de module R&R par message inopérant');
  await win.click('.frame-bar button[data-t=t-gf]'); await win.waitForTimeout(3000); await win.frameLocator('#rp-frame').frameLocator('#t-gf-frame').locator('input').first().click(); await win.waitForTimeout(500); await shot('21_outil_gamma');
  await win.click('.frame-bar button[data-t=dpui]'); await win.waitForTimeout(2500); await shot('22_outil_nucleides');
  await win.click('#b-home'); await win.click('[data-go=strategie]'); await win.click('.frame-bar button[data-t=donnees]'); await win.waitForTimeout(2500);
  const sfr = win.frames().find(f => f.url().startsWith('app://embed/strategie.html'));
  if (!sfr || !await sfr.$('#p-data.on')) throw new Error('onglet des données de la stratégie non ouvert'); await shot('22b_strategie_donnees');

  await win.click('#b-home'); await win.waitForTimeout(400); await shot('23_accueil_final');
  await win.click('#b-quit'); await win.waitForSelector('.modal'); await shot('25_quitter'); await win.click('.modal .btn:not(.pri)');
  await win.click('#b-home'); await win.click('[data-go=installations]'); await win.click('#b-new'); await shot('26_nouvelle_installation'); if (await win.$('[data-k=classement]')) throw new Error('classement encore présent sur l\'installation');
  await win.click('#b-home'); await win.click('.tile >> text=Configuration'); await win.waitForTimeout(600); await shot('24b_config_inst');
  // export puis réimport de la configuration (modèle Excel)
  await win.waitForSelector('#cx-exp'); await win.click('#cx-exp'); await win.waitForTimeout(1500);
  const xf = fs.readdirSync(OUT).find(f => f.startsWith('Configuration_SPRE_Terrain')); console.log('export configuration :', xf);
  await mockOpen(path.join(OUT, xf)); await win.click('#cx-imp'); await win.waitForSelector('.modal .mb table, .modal .empty'); await shot('24c_import_config');
  console.log('aperçu import :', await win.$eval('.modal .mb', e => e.innerText.replace(/\s+/g, ' ').slice(0, 200)));
  await win.click('.modal .btn.pri'); await win.waitForTimeout(800);
  // import direct de la liste PSAC (feuille BDD) dans la base de test, avec création des installations manquantes
  await mockOpen(PSAC); await win.click('#cx-imp');
  await win.waitForSelector('.modal >> text=Installations manquantes'); await shot('24d_psac_manquantes'); await win.click('.modal .btn.pri');
  await win.waitForSelector('.modal .mb table'); console.log('aperçu PSAC :', await win.$eval('.modal .mb', e => e.innerText.replace(/\s+/g, ' ').slice(0, 160)));
  await win.click('.modal .btn.pri'); await win.waitForTimeout(3000);
  await win.evaluate(() => App.go('installation', { id: Ref.inst.find(i => i.nom === 'INB 50').id, tab: 'bal' })); await win.waitForTimeout(800); await shot('24e_balises_inb50');
  await win.click('#view tbody tr:nth-child(1)'); await win.waitForSelector('.modal [data-k=kd]'); await shot('24f_balise_fiche'); await win.click('.modal [data-x]');
  // mise à jour depuis un dossier réseau
  if (process.env.MAJ_ZIP) {
    const MAJD = path.join(DATA, 'maj_partage'); fs.mkdirSync(MAJD); fs.copyFileSync(process.env.MAJ_ZIP, path.join(MAJD, 'SPRE_Terrain-9.9.9-mise-a-jour.zip'));
    await win.evaluate(() => App.go('config', { tab: 'maj' })); await win.waitForSelector('#mj-chk');
    await win.click('#mj-src [data-v=dossier]'); await win.fill('#mj-dir', MAJD); await win.click('#mj-chk');
    await win.waitForSelector('#mj-dl'); await shot('24g_maj_dispo'); await win.click('#mj-dl');
    await win.waitForSelector('#mj-go', { timeout: 60000 }); await shot('24h_maj_prete');
    console.log('mise à jour :', await win.$eval('#mj-res', e => e.innerText.replace(/\s+/g, ' ').slice(0, 220)));
    await win.click('#mj-go'); await win.click('.modal .btn.pri'); await win.waitForSelector('.modal >> text=Installation impossible'); 
    console.log('installation (hors Windows) :', await win.$eval('.modal .mb', e => e.innerText.trim())); await win.click('.modal .btn.pri');
  }
  await win.click('#st-wifi'); await win.waitForTimeout(500); await shot('24_wifi');
  // tuile Plans de l'accueil : liste des installations avec plans, puis fichiers de l'installation
  await win.click('#b-home'); await win.click('[data-go=plans]'); await win.waitForSelector('#pl-tiles .tile'); await shot('25_plans_installations');
  await win.fill('#pl-q', 'zzz'); if (await win.$eval('#pl-tiles', e => [...e.querySelectorAll('.tile')].some(t => t.style.display !== 'none'))) throw new Error('filtre des plans inopérant');
  await win.fill('#pl-q', ''); await win.click('#pl-tiles .tile'); await win.waitForSelector('.tile >> text=plan_inkscape.svg'); await shot('26_plans_fichiers');
  // aide contextuelle (F1) : hors Windows, pages affichées dans l'application
  await win.keyboard.press('F1'); await win.waitForSelector('.modal iframe'); await win.waitForTimeout(800);
  const fa = win.frames().find(f => f.url().startsWith('app://aide/'));
  const h1 = fa && await fa.$eval('h1', e => e.textContent); console.log('aide contextuelle :', fa && fa.url(), '·', h1);
  if (!fa || !/Plans/.test(h1)) throw new Error('aide contextuelle des plans non affichée');
  await shot('27_aide'); await win.click('.modal .btn.pri');
  // matériel de mesure
  await cfgTab('materiel'); await win.waitForSelector('#m-new');
  await win.click('#m-new'); await win.fill('.modal [data-k=designation]', 'DG5'); await win.fill('.modal [data-k=numero_serie]', 'IR-001'); await win.fill('.modal [data-k=date_validite]', '2030-01-01'); await win.fill('.modal [data-k=ld_gamma]', '0,05');
  if (!await win.isHidden('.modal [data-fld=ld_alpha]')) throw new Error('LD alpha affichée pour un appareil d\'irradiation');
  await win.click('.modal .btn.pri'); await win.waitForTimeout(400);
  await win.click('#m-new'); await win.fill('.modal [data-k=designation]', 'CoMo 170'); await win.click('.modal [data-k=type] >> text=Contamination'); await win.fill('.modal [data-k=numero_serie]', 'CT-002');
  await win.fill('.modal [data-k=date_validite]', '2031-06-30'); await win.fill('.modal [data-k=ld_alpha]', '0,01'); await win.fill('.modal [data-k=ld_beta]', '0,1'); await win.click('.modal [data-k=ref_radioelement] >> text=Cs137');
  await win.click('.modal .btn.pri'); await win.waitForTimeout(400);
  await win.click('#m-new'); await win.fill('.modal [data-k=designation]', 'Ancien'); await win.fill('.modal [data-k=numero_serie]', 'IR-OLD'); await win.fill('.modal [data-k=date_validite]', '2020-01-01');
  await win.click('.modal .btn.pri'); await win.waitForTimeout(400); await shot('28_materiel');
  // contrôle d'ambiance : points de l'installation importés (colonne Installation), pavé numérique + unité, enregistrement, validation
  await win.click('#b-home'); await win.click('[data-go=ambiance]'); await win.waitForSelector('#a-pts');
  await mockOpen(FX('Points_ambiance_synthetique.xlsx')); await win.click('#a-pts'); await win.click('.modal .btn.pri >> text=Importer (Excel)');
  await win.waitForSelector('.modal >> text=Importer 4 point(s)'); await win.click('.modal .btn.pri >> text="Importer"'); await win.waitForTimeout(800);
  await win.click('#a-new'); await win.waitForSelector('#f-L');
  if (!/CURIE/.test(await win.$eval('#h-ag0', s => s.options[s.selectedIndex].text))) throw new Error("l'agent reconnu n'est pas le premier agent du contrôle");
  await win.selectOption('#h-inst', { label: 'OSIRIS' }); await win.waitForSelector('#f-L tr[data-i="3"]');
  if (await win.$('#h-local')) throw new Error('champ Local encore présent dans l\'en-tête');
  const optsIrra = await win.$$eval('#h-mi option', O => O.map(o => o.textContent));
  if (optsIrra.some(t => /IR-OLD/.test(t)) || !optsIrra.some(t => /IR-001/.test(t))) throw new Error('appareils proposés : ' + optsIrra);
  await win.selectOption('#h-mi', { index: 1 }); await win.selectOption('#h-mc', { index: 1 });
  const mesure = async (i, touches, unite) => {
    await win.click(`#f-L [data-mes="${i}"]`); await win.waitForSelector('.modal .pave');
    for (const t of touches) await win.click(`.modal .pave [data-t="${t}"]`);
    if (unite) await win.click(`.modal .pave-u [data-u="${unite}"]`);
    await win.click('.modal .btn.pri');
  };
  await mesure(0, ['0', ',', '3']); await mesure(1, ['0', ',', '0', '0', '3'], 'mSv/h'); await mesure(2, ['0', ',', '0', '5']); await mesure(3, [], '<Sd β');
  const conf = await win.$$eval('#f-L tr', T => T.map(tr => tr.cells[5].textContent.trim()));
  console.log("contrôle d'ambiance, conformités :", conf.join(' '), '·', (await win.$$eval('#f-L [data-mes]', B => B.map(b => b.textContent.trim()))).join(' | '));
  if (conf.join() !== 'OUI,NON,NON,OUI') throw new Error('conformités inattendues : ' + conf);
  await shot('29_ambiance');
  await win.click('#f-save'); await win.waitForSelector('#f-etat >> text=Enregistré');
  if (!await win.$('#f-new[disabled]')) throw new Error('« Nouveau contrôle » actif avant la validation');
  await win.click('#f-val'); await win.waitForSelector('.modal >> text=Valider et clôturer'); await win.click('.modal .btn.pri >> text=Valider et clôturer');
  await win.waitForSelector('#f-etat >> text=clôturé'); await win.waitForSelector('#f-new:not([disabled])');
  if (!await win.$('#h-inst[disabled]')) throw new Error('contrôle validé encore modifiable');
  // en mode administrateur, la base refuse la modification d'un contrôle validé sans le repasser en cours ? (admin : autorisé) ; hors admin : refusé
  await win.click('#f-xl'); await win.waitForTimeout(500); await shot('29b_ambiance_valide');
  // règle par installation : un contrôle en cours pour OSIRIS empêche d'en débuter un second pour OSIRIS, pas pour une autre installation
  const regle = await win.evaluate(async () => {
    const osiris = Ref.inst.find(i => i.nom === 'OSIRIS').id, autre = Ref.inst.find(i => i.nom !== 'OSIRIS').id;
    const a = await api.save('ambiance', { installation_id: osiris, mois: '2026-12', statut: 'en_cours', lignes: [] });
    const r2 = await api.save('ambiance', { installation_id: osiris, mois: '2026-12', statut: 'en_cours', lignes: [] }).then(() => 'accepté', e => 'refusé');
    const b = await api.save('ambiance', { installation_id: autre, mois: '2026-12', statut: 'en_cours', lignes: [] }).then(() => 'accepté', e => 'refusé : ' + e.message);
    await api.remove('ambiance', a.id); const L = await api.list('ambiance'); for (const x of L) if (x.installation_id === autre) await api.remove('ambiance', x.id);
    return r2 + ' / ' + b;
  });
  console.log('un contrôle en cours par installation :', regle);
  // import / export Excel : matériel de mesure puis tableau des contrôles d'ambiance (aller-retour)
  const auj = await win.evaluate(() => UI.today());
  await cfgTab('materiel'); await win.click('#m-exp'); await win.waitForTimeout(600);
  await mockOpen(path.join(OUT, 'Materiel_de_mesure_' + auj + '.xlsx')); await win.click('#m-imp'); await win.waitForSelector('.modal >> text=mise(s) à jour');
  const txtMat = await win.textContent('.modal p'); console.log('import matériel :', txtMat.trim());
  if (!/0 création\(s\), 3 mise\(s\) à jour/.test(txtMat)) throw new Error('aller-retour Excel du matériel : ' + txtMat);
  await win.click('.modal .btn.pri'); await win.waitForTimeout(500);
  await win.click('#b-home'); await win.click('[data-go=ambiance]'); await win.click('#a-xl'); await win.waitForTimeout(600);
  await mockOpen(path.join(OUT, 'Controles_ambiance_' + auj + '.xlsx')); await win.click('#a-imp'); await win.waitForSelector('.modal >> text=Import des contrôles');
  const txtAmb = await win.textContent('.modal ul'); console.log('import contrôles :', txtAmb.replace(/\s+/g, ' ').trim());
  if (!/OSIRIS · .* · 4 point\(s\) · validé : remplacer/.test(txtAmb)) throw new Error('aller-retour Excel des contrôles : ' + txtAmb);
  await win.click('.modal .btn.pri'); await win.waitForTimeout(800);
  const apres = await win.evaluate(async () => (await api.list('ambiance')).map(f => f.statut + ':' + f.lignes.length).join());
  if (apres !== 'valide:4') throw new Error('contrôle après réimport : ' + apres);
  if (regle !== 'refusé / accepté') throw new Error('règle par installation : ' + regle);
  // droits : tableau (admin) puis retour au profil hors liste
  // visibilité : l'outil « RCA et LDCA » masqué pour le profil Saisie ; export agents + visibilité
  await cfgTab('visibilite'); await win.waitForSelector('#v-save');
  await win.uncheck('[data-c="outils.rca"][data-p=saisie]'); await win.uncheck('[data-c="reflexe"][data-p=accueil]'); await win.click('#v-save'); await win.waitForTimeout(400); await shot('30_visibilite');
  await win.click('#b-home'); await win.waitForTimeout(300);
  if (await win.$('[data-go=reflexe]') || !await win.$('[data-go=ambiance]')) throw new Error('colonne Accueil : tuile « Fiches réflexes » encore affichée (administrateur)');
  await cfgTab('agents'); await win.click('#d-exp'); await win.waitForTimeout(500); await shot('30b_agents_droits');
  await win.click('#b-admin'); await win.click('.modal .btn.pri'); await win.waitForSelector('#b-ident:not(.admin)');
  await win.click('#b-home'); await win.waitForTimeout(300);
  if (!/CURIE/.test(await win.textContent('#b-ident')) || !await win.$('[data-go=suivi]') || await win.$('[data-go=config]')) throw new Error('profil Saisie attendu après le mode administrateur (sans Configuration)');
  await win.click('[data-go=outils]'); await win.waitForSelector('.tile[data-t=dpui]'); await win.waitForTimeout(300);
  if (await win.isVisible('.tile[data-t=rca]')) throw new Error('outil masqué par la table de visibilité encore affiché');
  const refusVal = await win.evaluate(async () => { const a = (await api.list('ambiance'))[0]; return api.save('ambiance', { id: a.id, local: 'modifié' }).then(() => 'accepté', e => String(e.message)); });
  if (!/validé/.test(refusVal)) throw new Error('modification d\'un contrôle validé non refusée : ' + refusVal);
  // profil Lecture seule : consultation du contrôle d'ambiance
  await win.evaluate(async () => { await api.adminConnexion('motdepasse1'); const a = (await api.list('agents'))[0]; await api.save('agents', { id: a.id, profil: 'lecture' }); await api.adminDeconnexion(); });
  await win.evaluate(() => App.fillOperators()); await win.click('#b-home'); await win.click('[data-go=ambiance]'); await win.waitForSelector('.ro-bandeau');
  if (await win.isVisible('#a-new') || await win.isVisible('#a-imp')) throw new Error('profil Lecture seule : boutons de modification visibles');
  const refusL = await win.evaluate(() => api.save('ambiance_points', { repere: 'X' }).then(() => 'accepté', e => 'refusé'));
  if (refusL !== 'refusé') throw new Error('profil Lecture seule : écriture acceptée');
  // l'agent retiré de la liste (compte inconnu) : consultation seulement
  await win.evaluate(async () => { await api.adminConnexion('motdepasse1'); const a = (await api.list('agents'))[0]; await api.save('agents', { id: a.id, identifiant: 'autre' }); await api.adminDeconnexion(); });
  await win.evaluate(() => App.fillOperators()); await win.waitForSelector('#b-ident.visiteur');
  await win.click('#b-home'); await win.waitForTimeout(300);
  if (await win.$('[data-go=ambiance]')) throw new Error('tuile Contrôle d\'ambiance visible hors liste des agents');
  await win.click('[data-go=zonage]'); await win.waitForSelector('.ro-bandeau'); await win.waitForTimeout(300);
  if (await win.$('#view button:visible >> text=Importer Excel')) throw new Error('bouton de modification visible en consultation');
  const refus = await win.evaluate(() => api.save('zonage', { donnees: {} }).then(() => 'accepté', e => String(e.message)));
  console.log('écriture en consultation :', refus.slice(0, 110));
  if (!/Droits insuffisants/.test(refus)) throw new Error('écriture non refusée par le processus principal');
  await shot('31_consultation');
  const st = await win.evaluate(() => api.status());
  console.log('état base :', JSON.stringify(st.db));
  console.log('fichier réseau :', fs.existsSync(path.join(NET, 'spre_terrain.sqlite')), 'PDF :', fs.readdirSync(OUT).filter(f => f.endsWith('.pdf')));
  await app.close();
  console.log('erreurs console :', errors.length ? errors : 'aucune');
})().catch(async e => { console.error('ÉCHEC', e); console.log('erreurs console :', errors); process.exit(1); });
