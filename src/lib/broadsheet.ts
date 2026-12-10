import type { Student, Subject } from '../types';
import { parseTable } from './grading';

export interface BroadsheetColumnSpec {
  code: string;
  defaultName: string;
  aliases: string[];
}

// Exact column arrangement from school results broadsheet PDF
export const BROADSHEET_COLUMNS: BroadsheetColumnSpec[] = [
  { code: 'AGRI', defaultName: 'Agriculture', aliases: ['agri', 'agr', 'agriculture'] },
  { code: 'BIO', defaultName: 'Biology', aliases: ['bio', 'biology'] },
  { code: 'B/K', defaultName: 'Bible Knowledge', aliases: ['bk', 'bib', 'bibleknowledge', 'bible'] },
  { code: 'BUS', defaultName: 'Business Studies', aliases: ['bus', 'bs', 'business', 'businessstudies'] },
  { code: 'CHICH', defaultName: 'Chichewa', aliases: ['chich', 'chi', 'chichewa'] },
  { code: 'CHEM', defaultName: 'Chemistry', aliases: ['chem', 'che', 'chemistry'] },
  { code: 'COMP', defaultName: 'Computer Studies', aliases: ['comp', 'com', 'cs', 'computer', 'computerstudies'] },
  { code: 'ENG', defaultName: 'English', aliases: ['eng', 'english'] },
  { code: 'GEO', defaultName: 'Geography', aliases: ['geo', 'geog', 'geography'] },
  { code: 'HIS', defaultName: 'History', aliases: ['his', 'hist', 'history'] },
  { code: 'FRE', defaultName: 'French', aliases: ['fre', 'french'] },
  { code: 'MAT', defaultName: 'Mathematics', aliases: ['mat', 'math', 'maths', 'mathematics'] },
  {
    code: 'MAD',
    defaultName: 'Additional Mathematics',
    aliases: ['mad', 'add', 'addmath', 'addmaths', 'additionalmath', 'additionalmathematics'],
  },
  { code: 'PHY', defaultName: 'Physics', aliases: ['phy', 'phys', 'physics'] },
  { code: 'RME', defaultName: 'RME', aliases: ['rme', 're', 'religiousandmoraleducation', 'religiousmoral'] },
];

export interface ResolvedBroadsheetColumn {
  code: string;
  label: string;
  subject: Subject | null;
}

