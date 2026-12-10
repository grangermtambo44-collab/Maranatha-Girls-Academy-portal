import { jsPDF } from 'jspdf';
import type { FilterState, Lang, PortalState, SchoolClass, Subject } from '../types';
import { BROADSHEET_COLUMNS, normHeaderToken } from './broadsheet';
import { avg, bandFor, computeSummary, round1, studentsOfClass, subjectScale } from './grading';

export interface SubjectSummaryRowData {
  subjectId: string;
  subjectName: string;
  shortCode: string;
  compactCode: string;
  grades: Record<number, number>; // 1..9
  totals: number;
  passed: number;
  failed: number;
  percentage: number | null;
  d12: number; // 1s & 2s
  c34: number; // 3s & 4s
  c56: number; // 5s & 6s
  p78: number; // 7s & 8s
  f9: number; // 9s
  disSc: number; // 1s..4s (Distinctions + Senior Credits)
  avg: number;
  high: number | null;
  low: number | null;
}

export interface ClassResultsSummaryData {
  classItem: SchoolClass;
  schoolName: string;
  year: string;
  term: string;
  examType: string;
  examName: string;
  rows: SubjectSummaryRowData[];
  candidature: {
    pass: number;
    fail: number;
    total: number;
    enrolled: number;
  };
  aggregates: {
    b6_10: number;
    b11_15: number;
    b16_20: number;
    b21_25: number;
    b26_30: number;
    b31_36: number;
    total: number;
  };
}

function shortSubjectCodes(sub: Subject): { shortCode: string; compactCode: string } {
  const sName = normHeaderToken(sub.name);
  const sCode = normHeaderToken(sub.code);
  const spec = BROADSHEET_COLUMNS.find(
    (c) => c.aliases.includes(sName) || c.aliases.includes(sCode) || normHeaderToken(c.defaultName) === sName
  );
  if (!spec) {
    const fallback = (sub.code || sub.name.slice(0, 4)).toUpperCase();
    return { shortCode: fallback, compactCode: fallback };
  }
  const mapCompact: Record<string, string> = {
    AGRI: 'AGR',
    BIO: 'BIO',
    'B/K': 'B/K',
    BUS: 'BUS',
    CHICH: 'CHIC',
    CHEM: 'CHEM',
    COMP: 'COMP',
    ENG: 'ENG',
    GEO: 'GEO',
    HIS: 'HIS',
    FRE: 'FRE',
    MAT: 'MAT',
    MAD: 'ADMA',
    PHY: 'PHY',
    RME: 'RME',
  };
  const mapDis: Record<string, string> = {
    AGRI: 'AGRIC',
    GEO: 'GEOG',
    MAD: 'ADMA',
    CHICH: 'CHIC',
  };
  return {
    shortCode: mapCompact[spec.code] || spec.code,
    compactCode: mapDis[spec.code] || mapCompact[spec.code] || spec.code,
  };
}

function orderedSubjectsForSummary(subjects: Subject[]): Subject[] {
  const orderTokens = BROADSHEET_COLUMNS.map((c) => c.aliases);
  return [...subjects].sort((a, b) => {
    const aTok = normHeaderToken(a.name);
    const aCode = normHeaderToken(a.code);
    const bTok = normHeaderToken(b.name);
    const bCode = normHeaderToken(b.code);
    const ai = orderTokens.findIndex((als) => als.includes(aTok) || als.includes(aCode));
    const bi = orderTokens.findIndex((als) => als.includes(bTok) || als.includes(bCode));
    if (ai !== -1 && bi !== -1) return ai - bi;
    if (ai !== -1) return -1;
    if (bi !== -1) return 1;
    return a.name.localeCompare(b.name);
  });
}

