// German PDF reports (progress report for the patient, medical report for the therapist) built with jsPDF.
import { jsPDF } from 'jspdf';

const NAVY = [10, 35, 66], GOLD = [244, 183, 58], GREY = [90, 100, 115], M = 18, PW = 210, PH = 297, CW = PW - 2 * M;

// jsPDF's built-in fonts only cover WinAnsi (äöüß, „“, –, •, €). Strip anything else (e.g. emoji from the LLM).
const clean = s => String(s ?? '').replace(/[^\n\x20-\x7E\xA0-\xFF\u2013\u2014\u2018\u2019\u201C\u201D\u201E\u2022\u20AC\u2026]/g, '');

async function logoData(url) {
  try {
    const img = new Image(); img.src = url; await img.decode();
    const c = document.createElement('canvas'), r = 140 / Math.max(img.width, img.height);
    c.width = Math.round(img.width * r); c.height = Math.round(img.height * r);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return { d: c.toDataURL('image/png'), w: c.width, h: c.height };
  } catch { return null; }
}

export async function makePdf({ title, subtitle, logoUrl, footer, build }) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const logo = logoUrl ? await logoData(logoUrl) : null;
  let y = 0;
  const room = h => { if (y + h > PH - 18) { doc.addPage(); y = M; } };

  // header band
  doc.setFillColor(...NAVY); doc.rect(0, 0, PW, 32, 'F'); doc.setFillColor(...GOLD); doc.rect(0, 32, PW, 1.2, 'F');
  let tx = M;
  if (logo) { const h = 20, w = h * logo.w / logo.h; doc.addImage(logo.d, 'PNG', M, 6, w, h); tx = M + w + 5; }
  doc.setTextColor(255); doc.setFont('helvetica', 'bold'); doc.setFontSize(18); doc.text(clean(title), tx, 17);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.text(clean(subtitle), tx, 24);
  y = 42; doc.setTextColor(30);

  const api = {
    h(t) { room(14); y += 3; doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(...NAVY); doc.text(clean(t), M, y);
      doc.setDrawColor(...GOLD); doc.setLineWidth(0.5); doc.line(M, y + 1.6, M + 24, y + 1.6); y += 7; doc.setTextColor(30); },
    p(t, o = {}) { doc.setFont('helvetica', o.bold ? 'bold' : 'normal'); doc.setFontSize(o.size || 10); doc.setTextColor(...(o.color || [30, 30, 30]));
      for (const ln of doc.splitTextToSize(clean(t), o.w || CW)) { room(5); doc.text(ln, o.x || M, y); y += (o.size || 10) * 0.47; }
      y += o.gap ?? 2.5; doc.setTextColor(30); },
    kv(rows) { // two-column key/value list
      doc.setFontSize(10);
      for (const [k, v] of rows) { room(6); doc.setFont('helvetica', 'bold'); doc.text(clean(k), M, y); doc.setFont('helvetica', 'normal'); doc.text(clean(v), M + 62, y); y += 5.6; }
      y += 1.5; },
    table(cols, rows) { // cols: [{t, w}] widths in mm
      const head = () => { room(8); doc.setFillColor(...NAVY); doc.rect(M, y - 4.5, CW, 7, 'F'); doc.setTextColor(255); doc.setFont('helvetica', 'bold'); doc.setFontSize(9);
        let x = M + 1.5; cols.forEach(c => { doc.text(clean(c.t), x, y); x += c.w; }); y += 6; doc.setTextColor(30); };
      head(); doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
      rows.forEach((r, i) => {
        const cells = r.map((v, j) => doc.splitTextToSize(clean(v), cols[j].w - 3)), h = Math.max(...cells.map(c => c.length)) * 4.2 + 2;
        if (y + h > PH - 18) { doc.addPage(); y = M + 4; head(); doc.setFont('helvetica', 'normal'); doc.setFontSize(9); }
        if (i % 2 === 0) { doc.setFillColor(238, 243, 250); doc.rect(M, y - 4, CW, h, 'F'); }
        let x = M + 1.5; cells.forEach((c, j) => { doc.text(c, x, y); x += cols[j].w; }); y += h;
      });
      y += 3; },
    bars(vals, labels, caption) { // vals 0-100
      const h = 30, bw = CW / Math.max(vals.length, 1); room(h + 14);
      doc.setDrawColor(200); doc.setLineWidth(0.2); doc.line(M, y + h, M + CW, y + h);
      vals.forEach((v, i) => { const bh = Math.max(0.5, v / 100 * h); doc.setFillColor(...(v >= 80 ? [60, 160, 110] : v >= 60 ? GOLD : [225, 110, 95]));
        doc.rect(M + i * bw + bw * 0.15, y + h - bh, bw * 0.7, bh, 'F');
        doc.setFontSize(7); doc.setTextColor(...GREY); doc.text(`${v}`, M + i * bw + bw / 2, y + h - bh - 1, { align: 'center' }); doc.text(clean(labels[i]), M + i * bw + bw / 2, y + h + 4, { align: 'center' }); });
      y += h + 8; api.p(caption, { size: 8, color: GREY }); },
    sign(a, b) { room(30); y += 14; doc.setDrawColor(80); doc.setLineWidth(0.3); doc.line(M, y, M + 70, y); doc.line(M + 95, y, M + 95 + 70, y);
      doc.setFontSize(8); doc.setTextColor(...GREY); doc.text(clean(a), M, y + 4); doc.text(clean(b), M + 95, y + 4); y += 8; doc.setTextColor(30); },
    gap(n = 3) { y += n; },
  };
  build(api);

  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i); doc.setFontSize(7.5); doc.setTextColor(...GREY); doc.setDrawColor(210); doc.setLineWidth(0.2); doc.line(M, PH - 14, PW - M, PH - 14);
    doc.text(clean(footer), M, PH - 9); doc.text(`Seite ${i} von ${n}`, PW - M, PH - 9, { align: 'right' });
  }
  return doc.output('blob');
}
