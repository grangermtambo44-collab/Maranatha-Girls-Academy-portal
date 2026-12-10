import fs from 'node:fs';
import path from 'node:path';
import type { SessionPayload } from './auth';

export interface GradeBand {
  grade: number;
  min: number;
  max: number;
  points: number;
  label: string;
}

export interface Subject {
  id: string;
  name: string;
  code: string;
  grading?: GradeBand[];
  passMark?: number;
}

export interface SchoolClass {
  id: string;
  name: string;
  level: number;
  stream: string;
  teacherId: string;
  subjects: string[];
}

export interface StudentRecord {
  id: string;
  admNo: string;
  examNo: string;
  name: string;
  gender: string;
  dob: string;
  classId: string;
  stream: string;
  parentName: string;
  parentPhone: string;
  parentEmail: string;
  photo: string;
  status: string;
  archived?: boolean;
  credentials: {
    username: string;
    passwordHash: string;
    active: boolean;
  };
  createdAt: string;
}

export interface TeacherRecord {
  id: string;
  name: string;
  subject: string;
  username: string;
  passwordHash: string;
  phone: string;
  photo?: string;
  status: string;
  createdAt: string;
}

export interface ParentRecord {
  id: string;
  name: string;
  studentId: string;
  phone: string;
  username: string;
  passwordHash: string;
  active: boolean;
  createdAt: string;
}

export interface MarkRecord {
  id: string;
  studentId: string;
  subjectId: string;
  classId: string;
  term: string;
  year: string;
  examType: string;
  score: number;
  updatedAt: string;
}

export interface ReportCardRecord {
  id: string;
  studentId: string;
  classId: string;
  term: string;
  year: string;
  examType: string;
  examName: string;
  position: number | null;
  of: number | null;
  points: number | null;
  status: 'draft' | 'published';
  remarks: {
    teacher: string;
    head: string;
    edited?: boolean;
  };
  createdAt: string;
  publishedAt: string | null;
  lastSentToParentsAt?: string | null;
  generatedBy: string;
}

export interface ResultDispatchRecipient {
  studentId: string;
  studentName: string;
  className: string;
  parentName: string;
  parentPhone: string;
  parentEmail: string;
  positionText: string;
  points: number | null;
  average: number;
  award: string;
  message: string;
  channel: 'whatsapp+portal' | 'email+portal' | 'webhook+portal' | 'portal';
  deliveryStatus: 'delivered' | 'portal_only' | 'failed';
  deliveryNote?: string;
  pdfCardId?: string;
  pdfFileName?: string;
}

export interface ResultDispatchRecord {
  id: string;
  at: string;
  by: string;
  term: string;
  year: string;
  examType: string;
  classId: string;
  className: string;
  totalPublished: number;
  whatsappSentCount?: number;
  emailedCount: number;
  webhookCount: number;
  portalNotifiedCount: number;
  missingContactCount: number;
  recipients: ResultDispatchRecipient[];
}

export interface ParentNotificationRecord {
  id: string;
  studentId: string;
  dispatchId: string;
  at: string;
  term: string;
  year: string;
  examType: string;
  title: string;
  message: string;
  by: string;
  pdfCardId?: string;
  pdfFileName?: string;
}

export interface TeacherNotificationRecord {
  id: string;
  teacherId: string;
  teacherName: string;
  classId?: string;
  className?: string;
  subjectId?: string;
  subjectName?: string;
  term: string;
  year: string;
  examType: string;
  title: string;
  message: string;
  by: string;
  createdAt: string;
  dismissed?: boolean;
}

export interface ResourceRecord {
  id: string;
  title: string;
  type: string;
  subjectId: string;
  classId: string;
  year: string;
  term: string;
  filename: string;
  size: number;
  dataUrl: string;
  uploadedAt: string;
}

export interface AuditRecord {
  id: string;
  at: string;
  by: string;
  role: string;
  action: string;
  detail: string;
}

export interface BackupRecord {
  id: string;
  at: string;
  by: string;
  label: string;
  snapshot: string;
}

