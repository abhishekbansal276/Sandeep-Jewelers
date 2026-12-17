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

function pdfWeight(wt: number): string {
  return `${(Number(wt) || 0).toFixed(3)} g`;
}

/**
 * Build an A4 jsPDF document and filename for a GST Tax Invoice or Rough Estimate.
 */
async function createBillPDFDocument(bill: BillPdfPayload): Promise<{ doc: JsPDFType; fileName: string }> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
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
  const paymentStatusText =
    bill.balanceDue > 0
      ? bill.paidAmount > 0
        ? 'Partially Paid'
        : 'Unpaid'
      : 'Paid in Full';
  doc.setTextColor(44, 40, 35);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text(`Bill #: ${bill.billNumber || 'DRAFT'}`, pageWidth - margin - 4, 17.5, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.text(`Date: ${bill.dateStr}`, pageWidth - margin - 4, 23, { align: 'right' });
  doc.text(`Status: ${bill.statusLabel} (${paymentStatusText})`, pageWidth - margin - 4, 28.5, {
    align: 'right',
  });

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
        : item.makingType === 'per_gram' && item.makingCharges
        ? `${pdfCurrency(item.makingAmount)} (${pdfCurrency(item.makingCharges)}/g)`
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

  const drawTotalRow = (
    label: string,
    val: string,
    bold = false,
    color: [number, number, number] = [44, 40, 35]
  ) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(bold ? 10 : 8.5);
    doc.setTextColor(color[0], color[1], color[2]);
    doc.text(label, labelX, rightY);
    doc.text(val, valX, rightY, { align: 'right' });
    rightY += bold ? 6 : 5;
    doc.setTextColor(44, 40, 35);
  };

  drawTotalRow('Subtotal:', pdfCurrency(bill.subtotal));
  if ((bill.hallmarkCharges || 0) > 0) {
    drawTotalRow('Hallmark Charges:', `+${pdfCurrency(bill.hallmarkCharges || 0)}`);
  }
  if ((bill.cadCharges || 0) > 0) {
    drawTotalRow('CAD Charges:', `+${pdfCurrency(bill.cadCharges || 0)}`);
  }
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
  drawTotalRow('Amount Received:', pdfCurrency(bill.paidAmount), true, [21, 128, 61]);
  if (bill.balanceDue > 0) {
    drawTotalRow('Remaining Amount:', pdfCurrency(bill.balanceDue), true, [185, 28, 28]);
  } else {
    drawTotalRow('Remaining Amount:', pdfCurrency(0), false, [21, 128, 61]);
  }

  if ((bill.puraniUdhariPaid || 0) > 0) {
    drawTotalRow('Extra Paid (Purani Udhari):', pdfCurrency(bill.puraniUdhariPaid || 0), false, [21, 128, 61]);
    drawTotalRow(
      'Total Received Now:',
      pdfCurrency((Number(bill.paidAmount) || 0) + (Number(bill.puraniUdhariPaid) || 0)),
      true,
      [21, 128, 61]
    );
  }

  if (!isGst && bill.previousUdhari && bill.previousUdhari > 0) {
    drawTotalRow('Purani Udhari (Balance):', `+${pdfCurrency(bill.previousUdhari)}`, true, [180, 83, 9]);
    drawTotalRow(
      'Kul Baaki (With Purani):',
      pdfCurrency(Math.max(0, bill.balanceDue) + bill.previousUdhari),
      true,
      [185, 28, 28]
    );
  } else if (!isGst && (bill.puraniUdhariPaid || 0) > 0) {
    drawTotalRow('Purani Udhari (Balance):', pdfCurrency(0), true, [21, 128, 61]);
  }

  // Amount in words
  let bottomY = Math.max(leftY, rightY) + 6;
  const maxContentWidth = pageWidth - margin * 2;
  const wordsLines = doc.splitTextToSize(
    `Amount in Words: ${numberToWords(Math.round(bill.totalAmount))}`,
    maxContentWidth
  );
  if (bottomY + wordsLines.length * 4 > 282) {
    doc.addPage();
    bottomY = 18;
  }
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8);
  doc.setTextColor(95, 90, 82);
  doc.text(wordsLines, margin, bottomY);
  bottomY += wordsLines.length * 4 + 3;

  const trimmedTerms = bill.terms?.trim();
  const trimmedFooter = bill.invoiceFooter?.trim();

  if (trimmedTerms) {
    const termsLines = doc.splitTextToSize(trimmedTerms, maxContentWidth);
    const blockHeight = 8 + termsLines.length * 3.8;
    if (bottomY + blockHeight > 282) {
      doc.addPage();
      bottomY = 18;
    }
    doc.setDrawColor(232, 224, 210);
    doc.line(margin, bottomY, pageWidth - margin, bottomY);
    bottomY += 5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(62, 54, 46);
    doc.text('Terms & Conditions:', margin, bottomY);
    bottomY += 4;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(95, 90, 82);
    doc.text(termsLines, margin, bottomY);
    bottomY += termsLines.length * 3.8 + 2;
  }

  if (trimmedFooter) {
    const footerLines = doc.splitTextToSize(trimmedFooter, maxContentWidth);
    if (bottomY + footerLines.length * 4 > 284) {
      doc.addPage();
      bottomY = 18;
    }
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.setTextColor(122, 92, 42);
    doc.text(footerLines, pageWidth / 2, bottomY + 2, { align: 'center' });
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
