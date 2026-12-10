import type {
  FilterState,
  GradeBand,
  Lang,
  PortalState,
  SchoolClass,
  Student,
  Subject,
} from '../types';

export const EXAM_TYPES = ['CAT', 'Mid-Term', 'End of Term', 'Mock', 'Final Exam'];
export const TERMS = ['Term 1', 'Term 2', 'Term 3'];

export const DEFAULT_GRADING: GradeBand[] = [
  { grade: 1, min: 80, max: 100, points: 1, label: 'Excellent' },
  { grade: 2, min: 75, max: 79, points: 2, label: 'Very good' },
  { grade: 3, min: 70, max: 74, points: 3, label: 'Very good' },
  { grade: 4, min: 60, max: 69, points: 4, label: 'Good' },
  { grade: 5, min: 50, max: 59, points: 5, label: 'Satisfactory' },
  { grade: 6, min: 45, max: 49, points: 6, label: 'Fair' },
  { grade: 7, min: 40, max: 44, points: 7, label: 'Pass' },
  { grade: 8, min: 35, max: 39, points: 8, label: 'Weak' },
  { grade: 9, min: 0, max: 34, points: 9, label: 'Fail' },
];

export function initials(name?: string): string {
  return String(name || '?')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0] || '')
    .join('')
    .toUpperCase();
}

export function avg(arr: number[]): number {
  const valid = arr.filter((n) => typeof n === 'number' && !Number.isNaN(n));
  return valid.length ? valid.reduce((a, b) => a + b, 0) / valid.length : 0;
}

