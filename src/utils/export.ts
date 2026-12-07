import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { numberToWords } from '@/utils/format';

/**
 * Export an array of flat row objects to an Excel (.xlsx) file and trigger download.
 * Returns false when there are no rows to export.
 */
export function exportToExcel(
  rows: Record<string, unknown>[],
  filename: string,
  sheetName = 'Report'
): boolean {
  if (!rows || rows.length === 0) return false;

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
  discountAmount: number;
  taxableValue: number;
  totalAmount: number;
}

export interface BillPdfPaymentRow {
  method: string;
  amount: number;
  reference?: string;
}

export interface BillPdfPayload {
  billType: 'gst_invoice' | 'rough_estimate';
  billNumber?: string;
  dateStr: string;
  statusLabel: string;
  branchName: string;
  branchAddress?: string;
  branchPhone?: string;
  branchGstin?: string;
  customerName: string;
  customerMobile: string;
  customerAddress?: string;
  customerPan?: string;
  customerGstin?: string;
  items: BillPdfItemRow[];
  payments: BillPdfPaymentRow[];
  subtotal: number;
  totalDiscount: number;
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalTax: number;
  totalAmount: number;
  paidAmount: number;
  balanceDue: number;
  udhariSummary?: string;
  notes?: string;
}

function pdfCurrency(amount: number): string {
  const num = Number(amount) || 0;
  return `Rs. ${Math.round(num).toLocaleString('en-IN')}`;
}

function pdfWeight(wt: number): string {
  return `${(Number(wt) || 0).toFixed(3)} g`;
}

/**
 * Generate and download a formatted GST Tax Invoice or Rough Estimate PDF.
 */