export function normHeaderToken(val: string): string {
  return String(val || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function normPersonName(val: string): string {
  return String(val || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function sortedNameTokens(val: string): string {
  return normPersonName(val)
    .split(' ')
    .filter(Boolean)
    .sort()
    .join(' ');
}

export function matchSubjectByHeader(headerText: string, subjects: Subject[]): Subject | null {
  const token = normHeaderToken(headerText);
  if (!token) return null;

  // 1) Check canonical broadsheet aliases first
  const spec = BROADSHEET_COLUMNS.find(
    (col) => normHeaderToken(col.code) === token || col.aliases.includes(token)
  );
  if (spec) {
    const bySpec = subjects.find((s) => {
      const sName = normHeaderToken(s.name);
      const sCode = normHeaderToken(s.code);
      return (
        spec.aliases.includes(sName) ||
        spec.aliases.includes(sCode) ||
        sName === normHeaderToken(spec.defaultName)
      );
    });
    if (bySpec) return bySpec;
  }

  // 2) Direct match against school subjects by code or name
  return (
    subjects.find((s) => normHeaderToken(s.code) === token || normHeaderToken(s.name) === token) ||
    subjects.find((s) => normHeaderToken(s.name).startsWith(token) && token.length >= 3) ||
    null
  );
}

export function resolveBroadsheetColumns(subjects: Subject[]): ResolvedBroadsheetColumn[] {
  const matchedIds = new Set<string>();
  const cols: ResolvedBroadsheetColumn[] = BROADSHEET_COLUMNS.map((spec) => {
    const sub = matchSubjectByHeader(spec.code, subjects);
    if (sub) matchedIds.add(sub.id);
    return {
      code: spec.code,
      label: spec.defaultName,
      subject: sub,
    };
  });

  // Append any extra custom subjects created by the school after the 15 standard columns
  for (const sub of subjects) {
    if (!matchedIds.has(sub.id)) {
      cols.push({
        code: (sub.code || sub.name.slice(0, 4)).toUpperCase(),
        label: sub.name,
        subject: sub,
      });
    }
  }
  return cols;
}

export function broadsheetCodeForSubject(sub: Subject): string {
  const sName = normHeaderToken(sub.name);
  const sCode = normHeaderToken(sub.code);
  const spec = BROADSHEET_COLUMNS.find(
    (c) => c.aliases.includes(sName) || c.aliases.includes(sCode) || normHeaderToken(c.defaultName) === sName
  );
  return spec ? spec.code : (sub.code || sub.name.slice(0, 4)).toUpperCase();
}

export interface ParsedBroadsheetRow {
  student: Student;
  sourceName: string;
  entries: Array<{ subjectId: string; code: string; score: number }>;
}

export interface UnmatchedBroadsheetRow {
  rawName: string;
  entries: Array<{ subjectId: string; code: string; score: number }>;
}

export interface BroadsheetParseResult {
  hasHeader: boolean;
  mappedColumns: Array<{ colIndex: number; headerLabel: string; subject: Subject | null; code: string }>;
  unmappedHeaders: string[];
  matchedRows: ParsedBroadsheetRow[];
  unmatchedRows: UnmatchedBroadsheetRow[];
  invalidCells: string[];
  totalMarks: number;
}

const SKIP_SCORE_TOKENS = new Set(['', '-', '--', '—', 'ab', 'abs', 'absent', 'na', 'n/a', 'nil', 'x']);
const STUDENT_NAME_HEADERS = new Set([
  'nameofstudent',
  'studentname',
  'fullname',
  'student',
  'name',
  'names',
  'learner',
  'learnername',
]);
const SUMMARY_HEADERS = new Set(['total', 'tot', 'avg', 'average', 'pos', 'position', 'points', 'pts', 'rank', 'award', 'remark', 'remarks']);

export function parseBroadsheetText(
  text: string,
  classStudents: Student[],
  subjects: Subject[]
): BroadsheetParseResult {
  const raw = parseTable(text);
  const baseCols = resolveBroadsheetColumns(subjects);
  if (!raw.length) {
    return {
      hasHeader: false,
      mappedColumns: [],
      unmappedHeaders: [],
      matchedRows: [],
      unmatchedRows: [],
      invalidCells: [],
      totalMarks: 0,
    };
  }

  const firstRow = raw[0];
  const firstTokens = firstRow.map(normHeaderToken);
  const subjectHitsInFirst = firstRow.slice(1).filter((cell) => Boolean(matchSubjectByHeader(cell, subjects))).length;
  const hasHeader =
    STUDENT_NAME_HEADERS.has(firstTokens[0]) ||
    subjectHitsInFirst >= 2 ||
    (firstTokens[0] === '' && subjectHitsInFirst >= 1);

  let nameColIdx = 0;
  let idColIdx = -1;
  const mappedColumns: Array<{ colIndex: number; headerLabel: string; subject: Subject | null; code: string }> = [];
  const unmappedHeaders: string[] = [];

  if (hasHeader) {
    const detectedNameIdx = firstTokens.findIndex((t) => STUDENT_NAME_HEADERS.has(t));
    if (detectedNameIdx !== -1) nameColIdx = detectedNameIdx;
    idColIdx = firstTokens.findIndex(
      (t, i) => i !== nameColIdx && ['examno', 'examnumber', 'admno', 'admissionno', 'adm'].includes(t)
    );

    firstRow.forEach((cell, idx) => {
      if (idx === nameColIdx || idx === idColIdx) return;
      const token = normHeaderToken(cell);
      if (!token || SUMMARY_HEADERS.has(token)) return;
      const sub = matchSubjectByHeader(cell, subjects);
      if (sub) {
        mappedColumns.push({
          colIndex: idx,
          headerLabel: cell.trim(),
          subject: sub,
          code: broadsheetCodeForSubject(sub),
        });
      } else {
        unmappedHeaders.push(cell.trim());
      }
    });
  } else {
    // Positional mapping matching the exact PDF column arrangement (Col 0 = Name, Col 1..N = AGRI..RME)
    const maxCols = Math.max(...raw.map((r) => r.length));
    for (let idx = 1; idx < maxCols && idx - 1 < baseCols.length; idx++) {
      const spec = baseCols[idx - 1];
      mappedColumns.push({
        colIndex: idx,
        headerLabel: spec.code,
        subject: spec.subject,
        code: spec.code,
      });
    }
  }

  const startRow = hasHeader ? 1 : 0;
  const matchedMap = new Map<string, ParsedBroadsheetRow>();
  const unmatchedRows: UnmatchedBroadsheetRow[] = [];
  const invalidCells: string[] = [];
  let totalMarks = 0;

  for (let r = startRow; r < raw.length; r++) {
    const cells = raw[r];
    const rawName = String(cells[nameColIdx] || '').trim();
    const rawAltId = idColIdx >= 0 ? String(cells[idColIdx] || '').trim() : '';
    const lookupKey = rawName || rawAltId;
    if (!lookupKey) continue;

    // Ignore repeated page headers inside pasted spreadsheets
    const keyToken = normHeaderToken(lookupKey);
    if (STUDENT_NAME_HEADERS.has(keyToken)) continue;

    const entries: Array<{ subjectId: string; code: string; score: number }> = [];
    for (const col of mappedColumns) {
      if (!col.subject) continue;
      const rawCell = String(cells[col.colIndex] ?? '').trim();
      if (SKIP_SCORE_TOKENS.has(rawCell.toLowerCase())) continue;
      const num = Number(rawCell);
      if (Number.isNaN(num) || num < 0 || num > 100) {
        invalidCells.push(`${lookupKey} (${col.code}: "${rawCell}")`);
        continue;
      }
      entries.push({
        subjectId: col.subject.id,
        code: col.code,
        score: Math.round(num),
      });
    }

    const nameNorm = normPersonName(rawName);
    const sortedNorm = sortedNameTokens(rawName);
    const idLower = (rawAltId || rawName).toLowerCase().trim();

    const student =
      classStudents.find(
        (s) =>
          (idLower && (s.examNo.toLowerCase() === idLower || s.admNo.toLowerCase() === idLower)) ||
          (nameNorm && normPersonName(s.name) === nameNorm)
      ) ||
      classStudents.find((s) => sortedNorm && sortedNameTokens(s.name) === sortedNorm);

    if (student) {
      const existing = matchedMap.get(student.id);
      if (existing) {
        entries.forEach((e) => {
          const prevIdx = existing.entries.findIndex((x) => x.subjectId === e.subjectId);
          if (prevIdx >= 0) existing.entries[prevIdx] = e;
          else existing.entries.push(e);
        });
      } else {
        matchedMap.set(student.id, {
          student,
          sourceName: lookupKey,
          entries,
        });
      }
      totalMarks += entries.length;
    } else if (rawName) {
      unmatchedRows.push({ rawName, entries });
    }
  }

  return {
    hasHeader,
    mappedColumns,
    unmappedHeaders,
    matchedRows: Array.from(matchedMap.values()),
    unmatchedRows,
    invalidCells,
    totalMarks,
  };
}
