export type UserRole = 'admin' | 'super' | 'teacher' | 'student' | 'parent';
export type Lang = 'en' | 'ny';

export interface Session {
  role: UserRole;
  schoolId: string;
  homeSchoolId?: string;
  id?: string;
  studentId?: string;
  name: string;
  email?: string;
  authProvider?: 'password' | 'google';
}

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

export interface Student {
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
    active: boolean;
    hasPassword: boolean;
  };
  createdAt: string;
}

export interface Teacher {
  id: string;
  name: string;
  subject: string;
  username: string;
  phone: string;
  photo?: string;
  status: string;
  createdAt: string;
}

export interface Parent {
  id: string;
  name: string;
  studentId: string;
  phone: string;
  username: string;
  active: boolean;
  createdAt: string;
}

export interface Mark {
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

export interface ReportCard {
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

export interface ResourceItem {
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

export interface AuditEntry {
  id: string;
  at: string;
  by: string;
  role: string;
  action: string;
  detail: string;
}

export interface BackupEntry {
  id: string;
  at: string;
  by: string;
  label: string;
}

export interface Assignment {
  id: string;
  classId: string;
  subjectId: string;
  teacherId: string;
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

export interface SanitizedSchool {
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
  admin: {
    name: string;
    username: string;
    email: string;
    hasPassword: boolean;
  };
  settings: SchoolSettings;
  studentCount?: number;
  teacherCount?: number;
}

export interface SchoolData {
  classes: SchoolClass[];
  subjects: Subject[];
  students: Student[];
  teachers: Teacher[];
  parents: Parent[];
  marks: Mark[];
  reportCards: ReportCard[];
  resources: ResourceItem[];
  audit: AuditEntry[];
  backups: BackupEntry[];
  assignments: Assignment[];
  dispatches?: ResultDispatchRecord[];
  parentNotifications?: ParentNotificationRecord[];
  teacherNotifications?: TeacherNotificationRecord[];
}

export interface PortalState {
  school: SanitizedSchool;
  envAdminConfigured: boolean;
  isOwner?: boolean;
  pendingApprovalsCount?: number;
  superAdmin: { name: string; username: string; email: string } | null;
  schools: SanitizedSchool[] | null;
  data: SchoolData;
}

export interface PublicSchoolSummary {
  id: string;
  name: string;
  code: string;
  centreNumber: string;
  motto: string;
  logo: string;
  adminConfigured: boolean;
}

export interface PublicInfo {
  school: {
    id: string;
    name: string;
    code: string;
    centreNumber: string;
    motto: string;
    logo: string;
  };
  schools?: PublicSchoolSummary[];
  adminConfigured: boolean;
  envAdminConfigured: boolean;
  googleAuthEnabled?: boolean;
}

export interface FilterState {
  term: string;
  year: string;
  examType: string;
  classId: string;
}