export interface AssignmentRecord {
  id: string;
  classId: string;
  subjectId: string;
  teacherId: string;
}

export interface SchoolData {
  classes: SchoolClass[];
  subjects: Subject[];
  students: StudentRecord[];
  teachers: TeacherRecord[];
  parents: ParentRecord[];
  marks: MarkRecord[];
  reportCards: ReportCardRecord[];
  resources: ResourceRecord[];
  audit: AuditRecord[];
  backups: BackupRecord[];
  assignments: AssignmentRecord[];
  dispatches?: ResultDispatchRecord[];
  parentNotifications?: ParentNotificationRecord[];
  teacherNotifications?: TeacherNotificationRecord[];
  counters: { adm: number };
}

export interface SchoolSettings {
  academicYear: string;
  term: string;
  examType: string;
  examName: string;
  contactLine: string;
  passMark: number;
  minPasses: number;
  pointsCap: number;
  grading: GradeBand[];
  passwordNeverExpires: boolean;
  showStamp: boolean;
  showSignature: boolean;
  theme: string;
}

export interface SchoolRecord {
  id: string;
  name: string;
  code: string;
  centreNumber: string;
  motto: string;
  address: string;
  district: string;
  email: string;
  phone: string;
  headteacher: string;
  logo: string;
  stamp: string;
  signature: string;
  primary: string;
  secondary: string;
  status: string;
  createdAt: string;
  createdBySchoolId?: string;
  limits: { students: number; teachers: number; storage: number; years: number };
  admin: {
    name: string;
    username: string;
    passwordHash: string;
    email: string;
  };
  settings: SchoolSettings;
}

export interface PortalDb {
  version: number;
  createdAt: string;
  superAdmin: {
    name: string;
    username: string;
    passwordHash: string;
    email: string;
  };
  schools: SchoolRecord[];
  schoolData: Record<string, SchoolData>;
  activeSchoolId: string;
}

export const DEFAULT_SCHOOL_NAME = 'MARANATHA GIRLS ACADEMY';
export const DEFAULT_SCHOOL_LOGO =
  '/assets/aistudio/328116092_907923070401851_3416066785277071652_n_fc49b1da.jpg';

export function formatStudentExamNo(
  rawExamNo: string | number | undefined,
  fallbackNum: number,
  studentName: string
): string {
  const raw = String(rawExamNo ?? '').trim().toUpperCase();
  const nameLetters = String(studentName || '').replace(/[^A-Za-z]/g, '').toUpperCase();
  const nameInitial = nameLetters.charAt(0) || 'X';
  if (!raw) {
    return `${fallbackNum}${nameInitial}`;
  }
  const cleanAlnum = raw.replace(/[^A-Z0-9/-]/g, '');
  if (/[A-Z]/.test(cleanAlnum)) {
    return cleanAlnum;
  }
  const digits = cleanAlnum.replace(/\D/g, '').slice(-5) || String(fallbackNum);
  return `${digits}${nameInitial}`;
}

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

export const DEFAULT_SUBJECTS = [
  'Agriculture',
  'Biology',
  'Bible Knowledge',
  'Business Studies',
  'Chichewa',
  'Chemistry',
  'Computer Studies',
  'English',
  'Geography',
  'History',
  'French',
  'Mathematics',
  'Additional Mathematics',
  'Physics',
  'RME',
];

export function uid(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

export function slug(s: string): string {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 14) || 'user';
}

export function emptySchoolData(): SchoolData {
  return {
    classes: [],
    subjects: [],
    students: [],
    teachers: [],
    parents: [],
    marks: [],
    reportCards: [],
    resources: [],
    audit: [],
    backups: [],
    assignments: [],
    dispatches: [],
    parentNotifications: [],
    teacherNotifications: [],
    counters: { adm: 1 },
  };
}

