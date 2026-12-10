import React, { useEffect, useMemo, useState } from 'react';
import { Award, BookOpen, CheckCircle2, Download, Eye, FileText, GraduationCap, Printer, Sparkles, TrendingUp } from 'lucide-react';
import type { Lang, PortalState, ReportCard, ResourceItem, Session, Student } from '../types';
import { api } from '../lib/api';
import {
  computeSummary,
  downloadFile,
  fmtDate,
  initials,
  pillClass,
  positionOf,
  readImageFile,
  toCSV,
} from '../lib/grading';
import { tr } from '../lib/i18n';
import { SvgLine } from './Charts';
import { SchoolMottoLabel } from './PortalShell';
import { PdfPreviewModal } from './AdminPeopleViews';
import { ReportCardSheet } from './ReportCard';
import { AccountPasswordView } from './TeacherViews';

function resolveStudent(state: PortalState, session: Session): Student | null {
  const sid = session.role === 'parent' ? session.studentId : session.id;
  return state.data.students.find((s) => s.id === sid) || state.data.students[0] || null;
}

function getPublishedCards(state: PortalState, studentId: string): ReportCard[] {
  return state.data.reportCards
    .filter((c) => c.studentId === studentId && c.status === 'published')
    .sort((a, b) => `${b.year}|${b.term}|${b.examType}`.localeCompare(`${a.year}|${a.term}|${a.examType}`));
}

function timeGreeting(): string {
  const hr = new Date().getHours();
  if (hr < 12) return 'Good morning';
  if (hr < 17) return 'Good afternoon';
  return 'Good evening';
}

