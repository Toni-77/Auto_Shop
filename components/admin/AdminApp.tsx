'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { adminCountNew } from '@/actions/admin';
import {
  adminResetPassword,
  adminSignIn,
  adminSignOut,
  adminToken,
  authConfigured,
  watchAdminUser,
  type AdminUser,
} from '@/lib/admin-auth-client';
import type { Result } from '@/lib/admin-types';
import { Logo } from '@/components/Logo';
import { AdminContext, type AdminCtx, type AppointmentDraft, type Tab } from './shared';
import OverviewScreen from './OverviewScreen';
import QuotesScreen from './QuotesScreen';
import CalendarScreen from './CalendarScreen';
import CustomersScreen from './CustomersScreen';
import ReviewsScreen from './ReviewsScreen';
import AppointmentForm from './AppointmentForm';

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'overview', label: 'Overview', icon: 'M3 12l9-8 9 8M5 10v10h14V10' },
  { id: 'quotes', label: 'Quotes', icon: 'M4 4h16v16H4zM8 9h8M8 13h8M8 17h5' },
  { id: 'calendar', label: 'Calendar', icon: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4' },
  { id: 'customers', label: 'Customers', icon: 'M9 11a4 4 0 100-8 4 4 0 000 8zM2 21a7 7 0 0114 0M16 4a4 4 0 010 7M22 21a7 7 0 00-4-6' },
  { id: 'reviews', label: 'Reviews', icon: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z' },
];

function SignIn({ notice }: { notice: string | null }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok?: boolean } | null>(notice ? { text: notice } : null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await adminSignIn(email, password);
    } catch {
      setMsg({ text: 'Wrong email or password.' });
    } finally {
      setBusy(false);
    }
  }

  async function reset() {
    if (!email.trim()) return setMsg({ text: 'Enter your email first, then choose Forgot password.' });
    try {
      await adminResetPassword(email);
      setMsg({ text: 'Check your email for a link to set a new password.', ok: true });
    } catch {
      setMsg({ text: 'Couldn’t send the reset email. Check the address.' });
    }
  }

  return (
    <main className="a-signin">
      <form className="a-card a-signin-card" onSubmit={submit}>
        <Logo width={200} />
        <h1 className="a-h1">Admin sign in</h1>
        {!authConfigured && (
          <p className="a-alert" role="alert">
            Sign-in isn’t set up yet: add NEXT_PUBLIC_FIREBASE_API_KEY (see SETUP.md).
          </p>
        )}
        {msg && (
          <p className={msg.ok ? 'a-alert a-alert-ok' : 'a-alert'} role="alert">{msg.text}</p>
        )}
        <label className="a-field">
          <span>Email</span>
          <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="a-field">
          <span>Password</span>
          <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <button className="a-btn a-btn-red a-btn-wide" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <button type="button" className="a-link" onClick={reset}>Forgot password?</button>
      </form>
    </main>
  );
}

