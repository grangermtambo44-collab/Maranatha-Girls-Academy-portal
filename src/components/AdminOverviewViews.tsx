import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BarChart3,
  Bell,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Clock,
  Download,
  FileText,
  FolderDown,
  GraduationCap,
  KeyRound,
  MessageSquare,
  PenLine,
  Printer,
  Send,
  ShieldCheck,
  TrendingUp,
  Trophy,
  UserCheck,
  Users,
} from 'lucide-react';
import type { FilterState, Lang, PortalState, Student } from '../types';
import { api } from '../lib/api';
import {
  allSummaries,
  avg,
  classStats,
  computeRanking,
  computeSummary,
  DEFAULT_GRADING,
  downloadFile,
  fmtDateTime,
  gradeColor,
  gradeDistribution,
  pillClass,
  round1,
  studentsOfClass,
  subjectStats,
  TERMS,
  toCSV,
} from '../lib/grading';
import { tr } from '../lib/i18n';
import { SvgBars, SvgDonut, SvgLine } from './Charts';
import { FilterBar, Modal, SchoolMottoLabel, StatCard } from './PortalShell';
import { ReportCardSheet } from './ReportCard';
import { triggerPdfDownload } from '../lib/reportCardPdf';
import { createZipBlob } from '../lib/zipExport';
import {
  buildClassResultsSummary,
  buildClassSummaryPdfArrayBuffer,
  classSummaryPdfFileName,
  type ClassResultsSummaryData,
} from '../lib/subjectSummaryPdf';

