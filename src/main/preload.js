'use strict';
const { contextBridge, ipcRenderer } = require('electron');
const inv = (ch) => (...a) => ipcRenderer.invoke(ch, ...a);
contextBridge.exposeInMainWorld('api', {
  list: inv('db:list'), get: inv('db:get'), save: inv('db:save'), saveMany: inv('db:saveMany'), remove: inv('db:remove'),
  getParam: inv('param:get'), setParam: inv('param:set'),
  droits: inv('droits:get'), droitsSet: inv('droits:set'), adminConnexion: inv('admin:connexion'), adminDeconnexion: inv('admin:deconnexion'), adminDefinir: inv('admin:definir'),
  syncNow: inv('sync:now'), netCheck: inv('net:check'), netTest: inv('net:test'),
  status: inv('status:get'), getConfig: inv('config:get'), setConfig: inv('config:set'),
  wifiScan: inv('wifi:scan'), wifiConnect: inv('wifi:connect'), wifiTick: inv('wifi:tick'),
  openFile: inv('dialog:openFile'), openDir: inv('dialog:openDir'), saveFileDialog: inv('dialog:saveFile'),
  readExcel: inv('excel:read'), writeExcel: inv('excel:write'), readJson: inv('json:read'),
  listFiles: inv('file:list'), openPath: inv('shell:open'), aide: inv('aide:ouvrir'),
  savePdf: inv('pdf:save'), print: inv('print'),
  exportDb: inv('db:exportCopy'), importDb: inv('db:importMerge'), setLogo: inv('logo:set'),
  quit: inv('app:quit'), pret: inv('app:pret'), historique: inv('db:historique'), pinDefinir: inv('pin:definir'), pinRetirer: inv('pin:retirer'), pinVerifier: inv('pin:verifier'), wifiLocalisation: inv('wifi:localisation'), majEtat: inv('maj:etat'), majCheck: inv('maj:check'), majTelecharger: inv('maj:telecharger'), majFichier: inv('maj:fichier'), majInstaller: inv('maj:installer'), majRetour: inv('maj:retour'), saveModele: inv('modele:save'), createShortcut: inv('app:shortcut'), openDataDir: inv('app:openDataDir'),
  on: (ch, fn) => { const ok = ['status', 'data-changed', 'log', 'maj-progress', 'maj-dispo', 'droits']; if (!ok.includes(ch)) return; ipcRenderer.on(ch, (e, p) => fn(p)); }
});