export function downloadBillPDF(bill: BillPdfPayload): void {
  const isGst = bill.billType === 'gst_invoice';
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 12;

  // Header Banner
  doc.setFillColor(248, 244, 236);
  doc.rect(margin, 10, pageWidth - margin * 2, 26, 'F');
  doc.setDrawColor(214, 198, 165);
  doc.rect(margin, 10, pageWidth - margin * 2, 26, 'S');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(44, 40, 35);
  doc.text(isGst ? 'GST TAX INVOICE' : 'ROUGH ESTIMATE', margin + 4, 18);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(bill.branchName || 'Sandeep Jewellers', margin + 4, 24);
  const branchMeta = [bill.branchAddress, bill.branchPhone ? `Ph: ${bill.branchPhone}` : '']
    .filter(Boolean)
    .join(' | ');
  if (branchMeta) {
    doc.setFontSize(8.5);
    doc.setTextColor(95, 90, 82);
    doc.text(branchMeta.slice(0, 75), margin + 4, 29);
  }
  if (isGst && bill.branchGstin) {
    doc.setFontSize(8.5);
    doc.text(`GSTIN: ${bill.branchGstin}`, margin + 4, 33.5);
  }

  // Right metadata
  doc.setTextColor(44, 40, 35);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text(`Bill #: ${bill.billNumber || 'DRAFT'}`, pageWidth - margin - 4, 18, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.text(`Date: ${bill.dateStr}`, pageWidth - margin - 4, 24, { align: 'right' });
  doc.text(`Status: ${bill.statusLabel}`, pageWidth - margin - 4, 29.5, { align: 'right' });

  // Customer Info Box
  const custY = 40;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(225, 218, 204);
  doc.rect(margin, custY, pageWidth - margin * 2, 20, 'S');

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.text('BILL TO:', margin + 4, custY + 5.5);
  doc.setFont('helvetica', 'normal');
  doc.text(`${bill.customerName || '-'}  |  Mobile: ${bill.customerMobile || '-'}`, margin + 22, custY + 5.5);

  const addrText = bill.customerAddress ? `Address: ${bill.customerAddress}` : '';
  if (addrText) {
    doc.text(addrText.slice(0, 85), margin + 4, custY + 11.5);
  }

  const taxIds = [
    bill.customerPan ? `PAN: ${bill.customerPan}` : '',
    isGst && bill.customerGstin ? `GSTIN: ${bill.customerGstin}` : '',
  ]
    .filter(Boolean)
    .join('   |   ');
  if (taxIds) {
    doc.text(taxIds, margin + 4, custY + 17);
  }

  // Line Items Table
  const tableBody = bill.items.map((item, idx) => {
    const descParts = [
      `${item.category || 'Item'} (${[item.metal, item.purity].filter(Boolean).join(' ') || '-'})`,
      item.productCode ? `Code: ${item.productCode}` : '',
      item.huid ? `HUID: ${item.huid}` : '',
    ].filter(Boolean);
    const makingLabel =
      item.makingType === 'percentage' && item.makingCharges
        ? `${pdfCurrency(item.makingAmount)} (${item.makingCharges}%)`
        : pdfCurrency(item.makingAmount);

    return [
      String(idx + 1),
      descParts.join('\n'),
      pdfWeight(item.grossWeight),
      pdfWeight(item.stoneWeight),
      pdfWeight(item.netWeight),
      pdfCurrency(item.rate),
      pdfCurrency(item.metalValue),
      makingLabel,
      item.discountAmount > 0 ? `-${pdfCurrency(item.discountAmount)}` : '-',
      pdfCurrency(item.totalAmount),
    ];
  });

  autoTable(doc, {
    startY: custY + 24,
    margin: { left: margin, right: margin },
    head: [[
      '#',
      'Item / Details',
      'Gross Wt',
      'Stone Wt',
      'Net Wt',
      'Rate/g',
      'Metal Val',
      'Making',
      'Disc',
      'Total',
    ]],
    body: tableBody,
    styles: {
      font: 'helvetica',
      fontSize: 7.5,
      cellPadding: 2,
      textColor: [44, 40, 35],
      lineColor: [230, 224, 212],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [180, 140, 62],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.5,
    },
    alternateRowStyles: {
      fillColor: [252, 250, 246],
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 7 },
      1: { cellWidth: 38 },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right', fontStyle: 'bold' },
      5: { halign: 'right' },
      6: { halign: 'right' },
      7: { halign: 'right' },
      8: { halign: 'right' },
      9: { halign: 'right', fontStyle: 'bold' },
    },
  });

  // Summary Block below table
  const finalY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? custY + 55;
  let y = finalY + 8;
  if (y > 235) {
    doc.addPage();
    y = 18;
  }

  // Left: Payments & Notes
  let leftY = y;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('Payment Breakdown', margin, leftY);
  leftY += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  if (bill.payments.length === 0) {
    doc.text('No upfront payments recorded.', margin, leftY);
    leftY += 5;
  } else {
    for (const p of bill.payments) {
      const refPart = p.reference ? ` (Ref: ${p.reference})` : '';
      doc.text(`• ${p.method.toUpperCase()}: ${pdfCurrency(p.amount)}${refPart}`, margin, leftY);
      leftY += 4.5;
    }
  }

  if (bill.balanceDue > 0 && bill.udhariSummary) {
    leftY += 2;
    doc.setFont('helvetica', 'bold');
    doc.text('Udhari / Biyaj Plan:', margin, leftY);
    leftY += 4.5;
    doc.setFont('helvetica', 'normal');
    const wrappedUdhari = doc.splitTextToSize(bill.udhariSummary, 90);
    doc.text(wrappedUdhari, margin, leftY);
    leftY += wrappedUdhari.length * 4;
  }

  if (bill.notes) {
    leftY += 2;
    doc.setFont('helvetica', 'bold');
    doc.text('Notes:', margin, leftY);
    leftY += 4.5;
    doc.setFont('helvetica', 'normal');
    const wrappedNotes = doc.splitTextToSize(bill.notes, 90);
    doc.text(wrappedNotes, margin, leftY);
  }

  // Right: Totals Breakdown
  let rightY = y;
  const labelX = pageWidth - margin - 52;
  const valX = pageWidth - margin;

  const drawTotalRow = (label: string, val: string, bold = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(bold ? 10 : 8.5);
    doc.text(label, labelX, rightY);
    doc.text(val, valX, rightY, { align: 'right' });
    rightY += bold ? 6 : 5;
  };

  drawTotalRow('Subtotal:', pdfCurrency(bill.subtotal));
  if (bill.totalDiscount > 0) {
    drawTotalRow('Total Discount:', `-${pdfCurrency(bill.totalDiscount)}`);
  }
  drawTotalRow(isGst ? 'Taxable Value:' : 'Net Amount:', pdfCurrency(bill.taxableValue));

  if (isGst) {
    if (bill.cgst > 0) drawTotalRow('CGST (1.5%):', pdfCurrency(bill.cgst));
    if (bill.sgst > 0) drawTotalRow('SGST (1.5%):', pdfCurrency(bill.sgst));
    if (bill.igst > 0) drawTotalRow('IGST (3%):', pdfCurrency(bill.igst));
    drawTotalRow('Total Tax:', pdfCurrency(bill.totalTax));
  }

  doc.setDrawColor(180, 140, 62);
  doc.line(labelX, rightY - 2, valX, rightY - 2);
  rightY += 2;
  drawTotalRow('Grand Total:', pdfCurrency(bill.totalAmount), true);
  drawTotalRow('Paid Amount:', pdfCurrency(bill.paidAmount));
  drawTotalRow('Balance Due:', pdfCurrency(Math.max(0, bill.balanceDue)), true);

  // Amount in words
  const wordsY = Math.max(leftY, rightY) + 6;
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8);
  doc.setTextColor(95, 90, 82);
  doc.text(`Amount in Words: ${numberToWords(Math.round(bill.totalAmount))}`, margin, wordsY);

  const prefix = isGst ? 'GST-Invoice' : 'Rough-Estimate';
  const rawName = `${prefix}-${bill.billNumber || bill.dateStr.replace(/\//g, '-')}.pdf`;
  const safeName = rawName.replace(/[<>:"/\\|?*]+/g, '-');
  doc.save(safeName);
}
