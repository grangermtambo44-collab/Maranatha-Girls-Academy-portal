import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Bell, CheckCircle2, ChevronRight, Printer, Save, Trophy } from 'lucide-react';
import type { FilterState, Lang, PortalState, Session, Student } from '../types';
import { api } from '../lib/api';
import {
  avg,
  bandFor,
  computeSummary,
  initials,
  pillClass,
  round1,
  studentsOfClass,
  subjectScale,
} from '../lib/grading';
import { tr } from '../lib/i18n';
import { FilterBar, Modal, SchoolMottoLabel, StatCard } from './PortalShell';
import { ReportCardSheet } from './ReportCard';

export function TeacherDashboardView({
  state,
  session,
  filters,
  onNavigate,
  onOpenMarks,
  onState,
  onToast,
  lang,
}: {
  state: PortalState;
  session: Session;
  filters: FilterState;
  onNavigate: (r: string) => void;
  onOpenMarks?: (key: string) => void;
  onState?: (next: PortalState) => void;
  onToast?: (text: string, tone?: 'ok' | 'err' | 'info') => void;
  lang: Lang;
}) {
  const [dismissingId, setDismissingId] = useState<string | null>(null);
  const assignments = state.data.assignments.filter((a) => a.teacherId === session.id);
  const myClassIds = Array.from(new Set(assignments.map((a) => a.classId)));
  const mySubjectIds = Array.from(new Set(assignments.map((a) => a.subjectId)));
  const myStudents = state.data.students.filter((s) => s.status !== 'archived' && myClassIds.includes(s.classId));

  const teacherNotifs = useMemo(() => {
    const list = Array.isArray(state.data.teacherNotifications)
      ? state.data.teacherNotifications.filter(
          (n) => (n.teacherId === session.id || n.teacherId === 'all') && !n.dismissed
        )
      : [];
    return list;
  }, [state.data.teacherNotifications, session.id]);

  async function handleDismissNotif(id: string) {
    setDismissingId(id);
    try {
      const res = await api.dismissTeacherNotification({ id });
      if (onState) onState(res.state);
      onToast?.('Reminder dismissed.', 'info');
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : 'Could not dismiss reminder.', 'err');
    } finally {
      setDismissingId(null);
    }
  }

  const slotRows = useMemo(() => {
    return assignments.map((a) => {
      const cls = state.data.classes.find((c) => c.id === a.classId);
      const sub = state.data.subjects.find((s) => s.id === a.subjectId);
      const clsStudents = studentsOfClass(state, a.classId);
      const studentSet = new Set(clsStudents.map((s) => s.id));
      const entered = state.data.marks.filter(
        (m) =>
          m.subjectId === a.subjectId &&
          m.term === filters.term &&
          m.year === filters.year &&
          m.examType === filters.examType &&
          studentSet.has(m.studentId)
      );
      const total = clsStudents.length;
      const pct = total ? Math.round((entered.length / total) * 100) : 0;
      const slotMean = entered.length ? round1(avg(entered.map((m) => m.score))) : 0;
      return {
        assignment: a,
        key: `${a.classId}|${a.subjectId}`,
        className: cls?.name || a.classId,
        subjectName: sub?.name || a.subjectId,
        total,
        entered: entered.length,
        pct,
        mean: slotMean,
      };
    });
  }, [assignments, state, filters]);

  const totalExpected = slotRows.reduce((s, r) => s + r.total, 0);
  const totalEntered = slotRows.reduce((s, r) => s + r.entered, 0);
  const completionPct = totalExpected ? Math.round((totalEntered / totalExpected) * 100) : 0;

  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-gradient-to-br from-[#0c1d3d] via-[#17366e] to-[#0f5b6b] text-white p-5 flex flex-wrap items-center justify-between gap-3 border-b-4 border-b-[#f59a23] shadow-sm">
        <div className="space-y-1.5 overflow-visible">
          <div className="text-[11px] font-bold uppercase tracking-widest text-[#ffe08a]">
            {state.school.name || 'MARANATHA GIRLS ACADEMY'}
          </div>
          <h2 className="text-xl font-extrabold">Welcome, {session.name}</h2>
          <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
            <SchoolMottoLabel motto={state.school.motto} size="sm" />
            <span className="text-xs text-sky-100/90">
              Active window: <strong>{filters.year} · {filters.term} · {filters.examType}</strong>
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('teacher-marks')}
            className="px-4 py-2.5 rounded-xl text-xs font-extrabold bg-gradient-to-r from-[#fbbf24] via-[#f59a23] to-[#f97316] text-slate-950 border border-amber-200/80 hover:from-[#fde047] hover:to-[#fb923c] cursor-pointer shadow-md shadow-amber-950/30"
          >
            {tr('Open marks entry', lang)}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('teacher-subject-summary')}
            className="px-4 py-2.5 rounded-xl text-xs font-extrabold bg-white/15 text-white border border-white/35 backdrop-blur-xs hover:bg-white/25 hover:border-amber-300 cursor-pointer shadow-md shadow-slate-950/20"
          >
            {tr('Subject summary', lang)}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('top-performers')}
            className="px-4 py-2.5 rounded-xl text-xs font-extrabold bg-white/15 text-white border border-white/35 backdrop-blur-xs hover:bg-white/25 hover:border-amber-300 cursor-pointer shadow-md shadow-slate-950/20 inline-flex items-center gap-1.5"
          >
            <Trophy className="w-3.5 h-3.5 text-amber-300" />
            Top performers
          </button>
        </div>
      </div>

      {/* Active Results Upload Reminder Notifications from Administration */}
      {teacherNotifs.length > 0 && (
        <div className="space-y-3">
          {teacherNotifs.map((notif) => (
            <div
              key={notif.id}
              className="p-4 rounded-2xl border-2 border-amber-400/80 bg-gradient-to-r from-amber-500/15 via-orange-500/10 to-amber-500/5 shadow-md flex flex-col md:flex-row items-start md:items-center justify-between gap-4"
            >
              <div className="flex items-start gap-3.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center shrink-0 shadow-sm relative">
                  <Bell className="w-5 h-5 fill-current" />
                  <span className="absolute -top-1 -right-1 w-3 h-3 bg-red-500 rounded-full animate-ping" />
                  <span className="absolute -top-1 -right-1 w-3 h-3 bg-red-500 rounded-full border-2 border-white dark:border-slate-900" />
                </div>
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-extrabold text-sm sm:text-base text-amber-950 dark:text-amber-200">
                      {notif.title}
                    </span>
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-900 dark:text-amber-300 font-extrabold uppercase tracking-wide">
                      Action Required
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-amber-900 dark:text-amber-100 font-medium leading-relaxed">
                    {notif.message}
                  </p>
                  <div className="text-[11px] text-amber-800/80 dark:text-amber-300/80 flex flex-wrap items-center gap-2">
                    <span>From: <strong>{notif.by}</strong></span>
                    <span>·</span>
                    <span>{new Date(notif.createdAt).toLocaleDateString()}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2.5 shrink-0 self-end md:self-center">
                <button
                  type="button"
                  onClick={() => {
                    if (notif.classId && notif.subjectId && onOpenMarks) {
                      onOpenMarks(`${notif.classId}|${notif.subjectId}`);
                    } else {
                      onNavigate('teacher-marks');
                    }
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-black bg-gradient-to-r from-[#fbbf24] via-[#f59a23] to-[#f97316] text-slate-950 hover:from-[#fde047] hover:to-[#fb923c] shadow-md cursor-pointer inline-flex items-center gap-1.5"
                >
                  Enter Marks Now
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDismissNotif(notif.id)}
                  disabled={dismissingId === notif.id}
                  className="px-3 py-2 rounded-xl text-xs font-bold text-amber-800 dark:text-amber-300 hover:bg-amber-500/15 cursor-pointer disabled:opacity-50"
                  title="Dismiss notification"
                >
                  Dismiss
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <StatCard
          label="My subjects"
          value={mySubjectIds.length}
          sub={`${assignments.length} class-subject slots`}
          variant={1}
        />
        <StatCard
          label="My classes"
          value={myClassIds.length}
          sub={myClassIds.length ? 'Assigned forms' : 'None yet'}
          variant={2}
        />
        <StatCard
          label={tr('Students', lang)}
          value={myStudents.length}
          sub="Active learners"
          variant={3}
        />
        <StatCard
          label="Marks entered"
          value={`${totalEntered}/${totalExpected}`}
          sub={`${completionPct}% completed`}
          variant={4}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-[var(--surface)] border border-[var(--line)] rounded-xl overflow-x-auto">
          <div className="p-4 border-b border-[var(--line)] flex items-center justify-between">
            <h3 className="text-sm font-bold">{tr('My subjects & classes', lang)}</h3>
            <span className="text-xs text-[var(--muted)]">{filters.term} {filters.year}</span>
          </div>
          {slotRows.length === 0 ? (
            <div className="p-6 text-sm text-[var(--muted)]">
              No classes or subjects are assigned to your account yet. Ask your school administrator to assign your subjects under Classes &amp; subjects.
            </div>
          ) : (
            <table className="sis-tbl">
              <thead>
                <tr>
                  <th className="text-left">Class</th>
                  <th className="text-left">Subject</th>
                  <th className="text-center">Students</th>
                  <th className="text-left">Progress</th>
                  <th className="text-center">Avg</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {slotRows.map((row) => (
                  <tr key={row.key}>
                    <td className="font-semibold">{row.className}</td>
                    <td>{row.subjectName}</td>
                    <td className="text-center">{row.total}</td>
                    <td>
                      <div className="flex items-center gap-2 min-w-[130px]">
                        <div className="flex-1 h-2 rounded-full bg-[var(--surface-2)] border border-[var(--line)] overflow-hidden">
                          <div
                            className="h-full bg-emerald-600 rounded-full"
                            style={{ width: `${row.pct}%` }}
                          />
                        </div>
                        <span className="text-xs font-bold tabular-nums w-12 text-right">
                          {row.entered}/{row.total}
                        </span>
                      </div>
                    </td>
                    <td className="text-center font-bold text-xs">
                      {row.entered ? `${row.mean}%` : '—'}
                    </td>
                    <td className="text-right">
                      <button
                        type="button"
                        onClick={() => {
                          if (onOpenMarks) onOpenMarks(row.key);
                          else onNavigate('teacher-marks');
                        }}
                        className="px-3 py-1.5 rounded-lg text-xs font-bold bg-gradient-to-r from-[var(--navy)] to-[var(--navy-700)] text-white hover:from-[#f59a23] hover:to-[#fbbf24] hover:text-slate-950 shadow-xs cursor-pointer"
                      >
                        Enter marks
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-4 space-y-3 text-sm">
          <h3 className="text-sm font-bold">How marks work</h3>
          <div className="sis-callout">
            Enter whole scores from <strong>0 to 100</strong> for each learner. Click <strong>Save Results</strong> (or press <strong>Enter</strong>) to save scores permanently.
          </div>
          <ul className="space-y-2 text-xs text-[var(--muted)] list-disc pl-4">
            <li>School default pass mark: <strong>{state.school.settings.passMark}%</strong> (custom per-subject pass marks apply automatically).</li>
            <li>Grades <strong>1–9</strong> and remark labels calculate instantly using Malawi MSCE/JCE bands.</li>
            <li>Clear a score box and click <strong>Save Results</strong> to remove a wrongly entered mark.</li>
          </ul>
        </div>
      </div>
    </div>
  );
}

export function TeacherMarksView({
  state,
  session,
  filters,
  onChangeFilters,
  onState,
  onToast,
  initialSelectedKey,
  lang,
}: {
  state: PortalState;
  session: Session;
  filters: FilterState;
  onChangeFilters: (next: FilterState) => void;
  onState: (next: PortalState) => void;
  onToast: (text: string, tone?: 'ok' | 'err' | 'info') => void;
  initialSelectedKey?: string;
  lang: Lang;
}) {
  const assignments = state.data.assignments.filter((a) => a.teacherId === session.id);
  const [selectedKey, setSelectedKey] = useState(
    initialSelectedKey && assignments.some((a) => `${a.classId}|${a.subjectId}` === initialSelectedKey)
      ? initialSelectedKey
      : assignments[0]
        ? `${assignments[0].classId}|${assignments[0].subjectId}`
        : ''
  );

  useEffect(() => {
    if (
      initialSelectedKey &&
      assignments.some((a) => `${a.classId}|${a.subjectId}` === initialSelectedKey)
    ) {
      setSelectedKey(initialSelectedKey);
    }
  }, [initialSelectedKey, assignments]);

  const [classId, subjectId] = selectedKey.split('|');
  const students = useMemo(() => (classId ? studentsOfClass(state, classId) : []), [state, classId]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [savingResults, setSavingResults] = useState(false);

  useEffect(() => {
    setDrafts({});
  }, [selectedKey, filters.term, filters.year, filters.examType]);

  const marksMap = useMemo(() => {
    const map: Record<string, number> = {};
    state.data.marks.forEach((m) => {
      if (
        m.subjectId === subjectId &&
        m.term === filters.term &&
        m.year === filters.year &&
        m.examType === filters.examType
      ) {
        map[m.studentId] = m.score;
      }
    });
    return map;
  }, [state.data.marks, subjectId, filters]);

  const effectiveMarksMap = useMemo(() => {
    const map: Record<string, number> = { ...marksMap };
    Object.entries(drafts).forEach(([studentId, raw]) => {
      const trimmed = raw.trim();
      if (trimmed === '') {
        delete map[studentId];
      } else {
        const n = Number(trimmed);
        if (!Number.isNaN(n) && n >= 0 && n <= 100) {
          map[studentId] = Math.round(n);
        }
      }
    });
    return map;
  }, [marksMap, drafts]);

  const dirtySummary = useMemo(() => {
    const updates: Array<{ studentId: string; score: number }> = [];
    const clears: string[] = [];
    const invalid: string[] = [];

    Object.entries(drafts).forEach(([studentId, raw]) => {
      const prev = marksMap[studentId];
      const trimmed = raw.trim();
      if (trimmed === '') {
        if (prev !== undefined) clears.push(studentId);
        return;
      }
      const num = Number(trimmed);
      if (Number.isNaN(num) || num < 0 || num > 100) {
        const stName = students.find((s) => s.id === studentId)?.name || 'Student';
        invalid.push(`${stName} ("${trimmed}")`);
        return;
      }
      const rounded = Math.round(num);
      if (prev !== rounded) {
        updates.push({ studentId, score: rounded });
      }
    });

    return {
      updates,
      clears,
      invalid,
      dirtyCount: updates.length + clears.length,
    };
  }, [drafts, marksMap, students]);

  const scale = useMemo(() => subjectScale(state, subjectId), [state, subjectId]);
  const summaryStats = useMemo(() => {
    const scores = students
      .map((s) => effectiveMarksMap[s.id])
      .filter((v): v is number => v !== undefined);
    const passed = scores.filter((sc) => sc >= scale.passMark).length;
    return {
      entered: scores.length,
      total: students.length,
      average: scores.length ? round1(avg(scores)) : 0,
      passRate: scores.length ? Math.round((passed / scores.length) * 100) : 0,
    };
  }, [students, effectiveMarksMap, scale.passMark]);

  if (!assignments.length) {
    return (
      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-6 text-sm text-[var(--muted)]">
        No subject assignments found for your account yet.
      </div>
    );
  }

  async function saveScore(studentId: string, rawVal: string) {
    const trimmed = rawVal.trim();
    if (trimmed === '') {
      if (marksMap[studentId] !== undefined) {
        try {
          const next = await api.saveMark({
            studentId,
            subjectId,
            term: filters.term,
            year: filters.year,
            examType: filters.examType,
            score: '',
          });
          onState(next);
          setDrafts((prev) => {
            const copy = { ...prev };
            delete copy[studentId];
            return copy;
          });
        } catch (err) {
          onToast(err instanceof Error ? err.message : 'Save failed.', 'err');
        }
      }
      return;
    }
    const num = Number(trimmed);
    if (Number.isNaN(num) || num < 0 || num > 100) {
      onToast('Marks must be between 0 and 100.', 'err');
      return;
    }
    const rounded = Math.round(num);
    if (marksMap[studentId] === rounded) return;
    try {
      const next = await api.saveMark({
        studentId,
        subjectId,
        term: filters.term,
        year: filters.year,
        examType: filters.examType,
        score: rounded,
      });
      onState(next);
      setDrafts((prev) => {
        const copy = { ...prev };
        delete copy[studentId];
        return copy;
      });
      onToast('Result saved.', 'ok');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Save failed.', 'err');
    }
  }

  async function handleSaveAllResults() {
    if (!classId || !subjectId) return;
    if (dirtySummary.invalid.length > 0) {
      onToast(`Invalid mark(s) (must be 0–100): ${dirtySummary.invalid.slice(0, 3).join(', ')}`, 'err');
      return;
    }
    if (dirtySummary.dirtyCount === 0) {
      onToast('All entered results are already saved.', 'ok');
      return;
    }

    setSavingResults(true);
    try {
      let latestState = state;
      if (dirtySummary.updates.length > 0) {
        latestState = await api.bulkSaveMarks({
          classId,
          subjectId,
          term: filters.term,
          year: filters.year,
          examType: filters.examType,
          entries: dirtySummary.updates,
        });
      }
      for (const sid of dirtySummary.clears) {
        latestState = await api.saveMark({
          studentId: sid,
          subjectId,
          term: filters.term,
          year: filters.year,
          examType: filters.examType,
          score: '',
        });
      }
      onState(latestState);
      setDrafts({});
      onToast(`Saved ${dirtySummary.dirtyCount} result(s) permanently.`, 'ok');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to save results.', 'err');
    } finally {
      setSavingResults(false);
    }
  }

  return (
    <div className="space-y-4">
      <FilterBar state={state} filters={filters} onChange={onChangeFilters} showClass={false} lang={lang} />

      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs font-bold uppercase text-[var(--muted)]">Assigned class &amp; subject:</span>
          <select
            value={selectedKey}
            onChange={(e) => setSelectedKey(e.target.value)}
            className="px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)] text-sm font-semibold"
          >
            {assignments.map((a) => {
              const cls = state.data.classes.find((c) => c.id === a.classId);
              const sub = state.data.subjects.find((s) => s.id === a.subjectId);
              return (
                <option key={a.id} value={`${a.classId}|${a.subjectId}`}>
                  {cls?.name || a.classId} — {sub?.name || a.subjectId}
                </option>
              );
            })}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="px-2.5 py-1 rounded-md bg-[var(--surface-2)] border border-[var(--line)] font-semibold">
            {summaryStats.entered} of {summaryStats.total} entered
          </span>
          <span className="px-2.5 py-1 rounded-md bg-[var(--info-soft)] font-semibold">
            Average: <b>{summaryStats.average}%</b>
          </span>
          <span className="px-2.5 py-1 rounded-md bg-[var(--ok-soft)] text-[var(--ok)] font-semibold">
            Pass: <b>{summaryStats.passRate}%</b>
          </span>
          <button
            type="button"
            disabled={savingResults || !students.length}
            onClick={handleSaveAllResults}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold bg-gradient-to-r from-[#10b981] to-[#059669] text-white border border-emerald-300/60 hover:from-[#34d399] hover:to-[#10b981] cursor-pointer disabled:opacity-50 shadow-md"
          >
            <Save className="w-3.5 h-3.5" />
            {savingResults
              ? 'Saving results...'
              : dirtySummary.dirtyCount > 0
                ? `Save Results (${dirtySummary.dirtyCount})`
                : 'Save Results'}
          </button>
        </div>
      </div>

      {dirtySummary.dirtyCount > 0 && (
        <div className="rounded-xl border border-amber-400/70 bg-amber-50 dark:bg-amber-950/30 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <span className="font-bold text-amber-900 dark:text-amber-200">
            You have <strong>{dirtySummary.dirtyCount}</strong> unsaved score change(s). Click <strong>Save Results</strong> to save permanently.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={savingResults}
              onClick={() => setDrafts({})}
              className="px-3 py-1.5 rounded-lg font-semibold border border-amber-300 bg-white dark:bg-slate-900 hover:bg-amber-100 cursor-pointer"
            >
              Discard changes
            </button>
            <button
              type="button"
              disabled={savingResults}
              onClick={handleSaveAllResults}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg font-extrabold bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer shadow-xs"
            >
              <Save className="w-3.5 h-3.5" />
              {savingResults ? 'Saving...' : `Save Results (${dirtySummary.dirtyCount})`}
            </button>
          </div>
        </div>
      )}

      <div className="sis-callout">
        <strong>{scale.custom ? 'Subject scale' : 'School scale'}:</strong> Pass mark <b>{scale.passMark}%</b> ·{' '}
        {scale.bands.map((b) => `${b.grade} (${b.min}–${b.max}%)`).join(' · ')}
      </div>

      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl overflow-x-auto">
        <table className="sis-tbl">
          <thead>
            <tr>
              <th className="text-left">Adm No</th>
              <th className="text-left">Student</th>
              <th className="w-36 text-left">Score (0–100)</th>
              <th className="text-center">{tr('Grade', lang)}</th>
              <th className="text-center">Points</th>
              <th className="text-left">{tr('Remark', lang)}</th>
            </tr>
          </thead>
          <tbody>
            {students.map((st) => {
              const savedScore = marksMap[st.id];
              const displayVal =
                drafts[st.id] !== undefined
                  ? drafts[st.id]
                  : savedScore !== undefined
                    ? String(savedScore)
                    : '';
              const isDirty =
                drafts[st.id] !== undefined &&
                drafts[st.id].trim() !== (savedScore !== undefined ? String(savedScore) : '');
              const liveScore = effectiveMarksMap[st.id];
              const band = liveScore !== undefined ? bandFor(state, liveScore, subjectId) : null;
              return (
                <tr key={st.id}>
                  <td className="font-mono text-xs">{st.admNo}</td>
                  <td className="font-semibold">{st.name}</td>
                  <td>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={displayVal}
                      onChange={(e) => setDrafts((prev) => ({ ...prev, [st.id]: e.target.value }))}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void saveScore(st.id, displayVal);
                        }
                      }}
                      className={`w-28 px-3 py-1.5 rounded-lg border font-bold text-center ${
                        isDirty
                          ? 'border-amber-500 bg-amber-50 dark:bg-amber-900/30'
                          : 'border-[var(--line)] bg-[var(--surface-2)]'
                      }`}
                    />
                  </td>
                  <td className="text-center">
                    {band ? <span className={`pill ${pillClass(band.points)}`}>{band.grade}</span> : '—'}
                  </td>
                  <td className="text-center font-bold">{band ? band.points : '—'}</td>
                  <td className="text-xs text-[var(--muted)]">{band ? band.label : 'Not entered'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {students.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-[var(--surface)] border border-[var(--line)] rounded-xl p-3">
          <div className="text-xs text-[var(--muted)]">
            {dirtySummary.dirtyCount > 0 ? (
              <span className="font-bold text-amber-700 dark:text-amber-300">
                {dirtySummary.dirtyCount} unsaved change(s) ready to save
              </span>
            ) : (
              'All entered scores are saved.'
            )}
          </div>
          <button
            type="button"
            disabled={savingResults || !students.length}
            onClick={handleSaveAllResults}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-extrabold bg-gradient-to-r from-[#10b981] to-[#059669] text-white border border-emerald-300/60 hover:from-[#34d399] hover:to-[#10b981] cursor-pointer disabled:opacity-50 shadow-md"
          >
            <Save className="w-4 h-4" />
            {savingResults
              ? 'Saving results...'
              : dirtySummary.dirtyCount > 0
                ? `Save Results (${dirtySummary.dirtyCount})`
                : 'Save Results'}
          </button>
        </div>
      )}
    </div>
  );
}

export function TeacherStudentsView({
  state,
  session,
  filters,
  onChangeFilters,
  onPrintCards,
  lang,
}: {
  state: PortalState;
  session: Session;
  filters: FilterState;
  onChangeFilters: (next: FilterState) => void;
  onPrintCards: (students: Student[]) => void;
  lang: Lang;
}) {
  const assignments = state.data.assignments.filter((a) => a.teacherId === session.id);
  const myClassIds = useMemo(() => Array.from(new Set(assignments.map((a) => a.classId))), [assignments]);
  const [classFilter, setClassFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [viewStudent, setViewStudent] = useState<Student | null>(null);

  const students = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.data.students
      .filter((s) => s.status !== 'archived' && myClassIds.includes(s.classId))
      .filter((s) => classFilter === 'all' || s.classId === classFilter)
      .filter(
        (s) =>
          !q ||
          s.name.toLowerCase().includes(q) ||
          s.admNo.toLowerCase().includes(q) ||
          s.examNo.toLowerCase().includes(q)
      )
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [state.data.students, myClassIds, classFilter, search]);

  return (
    <div className="space-y-4">
      <FilterBar state={state} filters={filters} onChange={onChangeFilters} showClass={false} lang={lang} />

      <div className="flex flex-wrap items-center gap-2 bg-[var(--surface)] border border-[var(--line)] rounded-xl p-3">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search student name, adm or exam no..."
          className="px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)] text-sm w-64"
        />
        <select
          value={classFilter}
          onChange={(e) => setClassFilter(e.target.value)}
          className="px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)] text-sm"
        >
          <option value="all">All my classes</option>
          {myClassIds.map((cid) => {
            const cls = state.data.classes.find((c) => c.id === cid);
            return (
              <option key={cid} value={cid}>
                {cls?.name || cid}
              </option>
            );
          })}
        </select>
      </div>

      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl overflow-x-auto">
        <table className="sis-tbl">
          <thead>
            <tr>
              <th className="text-left">Adm No</th>
              <th className="text-left">Student</th>
              <th className="text-left">Class</th>
              <th className="text-center">Points</th>
              <th className="text-center">Average</th>
              <th className="text-right">Card</th>
            </tr>
          </thead>
          <tbody>
            {students.length === 0 ? (
              <tr>
                <td colSpan={6} className="p-6 text-center text-[var(--muted)]">
                  No students match your filter in your assigned classes.
                </td>
              </tr>
            ) : (
              students.map((st) => {
                const cls = state.data.classes.find((c) => c.id === st.classId);
                const sum = computeSummary(state, st, filters, lang);
                return (
                  <tr key={st.id}>
                    <td className="font-mono text-xs">{st.admNo}</td>
                    <td>
                      <div className="flex items-center gap-2.5">
                        {st.photo ? (
                          <img
                            src={st.photo}
                            alt={st.name}
                            className="w-8 h-8 rounded-full object-cover border border-[var(--line)] shrink-0"
                          />
                        ) : (
                          <div className="w-8 h-8 rounded-full bg-[var(--navy)] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                            {initials(st.name)}
                          </div>
                        )}
                        <span className="font-semibold">{st.name}</span>
                      </div>
                    </td>
                    <td>{cls?.name || '—'}</td>
                    <td className="text-center">
                      <span className={`pill ${pillClass(sum.points)}`}>{sum.points ?? '—'}</span>
                    </td>
                    <td className="text-center font-semibold">{sum.average}%</td>
                    <td className="text-right">
                      <button
                        type="button"
                        onClick={() => setViewStudent(st)}
                        className="px-2.5 py-1 rounded text-xs font-semibold border border-[var(--line)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer"
                      >
                        View
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <Modal
        open={Boolean(viewStudent)}
        title={viewStudent ? viewStudent.name : ''}
        onClose={() => setViewStudent(null)}
        maxWidth="max-w-4xl"
      >
        {viewStudent && (
          <div className="space-y-3">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => onPrintCards([viewStudent])}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[var(--navy)] text-white cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                {tr('Print / Save PDF', lang)}
              </button>
            </div>
            <ReportCardSheet
              state={state}
              student={viewStudent}
              term={filters.term}
              year={filters.year}
              examType={filters.examType}
              lang={lang}
            />
          </div>
        )}
      </Modal>
    </div>
  );
}

export function AccountPasswordView({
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
  const teacher = session.role === 'teacher' ? state.data.teachers.find((t) => t.id === session.id) : null;
  const student = session.role === 'student' ? state.data.students.find((s) => s.id === session.id) : null;

  const [username, setUsername] = useState(teacher?.username || student?.credentials.username || '');
  const [curPass, setCurPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [errMsg, setErrMsg] = useState('');

  const teacherAssignments = useMemo(() => {
    if (!teacher) return { classes: [] as string[], subjects: [] as string[] };
    const list = state.data.assignments.filter((a) => a.teacherId === teacher.id);
    const classes = Array.from(
      new Set(list.map((a) => state.data.classes.find((c) => c.id === a.classId)?.name || '').filter(Boolean))
    );
    const subjects = Array.from(
      new Set(list.map((a) => state.data.subjects.find((s) => s.id === a.subjectId)?.name || '').filter(Boolean))
    );
    return { classes, subjects };
  }, [teacher, state]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrMsg('');
    const c = curPass.trim();
    const n = newPass.trim();
    const cf = confirmPass.trim();
    if (!c) {
      setErrMsg('Enter your current password.');
      return;
    }
    if (n && n.length < 6) {
      setErrMsg('New password must be at least 6 characters.');
      return;
    }
    if (n && n !== cf) {
      setErrMsg('New password and confirmation do not match.');
      return;
    }
    try {
      await api.changePassword({
        username: username.trim(),
        currentPassword: c,
        newPassword: n || undefined,
        confirmPassword: cf || undefined,
      });
      const next = await api.getState();
      onState(next);
      setCurPass('');
      setNewPass('');
      setConfirmPass('');
      onToast('Account updated.');
    } catch (err) {
      const m = err instanceof Error ? err.message : 'Update failed.';
      setErrMsg(m);
      onToast(m, 'err');
    }
  }

  const formCard = (
    <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-5 space-y-3 text-sm">
      <h2 className="text-base font-bold">{tr('My account', lang)}</h2>
      {errMsg && <div className="p-2.5 rounded-lg bg-red-500/10 text-red-600 text-xs">{errMsg}</div>}
      <form onSubmit={handleSubmit} className="space-y-3">
        <label className="block">
          <span className="block text-xs font-bold text-[var(--muted)] mb-1">{tr('Username', lang)}</span>
          <input
            required
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
          />
        </label>
        <label className="block">
          <span className="block text-xs font-bold text-[var(--muted)] mb-1">{tr('Current password', lang)}</span>
          <input
            type={showPass ? 'text' : 'password'}
            required
            value={curPass}
            onChange={(e) => setCurPass(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
          />
        </label>
        <label className="block">
          <span className="block text-xs font-bold text-[var(--muted)] mb-1">{tr('New password (optional)', lang)}</span>
          <input
            type={showPass ? 'text' : 'password'}
            value={newPass}
            onChange={(e) => setNewPass(e.target.value)}
            minLength={6}
            className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
          />
        </label>
        <label className="block">
          <span className="block text-xs font-bold text-[var(--muted)] mb-1">{tr('Confirm new password', lang)}</span>
          <input
            type={showPass ? 'text' : 'password'}
            value={confirmPass}
            onChange={(e) => setConfirmPass(e.target.value)}
            minLength={6}
            className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
          />
        </label>
        <label className="flex items-center gap-2 text-xs text-[var(--muted)] cursor-pointer select-none">
          <input type="checkbox" checked={showPass} onChange={(e) => setShowPass(e.target.checked)} />
          {tr('Show password', lang)}
        </label>
        <button
          type="submit"
          className="px-5 py-2.5 rounded-lg bg-[var(--navy)] text-white font-semibold hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] transition cursor-pointer"
        >
          {tr('Update account', lang)}
        </button>
      </form>
    </div>
  );

  if (session.role === 'teacher' && teacher) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {formCard}
        <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-5 space-y-4 text-sm h-fit">
          <h2 className="text-base font-bold">Account information</h2>
          <div className="grid grid-cols-[120px_1fr] gap-y-2.5 text-xs">
            <span className="font-bold text-[var(--muted)]">Full name</span>
            <span className="font-semibold">{teacher.name}</span>
            <span className="font-bold text-[var(--muted)]">Role</span>
            <span>Teacher</span>
            <span className="font-bold text-[var(--muted)]">Main subject</span>
            <span>{teacher.subject || '—'}</span>
            <span className="font-bold text-[var(--muted)]">Classes taught</span>
            <span>{teacherAssignments.classes.length ? teacherAssignments.classes.join(', ') : 'None assigned'}</span>
            <span className="font-bold text-[var(--muted)]">Subjects assigned</span>
            <span>{teacherAssignments.subjects.length ? teacherAssignments.subjects.join(', ') : 'None assigned'}</span>
          </div>
          <div className="sis-callout">
            Passwords never expire — your sign-in remains active until you update it or an administrator issues a reset.
          </div>
        </div>
      </div>
    );
  }

  return <div className="max-w-lg">{formCard}</div>;
}
