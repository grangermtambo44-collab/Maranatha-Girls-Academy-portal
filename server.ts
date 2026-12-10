import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { createServer as createViteServer } from 'vite';
import {
  type AuthedRequest,
  generatePassword,
  hashPassword,
  requireAuth,
  requireRoles,
  signPdfDownloadToken,
  signToken,
  timingSafeEqualString,
  verifyFirebaseIdToken,
  verifyPassword,
  verifyPdfDownloadToken,
} from './server/auth';
import { buildReportCardPdfArrayBuffer, reportCardPdfFileName } from './src/lib/reportCardPdf';
import {
  addAudit,
  canManageSchool,
  createBackup,
  DEFAULT_GRADING,
  DEFAULT_SCHOOL_LOGO,
  emptySchoolData,
  formatStudentExamNo,
  getDb,
  getSchool,
  getSchoolData,
  isOwnerSession,
  parseEmailAllowlist,
  sanitizePortalState,
  saveDb,
  seedDefaultSubjectsAndClasses,
  slug,
  uid,
  type GradeBand,
  type PortalDb,
  type ResultDispatchRecipient,
  type ResultDispatchRecord,
  type ReportCardRecord,
  type SchoolData,
  type SchoolRecord,
  type StudentRecord,
} from './server/store';

const PORT = Number(process.env.PORT || 3000);

function getEnvAdminPasscode(): string {
  return (process.env.ADMIN_PASSCODE || '').trim();
}

function getEnvSuperPasscode(): string {
  return (process.env.SUPER_ADMIN_PASSCODE || '').trim();
}

function isSafeImageDataUrl(val: unknown): val is string {
  if (val === '' || val === '/school-logo.webp' || val === DEFAULT_SCHOOL_LOGO) return true;
  if (typeof val !== 'string') return false;
  if (/^\/assets\/aistudio\/[A-Za-z0-9._-]+$/.test(val)) return true;
  return /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(val);
}

function isSafePdfDataUrl(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  return /^data:application\/pdf;base64,[A-Za-z0-9+/=]+$/.test(val);
}

function validateScaleBands(bands: unknown): string {
  if (!Array.isArray(bands) || bands.length === 0) return 'At least one grading band is required.';
  for (const b of bands) {
    if (
      !b ||
      typeof b.min !== 'number' ||
      typeof b.max !== 'number' ||
      typeof b.points !== 'number' ||
      b.points < 1 ||
      b.points > 9
    ) {
      return 'Each grade must be from 1 to 9 with valid min and max marks.';
    }
  }
  for (let n = 0; n <= 100; n++) {
    const hits = bands.filter((b) => n >= b.min && n <= b.max).length;
    if (hits !== 1) return `Mark ${n}${hits ? ' falls in two bands.' : ' has no band.'}`;
  }
  return '';
}

function uniqueUsername(base: string, dbSchoolData: ReturnType<typeof getSchoolData>): string {
  let u = String(base || '').replace(/[^a-zA-Z0-9]/g, '');
  if (!u) u = 'student';
  let candidate = u;
  let i = 2;
  const taken = (x: string) =>
    dbSchoolData.students.some(
      (s) => s.credentials && String(s.credentials.username).toLowerCase() === x.toLowerCase()
    ) ||
    dbSchoolData.teachers.some((t) => String(t.username).toLowerCase() === x.toLowerCase()) ||
    dbSchoolData.parents.some((p) => String(p.username).toLowerCase() === x.toLowerCase());
  while (taken(candidate)) {
    candidate = `${u}${i}`;
    i++;
  }
  return candidate;
}

function nextAdmNumber(data: ReturnType<typeof getSchoolData>): number {
  let max = 0;
  data.students.forEach((s) => {
    const m = String(s.admNo || '').match(/(\d+)\s*$/);
    if (m) max = Math.max(max, Number(m[1]));
    const em = String(s.examNo || '').match(/(\d+)/);
    if (em) max = Math.max(max, Number(em[1]) - 1000);
  });
  return max + 1;
}

function uniqueStudentExamNo(
  rawExamNo: string | number | undefined,
  fallbackStart: number,
  studentName: string,
  data: ReturnType<typeof getSchoolData>,
  excludeStudentId?: string
): string {
  const isTaken = (code: string) =>
    data.students.some(
      (s) =>
        s.id !== excludeStudentId &&
        (String(s.examNo || '').toLowerCase() === code.toLowerCase() ||
          (s.credentials && String(s.credentials.username || '').toLowerCase() === code.toLowerCase()))
    );
  let candidate = formatStudentExamNo(rawExamNo, fallbackStart, studentName);
  let offset = 1;
  while (isTaken(candidate)) {
    candidate = formatStudentExamNo('', fallbackStart + offset, studentName);
    offset++;
  }
  return candidate;
}

