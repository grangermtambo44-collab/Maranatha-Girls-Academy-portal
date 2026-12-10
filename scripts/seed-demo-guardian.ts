import fs from 'node:fs';
import path from 'node:path';
import { hashPassword } from '../server/auth';
import type { MarkRecord, ParentRecord, ReportCardRecord, ResultDispatchRecord, StudentRecord } from '../server/store';

const DB_PATH = path.resolve(process.cwd(), 'data/portal-db.json');

async function seed() {
  if (!fs.existsSync(DB_PATH)) {
    console.error('portal-db.json not found');
    process.exit(1);
  }

  const raw = fs.readFileSync(DB_PATH, 'utf8');
  const db = JSON.parse(raw);
  const schoolId = db.activeSchoolId || 'sch_main';
  const school = db.schools.find((s: any) => s.id === schoolId) || db.schools[0];
  if (!db.schoolData[school.id]) {
    db.schoolData[school.id] = {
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
      counters: { adm: 0 },
    };
  }

  const data = db.schoolData[school.id];
  const now = new Date().toISOString();
  const term = school.settings?.term || 'Term 1';
  const year = school.settings?.academicYear || '2026/2027';
  const examType = school.settings?.examType || 'Mid-Term';
  const examName = school.settings?.examName || 'Mid-Term Examination';

  // Demo student for guardian 0993278993
  const demoStudentId = 'stu_demo_0993278993';
  const targetGuardianPhone = '0993278993';

  // Remove previous demo records if present
  data.students = (data.students || []).filter((s: StudentRecord) => s.id !== demoStudentId && s.parentPhone !== targetGuardianPhone);
  data.parents = (data.parents || []).filter((p: ParentRecord) => p.studentId !== demoStudentId && p.phone !== targetGuardianPhone);
  data.marks = (data.marks || []).filter((m: MarkRecord) => m.studentId !== demoStudentId);
  data.reportCards = (data.reportCards || []).filter((c: ReportCardRecord) => c.studentId !== demoStudentId);

  // Student 1: Primary Target - Guardian 0993278993
  const studentPw = hashPassword('Student@1001');
  const parentPw = hashPassword('Parent@1001');

  const chikondi: StudentRecord = {
    id: demoStudentId,
    admNo: `${school.code || 'SCH'}/001`,
    examNo: '1001',
    name: 'CHIKONDI PHIRI',
    gender: 'F',
    dob: '2011-04-18',
    classId: 'cls_form1a',
    stream: 'A',
    parentName: 'Mr. Godfrey Phiri',
    parentPhone: targetGuardianPhone,
    parentEmail: 'gphiri.guardian@gmail.com',
    photo: '',
    status: 'active',
    archived: false,
    credentials: {
      username: '1001',
      passwordHash: studentPw,
      active: true,
    },
    createdAt: now,
  };
  data.students.push(chikondi);

  const parentChikondi: ParentRecord = {
    id: 'par_demo_0993278993',
    name: 'Mr. Godfrey Phiri',
    studentId: demoStudentId,
    phone: targetGuardianPhone,
    username: 'p1001',
    passwordHash: parentPw,
    active: true,
    createdAt: now,
  };
  data.parents.push(parentChikondi);

  // Add 4 classmates if no other students exist
  const classmates = [
    {
      id: 'stu_demo_1002',
      admNo: `${school.code || 'SCH'}/002`,
      examNo: '1002',
      name: 'TAMANDANI BANDA',
      gender: 'M',
      parentName: 'Mrs. Martha Banda',
      parentPhone: '0888123456',
    },
    {
      id: 'stu_demo_1003',
      admNo: `${school.code || 'SCH'}/003`,
      examNo: '1003',
      name: 'CHISOMO KACHALE',
      gender: 'F',
      parentName: 'Mr. Emmanuel Kachale',
      parentPhone: '0999234567',
    },
    {
      id: 'stu_demo_1004',
      admNo: `${school.code || 'SCH'}/004`,
      examNo: '1004',
      name: 'BLESSINGS MHANGO',
      gender: 'M',
      parentName: 'Mr. Patrick Mhango',
      parentPhone: '0884345678',
    },
    {
      id: 'stu_demo_1005',
      admNo: `${school.code || 'SCH'}/005`,
      examNo: '1005',
      name: 'FAITH CHIRWA',
      gender: 'F',
      parentName: 'Mrs. Rachel Chirwa',
      parentPhone: '0991456789',
    },
  ];

  for (const cm of classmates) {
    if (!data.students.some((s: StudentRecord) => s.id === cm.id)) {
      data.students.push({
        id: cm.id,
        admNo: cm.admNo,
        examNo: cm.examNo,
        name: cm.name,
        gender: cm.gender,
        dob: '2011-06-12',
        classId: 'cls_form1a',
        stream: 'A',
        parentName: cm.parentName,
        parentPhone: cm.parentPhone,
        parentEmail: '',
        photo: '',
        status: 'active',
        archived: false,
        credentials: {
          username: cm.examNo,
          passwordHash: hashPassword(`Student@${cm.examNo}`),
          active: true,
        },
        createdAt: now,
      });

      data.parents.push({
        id: `par_${cm.id}`,
        name: cm.parentName,
        studentId: cm.id,
        phone: cm.parentPhone,
        username: `p${cm.examNo}`,
        passwordHash: hashPassword(`Parent@${cm.examNo}`),
        active: true,
        createdAt: now,
      });
    }
  }

  // Marks for Form 1A subjects
  // Subjects in Form 1A:
  // sub_english, sub_chichewa, sub_mathematics, sub_agriculture, sub_biology,
  // sub_bibleknowledge, sub_geography, sub_history, sub_businessstudie, sub_computerstudie
  const studentScores: Record<string, Record<string, number>> = {
    [demoStudentId]: {
      sub_english: 84, // 1
      sub_mathematics: 88, // 1
      sub_biology: 82, // 1
      sub_computerstudie: 92, // 1
      sub_bibleknowledge: 85, // 1
      sub_geography: 81, // 1
      sub_agriculture: 78, // 2
      sub_businessstudie: 79, // 2
      sub_chichewa: 76, // 2
      sub_history: 73, // 3
    },
    stu_demo_1002: {
      sub_english: 76,
      sub_mathematics: 80,
      sub_biology: 74,
      sub_computerstudie: 84,
      sub_bibleknowledge: 78,
      sub_geography: 72,
      sub_agriculture: 70,
      sub_businessstudie: 71,
      sub_chichewa: 68,
      sub_history: 69,
    },
    stu_demo_1003: {
      sub_english: 72,
      sub_mathematics: 75,
      sub_biology: 68,
      sub_computerstudie: 79,
      sub_bibleknowledge: 74,
      sub_geography: 65,
      sub_agriculture: 64,
      sub_businessstudie: 66,
      sub_chichewa: 65,
      sub_history: 67,
    },
    stu_demo_1004: {
      sub_english: 66,
      sub_mathematics: 68,
      sub_biology: 62,
      sub_computerstudie: 70,
      sub_bibleknowledge: 67,
      sub_geography: 58,
      sub_agriculture: 60,
      sub_businessstudie: 62,
      sub_chichewa: 64,
      sub_history: 59,
    },
    stu_demo_1005: {
      sub_english: 60,
      sub_mathematics: 58,
      sub_biology: 56,
      sub_computerstudie: 64,
      sub_bibleknowledge: 61,
      sub_geography: 54,
      sub_agriculture: 55,
      sub_businessstudie: 57,
      sub_chichewa: 59,
      sub_history: 54,
    },
  };

  for (const [sId, scores] of Object.entries(studentScores)) {
    for (const [subId, score] of Object.entries(scores)) {
      data.marks = (data.marks || []).filter(
        (m: MarkRecord) =>
          !(m.studentId === sId && m.subjectId === subId && m.term === term && m.year === year && m.examType === examType)
      );
      data.marks.push({
        id: `m_${sId}_${subId}`,
        studentId: sId,
        subjectId: subId,
        classId: 'cls_form1a',
        term,
        year,
        examType,
        score,
        updatedAt: now,
      });
    }
  }

  // Published Report Card for Chikondi Phiri
  const card: ReportCardRecord = {
    id: `rc_${demoStudentId}_${term.replace(/\s+/g, '_')}_${year.replace(/\D/g, '')}`,
    studentId: demoStudentId,
    classId: 'cls_form1a',
    term,
    year,
    examType,
    examName,
    position: 1,
    of: 5,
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
    generatedBy: 'School Administrator',
  };
  data.reportCards.push(card);

  // Cards for other classmates
  const otherRanks = [
    { id: 'stu_demo_1002', pos: 2, pts: 11, teacher: 'Very good effort. Can aim for position 1 with more focus in Languages.' },
    { id: 'stu_demo_1003', pos: 3, pts: 14, teacher: 'Good performance. Consistent and well disciplined.' },
    { id: 'stu_demo_1004', pos: 4, pts: 18, teacher: 'Satisfactory work. Put more effort in Sciences and Geography.' },
    { id: 'stu_demo_1005', pos: 5, pts: 22, teacher: 'Fair attempt. Regular revision will improve scores next term.' },
  ];

  for (const o of otherRanks) {
    data.reportCards.push({
      id: `rc_${o.id}_${term.replace(/\s+/g, '_')}_${year.replace(/\D/g, '')}`,
      studentId: o.id,
      classId: 'cls_form1a',
      term,
      year,
      examType,
      examName,
      position: o.pos,
      of: 5,
      points: o.pts,
      status: 'published',
      remarks: {
        teacher: o.teacher,
        head: 'Good effort this term. Strive for higher performance next term.',
        edited: true,
      },
      createdAt: now,
      publishedAt: now,
      lastSentToParentsAt: now,
      generatedBy: 'School Administrator',
    });
  }

  // WhatsApp Message for guardian 0993278993
  const waMsg = [
    `🎓 *${school.name}*`,
    `📋 *Official Exam Report* (${examName}, ${term} ${year})`,
    ``,
    `👤 *Student:* CHIKONDI PHIRI`,
    `🏫 *Class:* Form 1A (Adm: ${chikondi.admNo})`,
    `🏆 *Position:* 1/5 | *Points:* 6 | *Average:* 81.8%`,
    `🎖️ *Award:* JCE (Qualified)`,
    `📚 *Subjects:* COM 92% (1), MAT 88% (1), BIB 85% (1), ENG 84% (1), BIO 82% (1), GEO 81% (1), BUS 79% (2), AGR 78% (2), CHI 76% (2), HIS 73% (3)`,
    `💬 *Teacher Remark:* An exceptionally brilliant and consistent performance across all subjects. Keep up the dedication, Chikondi!`,
    ``,
    `🔗 View full signed report card on the school portal.`,
  ].join('\n');

  // Dispatch record
  const dispatchRec: ResultDispatchRecord = {
    id: `dsp_demo_${Date.now()}`,
    at: now,
    by: 'School Administrator',
    term,
    year,
    examType,
    classId: 'cls_form1a',
    className: 'Form 1A',
    totalPublished: 5,
    emailedCount: 1,
    webhookCount: 0,
    portalNotifiedCount: 5,
    missingContactCount: 0,
    recipients: [
      {
        studentId: demoStudentId,
        studentName: 'CHIKONDI PHIRI',
        className: 'Form 1A',
        parentName: 'Mr. Godfrey Phiri',
        parentPhone: targetGuardianPhone,
        parentEmail: 'gphiri.guardian@gmail.com',
        positionText: '1/5',
        points: 6,
        average: 81.8,
        award: 'JCE (Qualified)',
        message: waMsg,
        channel: 'email+portal',
        deliveryStatus: 'delivered',
        deliveryNote: 'Delivered to portal inbox & parent contact',
      },
      ...classmates.map((cm, idx) => ({
        studentId: cm.id,
        studentName: cm.name,
        className: 'Form 1A',
        parentName: cm.parentName,
        parentPhone: cm.parentPhone,
        parentEmail: '',
        positionText: `${idx + 2}/5`,
        points: otherRanks[idx].pts,
        average: 74 - idx * 5,
        award: 'JCE (Qualified)',
        message: `Official Exam Report for ${cm.name}: Position ${idx + 2}/5, Points: ${otherRanks[idx].pts}.`,
        channel: 'portal' as const,
        deliveryStatus: 'delivered' as const,
        deliveryNote: 'Delivered to portal inbox',
      })),
    ],
  };

  data.dispatches = [dispatchRec, ...(data.dispatches || [])];
  data.counters = data.counters || { adm: 5 };
  data.counters.adm = Math.max(data.counters.adm || 0, 5);

  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2), 'utf8');
  console.log('Successfully created demo report card for guardian 0993278993!');
  console.log('Student:', chikondi.name, 'Adm:', chikondi.admNo, 'Class: Form 1A');
  console.log('Guardian Phone:', targetGuardianPhone, 'Position: 1/5, Points: 6, Avg: 81.8%');
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
