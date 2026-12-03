'use strict';
/* Lecture d'un classeur Excel en tableaux de valeurs (dates converties en AAAA-MM-JJ, valeurs calculées des formules) */
const path = require('path');
function iso(d) { return d.toISOString().slice(0, 10); }
function readExcel(file) {
  const XLSX = require('xlsx');
  const wb = XLSX.readFile(file, { cellDates: false, cellNF: true });
  const sheets = wb.SheetNames.map(name => {
    const ws = wb.Sheets[name];
    if (!ws['!ref']) return { name, rows: [] };
    const rg = XLSX.utils.decode_range(ws['!ref']);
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
