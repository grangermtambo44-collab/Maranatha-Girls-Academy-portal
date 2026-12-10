import React, { useEffect, useMemo, useState } from 'react';
import { Archive, Check, Copy, Download, ExternalLink, FileSpreadsheet, FileText, FolderDown, Mail, MessageSquare, Printer, RefreshCw, Save, Send, Sparkles, Table, Upload } from 'lucide-react';
import type { FilterState, GradeBand, Lang, PortalState, ResultDispatchRecord, SchoolClass, Student, Subject } from '../types';
import { api } from '../lib/api';
import {
  avg,
  bandFor,
  buildStudentWhatsAppMessage,
  classTeacherRemark,
  computeRanking,
  computeSummary,
  DEFAULT_GRADING,
  downloadFile,
  fmtDateTime,
  formatWhatsAppPhone,
  HEAD_REMARKS,
  headRemark,
  initials,
  parseStudentsText,
  parseTable,
  pillClass,
  readImageFile,
  round1,
  scaleError,
  studentsOfClass,
  subjectScale,
  subjectTeacher,
  toCSV,
} from '../lib/grading';
import { tr } from '../lib/i18n';
import { ConfirmModal, FilterBar, Modal } from './PortalShell';
import { ReportCardSheet } from './ReportCard';
import {
  buildMultiReportCardsPdfArrayBuffer,
  buildReportCardPdfArrayBuffer,
  combinedReportCardsPdfFileName,
  reportCardPdfFileName,
  shareOrDownloadPdfForWhatsApp,
  triggerPdfDownload,
} from '../lib/reportCardPdf';
import { createZipBlob } from '../lib/zipExport';
import {
  BROADSHEET_COLUMNS,
  parseBroadsheetText,
  resolveBroadsheetColumns,
} from '../lib/broadsheet';

const TEACHER_SUGGESTIONS: string[] = [
  'Congratulations! Let the sky be the limit!',
  'Excellent performance! Keep working hard and aim even higher!',
  'Good effort. Continue improving to achieve even better results!',
  'Consistent focus in class is paying off well. Keep it up.',
  'Fair performance. More dedication and consistent effort are needed.',
  'Needs to take studies more seriously and improve commitment.',
  'Below expectations. Significant improvement is required.',
  'Regular revision and seeking help early will improve next term results.',
];

export function StudentsView({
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
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('all');
  const [showArchived, setShowArchived] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [formModal, setFormModal] = useState<{ mode: 'add' | 'edit'; student?: Student } | null>(null);
  const [viewStudent, setViewStudent] = useState<Student | null>(null);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [issuedList, setIssuedList] = useState<Array<{ name: string; username: string; password: string }>>([]);
  const [deleteTarget, setDeleteTarget] = useState<Student | null>(null);
  const [bulkConfirm, setBulkConfirm] = useState(false);

  // Student form fields
  const [name, setName] = useState('');
  const [classId, setClassId] = useState(state.data.classes[0]?.id || '');
  const effectiveFormClassId = state.data.classes.some((c) => c.id === classId)
    ? classId
    : state.data.classes[0]?.id || '';
  const [admNo, setAdmNo] = useState('');
  const [examNo, setExamNo] = useState('');
  const [gender, setGender] = useState('F');
  const [dob, setDob] = useState('');
  const [parentName, setParentName] = useState('');
  const [parentPhone, setParentPhone] = useState('');
  const [parentEmail, setParentEmail] = useState('');
  const [photo, setPhoto] = useState('');
  const [status, setStatus] = useState('active');
  const [busy, setBusy] = useState(false);

  const students = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.data.students
      .filter((s) => (showArchived ? true : s.status !== 'archived'))
      .filter((s) => classFilter === 'all' || s.classId === classFilter)
      .filter(
        (s) =>
          !q ||
          s.name.toLowerCase().includes(q) ||
          s.admNo.toLowerCase().includes(q) ||
          s.examNo.toLowerCase().includes(q)
      )
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [state.data.students, showArchived, classFilter, search]);

  function openAdd() {
    setName('');
    setClassId(state.data.classes[0]?.id || '');
    setAdmNo('');
    setExamNo('');
    setGender('F');
    setDob('');
    setParentName('');
    setParentPhone('');
    setParentEmail('');
    setPhoto('');
    setStatus('active');
    setFormModal({ mode: 'add' });
  }

  function openEdit(st: Student) {
    setName(st.name);
    setClassId(st.classId);
    setAdmNo(st.admNo);
    setExamNo(st.examNo);
    setGender(st.gender || 'F');
    setDob(st.dob || '');
    setParentName(st.parentName || '');
    setParentPhone(st.parentPhone || '');
    setParentEmail(st.parentEmail || '');
    setPhoto(st.photo || '');
    setStatus(st.status || 'active');
    setFormModal({ mode: 'edit', student: st });
  }

  async function submitStudent(e: React.FormEvent) {
    e.preventDefault();
    if (!effectiveFormClassId) {
      onToast('Create at least one class before adding a student.', 'err');
      return;
    }
    setBusy(true);
    try {
      const payload = {
        name,
        classId: effectiveFormClassId,
        admNo,
        examNo,
        gender,
        dob,
        parentName,
        parentPhone,
        parentEmail,
        photo,
        status,
      };
      if (formModal?.mode === 'edit' && formModal.student) {
        const next = await api.updateStudent(formModal.student.id, payload);
        onState(next);
        onToast('Student updated.');
        setFormModal(null);
      } else {
        const res = await api.addStudent(payload);
        onState(res.state);
        setFormModal(null);
        setIssuedList([res.issuedCredential]);
        onToast(`${res.issuedCredential.name} added.`);
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not save student.', 'err');
    } finally {
      setBusy(false);
    }
  }

  async function handleImportText(text: string) {
    const parsed = parseStudentsText(text);
    if (!parsed.rows.length) {
      onToast('No student rows detected.', 'err');
      return;
    }
    setBusy(true);
    try {
      const res = await api.importStudents(parsed.rows);
      onState(res.state);
      setPasteOpen(false);
      setPasteText('');
      if (res.issued.length) setIssuedList(res.issued);
      onToast(`Imported ${res.added} students (${res.skipped} skipped).`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Import failed.', 'err');
    } finally {
      setBusy(false);
    }
  }

  function exportStudentsCsv() {
    const csv = toCSV([
      ['Admission No', 'Exam No', 'Name', 'Class', 'Gender', 'Parent', 'Phone', 'Username', 'Status'],
      ...students.map((s) => {
        const cls = state.data.classes.find((c) => c.id === s.classId);
        return [
          s.admNo,
          s.examNo,
          s.name,
          cls?.name || '',
          s.gender,
          s.parentName,
          s.parentPhone,
          s.credentials?.username || '',
          s.status,
        ];
      }),
    ]);
    downloadFile('students.csv', csv, 'text/csv;charset=utf-8');
  }

  function downloadTemplate() {
    const csv = toCSV([
      ['Name', 'Class', 'Admission No', 'Exam No', 'Gender', 'Parent', 'Phone', 'Email'],
      ['CHISOMO BANDA', 'Form 1A', '', '', 'F', 'Mrs Banda', '0999000111', ''],
    ]);
    downloadFile('student-import-template.csv', csv, 'text/csv;charset=utf-8');
  }

  const viewClass = viewStudent
    ? state.data.classes.find((c) => c.id === viewStudent.classId)?.name || '—'
    : '—';

  return (
    <div className="space-y-4">
      <div className="sis-callout">
        Students and parents sign in with the student&apos;s <strong>exam number / username</strong> and assigned password (school centre{' '}
        <span className="font-mono font-bold">{state.school.centreNumber || state.school.code}</span>). CSV / Excel imports accept columns:{' '}
        <span className="font-mono text-xs">Name, Class, Admission No, Exam No, Gender, Guardian, Phone</span>.
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 bg-[var(--surface)] border border-[var(--line)] rounded-xl p-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, adm or exam no..."
            className="px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)] text-sm w-60"
          />
          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)] text-sm"
          >
            <option value="all">{tr('All classes', lang)}</option>
            {state.data.classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-1.5 text-xs font-semibold text-[var(--muted)] cursor-pointer px-2">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
              className="rounded"
            />
            Show archived
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selected.length > 0 && (
            <button
              type="button"
              onClick={() => setBulkConfirm(true)}
              className="px-3 py-2 rounded-lg text-xs font-semibold bg-red-600 text-white hover:bg-red-700 cursor-pointer"
            >
              Delete selected ({selected.length})
            </button>
          )}
          <button
            type="button"
            onClick={downloadTemplate}
            className="px-3 py-2 rounded-lg text-xs font-semibold border border-[var(--line)] bg-[var(--surface-2)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer"
          >
            CSV Template
          </button>
          <label className="px-3 py-2 rounded-lg text-xs font-semibold border border-[var(--line)] bg-[var(--surface-2)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer">
            Import CSV
            <input
              type="file"
              accept=".csv,.txt,.tsv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                const r = new FileReader();
                r.onload = () => handleImportText(String(r.result || ''));
                r.readAsText(file);
              }}
            />
          </label>
          <button
            type="button"
            onClick={() => setPasteOpen(true)}
            className="px-3 py-2 rounded-lg text-xs font-semibold border border-[var(--line)] bg-[var(--surface-2)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer"
          >
            Paste from Excel
          </button>
          <button
            type="button"
            onClick={exportStudentsCsv}
            className="px-3 py-2 rounded-lg text-xs font-semibold border border-[var(--line)] bg-[var(--surface-2)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer"
          >
            {tr('Export', lang)} CSV
          </button>
          <button
            type="button"
            onClick={openAdd}
            className="px-3.5 py-2 rounded-lg text-xs font-bold bg-[var(--navy)] text-white hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer"
          >
            + {tr('Add student', lang)}
          </button>
        </div>
      </div>

      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl overflow-x-auto">
        <table className="sis-tbl">
          <thead>
            <tr>
              <th className="w-8">
                <input
                  type="checkbox"
                  checked={students.length > 0 && selected.length === students.length}
                  onChange={(e) => setSelected(e.target.checked ? students.map((s) => s.id) : [])}
                />
              </th>
              <th className="text-left">Adm No</th>
              <th className="text-left">Exam No</th>
              <th className="text-left">Name</th>
              <th className="text-center">Gender</th>
              <th className="text-left">Class</th>
              <th className="text-left">Username</th>
              <th className="text-left">Guardian</th>
              <th className="text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {students.length === 0 ? (
              <tr>
                <td colSpan={9} className="p-6 text-center text-[var(--muted)]">
                  No students match your search.
                </td>
              </tr>
            ) : (
              students.map((st) => {
                const cls = state.data.classes.find((c) => c.id === st.classId);
                return (
                  <tr key={st.id}>
                    <td>
                      <input
                        type="checkbox"
                        checked={selected.includes(st.id)}
                        onChange={(e) =>
                          setSelected((prev) =>
                            e.target.checked ? [...prev, st.id] : prev.filter((id) => id !== st.id)
                          )
                        }
                      />
                    </td>
                    <td className="text-xs font-mono">{st.admNo}</td>
                    <td className="text-xs font-mono">{st.examNo}</td>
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
                        <div>
                          <div className="font-semibold">{st.name}</div>
                          {st.status === 'archived' && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-500/20 text-slate-600 dark:text-slate-300">
                              Archived
                            </span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="text-center font-bold text-xs">{st.gender || '—'}</td>
                    <td>{cls?.name || '—'}</td>
                    <td className="text-xs font-mono">{st.credentials?.username}</td>
                    <td className="text-xs text-[var(--muted)]">
                      {st.parentName || '—'} {st.parentPhone ? `(${st.parentPhone})` : ''}
                    </td>
                    <td className="text-right space-x-1 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setViewStudent(st)}
                        className="px-2 py-1 rounded text-xs font-semibold border border-[var(--line)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer"
                      >
                        View
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(st)}
                        className="px-2 py-1 rounded text-xs font-semibold border border-[var(--line)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer"
                      >
                        {tr('Edit', lang)}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(st)}
                        className="px-2 py-1 rounded text-xs font-semibold border border-red-300 text-red-600 hover:bg-red-600 hover:text-white cursor-pointer"
                      >
                        {tr('Delete', lang)}
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Add/Edit Student Modal */}
      <Modal
        open={Boolean(formModal)}
        title={formModal?.mode === 'edit' ? `Edit ${formModal.student?.name}` : tr('Add student', lang)}
        onClose={() => setFormModal(null)}
      >
        <form onSubmit={submitStudent} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
          <label className="sm:col-span-2 block">
            <span className="block text-xs font-bold text-[var(--muted)] mb-1">Full name</span>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
            />
          </label>
          <label className="block">
            <span className="block text-xs font-bold text-[var(--muted)] mb-1">Class</span>
            <select
              value={effectiveFormClassId}
              onChange={(e) => setClassId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
            >
              {state.data.classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="block text-xs font-bold text-[var(--muted)] mb-1">Gender</span>
            <select
              value={gender}
              onChange={(e) => setGender(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
            >
              <option value="F">Female (F)</option>
              <option value="M">Male (M)</option>
            </select>
          </label>
          <label className="block">
            <span className="block text-xs font-bold text-[var(--muted)] mb-1">Admission number</span>
            <input
              value={admNo}
              onChange={(e) => setAdmNo(e.target.value)}
              placeholder="Auto if blank"
              className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
            />
          </label>
          <label className="block">
            <span className="block text-xs font-bold text-[var(--muted)] mb-1">Exam number</span>
            <input
              value={examNo}
              onChange={(e) => setExamNo(e.target.value)}
              placeholder="Auto with name letter (e.g. 1001C)"
              className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
            />
          </label>
          <label className="block">
            <span className="block text-xs font-bold text-[var(--muted)] mb-1">Guardian name</span>
            <input
              value={parentName}
              onChange={(e) => setParentName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
            />
          </label>
          <label className="block">
            <span className="block text-xs font-bold text-[var(--muted)] mb-1">Guardian phone</span>
            <input
              value={parentPhone}
              onChange={(e) => setParentPhone(e.target.value)}
              placeholder="e.g. 0999000111"
              className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
            />
          </label>
          <label className="block">
            <span className="block text-xs font-bold text-[var(--muted)] mb-1">Guardian email</span>
            <input
              type="email"
              value={parentEmail}
              onChange={(e) => setParentEmail(e.target.value)}
              placeholder="parent@example.com"
              className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
            />
          </label>
          <label className="block">
            <span className="block text-xs font-bold text-[var(--muted)] mb-1">Date of birth</span>
            <input
              type="date"
              value={dob}
              onChange={(e) => setDob(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
            />
          </label>
          <label className="block">
            <span className="block text-xs font-bold text-[var(--muted)] mb-1">Status</span>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
            >
              <option value="active">Active</option>
              <option value="archived">Archived</option>
            </select>
          </label>
          <div className="sm:col-span-2 flex items-center gap-3">
            <label className="px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)] text-xs font-semibold cursor-pointer">
              Upload photo
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  try {
                    const url = await readImageFile(f, 240);
                    setPhoto(url);
                  } catch (err) {
                    onToast(err instanceof Error ? err.message : 'Invalid photo', 'err');
                  }
                }}
              />
            </label>
            {photo && (
              <button
                type="button"
                onClick={() => setPhoto('')}
                className="text-xs text-red-600 font-semibold cursor-pointer"
              >
                Remove photo
              </button>
            )}
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setFormModal(null)}
              className="px-4 py-2 rounded-lg border border-[var(--line)] font-semibold cursor-pointer"
            >
              {tr('Cancel', lang)}
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-lg bg-[var(--navy)] text-white font-semibold cursor-pointer disabled:opacity-50"
            >
              {busy ? 'Saving...' : tr('Save', lang)}
            </button>
          </div>
        </form>
      </Modal>

      {/* Paste from Excel Modal */}
      <Modal open={pasteOpen} title="Paste students from Excel or CSV" onClose={() => setPasteOpen(false)}>
        <div className="space-y-3 text-sm">
          <p className="text-xs text-[var(--muted)]">
            Paste rows from Excel with columns: Name, Class, Admission No, Exam No, Gender, Guardian, Phone. Header row is optional.
          </p>
          <textarea
            rows={8}
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            placeholder={'Name\tClass\tAdmission No\tExam No\tGender\nCHISOMO BANDA\tForm 1A\t\t\tF'}
            className="w-full p-3 rounded-lg border border-[var(--line)] bg-[var(--surface-2)] font-mono text-xs"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setPasteOpen(false)}
              className="px-4 py-2 rounded-lg border border-[var(--line)] font-semibold cursor-pointer"
            >
              {tr('Cancel', lang)}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleImportText(pasteText)}
              className="px-4 py-2 rounded-lg bg-[var(--navy)] text-white font-semibold cursor-pointer"
            >
              Import rows
            </button>
          </div>
        </div>
      </Modal>

      {/* Newly issued credentials modal */}
      <Modal
        open={issuedList.length > 0}
        title="Student Login Numbers Issued"
        onClose={() => setIssuedList([])}
      >
        <div className="space-y-3 text-sm">
          <p className="text-xs text-[var(--muted)]">
            Students sign in on the portal using <strong>only their Unique Login / Exam Number</strong> below.
          </p>
          <div className="max-h-72 overflow-y-auto border border-[var(--line)] rounded-lg">
            <table className="w-full text-xs">
              <thead className="bg-[var(--surface-2)] border-b border-[var(--line)] text-left">
                <tr>
                  <th className="p-2">Student</th>
                  <th className="p-2">Unique Login / Exam No.</th>
                  <th className="p-2">Backup Passcode</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {issuedList.map((c, idx) => (
                  <tr key={idx}>
                    <td className="p-2 font-semibold">{c.name}</td>
                    <td className="p-2 font-mono">{c.username}</td>
                    <td className="p-2 font-mono font-bold">{c.password}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                const csv = toCSV([
                  ['Student', 'Username', 'Password'],
                  ...issuedList.map((c) => [c.name, c.username, c.password]),
                ]);
                downloadFile('issued-student-logins.csv', csv, 'text/csv;charset=utf-8');
              }}
              className="px-3 py-2 rounded-lg border border-[var(--line)] text-xs font-semibold cursor-pointer"
            >
              Download CSV
            </button>
            <button
              type="button"
              onClick={() => setIssuedList([])}
              className="px-4 py-2 rounded-lg bg-[var(--navy)] text-white text-xs font-semibold cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      </Modal>

      {/* Student Profile + Report Card Modal */}
      <Modal
        open={Boolean(viewStudent)}
        title={viewStudent ? viewStudent.name : ''}
        onClose={() => setViewStudent(null)}
        maxWidth="max-w-4xl"
      >
        {viewStudent && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-xl bg-[var(--surface-2)] border border-[var(--line)]">
              <div className="flex items-center gap-3.5">
                {viewStudent.photo ? (
                  <img
                    src={viewStudent.photo}
                    alt={viewStudent.name}
                    className="w-14 h-14 rounded-full object-cover border border-[var(--line)]"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-full bg-[var(--navy)] text-white font-bold text-lg flex items-center justify-center">
                    {initials(viewStudent.name)}
                  </div>
                )}
                <div>
                  <div className="font-bold text-base">{viewStudent.name}</div>
                  <div className="text-xs text-[var(--muted)]">
                    {viewClass} · Gender: {viewStudent.gender || '—'} · Adm {viewStudent.admNo} · Exam {viewStudent.examNo}
                  </div>
                  <div className="text-xs text-[var(--muted)] mt-0.5">
                    Guardian: {viewStudent.parentName || '—'} {viewStudent.parentPhone ? `(${viewStudent.parentPhone})` : ''} · Login:{' '}
                    <span className="font-mono">{viewStudent.credentials?.username}</span>
                  </div>
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const target = viewStudent;
                    setViewStudent(null);
                    openEdit(target);
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer"
                >
                  Edit student
                </button>
              </div>
            </div>

            <ReportCardSheet state={state} student={viewStudent} lang={lang} />
          </div>
        )}
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete student"
        message={`Delete ${deleteTarget?.name}? A backup snapshot will be created before removal.`}
        confirmLabel="Delete"
        danger
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            const next = await api.deleteStudent(deleteTarget.id);
            onState(next);
            onToast(`${deleteTarget.name} removed.`);
          } catch (err) {
            onToast(err instanceof Error ? err.message : 'Delete failed.', 'err');
          } finally {
            setDeleteTarget(null);
          }
        }}
      />

      <ConfirmModal
        open={bulkConfirm}
        title="Delete selected students"
        message={`Delete ${selected.length} selected students and their marks? A backup snapshot will be created first.`}
        confirmLabel="Delete selected"
        danger
        onCancel={() => setBulkConfirm(false)}
        onConfirm={async () => {
          try {
            const next = await api.bulkDeleteStudents(selected);
            onState(next);
            setSelected([]);
            onToast('Selected students deleted.');
          } catch (err) {
            onToast(err instanceof Error ? err.message : 'Bulk delete failed.', 'err');
          } finally {
            setBulkConfirm(false);
          }
        }}
      />
    </div>
  );
}