export function seedDefaultSubjectsAndClasses(data: SchoolData): void {
  data.subjects = DEFAULT_SUBJECTS.map((n) => ({
    id: `sub_${slug(n)}`,
    name: n,
    code: n.slice(0, 3).toUpperCase(),
  }));
  const subId = (name: string) => data.subjects.find((s) => s.name === name)?.id || '';
  const subjectsFor = (level: number) => {
    if (level <= 2) {
      return [
        'English', 'Chichewa', 'Mathematics', 'Agriculture', 'Biology',
        'Bible Knowledge', 'Geography', 'History', 'Business Studies', 'Computer Studies',
      ];
    }
    if (level === 3) {
      return [
        'English', 'Chichewa', 'Mathematics', 'Biology', 'Chemistry',
        'Physics', 'Geography', 'Agriculture', 'Bible Knowledge', 'RME',
      ];
    }
    return [
      'English', 'Chichewa', 'Mathematics', 'Biology', 'Chemistry',
      'Physics', 'Geography', 'History', 'Business Studies', 'Computer Studies',
    ];
  };
  (
    [
      ['Form 1A', 1, 'A'],
      ['Form 1B', 1, 'B'],
      ['Form 2A', 2, 'A'],
      ['Form 2B', 2, 'B'],
      ['Form 3A', 3, 'A'],
      ['Form 4A', 4, 'A'],
    ] as Array<[string, number, string]>
  ).forEach(([name, level, stream]) => {
    data.classes.push({
      id: `cls_${slug(name)}`,
      name,
      level,
      stream,
      teacherId: '',
      subjects: subjectsFor(level).map(subId).filter(Boolean),
    });
  });
}