export function StudentDashboardView({
  state,
  session,
  onNavigate,
  lang,
}: {
  state: PortalState;
  session: Session;
  onNavigate: (r: string) => void;
  lang: Lang;
}) {
  const student = resolveStudent(state, session);
  const st = state.school.settings;
  const publishedCards = useMemo(
    () => (student ? getPublishedCards(state, student.id) : []),
    [state.data.reportCards, student]
  );
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  if (!student) return <p className="text-sm text-[var(--muted)]">Student record not found.</p>;

  const cls = state.data.classes.find((c) => c.id === student.classId);
  const latest = publishedCards[0] || null;
  const firstName = student.name.split(/\s+/)[0] || student.name;
  const schoolLogo =
    state.school.logo && state.school.logo !== '/school-logo.webp'
      ? state.school.logo
      : '/assets/aistudio/328116092_907923070401851_3416066785277071652_n_fc49b1da.jpg';
  const schoolTitle =
    state.school.name && state.school.name !== 'Your School Name'
      ? state.school.name
      : 'MARANATHA GIRLS ACADEMY';

  if (!latest) {
    return (
      <div className="space-y-5">
        {/* Vibrant Student Welcome Hero Banner */}
        <div className="rounded-2xl bg-gradient-to-br from-[#0c1d3d] via-[#17366e] to-[#0f5b6b] text-white p-5 sm:p-6 shadow-md border-b-4 border-b-[#f59a23]">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              {student.photo ? (
                <img
                  src={student.photo}
                  alt={student.name}
                  className="w-16 h-16 rounded-full object-cover border-2 border-[#f59a23] bg-white shrink-0"
                />
              ) : (
                <div className="w-16 h-16 rounded-full bg-white/15 border-2 border-[#f59a23] text-white font-bold text-xl flex items-center justify-center shrink-0">
                  {initials(student.name)}
                </div>
              )}
              <div className="min-w-0 space-y-1 overflow-visible">
                <div className="text-xs font-semibold text-[#ffe08a] truncate">
                  {schoolTitle} · {timeGreeting()}, {firstName}
                </div>
                <h2 className="text-xl sm:text-2xl font-extrabold leading-tight truncate">{student.name}</h2>
                <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
                  <SchoolMottoLabel motto={state.school.motto} size="md" />
                  <span className="text-xs text-sky-100/90">
                    {cls?.name || '—'} · Adm {student.admNo} · Exam {student.examNo}
                  </span>
                </div>
              </div>
            </div>
            <img
              src={schoolLogo}
              alt="School crest"
              className="w-12 h-12 rounded-xl bg-white p-1 object-contain border border-white/40 hidden sm:block"
            />
          </div>
        </div>

        <div className="bg-[var(--surface)] border border-[var(--line)] border-t-[3px] border-t-sky-500 rounded-2xl p-8 text-center space-y-3 shadow-sm">
          <div className="w-12 h-12 rounded-full bg-[var(--info-soft)] text-blue-600 dark:text-sky-300 mx-auto flex items-center justify-center">
            <FileText className="w-6 h-6" />
          </div>
          <h3 className="text-lg font-bold">Results not released yet</h3>
          <p className="text-sm text-[var(--muted)] max-w-md mx-auto">
            Official report cards for <strong>{st.term} ({st.academicYear})</strong> have not been published yet. Once your school releases the results, your standing, grades, and trends will appear here.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={() => onNavigate('student-resources')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-extrabold bg-gradient-to-r from-[#fbbf24] via-[#f59a23] to-[#f97316] text-slate-950 border border-amber-300/80 hover:from-[#fde047] hover:to-[#fb923c] cursor-pointer shadow-md"
            >
              <BookOpen className="w-4 h-4" />
              Browse past papers &amp; notes
            </button>
          </div>
        </div>
      </div>
    );
  }

  const sum = computeSummary(state, student, { term: latest.term, year: latest.year, examType: latest.examType }, lang);
  const pos = positionOf(state, student.id, { term: latest.term, year: latest.year, examType: latest.examType }, lang) || {
    position: latest.position,
    of: latest.of,
  };

  const chronCards = [...publishedCards].reverse();
  const trendLabels = chronCards.map((c) => `${c.term} ${c.year}`);
  const trendSums = chronCards.map((c) =>
    computeSummary(state, student, { term: c.term, year: c.year, examType: c.examType }, lang)
  );

  const notifications = state.data.parentNotifications || [];
  const latestNotice = notifications[0] || null;
  const bestSubject = sum.rows.length
    ? [...sum.rows].sort((a, b) => b.score - a.score)[0]
    : null;

  return (
    <div className="space-y-5">
      {session.role === 'parent' && (
        <div className="sis-callout">
          Signed in as Parent/Guardian viewing <strong>{student.name}</strong> ({cls?.name || '—'}).
        </div>
      )}

      {latestNotice && (
        <div className="rounded-xl border border-teal-500/40 bg-teal-500/10 p-4 space-y-2">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1 min-w-0 flex-1">
              <div className="text-xs font-bold uppercase tracking-wide text-teal-700 dark:text-teal-300">
                School result notice · {latestNotice.term} {latestNotice.year}
              </div>
              <div className="text-sm font-bold">{latestNotice.title}</div>
            </div>
            {latestNotice.pdfCardId && (
              <button
                type="button"
                disabled={downloadingPdf}
                onClick={async () => {
                  setPdfError(null);
                  setDownloadingPdf(true);
                  try {
                    await api.downloadReportCardPdf(
                      latestNotice.pdfCardId!,
                      latestNotice.pdfFileName || 'ReportCard.pdf'
                    );
                  } catch (err) {
                    setPdfError(err instanceof Error ? err.message : 'Could not download PDF report card.');
                  } finally {
                    setDownloadingPdf(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold bg-gradient-to-r from-[#0f6b73] to-[#0d9488] text-white border border-teal-300/40 hover:from-[#117e87] hover:to-[#14b8a6] cursor-pointer disabled:opacity-50 shrink-0 shadow-md"
              >
                <Download className="w-3.5 h-3.5" />
                {downloadingPdf ? 'Preparing PDF...' : 'Download Official PDF Report Card'}
              </button>
            )}
          </div>
          <pre className="text-xs text-[var(--muted)] whitespace-pre-wrap font-sans leading-relaxed">
            {latestNotice.message}
          </pre>
          {pdfError && <div className="text-xs font-semibold text-red-600">{pdfError}</div>}
        </div>
      )}

      {/* Rich Navy → Indigo → Teal Current Standing Hero */}
      <div className="rounded-2xl bg-gradient-to-br from-[#0c1d3d] via-[#17366e] to-[#0f5b6b] text-white p-5 sm:p-6 shadow-md border-b-4 border-b-[#f59a23] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            {student.photo ? (
              <img
                src={student.photo}
                alt={student.name}
                className="w-16 h-16 rounded-full object-cover border-2 border-[#f59a23] bg-white shrink-0"
              />
            ) : (
              <div className="w-16 h-16 rounded-full bg-white/15 border-2 border-[#f59a23] text-white font-bold text-xl flex items-center justify-center shrink-0">
                {initials(student.name)}
              </div>
            )}
            <div className="min-w-0 space-y-1 overflow-visible">
              <div className="text-xs font-semibold text-[#ffe08a] truncate">
                {schoolTitle} · {timeGreeting()}, {firstName} · {latest.year} · {latest.term} · {latest.examType}
              </div>
              <h2 className="text-xl sm:text-2xl font-extrabold leading-tight truncate">{student.name}</h2>
              <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
                <SchoolMottoLabel motto={state.school.motto} size="md" />
                <span className="text-xs text-sky-100/90">
                  {cls?.name || '—'} · Adm {student.admNo} · Exam {student.examNo}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <img
              src={schoolLogo}
              alt="School crest"
              className="w-11 h-11 rounded-xl bg-white p-0.5 object-contain border border-white/30 hidden sm:block"
            />
            <button
              type="button"
              onClick={() => onNavigate('student-report')}
              className="px-4 py-2.5 rounded-xl text-sm font-extrabold bg-gradient-to-r from-[#fbbf24] via-[#f59a23] to-[#f97316] text-slate-950 border border-amber-200/80 hover:from-[#fde047] hover:to-[#fb923c] cursor-pointer shadow-md shadow-amber-950/30"
            >
              {tr('View report card', lang)}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-white/15">
          <div className="bg-amber-400/15 border border-amber-300/35 rounded-xl p-3">
            <div className="text-[11px] uppercase tracking-wider text-amber-200 font-bold">Class position</div>
            <div className="text-2xl font-extrabold mt-0.5 tabular-nums text-white">
              {pos.position ? `${pos.position}` : '—'}
              {pos.of ? <span className="text-sm font-semibold text-white/75"> of {pos.of}</span> : ''}
            </div>
          </div>
          <div className="bg-sky-400/15 border border-sky-300/35 rounded-xl p-3">
            <div className="text-[11px] uppercase tracking-wider text-sky-200 font-bold">{tr('Points', lang)}</div>
            <div className="text-2xl font-extrabold mt-0.5 tabular-nums text-white">{sum.points ?? '—'}</div>
          </div>
          <div className="bg-emerald-400/15 border border-emerald-300/35 rounded-xl p-3">
            <div className="text-[11px] uppercase tracking-wider text-emerald-200 font-bold">{tr('Average', lang)}</div>
            <div className="text-2xl font-extrabold mt-0.5 tabular-nums text-white">{sum.average}%</div>
          </div>
          <div className="bg-teal-400/15 border border-teal-300/35 rounded-xl p-3">
            <div className="text-[11px] uppercase tracking-wider text-teal-200 font-bold">{tr('Award status', lang)}</div>
            <div className="mt-1">
              <span
                className={`inline-block px-2.5 py-0.5 rounded-md text-xs font-extrabold ${
                  sum.qualified ? 'bg-emerald-400 text-emerald-950' : 'bg-amber-300 text-amber-950'
                }`}
              >
                {sum.status}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Vibrant 3-Card Academic Snapshot Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="sis-stat v2">
          <div className="flex items-start justify-between gap-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">Best subject</div>
            <div className="w-7 h-7 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <Award className="w-4 h-4" />
            </div>
          </div>
          <div className="text-xl font-extrabold mt-1 text-[#047857] dark:text-[#7ee2bc] truncate">
            {bestSubject ? `${bestSubject.subject}` : '—'}
          </div>
          <div className="text-xs text-[var(--muted)] mt-1 tabular-nums">
            {bestSubject ? `${bestSubject.score}% · Grade ${bestSubject.band?.grade ?? '—'}` : 'No marks recorded'}
          </div>
        </div>

        <div className="sis-stat v1">
          <div className="flex items-start justify-between gap-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">Subjects passed</div>
            <div className="w-7 h-7 rounded-lg bg-blue-500/15 text-blue-700 dark:text-blue-300 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-extrabold mt-1 tabular-nums text-[#1e40af] dark:text-[#9fc0ff]">
            {sum.passedCount} <span className="text-sm font-semibold text-[var(--muted)]">of {sum.sat}</span>
          </div>
          <div className="text-xs text-[var(--muted)] mt-1">
            Minimum {state.school.settings.minPasses || 6} passes required
          </div>
        </div>

        <div className="sis-stat v4">
          <div className="flex items-start justify-between gap-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">Terms published</div>
            <div className="w-7 h-7 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
              <GraduationCap className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-extrabold mt-1 tabular-nums text-[#b45309] dark:text-[#f6cb78]">
            {publishedCards.length}
          </div>
          <div className="text-xs text-[var(--muted)] mt-1">
            Latest: {latest.term} ({latest.year})
          </div>
        </div>
      </div>

      {!sum.qualified && (
        <div className="sis-callout warn">
          <strong>Certificate notice ({sum.status}):</strong> {sum.reason}. Passing English Language and at least{' '}
          {state.school.settings.minPasses || 6} subjects is required for certificate qualification.
        </div>
      )}

      {/* 2x2 Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-[var(--surface)] border border-[var(--line)] border-t-[3px] border-t-amber-500 rounded-xl p-4 shadow-sm">
          <h3 className="text-sm font-bold mb-1 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-500" />
            Points trend across terms
          </h3>
          <p className="text-xs text-[var(--muted)] mb-3">Lower aggregate points indicate stronger performance</p>
          <SvgLine
            labels={trendLabels}
            series={[
              {
                label: tr('Points', lang),
                values: trendSums.map((s) => s.points),
                color: '#d97706',
              },
            ]}
            max={54}
          />
        </div>

        <div className="bg-[var(--surface)] border border-[var(--line)] border-t-[3px] border-t-blue-600 rounded-xl p-4 shadow-sm">
          <h3 className="text-sm font-bold mb-1 flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-blue-600 dark:text-sky-400" />
            {tr('Average trend', lang)}
          </h3>
          <p className="text-xs text-[var(--muted)] mb-3">Mean score across published examinations</p>
          <SvgLine
            labels={trendLabels}
            series={[
              {
                label: tr('Average', lang),
                values: trendSums.map((s) => (s.sat > 0 ? s.average : null)),
                color: '#2563eb',
              },
            ]}
            max={100}
          />
        </div>

        <div className="bg-[var(--surface)] border border-[var(--line)] border-t-[3px] border-t-emerald-500 rounded-xl overflow-x-auto shadow-sm">
          <div className="p-4 border-b border-[var(--line)] font-bold text-sm flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            Best six subjects ({sum.best.length})
          </div>
          <table className="sis-tbl">
            <thead>
              <tr>
                <th className="text-left">{tr('Subject', lang)}</th>
                <th className="text-center">{tr('Mark', lang)}</th>
                <th className="text-center">{tr('Grade', lang)}</th>
                <th className="text-left">{tr('Remark', lang)}</th>
              </tr>
            </thead>
            <tbody>
              {sum.best.length === 0 ? (
                <tr>
                  <td colSpan={4} className="p-5 text-center text-[var(--muted)]">
                    Fewer than 1 passed subject recorded yet.
                  </td>
                </tr>
              ) : (
                sum.best.map((r) => (
                  <tr key={r.subjectId}>
                    <td className="font-semibold">{r.subject}</td>
                    <td className="text-center font-bold tabular-nums">{r.score}%</td>
                    <td className="text-center">
                      <span className={`pill ${pillClass(r.points)}`}>{r.band?.grade ?? '—'}</span>
                    </td>
                    <td className="text-xs">{r.band?.label ?? '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="bg-[var(--surface)] border border-[var(--line)] border-t-[3px] border-t-indigo-600 rounded-xl overflow-x-auto shadow-sm">
          <div className="p-4 border-b border-[var(--line)] font-bold text-sm flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-indigo-600" />
            {tr('All subject results', lang)}
          </div>
          <table className="sis-tbl">
            <thead>
              <tr>
                <th className="text-left">{tr('Subject', lang)}</th>
                <th className="text-center">{tr('Mark', lang)}</th>
                <th className="text-center">{tr('Grade', lang)}</th>
                <th className="text-left">{tr('Remark', lang)}</th>
              </tr>
            </thead>
            <tbody>
              {sum.rows.length === 0 ? (
                <tr>
                  <td colSpan={4} className="p-5 text-center text-[var(--muted)]">
                    No marks published for {latest.term} yet.
                  </td>
                </tr>
              ) : (
                sum.rows.map((r) => (
                  <tr key={r.subjectId}>
                    <td className="font-semibold">
                      {r.subject}
                      {r.counted && (
                        <span className="ml-2 text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-400/30 text-amber-900 dark:text-amber-200">
                          BEST 6
                        </span>
                      )}
                    </td>
                    <td className="text-center font-bold tabular-nums">{r.score}%</td>
                    <td className="text-center">
                      <span className={`pill ${pillClass(r.points)}`}>{r.band?.grade ?? '—'}</span>
                    </td>
                    <td className="text-xs">{r.band?.label ?? '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function StudentReportView({
  state,
  session,
  onPrintCards,
  initialCardKey,
  lang,
}: {
  state: PortalState;
  session: Session;
  onPrintCards: (students: Student[], opts?: { term: string; year: string; examType: string }) => void;
  initialCardKey?: string;
  lang: Lang;
}) {
  const student = resolveStudent(state, session);
  const publishedCards = useMemo(
    () => (student ? getPublishedCards(state, student.id) : []),
    [state.data.reportCards, student]
  );

  const [selectedKey, setSelectedKey] = useState(() => {
    if (initialCardKey) return initialCardKey;
    const first = publishedCards[0];
    return first ? `${first.year}|${first.term}|${first.examType}` : '';
  });

  useEffect(() => {
    if (initialCardKey) {
      setSelectedKey(initialCardKey);
    } else if (publishedCards.length && !publishedCards.some((c) => `${c.year}|${c.term}|${c.examType}` === selectedKey)) {
      const first = publishedCards[0];
      setSelectedKey(`${first.year}|${first.term}|${first.examType}`);
    }
  }, [initialCardKey, publishedCards, selectedKey]);

  if (!student) return <p className="text-sm text-[var(--muted)]">Student record not found.</p>;

  if (publishedCards.length === 0) {
    return (
      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-8 text-center space-y-2">
        <h3 className="text-lg font-bold">No published report cards yet</h3>
        <p className="text-sm text-[var(--muted)] max-w-md mx-auto">
          Report cards remain hidden in the student and parent portal until your school administrator publishes them.
        </p>
      </div>
    );
  }

  const activeCard =
    publishedCards.find((c) => `${c.year}|${c.term}|${c.examType}` === selectedKey) || publishedCards[0];
  const cls = state.data.classes.find((c) => c.id === student.classId);

  function exportCsv() {
    if (!student) return;
    const sum = computeSummary(
      state,
      student,
      { year: activeCard.year, term: activeCard.term, examType: activeCard.examType },
      lang
    );
    const csv = toCSV([
      ['Student', 'Class', 'Term', 'Year', 'Exam', 'Subject', 'Score (%)', 'Grade', 'Points', 'Remark'],
      ...sum.rows.map((r) => [
        student.name,
        cls?.name || '',
        activeCard.term,
        activeCard.year,
        activeCard.examType,
        r.subject,
        r.score,
        r.band?.grade ?? '',
        r.points ?? '',
        r.band?.label ?? '',
      ]),
      [],
      ['Summary', 'Points', 'Average %', 'Award', 'Reason'],
      [student.name, sum.points ?? '—', `${sum.average}%`, sum.status, sum.reason],
    ]);
    downloadFile(`report-card-${student.admNo}-${activeCard.term}.csv`, csv, 'text/csv;charset=utf-8');
  }

  return (
    <div className="space-y-4">
      {session.role === 'parent' && (
        <div className="sis-callout">
          Viewing published report card for <strong>{student.name}</strong> ({cls?.name || '—'}).
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 bg-[var(--surface)] border border-[var(--line)] rounded-xl p-3">
        <select
          value={`${activeCard.year}|${activeCard.term}|${activeCard.examType}`}
          onChange={(e) => setSelectedKey(e.target.value)}
          className="px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)] text-sm font-semibold"
        >
          {publishedCards.map((c) => {
            const k = `${c.year}|${c.term}|${c.examType}`;
            return (
              <option key={c.id} value={k}>
                {c.year} · {c.term} · {c.examType}
              </option>
            );
          })}
        </select>
        <div className="flex gap-2.5">
          <button
            type="button"
            onClick={exportCsv}
            className="px-4 py-2 rounded-xl text-xs font-bold border border-[var(--line)] bg-[var(--surface-2)] hover:bg-[#f59a23] hover:text-slate-950 hover:border-amber-400 shadow-xs cursor-pointer"
          >
            {tr('Export', lang)} CSV
          </button>
          <button
            type="button"
            onClick={() =>
              onPrintCards([student], {
                year: activeCard.year,
                term: activeCard.term,
                examType: activeCard.examType,
              })
            }
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold bg-gradient-to-r from-[var(--navy)] to-[var(--navy-700)] text-white border border-blue-400/30 hover:from-[#f59a23] hover:to-[#fbbf24] hover:text-slate-950 shadow-md cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            {tr('Print / Save PDF', lang)}
          </button>
        </div>
      </div>

      <ReportCardSheet
        state={state}
        student={student}
        card={activeCard}
        year={activeCard.year}
        term={activeCard.term}
        examType={activeCard.examType}
        lang={lang}
      />
    </div>
  );
}

export function StudentHistoryView({
  state,
  session,
  onOpenReport,
  lang,
}: {
  state: PortalState;
  session: Session;
  onOpenReport?: (card: ReportCard) => void;
  lang: Lang;
}) {
  const student = resolveStudent(state, session);
  const publishedCards = useMemo(
    () => (student ? getPublishedCards(state, student.id) : []),
    [state.data.reportCards, student]
  );

  if (!student) return null;

  if (publishedCards.length === 0) {
    return (
      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-8 text-center text-sm text-[var(--muted)]">
        No published results history available yet.
      </div>
    );
  }

  const chronCards = [...publishedCards].reverse();
  const historyRows = publishedCards.map((c) => ({
    card: c,
    label: `${c.term} ${c.year} (${c.examType})`,
    sum: computeSummary(state, student, { term: c.term, year: c.year, examType: c.examType }, lang),
    pos: positionOf(state, student.id, { term: c.term, year: c.year, examType: c.examType }, lang) || {
      position: c.position,
      of: c.of,
    },
  }));

  function downloadTermCsv(card: ReportCard, sum: ReturnType<typeof computeSummary>) {
    if (!student) return;
    const csv = toCSV([
      ['Student', 'Term', 'Year', 'Subject', 'Score (%)', 'Grade', 'Points', 'Remark'],
      ...sum.rows.map((r) => [
        student.name,
        card.term,
        card.year,
        r.subject,
        r.score,
        r.band?.grade ?? '',
        r.points ?? '',
        r.band?.label ?? '',
      ]),
      ['Summary', '', '', `Points: ${sum.points ?? '—'}`, `Avg: ${sum.average}%`, sum.status, '', sum.reason],
    ]);
    downloadFile(`results-${student.admNo}-${card.term}-${card.year}.csv`, csv, 'text/csv;charset=utf-8');
  }

  return (
    <div className="space-y-5">
      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-4">
        <h2 className="text-sm font-bold mb-3">{tr('Average trend', lang)}</h2>
        <SvgLine
          labels={chronCards.map((c) => `${c.term} ${c.year}`)}
          series={[
            {
              label: tr('Average', lang),
              values: chronCards.map((c) => {
                const s = computeSummary(state, student, { term: c.term, year: c.year, examType: c.examType }, lang);
                return s.sat > 0 ? s.average : null;
              }),
              color: '#2F6FDB',
            },
          ]}
          max={100}
        />
      </div>

      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl overflow-x-auto">
        <table className="sis-tbl">
          <thead>
            <tr>
              <th className="text-left">Term</th>
              <th className="text-center">Position</th>
              <th className="text-center">Sat</th>
              <th className="text-center">Passed</th>
              <th className="text-center">Points</th>
              <th className="text-center">Average</th>
              <th className="text-left">Award</th>
              <th className="text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {historyRows.map((h) => (
              <tr key={h.card.id}>
                <td className="font-semibold">{h.label}</td>
                <td className="text-center font-bold tabular-nums">
                  {h.pos.position ? `${h.pos.position}/${h.pos.of || '?'}` : '—'}
                </td>
                <td className="text-center">{h.sum.sat}</td>
                <td className="text-center">{h.sum.passedCount}</td>
                <td className="text-center">
                  <span className={`pill ${pillClass(h.sum.points)}`}>{h.sum.points ?? '—'}</span>
                </td>
                <td className="text-center font-bold">{h.sum.average}%</td>
                <td>
                  <span
                    className={`text-xs font-bold px-2 py-0.5 rounded ${
                      h.sum.qualified
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-red-500/15 text-red-700 dark:text-red-300'
                    }`}
                  >
                    {h.sum.status}
                  </span>
                </td>
                <td className="text-right space-x-1 whitespace-nowrap">
                  {onOpenReport && (
                    <button
                      type="button"
                      onClick={() => onOpenReport(h.card)}
                      className="px-2.5 py-1 rounded text-xs font-semibold bg-[var(--navy)] text-white hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer"
                    >
                      Open report card
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => downloadTermCsv(h.card, h.sum)}
                    className="px-2.5 py-1 rounded text-xs font-semibold border border-[var(--line)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer"
                  >
                    Download summary
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function StudentResourcesView({ state }: { state: PortalState }) {
  const [previewResource, setPreviewResource] = useState<ResourceItem | null>(null);

  return (
    <div className="space-y-4">
      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl overflow-x-auto">
        <table className="sis-tbl">
          <thead>
            <tr>
              <th className="text-left">Title</th>
              <th className="text-left">Subject</th>
              <th className="text-left">Type</th>
              <th className="text-left">Year / term</th>
              <th className="text-left">Uploaded</th>
              <th className="text-right">File</th>
            </tr>
          </thead>
          <tbody>
            {state.data.resources.length === 0 ? (
              <tr>
                <td colSpan={6} className="p-6 text-center text-[var(--muted)]">
                  No study resources have been uploaded yet.
                </td>
              </tr>
            ) : (
              state.data.resources.map((r) => {
                const subName = state.data.subjects.find((s) => s.id === r.subjectId)?.name || 'General';
                const clsName = state.data.classes.find((c) => c.id === r.classId)?.name || '';
                return (
                  <tr key={r.id}>
                    <td className="font-semibold">{r.title}</td>
                    <td className="text-xs">
                      {subName} {clsName ? `· ${clsName}` : ''}
                    </td>
                    <td className="text-xs">{r.type}</td>
                    <td className="text-xs">
                      {r.year} · {r.term}
                    </td>
                    <td className="text-xs text-[var(--muted)]">{fmtDate(r.uploadedAt)}</td>
                    <td className="text-right space-x-1 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setPreviewResource(r)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-[var(--line)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Open
                      </button>
                      <a
                        href={r.dataUrl}
                        download={r.filename}
                        className="sis-action-pill px-3 py-1.5 rounded-lg text-xs font-semibold bg-gradient-to-r from-[var(--navy)] to-[var(--navy-700)] text-white inline-block hover:from-[#f59a23] hover:to-[#fbbf24] hover:text-slate-950 shadow-xs"
                      >
                        Download PDF
                      </a>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <PdfPreviewModal resource={previewResource} onClose={() => setPreviewResource(null)} />
    </div>
  );
}

export function StudentAccountView({
  state,
  session,
  onState,
  onToast,
  lang,
}: {
  state: PortalState;
  session: Session;
  onState: (next: PortalState) => void;
  onToast: (text: string, tone?: 'ok' | 'err' | 'info') => void;
  lang: Lang;
}) {
  const student = resolveStudent(state, session);
  const cls = student ? state.data.classes.find((c) => c.id === student.classId) : null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
      {student && (
        <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-5 space-y-4 text-sm">
          <div className="flex items-center gap-4">
            {student.photo ? (
              <img src={student.photo} alt={student.name} className="w-16 h-16 rounded-full object-cover border border-[var(--line)]" />
            ) : (
              <div className="w-16 h-16 rounded-full bg-[var(--navy)] text-white font-bold text-lg flex items-center justify-center">
                {initials(student.name)}
              </div>
            )}
            <div className="space-y-1.5">
              <div className="font-bold text-base">{student.name}</div>
              {session.role === 'student' && (
                <label className="inline-block px-3 py-1.5 rounded-lg border border-[var(--line)] text-xs font-semibold hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer">
                  Update passport photo
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      try {
                        const url = await readImageFile(f, 240);
                        const next = await api.updateStudentPhoto(url);
                        onState(next);
                        onToast('Photo updated.');
                      } catch (err) {
                        onToast(err instanceof Error ? err.message : 'Photo update failed.', 'err');
                      }
                    }}
                  />
                </label>
              )}
            </div>
          </div>

          <div className="grid grid-cols-[120px_1fr] gap-y-2 text-xs pt-3 border-t border-[var(--line)]">
            <span className="font-bold text-[var(--muted)]">Full name</span>
            <span className="font-semibold">{student.name}</span>
            <span className="font-bold text-[var(--muted)]">Class</span>
            <span>{cls?.name || '—'}</span>
            <span className="font-bold text-[var(--muted)]">Admission No</span>
            <span className="font-mono">{student.admNo}</span>
            <span className="font-bold text-[var(--muted)]">Exam No</span>
            <span className="font-mono">{student.examNo}</span>
            <span className="font-bold text-[var(--muted)]">Username</span>
            <span className="font-mono">{student.credentials.username}</span>
          </div>
        </div>
      )}

      <AccountPasswordView state={state} session={session} onState={onState} onToast={onToast} lang={lang} />
    </div>
  );
}