export function ClassesSubjectsView({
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
  const [tab, setTab] = useState<'classes' | 'subjects' | 'assignments'>('classes');
  const [classModal, setClassModal] = useState<SchoolClass | 'new' | null>(null);
  const [clsName, setClsName] = useState('');
  const [clsLevel, setClsLevel] = useState(1);
  const [clsStream, setClsStream] = useState('A');
  const [clsTeacher, setClsTeacher] = useState('');
  const [clsSubjects, setClsSubjects] = useState<string[]>([]);

  const [subName, setSubName] = useState('');
  const [subCode, setSubCode] = useState('');
  const [bulkSubjects, setBulkSubjects] = useState('');
  const [editSubject, setEditSubject] = useState<Subject | null>(null);
  const [editSubName, setEditSubName] = useState('');
  const [editSubCode, setEditSubCode] = useState('');

  const [scaleModal, setScaleModal] = useState<Subject | null>(null);
  const [scaleBands, setScaleBands] = useState<GradeBand[]>(DEFAULT_GRADING);
  const [scalePassMark, setScalePassMark] = useState(40);

  function openClassEdit(c: SchoolClass | 'new') {
    if (c === 'new') {
      setClsName('');
      setClsLevel(1);
      setClsStream('A');
      setClsTeacher('');
      setClsSubjects(state.data.subjects.slice(0, 8).map((s) => s.id));
    } else {
      setClsName(c.name);
      setClsLevel(c.level);
      setClsStream(c.stream);
      setClsTeacher(c.teacherId);
      setClsSubjects(c.subjects || []);
    }
    setClassModal(c);
  }

  async function saveClassForm(e: React.FormEvent) {
    e.preventDefault();
    try {
      const payload = {
        name: clsName,
        level: clsLevel,
        stream: clsStream,
        teacherId: clsTeacher,
        subjects: clsSubjects,
      };
      const next =
        classModal === 'new'
          ? await api.addClass(payload)
          : await api.updateClass((classModal as SchoolClass).id, payload);
      onState(next);
      onToast('Class saved.');
      setClassModal(null);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not save class.', 'err');
    }
  }

  function openScaleModal(s: Subject) {
    const sc = subjectScale(state, s.id);
    setScaleBands(sc.bands.map((b) => ({ ...b })));
    setScalePassMark(sc.passMark);
    setScaleModal(s);
  }

  async function saveSubjectScale() {
    if (!scaleModal) return;
    const problem = scaleError(scaleBands);
    if (problem) {
      onToast(problem, 'err');
      return;
    }
    try {
      const next = await api.saveSubjectGrading(scaleModal.id, {
        grading: scaleBands,
        passMark: scalePassMark,
      });
      onState(next);
      onToast(`${scaleModal.name} grading scale saved.`);
      setScaleModal(null);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not save scale.', 'err');
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {(
          [
            ['classes', tr('Classes', lang)],
            ['subjects', tr('Subjects', lang)],
            ['assignments', 'Subject teachers'],
          ] as const
        ).map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`px-4 py-2 rounded-lg text-sm font-semibold border transition cursor-pointer ${
              tab === k
                ? 'bg-[var(--navy)] border-[var(--navy)] text-white'
                : 'bg-[var(--surface)] border-[var(--line)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)]'
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {tab === 'classes' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => openClassEdit('new')}
              className="px-4 py-2 rounded-lg text-sm font-semibold bg-[var(--navy)] text-white hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer"
            >
              + Add class
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {state.data.classes.map((c) => {
              const count = studentsOfClass(state, c.id).length;
              const ct = state.data.teachers.find((t) => t.id === c.teacherId);
              return (
                <div
                  key={c.id}
                  className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-4 flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <h3 className="font-bold text-base">{c.name}</h3>
                      <span className="text-xs font-bold px-2 py-0.5 rounded bg-[var(--surface-2)] border border-[var(--line)]">
                        {count} students
                      </span>
                    </div>
                    <div className="text-xs text-[var(--muted)] mt-1">
                      Form {c.level} · Stream {c.stream} · Class teacher: {ct?.name || 'Unassigned'}
                    </div>
                    <div className="text-xs text-[var(--muted)] mt-2">
                      Subjects ({c.subjects.length}):{' '}
                      {c.subjects
                        .map((sid) => state.data.subjects.find((s) => s.id === sid)?.code || '')
                        .filter(Boolean)
                        .join(', ') || 'None'}
                    </div>
                  </div>
                  <div className="flex justify-end gap-2 pt-2 border-t border-[var(--line)]">
                    <button
                      type="button"
                      onClick={() => openClassEdit(c)}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-[var(--line)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer"
                    >
                      {tr('Edit', lang)}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const next = await api.deleteClass(c.id);
                          onState(next);
                          onToast('Class deleted.');
                        } catch (err) {
                          onToast(err instanceof Error ? err.message : 'Cannot delete class.', 'err');
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-red-300 text-red-600 hover:bg-red-600 hover:text-white cursor-pointer"
                    >
                      {tr('Delete', lang)}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === 'subjects' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 bg-[var(--surface)] border border-[var(--line)] rounded-xl overflow-x-auto">
            <table className="sis-tbl">
              <thead>
                <tr>
                  <th className="text-left">Subject</th>
                  <th className="text-left">Code</th>
                  <th className="text-left">Grading scale</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {state.data.subjects.map((s) => (
                  <tr key={s.id}>
                    <td className="font-semibold">{s.name}</td>
                    <td className="font-mono text-xs">{s.code}</td>
                    <td className="text-xs">
                      {s.grading || s.passMark != null ? (
                        <span className="text-sky-600 dark:text-sky-400 font-semibold">
                          Custom (pass {subjectScale(state, s.id).passMark}%)
                        </span>
                      ) : (
                        <span className="text-[var(--muted)]">School default</span>
                      )}
                    </td>
                    <td className="text-right space-x-1 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setEditSubject(s);
                          setEditSubName(s.name);
                          setEditSubCode(s.code);
                        }}
                        className="px-2.5 py-1 rounded text-xs font-semibold border border-[var(--line)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer"
                      >
                        {tr('Edit', lang)}
                      </button>
                      <button
                        type="button"
                        onClick={() => openScaleModal(s)}
                        className="px-2.5 py-1 rounded text-xs font-semibold border border-[var(--line)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer"
                      >
                        Grading
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const next = await api.deleteSubject(s.id);
                            onState(next);
                            onToast('Subject deleted.');
                          } catch (err) {
                            onToast(err instanceof Error ? err.message : 'Delete failed.', 'err');
                          }
                        }}
                        className="px-2.5 py-1 rounded text-xs font-semibold border border-red-300 text-red-600 hover:bg-red-600 hover:text-white cursor-pointer"
                      >
                        {tr('Delete', lang)}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  const next = await api.addSubject({ name: subName, code: subCode });
                  onState(next);
                  setSubName('');
                  setSubCode('');
                  onToast('Subject added.');
                } catch (err) {
                  onToast(err instanceof Error ? err.message : 'Could not add subject.', 'err');
                }
              }}
              className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-4 space-y-3"
            >
              <h3 className="font-bold text-sm">Add subject</h3>
              <input
                required
                value={subName}
                onChange={(e) => setSubName(e.target.value)}
                placeholder="Subject name (e.g. Chemistry)"
                className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)] text-sm"
              />
              <input
                value={subCode}
                onChange={(e) => setSubCode(e.target.value)}
                placeholder="Short code (e.g. CHE)"
                className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)] text-sm"
              />
              <button
                type="submit"
                className="w-full py-2 rounded-lg bg-[var(--navy)] text-white text-sm font-semibold hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] transition cursor-pointer"
              >
                Add subject
              </button>
            </form>

            <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-4 space-y-3">
              <h3 className="font-bold text-sm">Paste multiple subjects</h3>
              <textarea
                rows={4}
                value={bulkSubjects}
                onChange={(e) => setBulkSubjects(e.target.value)}
                placeholder="One subject per line..."
                className="w-full p-2.5 rounded-lg border border-[var(--line)] bg-[var(--surface-2)] text-sm"
              />
              <button
                type="button"
                onClick={async () => {
                  const names = bulkSubjects
                    .split(/\r?\n|,/)
                    .map((x) => x.trim())
                    .filter(Boolean);
                  if (!names.length) return;
                  try {
                    const res = await api.bulkAddSubjects(names);
                    onState(res.state);
                    setBulkSubjects('');
                    onToast(`Added ${res.added} subjects.`);
                  } catch (err) {
                    onToast(err instanceof Error ? err.message : 'Failed.', 'err');
                  }
                }}
                className="w-full py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)] text-sm font-semibold hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer"
              >
                Add list
              </button>
            </div>
          </div>
        </div>
      )}

      {tab === 'assignments' && (
        <div className="space-y-3">
          <div className="sis-callout">
            Assign each teacher to the subjects and classes they teach. Teachers can only enter marks and view students for classes assigned below.
          </div>
          <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl overflow-x-auto">
            <table className="sis-tbl">
              <thead>
                <tr>
                  <th className="text-left">Subject</th>
                  {state.data.classes.map((c) => (
                    <th key={c.id} className="text-left">
                      {c.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {state.data.subjects.map((sub) => (
                  <tr key={sub.id}>
                    <td className="font-semibold">{sub.name}</td>
                    {state.data.classes.map((cls) => {
                      const current = state.data.assignments.find(
                        (a) => a.classId === cls.id && a.subjectId === sub.id
                      );
                      return (
                        <td key={cls.id}>
                          <select
                            value={current?.teacherId || ''}
                            onChange={async (e) => {
                              try {
                                const next = await api.setAssignment({
                                  classId: cls.id,
                                  subjectId: sub.id,
                                  teacherId: e.target.value,
                                });
                                onState(next);
                                onToast('Assignment updated.');
                              } catch (err) {
                                onToast(err instanceof Error ? err.message : 'Assignment failed.', 'err');
                              }
                            }}
                            className="w-full min-w-[130px] px-2 py-1.5 rounded border border-[var(--line)] bg-[var(--surface-2)] text-xs"
                          >
                            <option value="">— Unassigned —</option>
                            {state.data.teachers.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.name}
                              </option>
                            ))}
                          </select>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Edit Subject Modal */}
      <Modal
        open={Boolean(editSubject)}
        title={editSubject ? `Edit subject · ${editSubject.name}` : ''}
        onClose={() => setEditSubject(null)}
        maxWidth="max-w-md"
      >
        {editSubject && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                const next = await api.updateSubject(editSubject.id, {
                  name: editSubName.trim(),
                  code: editSubCode.trim(),
                });
                onState(next);
                setEditSubject(null);
                onToast('Subject updated.');
              } catch (err) {
                onToast(err instanceof Error ? err.message : 'Update failed.', 'err');
              }
            }}
            className="space-y-3 text-sm"
          >
            <label className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">Subject name</span>
              <input
                required
                value={editSubName}
                onChange={(e) => setEditSubName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
              />
            </label>
            <label className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">Short code</span>
              <input
                required
                value={editSubCode}
                onChange={(e) => setEditSubCode(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)] font-mono"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditSubject(null)}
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
        )}
      </Modal>

      {/* Class modal */}
      <Modal
        open={Boolean(classModal)}
        title={classModal === 'new' ? 'Add class' : `Edit ${clsName}`}
        onClose={() => setClassModal(null)}
      >
        <form onSubmit={saveClassForm} className="space-y-3 text-sm">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">Class name</span>
              <input
                required
                value={clsName}
                onChange={(e) => setClsName(e.target.value)}
                placeholder="Form 1A"
                className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
              />
            </label>
            <label className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">Form level (1–4)</span>
              <input
                type="number"
                min={1}
                max={4}
                value={clsLevel}
                onChange={(e) => setClsLevel(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
              />
            </label>
            <label className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">Stream</span>
              <input
                value={clsStream}
                onChange={(e) => setClsStream(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
              />
            </label>
          </div>
          <label className="block">
            <span className="block text-xs font-bold text-[var(--muted)] mb-1">Class teacher</span>
            <select
              value={clsTeacher}
              onChange={(e) => setClsTeacher(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
            >
              <option value="">— None —</option>
              {state.data.teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <div>
            <span className="block text-xs font-bold text-[var(--muted)] mb-1.5">Subjects offered</span>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-48 overflow-y-auto p-2 border border-[var(--line)] rounded-lg">
              {state.data.subjects.map((s) => (
                <label key={s.id} className="flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={clsSubjects.includes(s.id)}
                    onChange={(e) =>
                      setClsSubjects((prev) =>
                        e.target.checked ? [...prev, s.id] : prev.filter((id) => id !== s.id)
                      )
                    }
                  />
                  {s.name}
                </label>
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setClassModal(null)}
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

      {/* Per-subject grading scale modal */}
      <Modal
        open={Boolean(scaleModal)}
        title={scaleModal ? `${scaleModal.name} · Grading scale` : ''}
        onClose={() => setScaleModal(null)}
      >
        {scaleModal && (
          <div className="space-y-3 text-sm">
            <label className="block max-w-xs">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">Subject pass mark (%)</span>
              <input
                type="number"
                min={1}
                max={100}
                value={scalePassMark}
                onChange={(e) => setScalePassMark(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
              />
            </label>
            <div className="space-y-1.5 max-h-72 overflow-y-auto">
              {scaleBands.map((b, idx) => (
                <div key={idx} className="grid grid-cols-4 gap-2 items-center">
                  <input
                    type="number"
                    min={1}
                    max={9}
                    value={b.grade}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setScaleBands((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, grade: val, points: val } : x))
                      );
                    }}
                    className="px-2 py-1.5 rounded border border-[var(--line)] bg-[var(--surface-2)]"
                    aria-label="Grade"
                  />
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={b.min}
                    onChange={(e) =>
                      setScaleBands((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, min: Number(e.target.value) } : x))
                      )
                    }
                    className="px-2 py-1.5 rounded border border-[var(--line)] bg-[var(--surface-2)]"
                    aria-label="Min score"
                  />
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={b.max}
                    onChange={(e) =>
                      setScaleBands((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, max: Number(e.target.value) } : x))
                      )
                    }
                    className="px-2 py-1.5 rounded border border-[var(--line)] bg-[var(--surface-2)]"
                    aria-label="Max score"
                  />
                  <input
                    value={b.label}
                    onChange={(e) =>
                      setScaleBands((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x))
                      )
                    }
                    className="px-2 py-1.5 rounded border border-[var(--line)] bg-[var(--surface-2)]"
                    aria-label="Remark label"
                  />
                </div>
              ))}
            </div>
            <div className="flex justify-between pt-2">
              <button
                type="button"
                onClick={async () => {
                  try {
                    const next = await api.saveSubjectGrading(scaleModal.id, { reset: true });
                    onState(next);
                    setScaleModal(null);
                    onToast('Reset to school default scale.');
                  } catch (err) {
                    onToast(err instanceof Error ? err.message : 'Reset failed.', 'err');
                  }
                }}
                className="px-3 py-2 rounded-lg border border-red-300 text-red-600 text-xs font-semibold cursor-pointer"
              >
                Use school default
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setScaleModal(null)}
                  className="px-4 py-2 rounded-lg border border-[var(--line)] font-semibold cursor-pointer"
                >
                  {tr('Cancel', lang)}
                </button>
                <button
                  type="button"
                  onClick={saveSubjectScale}
                  className="px-4 py-2 rounded-lg bg-[var(--navy)] text-white font-semibold cursor-pointer"
                >
                  {tr('Save', lang)}
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export function MarksEntryView({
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
  onState: (next: PortalState) => void;
  onToast: (text: string, tone?: 'ok' | 'err' | 'info') => void;
  lang: Lang;
}) {
  const [entryMode, setEntryMode] = useState<'broadsheet' | 'single'>('broadsheet');
  const effectiveClassId =
    filters.classId === 'all' || !state.data.classes.some((c) => c.id === filters.classId)
      ? state.data.classes[0]?.id || ''
      : filters.classId;
  const activeClass = state.data.classes.find((c) => c.id === effectiveClassId) || null;
  const [subjectId, setSubjectId] = useState(state.data.subjects[0]?.id || '');
  const effectiveSubjectId = state.data.subjects.some((s) => s.id === subjectId)
    ? subjectId
    : state.data.subjects[0]?.id || '';
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [broadsheetOpen, setBroadsheetOpen] = useState(false);
  const [broadsheetText, setBroadsheetText] = useState('');
  const [createMissingStudents, setCreateMissingStudents] = useState(true);
  const [uploadingBroadsheet, setUploadingBroadsheet] = useState(false);
  const [clearConfirm, setClearConfirm] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [savingResults, setSavingResults] = useState(false);

  useEffect(() => {
    setDrafts({});
  }, [effectiveClassId, filters.term, filters.year, filters.examType]);

  const students = useMemo(
    () => (effectiveClassId ? studentsOfClass(state, effectiveClassId) : []),
    [state, effectiveClassId]
  );

  const broadsheetColumns = useMemo(
    () => resolveBroadsheetColumns(state.data.subjects),
    [state.data.subjects]
  );

  // Matrix of marks for all subjects in the selected period: markMatrix[studentId][subjectId] = score
  const markMatrix = useMemo(() => {
    const map: Record<string, Record<string, number>> = {};
    state.data.marks.forEach((m) => {
      if (m.term === filters.term && m.year === filters.year && m.examType === filters.examType) {
        if (!map[m.studentId]) map[m.studentId] = {};
        map[m.studentId][m.subjectId] = m.score;
      }
    });
    return map;
  }, [state.data.marks, filters.term, filters.year, filters.examType]);

  const existingMarks = useMemo(() => {
    const map: Record<string, number> = {};
    if (!effectiveSubjectId) return map;
    students.forEach((st) => {
      const val = markMatrix[st.id]?.[effectiveSubjectId];
      if (val !== undefined) map[st.id] = val;
    });
    return map;
  }, [students, markMatrix, effectiveSubjectId]);

  const scale = useMemo(() => subjectScale(state, effectiveSubjectId), [state, effectiveSubjectId]);
  const assignedTeacher = useMemo(
    () => (effectiveSubjectId && effectiveClassId ? subjectTeacher(state, effectiveSubjectId, effectiveClassId) : '—'),
    [state, effectiveSubjectId, effectiveClassId]
  );

  const effectiveMatrix = useMemo(() => {
    const map: Record<string, Record<string, number>> = {};
    Object.entries(markMatrix).forEach(([sid, subs]) => {
      map[sid] = { ...subs };
    });
    Object.entries(drafts).forEach(([key, raw]) => {
      const sep = key.indexOf('|');
      if (sep < 0) return;
      const stId = key.slice(0, sep);
      const subId = key.slice(sep + 1);
      const trimmed = raw.trim();
      if (!map[stId]) map[stId] = {};
      if (trimmed === '') {
        delete map[stId][subId];
      } else {
        const n = Number(trimmed);
        if (!Number.isNaN(n) && n >= 0 && n <= 100) {
          map[stId][subId] = Math.round(n);
        }
      }
    });
    return map;
  }, [markMatrix, drafts]);

  const effectiveSingleMarks = useMemo(() => {
    const map: Record<string, number> = {};
    if (!effectiveSubjectId) return map;
    students.forEach((st) => {
      const val = effectiveMatrix[st.id]?.[effectiveSubjectId];
      if (val !== undefined) map[st.id] = val;
    });
    return map;
  }, [students, effectiveMatrix, effectiveSubjectId]);

  const dirtySummary = useMemo(() => {
    const updatesByStudent: Record<string, Array<{ subjectId: string; score: number }>> = {};
    const clears: Array<{ studentId: string; subjectId: string }> = [];
    const invalid: string[] = [];

    Object.entries(drafts).forEach(([key, raw]) => {
      const sep = key.indexOf('|');
      if (sep < 0) return;
      const stId = key.slice(0, sep);
      const subId = key.slice(sep + 1);
      const prev = markMatrix[stId]?.[subId];
      const trimmed = raw.trim();
      if (trimmed === '') {
        if (prev !== undefined) {
          clears.push({ studentId: stId, subjectId: subId });
        }
        return;
      }
      const num = Number(trimmed);
      if (Number.isNaN(num) || num < 0 || num > 100) {
        const stName = students.find((s) => s.id === stId)?.name || 'Student';
        invalid.push(`${stName} ("${trimmed}")`);
        return;
      }
      const rounded = Math.round(num);
      if (prev !== rounded) {
        if (!updatesByStudent[stId]) updatesByStudent[stId] = [];
        updatesByStudent[stId].push({ subjectId: subId, score: rounded });
      }
    });

    const updateCount = Object.values(updatesByStudent).reduce((s, arr) => s + arr.length, 0);
    return {
      updatesByStudent,
      clears,
      invalid,
      dirtyCount: updateCount + clears.length,
    };
  }, [drafts, markMatrix, students]);

  const summaryStats = useMemo(() => {
    const scores = students
      .map((st) => effectiveSingleMarks[st.id])
      .filter((v): v is number => v !== undefined);
    const passed = scores.filter((sc) => sc >= scale.passMark).length;
    return {
      entered: scores.length,
      total: students.length,
      average: scores.length ? round1(avg(scores)) : 0,
      passRate: scores.length ? Math.round((passed / scores.length) * 100) : 0,
    };
  }, [students, effectiveSingleMarks, scale.passMark]);

  const broadsheetStats = useMemo(() => {
    let enteredCells = 0;
    const allScores: number[] = [];
    students.forEach((st) => {
      const row = effectiveMatrix[st.id] || {};
      broadsheetColumns.forEach((col) => {
        if (col.subject && row[col.subject.id] !== undefined) {
          enteredCells++;
          allScores.push(row[col.subject.id]);
        }
      });
    });
    return {
      students: students.length,
      enteredCells,
      mean: allScores.length ? round1(avg(allScores)) : 0,
    };
  }, [students, effectiveMatrix, broadsheetColumns]);

  const broadsheetPreview = useMemo(
    () => parseBroadsheetText(broadsheetText, students, state.data.subjects),
    [broadsheetText, students, state.data.subjects]
  );

  const pastePreview = useMemo(() => {
    const rows = parseTable(pasteText);
    const matched: Array<{ student: Student; score: number }> = [];
    const unmatched: string[] = [];
    const seenIds = new Set<string>();
    rows.forEach((cells) => {
      if (cells.length < 2) return;
      const key = cells[0].trim();
      const lower = key.toLowerCase();
      if (/^(adm|admission|exam|student|name)$/i.test(key)) return;
      const rawScore = Number(cells[1]);
      if (Number.isNaN(rawScore) || rawScore < 0 || rawScore > 100) {
        unmatched.push(`${key} (invalid score "${cells[1]}")`);
        return;
      }
      const st = students.find(
        (s) =>
          s.admNo.toLowerCase() === lower ||
          s.examNo.toLowerCase() === lower ||
          s.name.toLowerCase() === lower
      );
      if (st) {
        if (!seenIds.has(st.id)) {
          seenIds.add(st.id);
          matched.push({ student: st, score: Math.round(rawScore) });
        }
      } else {
        unmatched.push(key);
      }
    });
    return { matched, unmatched };
  }, [pasteText, students]);

  function handleDraftChange(studentId: string, rawVal: string, targetSubjectId = effectiveSubjectId) {
    if (!targetSubjectId) return;
    const key = `${studentId}|${targetSubjectId}`;
    setDrafts((prev) => ({ ...prev, [key]: rawVal }));
  }

  async function saveScore(studentId: string, rawVal: string, targetSubjectId = effectiveSubjectId) {
    if (!targetSubjectId) {
      onToast('Create a subject before entering marks.', 'err');
      return;
    }
    const prevVal = markMatrix[studentId]?.[targetSubjectId];
    const trimmed = rawVal.trim();
    if (trimmed === '') {
      if (prevVal !== undefined) {
        try {
          const next = await api.saveMark({
            studentId,
            subjectId: targetSubjectId,
            term: filters.term,
            year: filters.year,
            examType: filters.examType,
            score: '',
          });
          onState(next);
          setDrafts((prev) => {
            const copy = { ...prev };
            delete copy[`${studentId}|${targetSubjectId}`];
            return copy;
          });
        } catch (err) {
          onToast(err instanceof Error ? err.message : 'Failed to clear score.', 'err');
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
    if (prevVal === rounded) return;
    try {
      const next = await api.saveMark({
        studentId,
        subjectId: targetSubjectId,
        term: filters.term,
        year: filters.year,
        examType: filters.examType,
        score: rounded,
      });
      onState(next);
      setDrafts((prev) => {
        const copy = { ...prev };
        delete copy[`${studentId}|${targetSubjectId}`];
        return copy;
      });
      onToast('Result saved.', 'ok');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to save score.', 'err');
    }
  }

  async function handleSaveAllResults() {
    if (!effectiveClassId) {
      onToast('Select a class first.', 'err');
      return;
    }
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
      const rows = Object.entries(dirtySummary.updatesByStudent).map(([studentId, entries]) => ({
        studentId,
        entries,
      }));
      if (rows.length > 0) {
        const res = await api.bulkSaveBroadsheetMarks({
          classId: effectiveClassId,
          term: filters.term,
          year: filters.year,
          examType: filters.examType,
          createMissingStudents: false,
          rows,
        });
        latestState = res.state;
      }
      for (const clr of dirtySummary.clears) {
        latestState = await api.saveMark({
          studentId: clr.studentId,
          subjectId: clr.subjectId,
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

  async function handlePasteMarks() {
    if (!effectiveClassId || !effectiveSubjectId) {
      onToast('Select a valid class and subject first.', 'err');
      return;
    }
    if (!pastePreview.matched.length) {
      onToast('No matching student scores found in pasted rows.', 'err');
      return;
    }
    try {
      const next = await api.bulkSaveMarks({
        classId: effectiveClassId,
        subjectId: effectiveSubjectId,
        term: filters.term,
        year: filters.year,
        examType: filters.examType,
        entries: pastePreview.matched.map((m) => ({ studentId: m.student.id, score: m.score })),
      });
      onState(next);
      setPasteOpen(false);
      setPasteText('');
      onToast(`Saved ${pastePreview.matched.length} marks.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to save pasted marks.', 'err');
    }
  }

  async function handleUploadBroadsheet() {
    if (!effectiveClassId) {
      onToast('Select a class first.', 'err');
      return;
    }
    const payloadRows = [
      ...broadsheetPreview.matchedRows.map((r) => ({
        studentId: r.student.id,
        entries: r.entries.map((e) => ({ subjectId: e.subjectId, score: e.score })),
      })),
      ...(createMissingStudents
        ? broadsheetPreview.unmatchedRows.map((r) => ({
            studentName: r.rawName,
            entries: r.entries.map((e) => ({ subjectId: e.subjectId, score: e.score })),
          }))
        : []),
    ];

    if (payloadRows.length === 0) {
      onToast('No matching students or valid scores detected in the broadsheet.', 'err');
      return;
    }

    setUploadingBroadsheet(true);
    try {
      const res = await api.bulkSaveBroadsheetMarks({
        classId: effectiveClassId,
        term: filters.term,
        year: filters.year,
        examType: filters.examType,
        createMissingStudents,
        rows: payloadRows,
      });
      onState(res.state);
      setBroadsheetOpen(false);
      setBroadsheetText('');
      onToast(
        `Uploaded ${res.savedMarks} mark(s) in broadsheet arrangement${
          res.createdStudents > 0 ? ` and enrolled ${res.createdStudents} new student(s)` : ''
        }.`,
        'ok'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to upload broadsheet results.', 'err');
    } finally {
      setUploadingBroadsheet(false);
    }
  }

  function exportBroadsheetCsv() {
    const header = ['NAME OF STUDENT', ...broadsheetColumns.map((c) => c.code)];
    const rows = students.map((st) => {
      const stMarks = markMatrix[st.id] || {};
      return [
        st.name,
        ...broadsheetColumns.map((col) => (col.subject && stMarks[col.subject.id] !== undefined ? stMarks[col.subject.id] : '')),
      ];
    });
    const csv = toCSV([header, ...rows]);
    const clsSafe = (activeClass?.name || 'Class').replace(/[^a-z0-9_-]+/gi, '_');
    downloadFile(`${clsSafe}_Results_Broadsheet_${filters.term.replace(/\s+/g, '_')}.csv`, csv, 'text/csv;charset=utf-8');
  }

  return (
    <div className="space-y-4">
      <FilterBar
        state={state}
        filters={{ ...filters, classId: effectiveClassId }}
        onChange={onChangeFilters}
        lang={lang}
      />

      <div className="flex flex-wrap items-center justify-between gap-3 bg-[var(--surface)] border border-[var(--line)] rounded-xl p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-[var(--line)] bg-[var(--surface-2)] p-0.5">
            <button
              type="button"
              onClick={() => setEntryMode('broadsheet')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition cursor-pointer ${
                entryMode === 'broadsheet'
                  ? 'bg-[var(--navy)] text-white shadow-xs'
                  : 'text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              <Table className="w-3.5 h-3.5" />
              Broadsheet (All Subjects)
            </button>
            <button
              type="button"
              onClick={() => setEntryMode('single')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition cursor-pointer ${
                entryMode === 'single'
                  ? 'bg-[var(--navy)] text-white shadow-xs'
                  : 'text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              Single Subject
            </button>
          </div>

          {entryMode === 'broadsheet' ? (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="px-2.5 py-1 rounded-md bg-[var(--surface-2)] border border-[var(--line)] font-semibold">
                {broadsheetStats.students} students · {broadsheetStats.enteredCells} scores entered
              </span>
              <span className="px-2.5 py-1 rounded-md bg-[var(--info-soft)] font-semibold">
                Mean: <b>{broadsheetStats.mean}%</b>
              </span>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase text-[var(--muted)]">{tr('Subject', lang)}:</span>
                <select
                  value={effectiveSubjectId}
                  onChange={(e) => setSubjectId(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)] text-sm font-semibold"
                >
                  {state.data.subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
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
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={savingResults || !effectiveClassId}
            onClick={handleSaveAllResults}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer disabled:opacity-50 shadow-md ${
              dirtySummary.dirtyCount > 0
                ? 'bg-gradient-to-r from-[#10b981] to-[#059669] text-white border border-emerald-200/80'
                : 'bg-gradient-to-r from-[#059669] to-[#047857] text-white border border-emerald-300/40'
            }`}
          >
            <Save className="w-3.5 h-3.5" />
            {savingResults
              ? 'Saving results...'
              : dirtySummary.dirtyCount > 0
                ? `Save Results (${dirtySummary.dirtyCount})`
                : 'Save Results'}
          </button>
          {entryMode === 'broadsheet' ? (
            <>
              <button
                type="button"
                disabled={!effectiveClassId}
                onClick={exportBroadsheetCsv}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-[var(--line)] bg-[var(--surface-2)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                Broadsheet Template CSV
              </button>
              <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold bg-[#0f6b73] text-white hover:bg-[#0c565d] cursor-pointer shadow-xs">
                <Upload className="w-3.5 h-3.5" />
                Upload Results CSV
                <input
                  type="file"
                  accept=".csv,.tsv,.txt"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = () => {
                      setBroadsheetText(String(reader.result || ''));
                      setBroadsheetOpen(true);
                    };
                    reader.readAsText(file);
                  }}
                />
              </label>
              <button
                type="button"
                disabled={!effectiveClassId}
                onClick={() => setBroadsheetOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold bg-[var(--navy)] text-white hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer disabled:opacity-50 shadow-xs"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Paste Broadsheet from Excel
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={!students.length}
                onClick={() => {
                  const csv = toCSV([
                    ['Adm No', 'Name', 'Score (0-100)'],
                    ...students.map((s) => [s.admNo, s.name, effectiveSingleMarks[s.id] ?? '']),
                  ]);
                  downloadFile('marks-template.csv', csv, 'text/csv;charset=utf-8');
                }}
                className="px-3 py-2 rounded-lg text-xs font-semibold border border-[var(--line)] bg-[var(--surface-2)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer disabled:opacity-50"
              >
                Download template
              </button>
              <button
                type="button"
                disabled={!effectiveClassId || !effectiveSubjectId}
                onClick={() => setPasteOpen(true)}
                className="px-3 py-2 rounded-lg text-xs font-semibold bg-[var(--navy)] text-white hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer disabled:opacity-50"
              >
                Paste from Excel
              </button>
              <button
                type="button"
                disabled={!effectiveClassId || !effectiveSubjectId}
                onClick={() => setClearConfirm(true)}
                className="px-3 py-2 rounded-lg text-xs font-semibold border border-red-300 text-red-600 hover:bg-red-600 hover:text-white cursor-pointer disabled:opacity-50"
              >
                Clear scores
              </button>
            </>
          )}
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

      {entryMode === 'broadsheet' ? (
        <>
          <div className="sis-callout">
            <strong>Broadsheet arrangement:</strong> Columns match{' '}
            <span className="font-mono text-xs font-bold">
              NAME OF STUDENT | {BROADSHEET_COLUMNS.map((c) => c.code).join(' | ')}
            </span>
            . Enter marks inline and click <strong>Save Results</strong> to save permanently, or upload/paste an entire Excel/CSV sheet at once.
          </div>

          <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl overflow-x-auto shadow-sm">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-[var(--surface-2)] border-b border-[var(--line)]">
                  <th className="sticky left-0 z-10 bg-[var(--surface-2)] text-left font-extrabold px-3 py-2.5 border-r border-[var(--line)] min-w-[200px]">
                    NAME OF STUDENT
                  </th>
                  {broadsheetColumns.map((col) => (
                    <th
                      key={col.code}
                      title={col.subject ? col.subject.name : `${col.label} (not in subjects list)`}
                      className="text-center font-extrabold px-1.5 py-2.5 border-r border-[var(--line)] bg-slate-200/60 dark:bg-slate-800/70 min-w-[54px]"
                    >
                      {col.code}
                    </th>
                  ))}
                  <th className="text-center font-extrabold px-2.5 py-2.5 min-w-[58px]">AVG</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {students.length === 0 ? (
                  <tr>
                    <td colSpan={broadsheetColumns.length + 2} className="p-8 text-center text-[var(--muted)]">
                      No students enrolled in {activeClass?.name || 'this class'} yet. Upload a CSV/Excel broadsheet above or add students first.
                    </td>
                  </tr>
                ) : (
                  students.map((st) => {
                    const rowScores = effectiveMatrix[st.id] || {};
                    const vals = broadsheetColumns
                      .map((c) => (c.subject ? rowScores[c.subject.id] : undefined))
                      .filter((v): v is number => v !== undefined);
                    const rowAvg = vals.length ? round1(avg(vals)) : null;
                    return (
                      <tr key={st.id} className="hover:bg-[var(--surface-2)]/50">
                        <td className="sticky left-0 z-10 bg-[var(--surface)] px-3 py-1.5 border-r border-[var(--line)] font-semibold whitespace-nowrap">
                          <div>{st.name}</div>
                          <div className="text-[10px] font-mono text-[var(--muted)]">{st.examNo || st.admNo}</div>
                        </td>
                        {broadsheetColumns.map((col) => {
                          const sid = col.subject?.id;
                          const draftKey = sid ? `${st.id}|${sid}` : '';
                          const savedVal = sid ? markMatrix[st.id]?.[sid] : undefined;
                          const displayVal =
                            draftKey && drafts[draftKey] !== undefined
                              ? drafts[draftKey]
                              : savedVal !== undefined
                                ? String(savedVal)
                                : '';
                          const isDirty =
                            Boolean(draftKey) &&
                            drafts[draftKey] !== undefined &&
                            drafts[draftKey].trim() !== (savedVal !== undefined ? String(savedVal) : '');
                          return (
                            <td
                              key={col.code}
                              className="p-1 border-r border-[var(--line)] bg-slate-100/70 dark:bg-slate-800/35 text-center"
                            >
                              {sid ? (
                                <input
                                  type="number"
                                  min={0}
                                  max={100}
                                  value={displayVal}
                                  onChange={(e) => handleDraftChange(st.id, e.target.value, sid)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      void saveScore(st.id, displayVal, sid);
                                    }
                                  }}
                                  aria-label={`${st.name} ${col.code}`}
                                  className={`w-12 px-1 py-1 rounded border text-center font-bold tabular-nums outline-none ${
                                    isDirty
                                      ? 'border-amber-500 bg-amber-100/80 dark:bg-amber-900/40'
                                      : 'border-transparent focus:border-[var(--navy)] bg-transparent focus:bg-[var(--surface)]'
                                  }`}
                                />
                              ) : (
                                <span className="text-[var(--muted)]">—</span>
                              )}
                            </td>
                          );
                        })}
                        <td className="px-2 py-1.5 text-center font-extrabold tabular-nums">
                          {rowAvg !== null ? `${rowAvg}%` : '—'}
                        </td>
                      </tr>
                    );
                  })
                )}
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
                  'All entered broadsheet scores are saved.'
                )}
              </div>
              <button
                type="button"
                disabled={savingResults || !effectiveClassId}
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
        </>
      ) : (
        <>
          <div className="sis-callout">
            <strong>{scale.custom ? 'Custom subject scale' : 'School grading scale'}:</strong> Pass mark{' '}
            <b>{scale.passMark}%</b> ·{' '}
            {scale.bands.map((b) => `${b.grade} (${b.min}–${b.max}%)`).join(' · ')}.{' '}
            <span className="text-[var(--muted)]">Teacher: {assignedTeacher}</span>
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
                  <th className="text-left">Teacher</th>
                </tr>
              </thead>
              <tbody>
                {students.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-6 text-center text-[var(--muted)]">
                      No students enrolled in this class yet.
                    </td>
                  </tr>
                ) : (
                  students.map((st) => {
                    const draftKey = `${st.id}|${effectiveSubjectId}`;
                    const savedScore = existingMarks[st.id];
                    const displayVal =
                      drafts[draftKey] !== undefined
                        ? drafts[draftKey]
                        : savedScore !== undefined
                          ? String(savedScore)
                          : '';
                    const isDirty =
                      drafts[draftKey] !== undefined &&
                      drafts[draftKey].trim() !== (savedScore !== undefined ? String(savedScore) : '');
                    const liveScore = effectiveSingleMarks[st.id];
                    const band = liveScore !== undefined ? bandFor(state, liveScore, effectiveSubjectId) : null;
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
                            onChange={(e) => handleDraftChange(st.id, e.target.value)}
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
                        <td className="text-xs text-[var(--muted)]">{assignedTeacher}</td>
                      </tr>
                    );
                  })
                )}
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
                disabled={savingResults || !effectiveClassId}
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
        </>
      )}

      {/* Broadsheet Multi-Subject Upload Modal */}
      <Modal
        open={broadsheetOpen}
        title={`Upload Results Broadsheet · ${activeClass?.name || ''} (${filters.term} ${filters.year})`}
        onClose={() => setBroadsheetOpen(false)}
        maxWidth="max-w-5xl"
      >
        <div className="space-y-3 text-sm">
          <div className="p-3 rounded-lg bg-[var(--surface-2)] border border-[var(--line)] text-xs space-y-1.5">
            <div className="font-bold">Required column arrangement (Header row optional):</div>
            <div className="font-mono text-[11px] text-[var(--navy)] dark:text-sky-300 overflow-x-auto whitespace-nowrap py-1">
              NAME OF STUDENT | {BROADSHEET_COLUMNS.map((c) => c.code).join(' | ')}
            </div>
            <div className="text-[var(--muted)]">
              Copy and paste directly from Excel/Google Sheets or upload a CSV file. Blank cells or dashes (<code>-</code>) are skipped without clearing other subjects.
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-[var(--line)] bg-[var(--surface-2)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              Choose CSV / TSV File
              <input
                type="file"
                accept=".csv,.tsv,.txt"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (!f) return;
                  const r = new FileReader();
                  r.onload = () => setBroadsheetText(String(r.result || ''));
                  r.readAsText(f);
                }}
              />
            </label>
            <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={createMissingStudents}
                onChange={(e) => setCreateMissingStudents(e.target.checked)}
                className="rounded"
              />
              Auto-enroll unrecognized student names into {activeClass?.name || 'this class'}
            </label>
          </div>

          <textarea
            rows={7}
            value={broadsheetText}
            onChange={(e) => setBroadsheetText(e.target.value)}
            placeholder={`NAME OF STUDENT\tAGRI\tBIO\tB/K\tBUS\tCHICH\tCHEM\tCOMP\tENG\tGEO\tHIS\tFRE\tMAT\tMAD\tPHY\tRME\nCHIKONDI PHIRI\t82\t88\t79\t\t84\t86\t90\t91\t85\t\t\t92\t\t87\t`}
            className="w-full p-3 rounded-lg border border-[var(--line)] bg-[var(--surface-2)] font-mono text-xs"
          />

          {broadsheetText.trim() && (
            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-2)] p-3 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-3 font-semibold">
                  <span className="text-emerald-600 dark:text-emerald-400">
                    Matched students: {broadsheetPreview.matchedRows.length} ({broadsheetPreview.totalMarks} marks)
                  </span>
                  {broadsheetPreview.unmatchedRows.length > 0 && (
                    <span className={createMissingStudents ? 'text-sky-600 dark:text-sky-400' : 'text-amber-600 dark:text-amber-400'}>
                      {createMissingStudents ? 'Will auto-enroll' : 'Unmatched names'}: {broadsheetPreview.unmatchedRows.length}
                    </span>
                  )}
                  <span className="text-[var(--muted)]">
                    Mode: {broadsheetPreview.hasHeader ? 'Header row matched' : 'Standard PDF column order'}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap gap-1">
                {broadsheetPreview.mappedColumns
                  .filter((c) => c.subject)
                  .map((c) => (
                    <span
                      key={`${c.colIndex}-${c.code}`}
                      className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-mono text-[10px] font-bold"
                    >
                      {c.code}
                    </span>
                  ))}
                {broadsheetPreview.unmappedHeaders.length > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px]">
                    Ignored cols: {broadsheetPreview.unmappedHeaders.join(', ')}
                  </span>
                )}
              </div>

              {broadsheetPreview.invalidCells.length > 0 && (
                <div className="text-[11px] text-red-600 font-semibold">
                  Invalid scores skipped (must be 0–100): {broadsheetPreview.invalidCells.slice(0, 5).join(', ')}
                  {broadsheetPreview.invalidCells.length > 5 ? ` (+${broadsheetPreview.invalidCells.length - 5} more)` : ''}
                </div>
              )}

              {(broadsheetPreview.matchedRows.length > 0 ||
                (createMissingStudents && broadsheetPreview.unmatchedRows.length > 0)) && (
                <div className="max-h-52 overflow-auto border border-[var(--line)] rounded-lg bg-[var(--surface)]">
                  <table className="w-full text-[11px] border-collapse">
                    <thead>
                      <tr className="bg-[var(--surface-2)] border-b border-[var(--line)]">
                        <th className="text-left px-2 py-1.5 font-bold sticky left-0 bg-[var(--surface-2)]">
                          NAME OF STUDENT
                        </th>
                        {broadsheetPreview.mappedColumns
                          .filter((c) => c.subject)
                          .map((c) => (
                            <th key={c.colIndex} className="px-1.5 py-1.5 text-center font-bold">
                              {c.code}
                            </th>
                          ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--line)]">
                      {broadsheetPreview.matchedRows.slice(0, 15).map((r) => (
                        <tr key={r.student.id}>
                          <td className="px-2 py-1 font-semibold whitespace-nowrap sticky left-0 bg-[var(--surface)]">
                            {r.student.name}
                          </td>
                          {broadsheetPreview.mappedColumns
                            .filter((c) => c.subject)
                            .map((c) => {
                              const found = r.entries.find((e) => e.subjectId === c.subject!.id);
                              return (
                                <td key={c.colIndex} className="px-1.5 py-1 text-center tabular-nums">
                                  {found ? found.score : '—'}
                                </td>
                              );
                            })}
                        </tr>
                      ))}
                      {createMissingStudents &&
                        broadsheetPreview.unmatchedRows.slice(0, 10).map((r, idx) => (
                          <tr key={`new-${idx}`} className="bg-sky-500/5">
                            <td className="px-2 py-1 font-semibold whitespace-nowrap sticky left-0 bg-[var(--surface)]">
                              {r.rawName} <span className="text-[9px] text-sky-600 font-bold">(NEW)</span>
                            </td>
                            {broadsheetPreview.mappedColumns
                              .filter((c) => c.subject)
                              .map((c) => {
                                const found = r.entries.find((e) => e.subjectId === c.subject!.id);
                                return (
                                  <td key={c.colIndex} className="px-1.5 py-1 text-center tabular-nums">
                                    {found ? found.score : '—'}
                                  </td>
                                );
                              })}
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setBroadsheetOpen(false)}
              className="px-4 py-2 rounded-lg border border-[var(--line)] font-semibold cursor-pointer"
            >
              {tr('Cancel', lang)}
            </button>
            <button
              type="button"
              disabled={
                uploadingBroadsheet ||
                (broadsheetPreview.matchedRows.length === 0 &&
                  (!createMissingStudents || broadsheetPreview.unmatchedRows.length === 0))
              }
              onClick={handleUploadBroadsheet}
              className="px-4 py-2 rounded-lg bg-[var(--navy)] text-white font-bold cursor-pointer disabled:opacity-50"
            >
              {uploadingBroadsheet
                ? 'Uploading results...'
                : `Upload Results (${
                    broadsheetPreview.matchedRows.length +
                    (createMissingStudents ? broadsheetPreview.unmatchedRows.length : 0)
                  } students)`}
            </button>
          </div>
        </div>
      </Modal>

      <Modal open={pasteOpen} title="Paste marks from Excel" onClose={() => setPasteOpen(false)}>
        <div className="space-y-3 text-sm">
          <p className="text-xs text-[var(--muted)]">
            Paste two columns: Admission No, Exam No, or Student Name followed by Score (0–100).
          </p>
          <textarea
            rows={7}
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            placeholder={'CHIS/001\t84\nCHIS/002\t71'}
            className="w-full p-3 rounded-lg border border-[var(--line)] bg-[var(--surface-2)] font-mono text-xs"
          />

          {pasteText.trim() && (
            <div className="rounded-lg border border-[var(--line)] bg-[var(--surface-2)] p-3 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                <span className="text-emerald-600 dark:text-emerald-400">
                  Matched rows: {pastePreview.matched.length}
                </span>
                {pastePreview.unmatched.length > 0 && (
                  <span className="text-amber-600 dark:text-amber-400">
                    Unmatched / invalid: {pastePreview.unmatched.length}
                  </span>
                )}
              </div>
              {pastePreview.matched.length > 0 && (
                <div className="max-h-32 overflow-y-auto divide-y divide-[var(--line)] border-t border-[var(--line)] pt-1">
                  {pastePreview.matched.slice(0, 8).map((m) => (
                    <div key={m.student.id} className="py-1 flex justify-between">
                      <span>
                        {m.student.name} <span className="text-[var(--muted)] font-mono">({m.student.admNo})</span>
                      </span>
                      <span className="font-bold">{m.score}%</span>
                    </div>
                  ))}
                  {pastePreview.matched.length > 8 && (
                    <div className="py-1 text-[var(--muted)]">+{pastePreview.matched.length - 8} more rows...</div>
                  )}
                </div>
              )}
              {pastePreview.unmatched.length > 0 && (
                <div className="text-[11px] text-amber-700 dark:text-amber-300">
                  Ignored: {pastePreview.unmatched.slice(0, 5).join(', ')}
                  {pastePreview.unmatched.length > 5 ? '...' : ''}
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setPasteOpen(false)}
              className="px-4 py-2 rounded-lg border border-[var(--line)] font-semibold cursor-pointer"
            >
              {tr('Cancel', lang)}
            </button>
            <button
              type="button"
              disabled={pastePreview.matched.length === 0}
              onClick={handlePasteMarks}
              className="px-4 py-2 rounded-lg bg-[var(--navy)] text-white font-semibold cursor-pointer disabled:opacity-50"
            >
              Save {pastePreview.matched.length || ''} marks
            </button>
          </div>
        </div>
      </Modal>

      <ConfirmModal
        open={clearConfirm}
        title="Clear subject scores"
        message="Clear all scores for this class, subject, and term? A backup will be saved automatically."
        confirmLabel="Clear scores"
        danger
        onCancel={() => setClearConfirm(false)}
        onConfirm={async () => {
          if (!effectiveClassId || !effectiveSubjectId) {
            setClearConfirm(false);
            return;
          }
          try {
            const next = await api.clearMarks({
              classId: effectiveClassId,
              subjectId: effectiveSubjectId,
              term: filters.term,
              year: filters.year,
              examType: filters.examType,
            });
            onState(next);
            onToast('Subject scores cleared.');
          } catch (err) {
            onToast(err instanceof Error ? err.message : 'Could not clear marks.', 'err');
          } finally {
            setClearConfirm(false);
          }
        }}
      />
    </div>
  );
}

export function ReportCardsView({
  state,
  filters,
  onChangeFilters,
  onState,
  onToast,
  onPrintCards,
  lang,
}: {
  state: PortalState;
  filters: FilterState;
  onChangeFilters: (next: FilterState) => void;
  onState: (next: PortalState) => void;
  onToast: (text: string, tone?: 'ok' | 'err' | 'info') => void;
  onPrintCards: (students: Student[]) => void;
  lang: Lang;
}) {
  const effectiveClassId =
    filters.classId === 'all' || !state.data.classes.some((c) => c.id === filters.classId)
      ? state.data.classes[0]?.id || ''
      : filters.classId;
  const ranked = useMemo(
    () => (effectiveClassId ? computeRanking(state, effectiveClassId, filters, lang) : []),
    [state, effectiveClassId, filters, lang]
  );

  const [singleStudent, setSingleStudent] = useState<Student | null>(null);
  const [remarkEdit, setRemarkEdit] = useState<{
    student: Student;
    teacher: string;
    head: string;
  } | null>(null);
  const [resetConfirm, setResetConfirm] = useState(false);
  const [deleteCardId, setDeleteCardId] = useState<{ id: string; name: string } | null>(null);
  const [sendingParents, setSendingParents] = useState(false);
  const [dispatchModal, setDispatchModal] = useState<ResultDispatchRecord | null>(null);
  const [phonePrompt, setPhonePrompt] = useState<{
    student: Student;
    message: string;
    phone: string;
  } | null>(null);
  const [waQueueIndex, setWaQueueIndex] = useState(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [savingIndividualPdfs, setSavingIndividualPdfs] = useState(false);

  const publishedSchoolCount = useMemo(
    () =>
      state.data.reportCards.filter(
        (c) =>
          c.status === 'published' &&
          c.term === filters.term &&
          c.year === filters.year &&
          c.examType === filters.examType
      ).length,
    [state.data.reportCards, filters.term, filters.year, filters.examType]
  );

  const latestDispatch = state.data.dispatches?.[0] || null;

  function buildStudentPdfInput(
    student: Student,
    positionText: string,
    card?: { examName?: string; remarks?: { teacher?: string; head?: string } } | null
  ) {
    const sum = computeSummary(state, student, filters, lang);
    const cls = state.data.classes.find((c) => c.id === student.classId);
    const grading = state.school.settings.grading || DEFAULT_GRADING;
    const passMark = state.school.settings.passMark || 40;
    return {
      schoolName: state.school.name,
      motto: state.school.motto,
      contactLine: state.school.settings.contactLine,
      headteacher: state.school.headteacher,
      studentName: student.name,
      admNo: student.admNo,
      examNo: student.examNo,
      className: cls?.name || 'Class',
      level: cls?.level || 1,
      term: filters.term,
      year: filters.year,
      examType: filters.examType,
      examName: card?.examName || state.school.settings.examName,
      positionText,
      points: sum.points,
      average: sum.average,
      passedCount: sum.passedCount,
      passMark,
      awardStatus: sum.status,
      awardReason: sum.reason,
      qualified: sum.qualified,
      rows: sum.rows.map((row) => ({
        subject: row.subject,
        score: row.score,
        grade: row.band?.grade || '—',
        remark: row.band?.label || '',
        counted: row.counted,
        passed: row.passed,
        teacher: row.teacher || '',
      })),
      grading: grading.map((b) => ({ grade: b.grade, min: b.min, max: b.max, label: b.label })),
      teacherRemark: card?.remarks?.teacher || classTeacherRemark(sum.points, lang),
      headRemark: card?.remarks?.head || headRemark(sum, lang),
      classTeacherName: cls?.teacherId
        ? state.data.teachers.find((t) => t.id === cls.teacherId)?.name || 'Class Teacher'
        : 'Class Teacher',
      generatedDate: new Date().toLocaleDateString(),
    };
  }

  async function handleSendStudentWhatsAppPdf(
    student: Student,
    position: { position: number; of: number },
    card?: { examName?: string; remarks?: { teacher?: string; head?: string } } | null,
    overridePhone?: string
  ) {
    const parentRec = state.data.parents.find((p) => p.studentId === student.id);
    const rawPhone = overridePhone ?? student.parentPhone ?? parentRec?.phone ?? '';
    const msg = buildStudentWhatsAppMessage(state, student, filters, position, card?.remarks);
    const waDigits = formatWhatsAppPhone(rawPhone);
    if (!waDigits && !overridePhone) {
      setPhonePrompt({
        student,
        message: msg,
        phone: '',
      });
      return;
    }

    const pdfInput = buildStudentPdfInput(student, `${position.position}/${position.of}`, card);
    const pdfBuf = buildReportCardPdfArrayBuffer(pdfInput);
    const fileName = reportCardPdfFileName(student.name, filters.term, filters.year);
    const res = await shareOrDownloadPdfForWhatsApp({
      pdfBuffer: pdfBuf,
      fileName,
      title: `${student.name} · ${filters.term} Report Card PDF`,
      text: msg,
      waDigits,
    });
    if (res === 'shared') {
      onToast(`PDF Report Card shared via WhatsApp for ${student.name}.`, 'ok');
    } else if (res === 'downloaded') {
      onToast(`PDF saved (${fileName}). Attach/send it in WhatsApp!`, 'ok');
    }
  }

  function handleDownloadAndSendWhatsApp(r: (typeof ranked)[number], card?: any) {
    void handleSendStudentWhatsAppPdf(r.student, { position: r.position, of: r.of }, card);
  }

  function buildCombinedPdfData(scope: 'class' | 'school') {
    const targetClasses =
      scope === 'class'
        ? state.data.classes.filter((c) => c.id === effectiveClassId)
        : state.data.classes;

    const inputs: ReturnType<typeof buildStudentPdfInput>[] = [];
    for (const cls of targetClasses) {
      const clsRanked = computeRanking(state, cls.id, filters, lang);
      for (const r of clsRanked) {
        const card = state.data.reportCards.find(
          (c) =>
            c.studentId === r.student.id &&
            c.term === filters.term &&
            c.year === filters.year &&
            c.examType === filters.examType
        );
        if (scope === 'school' && card?.status !== 'published') continue;
        inputs.push(buildStudentPdfInput(r.student, `${r.position}/${r.of}`, card));
      }
    }
    const scopeName =
      scope === 'class'
        ? state.data.classes.find((c) => c.id === effectiveClassId)?.name || 'Class'
        : state.school.name || 'MARANATHA_GIRLS_ACADEMY';
    const fileName = combinedReportCardsPdfFileName(scopeName, filters.term, filters.year);
    return { inputs, fileName, scopeName };
  }

  async function handleSendAllCardsPdfAtOnce(scope: 'class' | 'school') {
    const { inputs, fileName, scopeName } = buildCombinedPdfData(scope);
    if (!inputs.length) {
      onToast(
        scope === 'school'
          ? 'Please publish report cards first before sending all cards as PDF.'
          : 'No students found in this class.',
        'err'
      );
      return;
    }
    const pdfBuf = buildMultiReportCardsPdfArrayBuffer(inputs);
    const summaryMsg =
      `*${state.school.name || 'MARANATHA GIRLS ACADEMY'}*\n` +
      `Official Report Cards Pack (${inputs.length} student cards in 1 PDF)\n` +
      `${scopeName} · ${filters.term} (${filters.year}) · ${filters.examType}\n` +
      `Please find the attached PDF document containing all ${inputs.length} report cards.`;
    const res = await shareOrDownloadPdfForWhatsApp({
      pdfBuffer: pdfBuf,
      fileName,
      title: `${scopeName} Report Cards (${inputs.length} Pages PDF)`,
      text: summaryMsg,
    });
    if (res === 'shared') {
      onToast(`Sent ${inputs.length} report cards at once in 1 PDF via WhatsApp.`, 'ok');
    } else if (res === 'downloaded') {
      onToast(`Combined ${inputs.length}-card PDF downloaded (${fileName}). Select the WhatsApp recipient & attach it!`, 'ok');
    }
  }

  function handleDownloadCombinedPdf(scope: 'class' | 'school') {
    const { inputs, fileName } = buildCombinedPdfData(scope);
    if (!inputs.length) {
      onToast(
        scope === 'school' ? 'No published report cards found to export.' : 'No students found in this class.',
        'err'
      );
      return;
    }
    const pdfBuf = buildMultiReportCardsPdfArrayBuffer(inputs);
    triggerPdfDownload(pdfBuf, fileName);
    onToast(`Downloaded 1 combined PDF with ${inputs.length} report card(s).`, 'ok');
  }

  function buildIndividualPdfEntries(scope: 'class' | 'school', onlyPublished = false) {
    const targetClasses =
      scope === 'class'
        ? state.data.classes.filter((c) => c.id === effectiveClassId)
        : state.data.classes;
    const usedNames = new Set<string>();
    const entries: Array<{ name: string; data: Uint8Array }> = [];

    for (const cls of targetClasses) {
      const clsRanked = computeRanking(state, cls.id, filters, lang);
      const clsSafe = cls.name.replace(/[^a-z0-9_-]+/gi, '_').replace(/^_+|_+$/g, '') || 'Class';
      for (const r of clsRanked) {
        const card = state.data.reportCards.find(
          (c) =>
            c.studentId === r.student.id &&
            c.term === filters.term &&
            c.year === filters.year &&
            c.examType === filters.examType
        );
        if (onlyPublished && card?.status !== 'published') continue;
        const pdfInput = buildStudentPdfInput(r.student, `${r.position}/${r.of}`, card);
        const buf = buildReportCardPdfArrayBuffer(pdfInput);
        const baseName = reportCardPdfFileName(r.student.name, filters.term, filters.year);
        let fileName = scope === 'school' ? `${clsSafe}_${baseName}` : baseName;
        if (usedNames.has(fileName.toLowerCase())) {
          const uniqueTag = (r.student.examNo || r.student.admNo || r.student.id).replace(/[^a-z0-9_-]+/gi, '');
          fileName = fileName.replace(/\.pdf$/i, `_${uniqueTag}.pdf`);
        }
        usedNames.add(fileName.toLowerCase());
        entries.push({ name: fileName, data: new Uint8Array(buf) });
      }
    }

    const scopeLabel =
      scope === 'class'
        ? (state.data.classes.find((c) => c.id === effectiveClassId)?.name || 'Class').replace(/[^a-z0-9_-]+/gi, '_')
        : (state.school.name || 'MARANATHA_GIRLS_ACADEMY').replace(/[^a-z0-9_-]+/gi, '_');
    const termSafe = filters.term.replace(/[^a-z0-9_-]+/gi, '_');
    const yearSafe = filters.year.replace(/[^a-z0-9_-]+/gi, '_');
    const zipName = `${scopeLabel}_${termSafe}_${yearSafe}_Individual_ReportCards.zip`;
    return { entries, zipName };
  }

  function downloadZipEntries(entries: Array<{ name: string; data: Uint8Array }>, zipName: string) {
    const zipBlob = createZipBlob(entries);
    const url = URL.createObjectURL(zipBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = zipName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  async function handleSaveAllIndividualPdfs(scope: 'class' | 'school', mode: 'zip' | 'folder' = 'zip', onlyPublished = false) {
    setSavingIndividualPdfs(true);
    try {
      const { entries, zipName } = buildIndividualPdfEntries(scope, onlyPublished);
      if (!entries.length) {
        onToast(
          onlyPublished
            ? 'No published report cards found to export.'
            : 'No active students found to generate PDFs for.',
          'err'
        );
        return;
      }

      if (mode === 'folder') {
        const picker = (window as unknown as {
          showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<{
            getFileHandle: (name: string, opts: { create: boolean }) => Promise<{
              createWritable: () => Promise<{
                write: (data: Uint8Array) => Promise<void>;
                close: () => Promise<void>;
              }>;
            }>;
          }>;
        }).showDirectoryPicker;

        if (typeof picker === 'function') {
          try {
            const dirHandle = await picker({ mode: 'readwrite' });
            for (const entry of entries) {
              const fh = await dirHandle.getFileHandle(entry.name, { create: true });
              const writable = await fh.createWritable();
              await writable.write(entry.data);
              await writable.close();
            }
            onToast(`Saved ${entries.length} individual PDF report card(s) directly to your selected folder!`, 'ok');
            return;
          } catch (err) {
            if (err instanceof Error && err.name === 'AbortError') {
              onToast('Folder selection cancelled.', 'info');
              return;
            }
            // Fall back to ZIP archive if directory write is restricted
          }
        }
        downloadZipEntries(entries, zipName);
        onToast(`Saved ${entries.length} individual PDF report card(s) to device storage (${zipName}).`, 'ok');
        return;
      }

      downloadZipEntries(entries, zipName);
      onToast(`Generated & saved ${entries.length} individual PDF report card(s) in ${zipName}.`, 'ok');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not generate individual PDFs.', 'err');
    } finally {
      setSavingIndividualPdfs(false);
    }
  }

  async function handleSendDispatchRecipientPdf(rec: ResultDispatchRecord['recipients'][number]) {
    const student = state.data.students.find((s) => s.id === rec.studentId);
    if (!student) {
      onToast('Student record not found.', 'err');
      return;
    }
    const card = state.data.reportCards.find(
      (c) =>
        c.studentId === student.id &&
        c.term === filters.term &&
        c.year === filters.year &&
        c.examType === filters.examType
    );
    const posParts = String(rec.positionText || '1/1').split('/');
    const position = Number(posParts[0]) || card?.position || 1;
    const of = Number(posParts[1]) || card?.of || 1;
    await handleSendStudentWhatsAppPdf(student, { position, of }, card, rec.parentPhone);
  }

  function buildCardPayload(r: (typeof ranked)[number], status: 'draft' | 'published') {
    const existing = state.data.reportCards.find(
      (c) =>
        c.studentId === r.student.id &&
        c.term === filters.term &&
        c.year === filters.year &&
        c.examType === filters.examType
    );
    return {
      studentId: r.student.id,
      classId: r.student.classId,
      term: filters.term,
      year: filters.year,
      examType: filters.examType,
      examName: state.school.settings.examName,
      position: r.position,
      of: r.of,
      points: r.sum.points,
      status,
      remarks: existing?.remarks?.edited
        ? existing.remarks
        : {
            teacher: classTeacherRemark(r.sum.points, lang),
            head: headRemark(r.sum, lang),
          },
    };
  }

  async function generateAndSave(status: 'draft' | 'published') {
    if (!ranked.length) {
      onToast('No students in this class yet.', 'err');
      return;
    }
    const cards = ranked.map((r) => buildCardPayload(r, status));
    try {
      const next = await api.upsertReportCards({
        cards,
        actionLabel: status === 'published' ? 'Publish class report cards' : 'Generate class report cards',
        detail: `${ranked.length} students · ${filters.term} ${filters.year}`,
      });
      onState(next);
      onToast(status === 'published' ? 'Report cards published.' : 'Draft report cards generated.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Operation failed.', 'err');
    }
  }

  async function publishAllClasses() {
    const allCards = state.data.classes.flatMap((c) => {
      const list = computeRanking(state, c.id, filters, lang);
      return list.map((r) => buildCardPayload(r, 'published'));
    });
    if (!allCards.length) {
      onToast('No students found to publish.', 'err');
      return;
    }
    try {
      const next = await api.upsertReportCards({
        cards: allCards,
        actionLabel: 'Publish all school report cards',
        detail: `${allCards.length} students across ${state.data.classes.length} classes · ${filters.term} ${filters.year}`,
      });
      onState(next);
      onToast(`Published ${allCards.length} report cards across all classes.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Publish failed.', 'err');
    }
  }

  async function toggleSingleCard(r: (typeof ranked)[number], nextStatus: 'draft' | 'published') {
    try {
      const next = await api.upsertReportCards({
        cards: [buildCardPayload(r, nextStatus)],
        actionLabel: nextStatus === 'published' ? 'Publish report card' : 'Generate/unpublish report card',
        detail: `${r.student.name} · ${filters.term} ${filters.year}`,
      });
      onState(next);
      onToast(
        nextStatus === 'published'
          ? `${r.student.name}'s report card published.`
          : `${r.student.name}'s report card saved as draft.`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Action failed.', 'err');
    }
  }

  async function handleSendPublishedToAllParents() {
    setSendingParents(true);
    try {
      const res = await api.sendPublishedResultsToParents({
        term: filters.term,
        year: filters.year,
        examType: filters.examType,
        classId: 'all',
      });
      onState(res.state);
      setDispatchModal(res.dispatch);
      const waSent = res.dispatch.whatsappSentCount || 0;
      onToast(
        `1-Click Direct PDF Delivery: ${res.dispatch.totalPublished} card(s) sent (Portal PDFs: ${res.dispatch.portalNotifiedCount}${
          waSent > 0 ? `, WhatsApp Direct PDFs: ${waSent}` : ''
        }${res.dispatch.emailedCount > 0 ? `, Email PDFs: ${res.dispatch.emailedCount}` : ''}).`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not send results to parents.', 'err');
    } finally {
      setSendingParents(false);
    }
  }

  // Full-page single report card view (matches HTML workflow)
  if (singleStudent) {
    const r = ranked.find((x) => x.student.id === singleStudent.id);
    const card = state.data.reportCards.find(
      (c) =>
        c.studentId === singleStudent.id &&
        c.term === filters.term &&
        c.year === filters.year &&
        c.examType === filters.examType
    );
    const isDraftOrNew = !card || card.status !== 'published';
    const singleParentRec = state.data.parents.find((p) => p.studentId === singleStudent.id);
    const singleStudentPhone = singleStudent.parentPhone || singleParentRec?.phone || '';
    const singleWaPhone = formatWhatsAppPhone(singleStudentPhone);
    const singleMsg = r
      ? buildStudentWhatsAppMessage(
          state,
          singleStudent,
          filters,
          { position: r.position, of: r.of },
          card?.remarks
        )
      : '';
    const singleWaHref = singleWaPhone ? `https://wa.me/${singleWaPhone}?text=${encodeURIComponent(singleMsg)}` : '';

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 bg-[var(--surface)] border border-[var(--line)] rounded-xl p-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSingleStudent(null)}
              className="px-3.5 py-2 rounded-lg text-xs font-semibold border border-[var(--line)] bg-[var(--surface-2)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer"
            >
              &larr; Back to class list
            </button>
            <span className="text-sm font-bold">{singleStudent.name}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {r && (
              <button
                type="button"
                onClick={() => toggleSingleCard(r, card?.status === 'published' ? 'draft' : 'published')}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                  card?.status === 'published'
                    ? 'border border-[var(--line)] bg-[var(--surface-2)]'
                    : 'bg-emerald-600 text-white hover:bg-emerald-700'
                }`}
              >
                {card?.status === 'published' ? 'Unpublish card' : 'Publish card'}
              </button>
            )}
            {r && (
              <button
                type="button"
                onClick={() =>
                  setRemarkEdit({
                    student: r.student,
                    teacher: card?.remarks?.teacher || classTeacherRemark(r.sum.points, lang),
                    head: card?.remarks?.head || headRemark(r.sum, lang),
                  })
                }
                className="px-3.5 py-2 rounded-lg text-xs font-semibold border border-[var(--line)] bg-[var(--surface-2)] cursor-pointer"
              >
                Edit remarks
              </button>
            )}
            {r && card?.status === 'published' && (
              <button
                type="button"
                onClick={() => handleDownloadAndSendWhatsApp(r, card)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold bg-[#25D366] text-slate-950 hover:bg-[#20ba5a] cursor-pointer shadow-sm"
                title="Download PDF report card & open WhatsApp"
              >
                <MessageSquare className="w-3.5 h-3.5 fill-current" />
                PDF &amp; WhatsApp
              </button>
            )}
            <button
              type="button"
              onClick={() => onPrintCards([singleStudent])}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[var(--navy)] text-white hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              {tr('Print / Save PDF', lang)}
            </button>
          </div>
        </div>

        {isDraftOrNew && (
          <div className="sis-callout warn">
            This report card is a <strong>{card ? 'draft' : 'unsaved preview'}</strong> — it is not visible in the student or parent portal until published.
          </div>
        )}

        <ReportCardSheet
          state={state}
          student={singleStudent}
          term={filters.term}
          year={filters.year}
          examType={filters.examType}
          lang={lang}
        />

        {/* Remarks edit modal when opened from single view */}
        <Modal
          open={Boolean(remarkEdit)}
          title={remarkEdit ? `Edit remarks · ${remarkEdit.student.name}` : ''}
          onClose={() => setRemarkEdit(null)}
        >
          {remarkEdit && (
            <RemarksModalBody
              state={state}
              filters={filters}
              lang={lang}
              remarkEdit={remarkEdit}
              onChange={setRemarkEdit}
              onClose={() => setRemarkEdit(null)}
              onState={onState}
              onToast={onToast}
            />
          )}
        </Modal>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <FilterBar
        state={state}
        filters={{ ...filters, classId: effectiveClassId }}
        onChange={onChangeFilters}
        lang={lang}
      />

      <div className="flex flex-wrap gap-2 bg-[var(--surface)] border border-[var(--line)] rounded-xl p-3">
        <button
          type="button"
          onClick={() => generateAndSave('draft')}
          className="px-3.5 py-2 rounded-lg text-xs font-semibold border border-[var(--line)] bg-[var(--surface-2)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer"
        >
          Generate drafts
        </button>
        <button
          type="button"
          onClick={() => generateAndSave('published')}
          className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer"
        >
          Publish class cards
        </button>
        <button
          type="button"
          onClick={publishAllClasses}
          className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-[var(--navy)] text-white hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer"
        >
          Publish all classes
        </button>
        <button
          type="button"
          onClick={async () => {
            try {
              const res = await api.createDemoGuardianCard('0993278993');
              onState(res.state);
              onToast(res.message, 'ok');
            } catch (err) {
              onToast(err instanceof Error ? err.message : 'Could not create demo card.', 'err');
            }
          }}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-[var(--line)] bg-[var(--surface-2)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer"
          title="Create or reset demo report card for guardian 0993278993"
        >
          Demo card (0993278993)
        </button>
        <button
          type="button"
          disabled={ranked.length === 0 || savingIndividualPdfs}
          onClick={() => void handleSaveAllIndividualPdfs('class', 'zip')}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer disabled:opacity-50 shadow-sm"
          title="Generate every student's individual PDF report card in this class and save to device storage"
        >
          <Archive className="w-3.5 h-3.5" />
          {savingIndividualPdfs ? 'Generating PDFs...' : 'Save Class Individual PDFs (ZIP)'}
        </button>
        <button
          type="button"
          disabled={state.data.students.filter((s) => s.status !== 'archived').length === 0 || savingIndividualPdfs}
          onClick={() => void handleSaveAllIndividualPdfs('school', 'folder')}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold bg-[#0f2d52] text-white hover:bg-[#174075] cursor-pointer disabled:opacity-50 shadow-sm"
          title="Generate all students' individual PDF report cards across the school and save directly to a device folder (or ZIP archive)"
        >
          <FolderDown className="w-3.5 h-3.5" />
          Save All School Individual PDFs
        </button>
        <button
          type="button"
          disabled={ranked.length === 0}
          onClick={() => void handleSendAllCardsPdfAtOnce('class')}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold bg-[#25D366] text-slate-950 hover:bg-[#20ba5a] cursor-pointer disabled:opacity-50 shadow-sm"
          title="Bundle all cards in this class into 1 PDF file and send on WhatsApp"
        >
          <MessageSquare className="w-3.5 h-3.5 fill-current" />
          Send Class Cards (1 PDF) on WhatsApp
        </button>
        <button
          type="button"
          disabled={ranked.length === 0}
          onClick={() => handleDownloadCombinedPdf('class')}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border border-[var(--line)] bg-[var(--surface-2)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer disabled:opacity-50"
          title="Download all cards in this class in one combined PDF file"
        >
          <Download className="w-3.5 h-3.5" />
          Save All as 1 PDF
        </button>
        <button
          type="button"
          disabled={sendingParents}
          onClick={handleSendPublishedToAllParents}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold bg-[#177f85] text-white hover:bg-[#126469] cursor-pointer disabled:opacity-50 shadow-sm"
          title="Automatically generate PDF report cards and send directly to parents without opening WhatsApp"
        >
          <Send className="w-3.5 h-3.5" />
          {sendingParents
            ? 'Delivering PDFs directly...'
            : `1-Click Send PDFs Direct to Parents (${publishedSchoolCount})`}
        </button>
        {latestDispatch && (
          <button
            type="button"
            onClick={() => setDispatchModal(latestDispatch)}
            className="px-3 py-2 rounded-lg text-xs font-semibold border border-[var(--line)] bg-[var(--surface-2)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer"
          >
            Last dispatch ({latestDispatch.totalPublished})
          </button>
        )}
        <button
          type="button"
          onClick={() => onPrintCards(ranked.map((r) => r.student))}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border border-[var(--line)] bg-[var(--surface-2)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer"
        >
          <Printer className="w-3.5 h-3.5" />
          {tr('Print / Save PDF', lang)} (Class)
        </button>
        <button
          type="button"
          onClick={() => setResetConfirm(true)}
          className="px-3.5 py-2 rounded-lg text-xs font-semibold border border-red-300 text-red-600 hover:bg-red-600 hover:text-white cursor-pointer ml-auto"
        >
          Reset class cards
        </button>
      </div>

      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl overflow-x-auto">
        <table className="sis-tbl">
          <thead>
            <tr>
              <th className="text-left">Pos</th>
              <th className="text-left">Student</th>
              <th className="text-center">Points</th>
              <th className="text-center">Average</th>
              <th className="text-left">Award</th>
              <th className="text-left">Card status</th>
              <th className="text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {ranked.map((r) => {
              const card = state.data.reportCards.find(
                (c) =>
                  c.studentId === r.student.id &&
                  c.term === filters.term &&
                  c.year === filters.year &&
                  c.examType === filters.examType
              );
              return (
                <tr key={r.student.id}>
                  <td className="font-bold tabular-nums">
                    {r.position}/{r.of}
                  </td>
                  <td className="font-semibold">{r.student.name}</td>
                  <td className="text-center">
                    <span className={`pill ${pillClass(r.sum.points)}`}>{r.sum.points ?? '—'}</span>
                  </td>
                  <td className="text-center font-semibold">{r.sum.average}%</td>
                  <td className="font-bold text-xs">{r.sum.status}</td>
                  <td>
                    <div className="flex flex-col items-start gap-0.5">
                      <span
                        className={`text-xs font-bold px-2 py-0.5 rounded capitalize ${
                          card?.status === 'published'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : card
                              ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              : 'bg-slate-500/15 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {card ? card.status : 'Not saved'}
                      </span>
                      {card?.lastSentToParentsAt && (
                        <span className="text-[10px] font-semibold text-[#177f85] dark:text-[#7ee2bc]">
                          Sent to parent · {fmtDateTime(card.lastSentToParentsAt)}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="text-right space-x-1 whitespace-nowrap">
                    {!card ? (
                      <button
                        type="button"
                        onClick={() => toggleSingleCard(r, 'draft')}
                        className="px-2.5 py-1 rounded text-xs font-semibold border border-[var(--line)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer"
                      >
                        Generate
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => toggleSingleCard(r, card.status === 'published' ? 'draft' : 'published')}
                        className={`px-2.5 py-1 rounded text-xs font-semibold cursor-pointer ${
                          card.status === 'published'
                            ? 'border border-[var(--line)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)]'
                            : 'bg-emerald-600 text-white hover:bg-emerald-700'
                        }`}
                      >
                        {card.status === 'published' ? 'Unpublish' : 'Publish'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setSingleStudent(r.student)}
                      className="px-2.5 py-1 rounded text-xs font-semibold border border-[var(--line)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer"
                    >
                      View
                    </button>
                    {card?.status === 'published' && (
                      <button
                        type="button"
                        onClick={() => handleDownloadAndSendWhatsApp(r, card)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-bold bg-[#25D366] text-slate-950 hover:bg-[#20ba5a] cursor-pointer shadow-xs"
                        title="Download PDF report card & open WhatsApp (1-click)"
                      >
                        <MessageSquare className="w-3 h-3 fill-current" />
                        PDF &amp; WhatsApp
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onPrintCards([r.student])}
                      className="px-2.5 py-1 rounded text-xs font-semibold border border-[var(--line)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer"
                    >
                      Print
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setRemarkEdit({
                          student: r.student,
                          teacher: card?.remarks?.teacher || classTeacherRemark(r.sum.points, lang),
                          head: card?.remarks?.head || headRemark(r.sum, lang),
                        })
                      }
                      className="px-2.5 py-1 rounded text-xs font-semibold border border-[var(--line)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer"
                    >
                      Remarks
                    </button>
                    {card && (
                      <button
                        type="button"
                        onClick={() => setDeleteCardId({ id: card.id, name: r.student.name })}
                        className="px-2 py-1 rounded text-xs font-semibold border border-red-300 text-red-600 hover:bg-red-600 hover:text-white cursor-pointer"
                      >
                        {tr('Delete', lang)}
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <Modal
        open={Boolean(remarkEdit)}
        title={remarkEdit ? `Edit remarks · ${remarkEdit.student.name}` : ''}
        onClose={() => setRemarkEdit(null)}
      >
        {remarkEdit && (
          <RemarksModalBody
            state={state}
            filters={filters}
            lang={lang}
            remarkEdit={remarkEdit}
            onChange={setRemarkEdit}
            onClose={() => setRemarkEdit(null)}
            onState={onState}
            onToast={onToast}
          />
        )}
      </Modal>

      <ConfirmModal
        open={Boolean(deleteCardId)}
        title="Delete report card"
        message={`Delete the saved report card for ${deleteCardId?.name}? Marks are preserved and you can regenerate it anytime.`}
        confirmLabel="Delete card"
        danger
        onCancel={() => setDeleteCardId(null)}
        onConfirm={async () => {
          if (!deleteCardId) return;
          try {
            const next = await api.deleteReportCard(deleteCardId.id);
            onState(next);
            onToast('Report card deleted.');
          } catch (err) {
            onToast(err instanceof Error ? err.message : 'Delete failed.', 'err');
          } finally {
            setDeleteCardId(null);
          }
        }}
      />

      <ConfirmModal
        open={resetConfirm}
        title="Reset class report cards"
        message={`Reset saved report cards for this class (${filters.term} ${filters.year})?`}
        confirmLabel="Reset cards"
        danger
        onCancel={() => setResetConfirm(false)}
        onConfirm={async () => {
          if (!effectiveClassId) {
            setResetConfirm(false);
            return;
          }
          try {
            const next = await api.resetClassReportCards({
              classId: effectiveClassId,
              term: filters.term,
              year: filters.year,
            });
            onState(next);
            onToast('Report cards reset.');
          } catch (err) {
            onToast(err instanceof Error ? err.message : 'Reset failed.', 'err');
          } finally {
            setResetConfirm(false);
          }
        }}
      />

      <Modal
        open={Boolean(dispatchModal)}
        title={
          dispatchModal
            ? `Parent results dispatch · ${dispatchModal.term} ${dispatchModal.year} (${dispatchModal.examType})`
            : ''
        }
        onClose={() => setDispatchModal(null)}
        maxWidth="max-w-4xl"
      >
        {dispatchModal && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
              <div className="p-3 rounded-lg bg-[var(--surface-2)] border border-[var(--line)]">
                <div className="text-[var(--muted)] font-semibold">Total PDFs</div>
                <div className="text-lg font-extrabold">{dispatchModal.totalPublished}</div>
              </div>
              <div className="p-3 rounded-lg bg-[var(--surface-2)] border border-[var(--line)]">
                <div className="text-[var(--muted)] font-semibold">WhatsApp Direct PDFs</div>
                <div className="text-lg font-extrabold text-[#16a34a] dark:text-[#4ade80]">
                  {dispatchModal.whatsappSentCount || 0}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-[var(--surface-2)] border border-[var(--line)]">
                <div className="text-[var(--muted)] font-semibold">Email PDFs Sent</div>
                <div className="text-lg font-extrabold text-sky-600 dark:text-sky-400">
                  {dispatchModal.emailedCount}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-[var(--surface-2)] border border-[var(--line)]">
                <div className="text-[var(--muted)] font-semibold">Portal PDF Inbox</div>
                <div className="text-lg font-extrabold text-emerald-600 dark:text-emerald-400">
                  {dispatchModal.portalNotifiedCount}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-[var(--surface-2)] border border-[var(--line)]">
                <div className="text-[var(--muted)] font-semibold">Missing Contact</div>
                <div className="text-lg font-extrabold text-amber-600 dark:text-amber-400">
                  {dispatchModal.missingContactCount}
                </div>
              </div>
            </div>

            <div className="text-xs text-[var(--muted)] bg-emerald-500/10 border border-emerald-500/25 rounded-lg p-3">
              Dispatched by <strong>{dispatchModal.by}</strong> on {fmtDateTime(dispatchModal.at)}. Official PDF report cards
              were generated directly on the server and delivered to every parent&apos;s{' '}
              <strong>Student/Parent Portal Inbox</strong> (plus automatically to{' '}
              <strong>WhatsApp Business Cloud</strong>, <strong>Parent Email PDF</strong>, or your{' '}
              <strong>Messaging Webhook</strong> when configured) — without opening WhatsApp.
            </div>

            <div className="p-3.5 rounded-xl bg-sky-500/10 border border-sky-500/30 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5 text-xs">
                <div className="font-bold text-sky-900 dark:text-sky-200 flex items-center gap-1.5">
                  <FileText className="w-4 h-4 text-sky-600 dark:text-sky-300" />
                  Save All Published PDF Report Cards to Device Storage
                </div>
                <div className="text-[var(--muted)]">
                  Download every student&apos;s individual PDF at once in a ZIP archive, save to a folder, or bundle into 1 PDF.
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={savingIndividualPdfs}
                  onClick={() => void handleSaveAllIndividualPdfs('school', 'zip', true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer disabled:opacity-50"
                >
                  <Archive className="w-3.5 h-3.5" />
                  Save Individual PDFs (ZIP)
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadCombinedPdf('school')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download 1 PDF
                </button>
                <button
                  type="button"
                  onClick={() => void handleSendAllCardsPdfAtOnce('school')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold bg-[#25D366] text-slate-950 hover:bg-[#20ba5a] cursor-pointer shadow-sm"
                >
                  <MessageSquare className="w-3.5 h-3.5 fill-current" />
                  Share 1 PDF on WhatsApp
                </button>
              </div>
            </div>

            {dispatchModal.recipients.length > 0 && (
              <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                    <MessageSquare className="w-4 h-4 fill-emerald-600 text-emerald-600" />
                    1-Click Individual PDF WhatsApp Queue
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-300">
                    Next up: <span className="font-bold">{dispatchModal.recipients[waQueueIndex]?.studentName || 'Finished'}</span>
                    {dispatchModal.recipients[waQueueIndex]?.parentPhone ? ` (${dispatchModal.recipients[waQueueIndex].parentPhone})` : ' (No phone)'}
                    {' · '}
                    <span className="font-medium text-[var(--muted)]">
                      {Math.min(waQueueIndex + 1, dispatchModal.recipients.length)} of {dispatchModal.recipients.length}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {(() => {
                    const currentRec = dispatchModal.recipients[waQueueIndex];
                    if (!currentRec) {
                      return (
                        <button
                          type="button"
                          onClick={() => setWaQueueIndex(0)}
                          className="px-3 py-1.5 rounded-lg text-xs font-bold border border-emerald-600 text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                        >
                          Restart queue
                        </button>
                      );
                    }
                    const qDigits = formatWhatsAppPhone(currentRec.parentPhone);
                    return (
                      <>
                        {qDigits ? (
                          <button
                            type="button"
                            onClick={() => {
                              void handleSendDispatchRecipientPdf(currentRec);
                              setWaQueueIndex((idx) => Math.min(idx + 1, dispatchModal.recipients.length));
                            }}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold bg-[#25D366] text-slate-950 hover:bg-[#20ba5a] cursor-pointer shadow-sm transition"
                          >
                            <MessageSquare className="w-3.5 h-3.5 fill-current" />
                            Send {currentRec.studentName} PDF on WhatsApp ({waQueueIndex + 1}/{dispatchModal.recipients.length}) →
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              const st = state.data.students.find((s) => s.id === currentRec.studentId);
                              if (st) {
                                setPhonePrompt({
                                  student: st,
                                  message: currentRec.message,
                                  phone: '',
                                });
                              }
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-500 text-slate-950 hover:bg-amber-600 cursor-pointer shadow-sm"
                          >
                            Enter phone &amp; send PDF
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setWaQueueIndex((idx) => (idx + 1) % dispatchModal.recipients.length)}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-2)] cursor-pointer"
                          title="Skip to next parent"
                        >
                          Skip
                        </button>
                      </>
                    );
                  })()}
                </div>
              </div>
            )}

            <div className="max-h-80 overflow-y-auto border border-[var(--line)] rounded-xl">
              <table className="sis-tbl">
                <thead>
                  <tr>
                    <th className="text-left">Student</th>
                    <th className="text-left">Parent / Guardian</th>
                    <th className="text-left">Summary</th>
                    <th className="text-left">Status</th>
                    <th className="text-right">Quick send</th>
                  </tr>
                </thead>
                <tbody>
                  {dispatchModal.recipients.map((rec) => {
                    const digits = rec.parentPhone.replace(/\D/g, '');
                    const waPhone =
                      digits.startsWith('0') && digits.length === 10 ? `265${digits.slice(1)}` : digits;
                    const waHref = waPhone
                      ? `https://wa.me/${waPhone}?text=${encodeURIComponent(rec.message)}`
                      : '';
                    const mailHref = rec.parentEmail
                      ? `mailto:${encodeURIComponent(rec.parentEmail)}?subject=${encodeURIComponent(
                          `${state.school.name}: ${rec.studentName} (${dispatchModal.term} ${dispatchModal.year})`
                        )}&body=${encodeURIComponent(rec.message)}`
                      : '';
                    return (
                      <tr key={rec.studentId}>
                        <td>
                          <div className="font-semibold">{rec.studentName}</div>
                          <div className="text-[11px] text-[var(--muted)]">{rec.className}</div>
                        </td>
                        <td className="text-xs">
                          <div className="font-semibold">{rec.parentName}</div>
                          <div className="text-[var(--muted)]">
                            {rec.parentPhone || rec.parentEmail || 'No phone/email'}
                          </div>
                        </td>
                        <td className="text-xs">
                          Pos {rec.positionText} · {rec.points ?? '—'} pts · {rec.average}%
                          <div className="text-[11px] text-[var(--muted)]">{rec.award}</div>
                        </td>
                        <td className="text-xs">
                          <span
                            className={`font-bold px-2 py-0.5 rounded ${
                              rec.deliveryStatus === 'delivered'
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                            }`}
                          >
                            {rec.channel === 'whatsapp+portal'
                              ? 'WhatsApp + Portal PDF'
                              : rec.channel === 'email+portal'
                                ? 'Email + Portal PDF'
                                : rec.channel === 'webhook+portal'
                                  ? 'Gateway + Portal PDF'
                                  : 'Portal PDF Inbox'}
                          </span>
                        </td>
                        <td className="text-right space-x-1 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => void handleSendDispatchRecipientPdf(rec)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-bold bg-[#25D366] text-slate-950 hover:bg-[#20ba5a] cursor-pointer"
                            title="Generate PDF & send on WhatsApp"
                          >
                            <MessageSquare className="w-3 h-3 fill-current" />
                            PDF &amp; WhatsApp
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(rec.message);
                              setCopiedId(rec.studentId);
                              setTimeout(() => setCopiedId(null), 2000);
                              onToast('Results message copied to clipboard.', 'ok');
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold border border-[var(--line)] hover:bg-[var(--surface-2)] cursor-pointer"
                            title="Copy formatted result message"
                          >
                            {copiedId === rec.studentId ? (
                              <Check className="w-3 h-3 text-emerald-600" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            {copiedId === rec.studentId ? 'Copied' : 'Copy'}
                          </button>
                          {mailHref && (
                            <a
                              href={mailHref}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold border border-[var(--line)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)]"
                            >
                              <Mail className="w-3 h-3" />
                              Email
                            </a>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  const csv = toCSV([
                    ['Student', 'Class', 'Parent', 'Phone', 'Email', 'Position', 'Points', 'Average %', 'Award', 'Status', 'Message'],
                    ...dispatchModal.recipients.map((r) => [
                      r.studentName,
                      r.className,
                      r.parentName,
                      r.parentPhone,
                      r.parentEmail,
                      r.positionText,
                      r.points ?? '',
                      r.average,
                      r.award,
                      r.deliveryNote || r.deliveryStatus,
                      r.message,
                    ]),
                  ]);
                  downloadFile(
                    `parent-results-dispatch-${dispatchModal.term}-${dispatchModal.year}.csv`,
                    csv,
                    'text/csv;charset=utf-8'
                  );
                }}
                className="px-3.5 py-2 rounded-lg text-xs font-semibold border border-[var(--line)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer"
              >
                Download CSV
              </button>
              <button
                type="button"
                onClick={() => setDispatchModal(null)}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-[var(--navy)] text-white cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(phonePrompt)}
        title={phonePrompt ? `Send result on WhatsApp · ${phonePrompt.student.name}` : ''}
        onClose={() => setPhonePrompt(null)}
      >
        {phonePrompt && (
          <div className="space-y-3 text-sm">
            <p className="text-xs text-[var(--muted)]">
              No parent phone number was found on file for <strong>{phonePrompt.student.name}</strong>. Enter their WhatsApp phone number below (e.g. <code>0999 123 456</code> or <code>+265 999 123 456</code>):
            </p>
            <div>
              <label className="block text-xs font-bold text-[var(--muted)] mb-1">
                Parent WhatsApp phone number
              </label>
              <input
                type="tel"
                placeholder="0999 123 456 or +265 999 123 456"
                value={phonePrompt.phone}
                onChange={(e) => setPhonePrompt({ ...phonePrompt, phone: e.target.value })}
                className="sis-input w-full"
                autoFocus
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[var(--muted)] mb-1">
                Preview WhatsApp message
              </label>
              <pre className="text-[11px] bg-[var(--surface-2)] p-2.5 rounded-lg border border-[var(--line)] max-h-36 overflow-y-auto whitespace-pre-wrap font-sans">
                {phonePrompt.message}
              </pre>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPhonePrompt(null)}
                className="px-3.5 py-2 rounded-lg text-xs font-semibold border border-[var(--line)] hover:bg-[var(--surface-2)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!phonePrompt.phone.trim()}
                onClick={() => {
                  const digits = formatWhatsAppPhone(phonePrompt.phone);
                  if (!digits) {
                    onToast('Please enter a valid phone number.', 'err');
                    return;
                  }
                  const rankedRow = ranked.find((r) => r.student.id === phonePrompt.student.id);
                  const pos = rankedRow ? { position: rankedRow.position, of: rankedRow.of } : { position: 1, of: ranked.length || 1 };
                  const card = state.data.reportCards.find(
                    (c) =>
                      c.studentId === phonePrompt.student.id &&
                      c.term === filters.term &&
                      c.year === filters.year &&
                      c.examType === filters.examType
                  );
                  const targetStudent = phonePrompt.student;
                  const targetPhone = phonePrompt.phone;
                  setPhonePrompt(null);
                  void handleSendStudentWhatsAppPdf(targetStudent, pos, card, targetPhone);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-[#25D366] text-slate-950 hover:bg-[#20ba5a] cursor-pointer disabled:opacity-50 shadow-sm"
              >
                <MessageSquare className="w-3.5 h-3.5 fill-current" />
                Send PDF on WhatsApp
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

function RemarksModalBody({
  state,
  filters,
  lang,
  remarkEdit,
  onChange,
  onClose,
  onState,
  onToast,
}: {
  state: PortalState;
  filters: FilterState;
  lang: Lang;
  remarkEdit: { student: Student; teacher: string; head: string };
  onChange: (next: { student: Student; teacher: string; head: string }) => void;
  onClose: () => void;
  onState: (next: PortalState) => void;
  onToast: (text: string, tone?: 'ok' | 'err' | 'info') => void;
}) {
  const allHead = useMemo(() => Object.values(HEAD_REMARKS).flat(), []);

  function suggestAnotherTeacher() {
    const others = TEACHER_SUGGESTIONS.filter((t) => t !== remarkEdit.teacher);
    const pick = others[Math.floor(Math.random() * others.length)] || TEACHER_SUGGESTIONS[0];
    onChange({ ...remarkEdit, teacher: pick });
  }

  function suggestAnotherHead() {
    const others = allHead.filter((h) => h !== remarkEdit.head);
    const pick = others[Math.floor(Math.random() * others.length)] || allHead[0];
    onChange({ ...remarkEdit, head: pick });
  }

  return (
    <div className="space-y-3 text-sm">
      <div>
        <div className="flex items-center justify-between mb-1">
          <span className="text-xs font-bold text-[var(--muted)]">{tr("Class teacher's remarks", lang)}</span>
          <button
            type="button"
            onClick={suggestAnotherTeacher}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--navy)] dark:text-sky-400 hover:underline cursor-pointer"
          >
            <Sparkles className="w-3 h-3" />
            Suggest another
          </button>
        </div>
        <textarea
          rows={3}
          value={remarkEdit.teacher}
          onChange={(e) => onChange({ ...remarkEdit, teacher: e.target.value })}
          className="w-full p-2.5 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
        />
      </div>
      <div>
        <div className="flex items-center justify-between mb-1">
          <span className="text-xs font-bold text-[var(--muted)]">{tr("Head teacher's remarks", lang)}</span>
          <button
            type="button"
            onClick={suggestAnotherHead}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--navy)] dark:text-sky-400 hover:underline cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            Suggest another
          </button>
        </div>
        <textarea
          rows={3}
          value={remarkEdit.head}
          onChange={(e) => onChange({ ...remarkEdit, head: e.target.value })}
          className="w-full p-2.5 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
        />
      </div>
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 rounded-lg border border-[var(--line)] font-semibold cursor-pointer"
        >
          {tr('Cancel', lang)}
        </button>
        <button
          type="button"
          onClick={async () => {
            const sum = computeSummary(state, remarkEdit.student, filters, lang);
            try {
              const next = await api.upsertReportCards({
                cards: [
                  {
                    studentId: remarkEdit.student.id,
                    classId: remarkEdit.student.classId,
                    term: filters.term,
                    year: filters.year,
                    examType: filters.examType,
                    points: sum.points,
                    remarks: {
                      teacher: remarkEdit.teacher.trim(),
                      head: remarkEdit.head.trim(),
                      edited: true,
                    },
                  },
                ],
                actionLabel: 'Edit report card remarks',
                detail: remarkEdit.student.name,
              });
              onState(next);
              onClose();
              onToast('Remarks updated.');
            } catch (err) {
              onToast(err instanceof Error ? err.message : 'Failed to save remarks.', 'err');
            }
          }}
          className="px-4 py-2 rounded-lg bg-[var(--navy)] text-white font-semibold cursor-pointer"
        >
          {tr('Save', lang)}
        </button>
      </div>
    </div>
  );
}
