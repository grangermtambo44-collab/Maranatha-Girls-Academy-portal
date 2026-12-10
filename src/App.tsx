import React, { useCallback, useEffect, useState } from 'react';
import type { FilterState, Lang, PortalState, PublicInfo, Session, Student } from './types';
import { api, getAuthToken, setAuthToken } from './lib/api';
import { signOutFirebase } from './lib/firebase';
import { LoginScreen } from './components/LoginScreen';
import {
  defaultRouteForRole,
  PortalShell,
  ToastContainer,
  type ToastMessage,
} from './components/PortalShell';
import {
  AnalyticsView,
  AuditView,
  DashboardView,
  RankingsView,
  SubjectSummaryView,
  TopPerformersView,
} from './components/AdminOverviewViews';
import {
  ClassesSubjectsView,
  MarksEntryView,
  ReportCardsView,
  StudentsView,
} from './components/AdminAcademicViews';
import {
  LoginsView,
  ResourcesView,
  TeacherPerformanceView,
  TeachersView,
} from './components/AdminPeopleViews';
import { SchoolsView, SettingsView } from './components/SettingsView';
import {
  AccountPasswordView,
  TeacherDashboardView,
  TeacherMarksView,
  TeacherStudentsView,
} from './components/TeacherViews';
import {
  StudentAccountView,
  StudentDashboardView,
  StudentHistoryView,
  StudentReportView,
  StudentResourcesView,
} from './components/StudentViews';
import { ReportCardSheet } from './components/ReportCard';

interface PrintJob {
  students: Student[];
  term?: string;
  year?: string;
  examType?: string;
}

