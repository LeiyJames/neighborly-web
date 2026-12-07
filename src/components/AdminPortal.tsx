import React, { useCallback, useEffect, useState } from 'react';
import {
  clearRuntimeSupabaseConfig,
  getSupabaseClient,
  getSupabaseConfig,
  saveRuntimeSupabaseConfig,
} from '../lib/supabase';

interface PaymentRow {
  id: string;
  user_id: string;
  amount_centavos: number;
  gcash_reference_number: string;
  sender_name: string;
  sender_gcash_number: string;
  receipt_storage_path: string;
  receipt_signed_url?: string;
  notes: string | null;
  status: 'pending' | 'approved' | 'rejected';
  rejection_reason: string | null;
  activated_until: string | null;
  created_at: string;
}

interface VerificationRow {
  id: string;
  user_id: string;
  verification_method: string;
  reference_notes: string;
  preferred_contact_window: string | null;
  status: 'pending' | 'approved' | 'rejected';
  document_type?: string | null;
  document_uris?: string[];
  signed_docs?: string[];
  created_at: string;
}

interface ReportRow {
  id: string;
  reporter_id: string;
  target_user_id: string | null;
  target_service_id: string | null;
  reason_category: string;
  description: string;
  is_safety_urgent: boolean;
  status: 'open' | 'investigating' | 'resolved' | 'dismissed';
  created_at: string;
}

type AdminTab = 'payments' | 'verifications' | 'reports';

