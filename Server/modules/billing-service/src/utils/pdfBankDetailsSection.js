// Shared "bank transfer card + UPI QR" block for pdfkit document generators.
// Extracted from quotationPDFGenerator.js so the quotation and invoice PDFs
// render payment details identically instead of duplicating the drawing code.

/**
 * Draws a bank-transfer card (bank name/account/IFSC/SWIFT/branch rows) with
 * a UPI QR placeholder + UPI id on the right, starting at the document's
 * current `doc.y`. Advances `doc.x`/`doc.y` past the card, mirroring the
 * other draw helpers in this codebase.
 *
 * @param {PDFKit.PDFDocument} doc
 * @param {{ left: number, contentW: number, T: object, ensureSpace: (h: number) => void }} layout
 * @param {{ bankName?, accountName?, accountNumber?, ifscCode?, swiftCode?, branch?, upiId? }} bank
 */
export function drawBankDetailsCard(doc, { left, contentW, T, ensureSpace }, bank) {
  const bx = left + 20;
  const qs = 84;
  const qbx = left + contentW - 20 - qs;
  const valueX = bx + 92;
  const valueWidth = Math.max(80, qbx - valueX - 12);
  const rows = [
    ['Bank', bank.bankName], ['Account Name', bank.accountName], ['Account No', bank.accountNumber],
    ['IFSC', bank.ifscCode], ['SWIFT', bank.swiftCode], ['Branch', bank.branch],
  ].filter(([, v]) => v);
  const measuredRows = rows.map(([label, value]) => {
    doc.font('Helvetica').fontSize(9);
    const labelHeight = doc.heightOfString(`${label}:`, { width: 90 });
    doc.font('Helvetica-Bold').fontSize(9);
    const valueHeight = doc.heightOfString(String(value), { width: valueWidth });
    return { label, value, height: Math.max(15, labelHeight, valueHeight) + 2 };
  });
  const rowsHeight = measuredRows.reduce((total, row) => total + row.height, 0);
  const qrHeight = bank.upiId ? 150 : 134;
  const cardH = Math.max(150, 38 + rowsHeight + 12, qrHeight);
  ensureSpace(cardH + 10);
  const cardY = doc.y;
  doc.roundedRect(left, cardY, contentW, cardH, 10).fill(T.cream);

  doc.fillColor(T.ink).font('Helvetica-Bold').fontSize(11).text('Bank Transfer', bx, cardY + 18);
  let by = cardY + 38;
  for (const row of measuredRows) {
    doc.font('Helvetica').fontSize(9).fillColor(T.muted)
      .text(`${row.label}:`, bx, by, { width: 90 });
    doc.font('Helvetica-Bold').fontSize(9).fillColor(T.ink)
      .text(String(row.value), valueX, by, { width: valueWidth });
    by += row.height;
  }

  // QR placeholder + UPI id on the right.
  doc.font('Helvetica-Bold').fontSize(11).fillColor(T.brand)
    .text('Scan to pay via UPI', qbx - 60, cardY + 18, { width: qs + 60, align: 'right' });
  const qby = cardY + 40;
  doc.roundedRect(qbx, qby, qs, qs, 6).lineWidth(1).strokeColor(T.slate200).stroke();
  doc.fillColor(T.muted).font('Helvetica').fontSize(8)
    .text('UPI QR', qbx, qby + qs / 2 - 4, { width: qs, align: 'center' });
  if (bank.upiId) {
    doc.fillColor(T.ink).font('Helvetica-Bold').fontSize(9)
      .text(`UPI: ${bank.upiId}`, qbx - 60, qby + qs + 6, { width: qs + 60, align: 'right' });
  }

  doc.x = left;
  doc.y = cardY + cardH + 14;
}

export default drawBankDetailsCard;