export function DashboardView({
  state,
  filters,
  onChangeFilters,
  onState,
  onToast,
  onNavigate,
  lang,
}: {
  state: PortalState;
  filters: FilterState;
  onChangeFilters: (next: FilterState) => void;
  onState?: (next: PortalState) => void;
  onToast?: (text: string, tone?: 'ok' | 'err' | 'info') => void;
  onNavigate: (route: string) => void;
  lang: Lang;
}) {
  const [sendingParents, setSendingParents] = useState(false);
  const [remindModalOpen, setRemindModalOpen] = useState(false);
  const [sendingRemind, setSendingRemind] = useState(false);
  const [customRemindMsg, setCustomRemindMsg] = useState('');

  const unsubmittedTeachers = useMemo(() => {
    const list: Array<{
      teacher: { id: string; name: string; subject?: string };
      pendingSlots: Array<{ className: string; subjectName: string; entered: number; total: number; classId: string; subjectId: string }>;
    }> = [];

    state.data.teachers.forEach((t) => {
      if (t.status === 'suspended') return;
      const tAssignments = state.data.assignments.filter((a) => a.teacherId === t.id);
      const pending: Array<{ className: string; subjectName: string; entered: number; total: number; classId: string; subjectId: string }> = [];

      tAssignments.forEach((a) => {
        const cls = state.data.classes.find((c) => c.id === a.classId);
        const sub = state.data.subjects.find((s) => s.id === a.subjectId);
        const clsStudents = studentsOfClass(state, a.classId);
        if (clsStudents.length === 0) return;
        const studentSet = new Set(clsStudents.map((s) => s.id));
        const entered = state.data.marks.filter(
          (m) =>
            m.subjectId === a.subjectId &&
            m.term === filters.term &&
            m.year === filters.year &&
            m.examType === filters.examType &&
            studentSet.has(m.studentId)
        );
        if (entered.length < clsStudents.length) {
          pending.push({
            className: cls?.name || a.classId,
            subjectName: sub?.name || a.subjectId,
            entered: entered.length,
            total: clsStudents.length,
            classId: a.classId,
            subjectId: a.subjectId,
          });
        }
      });

      if (pending.length > 0) {
        list.push({ teacher: t, pendingSlots: pending });
      }
    });

    return list;
  }, [state, filters]);

  async function handleSendTeacherReminders(targetTeacherId?: string) {
    setSendingRemind(true);
    try {
      const res = await api.sendTeacherReminder({
        teacherId: targetTeacherId || 'all',
        term: filters.term,
        year: filters.year,
        examType: filters.examType,
        message: customRemindMsg.trim() || undefined,
      });
      if (onState) onState(res.state);
      onToast?.(
        `Sent ${res.createdCount} in-portal marks upload reminder(s) directly to teachers (${res.teachersNotified.join(', ')}).`,
        'ok'
      );
      setRemindModalOpen(false);
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : 'Could not send reminders.', 'err');
    } finally {
      setSendingRemind(false);
    }
  }
  const activeStudents = state.data.students.filter((s) => s.status !== 'archived');
  const boys = activeStudents.filter((s) => String(s.gender).toUpperCase().startsWith('M')).length;
  const girls = activeStudents.filter((s) => String(s.gender).toUpperCase().startsWith('F')).length;
  const activeTeachers = state.data.teachers.filter((t) => t.status !== 'suspended').length;
  const suspendedTeachers = state.data.teachers.length - activeTeachers;
  const levels = state.data.classes.map((c) => Number(c.level || 1));
  const minLevel = levels.length ? Math.min(...levels) : 1;
  const maxLevel = levels.length ? Math.max(...levels) : 4;

  const sums = useMemo(() => allSummaries(state, filters, lang), [state, filters, lang]);
  const sat = sums.filter((s) => s.sat > 0);
  const qualified = sat.filter((s) => s.qualified);
  const statementFailed = sat.length - qualified.length;
  const noMarks = Math.max(0, activeStudents.length - sat.length);
  const passRate = sat.length ? Math.round((qualified.length / sat.length) * 100) : 0;

  const topSix = useMemo(
    () =>
      [...sat]
        .sort((a, b) => (a.points ?? 99) - (b.points ?? 99) || b.average - a.average)
        .slice(0, 6),
    [sat]
  );
  const topPerformer = topSix[0] || null;
  const topCls = topPerformer
    ? state.data.classes.find((c) => c.id === topPerformer.student.classId)?.name || ''
    : '';

  const clsPerf = useMemo(() => classStats(state, filters, lang), [state, filters, lang]);
  const subPerf = useMemo(() => subjectStats(state, filters, lang), [state, filters, lang]);
  const dist = useMemo(() => gradeDistribution(state, filters, lang), [state, filters, lang]);
  const bands = state.school.settings.grading || DEFAULT_GRADING;
  const maxDist = Math.max(1, ...bands.map((b) => dist[b.grade] || 0));
  const publishedCount = state.data.reportCards.filter(
    (c) =>
      c.status === 'published' &&
      c.term === filters.term &&
      c.year === filters.year &&
      c.examType === filters.examType
  ).length;
  const pendingApprovals = state.isOwner ? state.pendingApprovalsCount || 0 : 0;

  async function quickSendParents() {
    if (!onState || !onToast) {
      onNavigate('report-cards');
      return;
    }
    setSendingParents(true);
    try {
      const res = await api.sendPublishedResultsToParents({
        term: filters.term,
        year: filters.year,
        examType: filters.examType,
        classId: 'all',
      });
      onState(res.state);
      const waSent = res.dispatch.whatsappSentCount || 0;
      onToast(
        `1-Click Direct PDF Delivery: ${res.dispatch.totalPublished} card(s) sent (Portal PDFs: ${res.dispatch.portalNotifiedCount}${
          waSent > 0 ? `, WA Cloud PDFs: ${waSent}` : ''
        }${res.dispatch.emailedCount > 0 ? `, Email PDFs: ${res.dispatch.emailedCount}` : ''}).`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not send results.', 'err');
    } finally {
      setSendingParents(false);
    }
  }

  const schoolLogo =
    state.school.logo && state.school.logo !== '/school-logo.webp'
      ? state.school.logo
      : '/assets/aistudio/328116092_907923070401851_3416066785277071652_n_fc49b1da.jpg';
  const schoolTitle =
    state.school.name && state.school.name !== 'Your School Name'
      ? state.school.name
      : 'MARANATHA GIRLS ACADEMY';

  return (
    <div className="space-y-5">
      {/* Executive School Hero Banner */}
      <div className="rounded-2xl bg-gradient-to-br from-[#0c1d3d] via-[#17366e] to-[#0f5b6b] text-white p-5 sm:p-6 shadow-md border-b-4 border-b-[#f59a23]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <img
              src={schoolLogo}
              alt="School crest"
              className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl bg-white p-1 object-contain border-2 border-[#f59a23] shrink-0 shadow-sm"
            />
            <div className="min-w-0 space-y-1.5 overflow-visible">
              <div className="text-[11px] font-bold uppercase tracking-widest text-[#ffe08a] truncate">
                {filters.year} · {filters.term} · {filters.examType}
              </div>
              <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white truncate">
                {schoolTitle}
              </h2>
              <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
                <SchoolMottoLabel motto={state.school.motto} size="md" />
                <span className="text-xs text-sky-100/90">
                  Centre {state.school.code} · {activeStudents.length} learners · {state.data.teachers.length} teaching staff · {publishedCount} published cards
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('marks')}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-extrabold bg-gradient-to-r from-[#fbbf24] via-[#f59a23] to-[#f97316] text-slate-950 border border-amber-200/80 hover:from-[#fde047] hover:to-[#fb923c] cursor-pointer shadow-md shadow-amber-950/30"
            >
              <PenLine className="w-3.5 h-3.5" />
              {tr('Marks entry', lang)}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('teacher-logins')}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-extrabold bg-white/15 text-white border border-white/35 backdrop-blur-xs hover:bg-white/25 hover:border-amber-300 cursor-pointer shadow-md shadow-slate-950/20"
            >
              <KeyRound className="w-3.5 h-3.5" />
              Teacher logins
            </button>
          </div>
        </div>
      </div>

      {pendingApprovals > 0 && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm">
            <ShieldCheck className="w-5 h-5 text-amber-700 dark:text-amber-300 shrink-0" />
            <span>
              <strong>{pendingApprovals}</strong> new school {pendingApprovals === 1 ? 'registration is' : 'registrations are'} waiting for your approval.
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('approvals')}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-gradient-to-r from-[var(--navy)] to-[var(--navy-700)] text-white border border-blue-400/30 hover:from-[#f59a23] hover:to-[#fbbf24] hover:text-slate-950 cursor-pointer shadow-sm"
          >
            Review &amp; approve
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex-1 min-w-[260px]">
          <FilterBar state={state} filters={filters} onChange={onChangeFilters} lang={lang} />
        </div>
        <div className="mb-4 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={sendingParents}
            onClick={quickSendParents}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-extrabold bg-gradient-to-r from-[#0f6b73] to-[#0d9488] text-white border border-teal-300/40 hover:from-[#117e87] hover:to-[#14b8a6] shadow-md cursor-pointer disabled:opacity-50"
            title="Generate PDF report cards on the server and deliver directly to parents without opening WhatsApp"
          >
            <Send className="w-3.5 h-3.5" />
            {sendingParents
              ? 'Delivering PDFs directly...'
              : `1-Click Send PDFs Direct to Parents (${publishedCount})`}
          </button>
          <button
            type="button"
            disabled={sendingParents}
            onClick={() => {
              if (publishedCount === 0) {
                onToast?.('Please publish report cards first to send results on WhatsApp.', 'info');
              }
              onNavigate('report-cards');
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-extrabold bg-gradient-to-r from-[#25D366] to-[#16a34a] text-slate-950 border border-emerald-200/70 hover:from-[#34e374] hover:to-[#22c55e] shadow-md cursor-pointer disabled:opacity-50"
            title="Send PDF report cards to parents via WhatsApp"
          >
            <MessageSquare className="w-4 h-4 fill-current" />
            Send PDF Cards on WhatsApp (1-click)
          </button>
          <button
            type="button"
            onClick={() => setRemindModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-extrabold bg-gradient-to-r from-[#d97706] via-[#ea580c] to-[#c2410c] text-white border border-amber-300/40 hover:from-[#f59e0b] hover:to-[#ea580c] shadow-md cursor-pointer"
            title="Send in-portal notification reminders to teachers who haven't entered exam results"
          >
            <Bell className="w-3.5 h-3.5" />
            Remind Teachers (Missing Marks{unsubmittedTeachers.length > 0 ? `: ${unsubmittedTeachers.length}` : ''})
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3.5">
        <StatCard
          label={tr('Students', lang)}
          value={activeStudents.length}
          sub={`${boys} boys · ${girls} girls`}
          variant={1}
          icon={<Users className="w-4 h-4" />}
        />
        <StatCard
          label={tr('Teachers', lang)}
          value={state.data.teachers.length}
          sub={`${activeTeachers} active · ${suspendedTeachers} suspended`}
          variant={2}
          icon={<UserCheck className="w-4 h-4" />}
        />
        <StatCard
          label={tr('Classes', lang)}
          value={state.data.classes.length}
          sub={`Forms ${minLevel}–${maxLevel}`}
          variant={3}
          icon={<GraduationCap className="w-4 h-4" />}
        />
        <StatCard
          label={tr('Subjects', lang)}
          value={state.data.subjects.length}
          sub={`Pass mark ${state.school.settings.passMark}%`}
          variant={4}
          icon={<BookOpen className="w-4 h-4" />}
        />
        <StatCard
          label={tr('Pass rate', lang)}
          value={`${passRate}%`}
          sub={`${qualified.length} of ${sat.length} assessed`}
          variant={5}
          icon={<TrendingUp className="w-4 h-4" />}
        />
        <StatCard
          label={tr('Top performer', lang)}
          value={topPerformer ? topPerformer.student.name.split(/\s+/)[0] : '—'}
          sub={
            topPerformer
              ? `${topPerformer.points !== null ? `${topPerformer.points} points` : `${topPerformer.average}%`} · ${topCls}`
              : 'No marks entered yet'
          }
          variant={6}
          icon={<Award className="w-4 h-4" />}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-[var(--surface)] border border-[var(--line)] border-t-[3px] border-t-emerald-500 rounded-xl p-4 flex flex-col justify-between gap-3 shadow-sm">
          <div>
            <h2 className="text-sm font-bold mb-3 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              {tr('Pass / fail analysis', lang)}
            </h2>
            <div className="flex flex-col sm:flex-row items-center gap-4">
              <SvgDonut
                parts={[
                  { label: tr('Passed', lang), value: qualified.length, color: '#0f7a3d' },
                  { label: 'Statement / fail', value: statementFailed, color: '#b42332' },
                  { label: 'No marks', value: noMarks, color: '#cbd5e1' },
                ]}
              />
              <div className="space-y-1.5 text-xs flex-1 w-full">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#0f7a3d]" />
                    Qualified
                  </span>
                  <b className="tabular-nums">{qualified.length}</b>
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#b42332]" />
                    Statement / fail
                  </span>
                  <b className="tabular-nums">{statementFailed}</b>
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
                    No marks entered
                  </span>
                  <b className="tabular-nums">{noMarks}</b>
                </div>
              </div>
            </div>
          </div>
          <div className="sis-callout text-xs">
            English must be passed alongside at least {state.school.settings.minPasses || 6} subjects (points &le;{' '}
            {state.school.settings.pointsCap || 40}) to qualify for a certificate.
          </div>
        </div>

        <div className="bg-[var(--surface)] border border-[var(--line)] border-t-[3px] border-t-blue-600 rounded-xl p-4 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-blue-600" />
              {tr('Class performance', lang)}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('marks')}
              className="px-3 py-1 rounded-lg border border-blue-200/80 dark:border-blue-700/50 bg-[var(--info-soft)] text-xs font-bold text-[var(--navy)] dark:text-sky-200 hover:bg-[#f59a23] hover:text-slate-950 hover:border-amber-400 shadow-xs cursor-pointer"
            >
              {tr('Open marks entry', lang)}
            </button>
          </div>
          {clsPerf.length ? (
            <SvgBars
              items={clsPerf.map((c) => ({
                label: c.name,
                value: c.avg,
                text: `${c.avg}%`,
                color: c.passRate >= 60 ? '#0f7a3d' : '#2F6FDB',
              }))}
            />
          ) : (
            <p className="text-sm text-[var(--muted)]">No classes available yet.</p>
          )}
        </div>

        <div className="bg-[var(--surface)] border border-[var(--line)] border-t-[3px] border-t-teal-500 rounded-xl p-4 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-teal-500" />
              {tr('Subject performance', lang)}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('analytics')}
              className="px-3 py-1 rounded-lg border border-teal-200/80 dark:border-teal-700/50 bg-teal-500/10 text-xs font-bold text-teal-800 dark:text-teal-200 hover:bg-[#f59a23] hover:text-slate-950 hover:border-amber-400 shadow-xs cursor-pointer"
            >
              {tr('Open analytics', lang)}
            </button>
          </div>
          {subPerf.length ? (
            <SvgBars
              items={subPerf.slice(0, 8).map((s) => ({
                label: s.subject,
                value: s.avg,
                text: `${s.avg}%`,
                color: s.passRate >= 60 ? '#0d9488' : '#d97706',
              }))}
            />
          ) : (
            <p className="text-sm text-[var(--muted)]">No marks entered for this period yet.</p>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-[var(--surface)] border border-[var(--line)] border-t-[3px] border-t-amber-500 rounded-xl p-4 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold flex items-center gap-2">
              <Award className="w-4 h-4 text-amber-500" />
              {tr('Top performers', lang)}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('rankings')}
              className="px-3 py-1 rounded-lg border border-amber-300/80 dark:border-amber-700/50 bg-amber-500/15 text-xs font-bold text-amber-900 dark:text-amber-200 hover:bg-[#f59a23] hover:text-slate-950 hover:border-amber-400 shadow-xs cursor-pointer"
            >
              {tr('Rankings', lang)} &rarr;
            </button>
          </div>
          {topSix.length === 0 ? (
            <p className="text-sm text-[var(--muted)]">Enter student marks to populate the leaderboard.</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-[var(--line)]">
              <table className="sis-tbl">
                <thead>
                  <tr>
                    <th className="text-left">#</th>
                    <th className="text-left">{tr('Student', lang)}</th>
                    <th className="text-left">{tr('Class', lang)}</th>
                    <th className="text-center">{tr('Points', lang)}</th>
                    <th className="text-center">{tr('Average', lang)}</th>
                    <th className="text-left">{tr('Award', lang)}</th>
                  </tr>
                </thead>
                <tbody>
                  {topSix.map((s, idx) => {
                    const cls = state.data.classes.find((c) => c.id === s.student.classId);
                    return (
                      <tr key={s.student.id}>
                        <td className="font-bold tabular-nums">{idx + 1}</td>
                        <td className="font-semibold">{s.student.name}</td>
                        <td className="text-xs">{cls?.name || '—'}</td>
                        <td className="text-center tabular-nums">
                          <span className={`pill ${pillClass(s.points)}`}>{s.points ?? '—'}</span>
                        </td>
                        <td className="text-center font-semibold tabular-nums">{s.average}%</td>
                        <td>
                          <span
                            className={`text-xs font-bold px-2 py-0.5 rounded ${
                              s.qualified
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : 'bg-red-500/15 text-red-700 dark:text-red-300'
                            }`}
                          >
                            {s.status}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="bg-[var(--surface)] border border-[var(--line)] border-t-[3px] border-t-violet-500 rounded-xl p-4 shadow-sm">
          <h2 className="text-sm font-bold mb-3 flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-violet-500" />
            {tr('Grade distribution', lang)}
          </h2>
          <SvgBars
            max={maxDist}
            items={bands.map((b) => ({
              label: `Grade ${b.grade} (${b.label})`,
              value: dist[b.grade] || 0,
              text: dist[b.grade] || 0,
              color: gradeColor(b.points),
            }))}
          />
        </div>
      </div>

      <div className="bg-[var(--surface)] border border-[var(--line)] border-t-[3px] border-t-cyan-600 rounded-xl p-4 shadow-sm">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-bold flex items-center gap-1.5">
            <Clock className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
            {tr('Recent activity', lang)}
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('audit')}
            className="px-3 py-1 rounded-lg border border-cyan-200/80 dark:border-cyan-700/50 bg-cyan-500/10 text-xs font-bold text-cyan-800 dark:text-cyan-200 hover:bg-[#f59a23] hover:text-slate-950 hover:border-amber-400 shadow-xs cursor-pointer"
          >
            {tr('Audit trail', lang)} &rarr;
          </button>
        </div>
        {state.data.audit.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">No recorded activity yet.</p>
        ) : (
          <div className="divide-y divide-[var(--line)] text-sm">
            {state.data.audit.slice(0, 8).map((a) => (
              <div key={a.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Clock className="w-3.5 h-3.5 text-[var(--muted)] shrink-0" />
                  <span className="font-semibold">{a.action}</span>
                  {a.detail && <span className="text-[var(--muted)] truncate">— {a.detail}</span>}
                </div>
                <div className="text-xs text-[var(--muted)]">
                  {a.by} · {fmtDateTime(a.at)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Remind Teachers Modal */}
      <Modal
        isOpen={remindModalOpen}
        onClose={() => setRemindModalOpen(false)}
        title="Remind Teachers to Upload Exam Results"
      >
        <div className="space-y-4">
          <div className="p-3.5 rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-500/10 text-xs text-amber-950 dark:text-amber-100 flex items-start gap-2.5">
            <Bell className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-bold">
                Target Exam Window: {filters.year} · {filters.term} · {filters.examType}
              </div>
              <div>
                Teachers receive an in-portal alert with an &ldquo;Action Required&rdquo; badge and a direct link to enter missing scores.
              </div>
            </div>
          </div>

          <div>
            <div className="text-xs font-bold text-[var(--muted)] mb-2 flex items-center justify-between">
              <span>Teachers with unentered results ({unsubmittedTeachers.length})</span>
              <span className="text-[11px] font-normal">Active assignments</span>
            </div>

            {unsubmittedTeachers.length === 0 ? (
              <div className="p-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-center text-xs font-bold text-emerald-800 dark:text-emerald-200">
                All assigned teachers have submitted 100% of their exam marks for this period!
              </div>
            ) : (
              <div className="max-h-60 overflow-y-auto space-y-2 border border-[var(--line)] rounded-xl p-2 bg-[var(--surface-2)]">
                {unsubmittedTeachers.map(({ teacher, pendingSlots }) => (
                  <div
                    key={teacher.id}
                    className="p-2.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-xs font-bold text-[var(--text)]">{teacher.name}</div>
                      <div className="text-[11px] text-[var(--muted)]">
                        {pendingSlots.map((s) => `${s.className} ${s.subjectName} (${s.entered}/${s.total})`).join(', ')}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={sendingRemind}
                      onClick={() => handleSendTeacherReminders(teacher.id)}
                      className="px-2.5 py-1 rounded-md text-[11px] font-extrabold bg-amber-500/20 text-amber-800 dark:text-amber-300 hover:bg-amber-500/30 cursor-pointer disabled:opacity-50"
                    >
                      Remind {teacher.name.split(' ')[0]}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-bold text-[var(--muted)] mb-1">
              Custom reminder message (optional)
            </label>
            <textarea
              value={customRemindMsg}
              onChange={(e) => setCustomRemindMsg(e.target.value)}
              placeholder="Leave blank for automatic message listing their pending classes and subjects..."
              className="w-full text-xs p-2.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] min-h-[60px]"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[var(--line)]">
            <button
              type="button"
              onClick={() => setRemindModalOpen(false)}
              className="px-3.5 py-2 rounded-lg text-xs font-semibold border border-[var(--line)] hover:bg-[var(--surface-2)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={sendingRemind || unsubmittedTeachers.length === 0}
              onClick={() => handleSendTeacherReminders('all')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-black bg-gradient-to-r from-amber-600 via-orange-600 to-amber-700 text-white hover:from-amber-700 hover:to-orange-700 shadow-md cursor-pointer disabled:opacity-50"
            >
              <Bell className="w-3.5 h-3.5" />
              {sendingRemind ? 'Sending Reminders...' : `Send In-Portal Reminders to All (${unsubmittedTeachers.length})`}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export function AnalyticsView({
  state,
  filters,
  onChangeFilters,
  onNavigate,
  lang,
}: {
  state: PortalState;
  filters: FilterState;
  onChangeFilters: (next: FilterState) => void;
  onNavigate?: (route: string) => void;
  lang: Lang;
}) {
  const [selectedSubjectId, setSelectedSubjectId] = useState(state.data.subjects[0]?.id || '');
  const effectiveSubjectId = state.data.subjects.some((s) => s.id === selectedSubjectId)
    ? selectedSubjectId
    : state.data.subjects[0]?.id || '';

  const sums = useMemo(() => allSummaries(state, filters, lang), [state, filters, lang]);
  const sat = sums.filter((s) => s.sat > 0);
  const passed = sat.filter((s) => s.qualified).length;
  const failed = Math.max(0, sat.length - passed);
  const dist = useMemo(() => gradeDistribution(state, filters, lang), [state, filters, lang]);
  const bands = state.school.settings.grading || DEFAULT_GRADING;
  const maxBandCount = Math.max(1, ...bands.map((b) => dist[b.grade] || 0));

  const subs = useMemo(() => subjectStats(state, filters, lang), [state, filters, lang]);
  const weakestSubs = useMemo(() => [...subs].sort((a, b) => a.avg - b.avg).slice(0, 5), [subs]);
  const clsPerf = useMemo(() => classStats(state, filters, lang), [state, filters, lang]);

  const subjectTermAverages = TERMS.map((tm) => {
    const subMarks = state.data.marks.filter(
      (m) =>
        m.subjectId === effectiveSubjectId &&
        m.term === tm &&
        m.year === filters.year &&
        (!filters.examType || m.examType === filters.examType) &&
        (filters.classId === 'all' || m.classId === filters.classId)
    );
    return subMarks.length ? round1(avg(subMarks.map((m) => Number(m.score)))) : null;
  });

  const overallTermAverages = TERMS.map((tm) => {
    const s = allSummaries(state, { ...filters, term: tm }, lang).filter((x) => x.sat > 0);
    return s.length ? round1(avg(s.map((x) => x.average))) : null;
  });

  return (
    <div className="space-y-5">
      <FilterBar state={state} filters={filters} onChange={onChangeFilters} lang={lang} />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-4 flex flex-col items-center justify-center">
          <h2 className="text-sm font-bold self-start mb-3">{tr('Pass / fail analysis', lang)}</h2>
          <SvgDonut
            parts={[
              { label: tr('Passed', lang), value: passed, color: '#0f7a3d' },
              { label: tr('Failed', lang), value: failed, color: '#b42332' },
            ]}
          />
          <div className="flex gap-4 mt-3 text-xs font-semibold">
            <span className="text-emerald-600">
              {tr('Passed', lang)}: {passed}
            </span>
            <span className="text-red-600">
              {tr('Failed', lang)}: {failed}
            </span>
          </div>
        </div>

        <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-4">
          <h2 className="text-sm font-bold mb-3">Average marks by subject</h2>
          {subs.length ? (
            <SvgBars
              items={subs.slice(0, 10).map((s) => ({
                label: s.subject,
                value: s.avg,
                text: `${s.avg}%`,
                color: s.avg >= 60 ? '#0f7a3d' : s.avg >= 45 ? '#2F6FDB' : '#d98324',
              }))}
            />
          ) : (
            <p className="text-sm text-[var(--muted)]">No subject marks for the current filter.</p>
          )}
        </div>

        <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-4">
          <h2 className="text-sm font-bold mb-3">Weakest subjects</h2>
          {weakestSubs.length === 0 ? (
            <p className="text-sm text-[var(--muted)]">No subject marks entered yet.</p>
          ) : (
            <div className="space-y-2.5">
              {weakestSubs.map((s) => (
                <div
                  key={s.subjectId}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
                >
                  <div>
                    <div className="font-bold text-sm">{s.subject}</div>
                    <div className="text-xs text-[var(--muted)]">
                      Avg {s.avg}% · Pass {s.passRate}% ({s.sat} sat)
                    </div>
                  </div>
                  {s.passRate < 60 && (
                    <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-amber-500/20 text-amber-800 dark:text-amber-300">
                      Intervention
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h2 className="text-sm font-bold">Subject average across terms ({filters.year})</h2>
            <select
              value={effectiveSubjectId}
              onChange={(e) => setSelectedSubjectId(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface-2)] text-xs font-semibold"
              aria-label="Subject trend selector"
            >
              {state.data.subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <SvgLine
            labels={TERMS}
            series={[
              {
                label: state.data.subjects.find((s) => s.id === selectedSubjectId)?.name || 'Subject',
                values: subjectTermAverages,
                color: '#177f85',
              },
              {
                label: 'School avg',
                values: overallTermAverages,
                color: '#2F6FDB',
              },
            ]}
            max={100}
          />
        </div>

        <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-4">
          <h2 className="text-sm font-bold mb-3">{tr('Grade distribution', lang)}</h2>
          <SvgBars
            max={maxBandCount}
            items={bands.map((b) => ({
              label: `Grade ${b.grade} (${b.label})`,
              value: dist[b.grade] || 0,
              text: dist[b.grade] || 0,
              color: gradeColor(b.points),
            }))}
          />
        </div>
      </div>

      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl overflow-hidden">
        <div className="p-4 border-b border-[var(--line)] flex items-center justify-between">
          <h2 className="text-sm font-bold">Class comparison</h2>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('subject-summary')}
              className="px-3 py-1 rounded-lg border border-blue-200/80 dark:border-blue-700/50 bg-[var(--info-soft)] text-xs font-bold text-[var(--navy)] dark:text-sky-200 hover:bg-[#f59a23] hover:text-slate-950 hover:border-amber-400 shadow-xs cursor-pointer"
            >
              {tr('Subject summary', lang)} &rarr;
            </button>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="sis-tbl">
            <thead>
              <tr>
                <th className="text-left">{tr('Class', lang)}</th>
                <th className="text-center">{tr('Students', lang)}</th>
                <th className="text-center">Assessed</th>
                <th className="text-center">{tr('Passed', lang)}</th>
                <th className="text-center">{tr('Pass rate', lang)}</th>
                <th className="text-center">{tr('Average', lang)}</th>
                <th className="text-left">Best student</th>
              </tr>
            </thead>
            <tbody>
              {clsPerf.map((c) => (
                <tr key={c.classId}>
                  <td className="font-bold">{c.name}</td>
                  <td className="text-center">{c.students}</td>
                  <td className="text-center">{c.sat}</td>
                  <td className="text-center text-emerald-600 font-semibold">{c.passed}</td>
                  <td className="text-center font-bold">{c.passRate}%</td>
                  <td className="text-center font-bold">{c.avg}%</td>
                  <td className="text-xs">
                    {c.best && c.best.sum.sat > 0
                      ? `${c.best.student.name} (${c.best.sum.points ?? c.best.sum.average})`
                      : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function RankingsView({
  state,
  filters,
  onChangeFilters,
  lang,
}: {
  state: PortalState;
  filters: FilterState;
  onChangeFilters: (next: FilterState) => void;
  lang: Lang;
}) {
  const [search, setSearch] = useState('');
  const [viewStudent, setViewStudent] = useState<Student | null>(null);

  const classesToRank =
    filters.classId === 'all' ? state.data.classes : state.data.classes.filter((c) => c.id === filters.classId);

  const grouped = useMemo(() => {
    const q = search.trim().toLowerCase();
    return classesToRank
      .map((cls) => {
        const items = computeRanking(state, cls.id, filters, lang).filter(
          (r) => !q || r.student.name.toLowerCase().includes(q)
        );
        return { cls, items };
      })
      .filter((g) => g.items.length > 0);
  }, [classesToRank, state, filters, lang, search]);

  const flatRows = useMemo(
    () =>
      grouped.flatMap((g) =>
        g.items.map((r) => ({
          className: g.cls.name,
          position: r.position,
          of: r.of,
          student: r.student,
          sum: r.sum,
        }))
      ),
    [grouped]
  );

  function handleExport() {
    const csv = toCSV([
      ['Class', 'Pos', 'Of', 'Admission No', 'Student', 'Sat', 'Passed', 'Points', 'Average %', 'Award', 'Reason'],
      ...flatRows.map((r) => [
        r.className,
        r.position,
        r.of,
        r.student.admNo,
        r.student.name,
        r.sum.sat,
        r.sum.passedCount,
        r.sum.points ?? '',
        r.sum.average,
        r.sum.status,
        r.sum.reason,
      ]),
    ]);
    downloadFile(`rankings-${filters.term}-${filters.year}.csv`, csv, 'text/csv;charset=utf-8');
  }

  return (
    <div className="space-y-4">
      <FilterBar state={state} filters={filters} onChange={onChangeFilters} lang={lang} />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search student name..."
          className="px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-sm w-64"
        />
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-semibold border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] transition cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            {tr('Print', lang)}
          </button>
          <button
            type="button"
            onClick={handleExport}
            className="px-3.5 py-2 rounded-lg text-sm font-semibold border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] transition cursor-pointer"
          >
            {tr('Export', lang)} CSV
          </button>
        </div>
      </div>

      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl overflow-x-auto">
        <table className="sis-tbl">
          <thead>
            <tr>
              <th className="text-left">{tr('Pos', lang)}</th>
              <th className="text-left">{tr('Student', lang)}</th>
              <th className="text-center">Sat</th>
              <th className="text-center">{tr('Passed', lang)}</th>
              <th className="text-center">{tr('Points', lang)}</th>
              <th className="text-center">{tr('Average', lang)}</th>
              <th className="text-left">{tr('Award', lang)}</th>
              <th className="text-left">{tr('Reason', lang)}</th>
              <th className="text-right">Card</th>
            </tr>
          </thead>
          <tbody>
            {grouped.length === 0 ? (
              <tr>
                <td colSpan={9} className="p-6 text-center text-[var(--muted)]">
                  No students match the current filter.
                </td>
              </tr>
            ) : (
              grouped.map((g) => (
                <React.Fragment key={g.cls.id}>
                  <tr className="class-head">
                    <td colSpan={9}>
                      {g.cls.name} ({g.items.length} students)
                    </td>
                  </tr>
                  {g.items.map((r) => (
                    <tr key={r.student.id}>
                      <td className="font-extrabold tabular-nums">
                        {r.position} / {r.of}
                      </td>
                      <td className="font-semibold">{r.student.name}</td>
                      <td className="text-center">{r.sum.sat}</td>
                      <td className="text-center">{r.sum.passedCount}</td>
                      <td className="text-center">
                        <span className={`pill ${pillClass(r.sum.points)}`}>
                          {r.sum.points !== null ? r.sum.points : '—'}
                        </span>
                      </td>
                      <td className="text-center font-semibold">{r.sum.average}%</td>
                      <td>
                        <span
                          className={`text-xs font-bold px-2 py-0.5 rounded ${
                            r.sum.qualified
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-red-500/15 text-red-700 dark:text-red-300'
                          }`}
                        >
                          {r.sum.status}
                        </span>
                      </td>
                      <td className="text-xs text-[var(--muted)] max-w-[220px]">{r.sum.reason}</td>
                      <td className="text-right">
                        <button
                          type="button"
                          onClick={() => setViewStudent(r.student)}
                          className="px-2.5 py-1 rounded text-xs font-semibold border border-[var(--line)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer"
                        >
                          {tr('View', lang)}
                        </button>
                      </td>
                    </tr>
                  ))}
                </React.Fragment>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Modal
        open={Boolean(viewStudent)}
        title={viewStudent ? `${viewStudent.name} · ${tr('Report card', lang)}` : ''}
        onClose={() => setViewStudent(null)}
        maxWidth="max-w-4xl"
      >
        {viewStudent && (
          <ReportCardSheet
            state={state}
            student={viewStudent}
            term={filters.term}
            year={filters.year}
            examType={filters.examType}
            lang={lang}
          />
        )}
      </Modal>
    </div>
  );
}

export function TopPerformersView({
  state,
  filters,
  onChangeFilters,
  lang,
}: {
  state: PortalState;
  filters: FilterState;
  onChangeFilters: (next: FilterState) => void;
  lang: Lang;
}) {
  const [topLimit, setTopLimit] = useState<5 | 10 | 'all'>(5);
  const [selectedClassId, setSelectedClassId] = useState<string>('all');
  const [viewStudent, setViewStudent] = useState<Student | null>(null);

  const activeClasses = useMemo(() => {
    if (selectedClassId === 'all') return state.data.classes;
    return state.data.classes.filter((c) => c.id === selectedClassId);
  }, [state.data.classes, selectedClassId]);

  const clsRankings = useMemo(() => {
    return activeClasses.map((c) => {
      const ranked = computeRanking(state, c.id, filters, lang).filter((r) => r.sum.sat > 0);
      const candidates = topLimit === 'all' ? ranked : ranked.slice(0, topLimit);
      const satCount = ranked.length;
      const passedCount = ranked.filter((r) => r.sum.qualified).length;
      const passRate = satCount ? Math.round((passedCount / satCount) * 100) : 0;
      const mean = satCount ? round1(avg(ranked.map((r) => r.sum.average))) : 0;
      return {
        cls: c,
        candidates,
        satCount,
        passedCount,
        passRate,
        mean,
      };
    });
  }, [activeClasses, state, filters, lang, topLimit]);

  const overallCandidates = useMemo(() => {
    const list = allSummaries(state, filters, lang)
      .filter((s) => s.sat > 0 && s.qualified)
      .sort((a, b) => (a.points ?? 99) - (b.points ?? 99) || b.average - a.average);
    return topLimit === 'all' ? list : list.slice(0, topLimit);
  }, [state, filters, lang, topLimit]);

  function exportTopCsv() {
    const rows = [
      [
        'Rank',
        'Exam No',
        'Student Name',
        'Class',
        'Points',
        'Average (%)',
        'Award Status',
        'Best Subject',
        'Sat',
        'Passed',
        'Exam Window',
      ],
    ];
    clsRankings.forEach(({ cls, candidates }) => {
      candidates.forEach((r) => {
        const topSub = r.sum.best[0];
        rows.push([
          String(r.position),
          r.student.examNo || '',
          r.student.name,
          cls.name,
          String(r.sum.points ?? '—'),
          `${r.sum.average}%`,
          r.sum.status,
          topSub ? `${topSub.subject} (${topSub.score}% · ${topSub.teacher})` : '—',
          String(r.sum.sat),
          String(r.sum.passedCount),
          `${filters.year} ${filters.term} ${filters.examType}`,
        ]);
      });
    });
    const csvContent = toCSV(rows);
    const limitName = topLimit === 'all' ? 'All_Candidates' : `Top_${topLimit}`;
    const className = selectedClassId === 'all' ? 'All_Classes' : state.data.classes.find((c) => c.id === selectedClassId)?.name || 'Class';
    downloadFile(
      `Top_Performers_${className}_${limitName}_${filters.year}_${filters.term}_${filters.examType}.csv`.replace(/\s+/g, '_'),
      csvContent,
      'text/csv;charset=utf-8;'
    );
  }

  return (
    <div className="space-y-5">
      {/* Filters & Interactive Top 5 / Top 10 Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex-1 min-w-[260px]">
          <FilterBar state={state} filters={filters} onChange={onChangeFilters} showClass={false} lang={lang} />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Top 5 vs Top 10 Selector */}
          <div className="inline-flex items-center rounded-xl p-1 bg-[var(--surface-2)] border border-[var(--line)] shadow-xs">
            <button
              type="button"
              onClick={() => setTopLimit(5)}
              className={`px-3 py-1.5 rounded-lg text-xs font-black cursor-pointer transition ${
                topLimit === 5
                  ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 shadow-xs'
                  : 'text-[var(--text)] hover:text-amber-600'
              }`}
            >
              Top 5
            </button>
            <button
              type="button"
              onClick={() => setTopLimit(10)}
              className={`px-3 py-1.5 rounded-lg text-xs font-black cursor-pointer transition ${
                topLimit === 10
                  ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 shadow-xs'
                  : 'text-[var(--text)] hover:text-amber-600'
              }`}
            >
              Top 10
            </button>
            <button
              type="button"
              onClick={() => setTopLimit('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-black cursor-pointer transition ${
                topLimit === 'all'
                  ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 shadow-xs'
                  : 'text-[var(--text)] hover:text-amber-600'
              }`}
            >
              All
            </button>
          </div>

          {/* Class Filter Dropdown */}
          <div className="flex items-center gap-1.5 bg-[var(--surface)] border border-[var(--line)] rounded-xl px-2.5 py-1.5">
            <span className="text-xs font-bold text-[var(--muted)]">Class:</span>
            <select
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              className="text-xs font-bold bg-transparent text-[var(--text)] outline-none cursor-pointer"
            >
              <option value="all">All classes ({state.data.classes.length})</option>
              {state.data.classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={exportTopCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-2)] text-[var(--text)] shadow-xs cursor-pointer"
            title="Download CSV rankings of top performers"
          >
            <Download className="w-3.5 h-3.5" />
            CSV Export
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold bg-gradient-to-r from-[var(--navy)] to-[var(--navy-700)] text-white hover:from-[#f59a23] hover:to-[#fbbf24] hover:text-slate-950 shadow-sm cursor-pointer"
            title="Print or save as PDF"
          >
            <Printer className="w-3.5 h-3.5" />
            Print / Save PDF
          </button>
        </div>
      </div>

      {/* Printable Header (Visible when printing) */}
      <div className="hidden print:block text-center border-b-2 border-slate-900 pb-3 mb-4">
        <h1 className="text-xl font-black uppercase tracking-wider">{state.school.name || 'MARANATHA GIRLS ACADEMY'}</h1>
        <div className="text-sm font-bold mt-0.5">
          EXAMINATION TOP PERFORMERS — {topLimit === 'all' ? 'ALL CANDIDATES' : `TOP ${topLimit}`}
        </div>
        <div className="text-xs text-slate-700 mt-0.5">
          Academic Year: <strong>{filters.year}</strong> · Term: <strong>{filters.term}</strong> · Examination:{' '}
          <strong>{filters.examType}</strong> · Headteacher: <strong>{state.school.headteacher || 'Mr Aaron Banda'}</strong>
        </div>
      </div>

      {/* School Top 5 / Top 10 Qualified Candidates Section */}
      {selectedClassId === 'all' && (
        <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-4 sm:p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5 pb-2.5 border-b border-[var(--line)]">
            <div className="flex items-center gap-2">
              <Trophy className="w-5 h-5 text-amber-500" />
              <h2 className="text-sm sm:text-base font-black">
                School Top {topLimit === 'all' ? 'Qualified' : topLimit} Qualified Candidates
              </h2>
            </div>
            <span className="text-xs text-[var(--muted)]">
              {filters.year} · {filters.term} · {filters.examType}
            </span>
          </div>

          {overallCandidates.length === 0 ? (
            <p className="text-sm text-[var(--muted)] py-4 text-center">
              No qualified candidates recorded for this examination period yet.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {overallCandidates.map((s, idx) => {
                const cls = state.data.classes.find((c) => c.id === s.student.classId);
                const isFirst = idx === 0;
                const isSecond = idx === 1;
                const isThird = idx === 2;
                return (
                  <div
                    key={s.student.id}
                    className={`flex items-center justify-between gap-3 p-3.5 rounded-xl border transition ${
                      isFirst
                        ? 'border-amber-400/80 bg-gradient-to-br from-amber-500/15 via-amber-500/5 to-transparent'
                        : isSecond
                          ? 'border-slate-300 dark:border-slate-700 bg-[var(--surface-2)]'
                          : isThird
                            ? 'border-amber-600/40 bg-[var(--surface-2)]'
                            : 'border-[var(--line)] bg-[var(--surface-2)]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-xl font-black text-sm flex items-center justify-center shrink-0 shadow-xs ${
                          isFirst
                            ? 'bg-gradient-to-br from-amber-400 to-amber-600 text-slate-950 ring-2 ring-amber-300'
                            : isSecond
                              ? 'bg-gradient-to-br from-slate-200 to-slate-400 text-slate-900'
                              : isThird
                                ? 'bg-gradient-to-br from-amber-700 to-amber-900 text-amber-100'
                                : 'bg-[var(--surface)] text-[var(--text)] border border-[var(--line)]'
                        }`}
                      >
                        #{idx + 1}
                      </div>
                      <div className="min-w-0">
                        <div className="font-extrabold text-sm truncate text-[var(--text)]">{s.student.name}</div>
                        <div className="text-xs text-[var(--muted)] truncate">
                          {cls?.name || '—'} · {s.student.examNo || '—'} ·{' '}
                          <span className="font-semibold text-emerald-600 dark:text-emerald-400">{s.status}</span>
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-black text-sm text-[var(--text)]">{s.points ?? '—'} pts</div>
                      <div className="text-xs text-[var(--muted)]">{s.average}% avg</div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Class-by-Class Top 5 & Top 10 Tables */}
      <div className="space-y-4">
        {clsRankings.every((x) => x.candidates.length === 0) ? (
          <div className="p-8 text-center text-sm text-[var(--muted)] bg-[var(--surface)] border border-[var(--line)] rounded-xl">
            No examination marks recorded for the selected class and period yet.
          </div>
        ) : (
          clsRankings
            .filter((x) => x.candidates.length > 0)
            .map(({ cls, candidates, satCount, passRate, mean }) => (
              <div
                key={cls.id}
                className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl overflow-hidden shadow-xs print:break-inside-avoid print:border-slate-800"
              >
                {/* Class Card Header */}
                <div className="px-4 py-3 bg-[var(--surface-2)] border-b border-[var(--line)] flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span className="px-2.5 py-1 rounded-lg text-xs font-black bg-gradient-to-r from-[var(--navy)] to-[var(--navy-700)] text-white">
                      {cls.name}
                    </span>
                    <span className="text-xs font-extrabold text-[var(--text)]">
                      Top {topLimit === 'all' ? 'All' : Math.min(topLimit, candidates.length)} Performers
                    </span>
                    <span className="text-xs text-[var(--muted)]">({satCount} sat in exam)</span>
                  </div>
                  <div className="flex items-center gap-3 text-xs font-semibold text-[var(--muted)]">
                    <span>
                      Pass rate: <strong className="text-[var(--text)]">{passRate}%</strong>
                    </span>
                    <span>·</span>
                    <span>
                      Class Mean: <strong className="text-[var(--text)]">{mean}%</strong>
                    </span>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="sis-tbl">
                    <thead>
                      <tr>
                        <th className="text-left w-12">#</th>
                        <th className="text-left">{tr('Student', lang)}</th>
                        <th className="text-left">Exam No</th>
                        <th className="text-center">{tr('Points', lang)}</th>
                        <th className="text-center">{tr('Average', lang)}</th>
                        <th className="text-left">{tr('Award', lang)}</th>
                        <th className="text-left">Best Subject</th>
                        <th className="text-right no-print">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {candidates.map((r, idx) => {
                        const topSub = r.sum.best[0];
                        const isGold = idx === 0;
                        const isSilver = idx === 1;
                        const isBronze = idx === 2;
                        return (
                          <tr
                            key={r.student.id}
                            className={
                              isGold
                                ? 'bg-amber-500/5'
                                : undefined
                            }
                          >
                            <td className="font-extrabold">
                              <span
                                className={`inline-flex items-center justify-center w-6 h-6 rounded-md text-xs font-black ${
                                  isGold
                                    ? 'bg-amber-400 text-amber-950'
                                    : isSilver
                                      ? 'bg-slate-300 text-slate-900'
                                      : isBronze
                                        ? 'bg-amber-700/20 text-amber-900 dark:text-amber-200'
                                        : 'text-[var(--muted)]'
                                }`}
                              >
                                #{r.position}
                              </span>
                            </td>
                            <td className="font-bold text-[var(--text)]">{r.student.name}</td>
                            <td className="text-xs font-mono text-[var(--muted)]">{r.student.examNo || '—'}</td>
                            <td className="text-center">
                              <span className={`pill ${pillClass(r.sum.points)}`}>{r.sum.points ?? '—'}</span>
                            </td>
                            <td className="text-center font-bold">{r.sum.average}%</td>
                            <td>
                              <span
                                className={`text-xs font-bold px-2 py-0.5 rounded ${
                                  r.sum.qualified
                                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-red-500/15 text-red-700 dark:text-red-300'
                                }`}
                              >
                                {r.sum.status}
                              </span>
                            </td>
                            <td className="text-xs text-[var(--muted)]">
                              {topSub ? (
                                <span>
                                  <strong className="text-[var(--text)]">{topSub.subject}</strong> ({topSub.score}% · {topSub.teacher})
                                </span>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td className="text-right no-print">
                              <button
                                type="button"
                                onClick={() => setViewStudent(r.student)}
                                className="px-2.5 py-1 rounded text-xs font-semibold border border-[var(--line)] hover:bg-[var(--surface-2)] text-[var(--text)] cursor-pointer"
                              >
                                {tr('View', lang)}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ))
        )}
      </div>

      {/* Student Report Card Preview Modal */}
      <Modal
        open={Boolean(viewStudent)}
        title={viewStudent ? `${viewStudent.name} · ${tr('Report card', lang)}` : ''}
        onClose={() => setViewStudent(null)}
        maxWidth="max-w-4xl"
      >
        {viewStudent && (
          <ReportCardSheet
            state={state}
            student={viewStudent}
            term={filters.term}
            year={filters.year}
            examType={filters.examType}
            lang={lang}
          />
        )}
      </Modal>
    </div>
  );
}

function ClassSummarySheetCard({
  summary,
  onDownloadPdf,
}: {
  summary: ClassResultsSummaryData;
  onDownloadPdf: (summary: ClassResultsSummaryData) => void;
}) {
  return (
    <div className="bg-white text-slate-900 border border-slate-400 rounded-xl shadow-sm overflow-hidden print:break-after-page print:shadow-none print:rounded-none">
      {/* Toolbar inside card (hidden when printing) */}
      <div className="no-print bg-[var(--surface-2)] text-[var(--text)] px-4 py-2.5 border-b border-[var(--line)] flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-extrabold uppercase tracking-wide flex items-center gap-2">
          <FileText className="w-4 h-4 text-emerald-700 dark:text-emerald-300" />
          <span>{summary.classItem.name} · Results Summary</span>
          <span className="text-[11px] font-semibold text-[var(--muted)]">
            ({summary.candidature.total} assessed / {summary.candidature.enrolled} enrolled)
          </span>
        </div>
        <button
          type="button"
          onClick={() => onDownloadPdf(summary)}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-extrabold bg-gradient-to-r from-[#0f6b73] to-[#0d9488] text-white hover:from-[#117e87] hover:to-[#14b8a6] shadow-xs cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          Download {summary.classItem.name} PDF
        </button>
      </div>

      <div className="p-3 sm:p-4 space-y-3">
        {/* Olive Green Banner matching reference PDF */}
        <div className="border border-slate-900 bg-[#8dae59] text-slate-950 text-center">
          <div className="py-1.5 px-3 border-b border-slate-900 font-extrabold text-sm sm:text-base underline underline-offset-2 tracking-wide">
            {summary.schoolName}
          </div>
          <div className="py-1.5 px-3 font-extrabold text-xs sm:text-sm underline underline-offset-2 tracking-wide">
            {summary.year} {summary.classItem.name.toUpperCase()} {summary.term.toUpperCase()} ({summary.examType.toUpperCase()}) EXAMINATION RESULTS SUMMARY
          </div>
        </div>

        {/* Main Subject Grade Matrix */}
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[11px]">
            <thead>
              <tr className="bg-slate-50 font-extrabold text-slate-900">
                <th className="border border-slate-800 px-2 py-1 text-left" rowSpan={2}>
                  SUBJECT
                </th>
                <th className="border border-slate-800 px-1 py-1 text-center" colSpan={2}>
                  DISTINCTIONS
                </th>
                <th className="border border-slate-800 px-1 py-1 text-center" colSpan={4}>
                  CREDITS
                </th>
                <th className="border border-slate-800 px-1 py-1 text-center" colSpan={2}>
                  PASS
                </th>
                <th className="border border-slate-800 px-1 py-1 text-center">FAIL</th>
                <th className="border border-slate-800 px-1 py-1 text-center" colSpan={4} />
              </tr>
              <tr className="bg-slate-100 font-extrabold text-slate-900">
                <th className="border border-slate-800 px-1.5 py-1 text-center">1&apos;s</th>
                <th className="border border-slate-800 px-1.5 py-1 text-center">2&apos;s</th>
                <th className="border border-slate-800 px-1.5 py-1 text-center">3&apos;s</th>
                <th className="border border-slate-800 px-1.5 py-1 text-center">4&apos;s</th>
                <th className="border border-slate-800 px-1.5 py-1 text-center">5&apos;s</th>
                <th className="border border-slate-800 px-1.5 py-1 text-center">6&apos;s</th>
                <th className="border border-slate-800 px-1.5 py-1 text-center">7&apos;s</th>
                <th className="border border-slate-800 px-1.5 py-1 text-center">8&apos;s</th>
                <th className="border border-slate-800 px-1.5 py-1 text-center">9&apos;s</th>
                <th className="border border-slate-800 px-2 py-1 text-center">TOTALS</th>
                <th className="border border-slate-800 px-2 py-1 text-center">PASSED</th>
                <th className="border border-slate-800 px-2 py-1 text-center">FAILED</th>
                <th className="border border-slate-800 px-2 py-1 text-center">PERCENTAGE</th>
              </tr>
            </thead>
            <tbody>
              {summary.rows.length === 0 ? (
                <tr>
                  <td colSpan={14} className="border border-slate-800 p-4 text-center text-slate-500">
                    No subjects configured yet.
                  </td>
                </tr>
              ) : (
                summary.rows.map((r) => (
                  <tr key={r.subjectId} className="hover:bg-amber-50/60">
                    <td className="border border-slate-800 px-2 py-1 font-bold whitespace-nowrap">{r.subjectName}</td>
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((g) => (
                      <td key={g} className="border border-slate-800 px-1.5 py-1 text-center tabular-nums">
                        {r.grades[g] || 0}
                      </td>
                    ))}
                    <td className="border border-slate-800 px-2 py-1 text-center font-bold tabular-nums">{r.totals}</td>
                    <td className="border border-slate-800 px-2 py-1 text-center font-bold text-emerald-700 tabular-nums">
                      {r.passed}
                    </td>
                    <td className="border border-slate-800 px-2 py-1 text-center font-bold text-red-700 tabular-nums">
                      {r.failed}
                    </td>
                    <td className="border border-slate-800 px-2 py-1 text-center font-extrabold tabular-nums">
                      {r.percentage !== null ? `${r.percentage}%` : '0%'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Bottom 4 Analytical Panels */}
        <div className="grid grid-cols-1 lg:grid-cols-[1.55fr_0.7fr_1fr] gap-3 items-start pt-1">
          {/* Panel 1: Grouped Counts */}
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[11px]">
              <thead>
                <tr className="bg-slate-100 font-extrabold">
                  <th className="border border-slate-800 px-2 py-1 text-left">SUB</th>
                  <th className="border border-slate-800 px-1.5 py-1 text-center">1s &amp; 2s</th>
                  <th className="border border-slate-800 px-1.5 py-1 text-center">3s &amp; 4s</th>
                  <th className="border border-slate-800 px-1.5 py-1 text-center">5s &amp; 6s</th>
                  <th className="border border-slate-800 px-1.5 py-1 text-center">7s &amp; 8s</th>
                  <th className="border border-slate-800 px-1.5 py-1 text-center">9s</th>
                </tr>
              </thead>
              <tbody>
                {summary.rows.map((r) => (
                  <tr key={r.subjectId}>
                    <td className="border border-slate-800 px-2 py-0.5 font-bold">{r.shortCode}</td>
                    <td className="border border-slate-800 px-1.5 py-0.5 text-right tabular-nums">{r.d12}</td>
                    <td className="border border-slate-800 px-1.5 py-0.5 text-right tabular-nums">{r.c34}</td>
                    <td className="border border-slate-800 px-1.5 py-0.5 text-right tabular-nums">{r.c56}</td>
                    <td className="border border-slate-800 px-1.5 py-0.5 text-right tabular-nums">{r.p78}</td>
                    <td className="border border-slate-800 px-1.5 py-0.5 text-right tabular-nums">{r.f9}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Panel 2: DIS + S.C. */}
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[11px]">
              <thead>
                <tr className="bg-slate-100 font-extrabold">
                  <th className="border border-slate-800 px-2 py-1 text-left">SUB</th>
                  <th className="border border-slate-800 px-2 py-1 text-center">DIS + S.C.</th>
                </tr>
              </thead>
              <tbody>
                {summary.rows.map((r) => (
                  <tr key={r.subjectId}>
                    <td className="border border-slate-800 px-2 py-0.5 font-bold">{r.compactCode}</td>
                    <td className="border border-slate-800 px-2 py-0.5 text-center tabular-nums">{r.disSc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Panel 3 & 4: CANDIDATURE + QUICK ANALYSIS */}
          <div className="space-y-4">
            <table className="w-full border-collapse text-[11px]">
              <thead>
                <tr className="bg-slate-100 font-extrabold">
                  <th className="border border-slate-800 px-2 py-1 text-center" colSpan={2}>
                    CANDIDATURE
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="border border-slate-800 px-2 py-1 text-center font-bold w-1/2">PASS</td>
                  <td className="border border-slate-800 px-2 py-1 text-center font-semibold tabular-nums">
                    {summary.candidature.pass}
                  </td>
                </tr>
                <tr>
                  <td className="border border-slate-800 px-2 py-1 text-center font-bold">FAIL</td>
                  <td className="border border-slate-800 px-2 py-1 text-center font-semibold tabular-nums">
                    {summary.candidature.fail}
                  </td>
                </tr>
                <tr>
                  <td className="border border-slate-800 px-2 py-1 text-center font-extrabold">TOTAL</td>
                  <td className="border border-slate-800 px-2 py-1 text-center font-extrabold tabular-nums">
                    {summary.candidature.total}
                  </td>
                </tr>
              </tbody>
            </table>

            <table className="w-full border-collapse text-[11px]">
              <thead>
                <tr className="bg-slate-100 font-extrabold">
                  <th className="border border-slate-800 px-2 py-1 text-center" colSpan={2}>
                    QUICK ANALYSIS
                  </th>
                </tr>
                <tr className="bg-slate-50 font-extrabold">
                  <th className="border border-slate-800 px-2 py-1 text-center w-1/2">AGGREGATES</th>
                  <th className="border border-slate-800 px-2 py-1 text-center">NUMBER</th>
                </tr>
              </thead>
              <tbody>
                {[
                  ['6 to 10', summary.aggregates.b6_10],
                  ['11 to 15', summary.aggregates.b11_15],
                  ['16 to 20', summary.aggregates.b16_20],
                  ['21 to 25', summary.aggregates.b21_25],
                  ['26 to 30', summary.aggregates.b26_30],
                  ['31 to 36', summary.aggregates.b31_36],
                  ['TOTAL', summary.aggregates.total],
                ].map(([label, val], idx, arr) => {
                  const isTot = idx === arr.length - 1;
                  return (
                    <tr key={String(label)}>
                      <td className="border border-slate-800 px-2 py-0.5 text-center font-bold">{label}</td>
                      <td
                        className={`border border-slate-800 px-2 py-0.5 text-center tabular-nums ${
                          isTot ? 'font-extrabold' : 'font-medium'
                        }`}
                      >
                        {val}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

export function SubjectSummaryView({
  state,
  filters,
  onChangeFilters,
  onToast,
  lang,
}: {
  state: PortalState;
  filters: FilterState;
  onChangeFilters: (next: FilterState) => void;
  onToast?: (text: string, tone?: 'ok' | 'err' | 'info') => void;
  lang: Lang;
}) {
  const [exportingAll, setExportingAll] = useState(false);
  const stats = useMemo(() => subjectStats(state, filters, lang), [state, filters, lang]);
  const clsPerf = useMemo(() => classStats(state, filters, lang), [state, filters, lang]);
  const bands = state.school.settings.grading || DEFAULT_GRADING;

  const targetClasses = useMemo(
    () =>
      filters.classId === 'all'
        ? state.data.classes
        : state.data.classes.filter((c) => c.id === filters.classId),
    [state.data.classes, filters.classId]
  );

  const classSummaries = useMemo(
    () => targetClasses.map((cls) => buildClassResultsSummary(state, cls, filters, lang)),
    [targetClasses, state, filters, lang]
  );

  const allClassesSummaries = useMemo(
    () => state.data.classes.map((cls) => buildClassResultsSummary(state, cls, filters, lang)),
    [state.data.classes, state, filters, lang]
  );

  function handleDownloadSingleClassPdf(summary: ClassResultsSummaryData) {
    const buf = buildClassSummaryPdfArrayBuffer(summary);
    const fileName = classSummaryPdfFileName(summary.classItem.name, summary.term, summary.year, summary.examType);
    triggerPdfDownload(buf, fileName);
    onToast?.(`Downloaded ${fileName}.`, 'ok');
  }

  async function handleDownloadAllClassesSeparately(mode: 'zip' | 'folder') {
    if (!allClassesSummaries.length) {
      onToast?.('No classes configured yet.', 'err');
      return;
    }
    setExportingAll(true);
    try {
      const entries = allClassesSummaries.map((summary) => ({
        name: classSummaryPdfFileName(summary.classItem.name, summary.term, summary.year, summary.examType),
        data: new Uint8Array(buildClassSummaryPdfArrayBuffer(summary)),
      }));

      if (mode === 'folder') {
        const picker = (
          window as unknown as {
            showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<{
              getFileHandle: (
                name: string,
                opts: { create: boolean }
              ) => Promise<{
                createWritable: () => Promise<{
                  write: (data: Uint8Array) => Promise<void>;
                  close: () => Promise<void>;
                }>;
              }>;
            }>;
          }
        ).showDirectoryPicker;

        if (typeof picker === 'function') {
          try {
            const dirHandle = await picker({ mode: 'readwrite' });
            for (const entry of entries) {
              const fh = await dirHandle.getFileHandle(entry.name, { create: true });
              const writable = await fh.createWritable();
              await writable.write(entry.data);
              await writable.close();
            }
            onToast?.(`Saved ${entries.length} separate class summary PDF(s) to selected folder.`, 'ok');
            return;
          } catch (err) {
            if (err instanceof Error && err.name === 'AbortError') return;
          }
        }
      }

      const zipBlob = createZipBlob(entries);
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      a.href = url;
      const safeTerm = filters.term.replace(/[^a-zA-Z0-9]+/g, '_');
      const safeYear = filters.year.replace(/[^a-zA-Z0-9]+/g, '-');
      a.download = `All_Classes_${safeTerm}_${safeYear}_Subject_Summaries.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      onToast?.(`Downloaded ${entries.length} separate class summary PDF(s) in ZIP archive.`, 'ok');
    } finally {
      setExportingAll(false);
    }
  }

  function exportExcelCsv() {
    const headers = [
      'Subject',
      'Sat',
      'Passed',
      'Failed',
      'Pass Rate %',
      'Average %',
      'High',
      'Low',
      ...bands.map((b) => `Grade ${b.grade}`),
    ];
    const csv = toCSV([
      headers,
      ...stats.map((s) => [
        s.subject,
        s.sat,
        s.pass,
        s.fail,
        s.passRate,
        s.avg,
        s.high ?? '',
        s.low ?? '',
        ...bands.map((b) => s.grades[b.grade] || 0),
      ]),
    ]);
    downloadFile(`subject-summary-${filters.term}-${filters.year}.csv`, csv, 'text/csv;charset=utf-8');
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 no-print">
        <FilterBar state={state} filters={filters} onChange={onChangeFilters} lang={lang} />
        <div className="flex flex-wrap gap-2 mb-4">
          <button
            type="button"
            disabled={exportingAll || !allClassesSummaries.length}
            onClick={() => handleDownloadAllClassesSeparately('zip')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold bg-gradient-to-r from-[#0f6b73] to-[#0d9488] text-white border border-teal-300/40 hover:from-[#117e87] hover:to-[#14b8a6] shadow-md cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            Download All Classes PDFs Separately (ZIP · {allClassesSummaries.length})
          </button>
          <button
            type="button"
            disabled={exportingAll || !allClassesSummaries.length}
            onClick={() => handleDownloadAllClassesSeparately('folder')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold bg-gradient-to-r from-[#1e40af] to-[#2563eb] text-white border border-blue-300/40 hover:from-[#1d4ed8] hover:to-[#3b82f6] shadow-md cursor-pointer disabled:opacity-50"
            title="Save separate PDF file per class directly into a device folder"
          >
            <FolderDown className="w-3.5 h-3.5" />
            Save Class PDFs to Folder
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            {tr('Print', lang)}
          </button>
          <button
            type="button"
            onClick={exportExcelCsv}
            className="px-3.5 py-2 rounded-xl text-xs font-bold border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer"
          >
            {tr('Export', lang)} CSV
          </button>
        </div>
      </div>

      {/* Quick Individual Class PDF Download Bar */}
      {allClassesSummaries.length > 0 && (
        <div className="no-print bg-[var(--surface)] border border-[var(--line)] rounded-xl p-3 flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-[var(--muted)] mr-1">
            Individual Class PDFs:
          </span>
          {allClassesSummaries.map((s) => (
            <button
              key={s.classItem.id}
              type="button"
              onClick={() => handleDownloadSingleClassPdf(s)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-[var(--surface-2)] border border-[var(--line)] hover:bg-[#f59a23] hover:text-slate-950 hover:border-amber-400 cursor-pointer"
            >
              <Download className="w-3 h-3" />
              {s.classItem.name} PDF
            </button>
          ))}
        </div>
      )}

      {/* Official Examination Results Summary Sheet per Class */}
      {classSummaries.length === 0 ? (
        <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-8 text-center text-sm text-[var(--muted)]">
          No classes configured yet.
        </div>
      ) : (
        <div className="space-y-6">
          {classSummaries.map((summary) => (
            <ClassSummarySheetCard
              key={summary.classItem.id}
              summary={summary}
              onDownloadPdf={handleDownloadSingleClassPdf}
            />
          ))}
        </div>
      )}

      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl overflow-x-auto no-print">
        <div className="p-4 border-b border-[var(--line)] font-bold text-sm">Class ranking summary</div>
        <table className="sis-tbl">
          <thead>
            <tr>
              <th className="text-left">{tr('Class', lang)}</th>
              <th className="text-center">{tr('Students', lang)}</th>
              <th className="text-center">Assessed</th>
              <th className="text-center">Qualified</th>
              <th className="text-center">{tr('Pass rate', lang)}</th>
              <th className="text-center">{tr('Average', lang)}</th>
              <th className="text-left">Top performer</th>
            </tr>
          </thead>
          <tbody>
            {clsPerf.map((c) => (
              <tr key={c.classId}>
                <td className="font-bold">{c.name}</td>
                <td className="text-center">{c.students}</td>
                <td className="text-center">{c.sat}</td>
                <td className="text-center text-emerald-600 font-semibold">{c.passed}</td>
                <td className="text-center font-bold">{c.passRate}%</td>
                <td className="text-center font-bold">{c.avg}%</td>
                <td className="text-xs">
                  {c.best && c.best.sum.sat > 0
                    ? `${c.best.student.name} (${c.best.sum.points ?? '—'} pts)`
                    : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AuditView({ state, lang }: { state: PortalState; lang: Lang }) {
  return (
    <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl overflow-x-auto">
      <div className="p-4 border-b border-[var(--line)] flex items-center justify-between">
        <h2 className="text-sm font-bold">{tr('Audit trail', lang)}</h2>
        <span className="text-xs text-[var(--muted)]">{state.data.audit.length} entries</span>
      </div>
      <table className="sis-tbl">
        <thead>
          <tr>
            <th className="text-left">Time</th>
            <th className="text-left">Actor</th>
            <th className="text-left">Role</th>
            <th className="text-left">Action</th>
            <th className="text-left">Detail</th>
          </tr>
        </thead>
        <tbody>
          {state.data.audit.length === 0 ? (
            <tr>
              <td colSpan={5} className="p-6 text-center text-[var(--muted)]">
                No audit events recorded yet.
              </td>
            </tr>
          ) : (
            state.data.audit.map((a) => (
              <tr key={a.id}>
                <td className="text-xs text-[var(--muted)] whitespace-nowrap">{fmtDateTime(a.at)}</td>
                <td className="font-semibold">{a.by}</td>
                <td className="uppercase text-xs font-bold text-[var(--muted)]">{a.role}</td>
                <td className="font-medium">{a.action}</td>
                <td className="text-[var(--muted)]">{a.detail}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