export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function fmtDate(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function fmtDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function subjectScale(state: PortalState, subjectId?: string) {
  const s: Subject | undefined = subjectId
    ? state.data.subjects.find((x) => x.id === subjectId)
    : undefined;
  const schoolGrading = state.school.settings.grading || DEFAULT_GRADING;
  return {
    custom: Boolean(s && (s.grading || s.passMark != null)),
    bands: (s && s.grading) || schoolGrading,
    passMark: Number(s && s.passMark != null ? s.passMark : state.school.settings.passMark || 40),
  };
}

export function scaleError(bands: GradeBand[]): string {
  if (bands.some((b) => !(b.points >= 1 && b.points <= 9))) {
    return 'Each grade must be from 1 to 9.';
  }
  for (let n = 0; n <= 100; n++) {
    const hits = bands.filter((b) => n >= b.min && n <= b.max).length;
    if (hits !== 1) return `Mark ${n}${hits ? ' falls in two bands.' : ' has no band.'}`;
  }
  return '';
}

export function bandFor(state: PortalState, score: number | string | null | undefined, subjectId?: string): GradeBand | null {
  if (score === '' || score === null || score === undefined) return null;
  const s = Math.round(Number(score));
  if (Number.isNaN(s)) return null;
  return subjectScale(state, subjectId).bands.find((b) => s >= b.min && s <= b.max) || null;
}

export function gradeColor(points: number | null | undefined): string {
  if (points == null) return '#98a6bd';
  const p = Number(points);
  if (p <= 2) return '#0f7a3d';
  if (p === 3) return '#23944e';
  if (p === 4) return '#2F6FDB';
  if (p === 5 || p === 6) return '#d98324';
  if (p === 7) return '#b8860b';
  return '#b42332';
}

export function pillClass(points: number | null | undefined): string {
  if (points == null) return 'g5';
  const p = Number(points);
  return p <= 2 ? 'g1' : p === 3 ? 'g2' : p === 4 ? 'g3' : p <= 7 ? 'g4' : 'g5';
}

export function subjectTeacher(state: PortalState, subjectId: string, classId?: string): string {
  const a = state.data.assignments.find(
    (x) => x.subjectId === subjectId && (!classId || x.classId === classId)
  );
  if (a) {
    const t = state.data.teachers.find((x) => x.id === a.teacherId);
    if (t) return t.name;
  }
  const c = state.data.classes.find((x) => x.id === classId);
  if (c && c.teacherId) {
    const t = state.data.teachers.find((x) => x.id === c.teacherId);
    if (t) return `${t.name} (Class)`;
  }
  return '—';
}

export interface SummaryRow {
  subjectId: string;
  subject: string;
  score: number;
  band: GradeBand | null;
  points: number | null;
  passed: boolean;
  teacher: string;
  counted: boolean;
}

export interface StudentSummary {
  student: Student;
  term: string;
  year: string;
  examType: string;
  rows: SummaryRow[];
  english: SummaryRow | null;
  englishOk: boolean;
  passedCount: number;
  points: number | null;
  average: number;
  allAverage: number;
  best: SummaryRow[];
  totalMarks: number;
  sat: number;
  certificate: string;
  status: string;
  qualified: boolean;
  reason: string;
  passMark: number;
  level: number;
}

export function computeSummary(
  state: PortalState,
  student: Student,
  opts: Partial<FilterState> = {},
  lang: Lang = 'en'
): StudentSummary {
  const st = state.school.settings;
  const term = opts.term || st.term;
  const year = opts.year || st.academicYear;
  const examType = opts.examType || st.examType;
  const passMark = Number(st.passMark || 40);
  const minPasses = Number(st.minPasses || 6);
  const cls: SchoolClass | undefined = state.data.classes.find((c) => c.id === student.classId);
  const level = Number(cls ? cls.level : 1);

  const marks = state.data.marks.filter(
    (m) =>
      String(m.studentId) === String(student.id) &&
      m.term === term &&
      m.year === year &&
      (!examType || m.examType === examType)
  );

  const bySubject: Record<string, (typeof marks)[number]> = {};
  marks.forEach((m) => {
    const sc = Number(m.score);
    if (Number.isNaN(sc)) return;
    const sub = state.data.subjects.find((s) => s.id === m.subjectId);
    if (!sub) return;
    if (!bySubject[m.subjectId] || sc > Number(bySubject[m.subjectId].score)) {
      bySubject[m.subjectId] = m;
    }
  });

  const rows: SummaryRow[] = Object.keys(bySubject)
    .map((sid) => {
      const m = bySubject[sid];
      const sub = state.data.subjects.find((s) => s.id === sid)!;
      const score = Number(m.score);
      const band = bandFor(state, score, sid);
      const points = band ? Number(band.points ?? band.grade) : null;
      return {
        subjectId: sid,
        subject: sub.name,
        score,
        band,
        points,
        passed: score >= subjectScale(state, sid).passMark,
        teacher: subjectTeacher(state, sid, student.classId),
        counted: false,
      };
    })
    .sort((a, b) => a.subject.localeCompare(b.subject));

  const english = rows.find((r) => /english/i.test(r.subject)) || null;
  const passedRows = rows
    .filter((r) => r.passed)
    .sort((a, b) => ((a.points ?? 99) - (b.points ?? 99)) || b.score - a.score);
  const best = passedRows.slice(0, minPasses);
  best.forEach((b) => {
    const found = rows.find((x) => x.subjectId === b.subjectId);
    if (found) found.counted = true;
  });

  const passedCount = passedRows.length;
  const canPoint = passedCount >= minPasses;
  const points = canPoint ? best.reduce((s, r) => s + Number(r.points || 0), 0) : null;
  const average = best.length
    ? round1(avg(best.map((r) => r.score)))
    : rows.length
      ? round1(avg(rows.map((r) => r.score)))
      : 0;
  const allAverage = rows.length ? round1(avg(rows.map((r) => r.score))) : 0;
  const englishOk = Boolean(english && english.passed);
  const certificate = level <= 2 ? 'JCE' : 'MSCE';
  const pointsCap = Number(st.pointsCap || 40);

  let status: string;
  let reason: string;
  let qualified: boolean;

  if (englishOk && canPoint && points !== null && points <= pointsCap) {
    qualified = true;
    status = certificate;
    reason =
      lang === 'ny'
        ? `Akukwaniritsa zofunikira za ${certificate}.`
        : `Meets ${certificate} requirements.`;
  } else {
    qualified = false;
    const why: string[] = [];
    if (!english) why.push(lang === 'ny' ? 'Chingerezi sanalembetse' : 'English was not sat');
    else if (!englishOk) why.push(lang === 'ny' ? 'Walephera Chingerezi' : 'Failed English Language');
    if (passedCount < minPasses) {
      why.push(
        lang === 'ny'
          ? `Wapambana maphunziro osakwana asanu ndi limodzi (${passedCount})`
          : `Passed fewer than six subjects (${passedCount})`
      );
    }
    if (points !== null && points > pointsCap) {
      why.push(lang === 'ny' ? `Pointi zonse zapitirira ${pointsCap}` : `Total points above ${pointsCap}`);
    }
    status = points !== null && points > pointsCap && level <= 2 ? 'FAILED' : 'STATEMENT';
    reason = why.length
      ? why.join(' · ')
      : lang === 'ny'
        ? 'Sakwaniritsa zofunikira zosachepera za satifiketi'
        : 'Did not meet minimum certificate requirements';
  }

  return {
    student,
    term,
    year,
    examType,
    rows,
    english,
    englishOk,
    passedCount,
    points,
    average,
    allAverage,
    best,
    totalMarks: rows.reduce((s, r) => s + r.score, 0),
    sat: rows.length,
    certificate,
    status,
    qualified,
    reason,
    passMark,
    level,
  };
}

export function studentsOfClass(state: PortalState, classId: string, includeArchived = false): Student[] {
  return state.data.students
    .filter((s) => s.classId === classId && (includeArchived || s.status !== 'archived'))
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));
}

