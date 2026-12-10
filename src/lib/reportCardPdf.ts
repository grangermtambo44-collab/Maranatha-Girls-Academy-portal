import { jsPDF } from 'jspdf';

export interface ReportCardPdfRow {
  subject: string;
  score: number;
  grade: number | string;
  remark: string;
  counted: boolean;
  passed: boolean;
  teacher: string;
}

export interface ReportCardPdfInput {
  schoolName: string;
  motto?: string;
  contactLine?: string;
  headteacher?: string;
  studentName: string;
  admNo?: string;
  examNo?: string;
  className: string;
  level: number | string;
  term: string;
  year: string;
  examType: string;
  examName: string;
  positionText: string;
  points: number | null;
  average: number;
  passedCount: number;
  passMark: number;
  awardStatus: string;
  awardReason: string;
  qualified: boolean;
  rows: ReportCardPdfRow[];
  grading: { grade: number; min: number; max: number; label: string }[];
  teacherRemark: string;
  headRemark: string;
  classTeacherName: string;
  generatedDate: string;
}

export function reportCardPdfFileName(studentName: string, term: string, year: string): string {
  const safeName = String(studentName || 'Student')
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const safeTerm = String(term || 'Term').replace(/[^a-zA-Z0-9]+/g, '_');
  const safeYear = String(year || '').replace(/[^a-zA-Z0-9]+/g, '-');
  return `${safeName}_${safeTerm}_${safeYear}_ReportCard.pdf`;
}

export function combinedReportCardsPdfFileName(scopeName: string, term: string, year: string): string {
  const safeScope = String(scopeName || 'School')
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const safeTerm = String(term || 'Term').replace(/[^a-zA-Z0-9]+/g, '_');
  const safeYear = String(year || '').replace(/[^a-zA-Z0-9]+/g, '-');
  return `${safeScope}_${safeTerm}_${safeYear}_All_ReportCards.pdf`;
}

