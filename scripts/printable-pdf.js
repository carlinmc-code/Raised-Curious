const { PDFDocument } = require('pdfkit');

// PDF standard fonts support the source's Latin text. Convert the one legacy
// example marker and typographic dashes explicitly rather than dropping text.
function text(value) {
  const result = value.replace(/例/g, 'Example').replace(/[\u2010-\u2015]/g, '-');
  if (/[^\u0009\u000a\u000d\u0020-\u00ff\u2018\u2019\u201c\u201d\u2026\u2022]/u.test(result)) {
    throw new Error('Printable contains text unsupported by the PDF font; review the source');
  }
  return result;
}
function renderPrintable(item) {
  return new Promise((resolve, reject) => {
    const date = new Date(item.dateAdded + 'T00:00:00.000Z');
    if (Number.isNaN(date.getTime())) return reject(new Error('Printable dateAdded is invalid'));
    const doc = new PDFDocument({ size: 'LETTER', margin: 44, bufferPages: true,
      info: { Title: text(item.title), Author: 'RaisedCurious.com', CreationDate: date, ModDate: date } });
    const chunks = [];
    doc.on('data', chunk => chunks.push(chunk));
    doc.on('error', reject);
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    try {
      const width = 524;
      function heading(continued = false) {
        doc.fillColor('#2D5A3D').font('Times-Bold').fontSize(20).text(text(item.title), 44, 44, { width });
        doc.moveDown(0.3).fillColor('#1C1A16').font('Helvetica').fontSize(9)
          .text(text(item.ageRange + ' | ' + item.timeNeeded + (continued ? ' | Continued' : '')));
        doc.moveDown(0.7);
      }
      heading();
      doc.fontSize(10).text(text(item.content.instructions), { width, lineGap: 2 });
      doc.moveDown(0.8).text('Name: __________________________    Date: __________________');
      doc.moveDown(0.6);
      item.content.items.forEach((value, index) => {
        const prompt = text((index + 1) + '. ' + value);
        doc.font('Helvetica').fontSize(10);
        const height = doc.heightOfString(prompt, { width, lineGap: 2 });
        if (height > 500) throw new Error('Printable item is too long for a page');
        if (doc.y + height + 68 > 718) { doc.addPage(); heading(true); }
        doc.fillColor('#1C1A16').font('Helvetica').fontSize(10).text(prompt, 44, doc.y, { width, lineGap: 2 });
        const top = doc.y + 7;
        doc.lineWidth(0.5).strokeColor('#1C1A16').rect(44, top, width, 44).stroke();
        doc.y = top + 58;
      });
      const range = doc.bufferedPageRange();
      for (let page = 0; page < range.count; page++) {
        doc.switchToPage(page);
        doc.font('Helvetica').fontSize(8).fillColor('#1C1A16')
          .text('RaisedCurious.com | Free activity sheet | Page ' + (page + 1) + ' of ' + range.count, 44, 730, { width, lineBreak: false });
      }
      doc.end();
    } catch (error) { doc.destroy(); reject(error); }
  });
}
module.exports = { renderPrintable };