export function computeRanking(
  state: PortalState,
  classId: string,
  opts: Partial<FilterState> = {},
  lang: Lang = 'en'
) {
  const students = studentsOfClass(state, classId);
  const list = students.map((s) => ({
    student: s,
    sum: computeSummary(state, s, opts, lang),
    position: 0,
    of: 0,
  }));
  list.sort((a, b) => {
    const pa = a.sum.points;
    const pb = b.sum.points;
    if (pa === null && pb === null) {
      return b.sum.allAverage - a.sum.allAverage || a.student.name.localeCompare(b.student.name);
    }
    if (pa === null) return 1;
    if (pb === null) return -1;
    return pa - pb || b.sum.allAverage - a.sum.allAverage || a.student.name.localeCompare(b.student.name);
  });
  list.forEach((x, i) => {
    x.position = i + 1;
    x.of = list.length;
  });
  return list;
}

export function positionOf(
  state: PortalState,
  studentId: string,
  opts: Partial<FilterState> = {},
  lang: Lang = 'en'
) {
  const st = state.data.students.find((s) => s.id === studentId);
  if (!st) return null;
  const list = computeRanking(state, st.classId, opts, lang);
  const found = list.find((x) => x.student.id === studentId);
  return found ? { position: found.position, of: found.of } : null;
}

export function hashStr(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h * 31 + str.charCodeAt(i)) | 0;
  }
  return h;
}

export function classTeacherRemark(points: number | null | undefined, lang: Lang = 'en'): string {
  if (lang === 'ny') {
    if (points === null || points === undefined) return 'Pitirizani kugwira ntchito mwakhama; chipambano chili pafupi.';
    const q = Number(points);
    if (q < 11) return 'Zabwino kwambiri! Khalani ndi mtima wofuna zochuluka!';
    if (q < 16) return 'Mwachita bwino kwambiri! Pitirizani kugwira ntchito mwakhama ndi kufikira chapamwamba!';
    if (q < 21) return 'Mwayesetsa bwino. Pitirizani kusintha kuti mukwaniritse zotsatira zabwino kwambiri!';
    if (q < 26) return 'Zotsatira zapakati. Mukufunika kudzipereka kwambiri ndi kugwira ntchito mosasinthasintha.';
    if (q < 31) return 'Mukufunika kutenga maphunziro mozama ndi kukulitsa kudzipereka.';
    if (q < 36) return 'Pansi pa zoyembekezeka. Pakufunika kusintha kwakukulu.';
    if (q < 41) return 'Zotsatira sizabwino ndipo zikufuna chisamaliro mwamsanga.';
    return 'Zotsatira zovuta kwambiri. Kuthandizira mwamsanga ndikofunika.';
  }
  if (points === null || points === undefined) return 'Keep working hard; success is within your reach.';
  const p = Number(points);
  if (p < 11) return 'Congratulations! Let the sky be the limit!';
  if (p < 16) return 'Excellent performance! Keep working hard and aim even higher!';
  if (p < 21) return 'Good effort. Continue improving to achieve even better results!';
  if (p < 26) return 'Fair performance. More dedication and consistent effort are needed.';
  if (p < 31) return 'Needs to take studies more seriously and improve commitment.';
  if (p < 36) return 'Below expectations. Significant improvement is required.';
  if (p < 41) return 'Performance is unsatisfactory and requires immediate attention.';
  return 'Critical performance level. Immediate intervention is highly recommended.';
}