function createInitialDb(): PortalDb {
  const now = new Date().toISOString();
  const schoolId = 'sch_main';
  const school: SchoolRecord = {
    id: schoolId,
    name: 'MARANATHA GIRLS ACADEMY',
    code: 'MGA',
    centreNumber: '1154',
    motto: 'Meliora Sequamur',
    address: '',
    district: '',
    email: '',
    phone: '',
    headteacher: 'Mr Aaron Banda',
    logo: DEFAULT_SCHOOL_LOGO,
    stamp: '',
    signature: '',
    primary: '#0F2D52',
    secondary: '#D4AF37',
    status: 'active',
    createdAt: now,
    limits: { students: 1500, teachers: 80, storage: 500, years: 4 },
    admin: {
      name: 'School Administrator',
      username: 'admin',
      passwordHash: '',
      email: (process.env.ADMIN_GOOGLE_EMAIL || 'grangermtambo44@gmail.com').trim(),
    },
    settings: {
      academicYear: '2026/2027',
      term: 'Term 1',
      examType: 'Mid-Term',
      examName: 'Mid-Term Examination',
      contactLine: 'Add your address and phone in Portal settings',
      passMark: 40,
      minPasses: 6,
      pointsCap: 40,
      grading: DEFAULT_GRADING,
      passwordNeverExpires: true,
      showStamp: true,
      showSignature: true,
      theme: 'light',
    },
  };
  const data = emptySchoolData();
  seedDefaultSubjectsAndClasses(data);
  data.audit = [
    {
      id: uid('a'),
      at: now,
      by: 'System',
      role: 'system',
      action: 'School portal created',
      detail: 'Empty portal ready for setup',
    },
  ];
  return {
    version: 1,
    createdAt: now,
    superAdmin: {
      name: 'System Owner',
      username: 'superadmin',
      passwordHash: '',
      email: (process.env.SUPER_ADMIN_GOOGLE_EMAIL || '').trim(),
    },
    schools: [school],
    schoolData: { [schoolId]: data },
    activeSchoolId: schoolId,
  };
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.resolve(DATA_DIR, 'portal-db.json');

let cachedDb: PortalDb | null = null;

export function getDb(): PortalDb {
  if (cachedDb) return cachedDb;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(DB_PATH)) {
    try {
      const raw = fs.readFileSync(DB_PATH, 'utf8');
      const parsed = JSON.parse(raw) as PortalDb;
      if (parsed && Array.isArray(parsed.schools) && parsed.schools.length > 0) {
        let dirty = false;
        if (parsed.superAdmin?.email && !parsed.superAdmin.email.includes('@')) {
          parsed.superAdmin.email = '';
          dirty = true;
        }
        for (let i = 0; i < parsed.schools.length; i++) {
          const sc = parsed.schools[i];
          if (sc.admin && sc.admin.email && !sc.admin.email.includes('@')) {
            sc.admin.email =
              i === 0
                ? (process.env.ADMIN_GOOGLE_EMAIL && process.env.ADMIN_GOOGLE_EMAIL.includes('@')
                    ? process.env.ADMIN_GOOGLE_EMAIL.trim()
                    : 'grangermtambo44@gmail.com')
                : '';
            dirty = true;
          }
          if (sc.id === 'sch_main' && (!sc.name || sc.name === 'Your School Name')) {
            sc.name = DEFAULT_SCHOOL_NAME;
            dirty = true;
          }
          if (sc.id === 'sch_main' && (!sc.code || sc.code === 'SCH')) {
            sc.code = 'MGA';
            dirty = true;
          }
          if (sc.id === 'sch_main' && (!sc.centreNumber || sc.centreNumber === '0000' || sc.centreNumber === 'MGA/01')) {
            sc.centreNumber = '1154';
            dirty = true;
          }
          if (sc.id === 'sch_main' && (!sc.headteacher || sc.headteacher === 'Head Teacher')) {
            sc.headteacher = 'Mr Aaron Banda';
            dirty = true;
          }
          if (
            sc.id === 'sch_main' &&
            (!sc.motto ||
              sc.motto === 'Your school motto' ||
              sc.motto === 'Dedicated to Excellence & Moral Uprightness')
          ) {
            sc.motto = 'Meliora Sequamur';
            dirty = true;
          }
          if (!sc.logo || sc.logo === '/school-logo.webp') {
            sc.logo = DEFAULT_SCHOOL_LOGO;
            dirty = true;
          }
          if (sc.settings && sc.settings.passwordNeverExpires !== true) {
            sc.settings.passwordNeverExpires = true;
            dirty = true;
          }
          const sd = parsed.schoolData?.[sc.id];
          if (sd) {
            if (!Array.isArray(sd.dispatches)) {
              sd.dispatches = [];
              dirty = true;
            }
            if (!Array.isArray(sd.parentNotifications)) {
              sd.parentNotifications = [];
              dirty = true;
            }
            if (!Array.isArray(sd.teacherNotifications)) {
              sd.teacherNotifications = [];
              dirty = true;
            }
            if (Array.isArray(sd.students)) {
              const used = new Set<string>();
              sd.students.forEach((st, idx) => {
                let candidate = formatStudentExamNo(st.examNo, 1001 + idx, st.name);
                let bump = 1;
                while (used.has(candidate.toLowerCase())) {
                  candidate = formatStudentExamNo('', 1001 + idx + bump, st.name);
                  bump++;
                }
                used.add(candidate.toLowerCase());
                if (st.examNo !== candidate) {
                  st.examNo = candidate;
                  dirty = true;
                }
                if (st.credentials && st.credentials.username !== candidate) {
                  st.credentials.username = candidate;
                  dirty = true;
                }
              });
            }
          }
        }
        cachedDb = parsed;
        if (dirty) saveDb(cachedDb);
        return cachedDb;
      }
    } catch {
      // fall through to seed
    }
  }
  cachedDb = createInitialDb();
  saveDb(cachedDb);
  return cachedDb;
}

export function saveDb(db: PortalDb): void {
  cachedDb = db;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
}

export function getSchool(db: PortalDb, schoolId?: string): SchoolRecord {
  const sid = schoolId || db.activeSchoolId;
  return db.schools.find((s) => s.id === sid) || db.schools[0];
}

export function getSchoolData(db: PortalDb, schoolId?: string): SchoolData {
  const sid = schoolId || db.activeSchoolId;
  if (!db.schoolData[sid]) db.schoolData[sid] = emptySchoolData();
  return db.schoolData[sid];
}

export function addAudit(db: PortalDb, schoolId: string, session: SessionPayload | null, action: string, detail = ''): void {
  const d = getSchoolData(db, schoolId);
  d.audit.unshift({
    id: uid('a'),
    at: new Date().toISOString(),
    by: session ? session.name : 'System',
    role: session ? session.role : 'system',
    action,
    detail,
  });
  if (d.audit.length > 400) d.audit.length = 400;
}

