'use strict';
/* Lecture d'un classeur Excel en tableaux de valeurs (dates converties en AAAA-MM-JJ, valeurs calculées des formules) */
const path = require('path');
function iso(d) { return d.toISOString().slice(0, 10); }
function readExcel(file) {
  const XLSX = require('xlsx');
  const wb = XLSX.readFile(file, { cellDates: false, cellNF: true, sheetRows: 20000, cellStyles: false });   // sheetRows : évite de parcourir des feuilles déclarées sur 1 048 576 lignes
  const sheets = wb.SheetNames.map(name => {
    const ws = wb.Sheets[name];
    if (!ws['!ref']) return { name, rows: [] };
    const rg = XLSX.utils.decode_range(ws['!ref']);
    // plage déclarée parfois jusqu'à la ligne 1 048 576 : on se limite aux cellules réellement présentes
    let maxR = -1, maxC = -1;
    for (const k of Object.keys(ws)) { if (k[0] === '!') continue; const a = XLSX.utils.decode_cell(k); if (a.r > maxR) maxR = a.r; if (a.c > maxC) maxC = a.c; }
    rg.e.r = Math.min(rg.e.r, maxR); rg.e.c = Math.min(rg.e.c, maxC);
    const rows = [];
    for (let r = 0; r <= rg.e.r; r++) {
      const row = [];
      for (let c = 0; c <= rg.e.c; c++) {
        const cell = ws[XLSX.utils.encode_cell({ r, c })];
        let v = null;
        if (cell) {
          if (cell.t === 'd') v = iso(cell.v);
          else if (cell.t === 'n' && cell.z && XLSX.SSF.is_date(cell.z)) {
            const p = XLSX.SSF.parse_date_code(cell.v);
            v = `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
          } else if (cell.t === 'e') v = null;
          else v = cell.v;
        }
        row.push(v);
      }
      rows.push(row);
    }
    return { name, rows };
  });
  return { file, name: path.basename(file), sheets };
}
module.exports = { readExcel };