export const HEAD_REMARKS: Record<string, string[]> = {
  top: ['An outstanding result. The whole school is proud of you.', 'Excellent work. Keep shining and aim even higher.'],
  good: ['A very good result. Keep up the discipline and focus.', 'Well done. Continue striving for excellence.'],
  fair: ['A fair result. More effort will bring better results.', 'Keep working hard and stay focused on your goals.'],
  low: ['Do not give up. Greater effort will bring better results.', 'Stay positive and keep working towards your goals.'],
  fail: ['Work harder next term. Support is available from your teachers.', 'Regular attendance and effort will improve your results.'],
};

const HEAD_REMARKS_NY: Record<string, string[]> = {
  top: ['Zotsatira zapamwamba. Sukulu yonse ili ndi kunyadira nawe.', 'Mwachita bwino kwambiri. Pitirizani kuwala ndi kufikira chapamwamba.'],
  good: ['Zotsatira zabwino kwambiri. Pitirizani ndi mwambo ndi chidwi.', 'Mwachita bwino. Pitirizani kufuna chapamwamba.'],
  fair: ['Zotsatira zapakati. Kuyesetsa kwambiri kudzabweretsa zotsatira zabwino.', 'Pitirizani kugwira ntchito mwakhama ndi kukhala ndi chidwi pa zolinga zanu.'],
  low: ['Musataye mtima. Kuyesetsa kwakukulu kudzabweretsa zotsatira zabwino.', 'Khalani ndi mtima wabwino ndi kupitiriza kuphunzira.'],
  fail: ['Gwirani ntchito mwakhama themu ikubwerayi. Aphunzitsi anu adzakuthandizani.', 'Kupezeka kwanthawi zonse ndi kuyesetsa kudzasintha zotsatira zanu.'],
};

export function headRemark(sum: StudentSummary, lang: Lang = 'en'): string {
  let key = 'low';
  if (sum.qualified) key = sum.points !== null && sum.points <= 12 ? 'top' : 'good';
  else if (sum.points !== null && sum.points <= 26) key = 'fair';
  else key = 'fail';
  const bank = lang === 'ny' ? HEAD_REMARKS_NY : HEAD_REMARKS;
  const arr = bank[key] || bank.fair;
  return arr[Math.abs(hashStr(sum.student.id + sum.term)) % arr.length];
}

export function allSummaries(state: PortalState, f: FilterState, lang: Lang = 'en') {
  const out: Array<StudentSummary & { position: number; of: number }> = [];
  state.data.classes.forEach((c) => {
    if (f.classId && f.classId !== 'all' && c.id !== f.classId) return;
    computeRanking(state, c.id, f, lang).forEach((r) => {
      out.push({ ...r.sum, position: r.position, of: r.of });
    });
  });
  return out;
}

export function subjectStats(state: PortalState, f: FilterState, lang: Lang = 'en') {
  const map: Record<
    string,
    {
      subjectId: string;
      subject: string;
      sat: number;
      pass: number;
      fail: number;
      total: number;
      high: number | null;
      low: number | null;
      grades: Record<number, number>;
      students: Record<string, boolean>;
    }
  > = {};
  state.data.subjects.forEach((s) => {
    map[s.id] = {
      subjectId: s.id,
      subject: s.name,
      sat: 0,
      pass: 0,
      fail: 0,
      total: 0,
      high: null,
      low: null,
      grades: {},
      students: {},
    };
  });
  const classes = state.data.classes.filter((c) => !f.classId || f.classId === 'all' || c.id === f.classId);
  classes.forEach((c) => {
    studentsOfClass(state, c.id).forEach((st) => {
      const sum = computeSummary(state, st, f, lang);
      sum.rows.forEach((r) => {
        const m = map[r.subjectId];
        if (!m || m.students[st.id]) return;
        m.students[st.id] = true;
        m.sat++;
        m.total += r.score;
        if (r.passed) m.pass++;
        else m.fail++;
        if (m.high === null || r.score > m.high) m.high = r.score;
        if (m.low === null || r.score < m.low) m.low = r.score;
        const g = r.points == null ? 9 : Number(r.points);
        m.grades[g] = (m.grades[g] || 0) + 1;
      });
    });
  });
  return Object.values(map)
    .filter((m) => m.sat > 0)
    .map((m) => ({
      subjectId: m.subjectId,
      subject: m.subject,
      sat: m.sat,
      pass: m.pass,
      fail: m.fail,
      passRate: m.sat ? Math.round((m.pass / m.sat) * 100) : 0,
      avg: m.sat ? round1(m.total / m.sat) : 0,
      high: m.high,
      low: m.low,
      grades: m.grades,
    }))
    .sort((a, b) => b.avg - a.avg);
}