function normStr(s: string): string {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function schoolStatusError(status: string): string {
  if (status === 'pending') {
    return 'This school registration is pending owner approval. Once approved in the owner admin account, you can sign in.';
  }
  if (status === 'rejected') {
    return 'This school registration was rejected by the owner.';
  }
  return `This school portal is currently ${status}.`;
}

function escapeHtml(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isSafeHttpsWebhookUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function serverBandFor(
  school: SchoolRecord,
  data: SchoolData,
  score: number,
  subjectId: string
): GradeBand | null {
  const sub = data.subjects.find((s) => s.id === subjectId);
  const bands = (sub && sub.grading) || school.settings.grading || DEFAULT_GRADING;
  const rounded = Math.round(score);
  return bands.find((b) => rounded >= b.min && rounded <= b.max) || null;
}

function computeServerSummary(
  school: SchoolRecord,
  data: SchoolData,
  student: StudentRecord,
  term: string,
  year: string,
  examType: string
) {
  const minPasses = Number(school.settings.minPasses || 6);
  const pointsCap = Number(school.settings.pointsCap || 40);
  const cls = data.classes.find((c) => c.id === student.classId);
  const level = Number(cls?.level || 1);

  const studentMarks = data.marks.filter(
    (m) =>
      String(m.studentId) === String(student.id) &&
      m.term === term &&
      m.year === year &&
      (!examType || m.examType === examType)
  );

  const bySubject: Record<string, (typeof studentMarks)[number]> = {};
  for (const m of studentMarks) {
    const sc = Number(m.score);
    if (Number.isNaN(sc)) continue;
    const sub = data.subjects.find((s) => s.id === m.subjectId);
    if (!sub) continue;
    if (!bySubject[m.subjectId] || sc > Number(bySubject[m.subjectId].score)) {
      bySubject[m.subjectId] = m;
    }
  }

  const rows = Object.keys(bySubject)
    .map((sid) => {
      const m = bySubject[sid];
      const sub = data.subjects.find((s) => s.id === sid)!;
      const score = Number(m.score);
      const band = serverBandFor(school, data, score, sid);
      const points = band ? Number(band.points ?? band.grade) : null;
      const subPassMark = Number(sub.passMark != null ? sub.passMark : school.settings.passMark || 40);
      return {
        subjectId: sid,
        subject: sub.name,
        code: sub.code || sub.name.slice(0, 3).toUpperCase(),
        score,
        grade: band?.grade ?? null,
        points,
        label: band?.label ?? '',
        passed: score >= subPassMark,
      };
    })
    .sort((a, b) => a.subject.localeCompare(b.subject));

  const english = rows.find((r) => /english/i.test(r.subject)) || null;
  const passedRows = rows
    .filter((r) => r.passed)
    .sort((a, b) => (a.points ?? 99) - (b.points ?? 99) || b.score - a.score);
  const best = passedRows.slice(0, minPasses);
  const canPoint = passedRows.length >= minPasses;
  const points = canPoint ? best.reduce((s, r) => s + Number(r.points || 0), 0) : null;
  const avgSrc = best.length ? best : rows;
  const average = avgSrc.length
    ? Math.round((avgSrc.reduce((s, r) => s + r.score, 0) / avgSrc.length) * 10) / 10
    : 0;
  const englishOk = Boolean(english && english.passed);
  const certificate = level <= 2 ? 'JCE' : 'MSCE';
  const qualified = Boolean(englishOk && canPoint && points !== null && points <= pointsCap);
  const award = qualified ? `${certificate} Pass` : rows.length ? 'Statement / Fail' : 'Not assessed';

  return {
    rows,
    points,
    average,
    qualified,
    award,
  };
}

function formatWaPhoneDigits(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0') && digits.length === 10) return `265${digits.slice(1)}`;
  if (digits.startsWith('9') && digits.length === 9) return `265${digits}`;
  return digits;
}

function buildServerReportCardPdf(
  school: SchoolRecord,
  data: SchoolData,
  student: StudentRecord,
  card: ReportCardRecord
): { fileName: string; buffer: Buffer; summary: ReturnType<typeof computeServerSummary> } {
  const summary = computeServerSummary(school, data, student, card.term, card.year, card.examType);
  const cls = data.classes.find((c) => c.id === student.classId);
  const minPasses = Number(school.settings.minPasses || 6);
  const passedIds = new Set(
    summary.rows
      .filter((r) => r.passed)
      .sort((a, b) => (a.points ?? 99) - (b.points ?? 99) || b.score - a.score)
      .slice(0, minPasses)
      .map((r) => r.subjectId)
  );
  const classTeacherName = cls?.teacherId
    ? data.teachers.find((t) => t.id === cls.teacherId)?.name || 'Class Teacher'
    : 'Class Teacher';
  const posText =
    card.position != null ? `${card.position}${card.of ? `/${card.of}` : ''}` : '—';
  const grading = school.settings.grading || DEFAULT_GRADING;
  const passMark = Number(school.settings.passMark || 40);

  const pdfRows = summary.rows.map((r) => {
    const assign = data.assignments.find(
      (a) => a.classId === student.classId && a.subjectId === r.subjectId
    );
    const teacherName = assign ? data.teachers.find((t) => t.id === assign.teacherId)?.name || '' : '';
    return {
      subject: r.subject,
      score: r.score,
      grade: r.grade ?? '—',
      remark: r.label,
      counted: passedIds.has(r.subjectId),
      passed: r.passed,
      teacher: teacherName,
    };
  });

  const reason = summary.qualified
    ? `Passed English & ${summary.rows.filter((r) => r.passed).length} subjects`
    : 'Certificate requirements not met';

  const arrayBuffer = buildReportCardPdfArrayBuffer({
    schoolName: school.name,
    motto: school.motto,
    contactLine: school.settings.contactLine,
    headteacher: school.headteacher,
    studentName: student.name,
    admNo: student.admNo,
    examNo: student.examNo,
    className: cls?.name || 'Class',
    level: cls?.level || 1,
    term: card.term,
    year: card.year,
    examType: card.examType,
    examName: card.examName || school.settings.examName,
    positionText: posText,
    points: summary.points,
    average: summary.average,
    passedCount: summary.rows.filter((r) => r.passed).length,
    passMark,
    awardStatus: summary.award,
    awardReason: reason,
    qualified: summary.qualified,
    rows: pdfRows,
    grading: grading.map((b) => ({ grade: b.grade, min: b.min, max: b.max, label: b.label })),
    teacherRemark: card.remarks?.teacher || 'Keep working hard.',
    headRemark: card.remarks?.head || 'Promising performance.',
    classTeacherName,
    generatedDate: new Date().toLocaleDateString(),
  });

  return {
    fileName: reportCardPdfFileName(student.name, card.term, card.year),
    buffer: Buffer.from(arrayBuffer),
    summary,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '6mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  /* ---------------- Auth & First-Run Setup ---------------- */
  app.get('/api/auth/public-info', (req, res) => {
    const db = getDb();
    const activeSchools = db.schools.filter((s) => s.status === 'active');
    const requestedId = typeof req.query?.schoolId === 'string' ? req.query.schoolId.trim() : '';
    const school =
      (requestedId ? db.schools.find((s) => s.id === requestedId) : undefined) ||
      activeSchools[0] ||
      getSchool(db);
    const envAdminConfigured = Boolean(getEnvAdminPasscode());
    const adminConfigured = envAdminConfigured || Boolean(school.admin.passwordHash);
    const publicSchools = (activeSchools.length ? activeSchools : [school]).map((s) => ({
      id: s.id,
      name: s.name,
      code: s.code,
      centreNumber: s.centreNumber,
      motto: s.motto,
      logo: s.logo && s.logo !== '/school-logo.webp' ? s.logo : DEFAULT_SCHOOL_LOGO,
      adminConfigured: envAdminConfigured || Boolean(s.admin.passwordHash),
    }));
    res.json({
      school: {
        id: school.id,
        name: school.name,
        code: school.code,
        centreNumber: school.centreNumber,
        motto: school.motto,
        logo: school.logo && school.logo !== '/school-logo.webp' ? school.logo : DEFAULT_SCHOOL_LOGO,
      },
      schools: publicSchools,
      adminConfigured,
      envAdminConfigured,
      googleAuthEnabled: true,
    });
  });

  app.post('/api/auth/google', async (req, res) => {
    const idToken = String(req.body?.idToken || '').trim();
    if (!idToken) {
      res.status(400).json({ error: 'Missing Google ID token.' });
      return;
    }

    const decoded = await verifyFirebaseIdToken(idToken);
    if (!decoded || !decoded.email) {
      res.status(401).json({
        error: 'Google sign-in could not be verified. Please ensure your Google account email is verified.',
      });
      return;
    }

    const verifiedEmail = decoded.email.trim().toLowerCase();
    const db = getDb();
    const school = getSchool(db, req.body?.schoolId ? String(req.body.schoolId) : undefined);

    const superAllowlist = parseEmailAllowlist(db.superAdmin.email, process.env.SUPER_ADMIN_GOOGLE_EMAIL);
    if (superAllowlist.includes(verifiedEmail)) {
      const sessionPayload = {
        role: 'super' as const,
        schoolId: school.id,
        homeSchoolId: school.id,
        name: db.superAdmin.name || decoded.name || 'System Owner',
        email: verifiedEmail,
        authProvider: 'google' as const,
      };
      addAudit(db, school.id, { ...sessionPayload, exp: Date.now() + 60000 }, 'Google sign-in (Super admin)', verifiedEmail);
      saveDb(db);
      res.json({ token: signToken(sessionPayload), session: sessionPayload });
      return;
    }

    if (school.status !== 'active') {
      res.status(403).json({ error: schoolStatusError(school.status) });
      return;
    }

    let adminAllowlist = parseEmailAllowlist(school.admin.email, process.env.ADMIN_GOOGLE_EMAIL);
    if (adminAllowlist.length === 0 && (!db.schools[0] || school.id === db.schools[0].id)) {
      adminAllowlist = ['grangermtambo44@gmail.com'];
    }

    if (adminAllowlist.includes(verifiedEmail)) {
      if (!school.admin.email) {
        school.admin.email = verifiedEmail;
      }
      const sessionPayload = {
        role: 'admin' as const,
        schoolId: school.id,
        homeSchoolId: school.id,
        name: school.admin.name || decoded.name || 'School Administrator',
        email: verifiedEmail,
        authProvider: 'google' as const,
      };
      addAudit(db, school.id, { ...sessionPayload, exp: Date.now() + 60000 }, 'Google sign-in (Administrator)', verifiedEmail);
      saveDb(db);
      res.json({ token: signToken(sessionPayload), session: sessionPayload });
      return;
    }

    res.status(403).json({
      error: 'This Google account is not authorized as an administrator for this school.',
    });
  });

  app.post('/api/auth/reset-admin-password-google', async (req, res) => {
    const idToken = String(req.body?.idToken || '').trim();
    const newPassword = String(req.body?.newPassword || '').trim();
    const confirmPassword =
      req.body?.confirmPassword !== undefined ? String(req.body.confirmPassword).trim() : newPassword;
    const nextUsername = req.body?.username !== undefined ? String(req.body.username).trim() : '';

    if (!idToken) {
      res.status(400).json({ error: 'Verify your Gmail account with Google first.' });
      return;
    }
    if (newPassword.length < 6) {
      res.status(400).json({ error: 'New password must be at least 6 characters.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      res.status(400).json({ error: 'New password and confirmation do not match.' });
      return;
    }
    if (nextUsername && nextUsername.length < 3) {
      res.status(400).json({ error: 'Username must be at least 3 characters.' });
      return;
    }

    const decoded = await verifyFirebaseIdToken(idToken);
    if (!decoded || !decoded.email) {
      res.status(401).json({
        error: 'Google verification could not be confirmed. Please verify your Gmail account again.',
      });
      return;
    }

    const verifiedEmail = decoded.email.trim().toLowerCase();
    const db = getDb();
    const school = getSchool(db, req.body?.schoolId ? String(req.body.schoolId) : undefined);

    const superAllowlist = parseEmailAllowlist(db.superAdmin.email, process.env.SUPER_ADMIN_GOOGLE_EMAIL);
    if (superAllowlist.includes(verifiedEmail)) {
      db.superAdmin.passwordHash = hashPassword(newPassword);
      if (nextUsername) db.superAdmin.username = nextUsername;
      const sessionPayload = {
        role: 'super' as const,
        schoolId: school.id,
        homeSchoolId: school.id,
        name: db.superAdmin.name || decoded.name || 'System Owner',
        email: verifiedEmail,
        authProvider: 'google' as const,
      };
      addAudit(db, school.id, { ...sessionPayload, exp: Date.now() + 60000 }, 'Super admin password reset via Gmail', verifiedEmail);
      saveDb(db);
      res.json({ token: signToken(sessionPayload), session: sessionPayload });
      return;
    }

    if (school.status !== 'active') {
      res.status(403).json({ error: schoolStatusError(school.status) });
      return;
    }

    let adminAllowlist = parseEmailAllowlist(school.admin.email, process.env.ADMIN_GOOGLE_EMAIL);
    if (adminAllowlist.length === 0 && (!db.schools[0] || school.id === db.schools[0].id)) {
      adminAllowlist = ['grangermtambo44@gmail.com'];
    }

    if (!adminAllowlist.includes(verifiedEmail)) {
      res.status(403).json({
        error: 'This Gmail account is not authorized to reset the administrator password for this school.',
      });
      return;
    }

    if (!school.admin.email) {
      school.admin.email = verifiedEmail;
    }
    if (nextUsername) {
      school.admin.username = nextUsername;
    }
    school.admin.passwordHash = hashPassword(newPassword);

    const sessionPayload = {
      role: 'admin' as const,
      schoolId: school.id,
      homeSchoolId: school.id,
      name: school.admin.name || decoded.name || 'School Administrator',
      email: verifiedEmail,
      authProvider: 'google' as const,
    };
    addAudit(
      db,
      school.id,
      { ...sessionPayload, exp: Date.now() + 60000 },
      'Administrator password reset via Gmail',
      verifiedEmail
    );
    saveDb(db);
    res.json({ token: signToken(sessionPayload), session: sessionPayload });
  });

  app.post('/api/auth/register-school', async (req, res) => {
    const db = getDb();
    const pendingCount = db.schools.filter((s) => s.status === 'pending').length;
    if (pendingCount >= 50) {
      res.status(429).json({ error: 'Too many pending school registrations. Please contact the portal owner.' });
      return;
    }

    const b = req.body || {};
    const name = String(b.name || '').trim();
    const rawCode = String(b.code || '').trim();
    const code = (rawCode || name.replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).toUpperCase() || 'SCH').slice(0, 12);
    const centreNumber = String(b.centreNumber || '').trim().slice(0, 24);
    const district = String(b.district || '').trim().slice(0, 80);
    const motto = String(b.motto || '').trim().slice(0, 160);
    const headteacher = String(b.headteacher || '').trim().slice(0, 120);
    const adminName = String(b.adminName || 'School Administrator').trim().slice(0, 120) || 'School Administrator';
    const adminUser = String(b.adminUser || '').trim();
    const adminPass = String(b.adminPass || '').trim();
    const confirmPassword = String(b.confirmPassword ?? adminPass).trim();

    if (name.length < 2 || name.length > 120) {
      res.status(400).json({ error: 'Enter a valid school name (2 to 120 characters).' });
      return;
    }
    if (adminUser.length < 3 || adminUser.length > 50) {
      res.status(400).json({ error: 'Admin username must be between 3 and 50 characters.' });
      return;
    }
    if (adminPass.length < 6 || adminPass.length > 128) {
      res.status(400).json({ error: 'Admin password must be between 6 and 128 characters.' });
      return;
    }
    if (adminPass !== confirmPassword) {
      res.status(400).json({ error: 'Password and confirmation do not match.' });
      return;
    }

    if (db.schools.some((s) => normStr(s.name) === normStr(name))) {
      res.status(409).json({ error: 'A school with this name already exists or is awaiting approval.' });
      return;
    }

    let rawAdminEmail = String(b.adminEmail || '').trim();
    const googleIdToken = String(b.googleIdToken || '').trim();
    if (googleIdToken) {
      const decoded = await verifyFirebaseIdToken(googleIdToken);
      if (decoded?.email) {
        rawAdminEmail = decoded.email.trim().toLowerCase();
      }
    }

    const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    let cleanEmails: string[] = [];
    if (rawAdminEmail) {
      if (rawAdminEmail.length > 240) {
        res.status(400).json({ error: 'Admin email list is too long.' });
        return;
      }
      for (const part of rawAdminEmail.split(/[,;]/)) {
        const em = part.trim().toLowerCase();
        if (!em) continue;
        if (!emailRe.test(em)) {
          res.status(400).json({ error: `Invalid email address: ${em}` });
          return;
        }
        cleanEmails.push(em);
      }
      cleanEmails = Array.from(new Set(cleanEmails));
    }

    const sid = uid('sch');
    const now = new Date().toISOString();
    const newSchool: SchoolRecord = {
      id: sid,
      name,
      code,
      centreNumber,
      motto,
      address: String(b.address || '').trim().slice(0, 160),
      district,
      email: String(b.email || cleanEmails[0] || '').trim().slice(0, 160),
      phone: String(b.phone || '').trim().slice(0, 40),
      headteacher,
      logo: DEFAULT_SCHOOL_LOGO,
      stamp: '',
      signature: '',
      primary: '#0F2D52',
      secondary: '#D4AF37',
      status: 'pending',
      createdAt: now,
      limits: { students: 1000, teachers: 60, storage: 250, years: 4 },
      admin: {
        name: adminName,
        username: adminUser,
        passwordHash: hashPassword(adminPass),
        email: cleanEmails.join(', '),
      },
      settings: {
        academicYear: '2026/2027',
        term: 'Term 1',
        examType: 'Mid-Term',
        examName: 'Mid-Term Examination',
        contactLine: district ? `${district}` : 'Add your address and phone in Portal settings',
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

    db.schools.push(newSchool);
    const sData = emptySchoolData();
    seedDefaultSubjectsAndClasses(sData);
    sData.audit = [
      {
        id: uid('a'),
        at: now,
        by: adminName,
        role: 'admin',
        action: 'School registration submitted',
        detail: `${newSchool.name} (${newSchool.code}) awaiting owner approval`,
      },
    ];
    db.schoolData[sid] = sData;
    if (db.schools[0]) {
      addAudit(
        db,
        db.schools[0].id,
        null,
        'New school pending approval',
        `${newSchool.name} (${newSchool.code}) submitted by ${adminName}`
      );
    }
    saveDb(db);

    res.status(201).json({
      ok: true,
      school: {
        id: newSchool.id,
        name: newSchool.name,
        code: newSchool.code,
        status: newSchool.status,
      },
      message: `${newSchool.name} has been submitted and is waiting for the portal owner to approve it.`,
    });
  });

  app.post('/api/auth/setup-admin', (req, res) => {
    const db = getDb();
    const school = getSchool(db, req.body?.schoolId ? String(req.body.schoolId) : undefined);
    if (school.status !== 'active') {
      res.status(403).json({ error: schoolStatusError(school.status) });
      return;
    }
    if (getEnvAdminPasscode() || school.admin.passwordHash) {
      res.status(409).json({
        error: 'Administrator password is already configured. Please sign in with your password.',
      });
      return;
    }
    const name = String(req.body?.name || 'School Administrator').trim();
    const username = String(req.body?.username || 'admin').trim();
    const password = String(req.body?.password || '').trim();
    const confirmPassword = String(req.body?.confirmPassword ?? password).trim();

    if (username.length < 3) {
      res.status(400).json({ error: 'Username must be at least 3 characters.' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }
    if (password !== confirmPassword) {
      res.status(400).json({ error: 'Passwords do not match.' });
      return;
    }

    school.admin.name = name || 'School Administrator';
    school.admin.username = username;
    school.admin.passwordHash = hashPassword(password);

    const sessionPayload = {
      role: 'admin' as const,
      schoolId: school.id,
      homeSchoolId: school.id,
      name: school.admin.name,
    };
    addAudit(db, school.id, { ...sessionPayload, exp: Date.now() + 60000 }, 'Administrator setup completed', username);
    saveDb(db);

    const token = signToken(sessionPayload);
    res.json({ token, session: sessionPayload });
  });

  app.post('/api/auth/login', (req, res) => {
    const role = String(req.body?.role || 'admin').trim();
    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '').trim();
    const uClean = username.toLowerCase().trim();
    const uDigits = username.replace(/\D/g, '');

    if (!username || (role !== 'student' && !password)) {
      res.status(400).json({
        error: role === 'student' ? 'Enter your unique exam number.' : 'Enter both your username and password.',
      });
      return;
    }

    const db = getDb();
    const school = getSchool(db, req.body?.schoolId ? String(req.body.schoolId) : undefined);
    const data = getSchoolData(db, school.id);

    if (role === 'admin') {
      const envSuper = getEnvSuperPasscode();
      const superMatchEnv =
        envSuper &&
        username.toLowerCase() === String(db.superAdmin.username).toLowerCase() &&
        timingSafeEqualString(password, envSuper);
      const superMatchHash =
        !envSuper &&
        db.superAdmin.passwordHash &&
        username.toLowerCase() === String(db.superAdmin.username).toLowerCase() &&
        verifyPassword(password, db.superAdmin.passwordHash);

      if (superMatchEnv || superMatchHash) {
        const sessionPayload = {
          role: 'super' as const,
          schoolId: school.id,
          homeSchoolId: school.id,
          name: db.superAdmin.name || 'Super administrator',
        };
        res.json({ token: signToken(sessionPayload), session: sessionPayload });
        return;
      }

      if (school.status !== 'active') {
        res.status(403).json({ error: schoolStatusError(school.status) });
        return;
      }

      const envAdmin = getEnvAdminPasscode();
      if (!envAdmin && !school.admin.passwordHash) {
        res.status(400).json({
          error: 'Administrator password has not been set up yet. Complete the first-run setup below.',
        });
        return;
      }

      const adminUserMatches =
        username.toLowerCase() === String(school.admin.username).toLowerCase() ||
        (Boolean(school.admin.email) &&
          parseEmailAllowlist(school.admin.email).includes(username.toLowerCase())) ||
        (Boolean(envAdmin) && username.toLowerCase() === 'admin');
      const adminPassMatches = school.admin.passwordHash
        ? verifyPassword(password, school.admin.passwordHash)
        : envAdmin
          ? timingSafeEqualString(password, envAdmin)
          : false;

      if (adminUserMatches && adminPassMatches) {
        const sessionPayload = {
          role: 'admin' as const,
          schoolId: school.id,
          homeSchoolId: school.id,
          name: school.admin.name || 'Administrator',
        };
        res.json({ token: signToken(sessionPayload), session: sessionPayload });
        return;
      }

      res.status(401).json({
        error: 'Those sign-in details do not match. Check the username and password, then try again.',
      });
      return;
    }

    if (school.status !== 'active') {
      res.status(403).json({ error: schoolStatusError(school.status) });
      return;
    }

    if (role === 'teacher') {
      const teacher = data.teachers.find(
        (t) => String(t.username || '').toLowerCase().trim() === uClean
      );
      if (teacher && teacher.status !== 'suspended' && verifyPassword(password, teacher.passwordHash)) {
        const sessionPayload = {
          role: 'teacher' as const,
          schoolId: school.id,
          id: teacher.id,
          name: teacher.name,
        };
        res.json({ token: signToken(sessionPayload), session: sessionPayload });
        return;
      }
    } else if (role === 'student') {
      const hasLetter = /[a-z]/i.test(uClean);
      const student = data.students.find((st) => {
        if (st.status === 'archived') return false;
        if (st.credentials && st.credentials.active === false) return false;
        const stExam = String(st.examNo || '').toLowerCase().trim();
        const stUser = String(st.credentials?.username || '').toLowerCase().trim();
        if (stUser && stUser === uClean) return true;
        if (hasLetter && stExam && stExam === uClean) return true;
        if (hasLetter && stExam && !/[a-z]/i.test(stExam)) {
          const nameLetters = String(st.name || '').toLowerCase().replace(/[^a-z]/g, '');
          const stDigits = stExam.replace(/\D/g, '');
          const typedLetters = uClean.replace(/[^a-z]/g, '');
          if (
            stDigits &&
            uDigits === stDigits &&
            typedLetters.length === 1 &&
            nameLetters.includes(typedLetters)
          ) {
            return true;
          }
        }
        return false;
      });
      if (student) {
        const sessionPayload = {
          role: 'student' as const,
          schoolId: school.id,
          id: student.id,
          studentId: student.id,
          name: student.name,
        };
        res.json({ token: signToken(sessionPayload), session: sessionPayload });
        return;
      }
      res.status(401).json({
        error: 'Unique exam number not found. Check your assigned exam number (e.g. 1001C) and try again.',
      });
      return;
    } else if (role === 'parent') {

      const parent = data.parents.find(
        (p) =>
          String(p.username).toLowerCase() === uClean ||
          (uDigits.length >= 7 && String(p.phone || '').replace(/\D/g, '').endsWith(uDigits.slice(-9)))
      );
      if (parent && parent.active && verifyPassword(password, parent.passwordHash)) {
        const sessionPayload = {
          role: 'parent' as const,
          schoolId: school.id,
          id: parent.id,
          studentId: parent.studentId,
          name: parent.name,
        };
        res.json({ token: signToken(sessionPayload), session: sessionPayload });
        return;
      }
    }

    res.status(401).json({
      error: 'Those sign-in details do not match. Check the username and password, then try again.',
    });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    res.json({ session: req.session });
  });

  app.post('/api/auth/change-password', requireAuth, (req: AuthedRequest, res) => {
    const session = req.session!;
    const db = getDb();
    const school = getSchool(db, session.schoolId);
    const data = getSchoolData(db, school.id);

    const currentPassword = String(req.body?.currentPassword || '').trim();
    const nextPassword = String(req.body?.newPassword || '').trim();
    const confirmPassword = req.body?.confirmPassword !== undefined ? String(req.body.confirmPassword).trim() : nextPassword;
    const nextUsername = req.body?.username !== undefined ? String(req.body.username).trim() : undefined;
    const nextName = req.body?.name !== undefined ? String(req.body.name).trim() : undefined;

    const isGoogleAdminSession =
      session.role === 'admin' && session.authProvider === 'google';

    if (!currentPassword && !isGoogleAdminSession) {
      res.status(400).json({ error: 'Enter your current password to save changes.' });
      return;
    }
    if (nextPassword && nextPassword.length < 6) {
      res.status(400).json({ error: 'New password must be at least 6 characters.' });
      return;
    }
    if (nextPassword && nextPassword !== confirmPassword) {
      res.status(400).json({ error: 'New password and confirmation do not match.' });
      return;
    }

    if (session.role === 'super') {
      const envSuper = getEnvSuperPasscode();
      const valid =
        session.authProvider === 'google' ||
        (envSuper
          ? timingSafeEqualString(currentPassword, envSuper)
          : verifyPassword(currentPassword, db.superAdmin.passwordHash));
      if (!valid) {
        res.status(400).json({ error: 'Current password is incorrect.' });
        return;
      }
      if (nextPassword && envSuper) {
        res.status(400).json({ error: 'Super administrator password is managed via SUPER_ADMIN_PASSCODE secret.' });
        return;
      }
      if (nextName) db.superAdmin.name = nextName;
      if (nextUsername) db.superAdmin.username = nextUsername;
      if (nextPassword) db.superAdmin.passwordHash = hashPassword(nextPassword);
      addAudit(db, school.id, session, 'Update super administrator account', db.superAdmin.username);
      saveDb(db);
      const updatedSession = { ...session, name: db.superAdmin.name };
      res.json({ ok: true, token: signToken(updatedSession), session: updatedSession });
      return;
    }

    if (session.role === 'admin') {
      const envAdmin = getEnvAdminPasscode();
      const valid = isGoogleAdminSession
        ? true
        : school.admin.passwordHash
          ? verifyPassword(currentPassword, school.admin.passwordHash)
          : envAdmin
            ? timingSafeEqualString(currentPassword, envAdmin)
            : false;
      if (!valid) {
        res.status(400).json({ error: 'Current password is incorrect.' });
        return;
      }
      if (nextName) school.admin.name = nextName;
      if (nextUsername) {
        if (nextUsername.length < 3) {
          res.status(400).json({ error: 'Username must be at least 3 characters.' });
          return;
        }
        school.admin.username = nextUsername;
      }
      if (nextPassword) school.admin.passwordHash = hashPassword(nextPassword);
      addAudit(db, school.id, session, 'Update administrator account', school.admin.username);
      saveDb(db);
      const updatedSession = { ...session, name: school.admin.name };
      res.json({ ok: true, token: signToken(updatedSession), session: updatedSession });
      return;
    }

    if (session.role === 'teacher') {
      const teacher = data.teachers.find((t) => t.id === session.id);
      if (!teacher || !verifyPassword(currentPassword, teacher.passwordHash)) {
        res.status(400).json({ error: 'Current password is incorrect.' });
        return;
      }
      if (nextUsername) {
        const clash = data.teachers.some(
          (t) => t.id !== teacher.id && String(t.username).toLowerCase() === nextUsername.toLowerCase()
        );
        if (clash) {
          res.status(400).json({ error: 'That username is already taken.' });
          return;
        }
        teacher.username = nextUsername;
      }
      if (nextPassword) teacher.passwordHash = hashPassword(nextPassword);
      addAudit(db, school.id, session, 'Teacher updated own login', teacher.name);
      saveDb(db);
      res.json({ ok: true });
      return;
    }

    if (session.role === 'student') {
      const student = data.students.find((s) => s.id === session.id);
      if (!student || !verifyPassword(currentPassword, student.credentials.passwordHash)) {
        res.status(400).json({ error: 'Current password is incorrect.' });
        return;
      }
      if (nextUsername) {
        const clash = data.students.some(
          (s) =>
            s.id !== student.id &&
            s.credentials &&
            String(s.credentials.username).toLowerCase() === nextUsername.toLowerCase()
        );
        if (clash) {
          res.status(400).json({ error: 'That username is already taken.' });
          return;
        }
        student.credentials.username = nextUsername;
      }
      if (nextPassword) student.credentials.passwordHash = hashPassword(nextPassword);
      addAudit(db, school.id, session, 'Student updated own login', student.name);
      saveDb(db);
      res.json({ ok: true });
      return;
    }

    res.status(403).json({ error: 'Cannot update credentials for this role.' });
  });

  /* ---------------- Portal State ---------------- */
  app.get('/api/portal/state', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    res.json(sanitizePortalState(db, req.session!));
  });

  /* ---------------- School Profile & Grading (Admin/Super) ---------------- */
  app.put('/api/portal/school/profile', requireAuth, requireRoles('admin', 'super'), (req: AuthedRequest, res) => {
    const db = getDb();
    const school = getSchool(db, req.session!.schoolId);
    const b = req.body || {};

    if (b.logo !== undefined && !isSafeImageDataUrl(b.logo)) {
      res.status(400).json({ error: 'Invalid logo image format.' });
      return;
    }
    if (b.stamp !== undefined && !isSafeImageDataUrl(b.stamp)) {
      res.status(400).json({ error: 'Invalid stamp image format.' });
      return;
    }
    if (b.signature !== undefined && !isSafeImageDataUrl(b.signature)) {
      res.status(400).json({ error: 'Invalid signature image format.' });
      return;
    }

    if (typeof b.name === 'string' && b.name.trim()) school.name = b.name.trim();
    if (typeof b.code === 'string') school.code = b.code.trim() || school.code;
    if (typeof b.centreNumber === 'string') school.centreNumber = b.centreNumber.trim();
    if (typeof b.headteacher === 'string') school.headteacher = b.headteacher.trim();
    if (typeof b.motto === 'string') school.motto = b.motto.trim();
    if (typeof b.district === 'string') school.district = b.district.trim();
    if (typeof b.address === 'string') school.address = b.address.trim();
    if (typeof b.phone === 'string') school.phone = b.phone.trim();
    if (typeof b.email === 'string') school.email = b.email.trim();
    if (b.logo !== undefined) school.logo = b.logo;
    if (b.stamp !== undefined) school.stamp = b.stamp;
    if (b.signature !== undefined) school.signature = b.signature;

    school.settings = {
      ...school.settings,
      contactLine: typeof b.contactLine === 'string' ? b.contactLine.trim() : school.settings.contactLine,
      examName: typeof b.examName === 'string' ? b.examName.trim() : school.settings.examName,
      academicYear: typeof b.academicYear === 'string' ? b.academicYear.trim() : school.settings.academicYear,
      term: typeof b.term === 'string' && b.term.trim() ? b.term.trim() : school.settings.term,
      examType: typeof b.examType === 'string' && b.examType.trim() ? b.examType.trim() : school.settings.examType,
      showStamp: typeof b.showStamp === 'boolean' ? b.showStamp : school.settings.showStamp,
      showSignature: typeof b.showSignature === 'boolean' ? b.showSignature : school.settings.showSignature,
      passwordNeverExpires: true,
      theme: b.theme === 'dark' || b.theme === 'light' ? b.theme : school.settings.theme,
    };

    addAudit(db, school.id, req.session!, 'Update school profile', school.name);
    saveDb(db);
    res.json(sanitizePortalState(db, req.session!));
  });

  app.put('/api/portal/school/admin-google', requireAuth, requireRoles('admin', 'super'), (req: AuthedRequest, res) => {
    const db = getDb();
    const school = getSchool(db, req.session!.schoolId);
    const rawEmail = String(req.body?.email || '').trim();
    if (rawEmail.length > 240) {
      res.status(400).json({ error: 'Email list is too long.' });
      return;
    }
    const emails = parseEmailAllowlist(rawEmail);
    const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    for (const em of emails) {
      if (!emailRe.test(em)) {
        res.status(400).json({ error: `Invalid email address: ${em}` });
        return;
      }
    }
    school.admin.email = emails.join(', ');
    if (typeof req.body?.name === 'string' && req.body.name.trim()) {
      school.admin.name = req.body.name.trim().slice(0, 120);
    }
    addAudit(db, school.id, req.session!, 'Update authorized Google admin email', school.admin.email || 'cleared');
    saveDb(db);
    res.json(sanitizePortalState(db, req.session!));
  });

  app.put('/api/portal/school/grading', requireAuth, requireRoles('admin', 'super'), (req: AuthedRequest, res) => {
    const db = getDb();
    const school = getSchool(db, req.session!.schoolId);
    const { grading, passMark, minPasses, pointsCap } = req.body || {};
    const problem = validateScaleBands(grading);
    if (problem) {
      res.status(400).json({ error: problem });
      return;
    }
    school.settings = {
      ...school.settings,
      grading,
      passMark: Math.max(1, Math.min(100, Number(passMark) || 40)),
      minPasses: Math.max(1, Math.min(12, Number(minPasses) || 6)),
      pointsCap: Math.max(6, Math.min(99, Number(pointsCap) || 40)),
      passwordNeverExpires: true,
    };
    addAudit(db, school.id, req.session!, 'Update grading system', `${grading.length} bands`);
    saveDb(db);
    res.json(sanitizePortalState(db, req.session!));
  });

  /* ---------------- Students ---------------- */
  app.post('/api/portal/students', requireAuth, requireRoles('admin', 'super'), (req: AuthedRequest, res) => {
    const db = getDb();
    const school = getSchool(db, req.session!.schoolId);
    const data = getSchoolData(db, school.id);
    const b = req.body || {};

    const name = String(b.name || '').toUpperCase().trim();
    const classId = String(b.classId || '').trim();
    const cls = data.classes.find((c) => c.id === classId);
    if (!name || !cls) {
      res.status(400).json({ error: 'Student full name and valid class are required.' });
      return;
    }
    if (b.photo && !isSafeImageDataUrl(b.photo)) {
      res.status(400).json({ error: 'Invalid photo format.' });
      return;
    }

    const adm = nextAdmNumber(data);
    const examNo = uniqueStudentExamNo(b.examNo, 1000 + adm, name, data);
    const username = examNo;
    const issuedPassword = generatePassword(8);

    const st: StudentRecord = {
      id: uid('stu'),
      admNo: String(b.admNo || `${school.code}/${String(adm).padStart(3, '0')}`).trim(),
      examNo,
      name,
      gender: String(b.gender || 'F').toUpperCase().slice(0, 1),
      dob: String(b.dob || ''),
      classId: cls.id,
      stream: cls.stream,
      parentName: String(b.parentName || '').trim(),
      parentPhone: String(b.parentPhone || '').trim(),
      parentEmail: String(b.parentEmail || '').trim(),
      photo: String(b.photo || ''),
      status: b.status === 'archived' ? 'archived' : 'active',
      archived: b.status === 'archived',
      credentials: {
        username,
        passwordHash: hashPassword(issuedPassword),
        active: true,
      },
      createdAt: new Date().toISOString(),
    };
    data.students.push(st);
    if (st.parentName || st.parentPhone) {
      const parentPass = generatePassword(8);
      data.parents.push({
        id: uid('par'),
        name: st.parentName,
        studentId: st.id,
        phone: st.parentPhone,
        username: uniqueUsername(`p${examNo}`, data),
        passwordHash: hashPassword(parentPass),
        active: true,
        createdAt: new Date().toISOString(),
      });
    }
    addAudit(db, school.id, req.session!, 'Add student', st.name);
    saveDb(db);
    res.json({
      issuedCredential: { username, password: issuedPassword, name: st.name, className: cls.name },
      state: sanitizePortalState(db, req.session!),
    });
  });

  app.post('/api/portal/students/import', requireAuth, requireRoles('admin', 'super'), (req: AuthedRequest, res) => {
    const db = getDb();
    const school = getSchool(db, req.session!.schoolId);
    const data = getSchoolData(db, school.id);
    const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
    const issued: Array<{ name: string; username: string; password: string }> = [];
    let skipped = 0;

    for (const r of rows) {
      const nm = String(r?.name || '').toUpperCase().trim();
      if (!nm) {
        skipped++;
        continue;
      }
      const clsName = String(r?.class || '').trim();
      const n = normStr(clsName);
      let cls = data.classes.find((c) => normStr(c.name) === n);
      if (!cls && n) {
        const m = n.match(/form?([1-4])?([a-z])?/);
        if (m) {
          const level = Number(m[1] || 1);
          const stream = (m[2] || 'A').toUpperCase();
          cls = data.classes.find(
            (c) => Number(c.level) === level && String(c.stream).toUpperCase() === stream
          );
          if (!cls) {
            const subIds = data.subjects
              .filter((s) => ['English', 'Chichewa', 'Mathematics', 'Biology', 'Geography'].includes(s.name))
              .map((s) => s.id);
            cls = { id: uid('cls'), name: `Form ${level}${stream}`, level, stream, teacherId: '', subjects: subIds };
            data.classes.push(cls);
          }
        }
      }
      if (!cls) cls = data.classes[0];
      if (!cls) {
        skipped++;
        continue;
      }

      const adm = nextAdmNumber(data);
      const examNo = uniqueStudentExamNo(r.examNo, 1000 + adm, nm, data);
      const username = examNo;
      const pwd = generatePassword(8);
      const st: StudentRecord = {
        id: uid('stu'),
        admNo: String(r.admNo || `${school.code}/${String(adm).padStart(3, '0')}`).trim(),
        examNo,
        name: nm,
        gender: String(r.gender || 'F').toUpperCase().slice(0, 1),
        dob: String(r.dob || ''),
        classId: cls.id,
        stream: cls.stream,
        parentName: String(r.parent || '').trim(),
        parentPhone: String(r.phone || '').trim(),
        parentEmail: String(r.email || '').trim(),
        photo: '',
        status: 'active',
        archived: false,
        credentials: { username, passwordHash: hashPassword(pwd), active: true },
        createdAt: new Date().toISOString(),
      };
      data.students.push(st);
      if (st.parentName || st.parentPhone) {
        data.parents.push({
          id: uid('par'),
          name: st.parentName,
          studentId: st.id,
          phone: st.parentPhone,
          username: uniqueUsername(`p${examNo}`, data),
          passwordHash: hashPassword(generatePassword(8)),
          active: true,
          createdAt: new Date().toISOString(),
        });
      }
      issued.push({ name: st.name, username, password: pwd });
    }

    addAudit(db, school.id, req.session!, 'Import students', `${issued.length} added, ${skipped} skipped`);
    saveDb(db);
    res.json({ added: issued.length, skipped, issued, state: sanitizePortalState(db, req.session!) });
  });

  app.put('/api/portal/students/:id', requireAuth, requireRoles('admin', 'super'), (req: AuthedRequest, res) => {
    const db = getDb();
    const school = getSchool(db, req.session!.schoolId);
    const data = getSchoolData(db, school.id);
    const st = data.students.find((s) => s.id === req.params.id);
    if (!st) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    const b = req.body || {};
    if (b.photo !== undefined && !isSafeImageDataUrl(b.photo)) {
      res.status(400).json({ error: 'Invalid photo format.' });
      return;
    }
    if (typeof b.name === 'string' && b.name.trim()) st.name = b.name.toUpperCase().trim();
    if (typeof b.classId === 'string') {
      const cls = data.classes.find((c) => c.id === b.classId);
      if (cls) {
        st.classId = cls.id;
        st.stream = cls.stream;
      }
    }
    if (typeof b.admNo === 'string') st.admNo = b.admNo.trim();
    if (typeof b.examNo === 'string') {
      const nextExam = uniqueStudentExamNo(b.examNo.trim() || undefined, 1001, st.name, data, st.id);
      st.examNo = nextExam;
      if (st.credentials) {
        st.credentials.username = nextExam;
      }
    }
    if (typeof b.gender === 'string') st.gender = b.gender.toUpperCase().slice(0, 1);
    if (typeof b.dob === 'string') st.dob = b.dob;
    if (typeof b.parentName === 'string') st.parentName = b.parentName.trim();
    if (typeof b.parentPhone === 'string') st.parentPhone = b.parentPhone.trim();
    if (typeof b.parentEmail === 'string') st.parentEmail = b.parentEmail.trim();
    if (b.photo !== undefined) st.photo = b.photo;
    if (b.status === 'active' || b.status === 'archived') {
      st.status = b.status;
      st.archived = b.status === 'archived';
    }
    addAudit(db, school.id, req.session!, 'Edit student', st.name);
    saveDb(db);
    res.json(sanitizePortalState(db, req.session!));
  });

  app.delete('/api/portal/students/:id', requireAuth, requireRoles('admin', 'super'), (req: AuthedRequest, res) => {
    const db = getDb();
    const school = getSchool(db, req.session!.schoolId);
    const data = getSchoolData(db, school.id);
    const st = data.students.find((s) => s.id === req.params.id);
    if (!st) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    createBackup(db, school.id, req.session!.name, `Before deleting ${st.name}`);
    data.students = data.students.filter((s) => s.id !== st.id);
    data.marks = data.marks.filter((m) => m.studentId !== st.id);
    data.reportCards = data.reportCards.filter((c) => c.studentId !== st.id);
    data.parents = data.parents.filter((p) => p.studentId !== st.id);
    addAudit(db, school.id, req.session!, 'Delete student', st.name);
    saveDb(db);
    res.json(sanitizePortalState(db, req.session!));
  });

  app.post('/api/portal/students/bulk-delete', requireAuth, requireRoles('admin', 'super'), (req: AuthedRequest, res) => {
    const db = getDb();
    const school = getSchool(db, req.session!.schoolId);
    const data = getSchoolData(db, school.id);
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String) : [];
    if (!ids.length) {
      res.status(400).json({ error: 'No students selected.' });
      return;
    }
    createBackup(db, school.id, req.session!.name, `Before bulk student delete (${ids.length})`);
    const idSet = new Set(ids);
    data.marks = data.marks.filter((m) => !idSet.has(m.studentId));
    data.reportCards = data.reportCards.filter((c) => !idSet.has(c.studentId));
    data.parents = data.parents.filter((p) => !idSet.has(p.studentId));
    data.students = data.students.filter((s) => !idSet.has(s.id));
    addAudit(db, school.id, req.session!, 'Bulk delete students', `${ids.length} records removed`);
    saveDb(db);
    res.json(sanitizePortalState(db, req.session!));
  });

  app.post('/api/portal/students/:id/reset-password', requireAuth, requireRoles('admin', 'super'), (req: AuthedRequest, res) => {
    const db = getDb();
    const school = getSchool(db, req.session!.schoolId);
    const data = getSchoolData(db, school.id);
    const st = data.students.find((s) => s.id === req.params.id);
    if (!st) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    const newPassword = generatePassword(8);
    st.credentials.passwordHash = hashPassword(newPassword);
    addAudit(db, school.id, req.session!, 'Reset student password', st.name);
    saveDb(db);
    res.json({ username: st.credentials.username, password: newPassword, state: sanitizePortalState(db, req.session!) });
  });

  app.post('/api/portal/logins/generate-all', requireAuth, requireRoles('admin', 'super'), (req: AuthedRequest, res) => {
    const db = getDb();
    const school = getSchool(db, req.session!.schoolId);
    const data = getSchoolData(db, school.id);
    const kind = String(req.body?.kind || 'student').trim();
    const regenerateAll = Boolean(req.body?.regenerateAll);
    const generated: Array<{
      id: string;
      name: string;
      group: string;
      examNo: string;
      username: string;
      password?: string;
    }> = [];
    let updatedCount = 0;

    if (kind === 'teacher') {
      const taken = new Set<string>(
        data.students
          .map((s) => String(s.credentials?.username || '').toLowerCase())
          .filter(Boolean)
      );
      // Reserve existing unique teacher usernames first when keeping existing accounts permanent
      if (!regenerateAll) {
        data.teachers.forEach((t) => {
          const existingU = String(t.username || '').trim();
          if (existingU && !taken.has(existingU.toLowerCase())) {
            taken.add(existingU.toLowerCase());
          }
        });
      }
      data.teachers.forEach((t, idx) => {
        const existingU = String(t.username || '').trim();
        let candidate = existingU;
        if (regenerateAll || !candidate) {
          const cleanParts = String(t.name || `teacher${idx + 1}`)
            .toLowerCase()
            .replace(/[^a-z\s]/g, ' ')
            .trim()
            .split(/\s+/)
            .filter(Boolean);
          const base =
            cleanParts.length >= 2
              ? `${cleanParts[0][0]}.${cleanParts[cleanParts.length - 1]}`
              : cleanParts[0] || `teacher${idx + 1}`;
          candidate = base;
          let i = 2;
          while (taken.has(candidate.toLowerCase())) {
            candidate = `${base}${i}`;
            i++;
          }
          taken.add(candidate.toLowerCase());
          if (t.username !== candidate) {
            t.username = candidate;
            updatedCount++;
          }
        }
        let issuedPwd: string | undefined;
        if (!t.passwordHash) {
          issuedPwd = generatePassword(8);
          t.passwordHash = hashPassword(issuedPwd);
          updatedCount++;
        }
        generated.push({
          id: t.id,
          name: t.name,
          group: t.subject || 'Teacher',
          examNo: candidate,
          username: candidate,
          ...(issuedPwd ? { password: issuedPwd } : {}),
        });
      });
      addAudit(
        db,
        school.id,
        req.session!,
        regenerateAll ? 'Regenerate all teacher usernames' : 'Generate missing teacher usernames',
        `${generated.length} accounts processed (${updatedCount} updated)`
      );
    } else {
      const taken = new Set<string>(
        data.teachers.map((t) => String(t.username || '').toLowerCase()).filter(Boolean)
      );
      const activeStudents = data.students.filter((s) => s.status !== 'archived');
      activeStudents.forEach((st, idx) => {
        let candidate = formatStudentExamNo(st.examNo, 1001 + idx, st.name);
        let offset = 1;
        while (taken.has(candidate.toLowerCase())) {
          candidate = formatStudentExamNo('', 1001 + idx + offset, st.name);
          offset++;
        }
        taken.add(candidate.toLowerCase());

        if (st.examNo !== candidate) {
          st.examNo = candidate;
          updatedCount++;
        }
        if (!st.credentials) {
          st.credentials = {
            username: candidate,
            passwordHash: hashPassword(generatePassword(8)),
            active: true,
          };
          updatedCount++;
        } else {
          if (st.credentials.username !== candidate) {
            st.credentials.username = candidate;
            updatedCount++;
          }
          if (st.credentials.active === undefined) {
            st.credentials.active = true;
          }
          if (!st.credentials.passwordHash) {
            st.credentials.passwordHash = hashPassword(generatePassword(8));
          }
        }

        const clsName = data.classes.find((c) => c.id === st.classId)?.name || '—';
        generated.push({
          id: st.id,
          name: st.name,
          group: clsName,
          examNo: st.examNo,
          username: st.credentials.username,
        });
      });
      addAudit(db, school.id, req.session!, 'Generate all student usernames', `${generated.length} student numbers ready`);
    }

    saveDb(db);
    res.json({
      updatedCount,
      generated,
      state: sanitizePortalState(db, req.session!),
    });
  });

  app.post('/api/portal/students/:id/toggle-active', requireAuth, requireRoles('admin', 'super'), (req: AuthedRequest, res) => {
    const db = getDb();
    const school = getSchool(db, req.session!.schoolId);
    const data = getSchoolData(db, school.id);
    const st = data.students.find((s) => s.id === req.params.id);
    if (!st) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    st.credentials.active = st.credentials.active === false;
    addAudit(db, school.id, req.session!, 'Toggle student login', `${st.name}: ${st.credentials.active ? 'enabled' : 'disabled'}`);
    saveDb(db);
    res.json(sanitizePortalState(db, req.session!));
  });

  app.post('/api/portal/student/photo', requireAuth, requireRoles('student'), (req: AuthedRequest, res) => {
    const db = getDb();
    const school = getSchool(db, req.session!.schoolId);
    const data = getSchoolData(db, school.id);
    const st = data.students.find((s) => s.id === req.session!.id);
    if (!st) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    if (!isSafeImageDataUrl(req.body?.photo)) {
      res.status(400).json({ error: 'Invalid photo format.' });
      return;
    }
    st.photo = req.body.photo;
    saveDb(db);
    res.json(sanitizePortalState(db, req.session!));
  });

  /* ---------------- Classes, Subjects & Assignments ---------------- */
  app.post('/api/portal/classes', requireAuth, requireRoles('admin', 'super'), (req: AuthedRequest, res) => {
    const db = getDb();
    const school = getSchool(db, req.session!.schoolId);
    const data = getSchoolData(db, school.id);
    const name = String(req.body?.name || '').trim();
    if (!name) {
      res.status(400).json({ error: 'Class name is required.' });
      return;
    }
    const cls = {
      id: uid('cls'),
      name,
      level: Math.max(1, Math.min(4, Number(req.body?.level) || 1)),
      stream: String(req.body?.stream || 'A').slice(0, 3),
      teacherId: String(req.body?.teacherId || ''),
      subjects: Array.isArray(req.body?.subjects) ? req.body.subjects.map(String) : [],
    };
    data.classes.push(cls);
    addAudit(db, school.id, req.session!, 'Add class', cls.name);
    saveDb(db);
    res.json(sanitizePortalState(db, req.session!));
  });

  app.put('/api/portal/classes/:id', requireAuth, requireRoles('admin', 'super'), (req: AuthedRequest, res) => {
    const db = getDb();
    const school = getSchool(db, req.session!.schoolId);
    const data = getSchoolData(db, school.id);
    const cls = data.classes.find((c) => c.id === req.params.id);
    if (!cls) {
      res.status(404).json({ error: 'Class not found.' });
      return;
    }
    const b = req.body || {};
    if (typeof b.name === 'string' && b.name.trim()) cls.name = b.name.trim();
    if (b.level !== undefined) cls.level = Math.max(1, Math.min(4, Number(b.level) || 1));
    if (typeof b.stream === 'string') cls.stream = b.stream.slice(0, 3);
    if (typeof b.teacherId === 'string') cls.teacherId = b.teacherId;
    if (Array.isArray(b.subjects)) {
      cls.subjects = b.subjects.map(String);
      data.assignments = data.assignments.filter(
        (a) => !(a.classId === cls.id && !cls.subjects.includes(a.subjectId))
      );
    }
    addAudit(db, school.id, req.session!, 'Edit class', cls.name);
    saveDb(db);
    res.json(sanitizePortalState(db, req.session!));
  });

  app.delete('/api/portal/classes/:id', requireAuth, requireRoles('admin', 'super'), (req: AuthedRequest, res) => {
    const db = getDb();
    const school = getSchool(db, req.session!.schoolId);
    const data = getSchoolData(db, school.id);
    if (data.students.some((s) => s.classId === req.params.id && s.status !== 'archived')) {
      res.status(400).json({ error: 'Move the students out of this class before deleting it.' });
      return;
    }
    data.classes = data.classes.filter((c) => c.id !== req.params.id);
    data.assignments = data.assignments.filter((a) => a.classId !== req.params.id);
    addAudit(db, school.id, req.session!, 'Delete class', req.params.id);
    saveDb(db);
    res.json(sanitizePortalState(db, req.session!));
  });

  app.post('/api/portal/subjects', requireAuth, requireRoles('admin', 'super'), (req: AuthedRequest, res) => {
    const db = getDb();
    const school = getSchool(db, req.session!.schoolId);
    const data = getSchoolData(db, school.id);
    const name = String(req.body?.name || '').trim();
    const code = String(req.body?.code || '').trim();
    if (!name) {
      res.status(400).json({ error: 'Enter a subject name.' });
      return;
    }
    data.subjects.push({ id: uid('sub'), name, code: code || name.slice(0, 3).toUpperCase() });
    addAudit(db, school.id, req.session!, 'Add subject', name);
    saveDb(db);
    res.json(sanitizePortalState(db, req.session!));
  });

  app.post('/api/portal/subjects/bulk', requireAuth, requireRoles('admin', 'super'), (req: AuthedRequest, res) => {
    const db = getDb();
    const school = getSchool(db, req.session!.schoolId);
    const data = getSchoolData(db, school.id);
    const names = Array.isArray(req.body?.names) ? req.body.names.map((x: unknown) => String(x).trim()).filter(Boolean) : [];
    let added = 0;
    for (const n of names) {
      if (!data.subjects.some((s) => normStr(s.name) === normStr(n))) {
        data.subjects.push({ id: uid('sub'), name: n, code: n.slice(0, 3).toUpperCase() });
        added++;
      }
    }
    addAudit(db, school.id, req.session!, 'Paste subjects', `${added} added`);
    saveDb(db);
    res.json({ added, state: sanitizePortalState(db, req.session!) });
  });

  app.put('/api/portal/subjects/:id', requireAuth, requireRoles('admin', 'super'), (req: AuthedRequest, res) => {
    const db = getDb();
    const school = getSchool(db, req.session!.schoolId);
    const data = getSchoolData(db, school.id);
    const sub = data.subjects.find((s) => s.id === req.params.id);
    if (!sub) {
      res.status(404).json({ error: 'Subject not found.' });
      return;
    }
    const name = String(req.body?.name || '').trim();
    const code = String(req.body?.code || '').trim();
    if (!name) {
      res.status(400).json({ error: 'Enter a subject name.' });
      return;
    }
    sub.name = name;
    if (code) sub.code = code;
    addAudit(db, school.id, req.session!, 'Edit subject', name);
    saveDb(db);
    res.json(sanitizePortalState(db, req.session!));
  });

  app.put('/api/portal/subjects/:id/grading', requireAuth, requireRoles('admin', 'super'), (req: AuthedRequest, res) => {
    const db = getDb();
    const school = getSchool(db, req.session!.schoolId);
    const data = getSchoolData(db, school.id);
    const sub = data.subjects.find((s) => s.id === req.params.id);
    if (!sub) {
      res.status(404).json({ error: 'Subject not found.' });
      return;
    }
    if (req.body?.reset) {
      delete sub.grading;
      delete sub.passMark;
    } else {
      const passMark = Number(req.body?.passMark);
      if (Number.isNaN(passMark) || passMark < 1 || passMark > 100) {
        res.status(400).json({ error: 'Pass mark must be from 1 to 100.' });
        return;
      }
      const problem = validateScaleBands(req.body?.grading);
      if (problem) {
        res.status(400).json({ error: problem });
        return;
      }
      sub.grading = req.body.grading;
      sub.passMark = passMark;
    }
    addAudit(db, school.id, req.session!, 'Subject grading', sub.name);
    saveDb(db);
    res.json(sanitizePortalState(db, req.session!));
  });

  app.delete('/api/portal/subjects/:id', requireAuth, requireRoles('admin', 'super'), (req: AuthedRequest, res) => {
    const db = getDb();
    const school = getSchool(db, req.session!.schoolId);
    const data = getSchoolData(db, school.id);
    data.subjects = data.subjects.filter((s) => s.id !== req.params.id);
    data.classes.forEach((c) => {
      c.subjects = c.subjects.filter((sid) => sid !== req.params.id);
    });
    data.assignments = data.assignments.filter((a) => a.subjectId !== req.params.id);
    addAudit(db, school.id, req.session!, 'Delete subject', req.params.id);
    saveDb(db);
    res.json(sanitizePortalState(db, req.session!));
  });

  app.put('/api/portal/assignments', requireAuth, requireRoles('admin', 'super'), (req: AuthedRequest, res) => {
    const db = getDb();
    const school = getSchool(db, req.session!.schoolId);
    const data = getSchoolData(db, school.id);
    const classId = String(req.body?.classId || '');
    const subjectId = String(req.body?.subjectId || '');
    const teacherId = String(req.body?.teacherId || '');
    if (!classId || !subjectId) {
      res.status(400).json({ error: 'Class and subject are required.' });
      return;
    }
    const existing = data.assignments.find((a) => a.classId === classId && a.subjectId === subjectId);
    if (!teacherId) {
      data.assignments = data.assignments.filter((a) => !(a.classId === classId && a.subjectId === subjectId));
    } else if (existing) {
      existing.teacherId = teacherId;
    } else {
      data.assignments.push({ id: uid('as'), classId, subjectId, teacherId });
    }
    const cls = data.classes.find((c) => c.id === classId);
    const sub = data.subjects.find((s) => s.id === subjectId);
    addAudit(db, school.id, req.session!, 'Assign subject teacher', `${cls?.name || classId} · ${sub?.name || subjectId}`);
    saveDb(db);
    res.json(sanitizePortalState(db, req.session!));
  });

  /* ---------------- Teachers ---------------- */
  app.post('/api/portal/teachers', requireAuth, requireRoles('admin', 'super'), (req: AuthedRequest, res) => {
    const db = getDb();
    const school = getSchool(db, req.session!.schoolId);
    const data = getSchoolData(db, school.id);
    const b = req.body || {};
    const name = String(b.name || '').trim();
    const username = String(b.username || slug(name)).trim();
    const password = String(b.password || generatePassword(8)).trim();
    if (!name || !username || password.length < 6) {
      res.status(400).json({ error: 'Teacher name, username, and a password of at least 6 characters are required.' });
      return;
    }
    if (data.teachers.some((t) => String(t.username).toLowerCase() === username.toLowerCase())) {
      res.status(400).json({ error: 'That username is already used by another teacher.' });
      return;
    }
    data.teachers.push({
      id: uid('t'),
      name,
      subject: String(b.subject || '').trim(),
      username,
      passwordHash: hashPassword(password),
      phone: String(b.phone || '').trim(),
      status: b.status === 'suspended' ? 'suspended' : 'active',
      createdAt: new Date().toISOString(),
    });
    addAudit(db, school.id, req.session!, 'Add teacher', name);
    saveDb(db);
    res.json({ issuedCredential: { name, username, password }, state: sanitizePortalState(db, req.session!) });
  });

  app.put('/api/portal/teachers/:id', requireAuth, requireRoles('admin', 'super'), (req: AuthedRequest, res) => {
    const db = getDb();
    const school = getSchool(db, req.session!.schoolId);
    const data = getSchoolData(db, school.id);
    const t = data.teachers.find((x) => x.id === req.params.id);
    if (!t) {
      res.status(404).json({ error: 'Teacher not found.' });
      return;
    }
    const b = req.body || {};
    const username = String(b.username || t.username).trim();
    if (data.teachers.some((x) => x.id !== t.id && String(x.username).toLowerCase() === username.toLowerCase())) {
      res.status(400).json({ error: 'That username is already used by another teacher.' });
      return;
    }
    if (typeof b.name === 'string' && b.name.trim()) t.name = b.name.trim();
    if (typeof b.subject === 'string') t.subject = b.subject.trim();
    if (typeof b.phone === 'string') t.phone = b.phone.trim();
    t.username = username;
    if (b.status === 'active' || b.status === 'suspended') t.status = b.status;
    if (typeof b.password === 'string' && b.password.trim()) {
      if (b.password.trim().length < 6) {
        res.status(400).json({ error: 'Password must be at least 6 characters.' });
        return;
      }
      t.passwordHash = hashPassword(b.password.trim());
    }
    addAudit(db, school.id, req.session!, 'Edit teacher', t.name);
    saveDb(db);
    res.json(sanitizePortalState(db, req.session!));
  });

  app.delete('/api/portal/teachers/:id', requireAuth, requireRoles('admin', 'super'), (req: AuthedRequest, res) => {
    const db = getDb();
    const school = getSchool(db, req.session!.schoolId);
    const data = getSchoolData(db, school.id);
    const t = data.teachers.find((x) => x.id === req.params.id);
    if (!t) {
      res.status(404).json({ error: 'Teacher not found.' });
      return;
    }
    data.teachers = data.teachers.filter((x) => x.id !== t.id);
    data.assignments = data.assignments.filter((a) => a.teacherId !== t.id);
    addAudit(db, school.id, req.session!, 'Delete teacher', t.name);
    saveDb(db);
    res.json(sanitizePortalState(db, req.session!));
  });

  app.post('/api/portal/teachers/:id/reset-password', requireAuth, requireRoles('admin', 'super'), (req: AuthedRequest, res) => {
    const db = getDb();
    const school = getSchool(db, req.session!.schoolId);
    const data = getSchoolData(db, school.id);
    const t = data.teachers.find((x) => x.id === req.params.id);
    if (!t) {
      res.status(404).json({ error: 'Teacher not found.' });
      return;
    }
    const newPassword = generatePassword(8);
    t.passwordHash = hashPassword(newPassword);
    addAudit(db, school.id, req.session!, 'Reset teacher password', t.name);
    saveDb(db);
    res.json({ username: t.username, password: newPassword, state: sanitizePortalState(db, req.session!) });
  });

  app.post('/api/portal/teachers/:id/toggle-status', requireAuth, requireRoles('admin', 'super'), (req: AuthedRequest, res) => {
    const db = getDb();
    const school = getSchool(db, req.session!.schoolId);
    const data = getSchoolData(db, school.id);
    const t = data.teachers.find((x) => x.id === req.params.id);
    if (!t) {
      res.status(404).json({ error: 'Teacher not found.' });
      return;
    }
    t.status = t.status === 'suspended' ? 'active' : 'suspended';
    addAudit(db, school.id, req.session!, 'Toggle teacher status', `${t.name}: ${t.status}`);
    saveDb(db);
    res.json(sanitizePortalState(db, req.session!));
  });

  app.post('/api/portal/teachers/remind', requireAuth, requireRoles('admin', 'super'), (req: AuthedRequest, res) => {
    const db = getDb();
    const school = getSchool(db, req.session!.schoolId);
    const data = getSchoolData(db, school.id);
    const { teacherId, classId, subjectId, term, year, examType, message } = req.body || {};

    const targetTerm = String(term || school.settings.term || 'Term 1').trim();
    const targetYear = String(year || school.settings.academicYear || '2026/2027').trim();
    const targetExamType = String(examType || school.settings.examType || 'Mid-Term').trim();

    if (!Array.isArray(data.teacherNotifications)) {
      data.teacherNotifications = [];
    }

    const targetTeachers =
      teacherId && teacherId !== 'all'
        ? data.teachers.filter((t) => t.id === teacherId)
        : data.teachers.filter((t) => t.status !== 'suspended');

    if (targetTeachers.length === 0) {
      res.status(404).json({ error: 'No matching teachers found to remind.' });
      return;
    }

    const notifiedTeachers: string[] = [];
    let createdCount = 0;

    targetTeachers.forEach((teacher) => {
      let teacherAssignments = data.assignments.filter((a) => a.teacherId === teacher.id);
      if (classId && classId !== 'all') {
        teacherAssignments = teacherAssignments.filter((a) => a.classId === classId);
      }
      if (subjectId && subjectId !== 'all') {
        teacherAssignments = teacherAssignments.filter((a) => a.subjectId === subjectId);
      }

      const pendingSlots: string[] = [];
      teacherAssignments.forEach((a) => {
        const cls = data.classes.find((c) => c.id === a.classId);
        const sub = data.subjects.find((s) => s.id === a.subjectId);
        const clsStudents = data.students.filter((s) => s.status !== 'archived' && s.classId === a.classId);
        if (clsStudents.length === 0) return;
        const studentSet = new Set(clsStudents.map((s) => s.id));
        const enteredMarks = data.marks.filter(
          (m) =>
            m.subjectId === a.subjectId &&
            m.term === targetTerm &&
            m.year === targetYear &&
            m.examType === targetExamType &&
            studentSet.has(m.studentId)
        );
        if (enteredMarks.length < clsStudents.length) {
          const slotLabel = `${cls?.name || a.classId} (${sub?.name || a.subjectId}: ${enteredMarks.length}/${clsStudents.length} entered)`;
          pendingSlots.push(slotLabel);
        }
      });

      if (pendingSlots.length > 0 || (teacherId && teacherId !== 'all')) {
        const defaultMsg =
          pendingSlots.length > 0
            ? `Please complete and upload exam marks for: ${pendingSlots.join(', ')} for ${targetTerm} (${targetExamType}) ${targetYear}. The administration requires results for report card compilation.`
            : `Please check your assigned classes and ensure all examination results for ${targetTerm} (${targetExamType}) ${targetYear} are entered in the portal.`;

        // Clear existing active duplicate notification for same teacher, term, year, examType
        data.teacherNotifications = data.teacherNotifications!.filter(
          (n) =>
            !(
              n.teacherId === teacher.id &&
              n.term === targetTerm &&
              n.year === targetYear &&
              n.examType === targetExamType &&
              !n.dismissed
            )
        );

        data.teacherNotifications.push({
          id: uid('tnotif'),
          teacherId: teacher.id,
          teacherName: teacher.name,
          classId: classId && classId !== 'all' ? classId : undefined,
          className: classId && classId !== 'all' ? data.classes.find((c) => c.id === classId)?.name : undefined,
          subjectId: subjectId && subjectId !== 'all' ? subjectId : undefined,
          subjectName: subjectId && subjectId !== 'all' ? data.subjects.find((s) => s.id === subjectId)?.name : undefined,
          term: targetTerm,
          year: targetYear,
          examType: targetExamType,
          title: `Exam Marks Upload Reminder (${targetTerm} · ${targetExamType})`,
          message: String(message || defaultMsg).trim(),
          by: req.session!.name || `Headteacher ${school.headteacher || 'Mr Aaron Banda'}`,
          createdAt: new Date().toISOString(),
          dismissed: false,
        });

        createdCount++;
        notifiedTeachers.push(teacher.name);
      }
    });

    addAudit(
      db,
      school.id,
      req.session!,
      'Send teacher marks reminders',
      `Sent ${createdCount} notification reminder(s) to teachers for ${targetTerm} ${targetYear} (${targetExamType}).`
    );
    saveDb(db);
    res.json({
      ok: true,
      createdCount,
      teachersNotified: notifiedTeachers,
      state: sanitizePortalState(db, req.session!),
    });
  });

  app.post('/api/portal/teachers/dismiss-notification', requireAuth, requireRoles('teacher', 'admin', 'super'), (req: AuthedRequest, res) => {
    const db = getDb();
    const school = getSchool(db, req.session!.schoolId);
    const data = getSchoolData(db, school.id);
    const { id, all } = req.body || {};

    if (!Array.isArray(data.teacherNotifications)) {
      data.teacherNotifications = [];
    }

    if (all) {
      data.teacherNotifications.forEach((n) => {
        if (req.session!.role === 'teacher') {
          if (n.teacherId === req.session!.id || n.teacherId === 'all') {
            n.dismissed = true;
          }
        } else {
          n.dismissed = true;
        }
      });
    } else if (id) {
      const found = data.teacherNotifications.find((n) => n.id === id);
      if (found) {
        found.dismissed = true;
      }
    }

    saveDb(db);
    res.json({
      ok: true,
      state: sanitizePortalState(db, req.session!),
    });
  });

  /* ---------------- Marks ---------------- */
  app.post('/api/portal/marks', requireAuth, requireRoles('admin', 'super', 'teacher'), (req: AuthedRequest, res) => {
    const db = getDb();
    const school = getSchool(db, req.session!.schoolId);
    const data = getSchoolData(db, school.id);
    const { studentId, subjectId, term, year, examType, score } = req.body || {};
    const st = data.students.find((s) => s.id === studentId);
    if (!st || !subjectId || !term || !year || !examType) {
      res.status(400).json({ error: 'Missing required mark fields.' });
      return;
    }
    if (req.session!.role === 'teacher') {
      const assigned = data.assignments.some(
        (a) => a.teacherId === req.session!.id && a.classId === st.classId && a.subjectId === subjectId
      );
      if (!assigned) {
        res.status(403).json({ error: 'You can only edit marks for your assigned subjects and classes.' });
        return;
      }
    }

    const existing = data.marks.find(
      (m) =>
        m.studentId === studentId &&
        m.subjectId === subjectId &&
        m.term === term &&
        m.year === year &&
        m.examType === examType
    );

    if (score === '' || score === null || score === undefined) {
      if (existing) data.marks = data.marks.filter((m) => m !== existing);
    } else {
      const n = Number(score);
      if (Number.isNaN(n) || n < 0 || n > 100) {
        res.status(400).json({ error: 'Marks must be between 0 and 100.' });
        return;
      }
      const rounded = Math.round(n);
      if (existing) {
        existing.score = rounded;
        existing.updatedAt = new Date().toISOString();
      } else {
        data.marks.push({
          id: uid('m'),
          studentId,
          subjectId,
          classId: st.classId,
          term,
          year,
          examType,
          score: rounded,
          updatedAt: new Date().toISOString(),
        });
      }
    }
    saveDb(db);
    res.json(sanitizePortalState(db, req.session!));
  });

  app.post('/api/portal/marks/bulk', requireAuth, requireRoles('admin', 'super', 'teacher'), (req: AuthedRequest, res) => {
    const db = getDb();
    const school = getSchool(db, req.session!.schoolId);
    const data = getSchoolData(db, school.id);
    const { classId, subjectId, term, year, examType, entries } = req.body || {};
    if (!classId || !subjectId || !term || !year || !examType || !Array.isArray(entries)) {
      res.status(400).json({ error: 'Invalid bulk marks payload.' });
      return;
    }
    if (req.session!.role === 'teacher') {
      const assigned = data.assignments.some(
        (a) => a.teacherId === req.session!.id && a.classId === classId && a.subjectId === subjectId
      );
      if (!assigned) {
        res.status(403).json({ error: 'You can only edit marks for your assigned subjects and classes.' });
        return;
      }
    }
    let count = 0;
    for (const item of entries) {
      const n = Math.max(0, Math.min(100, Math.round(Number(item.score))));
      if (Number.isNaN(n)) continue;
      const existing = data.marks.find(
        (m) =>
          m.studentId === item.studentId &&
          m.subjectId === subjectId &&
          m.term === term &&
          m.year === year &&
          m.examType === examType
      );
      if (existing) {
        existing.score = n;
        existing.updatedAt = new Date().toISOString();
      } else {
        data.marks.push({
          id: uid('m'),
          studentId: String(item.studentId),
          subjectId,
          classId,
          term,
          year,
          examType,
          score: n,
          updatedAt: new Date().toISOString(),
        });
      }
      count++;
    }
    const cls = data.classes.find((c) => c.id === classId);
    const sub = data.subjects.find((s) => s.id === subjectId);
    addAudit(db, school.id, req.session!, 'Paste marks', `${cls?.name || classId} · ${sub?.name || subjectId} · ${count} records`);
    saveDb(db);
    res.json(sanitizePortalState(db, req.session!));
  });

  app.post('/api/portal/marks/bulk-broadsheet', requireAuth, requireRoles('admin', 'super', 'teacher'), (req: AuthedRequest, res) => {
    const db = getDb();
    const school = getSchool(db, req.session!.schoolId);
    const data = getSchoolData(db, school.id);
    const classId = String(req.body?.classId || '').trim();
    const term = String(req.body?.term || '').trim();
    const year = String(req.body?.year || '').trim();
    const examType = String(req.body?.examType || '').trim();
    const createMissingStudents = Boolean(req.body?.createMissingStudents);
    const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];

    const cls = data.classes.find((c) => c.id === classId);
    if (!cls || !term || !year || !examType || rows.length === 0) {
      res.status(400).json({ error: 'Valid class, period, and at least one student row are required.' });
      return;
    }

    if (req.session!.role === 'teacher' && createMissingStudents) {
      res.status(403).json({ error: 'Only administrators can auto-enroll new students during broadsheet upload.' });
      return;
    }

    const allowedSubjectIds =
      req.session!.role === 'teacher'
        ? new Set(
            data.assignments
              .filter((a) => a.teacherId === req.session!.id && a.classId === classId)
              .map((a) => a.subjectId)
          )
        : new Set(data.subjects.map((s) => s.id));

    const validSubjectIds = new Set(data.subjects.map((s) => s.id));
    let savedMarks = 0;
    let createdStudents = 0;
    const now = new Date().toISOString();

    for (const row of rows) {
      let targetStudent = row?.studentId
        ? data.students.find((s) => s.id === String(row.studentId) && s.status !== 'archived')
        : undefined;

      if (!targetStudent && createMissingStudents && row?.studentName) {
        const cleanName = String(row.studentName).toUpperCase().trim().slice(0, 120);
        if (!cleanName) continue;
        targetStudent = data.students.find(
          (s) => s.status !== 'archived' && s.classId === classId && normStr(s.name) === normStr(cleanName)
        );
        if (!targetStudent) {
          const activeCount = data.students.filter((s) => s.status !== 'archived').length;
          if (activeCount >= school.limits.students) {
            res.status(400).json({ error: `School student limit (${school.limits.students}) reached.` });
            return;
          }
          const adm = nextAdmNumber(data);
          const examNo = uniqueStudentExamNo('', 1000 + adm, cleanName, data);
          const pwd = generatePassword(8);
          targetStudent = {
            id: uid('stu'),
            admNo: `${school.code}/${String(adm).padStart(3, '0')}`,
            examNo,
            name: cleanName,
            gender: 'F',
            dob: '',
            classId: cls.id,
            stream: cls.stream,
            parentName: '',
            parentPhone: '',
            parentEmail: '',
            photo: '',
            status: 'active',
            archived: false,
            credentials: { username: examNo, passwordHash: hashPassword(pwd), active: true },
            createdAt: now,
          };
          data.students.push(targetStudent);
          createdStudents++;
        }
      }

      if (!targetStudent) continue;
      const entries = Array.isArray(row?.entries) ? row.entries : [];
      for (const item of entries) {
        const subjectId = String(item?.subjectId || '').trim();
        if (!validSubjectIds.has(subjectId)) continue;
        if (!allowedSubjectIds.has(subjectId)) continue;
        const rawNum = Number(item?.score);
        if (Number.isNaN(rawNum) || rawNum < 0 || rawNum > 100) continue;
        const n = Math.round(rawNum);
        const existing = data.marks.find(
          (m) =>
            m.studentId === targetStudent!.id &&
            m.subjectId === subjectId &&
            m.term === term &&
            m.year === year &&
            m.examType === examType
        );
        if (existing) {
          existing.score = n;
          existing.classId = targetStudent.classId;
          existing.updatedAt = now;
        } else {
          data.marks.push({
            id: uid('m'),
            studentId: targetStudent.id,
            subjectId,
            classId: targetStudent.classId,
            term,
            year,
            examType,
            score: n,
            updatedAt: now,
          });
        }
        savedMarks++;
      }
    }

    addAudit(
      db,
      school.id,
      req.session!,
      'Upload broadsheet results',
      `${cls.name} · ${savedMarks} marks saved${createdStudents ? ` · ${createdStudents} new student(s) enrolled` : ''} · ${term} ${year}`
    );
    saveDb(db);
    res.json({ savedMarks, createdStudents, state: sanitizePortalState(db, req.session!) });
  });

  app.post('/api/portal/marks/clear', requireAuth, requireRoles('admin', 'super'), (req: AuthedRequest, res) => {
    const db = getDb();
    const school = getSchool(db, req.session!.schoolId);
    const data = getSchoolData(db, school.id);
    const { classId, subjectId, term, year, examType } = req.body || {};
    const cls = data.classes.find((c) => c.id === classId);
    const sub = data.subjects.find((s) => s.id === subjectId);
    createBackup(db, school.id, req.session!.name, `Before clearing ${sub?.name || ''} marks`);
    data.marks = data.marks.filter(
      (m) => !(m.classId === classId && m.subjectId === subjectId && m.term === term && m.year === year && m.examType === examType)
    );
    addAudit(db, school.id, req.session!, 'Clear scores', `${cls?.name || classId} · ${sub?.name || subjectId} · ${term} ${year}`);
    saveDb(db);
    res.json(sanitizePortalState(db, req.session!));
  });

  /* ---------------- Report Cards ---------------- */
  app.post('/api/portal/reportcards/upsert', requireAuth, requireRoles('admin', 'super'), (req: AuthedRequest, res) => {
    const db = getDb();
    const school = getSchool(db, req.session!.schoolId);
    const data = getSchoolData(db, school.id);
    const cards = Array.isArray(req.body?.cards) ? req.body.cards : [];
    const actionLabel = String(req.body?.actionLabel || 'Update report cards');
    const detail = String(req.body?.detail || '');

    for (const c of cards) {
      const existing = data.reportCards.find(
        (x) =>
          x.studentId === c.studentId &&
          x.term === c.term &&
          x.year === c.year &&
          x.examType === c.examType
      );
      if (existing) {
        existing.position = c.position ?? existing.position;
        existing.of = c.of ?? existing.of;
        existing.points = c.points !== undefined ? c.points : existing.points;
        if (c.status === 'published' || c.status === 'draft') {
          existing.status = c.status;
          if (c.status === 'published' && !existing.publishedAt) existing.publishedAt = new Date().toISOString();
        }
        if (c.remarks) {
          existing.remarks = c.remarks;
        }
      } else {
        data.reportCards.push({
          id: uid('rc'),
          studentId: c.studentId,
          classId: c.classId,
          term: c.term,
          year: c.year,
          examType: c.examType,
          examName: c.examName || '',
          position: c.position ?? null,
          of: c.of ?? null,
          points: c.points ?? null,
          status: c.status === 'published' ? 'published' : 'draft',
          remarks: c.remarks || { teacher: '', head: '' },
          createdAt: new Date().toISOString(),
          publishedAt: c.status === 'published' ? new Date().toISOString() : null,
          generatedBy: req.session!.name,
        });
      }
    }
    addAudit(db, school.id, req.session!, actionLabel, detail);
    saveDb(db);
    res.json(sanitizePortalState(db, req.session!));
  });

  app.delete('/api/portal/reportcards/:id', requireAuth, requireRoles('admin', 'super'), (req: AuthedRequest, res) => {
    const db = getDb();
    const school = getSchool(db, req.session!.schoolId);
    const data = getSchoolData(db, school.id);
    const card = data.reportCards.find((c) => c.id === req.params.id);
    if (!card) {
      res.status(404).json({ error: 'Report card not found.' });
      return;
    }
    const st = data.students.find((s) => s.id === card.studentId);
    createBackup(db, school.id, req.session!.name, 'Before deleting a report card');
    data.reportCards = data.reportCards.filter((c) => c.id !== card.id);
    addAudit(db, school.id, req.session!, 'Delete report card', st?.name || card.studentId);
    saveDb(db);
    res.json(sanitizePortalState(db, req.session!));
  });

  app.post('/api/portal/reportcards/reset-class', requireAuth, requireRoles('admin', 'super'), (req: AuthedRequest, res) => {
    const db = getDb();
    const school = getSchool(db, req.session!.schoolId);
    const data = getSchoolData(db, school.id);
    const { classId, term, year } = req.body || {};
    const cls = data.classes.find((c) => c.id === classId);
    createBackup(db, school.id, req.session!.name, `Before resetting ${cls?.name || ''} report cards`);
    data.reportCards = data.reportCards.filter(
      (c) => !(c.classId === classId && c.term === term && c.year === year)
    );
    addAudit(db, school.id, req.session!, 'Reset report cards', `${cls?.name || classId} · ${term} ${year}`);
    saveDb(db);
    res.json(sanitizePortalState(db, req.session!));
  });

  app.post('/api/portal/demo/create-guardian-card', requireAuth, requireRoles('admin', 'super'), (req: AuthedRequest, res) => {
    const db = getDb();
    const school = getSchool(db, req.session!.schoolId);
    const data = getSchoolData(db, school.id);
    const targetPhone = String(req.body?.phone || '0993278993').trim();
    const now = new Date().toISOString();
    const term = school.settings?.term || 'Term 1';
    const year = school.settings?.academicYear || '2026/2027';
    const examType = school.settings?.examType || 'Mid-Term';
    const examName = school.settings?.examName || 'Mid-Term Examination';

    const demoStudentId = 'stu_demo_0993278993';
    data.students = data.students.filter((s) => s.id !== demoStudentId && s.parentPhone !== targetPhone);
    data.parents = data.parents.filter((p) => p.studentId !== demoStudentId && p.phone !== targetPhone);
    data.marks = data.marks.filter((m) => m.studentId !== demoStudentId);
    data.reportCards = data.reportCards.filter((c) => c.studentId !== demoStudentId);

    const studentPw = hashPassword('Student@1001');
    const parentPw = hashPassword('Parent@1001');

    const chikondi: StudentRecord = {
      id: demoStudentId,
      admNo: `${school.code || 'MGA'}/001`,
      examNo: '1001C',
      name: 'CHIKONDI PHIRI',
      gender: 'F',
      dob: '2011-04-18',
      classId: 'cls_form1a',
      stream: 'A',
      parentName: 'Mr. Godfrey Phiri',
      parentPhone: targetPhone,
      parentEmail: 'gphiri.guardian@gmail.com',
      photo: '',
      status: 'active',
      archived: false,
      credentials: {
        username: '1001C',
        passwordHash: studentPw,
        active: true,
      },
      createdAt: now,
    };
    data.students.push(chikondi);

    data.parents.push({
      id: 'par_demo_0993278993',
      name: 'Mr. Godfrey Phiri',
      studentId: demoStudentId,
      phone: targetPhone,
      username: 'p1001',
      passwordHash: parentPw,
      active: true,
      createdAt: now,
    });

    const scores: Record<string, number> = {
      sub_english: 84,
      sub_mathematics: 88,
      sub_biology: 82,
      sub_computerstudie: 92,
      sub_bibleknowledge: 85,
      sub_geography: 81,
      sub_agriculture: 78,
      sub_businessstudie: 79,
      sub_chichewa: 76,
      sub_history: 73,
    };

    for (const [subId, score] of Object.entries(scores)) {
      data.marks.push({
        id: `m_${demoStudentId}_${subId}`,
        studentId: demoStudentId,
        subjectId: subId,
        classId: 'cls_form1a',
        term,
        year,
        examType,
        score,
        updatedAt: now,
      });
    }

    const card: ReportCardRecord = {
      id: `rc_${demoStudentId}_${term.replace(/\s+/g, '_')}_${year.replace(/\D/g, '')}`,
      studentId: demoStudentId,
      classId: 'cls_form1a',
      term,
      year,
      examType,
      examName,
      position: 1,
      of: Math.max(5, data.students.filter((s) => s.classId === 'cls_form1a').length),
      points: 6,
      status: 'published',
      remarks: {
        teacher: 'An exceptionally brilliant and consistent performance across all subjects. Keep up the dedication, Chikondi!',
        head: 'Outstanding academic achievement! Chikondi has demonstrated exemplary discipline and academic excellence.',
        edited: true,
      },
      createdAt: now,
      publishedAt: now,
      lastSentToParentsAt: now,
      generatedBy: req.session!.name,
    };
    data.reportCards.push(card);

    addAudit(db, school.id, req.session!, 'Generate demo report card', `Guardian: ${targetPhone} · CHIKONDI PHIRI`);
    saveDb(db);
    res.json({ ok: true, message: `Demo report card created for guardian ${targetPhone}.`, state: sanitizePortalState(db, req.session!) });
  });

  /* ---------------- Direct PDF Report Card Downloads ---------------- */
  app.get('/api/portal/reportcards/:cardId/pdf', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const school = getSchool(db, req.session!.schoolId);
    const data = getSchoolData(db, school.id);
    const cardId = String(req.params.cardId || '').trim();
    const card = data.reportCards.find((c) => c.id === cardId);
    if (!card) {
      res.status(404).json({ error: 'Report card not found.' });
      return;
    }
    const role = req.session!.role;
    if (role === 'student' || role === 'parent') {
      const targetStudentId = role === 'parent' ? req.session!.studentId : req.session!.id;
      if (!targetStudentId || card.studentId !== targetStudentId || card.status !== 'published') {
        res.status(403).json({ error: 'You do not have permission to view this report card.' });
        return;
      }
    }
    const student = data.students.find((s) => s.id === card.studentId);
    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    const { fileName, buffer } = buildServerReportCardPdf(school, data, student, card);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.send(buffer);
  });

  app.get('/api/public/reportcard-pdf/:cardId', (req, res) => {
    const token = String(req.query?.token || '').trim();
    const verified = verifyPdfDownloadToken(token);
    const cardId = String(req.params.cardId || '').trim();
    if (!verified || verified.cardId !== cardId) {
      res.status(403).json({ error: 'Invalid or missing PDF download token.' });
      return;
    }
    const db = getDb();
    const school = db.schools.find((s) => s.id === verified.schoolId && s.status === 'active');
    if (!school) {
      res.status(404).json({ error: 'School not found.' });
      return;
    }
    const data = getSchoolData(db, school.id);
    const card = data.reportCards.find((c) => c.id === cardId && c.status === 'published');
    if (!card) {
      res.status(404).json({ error: 'Published report card not found.' });
      return;
    }
    const student = data.students.find((s) => s.id === card.studentId && s.status !== 'archived');
    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    const { fileName, buffer } = buildServerReportCardPdf(school, data, student, card);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.send(buffer);
  });

  app.post('/api/portal/reportcards/send-parents', requireAuth, requireRoles('admin', 'super'), async (req: AuthedRequest, res) => {
    const db = getDb();
    const school = getSchool(db, req.session!.schoolId);
    const data = getSchoolData(db, school.id);
    const term = String(req.body?.term || school.settings.term).trim();
    const year = String(req.body?.year || school.settings.academicYear).trim();
    const examType = String(req.body?.examType || school.settings.examType).trim();
    const classId = String(req.body?.classId || 'all').trim();

    const matchingCards = data.reportCards.filter(
      (c) =>
        c.status === 'published' &&
        c.term === term &&
        c.year === year &&
        c.examType === examType &&
        (classId === 'all' || !classId || c.classId === classId)
    );

    if (matchingCards.length === 0) {
      res.status(400).json({
        error: `No published report cards found for ${term} ${year} (${examType}). Publish report cards first before sending to parents.`,
      });
      return;
    }

    const resendApiKey = (process.env.RESEND_API_KEY || '').trim();
    const resendFromEmail = (process.env.RESEND_FROM_EMAIL || '').trim();
    const waCloudToken = (process.env.WHATSAPP_CLOUD_TOKEN || '').trim();
    const waPhoneNumberId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
    const webhookUrl = (process.env.PARENT_RESULTS_WEBHOOK_URL || '').trim();
    const canSendWebhook = Boolean(webhookUrl && isSafeHttpsWebhookUrl(webhookUrl));

    const configuredAppUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
    const reqOrigin =
      configuredAppUrl && !configuredAppUrl.includes('MY_APP_URL')
        ? configuredAppUrl
        : `${req.protocol}://${req.get('host') || 'localhost:3000'}`;

    const now = new Date().toISOString();
    const dispatchId = uid('dsp');
    const recipients: ResultDispatchRecipient[] = [];
    const webhookPayloads: Array<{
      studentName: string;
      className: string;
      parentName: string;
      parentPhone: string;
      parentEmail: string;
      message: string;
      pdfFileName: string;
      pdfUrl: string;
      pdfBase64: string;
    }> = [];
    let whatsappSentCount = 0;
    let emailedCount = 0;
    let webhookCount = 0;
    let missingContactCount = 0;
    const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!Array.isArray(data.dispatches)) data.dispatches = [];
    if (!Array.isArray(data.parentNotifications)) data.parentNotifications = [];

    for (const card of matchingCards) {
      const student = data.students.find((s) => s.id === card.studentId && s.status !== 'archived');
      if (!student) continue;
      const cls = data.classes.find((c) => c.id === student.classId);
      const className = cls?.name || 'Class';
      const parentRec = data.parents.find((p) => p.studentId === student.id);
      const parentName = String(student.parentName || parentRec?.name || 'Parent/Guardian').trim();
      const parentPhone = String(student.parentPhone || parentRec?.phone || '').trim();
      const parentEmail = String(student.parentEmail || '').trim().toLowerCase();

      const { fileName: pdfFileName, buffer: pdfBuffer, summary } = buildServerReportCardPdf(school, data, student, card);
      const pdfBase64 = pdfBuffer.toString('base64');
      const pdfToken = signPdfDownloadToken(school.id, card.id);
      const pdfUrl = `${reqOrigin}/api/public/reportcard-pdf/${encodeURIComponent(card.id)}?token=${encodeURIComponent(pdfToken)}`;

      const posText =
        card.position != null
          ? `${card.position}${card.of ? `/${card.of}` : ''}`
          : '—';
      const topSubjects = summary.rows
        .slice(0, 10)
        .map((r) => `${r.code} ${r.score}%${r.grade ? `(${r.grade})` : ''}`)
        .join(', ');

      const message = [
        `${school.name} - Published Results (${examType}, ${term} ${year})`,
        `Student: ${student.name} (${className}, Exam ${student.examNo || student.admNo})`,
        `Position: ${posText} | Points: ${summary.points ?? '—'} | Average: ${summary.average}% | Award: ${summary.award}`,
        topSubjects ? `Subjects: ${topSubjects}` : '',
        card.remarks?.teacher ? `Teacher: ${card.remarks.teacher}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      if (!parentPhone && !parentEmail) {
        missingContactCount++;
      }

      let channel: ResultDispatchRecipient['channel'] = 'portal';
      let deliveryStatus: ResultDispatchRecipient['deliveryStatus'] = 'portal_only';
      let deliveryNote = 'Official PDF Report Card delivered directly to student & parent portal inbox.';

      // 1) Direct WhatsApp Cloud API PDF document delivery (no WhatsApp UI needed)
      const waDigits = formatWaPhoneDigits(parentPhone);
      if (waCloudToken && waPhoneNumberId && waDigits) {
        try {
          const form = new FormData();
          form.append('messaging_product', 'whatsapp');
          form.append('file', new Blob([new Uint8Array(pdfBuffer)], { type: 'application/pdf' }), pdfFileName);
          const mediaRes = await fetch(
            `https://graph.facebook.com/v20.0/${encodeURIComponent(waPhoneNumberId)}/media`,
            {
              method: 'POST',
              headers: { Authorization: `Bearer ${waCloudToken}` },
              body: form,
            }
          );
          if (mediaRes.ok) {
            const mediaJson = (await mediaRes.json()) as { id?: string };
            if (mediaJson?.id) {
              const msgRes = await fetch(
                `https://graph.facebook.com/v20.0/${encodeURIComponent(waPhoneNumberId)}/messages`,
                {
                  method: 'POST',
                  headers: {
                    Authorization: `Bearer ${waCloudToken}`,
                    'Content-Type': 'application/json',
                  },
                  body: JSON.stringify({
                    messaging_product: 'whatsapp',
                    to: waDigits,
                    type: 'document',
                    document: {
                      id: mediaJson.id,
                      filename: pdfFileName,
                      caption: `${school.name} — ${student.name} (${term} ${year} Report Card PDF)`,
                    },
                  }),
                }
              );
              if (msgRes.ok) {
                whatsappSentCount++;
                channel = 'whatsapp+portal';
                deliveryStatus = 'delivered';
                deliveryNote = `PDF sent directly to parent WhatsApp (${parentPhone}) and saved to portal inbox.`;
              }
            }
          }
        } catch {
          // Non-fatal: continue with other delivery channels
        }
      }

      // 2) Direct Email with real PDF Report Card attached via Resend
      if (resendApiKey && resendFromEmail && emailRe.test(parentEmail)) {
        try {
          const emailRes = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${resendApiKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              from: resendFromEmail,
              to: [parentEmail],
              subject: `${school.name}: ${student.name} (${term} ${year} PDF Report Card)`,
              text: `${message}\n\nYour official PDF report card (${pdfFileName}) is attached.`,
              attachments: [
                {
                  filename: pdfFileName,
                  content: pdfBase64,
                },
              ],
              html: `<div style="font-family:sans-serif;line-height:1.5;color:#0f2440">
                <h2 style="margin:0 0 8px">${escapeHtml(school.name)}</h2>
                <p style="margin:0 0 10px">Dear ${escapeHtml(parentName)}, official results and PDF report card for <strong>${escapeHtml(student.name)}</strong> (${escapeHtml(className)}) are attached.</p>
                <p style="margin:0 0 8px"><strong>Exam:</strong> ${escapeHtml(examType)} · ${escapeHtml(term)} ${escapeHtml(year)}<br/>
                <strong>Position:</strong> ${escapeHtml(posText)} &nbsp;|&nbsp; <strong>Points:</strong> ${summary.points ?? '—'} &nbsp;|&nbsp; <strong>Average:</strong> ${summary.average}% &nbsp;|&nbsp; <strong>Award:</strong> ${escapeHtml(summary.award)}</p>
                ${topSubjects ? `<p style="margin:0 0 8px"><strong>Subjects:</strong> ${escapeHtml(topSubjects)}</p>` : ''}
                ${card.remarks?.teacher ? `<p style="margin:0 0 8px"><strong>Teacher's remark:</strong> ${escapeHtml(card.remarks.teacher)}</p>` : ''}
                <p style="font-size:12px;color:#5a6b82">The signed official PDF report card (<strong>${escapeHtml(pdfFileName)}</strong>) is attached to this email and saved in the portal.</p>
              </div>`,
            }),
          });
          if (emailRes.ok) {
            emailedCount++;
            if (channel === 'portal') channel = 'email+portal';
            deliveryStatus = 'delivered';
            deliveryNote =
              channel === 'whatsapp+portal'
                ? `PDF sent directly to WhatsApp (${parentPhone}) and Email (${parentEmail}).`
                : `PDF attached & emailed to ${parentEmail} and saved to portal inbox.`;
          }
        } catch {
          // Non-fatal: portal PDF inbox remains active
        }
      }

      card.lastSentToParentsAt = now;
      data.parentNotifications.unshift({
        id: uid('pn'),
        studentId: student.id,
        dispatchId,
        at: now,
        term,
        year,
        examType,
        title: `${school.name} · ${examType} PDF Report Card (${term} ${year})`,
        message,
        by: req.session!.name,
        pdfCardId: card.id,
        pdfFileName,
      });

      webhookPayloads.push({
        studentName: student.name,
        className,
        parentName,
        parentPhone,
        parentEmail,
        message,
        pdfFileName,
        pdfUrl,
        pdfBase64,
      });

      recipients.push({
        studentId: student.id,
        studentName: student.name,
        className,
        parentName,
        parentPhone,
        parentEmail,
        positionText: posText,
        points: summary.points,
        average: summary.average,
        award: summary.award,
        message,
        channel,
        deliveryStatus,
        deliveryNote,
        pdfCardId: card.id,
        pdfFileName,
      });
    }

    if (recipients.length === 0) {
      res.status(400).json({
        error: 'No active students matched the published report cards for this period.',
      });
      return;
    }

    if (canSendWebhook) {
      try {
        const hookRes = await fetch(webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            dispatchId,
            school: { id: school.id, name: school.name, code: school.code },
            term,
            year,
            examType,
            sentAt: now,
            recipients: webhookPayloads,
          }),
        });
        if (hookRes.ok) {
          webhookCount = recipients.length;
          for (const rec of recipients) {
            if (rec.channel === 'portal') {
              rec.channel = 'webhook+portal';
              rec.deliveryStatus = 'delivered';
              rec.deliveryNote = 'PDF dispatched directly via messaging gateway and saved to portal inbox.';
            }
          }
        }
      } catch {
        // Non-fatal: portal notifications remain saved
      }
    }

    if (data.parentNotifications.length > 1000) {
      data.parentNotifications.length = 1000;
    }

    const clsObj = classId !== 'all' ? data.classes.find((c) => c.id === classId) : null;
    const dispatch: ResultDispatchRecord = {
      id: dispatchId,
      at: now,
      by: req.session!.name,
      term,
      year,
      examType,
      classId: clsObj ? clsObj.id : 'all',
      className: clsObj ? clsObj.name : 'All classes',
      totalPublished: recipients.length,
      whatsappSentCount,
      emailedCount,
      webhookCount,
      portalNotifiedCount: recipients.length,
      missingContactCount,
      recipients,
    };

    data.dispatches.unshift(dispatch);
    if (data.dispatches.length > 50) {
      data.dispatches.length = 50;
    }

    addAudit(
      db,
      school.id,
      req.session!,
      'Send PDF report cards directly to parents',
      `${recipients.length} PDF cards dispatched · WA Cloud: ${whatsappSentCount} · Email: ${emailedCount} · ${term} ${year}`
    );
    saveDb(db);
    res.json({ dispatch, state: sanitizePortalState(db, req.session!) });
  });

  /* ---------------- Resources ---------------- */
  app.post('/api/portal/resources', requireAuth, requireRoles('admin', 'super'), (req: AuthedRequest, res) => {
    const db = getDb();
    const school = getSchool(db, req.session!.schoolId);
    const data = getSchoolData(db, school.id);
    const b = req.body || {};
    if (!b.title || !isSafePdfDataUrl(b.dataUrl)) {
      res.status(400).json({ error: 'Title and a valid PDF file are required.' });
      return;
    }
    data.resources.unshift({
      id: uid('res'),
      title: String(b.title).trim(),
      type: String(b.type || 'Past Paper'),
      subjectId: String(b.subjectId || ''),
      classId: String(b.classId || ''),
      year: String(b.year || ''),
      term: String(b.term || ''),
      filename: String(b.filename || 'resource.pdf'),
      size: Number(b.size || 0),
      dataUrl: b.dataUrl,
      uploadedAt: new Date().toISOString(),
    });
    addAudit(db, school.id, req.session!, 'Upload resource', String(b.title));
    saveDb(db);
    res.json(sanitizePortalState(db, req.session!));
  });

  app.delete('/api/portal/resources/:id', requireAuth, requireRoles('admin', 'super'), (req: AuthedRequest, res) => {
    const db = getDb();
    const school = getSchool(db, req.session!.schoolId);
    const data = getSchoolData(db, school.id);
    data.resources = data.resources.filter((r) => r.id !== req.params.id);
    addAudit(db, school.id, req.session!, 'Delete resource', req.params.id);
    saveDb(db);
    res.json(sanitizePortalState(db, req.session!));
  });

  /* ---------------- Backups & Export ---------------- */
  app.post('/api/portal/backups', requireAuth, requireRoles('admin', 'super'), (req: AuthedRequest, res) => {
    const db = getDb();
    const school = getSchool(db, req.session!.schoolId);
    createBackup(db, school.id, req.session!.name, String(req.body?.label || 'Manual backup'));
    saveDb(db);
    res.json(sanitizePortalState(db, req.session!));
  });

  app.post('/api/portal/backups/:id/restore', requireAuth, requireRoles('admin', 'super'), (req: AuthedRequest, res) => {
    const db = getDb();
    const school = getSchool(db, req.session!.schoolId);
    const data = getSchoolData(db, school.id);
    const b = data.backups.find((x) => x.id === req.params.id);
    if (!b) {
      res.status(404).json({ error: 'Backup not found.' });
      return;
    }
    const snap = JSON.parse(b.snapshot);
    Object.assign(data, snap);
    addAudit(db, school.id, req.session!, 'Restore backup', b.id);
    saveDb(db);
    res.json(sanitizePortalState(db, req.session!));
  });

  app.post('/api/portal/restore-json', requireAuth, requireRoles('admin', 'super'), (req: AuthedRequest, res) => {
    const db = getDb();
    const school = getSchool(db, req.session!.schoolId);
    const data = getSchoolData(db, school.id);
    const snap = req.body?.snapshot;
    if (!snap || typeof snap !== 'object' || !Array.isArray(snap.students) || !Array.isArray(snap.classes)) {
      res.status(400).json({ error: 'Invalid backup file. Choose a JSON backup exported from this portal.' });
      return;
    }
    createBackup(db, school.id, req.session!.name, 'Before restoring JSON backup');
    data.classes = Array.isArray(snap.classes) ? snap.classes : data.classes;
    data.subjects = Array.isArray(snap.subjects) ? snap.subjects : data.subjects;
    data.students = Array.isArray(snap.students) ? snap.students : data.students;
    data.teachers = Array.isArray(snap.teachers) ? snap.teachers : data.teachers;
    data.parents = Array.isArray(snap.parents) ? snap.parents : data.parents;
    data.marks = Array.isArray(snap.marks) ? snap.marks : data.marks;
    data.reportCards = Array.isArray(snap.reportCards) ? snap.reportCards : data.reportCards;
    data.resources = Array.isArray(snap.resources) ? snap.resources : data.resources;
    data.assignments = Array.isArray(snap.assignments) ? snap.assignments : data.assignments;
    addAudit(db, school.id, req.session!, 'Restore JSON backup', `${data.students.length} students`);
    saveDb(db);
    res.json(sanitizePortalState(db, req.session!));
  });

  /* ---------------- Multi-School Management (Admin / Super) ---------------- */
  app.post('/api/portal/schools', requireAuth, requireRoles('admin', 'super'), (req: AuthedRequest, res) => {
    const db = getDb();
    const currentSchool = getSchool(db, req.session!.schoolId);
    const b = req.body || {};
    const name = String(b.name || '').trim();
    const adminUser = String(b.adminUser || '').trim();
    const adminPass = String(b.adminPass || '').trim();
    if (!name || !adminUser || adminPass.length < 6) {
      res.status(400).json({ error: 'School name, admin username, and password (min 6 chars) are required.' });
      return;
    }
    if (adminUser.length < 3) {
      res.status(400).json({ error: 'Admin username must be at least 3 characters.' });
      return;
    }
    const rawAdminEmail =
      b.adminEmail !== undefined
        ? String(b.adminEmail || '').trim()
        : (req.session!.email || currentSchool.admin.email || '').trim();
    if (rawAdminEmail.length > 240) {
      res.status(400).json({ error: 'Admin email list is too long.' });
      return;
    }
    const adminEmails = parseEmailAllowlist(rawAdminEmail);
    const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    for (const em of adminEmails) {
      if (!emailRe.test(em)) {
        res.status(400).json({ error: `Invalid admin email address: ${em}` });
        return;
      }
    }

    const sid = uid('sch');
    const owner = isOwnerSession(db, req.session!);
    const requestedStatus =
      owner && ['active', 'pending', 'suspended', 'rejected'].includes(b.status)
        ? b.status
        : owner
          ? 'active'
          : 'pending';
    const newSchool: SchoolRecord = {
      id: sid,
      name,
      code: String(b.code || name.slice(0, 3).toUpperCase()).trim() || 'SCH',
      centreNumber: String(b.centreNumber || '').trim(),
      motto: String(b.motto || '').trim(),
      address: String(b.address || '').trim(),
      district: String(b.district || '').trim(),
      email: String(b.email || '').trim(),
      phone: String(b.phone || '').trim(),
      headteacher: String(b.headteacher || '').trim(),
      logo: isSafeImageDataUrl(b.logo) && b.logo ? b.logo : DEFAULT_SCHOOL_LOGO,
      stamp: '',
      signature: '',
      primary: '#0F2D52',
      secondary: '#D4AF37',
      status: requestedStatus,
      createdAt: new Date().toISOString(),
      createdBySchoolId: req.session!.homeSchoolId || req.session!.schoolId,
      limits: { students: 1000, teachers: 60, storage: 250, years: 4 },
      admin: {
        name: String(b.adminName || 'School Administrator').trim() || 'School Administrator',
        username: adminUser,
        passwordHash: hashPassword(adminPass),
        email: adminEmails.join(', '),
      },
      settings: {
        academicYear: '2026/2027',
        term: 'Term 1',
        examType: 'Mid-Term',
        examName: 'Mid-Term Examination',
        contactLine: [b.address, b.phone].map((v) => String(v || '').trim()).filter(Boolean).join(' · '),
        passMark: 40,
        minPasses: 6,
        pointsCap: 40,
        grading: DEFAULT_GRADING,
        showStamp: true,
        showSignature: true,
        passwordNeverExpires: true,
        theme: 'light',
      },
    };
    db.schools.push(newSchool);
    const sData = emptySchoolData();
    if (b.seed !== false) seedDefaultSubjectsAndClasses(sData);
    db.schoolData[sid] = sData;
    addAudit(
      db,
      req.session!.schoolId,
      req.session!,
      requestedStatus === 'pending' ? 'Submit school for approval' : 'Add school',
      newSchool.name
    );
    if (requestedStatus === 'pending' && db.schools[0] && db.schools[0].id !== req.session!.schoolId) {
      addAudit(db, db.schools[0].id, req.session!, 'New school pending approval', newSchool.name);
    }
    saveDb(db);
    res.json(sanitizePortalState(db, req.session!));
  });

  app.put('/api/portal/schools/:id', requireAuth, requireRoles('admin', 'super'), (req: AuthedRequest, res) => {
    const db = getDb();
    const sc = db.schools.find((s) => s.id === req.params.id);
    if (!sc) {
      res.status(404).json({ error: 'School not found.' });
      return;
    }
    if (!canManageSchool(db, req.session!, sc)) {
      res.status(403).json({ error: 'You do not have permission to update this school.' });
      return;
    }
    const owner = isOwnerSession(db, req.session!);
    const b = req.body || {};
    if (b.status !== undefined && !owner) {
      res.status(403).json({ error: 'Only the portal owner can approve or change school status.' });
      return;
    }
    const prevStatus = sc.status;
    if (typeof b.name === 'string' && b.name.trim()) sc.name = b.name.trim();
    if (typeof b.code === 'string' && b.code.trim()) sc.code = b.code.trim();
    if (typeof b.centreNumber === 'string') sc.centreNumber = b.centreNumber.trim();
    if (typeof b.motto === 'string') sc.motto = b.motto.trim();
    if (typeof b.address === 'string') sc.address = b.address.trim();
    if (typeof b.district === 'string') sc.district = b.district.trim();
    if (typeof b.email === 'string') sc.email = b.email.trim();
    if (typeof b.phone === 'string') sc.phone = b.phone.trim();
    if (typeof b.headteacher === 'string') sc.headteacher = b.headteacher.trim();
    if (owner && ['active', 'pending', 'suspended', 'rejected'].includes(b.status)) {
      sc.status = b.status;
    }
    if (typeof b.adminName === 'string' && b.adminName.trim()) sc.admin.name = b.adminName.trim();
    if (typeof b.adminUser === 'string') {
      if (b.adminUser.trim().length < 3) {
        res.status(400).json({ error: 'Admin username must be at least 3 characters.' });
        return;
      }
      sc.admin.username = b.adminUser.trim();
    }
    if (typeof b.adminEmail === 'string') {
      if (b.adminEmail.trim().length > 240) {
        res.status(400).json({ error: 'Admin email list is too long.' });
        return;
      }
      const adminEmails = parseEmailAllowlist(b.adminEmail);
      const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      for (const em of adminEmails) {
        if (!emailRe.test(em)) {
          res.status(400).json({ error: `Invalid admin email address: ${em}` });
          return;
        }
      }
      sc.admin.email = adminEmails.join(', ');
    }
    if (typeof b.adminPass === 'string' && b.adminPass.trim()) {
      if (b.adminPass.trim().length < 6) {
        res.status(400).json({ error: 'Admin password must be at least 6 characters.' });
        return;
      }
      sc.admin.passwordHash = hashPassword(b.adminPass.trim());
    }
    sc.settings = { ...sc.settings, passwordNeverExpires: true };
    const statusChanged = b.status && sc.status !== prevStatus;
    const auditAction = statusChanged
      ? sc.status === 'active'
        ? 'Approve school'
        : sc.status === 'rejected'
          ? 'Reject school'
          : sc.status === 'suspended'
            ? 'Suspend school'
            : 'Update school status'
      : 'Update school record';
    addAudit(db, sc.id, req.session!, auditAction, sc.name);
    if (statusChanged && db.schools[0] && db.schools[0].id !== sc.id) {
      addAudit(db, db.schools[0].id, req.session!, auditAction, sc.name);
    }
    saveDb(db);
    res.json(sanitizePortalState(db, req.session!));
  });

  app.post('/api/portal/schools/:id/open', requireAuth, requireRoles('admin', 'super'), (req: AuthedRequest, res) => {
    const db = getDb();
    const sc = db.schools.find((s) => s.id === req.params.id);
    if (!sc) {
      res.status(404).json({ error: 'School not found.' });
      return;
    }
    if (!canManageSchool(db, req.session!, sc)) {
      res.status(403).json({ error: 'You do not have permission to open this school.' });
      return;
    }
    if (!isOwnerSession(db, req.session!) && sc.status !== 'active') {
      res.status(403).json({ error: schoolStatusError(sc.status) });
      return;
    }
    if (req.session!.role === 'super') {
      db.activeSchoolId = sc.id;
    }
    const nextSession = {
      role: req.session!.role === 'super' ? ('super' as const) : ('admin' as const),
      schoolId: sc.id,
      homeSchoolId: req.session!.homeSchoolId || req.session!.schoolId,
      name:
        req.session!.role === 'super'
          ? req.session!.name
          : req.session!.authProvider === 'google'
            ? req.session!.name
            : sc.admin.name || 'Administrator',
      email: req.session!.email,
      authProvider: req.session!.authProvider,
    };
    addAudit(db, sc.id, req.session!, 'Switch school portal', sc.name);
    saveDb(db);
    res.json({ token: signToken(nextSession), session: nextSession });
  });

  app.delete('/api/portal/schools/:id', requireAuth, requireRoles('admin', 'super'), (req: AuthedRequest, res) => {
    const db = getDb();
    const sc = db.schools.find((s) => s.id === req.params.id);
    if (!sc) {
      res.status(404).json({ error: 'School not found.' });
      return;
    }
    if (!canManageSchool(db, req.session!, sc)) {
      res.status(403).json({ error: 'You do not have permission to delete this school.' });
      return;
    }
    if (db.schools.length <= 1) {
      res.status(400).json({ error: 'At least one school must remain.' });
      return;
    }
    if (sc.id === req.session!.schoolId) {
      res.status(400).json({ error: 'Switch to another school before deleting the currently open school.' });
      return;
    }
    db.schools = db.schools.filter((s) => s.id !== sc.id);
    delete db.schoolData[sc.id];
    if (db.activeSchoolId === sc.id) db.activeSchoolId = db.schools[0].id;
    addAudit(db, req.session!.schoolId, req.session!, 'Delete school', sc.name);
    saveDb(db);
    res.json(sanitizePortalState(db, req.session!));
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  /* ---------------- Vite / Static Serving ---------------- */
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true, allowedHosts: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Student Information System listening on http://localhost:${PORT}`);
  });
}

startServer();
