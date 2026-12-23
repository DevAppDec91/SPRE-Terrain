# SPRE Terrain

Application de bureau **Electron** (Windows, tablettes tactiles) pour le suivi terrain du SPRE : suivi des émissaires et balises, planning F12, requalification des barboteurs, contrôles d'ambiance, plans et zonage, outils de radioprotection intégrés.

- Code : `src/main` (processus principal Electron, base SQLite sql.js, synchronisation, mise à jour signée), `src/renderer` (interface), `src/shared` (calculs et droits).
- Tests : `npm test`, `npm run lint`, test d'interface `xvfb-run -a node test/ui_smoke.js`.
- Compilation et publication : GitHub Actions (`.github/workflows/spre-terrain.yml`), releases `spre-vX.Y.Z`.

Documentation complète (installation, mise à jour, nouveautés) : [LISEZMOI.md](LISEZMOI.md).