export function classStats(state: PortalState, f: FilterState, lang: Lang = 'en') {
  return state.data.classes.map((c) => {
    const rank = computeRanking(state, c.id, f, lang);
    const sat = rank.filter((r) => r.sum.sat > 0);
    const passed = sat.filter((r) => r.sum.qualified);
    return {
      classId: c.id,
      name: c.name,
      level: c.level,
      students: rank.length,
      sat: sat.length,
      passed: passed.length,
      passRate: sat.length ? Math.round((passed.length / sat.length) * 100) : 0,
      avg: sat.length ? round1(avg(sat.map((r) => r.sum.average))) : 0,
      best: rank[0] || null,
    };
  });
}

export function gradeDistribution(state: PortalState, f: FilterState, lang: Lang = 'en') {
  const dist: Record<number, number> = {};
  (state.school.settings.grading || DEFAULT_GRADING).forEach((b) => {
    dist[b.grade] = 0;
  });
  allSummaries(state, f, lang).forEach((s) =>
    s.rows.forEach((r) => {
      if (r.points != null) dist[r.points] = (dist[r.points] || 0) + 1;
    })
  );
  return dist;
}

export function availableTerms(state: PortalState) {
  const set: Record<string, { year: string; term: string; examType: string }> = {};
  state.data.marks.forEach((m) => {
    set[`${m.year}|${m.term}`] = { year: m.year, term: m.term, examType: m.examType };
  });
  state.data.reportCards.forEach((c) => {
    set[`${c.year}|${c.term}`] = { year: c.year, term: c.term, examType: c.examType };
  });
  const st = state.school.settings;
  set[`${st.academicYear}|${st.term}`] = { year: st.academicYear, term: st.term, examType: st.examType };
  return Object.values(set).sort((a, b) => (a.year + a.term).localeCompare(b.year + b.term));
}