export function AdminPortal() {
  const [configState, setConfigState] = useState(() => getSupabaseConfig());
  const [setupUrl, setSetupUrl] = useState('');
  const [setupAnonKey, setSetupAnonKey] = useState('');
  const [setupError, setSetupError] = useState<string | null>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authLoading, setAuthLoading] = useState(true);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [staffEmail, setStaffEmail] = useState<string | null>(null);
  const [staffRoles, setStaffRoles] = useState<string[]>([]);

  const [activeTab, setActiveTab] = useState<AdminTab>('payments');
  const [loadingData, setLoadingData] = useState(false);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [dataError, setDataError] = useState<string | null>(null);

  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [verifications, setVerifications] = useState<VerificationRow[]>([]);
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});

  const loadQueues = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setLoadingData(true);
    setDataError(null);

    try {
      const [payRes, verRes, repRes] = await Promise.all([
        supabase
          .from('provider_subscription_payments')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(50),
        supabase
          .from('verification_requests')
          .select('*')
          .eq('status', 'pending')
          .order('created_at', { ascending: true })
          .limit(50),
        supabase
          .from('reports')
          .select('*')
          .in('status', ['open', 'investigating'])
          .order('is_safety_urgent', { ascending: false })
          .order('created_at', { ascending: true })
          .limit(50),
      ]);

      if (payRes.error) throw payRes.error;
      if (verRes.error) throw verRes.error;
      if (repRes.error) throw repRes.error;

      const rawPayments = (payRes.data ?? []) as PaymentRow[];
      const signedPayments = await Promise.all(
        rawPayments.map(async (p) => {
          if (!p.receipt_storage_path || p.receipt_storage_path.startsWith('http')) {
            return { ...p, receipt_signed_url: p.receipt_storage_path };
          }
          const { data } = await supabase.storage
            .from('payment-receipts')
            .createSignedUrl(p.receipt_storage_path, 3600);
          return { ...p, receipt_signed_url: data?.signedUrl ?? undefined };
        }),
      );

      const rawVerifs = (verRes.data ?? []) as VerificationRow[];
      const signedVerifs = await Promise.all(
        rawVerifs.map(async (v) => {
          const uris = v.document_uris ?? [];
          const signed = await Promise.all(
            uris.map(async (path) => {
              if (path.startsWith('http')) return path;
              const { data } = await supabase.storage
                .from('verification-documents')
                .createSignedUrl(path, 3600);
              return data?.signedUrl ?? '';
            }),
          );
          return { ...v, signed_docs: signed.filter(Boolean) };
        }),
      );

      setPayments(signedPayments);
      setVerifications(signedVerifs);
      setReports((repRes.data ?? []) as ReportRow[]);
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Unable to load admin queues');
    } finally {
      setLoadingData(false);
    }
  }, []);

  const verifySessionRole = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setAuthLoading(false);
      return;
    }

    setAuthLoading(true);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.user) {
        setStaffEmail(null);
        setStaffRoles([]);
        return;
      }

      const { data: roleRows, error: roleErr } = await supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', session.user.id);

      if (roleErr) throw roleErr;
      const roles = (roleRows ?? []).map((r: { role: string }) => r.role);
      const isStaff = roles.includes('admin') || roles.includes('moderator');

      if (!isStaff) {
        await supabase.auth.signOut();
        setStaffEmail(null);
        setStaffRoles([]);
        setAuthError('Access denied: This account does not have admin or moderator privileges.');
        return;
      }

      setStaffEmail(session.user.email ?? 'Admin');
      setStaffRoles(roles);
      await loadQueues();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to verify staff session');
    } finally {
      setAuthLoading(false);
    }
  }, [loadQueues]);

  useEffect(() => {
    verifySessionRole();
  }, [verifySessionRole, configState.url]);

  const handleSaveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    setSetupError(null);
    try {
      saveRuntimeSupabaseConfig(setupUrl, setupAnonKey);
      setConfigState(getSupabaseConfig());
    } catch (err) {
      setSetupError(err instanceof Error ? err.message : 'Invalid Supabase configuration');
    }
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setAuthSubmitting(true);
    setAuthError(null);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      if (error) throw error;
      setPassword('');
      await verifySessionRole();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    const supabase = getSupabaseClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    setStaffEmail(null);
    setStaffRoles([]);
    setPayments([]);
    setVerifications([]);
    setReports([]);
  };

  const handlePaymentDecision = async (paymentId: string, decision: 'approved' | 'rejected') => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setActionBusyId(paymentId);
    setActionMessage(null);
    setDataError(null);

    try {
      const reason = decision === 'rejected' ? (rejectReasons[paymentId] ?? '').trim() || null : null;
      const { error } = await supabase.rpc('admin_review_provider_payment', {
        p_payment_id: paymentId,
        p_decision: decision,
        p_rejection_reason: reason,
      });
      if (error) throw error;
      setActionMessage(
        decision === 'approved'
          ? 'GCash payment approved — Neighborly Pro activated for 30 days.'
          : 'GCash payment rejected and user notified.',
      );
      await loadQueues();
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Failed to update payment status');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleApproveVerification = async (req: VerificationRow) => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setActionBusyId(req.id);
    setActionMessage(null);
    setDataError(null);

    try {
      const { error } = await supabase.rpc('admin_verify_provider', {
        p_provider_user_id: req.user_id,
        p_method: req.verification_method,
        p_notes: `Approved via web ops portal (${req.document_type ?? 'ID'})`,
      });
      if (error) throw error;
      setActionMessage('Provider profile verified and badge granted.');
      await loadQueues();
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Failed to approve verification');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleResolveReport = async (reportId: string, status: 'resolved' | 'dismissed') => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setActionBusyId(reportId);
    setActionMessage(null);
    setDataError(null);

    try {
      const { error } = await supabase.rpc('admin_resolve_report', {
        p_report_id: reportId,
        p_new_status: status,
        p_action_type: status === 'resolved' ? 'warning_issued' : 'no_violation',
        p_notes: `Handled via web ops portal (${status})`,
        p_hide_target_service: false,
        p_hide_target_review: false,
      });
      if (error) throw error;
      setActionMessage(`Report marked as ${status}.`);
      await loadQueues();
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Failed to update report');
    } finally {
      setActionBusyId(null);
    }
  };

  const pendingPayments = payments.filter((p) => p.status === 'pending');
  const reviewedPayments = payments.filter((p) => p.status !== 'pending');

  if (!configState.url || !configState.anonKey) {
    return (
      <div className="min-h-screen bg-slate-50 px-4 py-12 flex items-center justify-center">
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-7 shadow-sm space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <img src="/logo.png" alt="Neighborly" className="h-9 w-9 rounded-xl object-contain" />
              <div>
                <h1 className="text-lg font-extrabold text-slate-900">Ops Portal Setup</h1>
                <p className="text-xs text-slate-500">Connect your Supabase project to sign in</p>
              </div>
            </div>
            <a href="/" className="text-xs font-semibold text-brand hover:underline">
              ← Public Site
            </a>
          </div>

          <p className="text-xs leading-relaxed text-slate-600 bg-brand-light/60 border border-brand/20 rounded-xl p-3">
            Add <code className="font-mono font-semibold">PUBLIC_SUPABASE_URL</code> and{' '}
            <code className="font-mono font-semibold">PUBLIC_SUPABASE_ANON_KEY</code> in Vercel
            Project Settings → Environment Variables, or enter them for this browser session below.
          </p>

          {setupError ? (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              {setupError}
            </div>
          ) : null}

          <form onSubmit={handleSaveConfig} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Supabase Project URL</label>
              <input
                type="url"
                required
                placeholder="https://xxxxx.supabase.co"
                value={setupUrl}
                onChange={(e) => setSetupUrl(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Supabase Public Anon Key
              </label>
              <input
                type="text"
                required
                placeholder="eyJhbGciOi..."
                value={setupAnonKey}
                onChange={(e) => setSetupAnonKey(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-xl bg-brand py-2.5 text-sm font-bold text-white shadow-sm hover:bg-brand-dark cursor-pointer"
            >
              Connect &amp; Continue
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4">
        <div className="text-sm font-semibold text-slate-600">Checking staff session...</div>
      </div>
    );
  }

  if (!staffEmail) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-brand-light/70 via-slate-50 to-slate-50 px-4 py-12 flex items-center justify-center">
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-8 shadow-lg space-y-6">
          <div className="text-center space-y-2">
            <img
              src="/logo.png"
              alt="Neighborly"
              className="mx-auto h-14 w-14 rounded-2xl object-contain shadow-sm"
            />
            <p className="text-xs font-bold uppercase tracking-wider text-brand">
              Restricted Staff Access
            </p>
            <h1 className="text-2xl font-extrabold text-slate-900">Neighborly Admin Login</h1>
            <p className="text-sm text-slate-500">
              Sign in with your Supabase administrator or moderator account.
            </p>
          </div>

          {authError ? (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700">
              {authError}
            </div>
          ) : null}

          <form onSubmit={handleSignIn} className="space-y-4">
            <div>
              <label htmlFor="admin-email" className="block text-sm font-semibold text-slate-700">
                Staff Email
              </label>
              <input
                id="admin-email"
                type="email"
                required
                autoComplete="email"
                placeholder="admin@neighborly.ph"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
              />
            </div>

            <div>
              <label htmlFor="admin-password" className="block text-sm font-semibold text-slate-700">
                Password
              </label>
              <input
                id="admin-password"
                type="password"
                required
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
              />
            </div>

            <button
              type="submit"
              disabled={authSubmitting}
              className="w-full rounded-xl bg-brand py-3 text-sm font-bold text-white shadow-sm transition hover:bg-brand-dark disabled:opacity-60 cursor-pointer"
            >
              {authSubmitting ? 'Signing in...' : 'Sign In to Admin'}
            </button>
          </form>

          <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
            <a href="/" className="font-semibold text-slate-500 hover:text-brand">
              ← Back to Neighborly
            </a>
            {!configState.fromEnv ? (
              <button
                type="button"
                onClick={() => {
                  clearRuntimeSupabaseConfig();
                  setConfigState(getSupabaseConfig());
                }}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                Reset Supabase Config
              </button>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Top Admin Header */}
      <header className="sticky top-0 z-30 border-b border-emerald-900/20 bg-[#065F46] text-white">
        <div className="mx-auto max-w-6xl px-4 py-4 sm:px-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img src="/logo.png" alt="Neighborly" className="h-9 w-9 rounded-xl bg-white p-0.5" />
            <div>
              <h1 className="text-base font-extrabold leading-tight">Neighborly Ops Admin</h1>
              <p className="text-xs text-emerald-100">
                Signed in as {staffEmail} ({staffRoles.join(', ')})
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadQueues}
              disabled={loadingData}
              className="rounded-xl border border-white/25 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/20 cursor-pointer"
            >
              {loadingData ? 'Refreshing...' : '↻ Refresh'}
            </button>
            <a
              href="/"
              className="rounded-xl border border-white/25 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/20"
            >
              Public Site
            </a>
            <button
              type="button"
              onClick={handleSignOut}
              className="rounded-xl bg-white px-3.5 py-2 text-xs font-bold text-[#065F46] hover:bg-emerald-50 cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 space-y-6">
        {/* Metrics Summary */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold text-slate-500">Pending GCash Payments</p>
            <p className="mt-1 text-2xl font-extrabold text-brand">{pendingPayments.length}</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold text-slate-500">Pending Verifications</p>
            <p className="mt-1 text-2xl font-extrabold text-slate-900">{verifications.length}</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold text-slate-500">Open Safety Reports</p>
            <p className="mt-1 text-2xl font-extrabold text-amber-600">{reports.length}</p>
          </div>
        </div>

        {actionMessage ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm font-medium text-emerald-800">
            {actionMessage}
          </div>
        ) : null}

        {dataError ? (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm font-medium text-red-700">
            {dataError}
          </div>
        ) : null}

        {/* Section Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
          {(
            [
              { id: 'payments', label: `GCash Payments (${pendingPayments.length})` },
              { id: 'verifications', label: `Provider Verifications (${verifications.length})` },
              { id: 'reports', label: `Safety Reports (${reports.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`rounded-full px-4 py-2 text-xs font-bold transition cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-brand text-white shadow-sm'
                  : 'bg-white border border-slate-200 text-slate-600 hover:border-brand/40'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Tab 1: GCash Payments */}
        {activeTab === 'payments' ? (
          <div className="space-y-6">
            <div className="space-y-3">
              <h2 className="text-base font-bold text-slate-900">
                Pending GCash Receipts (₱99 / month)
              </h2>
              {pendingPayments.length === 0 ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                  No pending GCash receipts right now.
                </div>
              ) : (
                <div className="grid gap-4 md:grid-cols-2">
                  {pendingPayments.map((pay) => (
                    <div
                      key={pay.id}
                      className="rounded-2xl border border-amber-200 bg-white p-5 shadow-sm space-y-4"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="inline-block rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800">
                            Pending Review
                          </span>
                          <h3 className="mt-1.5 text-base font-bold text-slate-900">
                            Ref: <span className="font-mono">{pay.gcash_reference_number}</span>
                          </h3>
                          <p className="text-xs text-slate-500">
                            {pay.sender_name} • {pay.sender_gcash_number}
                          </p>
                        </div>
                        <span className="text-lg font-extrabold text-brand">
                          ₱{(pay.amount_centavos / 100).toFixed(2)}
                        </span>
                      </div>

                      {pay.notes ? (
                        <p className="rounded-xl bg-slate-50 p-2.5 text-xs text-slate-600">
                          Note: {pay.notes}
                        </p>
                      ) : null}

                      {pay.receipt_signed_url ? (
                        <a
                          href={pay.receipt_signed_url}
                          target="_blank"
                          rel="noreferrer"
                          className="block overflow-hidden rounded-xl border border-slate-200"
                        >
                          <img
                            src={pay.receipt_signed_url}
                            alt={`GCash receipt ${pay.gcash_reference_number}`}
                            className="h-52 w-full object-cover"
                          />
                        </a>
                      ) : null}

                      <input
                        type="text"
                        placeholder="Optional rejection reason..."
                        value={rejectReasons[pay.id] ?? ''}
                        onChange={(e) =>
                          setRejectReasons((prev) => ({ ...prev, [pay.id]: e.target.value }))
                        }
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-brand"
                      />

                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={actionBusyId === pay.id}
                          onClick={() => handlePaymentDecision(pay.id, 'approved')}
                          className="flex-1 rounded-xl bg-brand py-2.5 text-xs font-bold text-white hover:bg-brand-dark disabled:opacity-50 cursor-pointer"
                        >
                          {actionBusyId === pay.id ? 'Processing...' : 'Approve & Activate (30d)'}
                        </button>
                        <button
                          type="button"
                          disabled={actionBusyId === pay.id}
                          onClick={() => handlePaymentDecision(pay.id, 'rejected')}
                          className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-50 cursor-pointer"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {reviewedPayments.length > 0 ? (
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-slate-700">Recent Reviewed Payments</h3>
                <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                      <tr>
                        <th className="px-4 py-3">Ref No.</th>
                        <th className="px-4 py-3">Sender</th>
                        <th className="px-4 py-3">Amount</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Submitted</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {reviewedPayments.map((p) => (
                        <tr key={p.id}>
                          <td className="px-4 py-3 font-mono">{p.gcash_reference_number}</td>
                          <td className="px-4 py-3">
                            {p.sender_name} ({p.sender_gcash_number})
                          </td>
                          <td className="px-4 py-3 font-semibold">
                            ₱{(p.amount_centavos / 100).toFixed(2)}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`rounded-full px-2 py-0.5 font-semibold ${
                                p.status === 'approved'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-red-100 text-red-700'
                              }`}
                            >
                              {p.status}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-slate-500">{p.created_at.slice(0, 10)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Tab 2: Provider Verifications */}
        {activeTab === 'verifications' ? (
          <div className="space-y-3">
            <h2 className="text-base font-bold text-slate-900">Pending Provider Verifications</h2>
            {verifications.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                No pending provider verification requests.
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {verifications.map((v) => (
                  <div
                    key={v.id}
                    className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-full bg-brand-light px-2.5 py-0.5 text-xs font-bold text-brand">
                        {v.verification_method}
                      </span>
                      <span className="text-xs text-slate-500">{v.created_at.slice(0, 10)}</span>
                    </div>
                    <p className="text-xs text-slate-600">{v.reference_notes}</p>
                    {v.signed_docs && v.signed_docs.length > 0 ? (
                      <div className="grid grid-cols-2 gap-2">
                        {v.signed_docs.map((url, idx) => (
                          <a
                            key={idx}
                            href={url}
                            target="_blank"
                            rel="noreferrer"
                            className="block overflow-hidden rounded-xl border border-slate-200"
                          >
                            <img src={url} alt="Verification document" className="h-28 w-full object-cover" />
                          </a>
                        ))}
                      </div>
                    ) : null}
                    <button
                      type="button"
                      disabled={actionBusyId === v.id}
                      onClick={() => handleApproveVerification(v)}
                      className="w-full rounded-xl bg-brand py-2.5 text-xs font-bold text-white hover:bg-brand-dark disabled:opacity-50 cursor-pointer"
                    >
                      {actionBusyId === v.id ? 'Verifying...' : 'Approve Verification'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : null}

        {/* Tab 3: Safety Reports */}
        {activeTab === 'reports' ? (
          <div className="space-y-3">
            <h2 className="text-base font-bold text-slate-900">Open Safety &amp; Dispute Reports</h2>
            {reports.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                No open safety reports.
              </div>
            ) : (
              <div className="space-y-3">
                {reports.map((rep) => (
                  <div
                    key={rep.id}
                    className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {rep.is_safety_urgent ? (
                          <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-bold text-red-700">
                            URGENT
                          </span>
                        ) : null}
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                          {rep.reason_category}
                        </span>
                      </div>
                      <span className="text-xs text-slate-500">{rep.created_at.slice(0, 10)}</span>
                    </div>
                    <p className="text-sm text-slate-700">{rep.description}</p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={actionBusyId === rep.id}
                        onClick={() => handleResolveReport(rep.id, 'resolved')}
                        className="rounded-xl bg-brand px-4 py-2 text-xs font-bold text-white hover:bg-brand-dark cursor-pointer"
                      >
                        Mark Resolved
                      </button>
                      <button
                        type="button"
                        disabled={actionBusyId === rep.id}
                        onClick={() => handleResolveReport(rep.id, 'dismissed')}
                        className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : null}
      </main>
    </div>
  );
}