export function triggerPdfDownload(pdfBuffer: ArrayBuffer, fileName: string): void {
  const blob = new Blob([pdfBuffer], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export function openWhatsAppChat(waDigits: string, text: string): void {
  const base = waDigits ? `https://wa.me/${waDigits}` : 'https://wa.me/';
  const waUrl = `${base}?text=${encodeURIComponent(text)}`;
  const a = document.createElement('a');
  a.href = waUrl;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export async function shareOrDownloadPdfForWhatsApp(opts: {
  pdfBuffer: ArrayBuffer;
  fileName: string;
  title: string;
  text: string;
  waDigits?: string;
}): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const blob = new Blob([opts.pdfBuffer], { type: 'application/pdf' });
  const file = new File([blob], opts.fileName, { type: 'application/pdf' });

  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  if (nav && typeof nav.share === 'function' && typeof nav.canShare === 'function') {
    try {
      if (nav.canShare({ files: [file] })) {
        await nav.share({
          files: [file],
          title: opts.title,
          text: opts.text,
        });
        return 'shared';
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'cancelled';
      }
      // Fall through to PDF download + WhatsApp launch if native share fails
    }
  }

  triggerPdfDownload(opts.pdfBuffer, opts.fileName);
  openWhatsAppChat(opts.waDigits || '', opts.text);
  return 'downloaded';
}

export function renderReportCardPage(doc: jsPDF, input: ReportCardPdfInput): void {
  const pageW = 210;
  const margin = 12;
  const contentW = pageW - margin * 2;
  let y = 10;

  // Header Banner (Navy #0F2D52 + Gold bar #D4AF37)
  doc.setFillColor(15, 45, 82);
  doc.rect(margin, y, contentW, 24, 'F');
  doc.setFillColor(212, 175, 55);
  doc.rect(margin, y + 24, contentW, 1.4, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(input.schoolName.toUpperCase(), pageW / 2, y + 7.5, { align: 'center', maxWidth: contentW - 10 });

  const mottoText = ((input.motto && input.motto.trim()) || 'Meliora Sequamur').toUpperCase();
  doc.setFont('helvetica', 'bolditalic');
  doc.setFontSize(8);
  doc.setTextColor(253, 230, 138);
  doc.text(`MOTTO: ${mottoText}`, pageW / 2, y + 12.2, { align: 'center', maxWidth: contentW - 10 });

  // Gold Badge inside header
  const badgeText = `${input.className ? input.className + ' ' : ''}${input.term} Report Card`.toUpperCase();
  const badgeW = Math.min(contentW - 20, Math.max(66, doc.getTextWidth(badgeText) + 18));
  doc.setFillColor(212, 175, 55);
  doc.roundedRect((pageW - badgeW) / 2, y + 14.2, badgeW, 5.2, 2.5, 2.5, 'F');
  doc.setTextColor(36, 29, 5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text(badgeText, pageW / 2, y + 17.8, { align: 'center' });

  if (input.contactLine) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(214, 226, 243);
    doc.text(input.contactLine, pageW / 2, y + 22.4, { align: 'center', maxWidth: contentW - 8 });
  }

  y += 26.8;

  // Student Details Grid Box
  doc.setDrawColor(210, 220, 232);
  doc.setFillColor(255, 255, 255);
  doc.rect(margin, y, contentW, 25, 'FD');

  const colW = contentW / 4;
  const drawField = (label: string, val: string, x: number, fy: number, w: number, valColor?: [number, number, number]) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(90, 107, 130);
    doc.text(label.toUpperCase(), x + 2, fy + 3.2);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    if (valColor) doc.setTextColor(...valColor);
    else doc.setTextColor(15, 36, 64);
    doc.text(String(val || '—'), x + 2, fy + 6.9, { maxWidth: w - 4 });

    doc.setDrawColor(215, 223, 235);
    doc.line(x + 2, fy + 7.8, x + w - 2, fy + 7.8);
  };

  drawField('Student Name', input.studentName, margin, y + 0.5, colW * 2);
  drawField('Class', input.className, margin + colW * 2, y + 0.5, colW);
  drawField('Form', `Form ${input.level}`, margin + colW * 3, y + 0.5, colW);

  drawField('Position', input.positionText || '—', margin, y + 8.5, colW);
  drawField('Points', input.points !== null ? String(input.points) : '—', margin + colW, y + 8.5, colW);
  drawField('Enrolment', input.admNo || input.examNo || '—', margin + colW * 2, y + 8.5, colW);
  drawField(
    'Award',
    input.awardStatus,
    margin + colW * 3,
    y + 8.5,
    colW,
    input.qualified ? [21, 115, 58] : [163, 22, 38]
  );

  drawField('Examination', `${input.examName} · ${input.year}`, margin, y + 16.5, contentW);

  y += 26.5;

  // Academic Year Gold Strip
  doc.setFillColor(247, 224, 138);
  doc.setDrawColor(227, 200, 102);
  doc.rect(margin, y, contentW, 5.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(58, 44, 5);
  doc.text(
    `ACADEMIC YEAR ${input.year}  ·  ${input.term.toUpperCase()}  ·  ${input.examType.toUpperCase()}`,
    pageW / 2,
    y + 3.8,
    { align: 'center' }
  );

  y += 7.5;

  // Subject Marks Table
  const cols = [
    { label: 'SUBJECT', w: contentW * 0.36, align: 'left' as const },
    { label: 'MARKS', w: contentW * 0.12, align: 'center' as const },
    { label: 'GRADE', w: contentW * 0.11, align: 'center' as const },
    { label: 'REMARK', w: contentW * 0.19, align: 'center' as const },
    { label: 'TEACHER', w: contentW * 0.22, align: 'left' as const },
  ];

  // Table header
  doc.setFillColor(15, 45, 82);
  doc.rect(margin, y, contentW, 6.2, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  let cx = margin;
  for (const col of cols) {
    const tx = col.align === 'center' ? cx + col.w / 2 : cx + 2;
    doc.text(col.label, tx, y + 4.2, { align: col.align });
    cx += col.w;
  }
  y += 6.2;

  const rowH = 6.2;
  if (input.rows.length === 0) {
    doc.setDrawColor(219, 227, 238);
    doc.rect(margin, y, contentW, 10);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(120, 135, 155);
    doc.text('No marks have been entered for this term.', pageW / 2, y + 6.2, { align: 'center' });
    y += 10;
  } else {
    input.rows.forEach((row, idx) => {
      if (row.counted) {
        doc.setFillColor(239, 246, 255);
      } else if (idx % 2 === 1) {
        doc.setFillColor(246, 249, 253);
      } else {
        doc.setFillColor(255, 255, 255);
      }
      doc.setDrawColor(219, 227, 238);
      doc.rect(margin, y, contentW, rowH, 'FD');

      let rx = margin;
      // Subject
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(row.passed ? 22 : 163, row.passed ? 43 : 22, row.passed ? 69 : 38);
      const subLabel = row.counted ? `${row.subject}  [BEST 6]` : row.subject;
      doc.text(subLabel, rx + 2, y + 4.3, { maxWidth: cols[0].w - 3 });
      rx += cols[0].w;

      // Marks
      doc.setTextColor(17, 24, 39);
      doc.text(`${row.score}%`, rx + cols[1].w / 2, y + 4.3, { align: 'center' });
      rx += cols[1].w;

      // Grade
      const gradeNum = Number(row.grade);
      if (gradeNum <= 2) doc.setTextColor(15, 122, 61);
      else if (gradeNum <= 4) doc.setTextColor(47, 111, 219);
      else if (gradeNum <= 7) doc.setTextColor(154, 90, 15);
      else doc.setTextColor(180, 35, 50);
      doc.text(String(row.grade || '—'), rx + cols[2].w / 2, y + 4.3, { align: 'center' });
      rx += cols[2].w;

      // Remark
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(51, 65, 85);
      doc.text(row.remark || '—', rx + cols[3].w / 2, y + 4.3, { align: 'center', maxWidth: cols[3].w - 2 });
      rx += cols[3].w;

      // Teacher
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(7.2);
      doc.setTextColor(100, 116, 139);
      doc.text(row.teacher || '', rx + 2, y + 4.3, { maxWidth: cols[4].w - 3 });

      y += rowH;
    });
  }

  y += 3.5;

  // Grading System + Performance Summary Strip (Side by Side)
  const boxGap = 4;
  const leftW = contentW * 0.52;
  const rightW = contentW - leftW - boxGap;
  const sectionH = 42;

  // Left: Subject Bars Visual
  doc.setDrawColor(219, 227, 238);
  doc.setFillColor(255, 255, 255);
  doc.rect(margin, y, leftW, sectionH, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(74, 92, 117);
  doc.text('SUBJECT PERFORMANCE OVERVIEW', margin + 3, y + 4.5);

  if (input.rows.length > 0) {
    const chartX = margin + 4;
    const chartY = y + 8;
    const chartW = leftW - 8;
    const chartH = 26;
    const barGap = 1.5;
    const barW = Math.max(3, (chartW - barGap * (input.rows.length - 1)) / input.rows.length);

    // Pass mark line
    const passY = chartY + chartH - (input.passMark / 100) * chartH;
    doc.setDrawColor(220, 38, 38);
    doc.setLineDashPattern([1.2, 1.2], 0);
    doc.line(chartX, passY, chartX + chartW, passY);
    doc.setLineDashPattern([], 0);

    input.rows.slice(0, 12).forEach((r, i) => {
      const bx = chartX + i * (barW + barGap);
      const bh = Math.max(1.5, (Math.min(100, Math.max(0, r.score)) / 100) * chartH);
      const by = chartY + chartH - bh;
      if (r.counted) doc.setFillColor(15, 45, 82);
      else if (r.passed) doc.setFillColor(125, 148, 179);
      else doc.setFillColor(201, 160, 165);
      doc.rect(bx, by, barW, bh, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.5);
      doc.setTextColor(51, 71, 95);
      doc.text(String(r.score), bx + barW / 2, by - 0.8, { align: 'center' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.5);
      doc.text(r.subject.slice(0, 3).toUpperCase(), bx + barW / 2, chartY + chartH + 3.5, { align: 'center' });
    });

    doc.setDrawColor(201, 212, 228);
    doc.line(chartX, chartY + chartH, chartX + chartW, chartY + chartH);
  }

  // Right: Grading System Key
  const rightX = margin + leftW + boxGap;
  doc.setDrawColor(219, 227, 238);
  doc.setFillColor(255, 255, 255);
  doc.rect(rightX, y, rightW, sectionH, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(74, 92, 117);
  doc.text('GRADING SYSTEM', rightX + 3, y + 4.5);

  let gy = y + 8;
  for (const b of input.grading.slice(0, 9)) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(29, 47, 69);
    doc.text(`${b.min}-${b.max}`, rightX + 3, gy);
    doc.setTextColor(15, 45, 82);
    doc.text(String(b.grade), rightX + 18, gy);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 71, 95);
    doc.text(b.label, rightX + 24, gy);
    gy += 3.5;
  }

  y += sectionH + 3.5;

  // Award Status Summary Strip
  doc.setFillColor(246, 249, 253);
  doc.setDrawColor(219, 227, 238);
  doc.rect(margin, y, contentW, 9, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(74, 92, 117);
  doc.text('AWARD STATUS:', margin + 3, y + 5.7);

  doc.setFontSize(9);
  doc.setTextColor(input.qualified ? 21 : 163, input.qualified ? 115 : 22, input.qualified ? 58 : 38);
  doc.text(input.awardStatus, margin + 30, y + 5.7);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(90, 107, 130);
  doc.text(
    `Subjects passed: ${input.passedCount}   ·   Average: ${input.average}%   ·   ${input.awardReason}`,
    margin + contentW - 3,
    y + 5.7,
    { align: 'right', maxWidth: contentW - 55 }
  );

  y += 12;

  // Remarks Boxes (Teacher + Head Teacher)
  const remW = (contentW - 4) / 2;
  const remH = 22;

  doc.setFillColor(252, 253, 255);
  doc.setDrawColor(219, 227, 238);
  doc.rect(margin, y, remW, remH, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(74, 92, 117);
  doc.text("CLASS TEACHER'S REMARKS", margin + 3, y + 4.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(29, 47, 69);
  doc.text(input.teacherRemark || '—', margin + 3, y + 9.5, { maxWidth: remW - 6 });

  const rem2X = margin + remW + 4;
  doc.setFillColor(252, 253, 255);
  doc.setDrawColor(219, 227, 238);
  doc.rect(rem2X, y, remW, remH, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(74, 92, 117);
  doc.text("HEAD TEACHER'S REMARKS", rem2X + 3, y + 4.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(29, 47, 69);
  doc.text(input.headRemark || '—', rem2X + 3, y + 9.5, { maxWidth: remW - 6 });

  y += remH + 10;

  // Signature & Official Stamp Row
  const sigW = (contentW - 36) / 2;
  doc.setDrawColor(159, 176, 198);
  doc.line(margin, y + 6, margin + sigW, y + 6);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(34, 54, 78);
  doc.text(input.classTeacherName || 'Class Teacher', margin + sigW / 2, y + 10, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(90, 107, 130);
  doc.text('Class Teacher', margin + sigW / 2, y + 13.5, { align: 'center' });

  const sig2X = margin + sigW + 6;
  doc.line(sig2X, y + 6, sig2X + sigW, y + 6);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(34, 54, 78);
  doc.text(input.headteacher || 'Mr Aaron Banda', sig2X + sigW / 2, y + 10, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(90, 107, 130);
  doc.text('Head Teacher', sig2X + sigW / 2, y + 13.5, { align: 'center' });

  // Official Stamp Circle
  const stampCX = margin + contentW - 14;
  const stampCY = y + 6;
  doc.setDrawColor(15, 45, 82);
  doc.setLineWidth(0.4);
  doc.circle(stampCX, stampCY, 10, 'S');
  doc.setLineWidth(0.2);
  doc.circle(stampCX, stampCY, 8.2, 'S');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5.5);
  doc.setTextColor(15, 45, 82);
  doc.text('OFFICIAL', stampCX, stampCY - 1.5, { align: 'center' });
  doc.text('STAMP', stampCX, stampCY + 1.5, { align: 'center' });
  doc.setFontSize(4.5);
  doc.text(input.generatedDate, stampCX, stampCY + 4.5, { align: 'center' });

  // Footer
  const footerY = 285;
  doc.setDrawColor(227, 233, 242);
  doc.line(margin, footerY - 3, margin + contentW, footerY - 3);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(124, 138, 160);
  doc.text(
    `Generated by ${input.schoolName} Student Information System · ${input.generatedDate} · Official Digital PDF Report Card`,
    pageW / 2,
    footerY,
    { align: 'center' }
  );
}

export function buildReportCardPdfArrayBuffer(input: ReportCardPdfInput): ArrayBuffer {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  renderReportCardPage(doc, input);
  return doc.output('arraybuffer');
}

export function buildMultiReportCardsPdfArrayBuffer(inputs: ReportCardPdfInput[]): ArrayBuffer {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  inputs.forEach((inp, idx) => {
    if (idx > 0) doc.addPage('a4', 'portrait');
    renderReportCardPage(doc, inp);
  });
  return doc.output('arraybuffer');
}
