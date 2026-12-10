import React, { useEffect, useMemo, useState } from 'react';
import { Bell, Copy, Eye, Printer, Sparkles } from 'lucide-react';
import type { FilterState, Lang, PortalState, ResourceItem, Teacher } from '../types';
import { api } from '../lib/api';
import {
  avg,
  computeSummary,
  downloadFile,
  fmtDate,
  initials,
  readPdfDataUrl,
  round1,
  studentsOfClass,
  TERMS,
  toCSV,
} from '../lib/grading';
import { tr } from '../lib/i18n';
import { ConfirmModal, FilterBar, Modal, StatCard } from './PortalShell';

export function PdfPreviewModal({
  resource,
  onClose,
}: {
  resource: ResourceItem | null;
  onClose: () => void;
}) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!resource?.dataUrl) {
      setBlobUrl(null);
      return;
    }
    let url: string | null = null;
    try {
      const parts = resource.dataUrl.split(',');
      const bstr = atob(parts[1] || '');
      const bytes = new Uint8Array(bstr.length);
      for (let i = 0; i < bstr.length; i++) {
        bytes[i] = bstr.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: 'application/pdf' });
      url = URL.createObjectURL(blob);
      setBlobUrl(url);
    } catch {
      setBlobUrl(null);
    }
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [resource]);

  return (
    <Modal
      open={Boolean(resource)}
      title={resource ? `${resource.title} (${resource.filename})` : ''}
      onClose={onClose}
      maxWidth="max-w-4xl"
    >
      {resource && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted)]">
            <span>
              {resource.type} · {resource.term} {resource.year} · Uploaded {fmtDate(resource.uploadedAt)}
            </span>
            <a
              href={resource.dataUrl}
              download={resource.filename}
              className="px-3 py-1.5 rounded-lg font-semibold bg-[var(--navy)] text-white inline-block"
            >
              Download PDF
            </a>
          </div>
          {blobUrl ? (
            <iframe
              src={blobUrl}
              title={resource.title}
              className="w-full h-[68vh] rounded-lg border border-[var(--line)] bg-slate-100"
            />
          ) : (
            <div className="p-8 text-center text-sm text-[var(--muted)] border border-[var(--line)] rounded-lg">
              Unable to preview this PDF inline. Use the Download PDF button above.
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

function suggestTeacherUsername(fullName: string, existing: string[]): string {
  const parts = String(fullName || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  let base = 'teacher';
  if (parts.length >= 2) {
    base = `${parts[0][0]}.${parts[parts.length - 1]}`;
  } else if (parts.length === 1) {
    base = parts[0];
  }
  const taken = new Set(existing.map((u) => u.toLowerCase()));
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}${n}`)) n++;
  return `${base}${n}`;
}

export function TeachersView({
  state,
  onState,
  onToast,
  lang,
}: {
  state: PortalState;
  onState: (next: PortalState) => void;
  onToast: (text: string, tone?: 'ok' | 'err' | 'info') => void;
  lang: Lang;
}) {
  const [modal, setModal] = useState<Teacher | 'new' | null>(null);
  const [name, setName] = useState('');
  const [subject, setSubject] = useState('');
  const [username, setUsername] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [issued, setIssued] = useState<{ name: string; username: string; password: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Teacher | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkGenerated, setBulkGenerated] = useState<
    Array<{ id: string; name: string; group: string; examNo: string; username: string; password?: string }> | null
  >(null);
  const [regenConfirm, setRegenConfirm] = useState(false);

  function openModal(t: Teacher | 'new') {
    if (t === 'new') {
      setName('');
      setSubject('');
      setUsername('');
      setPhone('');
      setPassword('');
    } else {
      setName(t.name);
      setSubject(t.subject);
      setUsername(t.username);
      setPhone(t.phone);
      setPassword('');
    }
    setShowPass(false);
    setModal(t);
  }

  async function saveTeacher(e: React.FormEvent) {
    e.preventDefault();
    try {
      if (modal === 'new') {
        const res = await api.addTeacher({
          name,
          subject,
          username,
          phone,
          password: password.trim() || undefined,
        });
        onState(res.state);
        setModal(null);
        setIssued(res.issuedCredential);
        onToast(`${res.issuedCredential.name} added.`);
      } else if (modal) {
        const next = await api.updateTeacher(modal.id, {
          name,
          subject,
          username,
          phone,
          password: password.trim() || undefined,
        });
        onState(next);
        setModal(null);
        onToast('Teacher updated.');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not save teacher.', 'err');
    }
  }

  async function handleGenerateTeacherUsernames(regenerateAll = false) {
    setBulkBusy(true);
    try {
      const res = await api.generateAllLogins('teacher', regenerateAll);
      onState(res.state);
      setBulkGenerated(res.generated);
      onToast(
        regenerateAll
          ? `Regenerated permanent usernames for all ${res.generated.length} teachers.`
          : `Synced permanent usernames for all ${res.generated.length} teachers.`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not generate teacher usernames.', 'err');
    } finally {
      setBulkBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="sis-callout">
        Manage teaching staff profiles and login usernames here. All teacher usernames and passwords are saved permanently across all logged-on devices even after sign-out. To assign teachers to classes and subjects, open{' '}
        <strong>Classes &amp; subjects &rarr; Subject teachers</strong>.
      </div>

      <div className="flex flex-wrap justify-end gap-2">
        <button
          type="button"
          disabled={bulkBusy}
          onClick={() => handleGenerateTeacherUsernames(false)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-bold bg-[#f59a23] text-slate-950 hover:bg-[#ffb042] transition cursor-pointer disabled:opacity-60"
        >
          <Sparkles className="w-4 h-4" />
          <span>{bulkBusy ? 'Generating...' : 'Generate teacher usernames'}</span>
        </button>
        <button
          type="button"
          onClick={() => openModal('new')}
          className="px-4 py-2 rounded-lg text-sm font-semibold bg-[var(--navy)] text-white hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer"
        >
          + {tr('Add teacher', lang)}
        </button>
      </div>

      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl overflow-x-auto">
        <table className="sis-tbl">
          <thead>
            <tr>
              <th className="text-left">Name</th>
              <th className="text-left">Main subject</th>
              <th className="text-left">Assigned classes</th>
              <th className="text-left">Username</th>
              <th className="text-left">Phone</th>
              <th className="text-left">Status</th>
              <th className="text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {state.data.teachers.map((t) => {
              const myAssignments = state.data.assignments.filter((a) => a.teacherId === t.id);
              const classNames = Array.from(
                new Set(
                  myAssignments
                    .map((a) => state.data.classes.find((c) => c.id === a.classId)?.name || '')
                    .filter(Boolean)
                )
              );
              const classTeacherFor = state.data.classes
                .filter((c) => c.teacherId === t.id)
                .map((c) => c.name);
              return (
                <tr key={t.id}>
                  <td>
                    <div className="flex items-center gap-2.5">
                      {t.photo ? (
                        <img
                          src={t.photo}
                          alt={t.name}
                          className="w-8 h-8 rounded-full object-cover border border-[var(--line)] shrink-0"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded-full bg-[var(--navy)] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                          {initials(t.name)}
                        </div>
                      )}
                      <div>
                        <div className="font-semibold">{t.name}</div>
                        {classTeacherFor.length > 0 && (
                          <div className="text-[11px] text-[var(--muted)]">
                            Class teacher: {classTeacherFor.join(', ')}
                          </div>
                        )}
                      </div>
                    </div>
                  </td>
                  <td>{t.subject || '—'}</td>
                  <td className="text-xs">
                    {classNames.length > 0 ? (
                      <span>{classNames.join(', ')} ({myAssignments.length} slots)</span>
                    ) : (
                      <span className="text-[var(--muted)]">Unassigned</span>
                    )}
                  </td>
                  <td className="font-mono text-xs">{t.username}</td>
                  <td className="text-xs">{t.phone || '—'}</td>
                  <td>
                    <span
                      className={`text-xs font-bold px-2 py-0.5 rounded capitalize ${
                        t.status === 'suspended'
                          ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                          : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {t.status}
                    </span>
                  </td>
                  <td className="text-right space-x-1 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => openModal(t)}
                      className="px-2.5 py-1 rounded text-xs font-semibold border border-[var(--line)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer"
                    >
                      {tr('Edit', lang)}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(t)}
                      className="px-2.5 py-1 rounded text-xs font-semibold border border-red-300 text-red-600 hover:bg-red-600 hover:text-white cursor-pointer"
                    >
                      {tr('Delete', lang)}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <Modal
        open={Boolean(modal)}
        title={modal === 'new' ? tr('Add teacher', lang) : `Edit ${name}`}
        onClose={() => setModal(null)}
      >
        <form onSubmit={saveTeacher} className="space-y-3 text-sm">
          <label className="block">
            <span className="block text-xs font-bold text-[var(--muted)] mb-1">Full name</span>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
            />
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">Subject specialty</span>
              <input
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
              />
            </label>
            <label className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">Phone</span>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
              />
            </label>
          </div>
          <div className="block">
            <span className="block text-xs font-bold text-[var(--muted)] mb-1">Username</span>
            <div className="flex gap-2">
              <input
                required={modal !== 'new'}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Auto from name if blank"
                className="flex-1 px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)] font-mono text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  const otherUsernames = state.data.teachers
                    .filter((t) => modal === 'new' || !modal || t.id !== modal.id)
                    .map((t) => t.username);
                  setUsername(suggestTeacherUsername(name, otherUsernames));
                }}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)] text-xs font-bold hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Auto
              </button>
            </div>
          </div>
          <label className="block">
            <span className="block text-xs font-bold text-[var(--muted)] mb-1">
              {modal === 'new' ? 'Password (optional — auto-generated if blank)' : 'New password (optional)'}
            </span>
            <input
              type={showPass ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={6}
              placeholder="At least 6 characters"
              className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
            />
          </label>
          <label className="flex items-center gap-2 text-xs text-[var(--muted)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showPass}
              onChange={(e) => setShowPass(e.target.checked)}
            />
            {tr('Show password', lang)}
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModal(null)}
              className="px-4 py-2 rounded-lg border border-[var(--line)] font-semibold cursor-pointer"
            >
              {tr('Cancel', lang)}
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[var(--navy)] text-white font-semibold cursor-pointer"
            >
              {tr('Save', lang)}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(issued)}
        title="Teacher login credentials issued"
        onClose={() => setIssued(null)}
        maxWidth="max-w-md"
      >
        {issued && (
          <div className="space-y-3 text-sm">
            <p className="text-xs text-[var(--muted)]">
              Save or share this generated password now. It never expires, and is stored hashed on the server so it cannot be viewed again after closing this window.
            </p>
            <div className="p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] space-y-1 font-mono text-xs">
              <div>Teacher: <b>{issued.name}</b></div>
              <div>Username: <b>{issued.username}</b></div>
              <div>Password: <b>{issued.password}</b></div>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setIssued(null)}
                className="px-4 py-2 rounded-lg bg-[var(--navy)] text-white text-xs font-semibold cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(bulkGenerated)}
        title="Teacher Usernames (Permanent Across Devices)"
        onClose={() => setBulkGenerated(null)}
        maxWidth="max-w-2xl"
      >
        {bulkGenerated && (
          <div className="space-y-3 text-sm">
            <p className="text-xs text-[var(--muted)]">
              Existing active teacher usernames remain intact and all credentials stay saved permanently across every logged-on device even after sign-out. Any newly issued initial passwords appear below.
            </p>
            <div className="max-h-80 overflow-y-auto border border-[var(--line)] rounded-lg">
              <table className="w-full text-xs">
                <thead className="bg-[var(--surface-2)] border-b border-[var(--line)] text-left">
                  <tr>
                    <th className="p-2">Teacher</th>
                    <th className="p-2">Subject</th>
                    <th className="p-2">Permanent Username</th>
                    <th className="p-2">Password</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {bulkGenerated.map((g) => (
                    <tr key={g.id}>
                      <td className="p-2 font-semibold">{g.name}</td>
                      <td className="p-2 text-[var(--muted)]">{g.group}</td>
                      <td className="p-2 font-mono font-bold text-emerald-600 dark:text-emerald-400">{g.username}</td>
                      <td className="p-2 font-mono">
                        {g.password ? (
                          <span className="font-bold text-amber-700 dark:text-amber-300">{g.password}</span>
                        ) : (
                          <span className="text-[var(--muted)]">Permanent password saved</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => setRegenConfirm(true)}
                className="px-3 py-2 rounded-lg border border-amber-500/40 text-xs font-semibold text-amber-800 dark:text-amber-200 hover:bg-amber-500/15 cursor-pointer"
              >
                Regenerate all from names
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const csv = toCSV([
                      ['Teacher', 'Subject', 'Permanent Username', 'New Initial Password'],
                      ...bulkGenerated.map((g) => [g.name, g.group, g.username, g.password || '(Existing saved)']),
                    ]);
                    downloadFile('teacher-usernames.csv', csv, 'text/csv;charset=utf-8');
                  }}
                  className="px-3 py-2 rounded-lg border border-[var(--line)] text-xs font-semibold cursor-pointer"
                >
                  Download CSV
                </button>
                <button
                  type="button"
                  onClick={() => setBulkGenerated(null)}
                  className="px-4 py-2 rounded-lg bg-[var(--navy)] text-white text-xs font-semibold cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmModal
        open={regenConfirm}
        title="Regenerate all teacher usernames"
        message="This will update teacher usernames from their full names (e.g. j.banda). Their existing saved passwords will remain unchanged."
        confirmLabel="Regenerate usernames"
        onCancel={() => setRegenConfirm(false)}
        onConfirm={() => {
          setRegenConfirm(false);
          handleGenerateTeacherUsernames(true);
        }}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete teacher"
        message={`Remove ${deleteTarget?.name} from this school?`}
        confirmLabel="Delete"
        danger
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            const next = await api.deleteTeacher(deleteTarget.id);
            onState(next);
            onToast('Teacher removed.');
          } catch (err) {
            onToast(err instanceof Error ? err.message : 'Delete failed.', 'err');
          } finally {
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}

export function TeacherPerformanceView({
  state,
  filters,
  onChangeFilters,
  onState,
  onToast,
  lang,
}: {
  state: PortalState;
  filters: FilterState;
  onChangeFilters: (next: FilterState) => void;
  onState?: (next: PortalState) => void;
  onToast?: (text: string, tone?: 'ok' | 'err' | 'info') => void;
  lang: Lang;
}) {
  const [sendingReminders, setSendingReminders] = useState(false);

  const rows = useMemo(() => {
    return state.data.teachers
      .map((t) => {
        const assigned = state.data.assignments.filter((a) => a.teacherId === t.id);
        const subjectNames = Array.from(
          new Set(
            assigned
              .map((a) => state.data.subjects.find((s) => s.id === a.subjectId)?.name || '')
              .filter(Boolean)
          )
        );
        const scores: number[] = [];
        let passes = 0;
        let expectedCount = 0;
        assigned.forEach((a) => {
          const clsStudents = studentsOfClass(state, a.classId);
          expectedCount += clsStudents.length;
          clsStudents.forEach((st) => {
            const sum = computeSummary(state, st, filters, lang);
            const row = sum.rows.find((r) => r.subjectId === a.subjectId);
            if (row) {
              scores.push(row.score);
              if (row.passed) passes++;
            }
          });
        });
        const isPending = expectedCount > 0 && scores.length < expectedCount;
        return {
          teacher: t,
          subjects: subjectNames.length ? subjectNames.join(', ') : t.subject || '—',
          classesCount: assigned.length,
          entries: scores.length,
          expectedCount,
          isPending,
          passRate: scores.length ? Math.round((passes / scores.length) * 100) : 0,
          mean: scores.length ? round1(avg(scores)) : 0,
          high: scores.length ? Math.max(...scores) : null,
          low: scores.length ? Math.min(...scores) : null,
        };
      })
      .sort((a, b) => b.mean - a.mean || b.passRate - a.passRate);
  }, [state, filters, lang]);

  const assessed = rows.filter((r) => r.entries > 0);
  const pendingTeachers = rows.filter((r) => r.isPending && r.teacher.status !== 'suspended');
  const bestAvgRow = assessed[0] || null;
  const bestPassRow = [...assessed].sort((a, b) => b.passRate - a.passRate)[0] || null;
  const needSupport = assessed.filter((r) => r.passRate < 50);

  async function quickRemindAll() {
    setSendingReminders(true);
    try {
      const res = await api.sendTeacherReminder({
        term: filters.term,
        year: filters.year,
        examType: filters.examType,
      });
      if (onState) onState(res.state);
      onToast?.(`Sent in-portal marks reminders to ${res.createdCount} teacher(s).`, 'ok');
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : 'Could not send reminders.', 'err');
    } finally {
      setSendingReminders(false);
    }
  }

  async function remindSingle(teacherId: string, teacherName: string) {
    setSendingReminders(true);
    try {
      const res = await api.sendTeacherReminder({
        teacherId,
        term: filters.term,
        year: filters.year,
        examType: filters.examType,
      });
      if (onState) onState(res.state);
      onToast?.(`Sent in-portal marks reminder to ${teacherName}.`, 'ok');
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : 'Could not send reminder.', 'err');
    } finally {
      setSendingReminders(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex-1 min-w-[260px]">
          <FilterBar state={state} filters={filters} onChange={onChangeFilters} showClass={false} lang={lang} />
        </div>
        <div className="flex items-center gap-2 mb-4 no-print">
          <button
            type="button"
            disabled={sendingReminders || pendingTeachers.length === 0}
            onClick={quickRemindAll}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-black bg-gradient-to-r from-amber-600 to-orange-600 text-white hover:from-amber-700 hover:to-orange-700 shadow-xs cursor-pointer disabled:opacity-50"
            title="Send notification reminder to all teachers who haven't entered exam marks"
          >
            <Bell className="w-3.5 h-3.5" />
            {sendingReminders ? 'Reminding...' : `Remind Teachers (${pendingTeachers.length} Missing)`}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-2)] transition cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            {tr('Print', lang)}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <StatCard
          label="Teachers assessed"
          value={assessed.length}
          sub={`${rows.length} total staff`}
          variant={1}
        />
        <StatCard
          label="Best average"
          value={bestAvgRow ? `${bestAvgRow.mean}%` : '—'}
          sub={bestAvgRow ? bestAvgRow.teacher.name : 'No marks entered'}
          variant={2}
        />
        <StatCard
          label="Best pass rate"
          value={bestPassRow ? `${bestPassRow.passRate}%` : '—'}
          sub={bestPassRow ? bestPassRow.teacher.name : 'No marks entered'}
          variant={3}
        />
        <StatCard
          label="Need support"
          value={needSupport.length}
          sub="Pass rate below 50%"
          variant={5}
        />
      </div>

      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl overflow-x-auto">
        <table className="sis-tbl">
          <thead>
            <tr>
              <th className="text-left">Teacher</th>
              <th className="text-left">Subjects</th>
              <th className="text-center">Classes</th>
              <th className="text-center">Marked</th>
              <th className="text-center">{tr('Average', lang)}</th>
              <th className="text-center">High</th>
              <th className="text-center">Low</th>
              <th className="text-center">{tr('Pass rate', lang)}</th>
              <th className="text-right no-print">Action</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.teacher.id}>
                <td className="font-semibold">{r.teacher.name}</td>
                <td className="text-xs text-[var(--muted)] max-w-[240px]">{r.subjects}</td>
                <td className="text-center">{r.classesCount}</td>
                <td className="text-center">
                  <span className={r.isPending ? 'text-amber-600 font-bold' : undefined}>
                    {r.entries}{r.expectedCount > 0 ? ` / ${r.expectedCount}` : ''}
                  </span>
                </td>
                <td className="text-center font-bold">{r.entries ? `${r.mean}%` : '—'}</td>
                <td className="text-center text-xs">{r.high != null ? `${r.high}%` : '—'}</td>
                <td className="text-center text-xs">{r.low != null ? `${r.low}%` : '—'}</td>
                <td className="text-center">
                  {r.entries ? (
                    <span
                      className={`text-xs font-bold px-2 py-0.5 rounded ${
                        r.passRate >= 70
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : r.passRate >= 50
                            ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            : 'bg-red-500/15 text-red-700 dark:text-red-300'
                      }`}
                    >
                      {r.passRate}%
                    </span>
                  ) : (
                    '—'
                  )}
                </td>
                <td className="text-right no-print">
                  {r.isPending && r.teacher.status !== 'suspended' ? (
                    <button
                      type="button"
                      disabled={sendingReminders}
                      onClick={() => remindSingle(r.teacher.id, r.teacher.name)}
                      className="px-2.5 py-1 rounded text-xs font-extrabold bg-amber-500/15 text-amber-800 dark:text-amber-300 hover:bg-amber-500/25 cursor-pointer disabled:opacity-50"
                    >
                      Remind
                    </button>
                  ) : (
                    <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">
                      Complete
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-4 space-y-3">
        <h3 className="text-sm font-bold">Intervention list (pass rate below 50%)</h3>
        {needSupport.length === 0 ? (
          <div className="sis-callout ok">
            All assessed teachers are currently at 50% pass rate or higher for this examination period.
          </div>
        ) : (
          <div className="space-y-2">
            {needSupport.map((r) => (
              <div
                key={r.teacher.id}
                className="sis-callout warn flex flex-wrap items-center justify-between gap-2"
              >
                <div>
                  <strong>{r.teacher.name}</strong> · {r.subjects}
                </div>
                <div className="font-bold">
                  Pass rate: {r.passRate}% · Average: {r.mean}% ({r.entries} marks)
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function LoginsView({
  kind,
  state,
  onState,
  onToast,
}: {
  kind: 'student' | 'teacher';
  state: PortalState;
  onState: (next: PortalState) => void;
  onToast: (text: string, tone?: 'ok' | 'err' | 'info') => void;
}) {
  const [search, setSearch] = useState('');
  const [resetResult, setResetResult] = useState<{ name: string; username: string; password: string } | null>(null);
  const [resetConfirm, setResetConfirm] = useState<{ id: string; name: string } | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkGenerated, setBulkGenerated] = useState<
    Array<{ id: string; name: string; group: string; examNo: string; username: string; password?: string }> | null
  >(null);
  const [bulkRegenConfirm, setBulkRegenConfirm] = useState(false);

  const items = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (kind === 'student') {
      return state.data.students
        .filter((s) => s.status !== 'archived')
        .filter(
          (s) =>
            !q ||
            s.name.toLowerCase().includes(q) ||
            s.credentials.username.toLowerCase().includes(q) ||
            String(s.examNo || '').toLowerCase().includes(q)
        )
        .map((s) => ({
          id: s.id,
          name: s.name,
          subtitle: state.data.classes.find((c) => c.id === s.classId)?.name || '—',
          examNo: s.examNo || s.credentials.username,
          username: s.credentials.username || s.examNo,
          active: s.credentials.active !== false,
        }));
    }
    return state.data.teachers
      .filter((t) => !q || t.name.toLowerCase().includes(q) || t.username.toLowerCase().includes(q))
      .map((t) => ({
        id: t.id,
        name: t.name,
        subtitle: t.subject || 'Teacher',
        examNo: t.username,
        username: t.username,
        active: t.status !== 'suspended',
      }));
  }, [kind, state, search]);

  async function handleGenerateAllAtOnce(regenerateAll = false) {
    setBulkBusy(true);
    try {
      const res = await api.generateAllLogins(kind, regenerateAll);
      onState(res.state);
      setBulkGenerated(res.generated);
      onToast(
        kind === 'student'
          ? `Generated unique exam/login numbers for all ${res.generated.length} students.`
          : `Synced permanent usernames for all ${res.generated.length} teachers.`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Bulk generation failed.', 'err');
    } finally {
      setBulkBusy(false);
    }
  }

  async function copyUsername(u: string) {
    try {
      await navigator.clipboard.writeText(u);
      onToast(`Copied "${u}".`);
    } catch {
      onToast('Clipboard unavailable in this browser.', 'info');
    }
  }

  return (
    <div className="space-y-4">
      {kind === 'student' ? (
        <div className="sis-callout">
          Students sign in on the portal using <strong>only their Unique Exam / Login Number</strong> shown below (e.g.{' '}
          <span className="font-mono font-bold">1001C</span>). All login numbers are saved permanently across all devices even after sign-out.
        </div>
      ) : (
        <div className="sis-callout">
          Teacher login usernames and passwords remain saved <strong>permanently across all logged-on devices</strong> even after sign-out. Click{' '}
          <strong>Generate all usernames at once</strong> to issue any missing usernames while keeping existing teacher usernames intact.
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 bg-[var(--surface)] border border-[var(--line)] rounded-xl p-3">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={kind === 'student' ? 'Search name or unique exam number...' : 'Search name or username...'}
          className="px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)] text-sm w-64"
        />
        <div className="flex flex-wrap gap-2 no-print">
          <button
            type="button"
            disabled={bulkBusy}
            onClick={() => handleGenerateAllAtOnce(false)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold bg-[#f59a23] text-slate-950 hover:opacity-90 cursor-pointer disabled:opacity-60"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{bulkBusy ? 'Generating...' : 'Generate all usernames at once'}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-[var(--line)] bg-[var(--surface-2)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Print
          </button>
          <button
            type="button"
            onClick={() => {
              const csv = toCSV([
                ['Name', 'Group', kind === 'student' ? 'Unique Exam / Login No.' : 'Username', 'Status'],
                ...items.map((i) => [i.name, i.subtitle, i.username, i.active ? 'Active' : 'Disabled']),
              ]);
              downloadFile(`${kind}-usernames.csv`, csv, 'text/csv;charset=utf-8');
            }}
            className="px-3 py-2 rounded-lg text-xs font-semibold border border-[var(--line)] bg-[var(--surface-2)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer"
          >
            Export usernames CSV
          </button>
        </div>
      </div>

      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl overflow-x-auto">
        <table className="sis-tbl">
          <thead>
            <tr>
              <th className="text-left">Name</th>
              <th className="text-left">{kind === 'student' ? 'Class' : 'Subject'}</th>
              <th className="text-left">{kind === 'student' ? 'Unique Login / Exam No.' : 'Username'}</th>
              <th className="text-left">{kind === 'student' ? 'Login Method' : 'Password status'}</th>
              <th className="text-left">Access</th>
              <th className="text-right no-print">Actions</th>
            </tr>
          </thead>
          <tbody>
            {items.map((it) => (
              <tr key={it.id}>
                <td className="font-semibold">{it.name}</td>
                <td>{it.subtitle}</td>
                <td>
                  <div className="inline-flex items-center gap-1.5 font-mono text-xs font-bold">
                    <span>{it.username}</span>
                    <button
                      type="button"
                      onClick={() => copyUsername(it.username)}
                      title="Copy login number"
                      className="p-1 rounded border border-[var(--line)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer no-print"
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                  </div>
                </td>
                <td className="text-xs text-[var(--muted)]">
                  {kind === 'student' ? 'Unique Exam Number only' : 'Encrypted (use Reset to issue new)'}
                </td>
                <td>
                  <span
                    className={`text-xs font-bold px-2 py-0.5 rounded ${
                      it.active
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-red-500/15 text-red-700 dark:text-red-300'
                    }`}
                  >
                    {it.active ? 'Active' : 'Disabled'}
                  </span>
                </td>
                <td className="text-right space-x-1 whitespace-nowrap no-print">
                  {kind === 'teacher' && (
                    <button
                      type="button"
                      onClick={() => setResetConfirm({ id: it.id, name: it.name })}
                      className="px-2.5 py-1 rounded text-xs font-semibold bg-[var(--navy)] text-white hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer"
                    >
                      Reset password
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const next =
                          kind === 'student'
                            ? await api.toggleStudentActive(it.id)
                            : await api.toggleTeacherStatus(it.id);
                        onState(next);
                        onToast('Access updated.');
                      } catch (err) {
                        onToast(err instanceof Error ? err.message : 'Update failed.', 'err');
                      }
                    }}
                    className="px-2.5 py-1 rounded text-xs font-semibold border border-[var(--line)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer"
                  >
                    {it.active ? 'Disable' : 'Enable'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal
        open={Boolean(bulkGenerated)}
        title={kind === 'student' ? 'Generated Student Login Numbers' : 'Teacher Usernames (Permanent Across Devices)'}
        onClose={() => setBulkGenerated(null)}
        maxWidth="max-w-2xl"
      >
        {bulkGenerated && (
          <div className="space-y-3 text-sm">
            <p className="text-xs text-[var(--muted)]">
              {kind === 'student'
                ? 'All active students now have a unique login / exam number ready. Students enter ONLY this number on the login screen to access their results.'
                : 'Teacher usernames and passwords are saved permanently on the server across all logged-on devices even after sign-out.'}
            </p>
            <div className="max-h-80 overflow-y-auto border border-[var(--line)] rounded-lg">
              <table className="w-full text-xs">
                <thead className="bg-[var(--surface-2)] border-b border-[var(--line)] text-left">
                  <tr>
                    <th className="p-2">Name</th>
                    <th className="p-2">{kind === 'student' ? 'Class' : 'Subject'}</th>
                    <th className="p-2">{kind === 'student' ? 'Unique Login / Exam No.' : 'Username'}</th>
                    {kind === 'teacher' && <th className="p-2">Password</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {bulkGenerated.map((g) => (
                    <tr key={g.id}>
                      <td className="p-2 font-semibold">{g.name}</td>
                      <td className="p-2 text-[var(--muted)]">{g.group}</td>
                      <td className="p-2 font-mono font-bold text-emerald-600 dark:text-emerald-400">{g.username}</td>
                      {kind === 'teacher' && (
                        <td className="p-2 font-mono">
                          {g.password ? (
                            <span className="font-bold text-amber-700 dark:text-amber-300">{g.password}</span>
                          ) : (
                            <span className="text-[var(--muted)]">Permanent password saved</span>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              {kind === 'teacher' ? (
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => setBulkRegenConfirm(true)}
                  className="px-3 py-2 rounded-lg border border-amber-500/40 text-xs font-semibold text-amber-800 dark:text-amber-200 hover:bg-amber-500/15 cursor-pointer"
                >
                  Regenerate all from names
                </button>
              ) : (
                <span />
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const csv = toCSV([
                      kind === 'teacher'
                        ? ['Name', 'Subject', 'Permanent Username', 'New Initial Password']
                        : ['Name', 'Class', 'Unique Login / Exam No.'],
                      ...bulkGenerated.map((g) =>
                        kind === 'teacher'
                          ? [g.name, g.group, g.username, g.password || '(Existing saved)']
                          : [g.name, g.group, g.username]
                      ),
                    ]);
                    downloadFile(`${kind}-generated-logins.csv`, csv, 'text/csv;charset=utf-8');
                  }}
                  className="px-3 py-2 rounded-lg border border-[var(--line)] text-xs font-semibold cursor-pointer"
                >
                  Download CSV
                </button>
                <button
                  type="button"
                  onClick={() => setBulkGenerated(null)}
                  className="px-4 py-2 rounded-lg bg-[var(--navy)] text-white text-xs font-semibold cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmModal
        open={bulkRegenConfirm}
        title="Regenerate all teacher usernames"
        message="This will update teacher usernames from their full names (e.g. j.banda). Their existing saved passwords will remain unchanged."
        confirmLabel="Regenerate usernames"
        onCancel={() => setBulkRegenConfirm(false)}
        onConfirm={() => {
          setBulkRegenConfirm(false);
          handleGenerateAllAtOnce(true);
        }}
      />

      <ConfirmModal
        open={Boolean(resetConfirm)}
        title="Reset account password"
        message={`Generate a new one-time password for ${resetConfirm?.name}? Their previous password will stop working immediately.`}
        confirmLabel="Issue new password"
        onCancel={() => setResetConfirm(null)}
        onConfirm={async () => {
          if (!resetConfirm) return;
          try {
            const res =
              kind === 'student'
                ? await api.resetStudentPassword(resetConfirm.id)
                : await api.resetTeacherPassword(resetConfirm.id);
            onState(res.state);
            setResetResult({ name: resetConfirm.name, username: res.username, password: res.password });
            onToast(`Issued new password for ${resetConfirm.name}.`);
          } catch (err) {
            onToast(err instanceof Error ? err.message : 'Reset failed.', 'err');
          } finally {
            setResetConfirm(null);
          }
        }}
      />

      <Modal
        open={Boolean(resetResult)}
        title="New password issued"
        onClose={() => setResetResult(null)}
        maxWidth="max-w-md"
      >
        {resetResult && (
          <div className="space-y-3 text-sm">
            <p className="text-xs text-[var(--muted)]">
              Copy and share this password now. It never expires, and will not be shown again once closed.
            </p>
            <div className="p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] space-y-1 font-mono text-xs">
              <div>Account: <b>{resetResult.name}</b></div>
              <div>Username: <b>{resetResult.username}</b></div>
              <div>Password: <b>{resetResult.password}</b></div>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setResetResult(null)}
                className="px-4 py-2 rounded-lg bg-[var(--navy)] text-white text-xs font-semibold cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export function ResourcesView({
  state,
  onState,
  onToast,
}: {
  state: PortalState;
  onState: (next: PortalState) => void;
  onToast: (text: string, tone?: 'ok' | 'err' | 'info') => void;
}) {
  const [title, setTitle] = useState('');
  const [type, setType] = useState('Past Paper');
  const [subjectId, setSubjectId] = useState(state.data.subjects[0]?.id || '');
  const [classId, setClassId] = useState(state.data.classes[0]?.id || '');
  const effectiveSubjectId =
    subjectId === '' || state.data.subjects.some((s) => s.id === subjectId)
      ? subjectId
      : state.data.subjects[0]?.id || '';
  const effectiveClassId =
    classId === '' || state.data.classes.some((c) => c.id === classId)
      ? classId
      : state.data.classes[0]?.id || '';
  const [year, setYear] = useState(state.school.settings.academicYear);
  const [term, setTerm] = useState(state.school.settings.term);
  const [fileData, setFileData] = useState<{ filename: string; size: number; dataUrl: string } | null>(null);
  const [previewResource, setPreviewResource] = useState<ResourceItem | null>(null);

  async function submitResource(e: React.FormEvent) {
    e.preventDefault();
    if (!fileData) {
      onToast('Choose a PDF file first.', 'err');
      return;
    }
    try {
      const next = await api.addResource({
        title,
        type,
        subjectId: effectiveSubjectId,
        classId: effectiveClassId,
        year,
        term,
        ...fileData,
      });
      onState(next);
      setTitle('');
      setFileData(null);
      onToast('Resource uploaded.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Upload failed.', 'err');
    }
  }

  return (
    <div className="space-y-4">
      <div className="sis-callout">
        Upload PDF study notes, MSCE/JCE past papers, marking schemes, or circulars (max <strong>1.5 MB</strong> per PDF). Uploaded documents are available in the Student &amp; Parent portal.
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <form onSubmit={submitResource} className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-4 space-y-3 text-sm">
          <h2 className="font-bold">Upload PDF resource</h2>
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Document title"
            className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
          />
          <select
            value={type}
            onChange={(e) => setType(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
          >
            <option value="Past Paper">Past Paper</option>
            <option value="Revision Notes">Revision Notes</option>
            <option value="Marking Scheme">Marking Scheme</option>
            <option value="Circular">School Circular</option>
          </select>
          <select
            value={effectiveSubjectId}
            onChange={(e) => setSubjectId(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
          >
            <option value="">General (all subjects)</option>
            {state.data.subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <select
            value={effectiveClassId}
            onChange={(e) => setClassId(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
          >
            <option value="">All classes</option>
            {state.data.classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <div className="grid grid-cols-2 gap-2">
            <input
              value={year}
              onChange={(e) => setYear(e.target.value)}
              placeholder="Academic year"
              className="px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
              aria-label="Year"
            />
            <select
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              className="px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
              aria-label="Term"
            >
              {TERMS.map((tm) => (
                <option key={tm} value={tm}>
                  {tm}
                </option>
              ))}
            </select>
          </div>
          <label className="block px-3 py-2 rounded-lg border border-dashed border-[var(--line)] bg-[var(--surface-2)] text-xs cursor-pointer">
            {fileData ? `${fileData.filename} (${Math.round(fileData.size / 1024)} KB)` : 'Choose PDF (max 1.5 MB)'}
            <input
              type="file"
              accept="application/pdf"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                try {
                  const dataUrl = await readPdfDataUrl(f);
                  setFileData({ filename: f.name, size: f.size, dataUrl });
                } catch (err) {
                  onToast(err instanceof Error ? err.message : 'Invalid PDF.', 'err');
                }
              }}
            />
          </label>
          <button
            type="submit"
            className="w-full py-2.5 rounded-lg bg-[var(--navy)] text-white font-semibold hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] transition cursor-pointer"
          >
            Upload resource
          </button>
        </form>

        <div className="lg:col-span-2 bg-[var(--surface)] border border-[var(--line)] rounded-xl overflow-x-auto">
          <table className="sis-tbl">
            <thead>
              <tr>
                <th className="text-left">Title</th>
                <th className="text-left">Subject &amp; class</th>
                <th className="text-left">Type / Term</th>
                <th className="text-left">Uploaded</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {state.data.resources.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-[var(--muted)]">
                    No resources uploaded yet.
                  </td>
                </tr>
              ) : (
                state.data.resources.map((r) => {
                  const subName = state.data.subjects.find((s) => s.id === r.subjectId)?.name || 'General';
                  const clsName = state.data.classes.find((c) => c.id === r.classId)?.name || 'All';
                  return (
                    <tr key={r.id}>
                      <td className="font-semibold">{r.title}</td>
                      <td className="text-xs">
                        {subName} · {clsName}
                      </td>
                      <td className="text-xs">
                        {r.type} · {r.term} {r.year}
                      </td>
                      <td className="text-xs text-[var(--muted)]">{fmtDate(r.uploadedAt)}</td>
                      <td className="text-right space-x-1 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setPreviewResource(r)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold border border-[var(--line)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer"
                        >
                          <Eye className="w-3 h-3" />
                          Open
                        </button>
                        <a
                          href={r.dataUrl}
                          download={r.filename}
                          className="px-2.5 py-1 rounded text-xs font-semibold border border-[var(--line)] inline-block hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)]"
                        >
                          Download
                        </a>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const next = await api.deleteResource(r.id);
                              onState(next);
                              onToast('Resource deleted.');
                            } catch (err) {
                              onToast(err instanceof Error ? err.message : 'Delete failed.', 'err');
                            }
                          }}
                          className="px-2.5 py-1 rounded text-xs font-semibold border border-red-300 text-red-600 hover:bg-red-600 hover:text-white cursor-pointer"
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <PdfPreviewModal resource={previewResource} onClose={() => setPreviewResource(null)} />
    </div>
  );
}
