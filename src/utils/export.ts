import type { jsPDF as JsPDFType } from 'jspdf';
import { numberToWords } from '@/utils/format';

/**
 * Export an array of flat row objects to an Excel (.xlsx) file and trigger download.
 * Returns false when there are no rows to export.
 */
export async function exportToExcel(
  rows: Record<string, unknown>[],
  filename: string,
  sheetName = 'Report'
): Promise<boolean> {
  if (!rows || rows.length === 0) return false;

  const XLSX = await import('xlsx');
  const headers = Object.keys(rows[0]);
  const worksheet = XLSX.utils.json_to_sheet(rows);

  // Auto-size columns cleanly based on header and cell character lengths
  worksheet['!cols'] = headers.map((header) => {
    let maxLen = header.length;
    for (const row of rows) {
      const val = row[header];
      const len = val === null || val === undefined ? 0 : String(val).length;
      if (len > maxLen) maxLen = len;
    }
    return { wch: Math.min(48, Math.max(10, maxLen + 3)) };
  });

  const workbook = XLSX.utils.book_new();
  const safeSheet = sheetName.replace(/[\\/?*[\]:]/g, '').slice(0, 31) || 'Report';
  XLSX.utils.book_append_sheet(workbook, worksheet, safeSheet);

  const safeFile = filename.replace(/[<>:"/\\|?*]+/g, '-');
  const finalFile = safeFile.toLowerCase().endsWith('.xlsx') ? safeFile : `${safeFile}.xlsx`;
  XLSX.writeFile(workbook, finalFile);
  return true;
}

export interface BillPdfItemRow {
  productCode?: string;
  huid?: string;
  hsn?: string;
  category: string;
  metal: string;
  purity: string;
  grossWeight: number;
  stoneWeight: number;
  netWeight: number;
  rate: number;
  metalValue: number;
  makingAmount: number;
  makingCharges?: number;
  makingType?: 'fixed' | 'per_gram' | 'percentage';
  otherChargesAmount?: number;
  discountAmount: number;
  taxableValue: number;
  totalAmount: number;
}

export interface BillPdfPaymentRow {
  method: string;
  amount: number;
  reference?: string;
}

export interface BillPdfBankDetails {
  bankName?: string;
  accountName?: string;
  accountNumber?: string;
  ifsc?: string;
  branch?: string;
  upiId?: string;
}

import type { BillTemplateId } from '@/types';

export type BillPdfTemplate = BillTemplateId;

export interface BillPdfPayload {
  billType: 'gst_invoice' | 'rough_estimate';
  template?: BillPdfTemplate;
  billNumber?: string;
  dateStr: string;
  statusLabel: string;
  shopName?: string;
  shopTagline?: string;
  branchName: string;
  branchAddress?: string;
  branchState?: string;
  branchStateCode?: string;
  placeOfSupply?: string;
  branchPhone?: string;
  branchGstin?: string;
  bankDetails?: BillPdfBankDetails;
  customerName: string;
  customerMobile: string;
  customerAddress?: string;
  customerPan?: string;
  customerGstin?: string;
  items: BillPdfItemRow[];
  payments: BillPdfPaymentRow[];
  subtotal: number;
  hallmarkCharges?: number;
  cadCharges?: number;
  totalDiscount: number;
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalTax: number;
  totalAmount: number;
  paidAmount: number;
  balanceDue: number;
  previousUdhari?: number;
  puraniUdhariPaid?: number;
  udhariSummary?: string;
  notes?: string;
  terms?: string;
  invoiceFooter?: string;
}

function pdfCurrency(amount: number): string {
  const num = Number(amount) || 0;
  return `Rs. ${Math.round(num).toLocaleString('en-IN')}`;
}

function pdfPlainNum(amount: number): string {
  return Math.round(Number(amount) || 0).toLocaleString('en-IN');
}

function pdfWeightNum(wt: number): string {
  return (Number(wt) || 0).toFixed(3);
}

/**
 * Build an A4 jsPDF document and filename in either the Midnight Navy or Royal Maroon template.
 */
async function createBillPDFDocument(bill: BillPdfPayload): Promise<{ doc: JsPDFType; fileName: string }> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const isGst = bill.billType === 'gst_invoice';
  const isMaroon = bill.template === 'royal_maroon';
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = isMaroon ? 10 : 8;
  const contentW = pageWidth - margin * 2;

  const PRIMARY: [number, number, number] = isMaroon ? [107, 18, 34] : [19, 32, 59];
  const ACCENT: [number, number, number] = isMaroon ? [184, 134, 46] : [201, 154, 59];
  const BORDER: [number, number, number] = isMaroon ? [206, 178, 136] : [184, 195, 212];
  const CARD_BG: [number, number, number] = isMaroon ? [255, 253, 247] : [255, 255, 255];
  const TOTAL_ROW_BG: [number, number, number] = isMaroon ? [250, 244, 232] : [243, 246, 250];
  const INK: [number, number, number] = isMaroon ? [45, 28, 22] : [28, 37, 54];
  const MUTED: [number, number, number] = isMaroon ? [110, 82, 74] : [95, 108, 128];

  const shopDisplayName = (bill.shopName || bill.branchName || 'SANDEEP JEWELLERS').trim().toUpperCase();
  const taglineText = (
    bill.shopTagline ||
    (isMaroon
      ? 'FINE GOLD \u2022 DIAMOND \u2022 SILVER JEWELLERY'
      : 'FINE GOLD \u2022 PLATINUM \u2022 DIAMOND STUDIO')
  )
    .trim()
    .toUpperCase();

  let infoY = 31;

  if (isMaroon) {
    // 1A. Royal Maroon & Ivory Centered Header (frame drawn across all pages at the end)
    doc.setFillColor(255, 253, 247);
    doc.rect(7.7, 7.7, pageWidth - 15.4, pageHeight - 19.7, 'F');

    // Top Maroon Banner Strip inside double border
    doc.setFillColor(PRIMARY[0], PRIMARY[1], PRIMARY[2]);
    doc.rect(7.7, 7.7, pageWidth - 15.4, 5.2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(255, 255, 255);
    doc.text(isGst ? '100% BIS HALLMARKED' : 'ESTIMATE / NON-GST', margin, 11.2);
    doc.text(isGst ? 'GST TAX INVOICE' : 'ROUGH ESTIMATE', pageWidth / 2, 11.2, { align: 'center' });
    doc.text(isGst ? 'ORIGINAL COPY' : 'CUSTOMER COPY', pageWidth - margin, 11.2, { align: 'right' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(ACCENT[0], ACCENT[1], ACCENT[2]);
    doc.text(taglineText, pageWidth / 2, 16.5, { align: 'center' });

    doc.setFont('times', 'bold');
    doc.setFontSize(17.5);
    doc.setTextColor(PRIMARY[0], PRIMARY[1], PRIMARY[2]);
    const nameLines = doc.splitTextToSize(shopDisplayName, contentW - 10).slice(0, 2);
    doc.text(nameLines, pageWidth / 2, 22.8, { align: 'center' });
    let headerCursorY = 22.8 + (nameLines.length - 1) * 6 + 4.5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(INK[0], INK[1], INK[2]);
    const addrLine = (bill.branchAddress || bill.branchName || '-').slice(0, 90);
    doc.text(addrLine, pageWidth / 2, headerCursorY, { align: 'center' });
    headerCursorY += 2.2;

    doc.setDrawColor(ACCENT[0], ACCENT[1], ACCENT[2]);
    doc.line(margin + 16, headerCursorY, pageWidth - margin - 16, headerCursorY);
    headerCursorY += 3.8;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(PRIMARY[0], PRIMARY[1], PRIMARY[2]);
    doc.text(
      `GSTIN: ${bill.branchGstin || '-'}  \u2022  Phone: ${bill.branchPhone || '-'}  \u2022  State Code: ${
        bill.branchStateCode || '-'
      }`,
      pageWidth / 2,
      headerCursorY,
      { align: 'center' }
    );
    infoY = headerCursorY + 3.2;
  } else {
    // 1B. Midnight Navy & Gold Edge-to-Edge Banner
    doc.setFillColor(PRIMARY[0], PRIMARY[1], PRIMARY[2]);
    doc.rect(0, 0, pageWidth, 27.5, 'F');
    doc.setFillColor(ACCENT[0], ACCENT[1], ACCENT[2]);
    doc.rect(0, 27.5, pageWidth, 1.3, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(ACCENT[0], ACCENT[1], ACCENT[2]);
    doc.text(taglineText, margin, 6);

    doc.setFont('times', 'bold');
    doc.setFontSize(17.5);
    doc.setTextColor(255, 255, 255);
    doc.text(shopDisplayName, margin, 13.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(214, 222, 234);
    const addrLine = (bill.branchAddress || bill.branchName || '-').slice(0, 82);
    doc.text(addrLine, margin, 18.8);

    doc.setTextColor(255, 255, 255);
    doc.text(`GSTIN: ${bill.branchGstin || '-'}  |  Mob: ${bill.branchPhone || '-'}`, margin, 23.8);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(ACCENT[0], ACCENT[1], ACCENT[2]);
    doc.text(isGst ? 'TAX INVOICE' : 'ROUGH ESTIMATE', pageWidth - margin, 9.5, { align: 'right' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(240, 244, 250);
    doc.text(isGst ? 'Original for Recipient' : 'Estimate Copy', pageWidth - margin, 14.5, { align: 'right' });
    doc.text(`State Code: ${bill.branchStateCode || '-'}`, pageWidth - margin, 19.3, { align: 'right' });
    doc.text(isGst ? 'BIS Hallmarked' : bill.statusLabel, pageWidth - margin, 24.1, { align: 'right' });
  }

  // 2. Two-Column Customer & Invoice Details Box
  const showPuraniRow =
    !isGst && ((bill.previousUdhari || 0) > 0 || (bill.puraniUdhariPaid || 0) > 0);
  const infoH = isGst || showPuraniRow ? 29 : 25;
  const midX = margin + contentW * 0.52;

  doc.setFillColor(CARD_BG[0], CARD_BG[1], CARD_BG[2]);
  doc.setDrawColor(BORDER[0], BORDER[1], BORDER[2]);
  doc.setLineWidth(0.25);
  doc.rect(margin, infoY, contentW, infoH, 'FD');
  doc.line(midX, infoY, midX, infoY + infoH);

  if (isMaroon) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(PRIMARY[0], PRIMARY[1], PRIMARY[2]);
    doc.text('CUSTOMER DETAILS (BILLED TO)', margin + 3, infoY + 4.7);
    doc.text(isGst ? 'INVOICE SUMMARY' : 'ESTIMATE SUMMARY', midX + 3, infoY + 4.7);
    doc.setDrawColor(ACCENT[0], ACCENT[1], ACCENT[2]);
    doc.line(margin + 3, infoY + 5.8, midX - 3, infoY + 5.8);
    doc.line(midX + 3, infoY + 5.8, pageWidth - margin - 3, infoY + 5.8);
  } else {
    doc.setFillColor(ACCENT[0], ACCENT[1], ACCENT[2]);
    doc.rect(margin + 2.8, infoY + 2.2, 1.1, 3.4, 'F');
    doc.rect(midX + 2.8, infoY + 2.2, 1.1, 3.4, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(PRIMARY[0], PRIMARY[1], PRIMARY[2]);
    doc.text('BILLED TO (CUSTOMER)', margin + 5.2, infoY + 4.9);
    doc.text(isGst ? 'INVOICE DETAILS' : 'ESTIMATE DETAILS', midX + 5.2, infoY + 4.9);
  }

  const drawKeyValRow = (
    x: number,
    valOffset: number,
    endX: number,
    rowY: number,
    label: string,
    value: string
  ) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    doc.setTextColor(INK[0], INK[1], INK[2]);
    doc.text(label, x, rowY);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(INK[0], INK[1], INK[2]);
    const availW = endX - (x + valOffset);
    const clipped = doc.splitTextToSize(value || '-', availW)[0] || '-';
    doc.text(clipped, x + valOffset, rowY);

    doc.setDrawColor(isMaroon ? 214 : 203, isMaroon ? 196 : 213, isMaroon ? 168 : 225);
    doc.setLineDashPattern([0.6, 0.7], 0);
    doc.line(x + valOffset, rowY + 1.0, endX, rowY + 1.0);
    doc.setLineDashPattern([], 0);
  };

  const leftRowStart = infoY + 9.3;
  const rowStep = 4.25;
  drawKeyValRow(margin + 3, 21, midX - 3, leftRowStart, 'Name:', bill.customerName || '-');
  drawKeyValRow(margin + 3, 21, midX - 3, leftRowStart + rowStep, 'Address:', bill.customerAddress || '-');
  drawKeyValRow(margin + 3, 21, midX - 3, leftRowStart + rowStep * 2, 'Mobile No.:', bill.customerMobile || '-');
  drawKeyValRow(
    margin + 3,
    21,
    midX - 3,
    leftRowStart + rowStep * 3,
    isMaroon ? 'PAN / Aadhaar:' : 'PAN / ID:',
    bill.customerPan || '-'
  );
  if (isGst || showPuraniRow) {
    drawKeyValRow(
      margin + 3,
      21,
      midX - 3,
      leftRowStart + rowStep * 4,
      'GSTIN:',
      isGst ? bill.customerGstin || '-' : '-'
    );
  }

  const activePaymentMethods = bill.payments
    .filter((p) => Number(p.amount) > 0)
    .map((p) => p.method.toUpperCase());
  const paymentModeStr =
    activePaymentMethods.length > 0
      ? activePaymentMethods.join(' / ')
      : !isGst && bill.balanceDue > 0
      ? 'Credit / Udhari'
      : '-';

  const placeSupplyStr =
    bill.placeOfSupply ||
    (bill.branchState
      ? `${bill.branchState}${bill.branchStateCode ? ` (${bill.branchStateCode})` : ''}`
      : bill.branchStateCode
      ? `State Code ${bill.branchStateCode}`
      : '-');

  drawKeyValRow(
    midX + 3,
    24,
    pageWidth - margin - 3,
    leftRowStart,
    isGst ? 'Invoice No.:' : 'Estimate No.:',
    bill.billNumber || 'DRAFT'
  );
  drawKeyValRow(
    midX + 3,
    24,
    pageWidth - margin - 3,
    leftRowStart + rowStep,
    isMaroon ? 'Invoice Date:' : 'Date:',
    bill.dateStr
  );
  drawKeyValRow(midX + 3, 24, pageWidth - margin - 3, leftRowStart + rowStep * 2, 'Place of Supply:', placeSupplyStr);
  drawKeyValRow(midX + 3, 24, pageWidth - margin - 3, leftRowStart + rowStep * 3, 'Payment Mode:', paymentModeStr);
  if (showPuraniRow) {
    const puraniStr =
      (bill.puraniUdhariPaid || 0) > 0
        ? `Paid ${pdfCurrency(bill.puraniUdhariPaid || 0)}`
        : `Prev. Udhari ${pdfCurrency(bill.previousUdhari || 0)}`;
    drawKeyValRow(
      midX + 3,
      24,
      pageWidth - margin - 3,
      leftRowStart + rowStep * 4,
      'Purani Udhari:',
      puraniStr
    );
  }

  // 3. 10-Column Structured Items Grid (padded to max 3 rows for compact 1-page fit)
  let sumGrossWt = 0;
  let sumNetWt = 0;
  let sumMaking = 0;
  let sumOther = 0;
  let sumStoneWt = 0;
  let sumTaxable = 0;

  const itemRows: Array<Array<string | { content: string; colSpan?: number; styles?: Record<string, unknown> }>> =
    bill.items.map((item, idx) => {
      const descParts = [
        `${item.category || 'Item'}${item.metal ? ` (${item.metal})` : ''}`,
        item.productCode ? `[${item.productCode}]` : '',
      ].filter(Boolean);
      const descText = item.huid ? `${descParts.join(' ')}\nHUID: ${item.huid}` : descParts.join(' ');
      const hsn =
        item.hsn ||
        (item.metal?.toLowerCase().includes('diamond') ? '7102' : '7113');
      const otherAmt = Number(item.otherChargesAmount) || 0;
      const stoneWt = Number(item.stoneWeight) || 0;
      const otherCell =
        otherAmt > 0
          ? pdfPlainNum(otherAmt)
          : stoneWt > 0
          ? `${pdfWeightNum(stoneWt)}g`
          : '-';

      sumGrossWt += Number(item.grossWeight) || 0;
      sumNetWt += Number(item.netWeight) || 0;
      sumMaking += Number(item.makingAmount) || 0;
      sumOther += otherAmt;
      sumStoneWt += stoneWt;
      sumTaxable += Number(item.taxableValue) || 0;

      return [
        String(idx + 1),
        descText,
        hsn,
        item.purity || '-',
        pdfWeightNum(item.grossWeight),
        pdfWeightNum(item.netWeight),
        pdfPlainNum(item.rate),
        pdfPlainNum(item.makingAmount),
        otherCell,
        pdfPlainNum(item.taxableValue),
      ];
    });

  const minRowsCount = 3;
  for (let i = bill.items.length; i < minRowsCount; i++) {
    itemRows.push([String(i + 1), '', '', '', '', '', '', '', '', '']);
  }

  itemRows.push([
    {
      content: 'TOTAL',
      colSpan: 4,
      styles: { halign: 'right', fontStyle: 'bold', fillColor: TOTAL_ROW_BG, textColor: PRIMARY },
    },
    {
      content: pdfWeightNum(sumGrossWt),
      styles: { halign: 'right', fontStyle: 'bold', fillColor: TOTAL_ROW_BG, textColor: INK },
    },
    {
      content: pdfWeightNum(sumNetWt),
      styles: { halign: 'right', fontStyle: 'bold', fillColor: TOTAL_ROW_BG, textColor: INK },
    },
    {
      content: '\u2014',
      styles: { halign: 'center', fontStyle: 'bold', fillColor: TOTAL_ROW_BG, textColor: MUTED },
    },
    {
      content: sumMaking > 0 ? pdfPlainNum(sumMaking) : '-',
      styles: { halign: 'right', fontStyle: 'bold', fillColor: TOTAL_ROW_BG, textColor: INK },
    },
    {
      content: sumOther > 0 ? pdfPlainNum(sumOther) : sumStoneWt > 0 ? `${pdfWeightNum(sumStoneWt)}g` : '-',
      styles: { halign: 'right', fontStyle: 'bold', fillColor: TOTAL_ROW_BG, textColor: INK },
    },
    {
      content: pdfPlainNum(sumTaxable),
      styles: { halign: 'right', fontStyle: 'bold', fillColor: TOTAL_ROW_BG, textColor: PRIMARY },
    },
  ]);

  const descScale = contentW / 194; // fits 190mm (maroon inside frame) or 194mm (navy) seamlessly
  autoTable(doc, {
    startY: infoY + infoH + 2.5,
    margin: { left: margin, right: margin },
    head: [[
      '#',
      isMaroon ? 'Jewellery Description\n(Item & HUID Code)' : 'Description of Goods\n(Item & HUID)',
      'HSN',
      'Purity',
      'Gross Wt.\n(gm)',
      'Net Wt.\n(gm)',
      'Rate\n(per gm)',
      'Making\nCharges',
      'Stone /\nOther',
      isGst ? 'Taxable Amt.\n(Rs.)' : 'Net Amt.\n(Rs.)',
    ]],
    body: itemRows as never,
    styles: {
      font: 'helvetica',
      fontSize: 7.2,
      cellPadding: { top: 1.4, bottom: 1.4, left: 1.5, right: 1.5 },
      minCellHeight: 5.8,
      fillColor: CARD_BG,
      textColor: INK,
      lineColor: BORDER,
      lineWidth: 0.2,
      valign: 'middle',
    },
    headStyles: {
      fillColor: PRIMARY,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 6.9,
      halign: 'center',
      valign: 'middle',
      cellPadding: { top: 2, bottom: 2, left: 1.3, right: 1.3 },
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 7 * descScale },
      1: { halign: 'left', cellWidth: 47 * descScale },
      2: { halign: 'center', cellWidth: 13 * descScale },
      3: { halign: 'center', cellWidth: 13 * descScale },
      4: { halign: 'right', cellWidth: 17 * descScale },
      5: { halign: 'right', cellWidth: 17 * descScale },
      6: { halign: 'right', cellWidth: 19 * descScale },
      7: { halign: 'right', cellWidth: 20 * descScale },
      8: { halign: 'right', cellWidth: 18 * descScale },
      9: { halign: 'right', cellWidth: 23 * descScale, fontStyle: 'bold' },
    },
  });

  const tableEndY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 140;
  let y = tableEndY + 3;

  // 4. Lower Summary Two-Column Box
  const rightTaxRows: Array<{ label: string; value: string; isGrand?: boolean }> = [
    { label: isGst ? 'Taxable Value' : 'Sub Total', value: pdfCurrency(bill.taxableValue) },
  ];
  if (isGst) {
    rightTaxRows.push({ label: 'CGST @ 1.5%', value: pdfCurrency(bill.cgst) });
    rightTaxRows.push({ label: 'SGST @ 1.5%', value: pdfCurrency(bill.sgst) });
    rightTaxRows.push({
      label: isMaroon ? 'IGST @ 3% (Out of State)' : 'IGST @ 3% (Inter-state)',
      value: pdfCurrency(bill.igst),
    });
  }
  if ((bill.hallmarkCharges || 0) > 0) {
    rightTaxRows.push({ label: 'Hallmark Charges', value: `+${pdfCurrency(bill.hallmarkCharges || 0)}` });
  }
  if ((bill.cadCharges || 0) > 0) {
    rightTaxRows.push({ label: 'CAD Charges', value: `+${pdfCurrency(bill.cadCharges || 0)}` });
  }
  rightTaxRows.push({
    label: 'Less: Discount',
    value: bill.totalDiscount > 0 ? `-${pdfCurrency(bill.totalDiscount)}` : pdfCurrency(0),
  });
  const preRoundSum =
    (Number(bill.taxableValue) || 0) +
    (isGst ? Number(bill.totalTax) || 0 : 0);
  const roundDiff = Math.round(bill.totalAmount) - preRoundSum;
  rightTaxRows.push({
    label: 'Round Off (+/-)',
    value:
      Math.abs(roundDiff) >= 0.01
        ? `${roundDiff > 0 ? '+' : ''}Rs. ${roundDiff.toFixed(2)}`
        : pdfCurrency(0),
  });
  rightTaxRows.push({
    label: isMaroon ? 'NET PAYABLE' : 'GRAND TOTAL',
    value: pdfCurrency(bill.totalAmount),
    isGrand: true,
  });

  const taxRowH = 5.5;
  const grandRowH = 6.7;
  const summaryH = Math.max(
    41,
    (rightTaxRows.length - 1) * taxRowH + grandRowH
  );

  if (y + summaryH + 10 > pageHeight - 16) {
    doc.addPage();
    if (isMaroon) {
      doc.setFillColor(255, 253, 247);
      doc.rect(7.7, 7.7, pageWidth - 15.4, pageHeight - 19.7, 'F');
    }
    y = 14;
  }

  const splitX = margin + contentW * 0.54;
  const leftSummaryW = splitX - margin;
  const rightSummaryW = pageWidth - margin - splitX;

  doc.setFillColor(CARD_BG[0], CARD_BG[1], CARD_BG[2]);
  doc.setDrawColor(BORDER[0], BORDER[1], BORDER[2]);
  doc.rect(margin, y, contentW, summaryH, 'FD');
  doc.line(splitX, y, splitX, y + summaryH);

  let lY = y + 4.8;
  if (isMaroon) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(PRIMARY[0], PRIMARY[1], PRIMARY[2]);
    doc.text('AMOUNT IN WORDS', margin + 3.5, lY);
    doc.setDrawColor(ACCENT[0], ACCENT[1], ACCENT[2]);
    doc.line(margin + 3.5, lY + 1.1, splitX - 3.5, lY + 1.1);
  } else {
    doc.setFillColor(ACCENT[0], ACCENT[1], ACCENT[2]);
    doc.rect(margin + 3, y + 2.2, 1.1, 3.4, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(PRIMARY[0], PRIMARY[1], PRIMARY[2]);
    doc.text('AMOUNT IN WORDS', margin + 5.5, lY);
  }
  lY += 4.4;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(INK[0], INK[1], INK[2]);
  const wordsLines = doc.splitTextToSize(
    numberToWords(Math.round(bill.totalAmount)),
    leftSummaryW - 7
  );
  doc.text(wordsLines, margin + 3.5, lY);
  lY += Math.max(wordsLines.length * 3.7, 5) + 1.8;

  doc.setDrawColor(BORDER[0], BORDER[1], BORDER[2]);
  doc.line(margin + 3, lY, splitX - 3, lY);
  lY += 4.3;

  const bankHeading = isMaroon ? 'PAYMENT / BANK DETAILS' : 'BANK / UPI DETAILS';
  if (isMaroon) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(PRIMARY[0], PRIMARY[1], PRIMARY[2]);
    doc.text(bankHeading, margin + 3.5, lY);
    doc.setDrawColor(ACCENT[0], ACCENT[1], ACCENT[2]);
    doc.line(margin + 3.5, lY + 1.1, splitX - 3.5, lY + 1.1);
  } else {
    doc.setFillColor(ACCENT[0], ACCENT[1], ACCENT[2]);
    doc.rect(margin + 3, lY - 2.6, 1.1, 3.4, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(PRIMARY[0], PRIMARY[1], PRIMARY[2]);
    doc.text(bankHeading, margin + 5.5, lY);
  }
  lY += 4.4;

  const bank = bill.bankDetails;
  const bankLine = [bank?.bankName, bank?.branch].filter(Boolean).join(', ') || '-';
  const acNameLine = bank?.accountName || bill.shopName || bill.branchName || '-';
  const acNoIfscLine = `${bank?.accountNumber || '-'}   |   IFSC: ${bank?.ifsc || '-'}`;
  const upiLine = bank?.upiId || '-';

  const drawBankRow = (lbl: string, val: string) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(INK[0], INK[1], INK[2]);
    doc.text(lbl, margin + 3.5, lY);
    doc.setFont('helvetica', 'normal');
    doc.text(val.slice(0, 56), margin + 19, lY);
    lY += 4;
  };
  drawBankRow('Bank:', bankLine);
  drawBankRow('A/C Name:', acNameLine);
  drawBankRow('A/C No.:', acNoIfscLine);
  drawBankRow('UPI ID:', upiLine);

  const pdfUdhariSummary = !isGst ? bill.udhariSummary : undefined;
  if (pdfUdhariSummary || bill.notes) {
    lY += 0.8;
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(6.9);
    doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
    const extraNote = [pdfUdhariSummary, bill.notes].filter(Boolean).join(' \u2022 ');
    const noteLines = doc.splitTextToSize(extraNote, leftSummaryW - 7).slice(0, 2);
    doc.text(noteLines, margin + 3.5, lY);
  }

  let rY = y;
  const rightDividerX = splitX + rightSummaryW * 0.58;
  rightTaxRows.forEach((row, idx) => {
    const rowHeight = row.isGrand ? grandRowH : taxRowH;
    if (row.isGrand) {
      doc.setFillColor(PRIMARY[0], PRIMARY[1], PRIMARY[2]);
      doc.rect(splitX, rY, rightSummaryW, rowHeight, 'F');
      doc.setDrawColor(255, 255, 255);
      doc.line(rightDividerX, rY, rightDividerX, rY + rowHeight);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(255, 255, 255);
      doc.text(row.label, splitX + 3, rY + 4.6);
      doc.text(row.value, pageWidth - margin - 3, rY + 4.6, { align: 'right' });
    } else {
      if (idx > 0) {
        doc.setDrawColor(BORDER[0], BORDER[1], BORDER[2]);
        doc.line(splitX, rY, pageWidth - margin, rY);
      }
      doc.setDrawColor(BORDER[0], BORDER[1], BORDER[2]);
      doc.line(rightDividerX, rY, rightDividerX, rY + rowHeight);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.3);
      doc.setTextColor(INK[0], INK[1], INK[2]);
      doc.text(row.label, splitX + 3, rY + 3.8);
      doc.setFont('helvetica', 'normal');
      doc.text(row.value, pageWidth - margin - 3, rY + 3.8, { align: 'right' });
    }
    rY += rowHeight;
  });

  y += summaryH + 2;

  // Compact Payment & Balance Status Strip
  const paymentStripParts = [
    `Paid: ${pdfCurrency(bill.paidAmount)}`,
    `Balance Due: ${pdfCurrency(bill.balanceDue)}`,
  ];
  if (!isGst && (bill.puraniUdhariPaid || 0) > 0) {
    paymentStripParts.push(`Extra Purani Udhari Paid: ${pdfCurrency(bill.puraniUdhariPaid || 0)}`);
  }
  if (!isGst && bill.previousUdhari && bill.previousUdhari > 0) {
    paymentStripParts.push(`Purani Udhari: +${pdfCurrency(bill.previousUdhari)}`);
    paymentStripParts.push(
      `Kul Baaki: ${pdfCurrency(Math.max(0, bill.balanceDue) + bill.previousUdhari)}`
    );
  }
  doc.setFillColor(TOTAL_ROW_BG[0], TOTAL_ROW_BG[1], TOTAL_ROW_BG[2]);
  doc.setDrawColor(BORDER[0], BORDER[1], BORDER[2]);
  doc.rect(margin, y, contentW, 5.8, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(PRIMARY[0], PRIMARY[1], PRIMARY[2]);
  doc.text(paymentStripParts.join('   |   '), margin + 3.5, y + 3.9);

  y += 8;

  // 5. Bottom Terms & Conditions + Authorised Signatory Box
  const sigSplitX = margin + contentW * 0.57;
  const termsText =
    bill.terms?.trim() ||
    '1. Goods once sold will not be exchanged without original tax invoice.\n2. Subject to local jurisdiction only. E. & O.E.';
  const termsLines = doc.splitTextToSize(termsText, sigSplitX - margin - 7);
  const termsBoxH = Math.max(25, 9.5 + termsLines.length * 3.5);

  if (y + termsBoxH + 15 > pageHeight - 2) {
    doc.addPage();
    if (isMaroon) {
      doc.setFillColor(255, 253, 247);
      doc.rect(7.7, 7.7, pageWidth - 15.4, pageHeight - 19.7, 'F');
    }
    y = 14;
  }

  doc.setFillColor(CARD_BG[0], CARD_BG[1], CARD_BG[2]);
  doc.setDrawColor(BORDER[0], BORDER[1], BORDER[2]);
  doc.rect(margin, y, contentW, termsBoxH, 'FD');
  doc.line(sigSplitX, y, sigSplitX, y + termsBoxH);

  if (isMaroon) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(PRIMARY[0], PRIMARY[1], PRIMARY[2]);
    doc.text('TERMS & CONDITIONS', margin + 3.5, y + 5);
    doc.setDrawColor(ACCENT[0], ACCENT[1], ACCENT[2]);
    doc.line(margin + 3.5, y + 6.1, sigSplitX - 3.5, y + 6.1);
  } else {
    doc.setFillColor(ACCENT[0], ACCENT[1], ACCENT[2]);
    doc.rect(margin + 3, y + 2.4, 1.1, 3.4, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(PRIMARY[0], PRIMARY[1], PRIMARY[2]);
    doc.text('TERMS & CONDITIONS', margin + 5.5, y + 5.1);
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.1);
  doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
  doc.text(termsLines, margin + 3.5, y + 9.5);

  // Right: Shop Authorised Signatory Only
  const sigCenterX = sigSplitX + (pageWidth - margin - sigSplitX) / 2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(PRIMARY[0], PRIMARY[1], PRIMARY[2]);
  doc.text(`For ${shopDisplayName}`, sigCenterX, y + 5.8, { align: 'center' });

  const sigLineY = y + termsBoxH - 7.2;
  doc.setDrawColor(isMaroon ? PRIMARY[0] : 148, isMaroon ? PRIMARY[1] : 163, isMaroon ? PRIMARY[2] : 184);
  doc.line(sigSplitX + 12, sigLineY, pageWidth - margin - 12, sigLineY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.3);
  doc.setTextColor(isMaroon ? PRIMARY[0] : INK[0], isMaroon ? PRIMARY[1] : INK[1], isMaroon ? PRIMARY[2] : INK[2]);
  doc.text('Authorised Signatory', sigCenterX, y + termsBoxH - 2.8, { align: 'center' });

  // 6. Footers & Double Frame across all pages
  const totalPages = doc.getNumberOfPages();
  for (let pageNo = 1; pageNo <= totalPages; pageNo++) {
    doc.setPage(pageNo);

    if (isMaroon) {
      // Draw outer double maroon frame
      doc.setDrawColor(PRIMARY[0], PRIMARY[1], PRIMARY[2]);
      doc.setLineWidth(0.5);
      doc.rect(6.5, 6.5, pageWidth - 13, pageHeight - 17.5, 'S');
      doc.setLineWidth(0.2);
      doc.setDrawColor(ACCENT[0], ACCENT[1], ACCENT[2]);
      doc.rect(7.7, 7.7, pageWidth - 15.4, pageHeight - 19.9, 'S');

      const maroonFooter =
        bill.invoiceFooter?.trim() ||
        'Thank you for choosing us \u2014 wishing you timeless sparkle & prosperity!';
      doc.setFont('times', 'italic');
      doc.setFontSize(8.2);
      doc.setTextColor(PRIMARY[0], PRIMARY[1], PRIMARY[2]);
      doc.text(`"${maroonFooter}"`, pageWidth / 2, pageHeight - 6, { align: 'center' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
      doc.text(`Page ${pageNo} of ${totalPages}`, pageWidth - 7, pageHeight - 6, {
        align: 'right',
      });
    } else {
      const footerLineText = `${
        bill.invoiceFooter?.trim() || 'Thank you for shopping with us!'
      } \u2022 Common HSN: Gold/Silver Jewellery 7113 | Diamond 7102`;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.3);
      doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
      doc.text(footerLineText, pageWidth / 2, pageHeight - 13.5, { align: 'center' });

      doc.setDrawColor(216, 222, 232);
      doc.line(margin, pageHeight - 10.5, pageWidth - margin, pageHeight - 10.5);

      doc.setFontSize(7.5);
      doc.text(
        `${bill.shopName || bill.branchName || 'Sandeep Jewellers'} ${isGst ? 'GST Tax Invoice' : 'Rough Estimate'}`,
        margin,
        pageHeight - 6.5
      );
      doc.text(`Page ${pageNo} of ${totalPages}`, pageWidth - margin, pageHeight - 6.5, {
        align: 'right',
      });
    }
  }

  const prefix = isGst ? 'GST-Invoice' : 'Rough-Estimate';
  const rawName = `${prefix}-${bill.billNumber || bill.dateStr.replace(/\//g, '-')}.pdf`;
  const fileName = rawName.replace(/[<>:"/\\|?*]+/g, '-');
  return { doc, fileName };
}

/**
 * Generate and download a formatted GST Tax Invoice or Rough Estimate PDF.
 */
export async function downloadBillPDF(bill: BillPdfPayload): Promise<void> {
  const { doc, fileName } = await createBillPDFDocument(bill);
  doc.save(fileName);
}

/**
 * Generate a Bill PDF and return its filename and raw base64 bytes (for server upload).
 */
export async function getBillPDFBase64(bill: BillPdfPayload): Promise<{ fileName: string; base64: string }> {
  const { doc, fileName } = await createBillPDFDocument(bill);
  const dataUri = doc.output('datauristring');
  const commaIdx = dataUri.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUri.slice(commaIdx + 1) : dataUri;
  return { fileName, base64 };
}

/**
 * Generate a Bill PDF Blob & filename in memory.
 */
export async function getBillPDFBlob(bill: BillPdfPayload): Promise<{ fileName: string; blob: Blob }> {
  const { doc, fileName } = await createBillPDFDocument(bill);
  return { fileName, blob: doc.output('blob') };
}