export function buildClassResultsSummary(
  state: PortalState,
  classItem: SchoolClass,
  filters: FilterState,
  lang: Lang = 'en'
): ClassResultsSummaryData {
  const classStudents = studentsOfClass(state, classItem.id);
  const studentIds = new Set(classStudents.map((s) => s.id));
  const subjects = orderedSubjectsForSummary(state.data.subjects);

  const periodMarks = state.data.marks.filter(
    (m) =>
      m.term === filters.term &&
      m.year === filters.year &&
      m.examType === filters.examType &&
      studentIds.has(m.studentId)
  );

  const rows: SubjectSummaryRowData[] = subjects.map((sub) => {
    const scale = subjectScale(state, sub.id);
    const subMarks = periodMarks.filter((m) => m.subjectId === sub.id);
    const grades: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 0, 9: 0 };
    let passed = 0;
    let failed = 0;
    const scores: number[] = [];

    for (const m of subMarks) {
      const sc = Number(m.score);
      if (Number.isNaN(sc)) continue;
      scores.push(sc);
      const band = bandFor(state, sc, sub.id);
      const g = Math.max(1, Math.min(9, Number(band?.grade || 9)));
      grades[g] = (grades[g] || 0) + 1;
      if (sc >= scale.passMark) passed++;
      else failed++;
    }

    const totals = scores.length;
    const { shortCode, compactCode } = shortSubjectCodes(sub);
    return {
      subjectId: sub.id,
      subjectName: sub.name.toUpperCase(),
      shortCode,
      compactCode,
      grades,
      totals,
      passed,
      failed,
      percentage: totals > 0 ? Math.round((passed / totals) * 100) : null,
      d12: (grades[1] || 0) + (grades[2] || 0),
      c34: (grades[3] || 0) + (grades[4] || 0),
      c56: (grades[5] || 0) + (grades[6] || 0),
      p78: (grades[7] || 0) + (grades[8] || 0),
      f9: grades[9] || 0,
      disSc: (grades[1] || 0) + (grades[2] || 0) + (grades[3] || 0) + (grades[4] || 0),
      avg: totals > 0 ? round1(avg(scores)) : 0,
      high: totals > 0 ? Math.max(...scores) : null,
      low: totals > 0 ? Math.min(...scores) : null,
    };
  });

  const summaries = classStudents.map((st) =>
    computeSummary(state, st, { term: filters.term, year: filters.year, examType: filters.examType }, lang)
  );
  const satSummaries = summaries.filter((s) => s.sat > 0);
  const qualifiedCount = satSummaries.filter((s) => s.qualified).length;
  const failCount = satSummaries.length - qualifiedCount;

  let b6_10 = 0;
  let b11_15 = 0;
  let b16_20 = 0;
  let b21_25 = 0;
  let b26_30 = 0;
  let b31_36 = 0;

  for (const s of satSummaries) {
    if (!s.qualified || s.points === null) continue;
    const p = s.points;
    if (p >= 6 && p <= 10) b6_10++;
    else if (p >= 11 && p <= 15) b11_15++;
    else if (p >= 16 && p <= 20) b16_20++;
    else if (p >= 21 && p <= 25) b21_25++;
    else if (p >= 26 && p <= 30) b26_30++;
    else if (p >= 31 && p <= 36) b31_36++;
  }

  const schoolName =
    state.school.name && state.school.name !== 'Your School Name'
      ? state.school.name
      : 'MARANATHA GIRLS ACADEMY';

  return {
    classItem,
    schoolName: schoolName.toUpperCase(),
    year: filters.year,
    term: filters.term,
    examType: filters.examType,
    examName: state.school.settings.examName || `${filters.term} ${filters.examType}`,
    rows,
    candidature: {
      pass: qualifiedCount,
      fail: failCount,
      total: satSummaries.length,
      enrolled: classStudents.length,
    },
    aggregates: {
      b6_10,
      b11_15,
      b16_20,
      b21_25,
      b26_30,
      b31_36,
      total: b6_10 + b11_15 + b16_20 + b21_25 + b26_30 + b31_36,
    },
  };
}

export function classSummaryPdfFileName(className: string, term: string, year: string, examType: string): string {
  const safeCls = String(className || 'Class')
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const safeTerm = String(term || 'Term').replace(/[^a-zA-Z0-9]+/g, '_');
  const safeYear = String(year || '').replace(/[^a-zA-Z0-9]+/g, '-');
  const safeExam = String(examType || '').replace(/[^a-zA-Z0-9]+/g, '_');
  return `${safeCls}_${safeTerm}_${safeExam}_${safeYear}_Subject_Summary.pdf`.replace(/__+/g, '_');
}