export default function AdminApp() {
  const [user, setUser] = useState<AdminUser | null | undefined>(undefined);
  const [signOutNotice, setSignOutNotice] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('overview');
  const [quoteId, setQuoteId] = useState<string | null>(null);
  const [customerKey, setCustomerKey] = useState<string | null>(null);
  const [draft, setDraft] = useState<AppointmentDraft | null>(null);
  const [dataVersion, setDataVersion] = useState(0);
  const [calendarJump, setCalendarJump] = useState<string | null>(null);
  const [newCount, setNewCount] = useState(0);
  const [toastMsg, setToastMsg] = useState<{ text: string; tone: 'ok' | 'error' } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => (authConfigured ? watchAdminUser(setUser) : (setUser(null), undefined)), []);

  const toast = useCallback((text: string, tone: 'ok' | 'error' = 'ok') => {
    setToastMsg({ text, tone });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(null), 3500);
  }, []);

  const call = useCallback(
    async <T,>(fn: (token: string) => Promise<Result<T>>): Promise<Result<T>> => {
      try {
        const res = await fn(await adminToken());
        if (!res.ok && res.signedOut) {
          setSignOutNotice(res.error); // tell them why they are back at the sign-in screen
          await adminSignOut();
        }
        return res;
      } catch {
        return { ok: false, error: 'Couldn’t reach the server. Check your connection and try again.' };
      }
    },
    [],
  );

  const refreshBadge = useCallback(() => {
    call(adminCountNew).then((r) => r.ok && setNewCount(r.data));
  }, [call]);

  useEffect(() => {
    if (!user) return;
    refreshBadge();
    const t = setInterval(refreshBadge, 60000);
    return () => clearInterval(t);
  }, [user, refreshBadge]);

  const ctx: AdminCtx = useMemo(
    () => ({
      email: user?.email ?? '',
      call,
      go: (t) => {
        setTab(t);
        if (t === 'quotes') setQuoteId(null);
        if (t === 'customers') setCustomerKey(null);
        window.scrollTo(0, 0);
      },
      openQuote: (id) => {
        setQuoteId(id);
        setTab('quotes');
        window.scrollTo(0, 0);
      },
      openCustomer: (key) => {
        setCustomerKey(key);
        setTab('customers');
        window.scrollTo(0, 0);
      },
      schedule: (d) => setDraft(d),
      toast,
      refreshBadge,
    }),
    [user, call, toast, refreshBadge],
  );

  if (user === undefined) return <main className="a-signin" aria-busy="true" />;
  if (!user) return <SignIn notice={signOutNotice} />;

  return (
    <AdminContext.Provider value={ctx}>
      <div className="a-app">
        <header className="a-top">
          <Logo width={110} />
          <nav className="a-tabs a-tabs-top" aria-label="Admin sections">
            {TABS.map((t) => (
              <button key={t.id} type="button" className={tab === t.id ? 'is-on' : ''} aria-current={tab === t.id ? 'page' : undefined} onClick={() => ctx.go(t.id)}>
                {t.label}
                {t.id === 'quotes' && newCount > 0 && <span className="a-dot">{newCount}</span>}
              </button>
            ))}
          </nav>
          <div className="a-who">
            <span>{user.email}</span>
            <button type="button" className="a-btn a-btn-sm" onClick={() => { setSignOutNotice(null); adminSignOut(); }}>Sign out</button>
          </div>
        </header>

        <main className="a-main">
          {tab === 'overview' && <OverviewScreen version={dataVersion} />}
          {tab === 'quotes' && <QuotesScreen openId={quoteId} setOpenId={setQuoteId} version={dataVersion} />}
          {tab === 'calendar' && (
            <CalendarScreen version={dataVersion} jumpTo={calendarJump} clearJump={() => setCalendarJump(null)} />
          )}
          {tab === 'customers' && <CustomersScreen openKey={customerKey} setOpenKey={setCustomerKey} version={dataVersion} />}
          {tab === 'reviews' && <ReviewsScreen />}
        </main>

        <nav className="a-tabs a-tabs-bottom" aria-label="Admin sections">
          {TABS.map((t) => (
            <button key={t.id} type="button" className={tab === t.id ? 'is-on' : ''} aria-current={tab === t.id ? 'page' : undefined} onClick={() => ctx.go(t.id)}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={t.icon} /></svg>
              <span>{t.label}</span>
              {t.id === 'quotes' && newCount > 0 && <span className="a-dot">{newCount}</span>}
            </button>
          ))}
        </nav>

        {draft && (
          <AppointmentForm
            draft={draft}
            onClose={() => setDraft(null)}
            onSaved={(startIso) => {
              setDraft(null);
              setDataVersion((v) => v + 1);
              setCalendarJump(startIso);
              refreshBadge();
            }}
          />
        )}

        {toastMsg && (
          <div className={`a-toast ${toastMsg.tone === 'error' ? 'is-error' : ''}`} role="status">{toastMsg.text}</div>
        )}
      </div>
    </AdminContext.Provider>
  );
}