export default function App() {
  const [publicInfo, setPublicInfo] = useState<PublicInfo | null>(null);
  const [bootError, setBootError] = useState('');
  const [session, setSession] = useState<Session | null>(null);
  const [portalState, setPortalState] = useState<PortalState | null>(null);
  const [route, setRoute] = useState('dashboard');
  const [lang, setLang] = useState<Lang>('en');
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [filters, setFilters] = useState<FilterState>({
    term: 'Term 1',
    year: '2026/2027',
    examType: 'Mid-Term',
    classId: 'all',
  });
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [printJob, setPrintJob] = useState<PrintJob | null>(null);
  const [teacherMarksKey, setTeacherMarksKey] = useState<string>('');
  const [studentReportKey, setStudentReportKey] = useState<string>('');

  const toast = useCallback((text: string, tone: 'ok' | 'err' | 'info' = 'ok') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, text, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    const clearPrint = () => setPrintJob(null);
    window.addEventListener('afterprint', clearPrint);
    return () => window.removeEventListener('afterprint', clearPrint);
  }, []);

  const loadPublic = useCallback(async () => {
    try {
      const info = await api.getPublicInfo();
      setPublicInfo(info);
    } catch (err) {
      setBootError(err instanceof Error ? err.message : 'Unable to reach school portal server.');
    }
  }, []);

  useEffect(() => {
    void (async () => {
      await loadPublic();
      const existingToken = getAuthToken();
      if (existingToken) {
        try {
          const meRes = await api.me();
          await handleAuthenticated(meRes.session);
        } catch {
          setAuthToken(null);
        }
      }
    })();
  }, [loadPublic]);

  async function handleAuthenticated(nextSession: Session) {
    try {
      const st = await api.getState();
      setSession(nextSession);
      setPortalState(st);
      setFilters({
        term: st.school.settings.term || 'Term 1',
        year: st.school.settings.academicYear || '2026/2027',
        examType: st.school.settings.examType || 'Mid-Term',
        classId: 'all',
      });
      if (st.school.settings.theme === 'dark' || st.school.settings.theme === 'light') {
        setTheme(st.school.settings.theme);
      }
      setTeacherMarksKey('');
      setStudentReportKey('');
      setRoute(defaultRouteForRole(nextSession.role));
      await loadPublic();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not load portal data.', 'err');
    }
  }

  function handleSignOut() {
    setAuthToken(null);
    setSession(null);
    setPortalState(null);
    setPrintJob(null);
    void signOutFirebase();
    loadPublic();
  }

  function triggerPrint(students: Student[], opts?: { term: string; year: string; examType: string }) {
    if (!students.length) {
      toast('No report cards selected to print.', 'info');
      return;
    }
    setPrintJob({
      students,
      term: opts?.term,
      year: opts?.year,
      examType: opts?.examType,
    });
    setTimeout(() => {
      window.print();
    }, 90);
  }

  if (bootError) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="max-w-md bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-6 text-center space-y-3">
          <h1 className="text-lg font-bold">Portal connection error</h1>
          <p className="text-sm text-[var(--muted)]">{bootError}</p>
          <button
            type="button"
            onClick={() => {
              setBootError('');
              loadPublic();
            }}
            className="px-4 py-2 rounded-lg bg-[var(--navy)] text-white text-sm font-semibold cursor-pointer"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!publicInfo) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-[var(--muted)]">
        Loading school portal...
      </div>
    );
  }

  if (!session || !portalState) {
    return (
      <>
        <LoginScreen
          publicInfo={publicInfo}
          lang={lang}
          onSetLang={setLang}
          onAuthenticated={handleAuthenticated}
          onRefreshPublic={loadPublic}
        />
        <ToastContainer
          toasts={toasts}
          onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
        />
      </>
    );
  }

  let viewContent: React.ReactNode = null;
  if (session.role === 'teacher') {
    if (route === 'teacher-marks') {
      viewContent = (
        <TeacherMarksView
          state={portalState}
          session={session}
          filters={filters}
          onChangeFilters={setFilters}
          onState={setPortalState}
          onToast={toast}
          initialSelectedKey={teacherMarksKey}
          lang={lang}
        />
      );
    } else if (route === 'teacher-students') {
      viewContent = (
        <TeacherStudentsView
          state={portalState}
          session={session}
          filters={filters}
          onChangeFilters={setFilters}
          onPrintCards={(sts) => triggerPrint(sts)}
          lang={lang}
        />
      );
    } else if (route === 'teacher-subject-summary') {
      viewContent = (
        <SubjectSummaryView
          state={portalState}
          filters={filters}
          onChangeFilters={setFilters}
          onToast={toast}
          lang={lang}
        />
      );
    } else if (route === 'top-performers') {
      viewContent = (
        <TopPerformersView
          state={portalState}
          filters={filters}
          onChangeFilters={setFilters}
          lang={lang}
        />
      );
    } else if (route === 'teacher-account') {
      viewContent = (
        <AccountPasswordView
          state={portalState}
          session={session}
          onState={setPortalState}
          onToast={toast}
          lang={lang}
        />
      );
    } else {
      viewContent = (
        <TeacherDashboardView
          state={portalState}
          session={session}
          filters={filters}
          onNavigate={setRoute}
          onOpenMarks={(k) => {
            setTeacherMarksKey(k);
            setRoute('teacher-marks');
          }}
          onState={setPortalState}
          onToast={toast}
          lang={lang}
        />
      );
    }
  } else if (session.role === 'student' || session.role === 'parent') {
    if (route === 'student-report') {
      viewContent = (
        <StudentReportView
          state={portalState}
          session={session}
          onPrintCards={triggerPrint}
          initialCardKey={studentReportKey}
          lang={lang}
        />
      );
    } else if (route === 'student-history') {
      viewContent = (
        <StudentHistoryView
          state={portalState}
          session={session}
          onOpenReport={(card) => {
            setStudentReportKey(`${card.year}|${card.term}|${card.examType}`);
            setRoute('student-report');
          }}
          lang={lang}
        />
      );
    } else if (route === 'student-resources') {
      viewContent = <StudentResourcesView state={portalState} />;
    } else if (route === 'student-account') {
      viewContent = (
        <StudentAccountView
          state={portalState}
          session={session}
          onState={setPortalState}
          onToast={toast}
          lang={lang}
        />
      );
    } else {
      viewContent = (
        <StudentDashboardView
          state={portalState}
          session={session}
          onNavigate={setRoute}
          lang={lang}
        />
      );
    }
  } else {
    // Admin & Super Admin routes
    if (route === 'schools') {
      viewContent = (
        <SchoolsView
          state={portalState}
          onState={setPortalState}
          onRefresh={async () => {
            const fresh = await api.getState();
            setPortalState(fresh);
            await loadPublic();
          }}
          onSwitchSession={async (token, nextSession) => {
            setAuthToken(token);
            await handleAuthenticated(nextSession);
          }}
          onToast={toast}
        />
      );
    } else if (route === 'approvals' && (session.role === 'super' || Boolean(portalState.isOwner))) {
      viewContent = (
        <SchoolsView
          state={portalState}
          approvalsOnly
          onState={setPortalState}
          onRefresh={async () => {
            const fresh = await api.getState();
            setPortalState(fresh);
            await loadPublic();
          }}
          onSwitchSession={async (token, nextSession) => {
            setAuthToken(token);
            await handleAuthenticated(nextSession);
          }}
          onToast={toast}
        />
      );
    } else if (route === 'analytics') {
      viewContent = (
        <AnalyticsView
          state={portalState}
          filters={filters}
          onChangeFilters={setFilters}
          onNavigate={setRoute}
          lang={lang}
        />
      );
    } else if (route === 'rankings') {
      viewContent = (
        <RankingsView state={portalState} filters={filters} onChangeFilters={setFilters} lang={lang} />
      );
    } else if (route === 'top-performers') {
      viewContent = (
        <TopPerformersView state={portalState} filters={filters} onChangeFilters={setFilters} lang={lang} />
      );
    } else if (route === 'students') {
      viewContent = (
        <StudentsView state={portalState} onState={setPortalState} onToast={toast} lang={lang} />
      );
    } else if (route === 'classes-subjects') {
      viewContent = (
        <ClassesSubjectsView state={portalState} onState={setPortalState} onToast={toast} lang={lang} />
      );
    } else if (route === 'marks') {
      viewContent = (
        <MarksEntryView
          state={portalState}
          filters={filters}
          onChangeFilters={setFilters}
          onState={setPortalState}
          onToast={toast}
          lang={lang}
        />
      );
    } else if (route === 'report-cards') {
      viewContent = (
        <ReportCardsView
          state={portalState}
          filters={filters}
          onChangeFilters={setFilters}
          onState={setPortalState}
          onToast={toast}
          onPrintCards={(sts) => triggerPrint(sts)}
          lang={lang}
        />
      );
    } else if (route === 'subject-summary') {
      viewContent = (
        <SubjectSummaryView
          state={portalState}
          filters={filters}
          onChangeFilters={setFilters}
          onToast={toast}
          lang={lang}
        />
      );
    } else if (route === 'teachers') {
      viewContent = (
        <TeachersView state={portalState} onState={setPortalState} onToast={toast} lang={lang} />
      );
    } else if (route === 'teacher-performance') {
      viewContent = (
        <TeacherPerformanceView
          state={portalState}
          filters={filters}
          onChangeFilters={setFilters}
          onState={setPortalState}
          onToast={toast}
          lang={lang}
        />
      );
    } else if (route === 'student-logins') {
      viewContent = (
        <LoginsView kind="student" state={portalState} onState={setPortalState} onToast={toast} />
      );
    } else if (route === 'teacher-logins') {
      viewContent = (
        <LoginsView kind="teacher" state={portalState} onState={setPortalState} onToast={toast} />
      );
    } else if (route === 'resources') {
      viewContent = <ResourcesView state={portalState} onState={setPortalState} onToast={toast} />;
    } else if (route === 'audit') {
      viewContent = <AuditView state={portalState} lang={lang} />;
    } else if (route === 'settings') {
      viewContent = (
        <SettingsView
          state={portalState}
          session={session}
          onState={setPortalState}
          onSessionUpdate={setSession}
          onOpenSchools={() => setRoute('schools')}
          onToast={toast}
          lang={lang}
          onSetLang={setLang}
          theme={theme}
          onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        />
      );
    } else {
      viewContent = (
        <DashboardView
          state={portalState}
          filters={filters}
          onChangeFilters={setFilters}
          onState={setPortalState}
          onToast={toast}
          onNavigate={setRoute}
          lang={lang}
        />
      );
    }
  }

  return (
    <>
      <PortalShell
        session={session}
        state={portalState}
        route={route}
        onNavigate={(nextRoute) => {
          setRoute(nextRoute);
          if (nextRoute === 'approvals' || nextRoute === 'schools') {
            api.getState().then(setPortalState).catch(() => {});
          }
        }}
        lang={lang}
        onSetLang={setLang}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        onSignOut={handleSignOut}
        printingCards={Boolean(printJob && printJob.students.length > 0)}
      >
        {viewContent}
      </PortalShell>

      {/* Printable A4 Report Cards Layer */}
      {printJob && printJob.students.length > 0 && (
        <div className="hidden print:block print-only-root">
          {printJob.students.map((st) => (
            <ReportCardSheet
              key={st.id}
              state={portalState}
              student={st}
              term={printJob.term || filters.term}
              year={printJob.year || filters.year}
              examType={printJob.examType || filters.examType}
              lang={lang}
            />
          ))}
        </div>
      )}

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </>
  );
}