export function createBackup(db: PortalDb, schoolId: string, by: string, label: string): void {
  const d = getSchoolData(db, schoolId);
  d.backups.unshift({
    id: uid('b'),
    at: new Date().toISOString(),
    by,
    label: label || 'Manual backup',
    snapshot: JSON.stringify({
      classes: d.classes,
      students: d.students,
      marks: d.marks,
      reportCards: d.reportCards,
      subjects: d.subjects,
      teachers: d.teachers,
      assignments: d.assignments,
      parents: d.parents,
      resources: d.resources,
    }),
  });
  if (d.backups.length > 8) d.backups.length = 8;
}

export function parseEmailAllowlist(...sources: Array<string | undefined | null>): string[] {
  const out = new Set<string>();
  const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  for (const src of sources) {
    if (!src) continue;
    for (const part of String(src).split(/[,;]/)) {
      const clean = part.trim().toLowerCase();
      if (clean && emailRe.test(clean)) out.add(clean);
    }
  }
  return Array.from(out);
}

export function isOwnerSession(db: PortalDb, session: SessionPayload): boolean {
  if (session.role === 'super') return true;
  if (session.role !== 'admin') return false;
  const mainSchool = db.schools[0];
  const homeId = session.homeSchoolId || session.schoolId;
  if (mainSchool && homeId === mainSchool.id) return true;
  if (session.authProvider === 'google' && session.email) {
    const ownerAllow = parseEmailAllowlist(
      db.superAdmin.email,
      mainSchool?.admin.email,
      process.env.SUPER_ADMIN_GOOGLE_EMAIL,
      process.env.ADMIN_GOOGLE_EMAIL
    );
    if (ownerAllow.includes(session.email.trim().toLowerCase())) return true;
  }
  return false;
}

export function canManageSchool(db: PortalDb, session: SessionPayload, target: SchoolRecord): boolean {
  if (isOwnerSession(db, session)) return true;
  if (session.role !== 'admin') return false;
  const homeId = session.homeSchoolId || session.schoolId;
  if (target.id === session.schoolId || target.id === homeId) return true;
  if (target.createdBySchoolId && (target.createdBySchoolId === session.schoolId || target.createdBySchoolId === homeId)) {
    return true;
  }
  if (session.authProvider === 'google' && session.email) {
    const allow = parseEmailAllowlist(target.admin.email, process.env.ADMIN_GOOGLE_EMAIL);
    if (allow.includes(session.email.trim().toLowerCase())) return true;
  }
  return false;
}

export function sanitizeSchool(s: SchoolRecord) {
  return {
    ...s,
    logo: s.logo && s.logo !== '/school-logo.webp' ? s.logo : DEFAULT_SCHOOL_LOGO,
    admin: {
      name: s.admin.name,
      username: s.admin.username,
      email: s.admin.email,
      hasPassword: Boolean(s.admin.passwordHash),
    },
    settings: {
      ...s.settings,
      passwordNeverExpires: true,
    },
  };
}

