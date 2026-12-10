import React, { useEffect, useState } from 'react';
import { ShieldCheck, Trash2, Upload } from 'lucide-react';
import type { GradeBand, Lang, PortalState, SanitizedSchool, Session } from '../types';
import { api, setAuthToken } from '../lib/api';
import { DEFAULT_GRADING, downloadFile, fmtDateTime, readImageFile, scaleError } from '../lib/grading';
import { tr } from '../lib/i18n';
import { ConfirmModal, Modal } from './PortalShell';

export function SettingsView({
  state,
  session,
  onState,
  onSessionUpdate,
  onOpenSchools,
  onToast,
  lang,
  onSetLang,
  theme,
  onToggleTheme,
}: {
  state: PortalState;
  session: Session;
  onState: (next: PortalState) => void;
  onSessionUpdate: (s: Session) => void;
  onOpenSchools?: () => void;
  onToast: (text: string, tone?: 'ok' | 'err' | 'info') => void;
  lang: Lang;
  onSetLang: (l: Lang) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}) {
  const sc = state.school;
  const st = sc.settings;

  // School profile fields
  const [schoolName, setSchoolName] = useState(sc.name);
  const [code, setCode] = useState(sc.code);
  const [centreNumber, setCentreNumber] = useState(sc.centreNumber);
  const [headteacher, setHeadteacher] = useState(sc.headteacher);
  const [motto, setMotto] = useState(sc.motto);
  const [district, setDistrict] = useState(sc.district);
  const [address, setAddress] = useState(sc.address);
  const [phone, setPhone] = useState(sc.phone);
  const [email, setEmail] = useState(sc.email);
  const [examName, setExamName] = useState(st.examName);
  const [academicYear, setAcademicYear] = useState(st.academicYear);
  const [contactLine, setContactLine] = useState(st.contactLine);
  const [logo, setLogo] = useState(sc.logo);
  const [stamp, setStamp] = useState(sc.stamp);
  const [signature, setSignature] = useState(sc.signature);
  const [showStamp, setShowStamp] = useState(st.showStamp !== false);
  const [showSignature, setShowSignature] = useState(st.showSignature !== false);

  // Grading bands
  const [bands, setBands] = useState<GradeBand[]>(st.grading || DEFAULT_GRADING);
  const [passMark, setPassMark] = useState(st.passMark || 40);
  const [minPasses, setMinPasses] = useState(st.minPasses || 6);
  const [pointsCap, setPointsCap] = useState(st.pointsCap || 40);

  // Admin account form & Authorized Google email(s)
  const isSuper = session.role === 'super';
  const [acctName, setAcctName] = useState(isSuper ? state.superAdmin?.name || session.name : sc.admin.name);
  const [acctUser, setAcctUser] = useState(isSuper ? state.superAdmin?.username || '' : sc.admin.username);
  const [curPass, setCurPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [showAcctPass, setShowAcctPass] = useState(false);
  const [acctError, setAcctError] = useState('');
  const [acctBusy, setAcctBusy] = useState(false);

  const [googleAdminEmail, setGoogleAdminEmail] = useState(sc.admin.email || '');
  const [googleBusy, setGoogleBusy] = useState(false);

  // JSON restore modal
  const [pendingJsonRestore, setPendingJsonRestore] = useState<{ filename: string; snapshot: unknown } | null>(null);

  const isGoogleAdminSession =
    session.role === 'admin' && session.authProvider === 'google';

  useEffect(() => {
    setSchoolName(sc.name);
    setCode(sc.code);
    setCentreNumber(sc.centreNumber);
    setHeadteacher(sc.headteacher);
    setMotto(sc.motto);
    setDistrict(sc.district);
    setAddress(sc.address);
    setPhone(sc.phone);
    setEmail(sc.email);
    setExamName(st.examName);
    setAcademicYear(st.academicYear);
    setContactLine(st.contactLine);
    setLogo(sc.logo);
    setStamp(sc.stamp);
    setSignature(sc.signature);
    setShowStamp(st.showStamp !== false);
    setShowSignature(st.showSignature !== false);
    setBands(st.grading || DEFAULT_GRADING);
    setPassMark(st.passMark || 40);
    setMinPasses(st.minPasses || 6);
    setPointsCap(st.pointsCap || 40);
    setAcctName(isSuper ? state.superAdmin?.name || session.name : sc.admin.name);
    setAcctUser(isSuper ? state.superAdmin?.username || '' : sc.admin.username);
    setGoogleAdminEmail(sc.admin.email || '');
  }, [sc, st, isSuper, state.superAdmin, session.name]);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    try {
      const next = await api.saveSchoolProfile({
        name: schoolName,
        code,
        centreNumber,
        headteacher,
        motto,
        district,
        address,
        phone,
        email,
        examName,
        academicYear,
        contactLine,
        logo,
        stamp,
        signature,
        showStamp,
        showSignature,
      });
      onState(next);
      onToast('School profile saved.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not save school profile.', 'err');
    }
  }

  async function saveGradingForm(e: React.FormEvent) {
    e.preventDefault();
    const errMsg = scaleError(bands);
    if (errMsg) {
      onToast(errMsg, 'err');
      return;
    }
    try {
      const next = await api.saveGrading({
        grading: bands,
        passMark,
        minPasses,
        pointsCap,
      });
      onState(next);
      onToast('Grading system updated.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not save grading.', 'err');
    }
  }

  async function saveAdminAccount(e: React.FormEvent) {
    e.preventDefault();
    setAcctError('');
    const trimmedCurrent = curPass.trim();
    const trimmedNew = newPass.trim();
    const trimmedConfirm = confirmPass.trim();
    const trimmedUser = acctUser.trim();
    const trimmedName = acctName.trim();

    if (!trimmedCurrent && !isGoogleAdminSession) {
      setAcctError('Enter your current password to save changes.');
      return;
    }
    if (trimmedUser.length < 3) {
      setAcctError('Username must be at least 3 characters.');
      return;
    }
    if (trimmedNew && trimmedNew.length < 6) {
      setAcctError('New password must be at least 6 characters.');
      return;
    }
    if (trimmedNew && trimmedNew !== trimmedConfirm) {
      setAcctError('New password and confirmation do not match.');
      return;
    }

    setAcctBusy(true);
    try {
      const res = await api.changePassword({
        name: trimmedName,
        username: trimmedUser,
        currentPassword: trimmedCurrent || undefined,
        newPassword: trimmedNew || undefined,
        confirmPassword: trimmedConfirm || undefined,
      });
      if (res.token) setAuthToken(res.token);
      if (res.session) onSessionUpdate(res.session);
      const freshState = await api.getState();
      onState(freshState);
      setCurPass('');
      setNewPass('');
      setConfirmPass('');
      onToast('Administrator account updated.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not update administrator account.';
      setAcctError(msg);
      onToast(msg, 'err');
    } finally {
      setAcctBusy(false);
    }
  }

  async function saveGoogleAccounts(e: React.FormEvent) {
    e.preventDefault();
    setGoogleBusy(true);
    try {
      const next = await api.saveAdminGoogleEmail({ email: googleAdminEmail.trim() });
      onState(next);
      onToast('Authorized Google administrator account(s) updated.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not update Google email allowlist.', 'err');
    } finally {
      setGoogleBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* School Profile */}
        <form onSubmit={saveProfile} className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-5 space-y-3 text-sm">
          <h2 className="text-base font-bold">{tr('School profile', lang)}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="sm:col-span-2 block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">{tr('School name', lang)}</span>
              <input
                value={schoolName}
                onChange={(e) => setSchoolName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
              />
            </label>
            <label className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">{tr('School code', lang)}</span>
              <input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
              />
            </label>
            <label className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">{tr('Centre number', lang)}</span>
              <input
                value={centreNumber}
                onChange={(e) => setCentreNumber(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
              />
            </label>
            <label className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">{tr('Head teacher', lang)}</span>
              <input
                value={headteacher}
                onChange={(e) => setHeadteacher(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
              />
            </label>
            <label className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">Academic year</span>
              <input
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
              />
            </label>
            <label className="sm:col-span-2 block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">{tr('Motto', lang)}</span>
              <input
                value={motto}
                onChange={(e) => setMotto(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
              />
            </label>
            <label className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">{tr('District', lang)}</span>
              <input
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
              />
            </label>
            <label className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">{tr('Phone', lang)}</span>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
              />
            </label>
            <label className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">School email</span>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="office@school.mw"
                className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
              />
            </label>
            <label className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">Physical / postal address</span>
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="P.O. Box..."
                className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
              />
            </label>
            <label className="sm:col-span-2 block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">Report card contact line</span>
              <input
                value={contactLine}
                onChange={(e) => setContactLine(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
              />
            </label>
            <label className="sm:col-span-2 block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">Default examination heading</span>
              <input
                value={examName}
                onChange={(e) => setExamName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
            {(
              [
                ['Logo', logo, setLogo, '/assets/aistudio/328116092_907923070401851_3416066785277071652_n_fc49b1da.jpg'],
                ['Stamp', stamp, setStamp, ''],
                ['Signature', signature, setSignature, ''],
              ] as const
            ).map(([label, val, setter, fallback]) => (
              <div key={label} className="border border-[var(--line)] rounded-lg p-2.5 text-center space-y-2">
                <div className="text-xs font-bold text-[var(--muted)]">{label}</div>
                {val ? (
                  <img src={val} alt={label} className="h-12 mx-auto object-contain" />
                ) : (
                  <div className="h-12 flex items-center justify-center text-xs text-[var(--muted)]">None</div>
                )}
                <div className="flex justify-center gap-1.5">
                  <label className="px-2 py-1 rounded border border-[var(--line)] text-xs font-semibold cursor-pointer">
                    Upload
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        try {
                          const dataUrl = await readImageFile(f, 320);
                          setter(dataUrl);
                        } catch (err) {
                          onToast(err instanceof Error ? err.message : 'Invalid image.', 'err');
                        }
                      }}
                    />
                  </label>
                  {val && (
                    <button
                      type="button"
                      onClick={() => setter(fallback)}
                      className="px-2 py-1 rounded border border-red-300 text-red-600 text-xs cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-4 pt-1 text-xs">
            <label className="flex items-center gap-2 font-semibold cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showStamp}
                onChange={(e) => setShowStamp(e.target.checked)}
              />
              Show school stamp on report cards
            </label>
            <label className="flex items-center gap-2 font-semibold cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showSignature}
                onChange={(e) => setShowSignature(e.target.checked)}
              />
              Show head teacher signature on report cards
            </label>
          </div>

          <button
            type="submit"
            className="w-full py-2.5 rounded-lg bg-[var(--navy)] text-white font-semibold hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] transition cursor-pointer"
          >
            {tr('Save school profile', lang)}
          </button>
        </form>

        {/* Administrator Account & Google Sign-In */}
        <div className="space-y-5">
          {/* Authorized Google Account(s) */}
          <form
            onSubmit={saveGoogleAccounts}
            className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-5 space-y-3 text-sm"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[var(--navy)] dark:text-sky-400" />
                Authorized Google account(s)
              </h2>
              {session.authProvider === 'google' && session.email && (
                <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                  Signed in: {session.email}
                </span>
              )}
            </div>
            <p className="text-xs text-[var(--muted)]">
              Administrators whose verified Google email matches this list can sign in via the Google button on the Administrator tab. Separate multiple emails with commas.
            </p>
            <label className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">Admin Google email(s)</span>
              <input
                type="text"
                value={googleAdminEmail}
                onChange={(e) => setGoogleAdminEmail(e.target.value)}
                placeholder="admin@school.mw, head@school.mw"
                className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)] font-mono text-xs"
              />
            </label>
            <button
              type="submit"
              disabled={googleBusy}
              className="px-4 py-2 rounded-lg bg-[var(--navy)] text-white text-xs font-semibold hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] transition cursor-pointer disabled:opacity-50"
            >
              {googleBusy ? 'Saving...' : 'Save Google admin access'}
            </button>
          </form>

          <form onSubmit={saveAdminAccount} className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-5 space-y-3 text-sm">
            <h2 className="text-base font-bold">
              {isSuper ? tr('Super administrator account', lang) : tr('Administrator account', lang)}
            </h2>

            {state.envAdminConfigured && session.role === 'admin' && !sc.admin.hasPassword && (
              <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-900 dark:text-amber-200">
                A default environment passcode (<code>ADMIN_PASSCODE</code>) is active. Set a new password below or reset it anytime with Gmail to use your custom administrator password instead.
              </div>
            )}

            {isGoogleAdminSession && (
              <div className="sis-callout">
                You are signed in with Gmail. Leave Current password blank below to set or reset your local administrator password directly.
              </div>
            )}

            {acctError && (
              <div className="rounded-lg bg-red-500/10 text-red-700 dark:text-red-300 px-3 py-2 text-xs font-medium">
                {acctError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="block text-xs font-bold text-[var(--muted)] mb-1">{tr('Display name', lang)}</span>
                <input
                  required
                  value={acctName}
                  onChange={(e) => setAcctName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
                />
              </label>
              <label className="block">
                <span className="block text-xs font-bold text-[var(--muted)] mb-1">{tr('Username', lang)}</span>
                <input
                  required
                  value={acctUser}
                  onChange={(e) => setAcctUser(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
                />
              </label>
            </div>

            <label className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">
                {tr('Current password', lang)}
                {isGoogleAdminSession ? ' (optional — signed in with Gmail)' : ''}
              </span>
              <input
                type={showAcctPass ? 'text' : 'password'}
                required={!isGoogleAdminSession}
                value={curPass}
                onChange={(e) => setCurPass(e.target.value)}
                autoComplete="current-password"
                placeholder={isGoogleAdminSession ? 'Optional (signed in with Gmail)' : 'Enter current password'}
                className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="block text-xs font-bold text-[var(--muted)] mb-1">
                  {tr('New password (optional)', lang)}
                </span>
                <input
                  type={showAcctPass ? 'text' : 'password'}
                  value={newPass}
                  onChange={(e) => setNewPass(e.target.value)}
                  autoComplete="new-password"
                  minLength={6}
                  placeholder="At least 6 characters"
                  className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
                />
              </label>
              <label className="block">
                <span className="block text-xs font-bold text-[var(--muted)] mb-1">
                  {tr('Confirm new password', lang)}
                </span>
                <input
                  type={showAcctPass ? 'text' : 'password'}
                  value={confirmPass}
                  onChange={(e) => setConfirmPass(e.target.value)}
                  autoComplete="new-password"
                  minLength={6}
                  placeholder="Repeat new password"
                  className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
                />
              </label>
            </div>

            <label className="flex items-center gap-2 text-xs text-[var(--muted)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showAcctPass}
                onChange={(e) => setShowAcctPass(e.target.checked)}
              />
              {tr('Show password', lang)}
            </label>

            <button
              type="submit"
              disabled={acctBusy}
              className="w-full py-2.5 rounded-lg bg-[var(--navy)] text-white font-semibold hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] transition cursor-pointer disabled:opacity-50"
            >
              {acctBusy ? 'Updating...' : tr('Update account', lang)}
            </button>
          </form>

          {/* Language & Appearance */}
          <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-5 space-y-3 text-sm">
            <h2 className="text-base font-bold">{tr('Appearance', lang)}</h2>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-semibold">Portal language</div>
                <div className="text-xs text-[var(--muted)]">
                  Switch between English and Chichewa — translates navigation, headings, remarks, and report cards across the portal
                </div>
              </div>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => onSetLang('en')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                    lang === 'en' ? 'bg-[var(--navy)] text-white border-[var(--navy)]' : 'border-[var(--line)]'
                  }`}
                >
                  English
                </button>
                <button
                  type="button"
                  onClick={() => onSetLang('ny')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                    lang === 'ny' ? 'bg-[var(--navy)] text-white border-[var(--navy)]' : 'border-[var(--line)]'
                  }`}
                >
                  Chichewa
                </button>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--line)]">
              <div>
                <div className="font-semibold">Color theme</div>
                <div className="text-xs text-[var(--muted)]">Currently {theme} mode</div>
              </div>
              <button
                type="button"
                onClick={onToggleTheme}
                className="px-3.5 py-1.5 rounded-lg text-xs font-semibold border border-[var(--line)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer"
              >
                {tr('Toggle dark mode', lang)}
              </button>
            </div>
          </div>

          {/* Schools & Campuses Card */}
          {onOpenSchools && (
            <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-5 flex flex-wrap items-center justify-between gap-3 text-sm">
              <div>
                <h2 className="text-base font-bold">Schools &amp; campuses</h2>
                <p className="text-xs text-[var(--muted)]">
                  Currently managing <strong>{state.schools?.length || 1}</strong>{' '}
                  {(state.schools?.length || 1) === 1 ? 'school' : 'schools'}. Add additional schools or switch between them anytime.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenSchools}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-[var(--navy)] text-white hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] transition cursor-pointer"
              >
                Manage / add schools
              </button>
            </div>
          )}

          {/* Password Policy Card */}
          <div className="sis-callout">
            <strong>Password policy:</strong> Passwords never expire — students, teachers, and administrators keep their sign-in credentials permanently until changed or reset.
          </div>
        </div>
      </div>

      {/* Grading System */}
      <form onSubmit={saveGradingForm} className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-5 space-y-4 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold">{tr('Grading system', lang)}</h2>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                setBands((prev) => [
                  ...prev,
                  {
                    grade: Math.min(9, prev.length + 1),
                    min: 0,
                    max: 0,
                    points: Math.min(9, prev.length + 1),
                    label: 'Pass',
                  },
                ])
              }
              className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-[var(--line)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer"
            >
              + Add band
            </button>
            <button
              type="button"
              onClick={() => setBands(DEFAULT_GRADING.map((b) => ({ ...b })))}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-[var(--line)] cursor-pointer"
            >
              Reset default bands
            </button>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="block">
            <span className="block text-xs font-bold text-[var(--muted)] mb-1">Pass mark (%)</span>
            <input
              type="number"
              min={1}
              max={100}
              value={passMark}
              onChange={(e) => setPassMark(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
            />
          </label>
          <label className="block">
            <span className="block text-xs font-bold text-[var(--muted)] mb-1">Best subjects counted</span>
            <input
              type="number"
              min={1}
              max={12}
              value={minPasses}
              onChange={(e) => setMinPasses(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
            />
          </label>
          <label className="block">
            <span className="block text-xs font-bold text-[var(--muted)] mb-1">Maximum pass points</span>
            <input
              type="number"
              min={6}
              max={99}
              value={pointsCap}
              onChange={(e) => setPointsCap(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
          {bands.map((b, idx) => (
            <div key={idx} className="grid grid-cols-[1fr_1fr_1fr_1.4fr_auto] gap-1.5 p-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)] items-center">
              <input
                type="number"
                min={1}
                max={9}
                value={b.grade}
                onChange={(e) => {
                  const g = Number(e.target.value);
                  setBands((prev) => prev.map((x, i) => (i === idx ? { ...x, grade: g, points: g } : x)));
                }}
                className="px-2 py-1 rounded border border-[var(--line)] bg-[var(--surface)] text-xs font-bold"
                title="Grade"
              />
              <input
                type="number"
                min={0}
                max={100}
                value={b.min}
                onChange={(e) =>
                  setBands((prev) => prev.map((x, i) => (i === idx ? { ...x, min: Number(e.target.value) } : x)))
                }
                className="px-2 py-1 rounded border border-[var(--line)] bg-[var(--surface)] text-xs"
                title="Min"
              />
              <input
                type="number"
                min={0}
                max={100}
                value={b.max}
                onChange={(e) =>
                  setBands((prev) => prev.map((x, i) => (i === idx ? { ...x, max: Number(e.target.value) } : x)))
                }
                className="px-2 py-1 rounded border border-[var(--line)] bg-[var(--surface)] text-xs"
                title="Max"
              />
              <input
                value={b.label}
                onChange={(e) =>
                  setBands((prev) => prev.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)))
                }
                className="px-2 py-1 rounded border border-[var(--line)] bg-[var(--surface)] text-xs"
                title="Remark"
              />
              {bands.length > 1 && (
                <button
                  type="button"
                  onClick={() => setBands((prev) => prev.filter((_, i) => i !== idx))}
                  className="p-1 rounded text-red-600 hover:bg-red-500/15 cursor-pointer"
                  title="Remove band"
                  aria-label="Remove band"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>

        <button
          type="submit"
          className="px-5 py-2.5 rounded-lg bg-[var(--navy)] text-white font-semibold hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] transition cursor-pointer"
        >
          {tr('Save grading', lang)}
        </button>
      </form>

      {/* Backups & Data */}
      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-5 space-y-3 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold">{tr('Backups & data', lang)}</h2>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={async () => {
                try {
                  const next = await api.createBackup('Manual backup');
                  onState(next);
                  onToast('Backup snapshot created.');
                } catch (err) {
                  onToast(err instanceof Error ? err.message : 'Backup failed.', 'err');
                }
              }}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--navy)] text-white cursor-pointer"
            >
              {tr('Create backup', lang)}
            </button>
            <button
              type="button"
              onClick={() =>
                downloadFile(
                  `${sc.code.toLowerCase()}-portal-export.json`,
                  JSON.stringify({ school: sc, data: state.data }, null, 2),
                  'application/json'
                )
              }
              className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-[var(--line)] cursor-pointer"
            >
              {tr('Export data (JSON)', lang)}
            </button>
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-[var(--line)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              Restore from JSON
              <input
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (!f) return;
                  const reader = new FileReader();
                  reader.onload = () => {
                    try {
                      const parsed = JSON.parse(String(reader.result || ''));
                      if (!parsed || typeof parsed !== 'object' || !parsed.data || typeof parsed.data !== 'object') {
                        onToast('Invalid backup JSON file: missing portal data object.', 'err');
                        return;
                      }
                      setPendingJsonRestore({ filename: f.name, snapshot: parsed });
                    } catch {
                      onToast('Could not parse JSON backup file.', 'err');
                    }
                  };
                  reader.readAsText(f);
                }}
              />
            </label>
          </div>
        </div>

        {state.data.backups.length === 0 ? (
          <p className="text-xs text-[var(--muted)]">No backups saved yet.</p>
        ) : (
          <div className="divide-y divide-[var(--line)]">
            {state.data.backups.map((b) => (
              <div key={b.id} className="py-2 flex items-center justify-between gap-2">
                <div>
                  <span className="font-semibold">{b.label}</span>
                  <span className="text-xs text-[var(--muted)] ml-2">
                    by {b.by} · {fmtDateTime(b.at)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const next = await api.restoreBackup(b.id);
                      onState(next);
                      onToast('Backup restored.');
                    } catch (err) {
                      onToast(err instanceof Error ? err.message : 'Restore failed.', 'err');
                    }
                  }}
                  className="px-2.5 py-1 rounded text-xs font-semibold border border-[var(--line)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer"
                >
                  Restore
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <ConfirmModal
        open={Boolean(pendingJsonRestore)}
        title="Restore from JSON backup"
        message={`Restore portal data from "${pendingJsonRestore?.filename}"? A safety backup of your current data will be saved automatically first.`}
        confirmLabel="Restore backup"
        danger
        onCancel={() => setPendingJsonRestore(null)}
        onConfirm={async () => {
          if (!pendingJsonRestore) return;
          try {
            const next = await api.restoreJsonBackup(pendingJsonRestore.snapshot);
            onState(next);
            onToast('JSON backup restored successfully.');
          } catch (err) {
            onToast(err instanceof Error ? err.message : 'Restore failed.', 'err');
          } finally {
            setPendingJsonRestore(null);
          }
        }}
      />
    </div>
  );
}

export function SchoolsView({
  state,
  approvalsOnly = false,
  onState,
  onRefresh,
  onSwitchSession,
  onToast,
}: {
  state: PortalState;
  approvalsOnly?: boolean;
  onState: (next: PortalState) => void;
  onRefresh?: () => Promise<void>;
  onSwitchSession: (token: string, nextSession: Session) => Promise<void>;
  onToast: (text: string, tone?: 'ok' | 'err' | 'info') => void;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SanitizedSchool | null>(null);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [centreNumber, setCentreNumber] = useState('');
  const [district, setDistrict] = useState('');
  const [motto, setMotto] = useState('');
  const [headteacher, setHeadteacher] = useState('');
  const [adminName, setAdminName] = useState('School Administrator');
  const [adminUser, setAdminUser] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPass, setAdminPass] = useState('');
  const [showAdminPass, setShowAdminPass] = useState(false);
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [approvalFilter, setApprovalFilter] = useState<'pending' | 'all'>('pending');
  const [deleteTarget, setDeleteTarget] = useState<SanitizedSchool | null>(null);

  const isOwner = Boolean(state.isOwner);
  const allManagedSchools = state.schools || [state.school];
  const pendingCount = allManagedSchools.filter((s) => s.status === 'pending').length;
  const schools = allManagedSchools.filter((s) => {
    if (!approvalsOnly) return true;
    return approvalFilter === 'pending' ? s.status === 'pending' : s.status !== 'active';
  });

  function openNew() {
    setEditing(null);
    setName('');
    setCode('');
    setCentreNumber('');
    setDistrict('');
    setMotto('');
    setHeadteacher('');
    setAdminName('School Administrator');
    setAdminUser('');
    setAdminEmail(isOwner ? state.school.admin.email || '' : '');
    setAdminPass('');
    setShowAdminPass(false);
    setModalOpen(true);
  }

  function openEdit(sc: SanitizedSchool) {
    setEditing(sc);
    setName(sc.name);
    setCode(sc.code);
    setCentreNumber(sc.centreNumber);
    setDistrict(sc.district);
    setMotto(sc.motto || '');
    setHeadteacher(sc.headteacher || '');
    setAdminName(sc.admin.name || 'School Administrator');
    setAdminUser(sc.admin.username);
    setAdminEmail(sc.admin.email || '');
    setAdminPass('');
    setShowAdminPass(false);
    setModalOpen(true);
  }

  async function saveSchoolForm(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const next = editing
        ? await api.updateSchool(editing.id, {
            name,
            code,
            centreNumber,
            district,
            motto,
            headteacher,
            adminName,
            adminUser,
            adminEmail,
            adminPass: adminPass.trim() || undefined,
          })
        : await api.createSchool({
            name,
            code,
            centreNumber,
            district,
            motto,
            headteacher,
            adminName,
            adminUser,
            adminEmail,
            adminPass,
          });
      onState(next);
      setModalOpen(false);
      onToast(
        editing
          ? 'School updated.'
          : isOwner
            ? 'School added and activated.'
            : 'School submitted and awaiting owner approval.'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Save failed.', 'err');
    } finally {
      setSaving(false);
    }
  }

  async function changeSchoolStatus(sc: SanitizedSchool, status: 'active' | 'rejected' | 'suspended', label: string) {
    try {
      const next = await api.updateSchool(sc.id, { status });
      onState(next);
      onToast(`${sc.name} ${label}.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Status update failed.', 'err');
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[var(--surface)] border border-[var(--line)] rounded-xl p-4">
        <div className="text-sm">
          <div className="font-bold">
            {approvalsOnly ? `School approvals (${pendingCount} pending)` : `Managed schools (${schools.length})`}
          </div>
          <div className="text-xs text-[var(--muted)]">
            {approvalsOnly
              ? 'Only approved (active) schools can sign in. Approve or reject new school registrations here.'
              : `Active school: ${state.school.name} · Passwords across all schools never expire.`}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {approvalsOnly && (
            <div className="flex rounded-xl border border-[var(--line)] bg-[var(--surface-2)] p-0.5 gap-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setApprovalFilter('pending')}
                className={`px-3 py-1 rounded-lg cursor-pointer ${
                  approvalFilter === 'pending'
                    ? 'bg-[var(--navy)] text-white shadow-xs'
                    : 'text-[var(--muted)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)]'
                }`}
              >
                Pending ({pendingCount})
              </button>
              <button
                type="button"
                onClick={() => setApprovalFilter('all')}
                className={`px-3 py-1 rounded-lg cursor-pointer ${
                  approvalFilter === 'all'
                    ? 'bg-[var(--navy)] text-white shadow-xs'
                    : 'text-[var(--muted)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)]'
                }`}
              >
                All non-active
              </button>
            </div>
          )}
          {onRefresh && (
            <button
              type="button"
              disabled={refreshing}
              onClick={async () => {
                setRefreshing(true);
                try {
                  await onRefresh();
                  onToast('School list refreshed.', 'info');
                } catch (err) {
                  onToast(err instanceof Error ? err.message : 'Refresh failed.', 'err');
                } finally {
                  setRefreshing(false);
                }
              }}
              className="px-3 py-2 rounded-lg text-xs font-semibold border border-[var(--line)] bg-[var(--surface-2)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer disabled:opacity-50"
            >
              {refreshing ? 'Refreshing...' : 'Refresh'}
            </button>
          )}
          {!approvalsOnly && (
            <button
              type="button"
              onClick={openNew}
              className="px-4 py-2 rounded-lg text-sm font-semibold bg-[var(--navy)] text-white hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] transition cursor-pointer"
            >
              + Add school
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {schools.length === 0 ? (
          <div className="col-span-full p-6 bg-[var(--surface)] border border-[var(--line)] rounded-xl text-center text-sm text-[var(--muted)]">
            {approvalsOnly ? 'No pending school approvals right now.' : 'No schools registered.'}
          </div>
        ) : (
          schools.map((sc) => {
            const isCurrent = sc.id === state.school.id;
            const statusTone =
              sc.status === 'active'
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                : sc.status === 'pending'
                  ? 'bg-amber-500/15 text-amber-800 dark:text-amber-200 border-amber-500/30'
                  : 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30';
            return (
              <div
                key={sc.id}
                className={`bg-[var(--surface)] border rounded-xl p-4 space-y-3 ${
                  isCurrent ? 'border-[var(--navy)] ring-1 ring-[var(--navy)]/20' : 'border-[var(--line)]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={
                        sc.logo && sc.logo !== '/school-logo.webp'
                          ? sc.logo
                          : '/assets/aistudio/328116092_907923070401851_3416066785277071652_n_fc49b1da.jpg'
                      }
                      alt={sc.name}
                      className="w-10 h-10 rounded-lg object-contain bg-[var(--surface-2)] border border-[var(--line)] p-0.5 shrink-0"
                    />
                    <div className="min-w-0">
                      <h3 className="font-bold text-base truncate">{sc.name}</h3>
                      <div className="text-xs text-[var(--muted)] truncate">
                        Code: {sc.code} · Centre {sc.centreNumber || '—'} · {sc.district || 'Malawi'}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {isCurrent && (
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-[var(--navy)] text-white">
                        Open
                      </span>
                    )}
                    <span className={`text-xs font-bold px-2 py-0.5 rounded border uppercase ${statusTone}`}>
                      {sc.status}
                    </span>
                  </div>
                </div>
                <div className="text-xs text-[var(--muted)]">
                  Students: {sc.studentCount ?? '—'} · Teachers: {sc.teacherCount ?? '—'} · Admin: {sc.admin.name} ({sc.admin.username})
                  {sc.admin.email ? ` · Google: ${sc.admin.email}` : ''}
                </div>
                <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-[var(--line)]">
                  {!isCurrent && (sc.status === 'active' || isOwner) && (
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const res = await api.openSchool(sc.id);
                          await onSwitchSession(res.token, res.session);
                          onToast(`Switched to ${sc.name}.`);
                        } catch (err) {
                          onToast(err instanceof Error ? err.message : 'Could not open school.', 'err');
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--navy)] text-white hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] transition cursor-pointer"
                    >
                      Open school portal
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openEdit(sc)}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-[var(--line)] hover:bg-[var(--hover-orange)] hover:text-[var(--hover-orange-ink)] cursor-pointer"
                  >
                    Edit
                  </button>
                  {isOwner && sc.status !== 'active' && (
                    <button
                      type="button"
                      onClick={() => changeSchoolStatus(sc, 'active', 'approved and activated')}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer"
                    >
                      Approve
                    </button>
                  )}
                  {isOwner && sc.status === 'pending' && (
                    <button
                      type="button"
                      onClick={() => changeSchoolStatus(sc, 'rejected', 'rejected')}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-amber-400 text-amber-700 dark:text-amber-300 hover:bg-amber-600 hover:text-white cursor-pointer"
                    >
                      Reject
                    </button>
                  )}
                  {isOwner && sc.status === 'active' && !isCurrent && (
                    <button
                      type="button"
                      onClick={() => changeSchoolStatus(sc, 'suspended', 'suspended')}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-[var(--line)] hover:bg-amber-600 hover:text-white cursor-pointer"
                    >
                      Suspend
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isCurrent || allManagedSchools.length <= 1}
                    title={
                      allManagedSchools.length <= 1
                        ? 'At least one school must remain'
                        : isCurrent
                          ? 'Switch to another school before deleting'
                          : 'Delete school'
                    }
                    onClick={() => setDeleteTarget(sc)}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-red-300 text-red-600 hover:bg-red-600 hover:text-white cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    Delete
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      <Modal open={modalOpen} title={editing ? `Edit ${editing.name}` : 'Add new school'} onClose={() => setModalOpen(false)}>
        <form onSubmit={saveSchoolForm} className="space-y-3 text-sm">
          <label className="block">
            <span className="block text-xs font-bold text-[var(--muted)] mb-1">School name</span>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Chinsapo Secondary School"
              className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
            />
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">Code</span>
              <input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="SCH"
                className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
              />
            </label>
            <label className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">Centre No</span>
              <input
                value={centreNumber}
                onChange={(e) => setCentreNumber(e.target.value)}
                placeholder="0000"
                className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
              />
            </label>
            <label className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">District</span>
              <input
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                placeholder="District"
                className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
              />
            </label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">Motto (optional)</span>
              <input
                value={motto}
                onChange={(e) => setMotto(e.target.value)}
                placeholder="School motto"
                className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
              />
            </label>
            <label className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">Head teacher (optional)</span>
              <input
                value={headteacher}
                onChange={(e) => setHeadteacher(e.target.value)}
                placeholder="Head Teacher"
                className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
              />
            </label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">Admin display name</span>
              <input
                value={adminName}
                onChange={(e) => setAdminName(e.target.value)}
                placeholder="School Administrator"
                className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
              />
            </label>
            <label className="block">
              <span className="block text-xs font-bold text-[var(--muted)] mb-1">Admin username</span>
              <input
                required
                minLength={3}
                value={adminUser}
                onChange={(e) => setAdminUser(e.target.value)}
                placeholder="admin"
                className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
              />
            </label>
          </div>
          <label className="block">
            <span className="block text-xs font-bold text-[var(--muted)] mb-1">
              Authorized Google email(s) (optional)
            </span>
            <input
              value={adminEmail}
              onChange={(e) => setAdminEmail(e.target.value)}
              placeholder="admin@gmail.com, head@gmail.com"
              className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)] font-mono text-xs"
            />
          </label>
          <label className="block">
            <span className="block text-xs font-bold text-[var(--muted)] mb-1">
              {editing ? 'New admin password (leave blank to keep current)' : 'Admin password (min 6 chars — never expires)'}
            </span>
            <input
              type={showAdminPass ? 'text' : 'password'}
              required={!editing}
              minLength={6}
              value={adminPass}
              onChange={(e) => setAdminPass(e.target.value)}
              placeholder={editing ? 'Leave blank to keep existing password' : 'At least 6 characters'}
              className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)]"
            />
          </label>
          <label className="flex items-center gap-2 text-xs text-[var(--muted)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showAdminPass}
              onChange={(e) => setShowAdminPass(e.target.checked)}
            />
            Show password
          </label>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-[var(--line)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-[var(--navy)] text-white font-semibold cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Saving...' : editing ? 'Save changes' : 'Create school'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete school"
        message={`Delete ${deleteTarget?.name} and all its records?`}
        confirmLabel="Delete"
        danger
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            const next = await api.deleteSchool(deleteTarget.id);
            onState(next);
            onToast('School deleted.');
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
