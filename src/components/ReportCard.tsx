import React from 'react';
import type { Lang, PortalState, ReportCard, Student } from '../types';
import {
  classTeacherRemark,
  computeSummary,
  DEFAULT_GRADING,
  fmtDate,
  gradeColor,
  headRemark,
  positionOf,
  subjectScale,
} from '../lib/grading';
import { SchoolMottoLabel } from './PortalShell';

export function ReportCardSheet({
  state,
  student,
  term,
  year,
  examType,
  card,
  position,
  lang,
}: {
  state: PortalState;
  student: Student;
  term?: string;
  year?: string;
  examType?: string;
  card?: ReportCard;
  position?: { position: number | null; of: number | null };
  lang: Lang;
}) {
  const st = state.school.settings;
  const effTerm = term || st.term;
  const effYear = year || st.academicYear;
  const effExam = examType || st.examType;
  const sum = computeSummary(state, student, { term: effTerm, year: effYear, examType: effExam }, lang);
  const rc =
    card ||
    state.data.reportCards.find(
      (c) => c.studentId === student.id && c.term === effTerm && c.year === effYear && c.examType === effExam
    );
  const pos = position || positionOf(state, student.id, { term: effTerm, year: effYear, examType: effExam }, lang) || { position: null, of: null };
  const cls = state.data.classes.find((c) => c.id === student.classId);
  const classTeacher = cls?.teacherId
    ? state.data.teachers.find((t) => t.id === cls.teacherId)?.name || 'Class teacher'
    : 'Class teacher';
  const school = state.school;
  const examLabel = rc?.examName || st.examName || `${effExam} Examination`;
  const grading = st.grading || DEFAULT_GRADING;

  const edited = Boolean(rc?.remarks?.edited);
  const teacherRem = (edited && rc?.remarks?.teacher) || classTeacherRemark(sum.points, lang);
  const headRem = (edited && rc?.remarks?.head) || headRemark(sum, lang);

  return (
    <div className="rc-sheet mb-6 last:mb-0">
      <div className="bg-gradient-to-br from-[#0F2D52] to-[#1b4b86] text-white px-5 py-3.5 flex items-center gap-4 border-b-[3px] border-[#D4AF37]">
        <img
          src={
            school.logo && school.logo !== '/school-logo.webp'
              ? school.logo
              : '/assets/aistudio/328116092_907923070401851_3416066785277071652_n_fc49b1da.jpg'
          }
          alt="School logo"
          className="w-14 h-14 object-contain rounded-lg bg-white/95 p-0.5 shrink-0"
        />
        <div className="flex-1 text-center overflow-visible">
          <div className="text-lg font-extrabold tracking-wide uppercase leading-tight">
            {school.name && school.name !== 'Your School Name' ? school.name : 'MARANATHA GIRLS ACADEMY'}
          </div>
          <div className="my-1 flex justify-center">
            <SchoolMottoLabel motto={school.motto} size="sm" />
          </div>
          <div className="inline-block mt-0.5 bg-[#D4AF37] text-[#241d05] font-extrabold text-[11px] tracking-widest px-3.5 py-0.5 rounded-full uppercase">
            {(cls ? cls.name : '')} {effTerm} Report Card
          </div>
          {st.contactLine && <div className="text-[10px] text-[#d6e2f3] mt-1">{st.contactLine}</div>}
        </div>
        <img
          src={
            school.logo && school.logo !== '/school-logo.webp'
              ? school.logo
              : '/assets/aistudio/328116092_907923070401851_3416066785277071652_n_fc49b1da.jpg'
          }
          alt="School logo"
          className="w-14 h-14 object-contain rounded-lg bg-white/95 p-0.5 shrink-0"
        />
      </div>

      <div className="border-x border-b border-[#dfe6f0] px-3 py-2.5 bg-white">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-3 gap-y-1.5 text-[11px]">
          <div className="sm:col-span-2">
            <span className="block text-[9px] uppercase tracking-wider text-[#5a6b82]">Student name</span>
            <span className="block font-bold text-[#0f2440] border-b border-dotted border-[#c3cede] pb-0.5 truncate">
              {student.name}
            </span>
          </div>
          <div>
            <span className="block text-[9px] uppercase tracking-wider text-[#5a6b82]">Class</span>
            <span className="block font-bold text-[#0f2440] border-b border-dotted border-[#c3cede] pb-0.5">
              {cls ? cls.name : '—'}
            </span>
          </div>
          <div>
            <span className="block text-[9px] uppercase tracking-wider text-[#5a6b82]">Form</span>
            <span className="block font-bold text-[#0f2440] border-b border-dotted border-[#c3cede] pb-0.5">
              Form {cls ? cls.level : '—'}
            </span>
          </div>
          <div>
            <span className="block text-[9px] uppercase tracking-wider text-[#5a6b82]">Position</span>
            <span className="block font-bold text-[#0f2440] border-b border-dotted border-[#c3cede] pb-0.5">
              {pos.position ? `${pos.position}${pos.of ? ` of ${pos.of}` : ''}` : '—'}
            </span>
          </div>
          <div>
            <span className="block text-[9px] uppercase tracking-wider text-[#5a6b82]">Points</span>
            <span className="block font-bold text-[#0f2440] border-b border-dotted border-[#c3cede] pb-0.5">
              {sum.points !== null ? sum.points : '—'}
            </span>
          </div>
          <div>
            <span className="block text-[9px] uppercase tracking-wider text-[#5a6b82]">Enrolment</span>
            <span className="block font-bold text-[#0f2440] border-b border-dotted border-[#c3cede] pb-0.5">
              {student.admNo || student.examNo || '—'}
            </span>
          </div>
          <div>
            <span className="block text-[9px] uppercase tracking-wider text-[#5a6b82]">Award</span>
            <span
              className="block font-extrabold border-b border-dotted border-[#c3cede] pb-0.5"
              style={{ color: sum.qualified ? '#15733a' : '#a31626' }}
            >
              {sum.status}
            </span>
          </div>
          <div className="col-span-2 sm:col-span-4">
            <span className="block text-[9px] uppercase tracking-wider text-[#5a6b82]">Examination</span>
            <span className="block font-bold text-[#0f2440] border-b border-dotted border-[#c3cede] pb-0.5">
              {examLabel} · {effYear}
            </span>
          </div>
        </div>
      </div>

      <div className="bg-[#f7e08a] border border-[#e3c866] text-[#3a2c05] font-extrabold text-center text-[11px] tracking-wider py-1 uppercase">
        Academic year {effYear} · {effTerm} · {effExam}
      </div>

      <div className="p-3">
        <table className="rc-table">
          <thead>
            <tr>
              <th className="w-[34%] text-left">Subject</th>
              <th className="w-[12%]">Marks</th>
              <th className="w-[11%]">Grade</th>
              <th className="w-[22%]">Remark</th>
              <th className="text-left">Teacher / signature</th>
            </tr>
          </thead>
          <tbody>
            {sum.rows.length === 0 ? (
              <tr>
                <td colSpan={5} className="text-center py-4 text-[#7b8aa0]">
                  No marks have been entered for this term.
                </td>
              </tr>
            ) : (
              sum.rows.map((r) => (
                <tr key={r.subjectId} className={`${r.counted ? 'counted' : ''} ${r.passed ? '' : 'failed'}`}>
                  <td className="sub-cell font-semibold text-[#162b45]">
                    {r.subject}
                    {r.counted && (
                      <span className="inline-block bg-[#D4AF37] text-[#2b2104] text-[8px] font-extrabold px-1 py-0.2 rounded ml-1.5 align-middle">
                        BEST 6
                      </span>
                    )}
                  </td>
                  <td className="text-center font-bold">{r.score}</td>
                  <td className="text-center font-extrabold" style={{ color: gradeColor(r.points) }}>
                    {r.band ? r.band.grade : '—'}
                  </td>
                  <td className="text-center">{r.band ? r.band.label : '—'}</td>
                  <td className="text-[#75849a] italic text-[10px]">{r.teacher || ''}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 mt-2.5">
          <div className="border border-[#dbe3ee] rounded p-2 bg-white">
            <h5 className="text-[9px] uppercase tracking-wider text-[#4a5c75] font-bold mb-1">
              Subject performance
            </h5>
            <div className="relative flex items-end gap-1 h-24 pt-3 pl-4 pr-1 border-b border-[#c9d4e4]">
              {sum.rows.map((r) => (
                <div
                  key={r.subjectId}
                  className="flex-1 rounded-t relative min-h-[2px]"
                  style={{
                    height: `${Math.max(2, r.score)}%`,
                    background: r.counted ? '#0F2D52' : r.passed ? '#7d94b3' : '#c9a0a5',
                  }}
                >
                  <span className="absolute -top-3 left-0 right-0 text-center text-[8px] text-[#33475f] font-semibold">
                    {r.score}
                  </span>
                </div>
              ))}
              <div
                className="absolute left-0 right-0 border-t border-dashed border-red-600/75"
                style={{ bottom: `${sum.passMark}%` }}
              >
                <b className="absolute left-0 -top-2 bg-white text-[#a31626] border border-[#e8c2c7] rounded px-1 text-[7px] font-extrabold">
                  {sum.passMark}
                </b>
              </div>
            </div>
            <div className="flex gap-1 pl-4 pr-1 pt-0.5">
              {sum.rows.map((r) => (
                <span key={r.subjectId} className="flex-1 text-center text-[7px] text-[#5f7189] truncate">
                  {r.subject.slice(0, 3).toUpperCase()}
                </span>
              ))}
            </div>
          </div>

          <div className="border border-[#dbe3ee] rounded p-2 bg-white">
            <h5 className="text-[9px] uppercase tracking-wider text-[#4a5c75] font-bold mb-1">
              Grading system
            </h5>
            <div className="text-[9px] text-[#33475f]">
              {grading.map((b) => (
                <div
                  key={b.grade}
                  className="grid grid-cols-[44px_16px_1fr] gap-2 border-b border-[#eef2f8] last:border-b-0 py-0.5"
                >
                  <span className="font-bold text-[#1d2f45] tabular-nums">
                    {b.min}–{b.max}
                  </span>
                  <span className="font-extrabold text-[#0F2D52] text-center">{b.grade}</span>
                  <span>{b.label}</span>
                </div>
              ))}
            </div>
            <div className="text-[9px] text-[#5a6b82] mt-1">
              Pass mark: {sum.passMark}% · Points are the best six passed subjects.
              {sum.rows
                .filter((r) => subjectScale(state, r.subjectId).custom)
                .map((r) => (
                  <div key={r.subjectId}>
                    {r.subject} has its own scale (pass {subjectScale(state, r.subjectId).passMark}%).
                  </div>
                ))}
            </div>
          </div>
        </div>

        <div className="mt-2 border border-[#dbe3ee] rounded px-2.5 py-1.5 flex flex-wrap gap-2 items-center justify-between bg-[#f6f9fd]">
          <div>
            <span className="text-[9px] uppercase tracking-wider text-[#4a5c75] font-bold mr-1.5">
              Award status
            </span>
            <span className={`font-extrabold text-[11px] ${sum.qualified ? 'text-[#15733a]' : 'text-[#a31626]'}`}>
              {sum.status}
            </span>
          </div>
          <div className="text-[9px] text-[#5a6b82]">{sum.reason}</div>
          <div className="text-[9px] text-[#5a6b82]">
            <b>Subjects passed:</b> {sum.passedCount} &nbsp; <b>Average:</b> {sum.average}%
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2">
          <div className="border border-[#dbe3ee] rounded px-2.5 py-1.5 min-h-[44px] bg-[#fcfdff]">
            <div className="text-[9px] uppercase tracking-wider text-[#4a5c75] font-bold mb-0.5">
              Class teacher&apos;s remarks
            </div>
            <div className="text-[10px] text-[#1d2f45]">{teacherRem}</div>
          </div>
          <div className="border border-[#dbe3ee] rounded px-2.5 py-1.5 min-h-[44px] bg-[#fcfdff]">
            <div className="text-[9px] uppercase tracking-wider text-[#4a5c75] font-bold mb-0.5">
              Head teacher&apos;s remarks
            </div>
            <div className="text-[10px] text-[#1d2f45]">{headRem}</div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-[1fr_1fr_110px] gap-3 mt-3 items-end">
          <div className="border-t border-[#9fb0c6] pt-0.5 text-[9px] text-[#5a6b82] text-center">
            <b className="block text-[10px] text-[#22364e]">{classTeacher}</b>
            Class teacher
          </div>
          <div className="border-t border-[#9fb0c6] pt-0.5 text-[9px] text-[#5a6b82] text-center">
            {st.showSignature && school.signature && (
              <img src={school.signature} alt="" className="max-h-7 max-w-[130px] object-contain mx-auto mb-0.5" />
            )}
            <b className="block text-[10px] text-[#22364e]">{school.headteacher || 'Mr Aaron Banda'}</b>
            Head teacher
          </div>
          <div className="h-14 flex items-center justify-center col-span-2 sm:col-span-1">
            {st.showStamp && school.stamp ? (
              <img src={school.stamp} alt="School stamp" className="max-h-14 max-w-[100px] object-contain" />
            ) : (
              <div className="border border-dashed border-[#b9c6d8] rounded-full w-14 h-14 flex items-center justify-center text-[8px] text-[#9aa9bd] text-center leading-tight">
                School stamp
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="text-[8.5px] text-[#7c8aa0] text-center border-t border-[#e3e9f2] py-1 px-2 bg-[#f8fafd]">
        Generated by {school.name} Student Information System · {fmtDate(new Date().toISOString())} · This report is invalid without the school stamp.
      </div>
    </div>
  );
}