export function sanitizePortalState(db: PortalDb, session: SessionPayload) {
  const school = getSchool(db, session.schoolId);
  const data = getSchoolData(db, school.id);
  const envAdminConfigured = Boolean((process.env.ADMIN_PASSCODE || '').trim());

  const cleanStudents = data.students.map((st) => ({
    ...st,
    credentials: {
      username: st.credentials.username,
      active: st.credentials.active,
      hasPassword: Boolean(st.credentials.passwordHash),
    },
  }));

  const cleanTeachers = data.teachers.map((t) => ({
    id: t.id,
    name: t.name,
    subject: t.subject,
    username: t.username,
    phone: t.phone,
    photo: t.photo || '',
    status: t.status,
    createdAt: t.createdAt,
  }));

  if (session.role === 'admin' || session.role === 'super') {
    const owner = isOwnerSession(db, session);
    const pendingApprovalsCount = owner
      ? db.schools.filter((sc) => sc.status === 'pending').length
      : 0;
    return {
      school: sanitizeSchool(school),
      envAdminConfigured,
      isOwner: owner,
      pendingApprovalsCount,
      superAdmin:
        session.role === 'super'
          ? { name: db.superAdmin.name, username: db.superAdmin.username, email: db.superAdmin.email }
          : null,
      schools: db.schools
        .filter((sc) => canManageSchool(db, session, sc))
        .map((sc) => {
          const sd = getSchoolData(db, sc.id);
          return {
            ...sanitizeSchool(sc),
            studentCount: sd.students.filter((x) => x.status !== 'archived').length,
            teacherCount: sd.teachers.length,
          };
        }),
      data: {
        classes: data.classes,
        subjects: data.subjects,
        students: cleanStudents,
        teachers: cleanTeachers,
        parents: data.parents.map((p) => ({
          id: p.id,
          name: p.name,
          studentId: p.studentId,
          phone: p.phone,
          username: p.username,
          active: p.active,
          createdAt: p.createdAt,
        })),
        marks: data.marks,
        reportCards: data.reportCards,
        resources: data.resources,
        audit: data.audit,
        backups: data.backups.map((b) => ({ id: b.id, at: b.at, by: b.by, label: b.label })),
        assignments: data.assignments,
        dispatches: Array.isArray(data.dispatches) ? data.dispatches : [],
        parentNotifications: Array.isArray(data.parentNotifications) ? data.parentNotifications : [],
        teacherNotifications: Array.isArray(data.teacherNotifications) ? data.teacherNotifications : [],
      },
    };
  }

  if (session.role === 'teacher') {
    const teacherStudents = cleanStudents
      .filter((st) => st.status !== 'archived')
      .map((st) => ({
        ...st,
        credentials: {
          username: '',
          active: st.credentials.active,
          hasPassword: false,
        },
      }));
    const teacherNotifs = Array.isArray(data.teacherNotifications)
      ? data.teacherNotifications.filter(
          (n) => (n.teacherId === session.id || n.teacherId === 'all') && !n.dismissed
        )
      : [];
    return {
      school: sanitizeSchool(school),
      envAdminConfigured: false,
      isOwner: false,
      pendingApprovalsCount: 0,
      superAdmin: null,
      schools: null,
      data: {
        classes: data.classes,
        subjects: data.subjects,
        students: teacherStudents,
        teachers: cleanTeachers,
        parents: [],
        marks: data.marks,
        reportCards: data.reportCards,
        resources: [],
        audit: [],
        backups: [],
        assignments: data.assignments,
        dispatches: [],
        parentNotifications: [],
        teacherNotifications: teacherNotifs,
      },
    };
  }

  // student or parent
  const targetStudentId = session.role === 'parent' ? session.studentId : session.id;
  const student = cleanStudents.find((st) => st.id === targetStudentId);
  const publishedCards = data.reportCards.filter(
    (rc) => rc.studentId === targetStudentId && rc.status === 'published'
  );
  const myNotifications = (data.parentNotifications || []).filter(
    (n) => n.studentId === targetStudentId
  );
  return {
    school: sanitizeSchool(school),
    envAdminConfigured: false,
    isOwner: false,
    pendingApprovalsCount: 0,
    superAdmin: null,
    schools: null,
    data: {
      classes: student ? data.classes.filter((c) => c.id === student.classId) : [],
      subjects: data.subjects,
      students: student ? [student] : [],
      teachers: cleanTeachers.map((t) => ({ id: t.id, name: t.name, subject: t.subject, username: '', phone: '', photo: '', status: t.status, createdAt: t.createdAt })),
      parents: [],
      marks: data.marks.filter((m) => m.studentId === targetStudentId),
      reportCards: publishedCards,
      resources: data.resources.filter((r) => !r.classId || (student && r.classId === student.classId)),
      audit: [],
      backups: [],
      assignments: data.assignments.filter((a) => student && a.classId === student.classId),
      dispatches: [],
      parentNotifications: myNotifications,
    },
  };
}
