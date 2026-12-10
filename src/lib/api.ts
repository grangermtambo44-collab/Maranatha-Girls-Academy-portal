import type { PortalState, PublicInfo, ResultDispatchRecord, Session, UserRole } from '../types';

const TOKEN_STORAGE_KEY = 'mga_portal_token';

function readStoredToken(): string | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage.getItem(TOKEN_STORAGE_KEY) : null;
  } catch {
    return null;
  }
}

let memoryToken: string | null = readStoredToken();

export function setAuthToken(token: string | null): void {
  memoryToken = token;
  try {
    if (typeof window !== 'undefined') {
      if (token) {
        window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
      } else {
        window.localStorage.removeItem(TOKEN_STORAGE_KEY);
      }
    }
  } catch {
    // ignore storage errors
  }
}

export function getAuthToken(): string | null {
  return memoryToken;
}

export async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }
  const res = await fetch(url, { ...options, headers });
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  if (!res.ok) {
    const msg =
      json && typeof json === 'object' && 'error' in json && typeof (json as { error: unknown }).error === 'string'
        ? (json as { error: string }).error
        : res.status === 403
          ? 'Access denied. Please refresh the page or sign in again.'
          : `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return json as T;
}

export const api = {
  getPublicInfo: (schoolId?: string) =>
    apiFetch<PublicInfo>(
      schoolId ? `/api/auth/public-info?schoolId=${encodeURIComponent(schoolId)}` : '/api/auth/public-info'
    ),
  googleLogin: (idToken: string, schoolId?: string) =>
    apiFetch<{ token: string; session: Session }>('/api/auth/google', {
      method: 'POST',
      body: JSON.stringify({ idToken, schoolId }),
    }),
  resetAdminPasswordWithGoogle: (body: {
    idToken: string;
    newPassword: string;
    confirmPassword: string;
    username?: string;
    schoolId?: string;
  }) =>
    apiFetch<{ token: string; session: Session }>('/api/auth/reset-admin-password-google', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  setupAdmin: (body: {
    name: string;
    username: string;
    password: string;
    confirmPassword: string;
    schoolId?: string;
  }) =>
    apiFetch<{ token: string; session: Session }>('/api/auth/setup-admin', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  registerSchool: (body: {
    name: string;
    code?: string;
    centreNumber?: string;
    district?: string;
    motto?: string;
    headteacher?: string;
    adminName: string;
    adminUser: string;
    adminEmail?: string;
    adminPass: string;
    confirmPassword: string;
    googleIdToken?: string;
  }) =>
    apiFetch<{
      ok: boolean;
      school: { id: string; name: string; code: string; status: string };
      message: string;
    }>('/api/auth/register-school', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  login: (body: { role: UserRole; username: string; password: string; schoolId?: string }) =>
    apiFetch<{ token: string; session: Session }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  changePassword: (body: {
    name?: string;
    username?: string;
    currentPassword?: string;
    newPassword?: string;
    confirmPassword?: string;
  }) =>
    apiFetch<{ ok: boolean; token?: string; session?: Session }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  me: () => apiFetch<{ session: Session }>('/api/auth/me'),
  getState: () => apiFetch<PortalState>('/api/portal/state'),
  saveSchoolProfile: (body: Record<string, unknown>) =>
    apiFetch<PortalState>('/api/portal/school/profile', { method: 'PUT', body: JSON.stringify(body) }),
  saveAdminGoogleEmail: (body: { email: string; name?: string }) =>
    apiFetch<PortalState>('/api/portal/school/admin-google', { method: 'PUT', body: JSON.stringify(body) }),
  saveGrading: (body: Record<string, unknown>) =>
    apiFetch<PortalState>('/api/portal/school/grading', { method: 'PUT', body: JSON.stringify(body) }),
  addStudent: (body: Record<string, unknown>) =>
    apiFetch<{
      issuedCredential: { username: string; password: string; name: string; className: string };
      state: PortalState;
    }>('/api/portal/students', { method: 'POST', body: JSON.stringify(body) }),
  importStudents: (rows: unknown[]) =>
    apiFetch<{
      added: number;
      skipped: number;
      issued: Array<{ name: string; username: string; password: string }>;
      state: PortalState;
    }>('/api/portal/students/import', { method: 'POST', body: JSON.stringify({ rows }) }),
  updateStudent: (id: string, body: Record<string, unknown>) =>
    apiFetch<PortalState>(`/api/portal/students/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  deleteStudent: (id: string) =>
    apiFetch<PortalState>(`/api/portal/students/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  bulkDeleteStudents: (ids: string[]) =>
    apiFetch<PortalState>('/api/portal/students/bulk-delete', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    }),
  resetStudentPassword: (id: string) =>
    apiFetch<{ username: string; password: string; state: PortalState }>(
      `/api/portal/students/${encodeURIComponent(id)}/reset-password`,
      { method: 'POST' }
    ),
  generateAllLogins: (kind: 'student' | 'teacher', regenerateAll = false) =>
    apiFetch<{
      updatedCount: number;
      generated: Array<{ id: string; name: string; group: string; examNo: string; username: string; password?: string }>;
      state: PortalState;
    }>('/api/portal/logins/generate-all', {
      method: 'POST',
      body: JSON.stringify({ kind, regenerateAll }),
    }),
  toggleStudentActive: (id: string) =>
    apiFetch<PortalState>(`/api/portal/students/${encodeURIComponent(id)}/toggle-active`, { method: 'POST' }),
  updateStudentPhoto: (photo: string) =>
    apiFetch<PortalState>('/api/portal/student/photo', { method: 'POST', body: JSON.stringify({ photo }) }),
  addClass: (body: Record<string, unknown>) =>
    apiFetch<PortalState>('/api/portal/classes', { method: 'POST', body: JSON.stringify(body) }),
  updateClass: (id: string, body: Record<string, unknown>) =>
    apiFetch<PortalState>(`/api/portal/classes/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  deleteClass: (id: string) =>
    apiFetch<PortalState>(`/api/portal/classes/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  addSubject: (body: { name: string; code: string }) =>
    apiFetch<PortalState>('/api/portal/subjects', { method: 'POST', body: JSON.stringify(body) }),
  bulkAddSubjects: (names: string[]) =>
    apiFetch<{ added: number; state: PortalState }>('/api/portal/subjects/bulk', {
      method: 'POST',
      body: JSON.stringify({ names }),
    }),
  updateSubject: (id: string, body: { name: string; code: string }) =>
    apiFetch<PortalState>(`/api/portal/subjects/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  saveSubjectGrading: (id: string, body: Record<string, unknown>) =>
    apiFetch<PortalState>(`/api/portal/subjects/${encodeURIComponent(id)}/grading`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  deleteSubject: (id: string) =>
    apiFetch<PortalState>(`/api/portal/subjects/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  setAssignment: (body: { classId: string; subjectId: string; teacherId: string }) =>
    apiFetch<PortalState>('/api/portal/assignments', { method: 'PUT', body: JSON.stringify(body) }),
  addTeacher: (body: Record<string, unknown>) =>
    apiFetch<{ issuedCredential: { name: string; username: string; password: string }; state: PortalState }>(
      '/api/portal/teachers',
      { method: 'POST', body: JSON.stringify(body) }
    ),
  updateTeacher: (id: string, body: Record<string, unknown>) =>
    apiFetch<PortalState>(`/api/portal/teachers/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  deleteTeacher: (id: string) =>
    apiFetch<PortalState>(`/api/portal/teachers/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  resetTeacherPassword: (id: string) =>
    apiFetch<{ username: string; password: string; state: PortalState }>(
      `/api/portal/teachers/${encodeURIComponent(id)}/reset-password`,
      { method: 'POST' }
    ),
  toggleTeacherStatus: (id: string) =>
    apiFetch<PortalState>(`/api/portal/teachers/${encodeURIComponent(id)}/toggle-status`, { method: 'POST' }),
  saveMark: (body: {
    studentId: string;
    subjectId: string;
    term: string;
    year: string;
    examType: string;
    score: number | '';
  }) => apiFetch<PortalState>('/api/portal/marks', { method: 'POST', body: JSON.stringify(body) }),
  bulkSaveMarks: (body: {
    classId: string;
    subjectId: string;
    term: string;
    year: string;
    examType: string;
    entries: Array<{ studentId: string; score: number }>;
  }) => apiFetch<PortalState>('/api/portal/marks/bulk', { method: 'POST', body: JSON.stringify(body) }),
  bulkSaveBroadsheetMarks: (body: {
    classId: string;
    term: string;
    year: string;
    examType: string;
    createMissingStudents?: boolean;
    rows: Array<{
      studentId?: string;
      studentName?: string;
      entries: Array<{ subjectId: string; score: number }>;
    }>;
  }) =>
    apiFetch<{ savedMarks: number; createdStudents: number; state: PortalState }>(
      '/api/portal/marks/bulk-broadsheet',
      { method: 'POST', body: JSON.stringify(body) }
    ),
  clearMarks: (body: { classId: string; subjectId: string; term: string; year: string; examType: string }) =>
    apiFetch<PortalState>('/api/portal/marks/clear', { method: 'POST', body: JSON.stringify(body) }),
  upsertReportCards: (body: { cards: unknown[]; actionLabel: string; detail: string }) =>
    apiFetch<PortalState>('/api/portal/reportcards/upsert', { method: 'POST', body: JSON.stringify(body) }),
  deleteReportCard: (id: string) =>
    apiFetch<PortalState>(`/api/portal/reportcards/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  resetClassReportCards: (body: { classId: string; term: string; year: string }) =>
    apiFetch<PortalState>('/api/portal/reportcards/reset-class', { method: 'POST', body: JSON.stringify(body) }),
  sendPublishedResultsToParents: (body: {
    term: string;
    year: string;
    examType: string;
    classId?: string;
  }) =>
    apiFetch<{ dispatch: ResultDispatchRecord; state: PortalState }>('/api/portal/reportcards/send-parents', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  addResource: (body: Record<string, unknown>) =>
    apiFetch<PortalState>('/api/portal/resources', { method: 'POST', body: JSON.stringify(body) }),
  deleteResource: (id: string) =>
    apiFetch<PortalState>(`/api/portal/resources/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  createBackup: (label: string) =>
    apiFetch<PortalState>('/api/portal/backups', { method: 'POST', body: JSON.stringify({ label }) }),
  restoreBackup: (id: string) =>
    apiFetch<PortalState>(`/api/portal/backups/${encodeURIComponent(id)}/restore`, { method: 'POST' }),
  restoreJsonBackup: (snapshot: unknown) =>
    apiFetch<PortalState>('/api/portal/restore-json', { method: 'POST', body: JSON.stringify({ snapshot }) }),
  createSchool: (body: Record<string, unknown>) =>
    apiFetch<PortalState>('/api/portal/schools', { method: 'POST', body: JSON.stringify(body) }),
  updateSchool: (id: string, body: Record<string, unknown>) =>
    apiFetch<PortalState>(`/api/portal/schools/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  openSchool: (id: string) =>
    apiFetch<{ token: string; session: Session }>(`/api/portal/schools/${encodeURIComponent(id)}/open`, {
      method: 'POST',
    }),
  deleteSchool: (id: string) =>
    apiFetch<PortalState>(`/api/portal/schools/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  createDemoGuardianCard: (phone = '0993278993') =>
    apiFetch<{ ok: boolean; message: string; state: PortalState }>('/api/portal/demo/create-guardian-card', {
      method: 'POST',
      body: JSON.stringify({ phone }),
    }),
  downloadReportCardPdf: async (cardId: string, fallbackFileName = 'ReportCard.pdf') => {
    const headers = new Headers();
    if (memoryToken) {
      headers.set('Authorization', `Bearer ${memoryToken}`);
    }
    const res = await fetch(`/api/portal/reportcards/${encodeURIComponent(cardId)}/pdf`, {
      method: 'GET',
      headers,
    });
    if (!res.ok) {
      let msg = `Download failed (${res.status})`;
      try {
        const json = await res.json();
        if (json && typeof json.error === 'string') msg = json.error;
      } catch {
        // ignore parse errors
      }
      throw new Error(msg);
    }
    const disp = res.headers.get('Content-Disposition') || '';
    const match = disp.match(/filename="([^"]+)"/i);
    const fileName = match?.[1] || fallbackFileName;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  },
  sendTeacherReminder: (params: {
    teacherId?: string;
    classId?: string;
    subjectId?: string;
    term?: string;
    year?: string;
    examType?: string;
    message?: string;
  }) =>
    apiFetch<{ ok: boolean; createdCount: number; teachersNotified: string[]; state: PortalState }>(
      '/api/portal/teachers/remind',
      {
        method: 'POST',
        body: JSON.stringify(params),
      }
    ),
  dismissTeacherNotification: (params: { id?: string; all?: boolean }) =>
    apiFetch<{ ok: boolean; state: PortalState }>('/api/portal/teachers/dismiss-notification', {
      method: 'POST',
      body: JSON.stringify(params),
    }),
};