export function buildClassSummaryPdfArrayBuffer(summary: ClassResultsSummaryData): ArrayBuffer {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageW = 297;
  const pageH = 210;
  const mL = 12;
  const mR = 12;
  const usableW = pageW - mL - mR; // 273mm

  // Olive-green school title banner matching the reference sheet
  doc.setFillColor(141, 174, 89); // #8dae59
  doc.setDrawColor(25, 25, 25);
  doc.setLineWidth(0.35);
  doc.rect(mL, 10, usableW, 8, 'FD');
  doc.rect(mL, 18, usableW, 8.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 15, 15);
  doc.setFontSize(11.5);
  const schoolTextW = doc.getTextWidth(summary.schoolName);
  doc.text(summary.schoolName, pageW / 2, 15.5, { align: 'center' });
  doc.setLineWidth(0.3);
  doc.line(pageW / 2 - schoolTextW / 2, 16.2, pageW / 2 + schoolTextW / 2, 16.2);

  const subTitle = `${summary.year} ${summary.classItem.name.toUpperCase()} ${summary.term.toUpperCase()} (${summary.examType.toUpperCase()}) EXAMINATION RESULTS SUMMARY`;
  doc.setFontSize(10.5);
  const subTextW = doc.getTextWidth(subTitle);
  doc.text(subTitle, pageW / 2, 23.8, { align: 'center' });
  doc.line(pageW / 2 - subTextW / 2, 24.5, pageW / 2 + subTextW / 2, 24.5);

  // Main grade distribution table
  const colWidths = [46, 13, 13, 13, 13, 13, 13, 13, 13, 13, 21, 21, 21, 47]; // sums to 273mm
  const colX: number[] = [];
  let cx = mL;
  for (const w of colWidths) {
    colX.push(cx);
    cx += w;
  }

  let y = 26.5;
  const grpH = 5.5;
  const hdrH = 5.5;
  doc.setLineWidth(0.28);
  doc.setDrawColor(30, 30, 30);

  // Group header row
  doc.setFillColor(248, 250, 246);
  doc.rect(mL, y, usableW, grpH, 'FD');
  // Vertical dividers for group headers:
  // 0: SUBJECT, 1..2: DISTINCTIONS, 3..6: CREDITS, 7..8: PASS, 9: FAIL, 10..13: blank
  const drawCell = (x: number, yy: number, w: number, h: number, label: string, align: 'left' | 'center' | 'right' = 'center', bold = true, fs = 7.5) => {
    doc.rect(x, yy, w, h, 'S');
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(fs);
    doc.setTextColor(15, 15, 15);
    const tx = align === 'left' ? x + 1.8 : align === 'right' ? x + w - 1.8 : x + w / 2;
    doc.text(label, tx, yy + h / 2 + fs * 0.12, { align });
  };

  drawCell(colX[0], y, colWidths[0], grpH, '', 'center', true, 7.5);
  drawCell(colX[1], y, colWidths[1] + colWidths[2], grpH, 'DISTINCTIONS', 'center', true, 7.5);
  drawCell(colX[3], y, colWidths[3] + colWidths[4] + colWidths[5] + colWidths[6], grpH, 'CREDITS', 'center', true, 7.5);
  drawCell(colX[7], y, colWidths[7] + colWidths[8], grpH, 'PASS', 'center', true, 7.5);
  drawCell(colX[9], y, colWidths[9], grpH, 'FAIL', 'center', true, 7.5);
  drawCell(colX[10], y, colWidths[10] + colWidths[11] + colWidths[12] + colWidths[13], grpH, '', 'center', true, 7.5);
  y += grpH;

  // Sub-column header row
  const subHeaders = ['SUBJECT', "1's", "2's", "3's", "4's", "5's", "6's", "7's", "8's", "9's", 'TOTALS', 'PASSED', 'FAILED', 'PERCENTAGE'];
  doc.setFillColor(241, 245, 249);
  doc.rect(mL, y, usableW, hdrH, 'FD');
  subHeaders.forEach((lbl, idx) => {
    drawCell(colX[idx], y, colWidths[idx], hdrH, lbl, idx === 0 ? 'left' : 'center', true, 7.5);
  });
  y += hdrH;

  // Determine compact row height so main table + bottom panels fit cleanly on 1 A4 Landscape page
  const maxMainRows = Math.max(summary.rows.length, 1);
  const bottomReserve = 78;
  const availMainH = pageH - y - bottomReserve - 8;
  const rowH = Math.max(4.4, Math.min(5.6, availMainH / maxMainRows));
  const rowFs = rowH < 4.9 ? 6.8 : 7.3;

  summary.rows.forEach((r, idx) => {
    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(mL, y, usableW, rowH, 'F');
    }
    const vals = [
      r.subjectName,
      String(r.grades[1] || 0),
      String(r.grades[2] || 0),
      String(r.grades[3] || 0),
      String(r.grades[4] || 0),
      String(r.grades[5] || 0),
      String(r.grades[6] || 0),
      String(r.grades[7] || 0),
      String(r.grades[8] || 0),
      String(r.grades[9] || 0),
      String(r.totals),
      String(r.passed),
      String(r.failed),
      r.percentage !== null ? `${r.percentage}%` : '0%',
    ];
    vals.forEach((val, ci) => {
      drawCell(colX[ci], y, colWidths[ci], rowH, val, ci === 0 ? 'left' : 'center', ci === 0 || ci >= 10, rowFs);
    });
    y += rowH;
  });

  // Bottom 4-panel section
  const botTop = y + 4.5;
  const pRowH = Math.max(3.9, Math.min(4.7, (pageH - botTop - 12) / (maxMainRows + 1)));
  const pFs = pRowH < 4.3 ? 6.4 : 7.0;

  // Panel 1: SUB | 1s & 2s | 3s & 4s | 5s & 6s | 7s & 8s | 9s
  const p1X = mL;
  const p1Cols = [18, 17, 17, 17, 17, 13]; // total 99mm
  const p1Headers = ['SUB', '1s & 2s', '3s & 4s', '5s & 6s', '7s & 8s', '9s'];
  let py = botTop;
  let px = p1X;
  p1Headers.forEach((h, i) => {
    doc.setFillColor(241, 245, 249);
    doc.rect(px, py, p1Cols[i], pRowH, 'FD');
    drawCell(px, py, p1Cols[i], pRowH, h, i === 0 ? 'left' : 'center', true, pFs);
    px += p1Cols[i];
  });
  py += pRowH;
  summary.rows.forEach((r) => {
    px = p1X;
    const cells = [r.shortCode, String(r.d12), String(r.c34), String(r.c56), String(r.p78), String(r.f9)];
    cells.forEach((v, i) => {
      drawCell(px, py, p1Cols[i], pRowH, v, i === 0 ? 'left' : 'right', i === 0, pFs);
      px += p1Cols[i];
    });
    py += pRowH;
  });

  // Panel 2: SUB | DIS + S.C.
  const p2X = p1X + 99 + 10; // 10mm gap
  const p2Cols = [18, 22]; // 40mm
  py = botTop;
  doc.setFillColor(241, 245, 249);
  doc.rect(p2X, py, p2Cols[0] + p2Cols[1], pRowH, 'FD');
  drawCell(p2X, py, p2Cols[0], pRowH, 'SUB', 'left', true, pFs);
  drawCell(p2X + p2Cols[0], py, p2Cols[1], pRowH, 'DIS + S.C.', 'center', true, pFs);
  py += pRowH;
  summary.rows.forEach((r) => {
    drawCell(p2X, py, p2Cols[0], pRowH, r.compactCode, 'left', true, pFs);
    drawCell(p2X + p2Cols[0], py, p2Cols[1], pRowH, String(r.disSc), 'center', false, pFs);
    py += pRowH;
  });

  // Panel 3 (Right-Top): CANDIDATURE
  const p3X = p2X + 40 + 16;
  const p3W = pageW - mR - p3X; // ~108mm
  const p3LeftW = p3W * 0.52;
  const p3RightW = p3W - p3LeftW;
  const boxRowH = 5.4;
  let ry = botTop;

  doc.setFillColor(241, 245, 249);
  doc.rect(p3X, ry, p3W, boxRowH, 'FD');
  drawCell(p3X, ry, p3W, boxRowH, 'CANDIDATURE', 'center', true, 8);
  ry += boxRowH;

  [
    ['PASS', String(summary.candidature.pass)],
    ['FAIL', String(summary.candidature.fail)],
    ['TOTAL', String(summary.candidature.total)],
  ].forEach(([k, v], idx) => {
    drawCell(p3X, ry, p3LeftW, boxRowH, k, 'center', true, 7.6);
    drawCell(p3X + p3LeftW, ry, p3RightW, boxRowH, v, 'center', idx === 2, 7.6);
    ry += boxRowH;
  });

  // Panel 4 (Right-Bottom): QUICK ANALYSIS
  ry += 7;
  doc.setFillColor(241, 245, 249);
  doc.rect(p3X, ry, p3W, boxRowH, 'FD');
  drawCell(p3X, ry, p3W, boxRowH, 'QUICK ANALYSIS', 'center', true, 8);
  ry += boxRowH;

  doc.setFillColor(248, 250, 252);
  doc.rect(p3X, ry, p3W, boxRowH, 'FD');
  drawCell(p3X, ry, p3LeftW, boxRowH, 'AGGREGATES', 'center', true, 7.5);
  drawCell(p3X + p3LeftW, ry, p3RightW, boxRowH, 'NUMBER', 'center', true, 7.5);
  ry += boxRowH;

  [
    ['6 to 10', String(summary.aggregates.b6_10)],
    ['11 to 15', String(summary.aggregates.b11_15)],
    ['16 to 20', String(summary.aggregates.b16_20)],
    ['21 to 25', String(summary.aggregates.b21_25)],
    ['26 to 30', String(summary.aggregates.b26_30)],
    ['31 to 36', String(summary.aggregates.b31_36)],
    ['TOTAL', String(summary.aggregates.total)],
  ].forEach(([k, v], idx, arr) => {
    const isTot = idx === arr.length - 1;
    drawCell(p3X, ry, p3LeftW, boxRowH, k, 'center', true, 7.4);
    drawCell(p3X + p3LeftW, ry, p3RightW, boxRowH, v, 'center', isTot, 7.4);
    ry += boxRowH;
  });

  return doc.output('arraybuffer');
}
