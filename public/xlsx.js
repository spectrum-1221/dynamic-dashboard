/* Pembuat file .xlsx sederhana tanpa pustaka: XML minimal di dalam ZIP tanpa kompresi.
   Teks ditulis sebagai inlineStr, jadi teks berawalan "=" tidak pernah dibaca sebagai rumus. */
'use strict';
const buatXlsx = (() => {
  const enc = new TextEncoder();
  const TABEL = Array.from({ length: 256 }, (_, n) => { let c = n; for (let i = 0; i < 8; i++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc32 = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = TABEL[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const le = (n, panjang) => Array.from({ length: panjang }, (_, i) => (n >>> (8 * i)) & 255);
  function zip(berkas) {
    const isi = [], pusat = []; let posisi = 0;
    for (const [nama, teks] of berkas) {
      const n = enc.encode(nama), d = enc.encode(teks), c = crc32(d);
      const umum = [...le(20, 2), ...le(0x0800, 2), ...le(0, 2), ...le(0, 2), ...le(0x21, 2), ...le(c, 4), ...le(d.length, 4), ...le(d.length, 4), ...le(n.length, 2), ...le(0, 2)];
      const lokal = Uint8Array.from([...le(0x04034b50, 4), ...umum]);
      pusat.push(Uint8Array.from([...le(0x02014b50, 4), ...le(20, 2), ...umum, ...le(0, 2), ...le(0, 2), ...le(0, 2), ...le(0, 4), ...le(posisi, 4)]), n);
      isi.push(lokal, n, d); posisi += lokal.length + n.length + d.length;
    }
    const ukuran = pusat.reduce((s, x) => s + x.length, 0);
    const akhir = Uint8Array.from([...le(0x06054b50, 4), ...le(0, 4), ...le(berkas.length, 2), ...le(berkas.length, 2), ...le(ukuran, 4), ...le(posisi, 4), ...le(0, 2)]);
    const semua = [...isi, ...pusat, akhir], out = new Uint8Array(semua.reduce((s, x) => s + x.length, 0));
    let o = 0; for (const x of semua) { out.set(x, o); o += x.length; }
    return out;
  }
  const xml = v => String(v ?? '').replace(/[^\t\n\r -퟿-�\u{10000}-\u{10FFFF}]/gu, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const kolom = i => { let s = ''; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
  const lembar = rows => {
    const lebar = []; for (const r of rows) r.forEach((v, i) => { lebar[i] = Math.min(60, Math.max(lebar[i] || 10, String(v ?? '').length + 2)); });
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
      + (lebar.length ? '<cols>' + lebar.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('') + '</cols>' : '')
      + '<sheetData>' + rows.map((r, y) => `<row r="${y + 1}">` + r.map((v, x) => typeof v === 'number' && Number.isFinite(v) ? `<c r="${kolom(x)}${y + 1}"><v>${v}</v></c>` : `<c r="${kolom(x)}${y + 1}" t="inlineStr"><is><t xml:space="preserve">${xml(v).slice(0, 32000)}</t></is></c>`).join('') + '</row>').join('')
      + '</sheetData></worksheet>';
  };
  const kepala = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  // sheets: [{ nama, rows: [[sel, ...], ...] }]
  return function (sheets) {
    const nama = sheets.map((s, i) => xml(String(s.nama || 'Lembar ' + (i + 1)).replace(/[\\/?*[\]:]/g, ' ').slice(0, 31)));
    return zip([
      ['[Content_Types].xml', kepala + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' + sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') + '</Types>'],
      ['_rels/.rels', kepala + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ['xl/workbook.xml', kepala + `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${REL}"><sheets>` + nama.map((n, i) => `<sheet name="${n}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets></workbook>'],
      ['xl/_rels/workbook.xml.rels', kepala + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') + '</Relationships>'],
      ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, lembar(s.rows)]),
    ]);
  };
})();
