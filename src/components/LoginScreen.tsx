import React, { useState } from 'react';
import { GraduationCap, User, Lock, Eye, EyeOff, MessageSquare } from 'lucide-react';
import type { Lang, PublicInfo, Session, UserRole } from '../types';
import { api, setAuthToken } from '../lib/api';

function GoogleLogoSvg() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.66-5.17 3.66-9.17z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.2v3.15C3.18 21.32 7.3 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.2C.44 8.12 0 9.87 0 12s.44 3.88 1.2 5.42l4.08-3.15z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.3 0 3.18 2.68 1.2 6.58l4.08 3.15c.95-2.83 3.6-4.98 6.72-4.98z"
      />
    </svg>
  );
}

export function LoginScreen({
  publicInfo,
  lang,
  onSetLang,
  onAuthenticated,
  onRefreshPublic,
}: {
  publicInfo: PublicInfo;
  lang: Lang;
  onSetLang: (l: Lang) => void;
  onAuthenticated: (session: Session) => void;
  onRefreshPublic?: () => Promise<void>;
}) {
  const [role, setRole] = useState<'admin' | 'teacher' | 'student'>('student');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);

  // School selector state
  const schoolList = publicInfo.schools || [];
  const [selectedSchoolId, setSelectedSchoolId] = useState<string>(
    schoolList[0]?.id || publicInfo.school?.id || 'sch_main'
  );
  const school = schoolList.find((s) => s.id === selectedSchoolId) || schoolList[0] || publicInfo.school || {
    id: 'sch_main',
    name: 'MARANATHA GIRLS ACADEMY',
    code: 'MGA',
    centreNumber: '1154',
    motto: 'Meliora Sequamur',
    logo: '/assets/aistudio/328116092_907923070401851_3416066785277071652_n_fc49b1da.jpg',
  };

  const needsAdminSetup = !publicInfo.adminConfigured && !publicInfo.envAdminConfigured;

  // Gmail-verified admin password reset state
  const [resetMode, setResetMode] = useState(false);
  const [verifiedGoogle, setVerifiedGoogle] = useState<{ idToken: string; email: string } | null>(null);
  const [resetUsername, setResetUsername] = useState('');
  const [resetNewPass, setResetNewPass] = useState('');
  const [resetConfirmPass, setResetConfirmPass] = useState('');

  // Public new-school registration state
  const [registerMode, setRegisterMode] = useState(false);
  const [regSchoolName, setRegSchoolName] = useState('');
  const [regCode, setRegCode] = useState('');
  const [regCentre, setRegCentre] = useState('');
  const [regDistrict, setRegDistrict] = useState('');
  const [regAdminName, setRegAdminName] = useState('');
  const [regAdminUser, setRegAdminUser] = useState('');
  const [regAdminEmail, setRegAdminEmail] = useState('');
  const [regGoogleToken, setRegGoogleToken] = useState('');
  const [regAdminPass, setRegAdminPass] = useState('');
  const [regConfirmPass, setRegConfirmPass] = useState('');
  const [regResult, setRegResult] = useState<{ name: string; code: string; message: string } | null>(null);

  async function handleGoogleAdminSignIn() {
    setError('');
    setGoogleBusy(true);
    try {
      const { signInWithAdminGoogle } = await import('../lib/firebase');
      const gRes = await signInWithAdminGoogle();
      const res = await api.googleLogin(gRes.idToken, school.id);
      setAuthToken(res.token);
      onAuthenticated(res.session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setGoogleBusy(false);
    }
  }

  async function handleVerifyGmailForReset() {
    setError('');
    setGoogleBusy(true);
    try {
      const { signInWithAdminGoogle } = await import('../lib/firebase');
      const gRes = await signInWithAdminGoogle();
      setVerifiedGoogle({ idToken: gRes.idToken, email: gRes.email });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google verification failed.');
    } finally {
      setGoogleBusy(false);
    }
  }

  async function handleGoogleForRegistration() {
    setError('');
    setGoogleBusy(true);
    try {
      const { signInWithAdminGoogle } = await import('../lib/firebase');
      const gRes = await signInWithAdminGoogle();
      setRegAdminEmail(gRes.email);
      setRegGoogleToken(gRes.idToken);
      if (!regAdminName) setRegAdminName(gRes.displayName);
      if (!regSchoolName) setRegSchoolName(`${gRes.displayName.split(' ')[0] || 'My'} School`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not sign in with Google.');
    } finally {
      setGoogleBusy(false);
    }
  }

  async function handleGmailPasswordReset(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!verifiedGoogle) {
      setError('Please verify your authorized Gmail account first.');
      return;
    }
    const p = resetNewPass.trim();
    const c = resetConfirmPass.trim();
    const u = resetUsername.trim();
    if (p.length < 6) {
      setError('New password must be at least 6 characters.');
      return;
    }
    if (p !== c) {
      setError('New password and confirmation do not match.');
      return;
    }
    setBusy(true);
    try {
      const res = await api.resetAdminPasswordWithGoogle({
        idToken: verifiedGoogle.idToken,
        newPassword: p,
        confirmPassword: c,
        username: u || undefined,
        schoolId: school.id,
      });
      setAuthToken(res.token);
      onAuthenticated(res.session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reset administrator password.');
    } finally {
      setBusy(false);
    }
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const u = username.trim();
    const p = role === 'student' ? 'student-exam-login' : password.trim();
    if (role === 'student') {
      if (!u) {
        setError('Enter your unique exam number.');
        return;
      }
    } else if (!u || !p) {
      setError('Enter both your username and password.');
      return;
    }
    setBusy(true);
    try {
      const res = await api.login({ role: role as UserRole, username: u, password: p, schoolId: school.id });
      setAuthToken(res.token);
      onAuthenticated(res.session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleAdminSetup(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const u = setupUser.trim();
    const p = setupPass.trim();
    const c = setupConfirm.trim();
    if (u.length < 3) {
      setError('Username must be at least 3 characters.');
      return;
    }
    if (p.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (p !== c) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const res = await api.setupAdmin({
        name: setupName.trim() || 'School Administrator',
        username: u,
        password: p,
        confirmPassword: c,
        schoolId: school.id,
      });
      setAuthToken(res.token);
      onAuthenticated(res.session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not complete administrator setup.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRegisterSchool(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const sName = regSchoolName.trim();
    const u = regAdminUser.trim();
    const p = regAdminPass.trim();
    const c = regConfirmPass.trim();
    if (!sName) {
      setError('School name is required.');
      return;
    }
    if (u.length < 3) {
      setError('Admin username must be at least 3 characters.');
      return;
    }
    if (p.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (p !== c) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const res = await api.registerSchool({
        name: sName,
        code: regCode.trim() || undefined,
        centreNumber: regCentre.trim() || undefined,
        district: regDistrict.trim() || undefined,
        adminName: regAdminName.trim() || 'School Administrator',
        adminUser: u,
        adminEmail: regAdminEmail.trim() || undefined,
        adminPass: p,
        confirmPassword: c,
        googleIdToken: regGoogleToken || undefined,
      });
      setRegResult({
        name: res.school.name,
        code: res.school.code,
        message: res.message,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit school registration.');
    } finally {
      setBusy(false);
    }
  }

  const [setupName, setSetupName] = useState('');
  const [setupUser, setSetupUser] = useState('admin');
  const [setupPass, setSetupPass] = useState('');
  const [setupConfirm, setSetupConfirm] = useState('');

  return (
    <main className="min-h-screen flex items-center justify-center p-4 bg-[radial-gradient(ellipse_at_15%_15%,#15284f,transparent_60%),radial-gradient(ellipse_at_85%_85%,#0b182d,transparent_60%),#070d18]">
      <div className="w-full max-w-[460px] bg-[#0c1930] border border-[#1b325c] rounded-[32px] shadow-[0_25px_80px_-15px_rgba(5,12,25,0.8)] text-slate-100 overflow-hidden relative">
        {/* Top ambient gold glow */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-3/4 h-1 bg-gradient-to-r from-transparent via-[#f59a23] to-transparent" />

        <div className="p-7 sm:p-9">
          {/* Header School Logo */}
          <div className="flex flex-col items-center text-center">
            <div className="w-20 h-20 rounded-full bg-[#13284f] border-2 border-[#f59a23] flex items-center justify-center shadow-[0_10px_30px_rgba(245,154,35,0.3)] mb-4 overflow-hidden relative">
              <img
                src={school.logo || '/assets/aistudio/328116092_907923070401851_3416066785277071652_n_fc49b1da.jpg'}
                alt="Maranatha Girls Academy Logo"
                className="w-full h-full object-cover"
              />
            </div>

            <h1 className="text-2xl sm:text-[26px] font-extrabold tracking-wider text-[#f59a23] uppercase mb-1">
              MARANATHA GIRLS ACADEMY
            </h1>
            <p className="text-[11px] font-bold tracking-[0.22em] uppercase text-[#ffe4a3] mb-1.5">
              {school.motto || 'Meliora Sequamur'}
            </p>
            <p className="text-white text-base font-semibold mb-1">School Management System</p>
            <p className="text-slate-400 text-xs mb-6">Login to access your portal</p>
          </div>

          {/* School / Role Switcher */}
          {!registerMode && (
            <div className="space-y-3 mb-6">
              {schoolList.length > 1 && (
                <div>
                  <select
                    value={school.id}
                    onChange={(e) => {
                      setSelectedSchoolId(e.target.value);
                      setError('');
                    }}
                    className="w-full px-3.5 py-2.5 rounded-full border border-[#1e355c] bg-[#122442] text-xs font-semibold text-white focus:outline-none focus:border-[#f59a23]"
                  >
                    {schoolList.map((sc) => (
                      <option key={sc.id} value={sc.id} className="bg-[#0c1930] text-white">
                        {sc.name} ({sc.code})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-3 gap-2 bg-[#081224] p-1.5 rounded-full border border-[#16294d]">
                {(
                  [
                    ['student', 'Student'],
                    ['teacher', 'Teacher'],
                    ['admin', 'Admin'],
                  ] as const
                ).map(([k, label]) => {
                  const active = role === k;
                  return (
                    <button
                      key={k}
                      type="button"
                      onClick={() => {
                        setRole(k);
                        setPassword('');
                        setError('');
                        if (k !== 'admin') setResetMode(false);
                      }}
                      className={`py-2 rounded-full text-xs font-bold transition cursor-pointer ${
                        active
                          ? 'bg-[#f59a23] text-slate-950 shadow-md font-extrabold'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {error && (
            <div className="bg-red-500/15 text-red-300 border border-red-500/30 px-3.5 py-2 rounded-xl text-xs mb-4" role="alert">
              {error}
            </div>
          )}

          {registerMode ? (
            regResult ? (
              <div className="space-y-4 text-center">
                <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 space-y-2 text-sm">
                  <div className="inline-block text-[11px] font-bold uppercase tracking-wide px-2.5 py-0.5 rounded bg-amber-500/20 text-amber-200">
                    Pending owner approval
                  </div>
                  <div className="font-bold text-base text-white">
                    {regResult.name} ({regResult.code})
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">{regResult.message}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setRegisterMode(false);
                    setRegResult(null);
                  }}
                  className="w-full py-3 px-4 rounded-full font-bold text-white bg-[#1e355c] hover:bg-[#28477d] transition cursor-pointer"
                >
                  Back to Sign In
                </button>
              </div>
            ) : (
              <form onSubmit={handleRegisterSchool} className="space-y-3 text-xs">
                <input
                  required
                  value={regSchoolName}
                  onChange={(e) => setRegSchoolName(e.target.value)}
                  placeholder="School Name (e.g. Maranatha Girls Academy)"
                  className="w-full px-4 py-3 rounded-full border border-[#1e355c] bg-[#122442] text-white focus:outline-none focus:border-[#f59a23]"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    required
                    value={regAdminName}
                    onChange={(e) => setRegAdminName(e.target.value)}
                    placeholder="Admin Full Name"
                    className="w-full px-4 py-3 rounded-full border border-[#1e355c] bg-[#122442] text-white focus:outline-none focus:border-[#f59a23]"
                  />
                  <input
                    required
                    value={regAdminUser}
                    onChange={(e) => setRegAdminUser(e.target.value)}
                    placeholder="Admin Username"
                    className="w-full px-4 py-3 rounded-full border border-[#1e355c] bg-[#122442] text-white focus:outline-none focus:border-[#f59a23]"
                  />
                </div>
                <input
                  type="email"
                  value={regAdminEmail}
                  onChange={(e) => setRegAdminEmail(e.target.value)}
                  placeholder="Admin Gmail (optional)"
                  className="w-full px-4 py-3 rounded-full border border-[#1e355c] bg-[#122442] text-white focus:outline-none focus:border-[#f59a23]"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={regAdminPass}
                    onChange={(e) => setRegAdminPass(e.target.value)}
                    placeholder="Password"
                    className="w-full px-4 py-3 rounded-full border border-[#1e355c] bg-[#122442] text-white focus:outline-none focus:border-[#f59a23]"
                  />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={regConfirmPass}
                    onChange={(e) => setRegConfirmPass(e.target.value)}
                    placeholder="Confirm password"
                    className="w-full px-4 py-3 rounded-full border border-[#1e355c] bg-[#122442] text-white focus:outline-none focus:border-[#f59a23]"
                  />
                </div>
                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setRegisterMode(false)}
                    className="px-4 py-2.5 rounded-full font-bold border border-[#1e355c] bg-[#122442] text-slate-300 hover:text-white cursor-pointer"
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="flex-1 py-2.5 px-4 rounded-full font-bold text-slate-950 bg-[#f59a23] hover:bg-[#f6a53b] cursor-pointer"
                  >
                    {busy ? 'Submitting...' : 'Register School'}
                  </button>
                </div>
              </form>
            )
          ) : needsAdminSetup ? (
            <form onSubmit={handleAdminSetup} className="space-y-3.5 text-xs">
              <input
                value={setupName}
                onChange={(e) => setSetupName(e.target.value)}
                placeholder="Administrator Name"
                className="w-full px-4 py-3 rounded-full border border-[#1e355c] bg-[#122442] text-white focus:outline-none focus:border-[#f59a23]"
              />
              <input
                value={setupUser}
                onChange={(e) => setSetupUser(e.target.value)}
                placeholder="Admin Username"
                required
                className="w-full px-4 py-3 rounded-full border border-[#1e355c] bg-[#122442] text-white focus:outline-none focus:border-[#f59a23]"
              />
              <input
                type="password"
                value={setupPass}
                onChange={(e) => setSetupPass(e.target.value)}
                placeholder="Password (min 6 chars)"
                required
                minLength={6}
                className="w-full px-4 py-3 rounded-full border border-[#1e355c] bg-[#122442] text-white focus:outline-none focus:border-[#f59a23]"
              />
              <input
                type="password"
                value={setupConfirm}
                onChange={(e) => setSetupConfirm(e.target.value)}
                placeholder="Confirm Password"
                required
                minLength={6}
                className="w-full px-4 py-3 rounded-full border border-[#1e355c] bg-[#122442] text-white focus:outline-none focus:border-[#f59a23]"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full py-3.5 px-6 rounded-full font-bold text-slate-950 bg-gradient-to-r from-[#f59a23] to-[#e88512] hover:opacity-95 shadow-[0_10px_25px_rgba(245,154,35,0.4)] transition cursor-pointer"
              >
                {busy ? 'Saving...' : 'Save & Initialize Portal'}
              </button>
            </form>
          ) : role === 'admin' && resetMode ? (
            <form onSubmit={handleGmailPasswordReset} className="space-y-3.5 text-xs">
              {verifiedGoogle ? (
                <div className="p-3 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-semibold flex items-center justify-between">
                  <span>Verified: {verifiedGoogle.email}</span>
                  <button type="button" onClick={handleVerifyGmailForReset} className="underline cursor-pointer">Change</button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleVerifyGmailForReset}
                  className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-full border border-[#1e355c] bg-[#122442] text-white font-bold hover:bg-[#19325c] cursor-pointer"
                >
                  <GoogleLogoSvg />
                  <span>Verify Authorized Gmail</span>
                </button>
              )}
              <input
                type="password"
                value={resetNewPass}
                onChange={(e) => setResetNewPass(e.target.value)}
                placeholder="New Password (min 6 chars)"
                required
                minLength={6}
                className="w-full px-4 py-3 rounded-full border border-[#1e355c] bg-[#122442] text-white focus:outline-none focus:border-[#f59a23]"
              />
              <input
                type="password"
                value={resetConfirmPass}
                onChange={(e) => setResetConfirmPass(e.target.value)}
                placeholder="Confirm New Password"
                required
                minLength={6}
                className="w-full px-4 py-3 rounded-full border border-[#1e355c] bg-[#122442] text-white focus:outline-none focus:border-[#f59a23]"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setResetMode(false)}
                  className="px-4 py-3 rounded-full font-bold border border-[#1e355c] bg-[#122442] text-slate-300 cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={busy || !verifiedGoogle}
                  className="flex-1 py-3 px-6 rounded-full font-bold text-slate-950 bg-[#f59a23] cursor-pointer disabled:opacity-50"
                >
                  {busy ? 'Resetting...' : 'Reset Password'}
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-4">
              {/* Username Input */}
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                  <User className="w-4 h-4 text-[#f59a23]" />
                </div>
                <input
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder={
                    role === 'admin'
                      ? 'Admin Username or Gmail'
                      : role === 'student'
                        ? 'Enter Unique Exam Number (e.g. 1001C)'
                        : 'Teacher Username'
                  }
                  required
                  className="w-full pl-11 pr-4 py-3.5 rounded-full border border-[#1e3863] bg-[#122442] text-white placeholder-[#8fa4c7] text-sm focus:outline-none focus:border-[#f59a23] shadow-inner"
                />
              </div>

              {/* Password Input (Only for Admin / Teacher) */}
              {role !== 'student' && (
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                    <Lock className="w-4 h-4 text-[#f59a23]" />
                  </div>
                  <input
                    type={showPass ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    placeholder="Password"
                    required
                    className="w-full pl-11 pr-11 py-3.5 rounded-full border border-[#1e3863] bg-[#122442] text-white placeholder-[#8fa4c7] text-sm focus:outline-none focus:border-[#f59a23] shadow-inner"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass(!showPass)}
                    className="absolute inset-y-0 right-0 pr-4 flex items-center text-[#8fa4c7] hover:text-white cursor-pointer"
                    title={showPass ? 'Hide password' : 'Show password'}
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              )}

              {/* Forgot Password / Options */}
              <div className="flex items-center justify-between text-xs px-1">
                {role !== 'student' && (
                  <label className="flex items-center gap-2 text-slate-400 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={showPass}
                      onChange={(e) => setShowPass(e.target.checked)}
                      className="w-3.5 h-3.5 rounded accent-[#f59a23]"
                    />
                    <span>Show password</span>
                  </label>
                )}
                {role === 'admin' && (
                  <button
                    type="button"
                    onClick={() => setResetMode(true)}
                    className="text-[#f59a23] hover:underline font-bold cursor-pointer ml-auto"
                  >
                    🔑 Forgot Password?
                  </button>
                )}
              </div>

              {/* Primary Login Button */}
              <button
                type="submit"
                disabled={busy || googleBusy || (role === 'student' && !username.trim())}
                className="w-full py-3.5 px-6 rounded-full font-bold text-slate-950 bg-gradient-to-r from-[#f59a23] via-[#f7a436] to-[#e88512] hover:opacity-95 shadow-[0_12px_30px_rgba(245,154,35,0.45)] transition duration-150 flex items-center justify-center gap-2 text-sm tracking-wide cursor-pointer disabled:opacity-60"
              >
                <span>➔</span>
                <span>{busy ? 'Signing in...' : role === 'student' ? 'Access Student Exam Results' : 'Login to Portal'}</span>
              </button>

              <div className="text-center text-[11px] text-slate-400">
                Press <kbd className="px-1.5 py-0.5 rounded bg-[#162d56] border border-[#26457c] text-slate-200 font-mono">Enter</kbd> to sign in
              </div>

              {/* Google Admin Sign In Button if admin */}
              {role === 'admin' && publicInfo.googleAuthEnabled !== false && (
                <button
                  type="button"
                  disabled={googleBusy || busy}
                  onClick={handleGoogleAdminSignIn}
                  className="w-full flex items-center justify-center gap-2.5 py-3 px-4 rounded-full border border-[#1e3863] bg-[#122442] hover:bg-[#19335e] text-white font-semibold text-xs shadow transition cursor-pointer"
                >
                  <GoogleLogoSvg />
                  <span>{googleBusy ? 'Connecting...' : 'Sign in with Google'}</span>
                </button>
              )}
            </form>
          )}

          {/* Secondary Action / Check Examination Results */}
          <div className="mt-6 pt-5 border-t border-[#172c54] text-center space-y-3">
            <div className="text-xs text-slate-400 flex items-center justify-center gap-2">
              <MessageSquare className="w-3.5 h-3.5 text-[#f59a23]" />
              <span>Need exam results on WhatsApp?</span>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 text-xs text-slate-400 pt-1">
              <a
                href="https://wa.me/265994588489?text=Hello%20Maranatha%20Girls%20Academy%20Support,%20I%20need%20assistance%20with%20exam%20results."
                target="_blank"
                rel="noopener noreferrer"
                className="text-emerald-400 hover:underline font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <span>WhatsApp Support (+265 994 588 489)</span>
              </a>
              <span>·</span>
              <button
                type="button"
                onClick={() => {
                  setRegisterMode(true);
                  setRegResult(null);
                }}
                className="text-[#f59a23] hover:underline font-semibold cursor-pointer"
              >
                + Add School Portal
              </button>
            </div>

            <div className="text-[11px] text-slate-500 pt-2 flex items-center justify-center gap-2">
              <span>Terms and Conditions</span>
              <span>|</span>
              <span>Privacy Policy</span>
            </div>
          </div>
        </div>

        {/* Bottom copyright */}
        <footer className="py-3 bg-[#081224] border-t border-[#16294d] text-center text-[10px] text-slate-500 tracking-wider">
          © Maranatha Girls Academy 2026 · Saved Forever Across Devices
        </footer>
      </div>
    </main>
  );
}