/* ---------------- CSV & file helpers ---------------- */
function splitLine(line: string, d: string): string[] {
  const out: string[] = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (q && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        q = !q;
      }
    } else if (ch === d && !q) {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

export function parseTable(text: string): string[][] {
  const lines = String(text || '')
    .replace(/\r/g, '')
    .split('\n')
    .filter((l) => l.trim() !== '');
  if (!lines.length) return [];
  const first = lines[0];
  let d = '\t';
  if (!first.includes('\t')) {
    d = first.split(';').length > first.split(',').length ? ';' : ',';
  }
  return lines.map((l) => splitLine(l, d).map((c) => c.trim().replace(/^"(.*)"$/, '$1')));
}

export function parseStudentsText(text: string) {
  const raw = parseTable(text);
  if (!raw.length) return { rows: [], hasHeader: false };
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const first = raw[0].map(norm);
  const keyMap: Record<string, string[]> = {
    name: ['name', 'studentname', 'fullname', 'names'],
    admNo: ['admissionno', 'admno', 'admission', 'admissionnumber', 'adm'],
    examNo: ['examno', 'examnumber', 'exam', 'examinationnumber', 'indexno'],
    class: ['class', 'form', 'classstream', 'formclass'],
    gender: ['gender', 'sex'],
    dob: ['dob', 'dateofbirth', 'birthdate'],
    parent: ['parent', 'parentname', 'guardian', 'guardianname', 'parentguardian'],
    phone: ['phone', 'phonenumber', 'contact', 'mobile', 'parentphone'],
    email: ['email', 'emailaddress', 'parentemail'],
  };
  const hasHeader = first.some((c) => keyMap.name.includes(c)) || first.includes('class');
  const idx: Record<string, number> = {};
  if (hasHeader) {
    Object.keys(keyMap).forEach((k) => {
      const i = first.findIndex((c) => keyMap[k].includes(c));
      if (i !== -1) idx[k] = i;
    });
  } else {
    idx.name = 0;
    idx.class = 1;
    idx.admNo = 2;
    idx.examNo = 3;
    idx.gender = 4;
    idx.parent = 5;
    idx.phone = 6;
  }
  const rows = raw
    .slice(hasHeader ? 1 : 0)
    .map((cells) => {
      const nm = cells[idx.name] || '';
      if (!nm) return null;
      return {
        name: String(nm).toUpperCase().trim(),
        class: cells[idx.class] || '',
        admNo: cells[idx.admNo] || '',
        examNo: cells[idx.examNo] || '',
        gender: (cells[idx.gender] || 'F').toUpperCase().slice(0, 1),
        dob: cells[idx.dob] || '',
        parent: cells[idx.parent] || '',
        phone: cells[idx.phone] || '',
        email: cells[idx.email] || '',
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);
  return { rows, hasHeader };
}

export function toCSV(rows: Array<Array<string | number | null | undefined>>): string {
  return rows
    .map((r) =>
      r
        .map((c) => {
          const v = c == null ? '' : String(c);
          return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
        })
        .join(',')
    )
    .join('\r\n');
}

export function downloadFile(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
    a.remove();
  }, 500);
}

export function readImageFile(file: File, max = 320): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!/^image\/(png|jpe?g|webp|gif)$/i.test(file.type)) {
      reject(new Error('Please choose a PNG, JPG or WEBP image.'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('That image could not be opened.'));
      img.onload = () => {
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const cv = document.createElement('canvas');
        cv.width = Math.round(img.width * scale);
        cv.height = Math.round(img.height * scale);
        cv.getContext('2d')?.drawImage(img, 0, 0, cv.width, cv.height);
        resolve(cv.toDataURL('image/jpeg', 0.86));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function readPdfDataUrl(file: File, maxBytes = 1600000): Promise<string> {
  return new Promise((resolve, reject) => {
    if (file.type !== 'application/pdf') {
      reject(new Error('Choose a PDF file.'));
      return;
    }
    if (file.size > maxBytes) {
      reject(new Error('File is too large (max 1.5 MB).'));
      return;
    }
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error('Could not read that file.'));
    r.readAsDataURL(file);
  });
}

export function formatWhatsAppPhone(phone: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('265')) return digits;
  if (digits.startsWith('0') && digits.length === 10) return `265${digits.slice(1)}`;
  if (digits.length === 9 && (digits.startsWith('9') || digits.startsWith('8'))) return `265${digits}`;
  return digits;
}

export function buildStudentWhatsAppMessage(
  state: PortalState,
  student: Student,
  filters: FilterState,
  cardPosition?: { position: number | null; of: number | null },
  remarks?: { teacher?: string; head?: string }
): string {
  const cls = state.data.classes.find((c) => c.id === student.classId);
  const className = cls?.name || 'Class';
  const sum = computeSummary(state, student, filters);
  const posText =
    cardPosition && cardPosition.position != null
      ? `${cardPosition.position}${cardPosition.of ? `/${cardPosition.of}` : ''}`
      : '—';
  const topSubjects = sum.rows
    .slice(0, 10)
    .map((r) => {
      const sub = state.data.subjects.find((s) => s.id === r.subjectId);
      const code = sub?.code || r.subject.slice(0, 3).toUpperCase();
      return `${code} ${r.score}%${r.band?.grade ? ` (${r.band.grade})` : ''}`;
    })
    .join(', ');

  const examLabel = filters.examType || state.school.settings.examType;
  const lines = [
    `🎓 *${state.school.name}*`,
    `📋 *Official Exam Report* (${examLabel}, ${filters.term} ${filters.year})`,
    ``,
    `👤 *Student:* ${student.name}`,
    `🏫 *Class:* ${className} (Adm: ${student.admNo || student.examNo})`,
    `🏆 *Position:* ${posText} | *Points:* ${sum.points ?? '—'} | *Average:* ${sum.average}%`,
    `🎖️ *Award:* ${sum.status}`,
    topSubjects ? `📚 *Subjects:* ${topSubjects}` : '',
    remarks?.teacher ? `💬 *Teacher Remark:* ${remarks.teacher}` : '',
    ``,
    `🔗 View full signed report card on the school portal.`,
  ];

  return lines.filter(Boolean).join('\n');
}

