import React, { useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Building2,
  ClipboardCheck,
  FileText,
  GraduationCap,
  History,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  PenLine,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  TrendingUp,
  Trophy,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type { FilterState, Lang, PortalState, Session, UserRole } from '../types';
import { EXAM_TYPES, TERMS, initials } from '../lib/grading';
import { tr } from '../lib/i18n';

export interface ToastMessage {
  id: string;
  text: string;
  tone?: 'ok' | 'err' | 'info';
}

export function ToastContainer({ toasts, onDismiss }: { toasts: ToastMessage[]; onDismiss: (id: string) => void }) {
  if (!toasts.length) return null;
  return (
    <div className="fixed bottom-4 right-4 z-[90] flex flex-col gap-2 max-w-sm no-print">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl shadow-lg border text-sm font-medium ${
            t.tone === 'err'
              ? 'bg-red-600 text-white border-red-700'
              : t.tone === 'info'
                ? 'bg-[var(--navy)] text-white border-[var(--navy-800)]'
                : 'bg-emerald-600 text-white border-emerald-700'
          }`}
        >
          <span>{t.text}</span>
          <button
            type="button"
            onClick={() => onDismiss(t.id)}
            className="no-hover-scale opacity-80 hover:opacity-100 cursor-pointer"
            aria-label="Dismiss"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ))}
    </div>
  );
}

export function Modal({
  open,
  title,
  onClose,
  children,
  maxWidth = 'max-w-2xl',
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px] no-print"
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`w-full ${maxWidth} max-h-[90vh] flex flex-col rounded-2xl bg-[var(--surface)] border border-[var(--line)] shadow-2xl overflow-hidden`}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--line)] bg-[var(--surface-2)]">
          <h3 className="text-base font-bold">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--muted)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] transition cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmModal({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  danger = false,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Modal open={open} title={title} onClose={onCancel} maxWidth="max-w-md">
      <p className="text-sm text-[var(--muted)] mb-5">{message}</p>
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 rounded-lg text-sm font-semibold border border-[var(--line)] bg-[var(--surface-2)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] transition cursor-pointer"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className={`px-4 py-2 rounded-lg text-sm font-semibold text-white transition cursor-pointer ${
            danger
              ? 'bg-red-600 hover:bg-red-700'
              : 'bg-[var(--navy)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)]'
          }`}
        >
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

export function StatCard({
  label,
  value,
  sub,
  variant,
  accent,
  icon,
}: {
  label: string;
  value: string | number;
  sub?: string;
  variant?: 1 | 2 | 3 | 4 | 5 | 6;
  accent?: 'navy' | 'green' | 'amber' | 'red';
  icon?: React.ReactNode;
}) {
  const vClass = variant ? `sis-stat v${variant}` : '';
  if (vClass) {
    const valColor =
      variant === 1
        ? 'text-[#1e40af] dark:text-[#9fc0ff]'
        : variant === 2
          ? 'text-[#047857] dark:text-[#7ee2bc]'
          : variant === 3
            ? 'text-[#6d28d9] dark:text-[#c7a7ff]'
            : variant === 4
              ? 'text-[#b45309] dark:text-[#f6cb78]'
              : variant === 5
                ? 'text-[#be123c] dark:text-[#ff9cb1]'
                : 'text-[#0e7490] dark:text-[#86d8f0]';
    const iconBadge =
      variant === 1
        ? 'bg-blue-500/15 text-blue-700 dark:text-blue-300'
        : variant === 2
          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
          : variant === 3
            ? 'bg-violet-500/15 text-violet-700 dark:text-violet-300'
            : variant === 4
              ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
              : variant === 5
                ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                : 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300';
    return (
      <div className={vClass}>
        <div className="flex items-start justify-between gap-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">{label}</div>
          {icon && (
            <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${iconBadge}`}>
              {icon}
            </div>
          )}
        </div>
        <div className={`text-2xl font-extrabold mt-1 tabular-nums leading-tight ${valColor}`}>{value}</div>
        {sub && <div className="text-xs text-[var(--muted)] mt-1.5 truncate">{sub}</div>}
      </div>
    );
  }
  const bar =
    accent === 'green'
      ? 'border-t-[3px] border-t-emerald-600'
      : accent === 'amber'
        ? 'border-t-[3px] border-t-amber-500'
        : accent === 'red'
          ? 'border-t-[3px] border-t-red-600'
          : 'border-t-[3px] border-t-[var(--navy)]';
  return (
    <div className={`bg-[var(--surface)] border border-[var(--line)] rounded-xl p-4 shadow-sm ${bar}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">{label}</div>
        {icon && <div className="text-[var(--muted)] shrink-0">{icon}</div>}
      </div>
      <div className="text-2xl font-extrabold mt-1 tabular-nums">{value}</div>
      {sub && <div className="text-xs text-[var(--muted)] mt-1">{sub}</div>}
    </div>
  );
}

export function FilterBar({
  state,
  filters,
  onChange,
  showClass = true,
  lang,
}: {
  state: PortalState;
  filters: FilterState;
  onChange: (next: FilterState) => void;
  showClass?: boolean;
  lang: Lang;
}) {
  const years = Array.from(
    new Set([
      state.school.settings.academicYear,
      '2024/2025',
      '2025/2026',
      '2026/2027',
      '2027/2028',
      ...state.data.marks.map((m) => m.year),
    ])
  ).sort();

  return (
    <div className="flex flex-wrap items-center gap-2 bg-[var(--surface)] border border-[var(--line)] rounded-xl p-3 mb-4">
      <select
        value={filters.year}
        onChange={(e) => onChange({ ...filters, year: e.target.value })}
        className="px-3 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface-2)] text-sm font-medium"
        aria-label="Academic year"
      >
        {years.map((y) => (
          <option key={y} value={y}>
            {y}
          </option>
        ))}
      </select>
      <select
        value={filters.term}
        onChange={(e) => onChange({ ...filters, term: e.target.value })}
        className="px-3 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface-2)] text-sm font-medium"
        aria-label="Term"
      >
        {TERMS.map((tm) => (
          <option key={tm} value={tm}>
            {tm}
          </option>
        ))}
      </select>
      <select
        value={filters.examType}
        onChange={(e) => onChange({ ...filters, examType: e.target.value })}
        className="px-3 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface-2)] text-sm font-medium"
        aria-label="Exam type"
      >
        {EXAM_TYPES.map((ex) => (
          <option key={ex} value={ex}>
            {ex}
          </option>
        ))}
      </select>
      {showClass && (
        <select
          value={filters.classId}
          onChange={(e) => onChange({ ...filters, classId: e.target.value })}
          className="px-3 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface-2)] text-sm font-medium"
          aria-label="Class"
        >
          <option value="all">{tr('All classes', lang)}</option>
          {state.data.classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

interface NavItem {
  id: string;
  label: string;
  section: string;
  icon: React.ComponentType<{ className?: string }>;
}

const ADMIN_NAV: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', section: 'Overview', icon: LayoutDashboard },
  { id: 'analytics', label: 'Analytics', section: 'Overview', icon: BarChart3 },
  { id: 'rankings', label: 'Rankings', section: 'Overview', icon: TrendingUp },
  { id: 'top-performers', label: 'Top performers', section: 'Overview', icon: Trophy },
  { id: 'students', label: 'Students', section: 'Academics', icon: GraduationCap },
  { id: 'classes-subjects', label: 'Classes & subjects', section: 'Academics', icon: BookOpen },
  { id: 'marks', label: 'Marks entry', section: 'Academics', icon: PenLine },
  { id: 'report-cards', label: 'Report cards', section: 'Academics', icon: FileText },
  { id: 'subject-summary', label: 'Subject summary', section: 'Academics', icon: ClipboardCheck },
  { id: 'teachers', label: 'Teachers', section: 'People', icon: Users },
  { id: 'teacher-performance', label: 'Teacher performance', section: 'People', icon: UserCheck },
  { id: 'student-logins', label: 'Student logins', section: 'People', icon: KeyRound },
  { id: 'teacher-logins', label: 'Teacher logins', section: 'People', icon: ShieldCheck },
  { id: 'resources', label: 'Resource library', section: 'System', icon: BookOpen },
  { id: 'audit', label: 'Audit trail', section: 'System', icon: History },
  { id: 'schools', label: 'Schools', section: 'System', icon: Building2 },
  { id: 'settings', label: 'Portal settings', section: 'System', icon: Settings },
];

const ADMIN_OWNER_APPROVAL_ITEM: NavItem = {
  id: 'approvals',
  label: 'Approvals',
  section: 'System',
  icon: ShieldCheck,
};

const SUPER_NAV: NavItem[] = [
  { id: 'schools', label: 'Schools', section: 'Platform', icon: Building2 },
  { id: 'approvals', label: 'Approvals', section: 'Platform', icon: ShieldCheck },
  ...ADMIN_NAV.filter((i) => i.id !== 'schools'),
];

const TEACHER_NAV: NavItem[] = [
  { id: 'teacher-dashboard', label: 'My dashboard', section: 'Teaching', icon: LayoutDashboard },
  { id: 'teacher-marks', label: 'Marks entry', section: 'Teaching', icon: PenLine },
  { id: 'teacher-students', label: 'My students', section: 'Teaching', icon: GraduationCap },
  { id: 'teacher-subject-summary', label: 'Subject summary', section: 'Teaching', icon: ClipboardCheck },
  { id: 'top-performers', label: 'Top performers', section: 'Teaching', icon: Trophy },
  { id: 'teacher-account', label: 'My account', section: 'Teaching', icon: KeyRound },
];

const STUDENT_NAV: NavItem[] = [
  { id: 'student-dashboard', label: 'My dashboard', section: 'My portal', icon: LayoutDashboard },
  { id: 'student-report', label: 'My report card', section: 'My portal', icon: FileText },
  { id: 'student-history', label: 'Results history', section: 'My portal', icon: TrendingUp },
  { id: 'student-resources', label: 'Past papers & notes', section: 'My portal', icon: BookOpen },
  { id: 'student-account', label: 'My account', section: 'My portal', icon: KeyRound },
];

export function defaultRouteForRole(role: UserRole): string {
  if (role === 'super') return 'schools';
  if (role === 'teacher') return 'teacher-dashboard';
  if (role === 'student' || role === 'parent') return 'student-dashboard';
  return 'dashboard';
}

export function PortalShell({
  session,
  state,
  route,
  onNavigate,
  lang,
  onSetLang,
  theme,
  onToggleTheme,
  onSignOut,
  printingCards = false,
  children,
}: {
  session: Session;
  state: PortalState;
  route: string;
  onNavigate: (r: string) => void;
  lang: Lang;
  onSetLang: (l: Lang) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onSignOut: () => void;
  printingCards?: boolean;
  children: React.ReactNode;
}) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [signOutConfirm, setSignOutConfirm] = useState(false);

  const isOwner = Boolean(state.isOwner || session.role === 'super');
  const pendingApprovalsCount = state.pendingApprovalsCount || 0;

  const navItems =
    session.role === 'super'
      ? SUPER_NAV
      : session.role === 'teacher'
        ? TEACHER_NAV
        : session.role === 'student' || session.role === 'parent'
          ? STUDENT_NAV
          : isOwner
            ? [
                ...ADMIN_NAV.slice(0, ADMIN_NAV.length - 1),
                ADMIN_OWNER_APPROVAL_ITEM,
                ADMIN_NAV[ADMIN_NAV.length - 1],
              ]
            : ADMIN_NAV;

  const sections = Array.from(new Set(navItems.map((i) => i.section)));
  const currentItem = navItems.find((i) => i.id === route) || navItems[0];
  const roleLabel =
    session.role === 'super'
      ? tr('Super administrator', lang)
      : session.role === 'admin'
        ? tr('School administrator', lang)
        : session.role === 'teacher'
          ? tr('Teacher', lang)
          : session.role === 'parent'
            ? 'Parent'
            : tr('Student', lang);

  const navBody = (
    <div className="flex flex-col h-full">
      <div className="p-4 border-b border-white/15 flex items-center gap-3">
        <img
          src={
            state.school.logo && state.school.logo !== '/school-logo.webp'
              ? state.school.logo
              : '/assets/aistudio/328116092_907923070401851_3416066785277071652_n_fc49b1da.jpg'
          }
          alt="School crest"
          className="w-11 h-11 rounded-lg bg-white/95 object-contain p-0.5 shrink-0"
        />
        <div className="min-w-0 flex-1">
          <div className="font-bold text-sm text-white truncate">
            {state.school.name && state.school.name !== 'Your School Name'
              ? state.school.name
              : 'MARANATHA GIRLS ACADEMY'}
          </div>
          <div className="text-[11px] text-[#ffe89f] font-semibold truncate">{roleLabel}</div>
          {(session.role === 'admin' || session.role === 'super') && state.schools && (
            <button
              type="button"
              onClick={() => {
                onNavigate('schools');
                setSidebarOpen(false);
              }}
              className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-white/80 hover:text-white underline cursor-pointer"
            >
              {state.schools.length > 1 ? `Switch / add school (${state.schools.length})` : '+ Add another school'}
            </button>
          )}
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto overflow-x-hidden p-3 space-y-4">
        {sections.map((sec) => (
          <div key={sec}>
            <div className="px-2.5 text-[10px] font-bold uppercase tracking-widest text-white/55 mb-1.5">
              {tr(sec, lang)}
            </div>
            <div className="space-y-1">
              {navItems
                .filter((i) => i.section === sec)
                .map((item) => {
                  const Icon = item.icon;
                  const active = currentItem.id === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onNavigate(item.id);
                        setSidebarOpen(false);
                      }}
                      className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] font-semibold cursor-pointer text-left border ${
                        active
                          ? 'sis-nav-active border-amber-300/35 shadow-md'
                          : 'border-transparent text-white/85 hover:bg-gradient-to-r hover:from-[#f59a23] hover:to-[#fbbf24] hover:text-slate-950 hover:border-amber-200/70'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate flex-1">{tr(item.label, lang)}</span>
                      {item.id === 'approvals' && pendingApprovalsCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[10px] font-extrabold leading-none">
                          {pendingApprovalsCount}
                        </span>
                      )}
                    </button>
                  );
                })}
            </div>
          </div>
        ))}
      </nav>

      <div className="p-3 border-t border-white/15">
        <button
          type="button"
          onClick={() => setSignOutConfirm(true)}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-sm font-semibold bg-white/10 text-white hover:bg-red-600 transition cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          <span>{tr('Sign out', lang)}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className={`min-h-screen flex bg-[var(--bg)] text-[var(--text)] ${printingCards ? 'no-print' : ''}`}>
      <aside className="hidden lg:block w-64 shrink-0 sis-sidebar border-r border-white/10 sticky top-0 h-screen no-print">
        {navBody}
      </aside>

      {sidebarOpen && (
        <div className="fixed inset-0 z-[65] lg:hidden flex no-print">
          <div className="fixed inset-0 bg-slate-950/60" onClick={() => setSidebarOpen(false)} />
          <aside className="relative w-72 max-w-[85vw] sis-sidebar h-full shadow-2xl z-10">
            {navBody}
          </aside>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 sis-topbar px-4 sm:px-6 py-3 flex items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-xl border border-white/25 bg-white/15 text-white hover:bg-[#f59a23] hover:text-slate-950 cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-amber-200 truncate">
                <span className="px-2 py-0.5 rounded-md bg-white/15 border border-white/20 text-sky-100">
                  {state.school.code}
                </span>
                <span className="text-pink-200">·</span>
                <span className="text-emerald-200 truncate">{tr(currentItem.section, lang)}</span>
              </div>
              <h1 className="text-lg sm:text-xl font-extrabold leading-tight truncate text-white drop-shadow-xs">
                {tr(currentItem.label, lang)}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="flex rounded-xl border border-white/25 bg-white/10 p-0.5 gap-1 text-xs font-bold backdrop-blur-xs">
              <button
                type="button"
                onClick={() => onSetLang('en')}
                className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                  lang === 'en'
                    ? 'bg-gradient-to-r from-[#fbbf24] to-[#f59a23] text-slate-950 shadow-sm'
                    : 'text-white/85 hover:bg-white/20 hover:text-white'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => onSetLang('ny')}
                className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                  lang === 'ny'
                    ? 'bg-gradient-to-r from-[#fbbf24] to-[#f59a23] text-slate-950 shadow-sm'
                    : 'text-white/85 hover:bg-white/20 hover:text-white'
                }`}
              >
                CH
              </button>
            </div>

            <button
              type="button"
              onClick={onToggleTheme}
              title={tr('Toggle dark mode', lang)}
              className="p-2 rounded-xl border border-white/25 bg-white/15 text-amber-200 hover:bg-[#f59a23] hover:text-slate-950 hover:border-amber-200 cursor-pointer shadow-xs"
              aria-label={tr('Toggle dark mode', lang)}
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <div className="hidden sm:flex items-center gap-2.5 pl-3 border-l border-white/20">
              <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#f59a23] via-[#ec4899] to-[#8b5cf6] text-white text-xs font-extrabold flex items-center justify-center ring-2 ring-amber-200/80 shadow-md">
                {initials(session.name)}
              </div>
              <div className="text-xs leading-tight max-w-[170px] truncate">
                <div className="font-extrabold text-white truncate">{session.name}</div>
                <div className="text-sky-200 font-medium truncate">{session.email || roleLabel}</div>
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">{children}</main>

        <footer className="sis-footer mt-auto px-4 sm:px-6 py-4 no-print">
          <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-3 min-w-0">
              <img
                src={
                  state.school.logo && state.school.logo !== '/school-logo.webp'
                    ? state.school.logo
                    : '/assets/aistudio/328116092_907923070401851_3416066785277071652_n_fc49b1da.jpg'
                }
                alt="School crest"
                className="w-9 h-9 rounded-lg bg-white p-0.5 object-contain border border-amber-300/80 shrink-0"
              />
              <div className="min-w-0">
                <div className="font-extrabold tracking-wide text-white truncate">
                  {state.school.name && state.school.name !== 'Your School Name'
                    ? state.school.name
                    : 'MARANATHA GIRLS ACADEMY'}
                </div>
                <div className="text-[11px] text-emerald-200 font-semibold italic truncate">
                  {(state.school.motto && state.school.motto.trim()) || 'Meliora Sequamur'} · Centre {state.school.code}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-1 rounded-lg bg-violet-400/20 border border-violet-300/35 text-violet-100 font-bold">
                {state.school.settings.academicYear}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-cyan-400/20 border border-cyan-300/35 text-cyan-100 font-bold">
                {state.school.settings.term}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-amber-400/20 border border-amber-300/35 text-amber-100 font-bold">
                {state.school.settings.examType}
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              <span className="text-[11px] text-teal-100/90 font-medium hidden md:inline">
                &copy; {new Date().getFullYear()} Academic Portal
              </span>
              <button
                type="button"
                onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                className="px-3 py-1.5 rounded-lg text-xs font-extrabold bg-gradient-to-r from-[#fbbf24] to-[#f59a23] text-slate-950 border border-amber-200/80 hover:from-[#fde047] hover:to-[#fb923c] cursor-pointer shadow-sm"
              >
                Back to top
              </button>
            </div>
          </div>
        </footer>
      </div>

      <ConfirmModal
        open={signOutConfirm}
        title={tr('Sign out', lang)}
        message="Are you sure you want to sign out of the portal?"
        confirmLabel={tr('Sign out', lang)}
        danger
        onCancel={() => setSignOutConfirm(false)}
        onConfirm={() => {
          setSignOutConfirm(false);
          onSignOut();
        }}
      />
    </div>
  );
}

export function SchoolMottoLabel({
  motto,
  size = 'md',
  className = '',
}: {
  motto?: string;
  size?: 'sm' | 'md';
  className?: string;
}) {
  const text = (motto && motto.trim()) || 'Meliora Sequamur';
  const isSm = size === 'sm';

  return (
    <div
      className={`inline-flex items-center gap-1.5 rounded-lg border border-amber-300/75 bg-amber-300/15 text-[#ffe89f] font-bold tracking-[0.12em] uppercase select-text ${
        isSm ? 'px-2.5 py-0.5 text-[10px]' : 'px-3 py-1 text-[11px]'
      } ${className}`}
    >
      <Sparkles className={`${isSm ? 'w-3 h-3' : 'w-3.5 h-3.5'} text-[#fbbf24] shrink-0`} />
      <span className="font-extrabold text-amber-200/90">Motto:</span>
      <span className="italic font-black text-white">{text}</span>
    </div>
  );
}
