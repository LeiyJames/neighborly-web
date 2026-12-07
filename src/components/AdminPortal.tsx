import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Eye, EyeOff, Search, ShieldCheck, UserCheck, UserX } from 'lucide-react';
import {
  clearRuntimeSupabaseConfig,
  getSupabaseClient,
  getSupabaseConfig,
  saveRuntimeSupabaseConfig,
} from '../lib/supabase';
import { AdminAnalyticsCharts, type CategoryStat } from './AdminAnalyticsCharts';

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
  applicant_name?: string;
  applicant_barangay?: string | null;
  created_at: string;
}

interface DirectoryUserRow {
  user_id: string;
  full_name: string;
  email: string;
  phone: string | null;
  account_status: 'active' | 'suspended' | 'deleted';
  barangay_label: string | null;
  roles: string[];
  provider_display_name: string | null;
  provider_status: string | null;
  verification_status: string | null;
  rating_avg: number | null;
  completed_bookings_count: number | null;
  created_at: string;
}

interface AuditLogRow {
  id: string;
  actor_id: string | null;
  actor_name?: string;
  action: string;
  target_type: string;
  target_id: string;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

interface ReportRow {
  id: string;
  reporter_id: string;
  target_user_id: string | null;
  target_service_id: string | null;
  target_review_id: string | null;
  target_booking_id: string | null;
  reason_category: string;
  description: string;
  is_safety_urgent: boolean;
  status: 'open' | 'investigating' | 'resolved' | 'dismissed';
  resolved_at: string | null;
  created_at: string;
  reporter_name?: string;
  target_user_name?: string;
  target_service_title?: string;
}

interface StaffRow {
  user_id: string;
  full_name: string;
  email: string;
  role: 'admin' | 'moderator';
  created_at: string;
}

interface AnalyticsCounts {
  customerCount: number;
  activeProviderCount: number;
  activeSubscriptionCount: number;
}

export type AdminTab = 'payments' | 'verifications' | 'reports' | 'users' | 'audit' | 'staff';
type AuthViewMode = 'signin' | 'register';
type ReportFilter = 'active' | 'resolved' | 'dismissed' | 'all';
type UserRoleFilter = 'all' | 'customer' | 'provider' | 'staff';
type UserStatusFilter = 'all' | 'active' | 'suspended';

const REASON_LABELS: Record<string, string> = {
  scam: 'Scam / Fraud',
  advance_payment_request: 'Advance Payment Request',
  harassment: 'Harassment',
  fake_profile: 'Fake Profile',
  inappropriate_content: 'Inappropriate Content',
  no_show: 'No Show',
  safety_concern: 'Safety Concern',
  other: 'Other',
};

interface AdminPortalProps {
  initialTab?: AdminTab;
}

export function AdminPortal({ initialTab = 'payments' }: AdminPortalProps) {
  const [configState, setConfigState] = useState(() => getSupabaseConfig());
  const [setupUrl, setSetupUrl] = useState('');
  const [setupAnonKey, setSetupAnonKey] = useState('');
  const [setupError, setSetupError] = useState<string | null>(null);

  const [authMode, setAuthMode] = useState<AuthViewMode>('signin');
  const [hasAnyAdmin, setHasAnyAdmin] = useState<boolean | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [inviteCode, setInviteCode] = useState('');

  const [authLoading, setAuthLoading] = useState(true);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [isStaffAuthenticated, setIsStaffAuthenticated] = useState(false);
  const [staffRoles, setStaffRoles] = useState<string[]>([]);
  const [currentStaffUserId, setCurrentStaffUserId] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<AdminTab>(initialTab);
  const [loadingData, setLoadingData] = useState(false);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [dataError, setDataError] = useState<string | null>(null);

  const [analytics, setAnalytics] = useState<AnalyticsCounts>({
    customerCount: 0,
    activeProviderCount: 0,
    activeSubscriptionCount: 0,
  });
  const [profileDates, setProfileDates] = useState<string[]>([]);
  const [bookingDates, setBookingDates] = useState<string[]>([]);
  const [categoryStats, setCategoryStats] = useState<CategoryStat[]>([]);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [verifications, setVerifications] = useState<VerificationRow[]>([]);
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [usersList, setUsersList] = useState<DirectoryUserRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const [auditRestricted, setAuditRestricted] = useState(false);
  const [staffList, setStaffList] = useState<StaffRow[]>([]);
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});
  const [verifRejectReasons, setVerifRejectReasons] = useState<Record<string, string>>({});

  const [reportFilter, setReportFilter] = useState<ReportFilter>('active');
  const [urgentOnly, setUrgentOnly] = useState(false);
  const [reportNotes, setReportNotes] = useState<Record<string, string>>({});
  const [hideServiceFlag, setHideServiceFlag] = useState<Record<string, boolean>>({});
  const [hideReviewFlag, setHideReviewFlag] = useState<Record<string, boolean>>({});

  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<UserRoleFilter>('all');
  const [userStatusFilter, setUserStatusFilter] = useState<UserStatusFilter>('all');
  const [userActionTarget, setUserActionTarget] = useState<{
    user: DirectoryUserRow;
    nextStatus: 'active' | 'suspended';
  } | null>(null);
  const [userStatusNote, setUserStatusNote] = useState('');
  const [reportSuspendTarget, setReportSuspendTarget] = useState<ReportRow | null>(null);
  const [auditSearch, setAuditSearch] = useState('');

  const [generatedInvite, setGeneratedInvite] = useState<string | null>(null);
  const [grantEmail, setGrantEmail] = useState('');
  const [grantRole, setGrantRole] = useState<'admin' | 'moderator'>('admin');

  const checkHasAnyAdmin = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    try {
      const { data, error } = await supabase.rpc('has_any_admin');
      if (!error && typeof data === 'boolean') {
        setHasAnyAdmin(data);
      }
    } catch {
      setHasAnyAdmin(null);
    }
  }, []);

  const loadQueues = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setLoadingData(true);
    setDataError(null);

    try {
      const [
        payRes,
        verRes,
        repRes,
        staffRes,
        custCountRes,
        provCountRes,
        activeSubCountRes,
        allProfilesRes,
        bookingsRes,
        servicesRes,
        categoriesRes,
        usersRpcRes,
        auditRes,
      ] = await Promise.all([
        supabase
          .from('provider_subscription_payments')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(200),
        supabase
          .from('verification_requests')
          .select('*')
          .eq('status', 'pending')
          .order('created_at', { ascending: true })
          .limit(50),
        supabase
          .from('reports')
          .select('*')
          .order('is_safety_urgent', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(100),
        supabase.rpc('admin_list_staff'),
        supabase
          .from('user_roles')
          .select('user_id', { count: 'exact', head: true })
          .eq('role', 'customer'),
        supabase
          .from('provider_profiles')
          .select('user_id', { count: 'exact', head: true })
          .eq('status', 'active'),
        supabase
          .from('provider_subscriptions')
          .select('user_id', { count: 'exact', head: true })
          .eq('status', 'active'),
        supabase
          .from('profiles')
          .select('id, full_name, phone, account_status, created_at')
          .order('created_at', { ascending: false })
          .limit(500),
        supabase
          .from('bookings')
          .select('id, service_id, created_at')
          .order('created_at', { ascending: false })
          .limit(1000),
        supabase.from('services').select('id, category_id, title, status').limit(1000),
        supabase.from('categories').select('id, name_en, is_active').order('sort_order'),
        supabase.rpc('admin_list_users'),
        supabase
          .from('audit_logs')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(120),
      ]);

      if (payRes.error) throw payRes.error;
      if (verRes.error) throw verRes.error;
      if (repRes.error) throw repRes.error;

      setAnalytics({
        customerCount: custCountRes.count ?? 0,
        activeProviderCount: provCountRes.count ?? 0,
        activeSubscriptionCount: activeSubCountRes.count ?? 0,
      });

      const allProfiles = (allProfilesRes.data ?? []) as Array<{
        id: string;
        full_name: string;
        phone: string | null;
        account_status: 'active' | 'suspended' | 'deleted';
        created_at: string;
      }>;
      const profileNameById = new Map(allProfiles.map((p) => [p.id, p.full_name]));
      setProfileDates(allProfiles.map((p) => p.created_at));

      const rawBookings = (bookingsRes.data ?? []) as Array<{
        id: string;
        service_id: string | null;
        created_at: string;
      }>;
      setBookingDates(rawBookings.map((b) => b.created_at));

      const rawServices = (servicesRes.data ?? []) as Array<{
        id: string;
        category_id: string | null;
        title: string;
        status: string;
      }>;
      const serviceCategoryById = new Map<string, string>();
      const svcCountByCat = new Map<string, number>();
      for (const s of rawServices) {
        if (s.category_id) {
          serviceCategoryById.set(s.id, s.category_id);
          if (s.status === 'active') {
            svcCountByCat.set(s.category_id, (svcCountByCat.get(s.category_id) ?? 0) + 1);
          }
        }
      }

      const bkCountByCat = new Map<string, number>();
      for (const b of rawBookings) {
        if (!b.service_id) continue;
        const catId = serviceCategoryById.get(b.service_id);
        if (catId) {
          bkCountByCat.set(catId, (bkCountByCat.get(catId) ?? 0) + 1);
        }
      }

      const rawCategories = (categoriesRes.data ?? []) as Array<{
        id: string;
        name_en: string;
        is_active: boolean;
      }>;
      const computedCatStats: CategoryStat[] = rawCategories
        .map((c) => ({
          id: c.id,
          name: c.name_en,
          servicesCount: svcCountByCat.get(c.id) ?? 0,
          bookingsCount: bkCountByCat.get(c.id) ?? 0,
        }))
        .filter((c) => c.servicesCount > 0 || c.bookingsCount > 0)
        .sort(
          (a, b) =>
            b.bookingsCount + b.servicesCount - (a.bookingsCount + a.servicesCount) ||
            a.name.localeCompare(b.name),
        );
      setCategoryStats(computedCatStats);

      // Users directory: prefer admin_list_users RPC (includes email & barangay); fallback cleanly if RPC not yet applied
      let resolvedUsers: DirectoryUserRow[] = [];
      if (!usersRpcRes.error && Array.isArray(usersRpcRes.data)) {
        resolvedUsers = (usersRpcRes.data as DirectoryUserRow[]).map((u) => ({
          ...u,
          roles: Array.isArray(u.roles) ? u.roles : [],
        }));
      } else {
        const [rolesLookup, provLookup] = await Promise.all([
          supabase.from('user_roles').select('user_id, role').limit(1000),
          supabase
            .from('provider_profiles')
            .select('user_id, display_name, status, verification_status, rating_avg, completed_bookings_count')
            .limit(500),
        ]);
        const rolesByUser = new Map<string, string[]>();
        for (const r of (rolesLookup.data ?? []) as Array<{ user_id: string; role: string }>) {
          const list = rolesByUser.get(r.user_id) ?? [];
          list.push(r.role);
          rolesByUser.set(r.user_id, list);
        }
        const provByUser = new Map(
          ((provLookup.data ?? []) as Array<{
            user_id: string;
            display_name: string;
            status: string;
            verification_status: string;
            rating_avg: number;
            completed_bookings_count: number;
          }>).map((pp) => [pp.user_id, pp]),
        );
        resolvedUsers = allProfiles.map((p) => {
          const pp = provByUser.get(p.id);
          return {
            user_id: p.id,
            full_name: p.full_name,
            email: '',
            phone: p.phone,
            account_status: p.account_status,
            barangay_label: null,
            roles: rolesByUser.get(p.id) ?? ['customer'],
            provider_display_name: pp?.display_name ?? null,
            provider_status: pp?.status ?? null,
            verification_status: pp?.verification_status ?? null,
            rating_avg: pp?.rating_avg ?? null,
            completed_bookings_count: pp?.completed_bookings_count ?? null,
            created_at: p.created_at,
          };
        });
      }
      setUsersList(resolvedUsers);
      const directoryById = new Map(resolvedUsers.map((u) => [u.user_id, u]));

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
          const applicant = directoryById.get(v.user_id);
          return {
            ...v,
            signed_docs: signed.filter(Boolean),
            applicant_name:
              applicant?.provider_display_name ||
              applicant?.full_name ||
              profileNameById.get(v.user_id) ||
              'Provider Applicant',
            applicant_barangay: applicant?.barangay_label ?? null,
          };
        }),
      );

      const rawReports = (repRes.data ?? []) as ReportRow[];
      const profileIds = Array.from(
        new Set(
          rawReports
            .flatMap((r) => [r.reporter_id, r.target_user_id])
            .filter((id): id is string => Boolean(id)),
        ),
      );
      const serviceIds = Array.from(
        new Set(
          rawReports.map((r) => r.target_service_id).filter((id): id is string => Boolean(id)),
        ),
      );

      const [profilesLookup, servicesLookup] = await Promise.all([
        profileIds.length > 0
          ? supabase.from('profiles').select('id, full_name').in('id', profileIds)
          : Promise.resolve({ data: [] as Array<{ id: string; full_name: string }> }),
        serviceIds.length > 0
          ? supabase.from('services').select('id, title').in('id', serviceIds)
          : Promise.resolve({ data: [] as Array<{ id: string; title: string }> }),
      ]);

      const nameById = new Map(profileNameById);
      for (const p of (profilesLookup.data ?? []) as Array<{ id: string; full_name: string }>) {
        nameById.set(p.id, p.full_name);
      }
      const serviceById = new Map(
        ((servicesLookup.data ?? []) as Array<{ id: string; title: string }>).map((s) => [
          s.id,
          s.title,
        ]),
      );

      const enrichedReports: ReportRow[] = rawReports.map((r) => ({
        ...r,
        reporter_name: nameById.get(r.reporter_id) ?? 'Neighborly User',
        target_user_name: r.target_user_id ? nameById.get(r.target_user_id) ?? 'User' : undefined,
        target_service_title: r.target_service_id
          ? serviceById.get(r.target_service_id) ?? 'Service Listing'
          : undefined,
      }));

      if (auditRes.error) {
        setAuditRestricted(true);
        setAuditLogs([]);
      } else {
        setAuditRestricted(false);
        const enrichedAudit = ((auditRes.data ?? []) as AuditLogRow[]).map((a) => ({
          ...a,
          actor_name: a.actor_id ? nameById.get(a.actor_id) ?? a.actor_id.slice(0, 8) : 'System',
        }));
        setAuditLogs(enrichedAudit);
      }

      setPayments(signedPayments);
      setVerifications(signedVerifs);
      setReports(enrichedReports);
      if (!staffRes.error && Array.isArray(staffRes.data)) {
        setStaffList(staffRes.data as StaffRow[]);
      }
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Unable to load admin queues');
    } finally {
      setLoadingData(false);
    }
  }, []);

  const verifySessionRole = useCallback(
    async (claimCode?: string) => {
      const supabase = getSupabaseClient();
      if (!supabase) {
        setAuthLoading(false);
        return;
      }

      setAuthLoading(true);
      try {
        await checkHasAnyAdmin();
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (!session?.user) {
          setIsStaffAuthenticated(false);
          setStaffRoles([]);
          return;
        }

        const { data: roleRows, error: roleErr } = await supabase
          .from('user_roles')
          .select('role')
          .eq('user_id', session.user.id);

        if (roleErr) throw roleErr;
        let roles = (roleRows ?? []).map((r: { role: string }) => r.role);
        let isStaff = roles.includes('admin') || roles.includes('moderator');

        if (!isStaff && claimCode !== undefined) {
          const { data: claimedRoles, error: claimErr } = await supabase.rpc(
            'claim_admin_account',
            { p_invite_code: claimCode.trim() || null },
          );
          if (claimErr) throw claimErr;
          if (Array.isArray(claimedRoles)) {
            roles = claimedRoles as string[];
            isStaff = roles.includes('admin') || roles.includes('moderator');
          }
        }

        if (!isStaff) {
          await supabase.auth.signOut();
          setIsStaffAuthenticated(false);
          setStaffRoles([]);
          setAuthError('Access denied: This account does not have admin or moderator privileges.');
          return;
        }

        setIsStaffAuthenticated(true);
        setStaffRoles(roles);
        setCurrentStaffUserId(session.user.id);
        setAuthError(null);
        await loadQueues();
      } catch (err) {
        await supabase.auth.signOut().catch(() => undefined);
        setIsStaffAuthenticated(false);
        setStaffRoles([]);
        setCurrentStaffUserId(null);
        setAuthError(err instanceof Error ? err.message : 'Unable to verify staff session');
      } finally {
        setAuthLoading(false);
      }
    },
    [checkHasAnyAdmin, loadQueues],
  );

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
    setAuthNotice(null);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      if (error) throw error;
      setPassword('');
      setShowPassword(false);
      const trimmedCode = inviteCode.trim();
      await verifySessionRole(hasAnyAdmin === false || trimmedCode ? trimmedCode : undefined);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleCreateAdminAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setAuthSubmitting(true);
    setAuthError(null);
    setAuthNotice(null);

    try {
      const cleanName = fullName.trim();
      const cleanEmail = email.trim().toLowerCase();
      const cleanCode = inviteCode.trim();

      if (cleanName.length < 2) {
        throw new Error('Enter your full name (at least 2 characters).');
      }
      if (password.length < 8) {
        throw new Error('Password must be at least 8 characters.');
      }
      if (hasAnyAdmin === true && cleanCode.length < 6) {
        throw new Error('An admin already exists. Enter a valid Admin Invite Code.');
      }

      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          data: { full_name: cleanName },
        },
      });
      if (error) throw error;

      if (data.session) {
        setPassword('');
        setShowPassword(false);
        await verifySessionRole(cleanCode);
        return;
      }

      setPassword('');
      setShowPassword(false);
      setAuthMode('signin');
      setAuthNotice(
        'Admin account created! Check your email to confirm your address, then sign in here (keep your invite code entered if required) to activate Admin access.',
      );
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to create admin account');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    const supabase = getSupabaseClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    setIsStaffAuthenticated(false);
    setStaffRoles([]);
    setCurrentStaffUserId(null);
    setPayments([]);
    setVerifications([]);
    setReports([]);
    setUsersList([]);
    setAuditLogs([]);
    setStaffList([]);
    setGeneratedInvite(null);
  };

  const handlePaymentDecision = async (paymentId: string, decision: 'approved' | 'rejected') => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setActionBusyId(paymentId);
    setActionMessage(null);
    setDataError(null);

    try {
      const reason =
        decision === 'rejected' ? (rejectReasons[paymentId] ?? '').trim() || null : null;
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

  const handleRejectVerification = async (req: VerificationRow) => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setActionBusyId(req.id);
    setActionMessage(null);
    setDataError(null);

    try {
      const reason = (verifRejectReasons[req.id] ?? '').trim() || null;
      const { error } = await supabase.rpc('admin_reject_verification', {
        p_request_id: req.id,
        p_reason: reason,
      });
      if (error) throw error;
      setVerifRejectReasons((prev) => {
        const next = { ...prev };
        delete next[req.id];
        return next;
      });
      setActionMessage(
        `Verification request for ${req.applicant_name ?? 'provider'} rejected and user notified.`,
      );
      await loadQueues();
    } catch (err) {
      setDataError(
        err instanceof Error
          ? err.message
          : 'Failed to reject verification (ensure the latest admin SQL migration is applied)',
      );
    } finally {
      setActionBusyId(null);
    }
  };

  const handleExecuteUserStatusChange = async () => {
    if (!userActionTarget) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const { user, nextStatus } = userActionTarget;
    setActionBusyId(user.user_id);
    setActionMessage(null);
    setDataError(null);

    try {
      const notes =
        userStatusNote.trim() ||
        (nextStatus === 'suspended'
          ? 'Account suspended via Neighborly Admin User Directory'
          : 'Account reactivated via Neighborly Admin User Directory');
      const { error } = await supabase.rpc('admin_set_account_status', {
        p_target_user_id: user.user_id,
        p_new_status: nextStatus,
        p_notes: notes,
      });
      if (error) throw error;
      setUserActionTarget(null);
      setUserStatusNote('');
      setActionMessage(
        nextStatus === 'suspended'
          ? `${user.full_name} has been suspended and active provider listings paused.`
          : `${user.full_name} has been reactivated.`,
      );
      await loadQueues();
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Failed to update account status');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleResolveReport = async (
    report: ReportRow,
    status: 'investigating' | 'resolved' | 'dismissed',
  ) => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setActionBusyId(report.id);
    setActionMessage(null);
    setDataError(null);

    try {
      const noteText =
        (reportNotes[report.id] ?? '').trim() || `Marked as ${status} via Neighborly Admin`;
      const actionType =
        status === 'investigating'
          ? 'under_investigation'
          : status === 'resolved'
            ? 'warning_issued'
            : 'no_violation';

      const { error } = await supabase.rpc('admin_resolve_report', {
        p_report_id: report.id,
        p_new_status: status,
        p_action_type: actionType,
        p_notes: noteText,
        p_hide_target_service: Boolean(hideServiceFlag[report.id]),
        p_hide_target_review: Boolean(hideReviewFlag[report.id]),
      });
      if (error) throw error;
      setActionMessage(`Report updated to ${status}.`);
      await loadQueues();
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Failed to update report');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleSuspendReportedUser = async (report: ReportRow) => {
    const supabase = getSupabaseClient();
    if (!supabase || !report.target_user_id) return;
    setActionBusyId(report.id);
    setActionMessage(null);
    setDataError(null);

    try {
      const noteText =
        (reportNotes[report.id] ?? '').trim() ||
        `Suspended following safety report (${report.reason_category})`;
      const { error: suspendErr } = await supabase.rpc('admin_set_account_status', {
        p_target_user_id: report.target_user_id,
        p_new_status: 'suspended',
        p_notes: noteText,
      });
      if (suspendErr) throw suspendErr;

      const { error: resolveErr } = await supabase.rpc('admin_resolve_report', {
        p_report_id: report.id,
        p_new_status: 'resolved',
        p_action_type: 'account_suspended',
        p_notes: noteText,
        p_hide_target_service: Boolean(hideServiceFlag[report.id]),
        p_hide_target_review: Boolean(hideReviewFlag[report.id]),
      });
      if (resolveErr) throw resolveErr;

      setActionMessage('Target account suspended and report resolved.');
      setReportSuspendTarget(null);
      await loadQueues();
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Failed to suspend account');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleGenerateInvite = async () => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setActionBusyId('create-invite');
    setDataError(null);
    setActionMessage(null);
    try {
      const { data, error } = await supabase.rpc('admin_create_staff_invite', {
        p_role: 'admin',
        p_expires_hours: 24,
      });
      if (error) throw error;
      setGeneratedInvite(String(data));
      setActionMessage('Single-use Admin Invite Code generated (valid for 24 hours).');
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Unable to generate invite code');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleGrantRoleByEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setActionBusyId('grant-role');
    setDataError(null);
    setActionMessage(null);
    try {
      const { error } = await supabase.rpc('admin_grant_staff_role_by_email', {
        p_email: grantEmail.trim().toLowerCase(),
        p_role: grantRole,
      });
      if (error) throw error;
      setGrantEmail('');
      setActionMessage(`Granted ${grantRole} access.`);
      await loadQueues();
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Unable to grant staff role');
    } finally {
      setActionBusyId(null);
    }
  };

  const pendingPayments = payments.filter((p) => p.status === 'pending');
  const reviewedPayments = payments.filter((p) => p.status !== 'pending');
  const openReportsCount = reports.filter(
    (r) => r.status === 'open' || r.status === 'investigating',
  ).length;
  const isAdminRole = staffRoles.includes('admin');

  const filteredReports = useMemo(() => {
    return reports.filter((r) => {
      if (urgentOnly && !r.is_safety_urgent) return false;
      if (reportFilter === 'active') return r.status === 'open' || r.status === 'investigating';
      if (reportFilter === 'resolved') return r.status === 'resolved';
      if (reportFilter === 'dismissed') return r.status === 'dismissed';
      return true;
    });
  }, [reports, reportFilter, urgentOnly]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return usersList.filter((u) => {
      if (userStatusFilter === 'active' && u.account_status !== 'active') return false;
      if (userStatusFilter === 'suspended' && u.account_status !== 'suspended') return false;
      if (userRoleFilter === 'provider' && !u.roles.includes('provider') && !u.provider_status) {
        return false;
      }
      if (
        userRoleFilter === 'staff' &&
        !u.roles.includes('admin') &&
        !u.roles.includes('moderator')
      ) {
        return false;
      }
      if (userRoleFilter === 'customer' && !u.roles.includes('customer')) {
        return false;
      }
      if (!q) return true;
      return (
        u.full_name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.provider_display_name ?? '').toLowerCase().includes(q) ||
        (u.barangay_label ?? '').toLowerCase().includes(q) ||
        u.user_id.toLowerCase().includes(q)
      );
    });
  }, [usersList, userSearch, userRoleFilter, userStatusFilter]);

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter((log) => {
      const metaStr = log.metadata ? JSON.stringify(log.metadata).toLowerCase() : '';
      return (
        log.action.toLowerCase().includes(q) ||
        log.target_type.toLowerCase().includes(q) ||
        log.target_id.toLowerCase().includes(q) ||
        (log.actor_name ?? '').toLowerCase().includes(q) ||
        metaStr.includes(q)
      );
    });
  }, [auditLogs, auditSearch]);

  const [confirmAction, setConfirmAction] = useState<'signout' | 'public_site' | null>(null);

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
              <label className="block text-xs font-semibold text-slate-700">
                Supabase Project URL
              </label>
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

  if (!isStaffAuthenticated) {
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
            <h1 className="text-2xl font-extrabold text-slate-900">
              {authMode === 'signin' ? 'Neighborly Admin Login' : 'Create Admin Account'}
            </h1>
            <p className="text-sm text-slate-500">
              {authMode === 'signin'
                ? 'Sign in with your Supabase administrator or moderator account.'
                : hasAnyAdmin === false
                  ? 'First-time setup: create the primary Neighborly Administrator account.'
                  : 'Admin-only registration requires a single-use Admin Invite Code.'}
            </p>
          </div>

          <div className="grid grid-cols-2 rounded-2xl bg-slate-100 p-1 text-xs font-bold">
            <button
              type="button"
              onClick={() => {
                setAuthError(null);
                setShowPassword(false);
                setAuthMode('signin');
              }}
              className={`rounded-xl py-2 transition cursor-pointer ${
                authMode === 'signin'
                  ? 'bg-white text-brand shadow-sm'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthError(null);
                setAuthNotice(null);
                setShowPassword(false);
                setAuthMode('register');
              }}
              className={`rounded-xl py-2 transition cursor-pointer ${
                authMode === 'register'
                  ? 'bg-white text-brand shadow-sm'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Create Admin
            </button>
          </div>

          {authNotice ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-800">
              {authNotice}
            </div>
          ) : null}

          {authError ? (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700">
              {authError}
            </div>
          ) : null}

          {authMode === 'signin' ? (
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
                <label
                  htmlFor="admin-password"
                  className="block text-sm font-semibold text-slate-700"
                >
                  Password
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="admin-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 pl-4 pr-11 py-2.5 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {hasAnyAdmin === false || authNotice ? (
                <div>
                  <label
                    htmlFor="signin-invite-code"
                    className="block text-xs font-semibold text-slate-600"
                  >
                    Admin Invite Code (only if claiming role after email verification)
                  </label>
                  <input
                    id="signin-invite-code"
                    type="text"
                    placeholder="Optional for first admin"
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-mono uppercase outline-none focus:border-brand"
                  />
                </div>
              ) : null}

              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full rounded-xl bg-brand py-3 text-sm font-bold text-white shadow-sm transition hover:bg-brand-dark disabled:opacity-60 cursor-pointer"
              >
                {authSubmitting ? 'Signing in...' : 'Sign In to Admin'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleCreateAdminAccount} className="space-y-4">
              {hasAnyAdmin === false ? (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                  No admin account exists yet. Creating this account will automatically bootstrap it
                  as the primary Neighborly Admin.
                </div>
              ) : null}

              <div>
                <label htmlFor="admin-name" className="block text-sm font-semibold text-slate-700">
                  Full Name
                </label>
                <input
                  id="admin-name"
                  type="text"
                  required
                  placeholder="Admin Name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-reg-email"
                  className="block text-sm font-semibold text-slate-700"
                >
                  Admin Email
                </label>
                <input
                  id="admin-reg-email"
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
                <label
                  htmlFor="admin-reg-password"
                  className="block text-sm font-semibold text-slate-700"
                >
                  Password
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="admin-reg-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    placeholder="At least 8 characters"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 pl-4 pr-11 py-2.5 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {hasAnyAdmin !== false ? (
                <div>
                  <label
                    htmlFor="admin-invite-code"
                    className="block text-sm font-semibold text-slate-700"
                  >
                    Admin Invite Code *
                  </label>
                  <input
                    id="admin-invite-code"
                    type="text"
                    required={hasAnyAdmin === true}
                    placeholder="Enter 12-character code"
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-mono uppercase outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
                  />
                </div>
              ) : null}

              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full rounded-xl bg-brand py-3 text-sm font-bold text-white shadow-sm transition hover:bg-brand-dark disabled:opacity-60 cursor-pointer"
              >
                {authSubmitting ? 'Creating Admin...' : 'Create Admin Account'}
              </button>
            </form>
          )}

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
      {/* Clean Neighborly Admin Header */}
      <header className="sticky top-0 z-30 border-b border-emerald-900/20 bg-gradient-to-r from-[#065F46] to-[#087F5B] text-white shadow-sm">
        <div className="mx-auto max-w-6xl px-4 py-3.5 sm:px-6 flex flex-wrap items-center justify-between gap-3">
          <a href="/ops-admin" className="flex items-center gap-3">
            <img src="/logo.png" alt="Neighborly" className="h-9 w-9 rounded-xl bg-white p-0.5" />
            <h1 className="text-lg font-extrabold tracking-tight text-white">Neighborly Admin</h1>
          </a>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmAction('public_site')}
              className="rounded-xl border border-white/25 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/20 cursor-pointer"
            >
              Public Site
            </button>
            <button
              type="button"
              onClick={() => setConfirmAction('signout')}
              className="rounded-xl bg-white px-3.5 py-2 text-xs font-bold text-[#065F46] hover:bg-emerald-50 cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 space-y-6">
        {/* Analytics Overview */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
          <div className="rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold text-slate-500">Customers</p>
            <p className="mt-1 text-2xl font-extrabold text-slate-900 tabular-nums">
              {analytics.customerCount}
            </p>
          </div>
          <div className="rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold text-slate-500">Active Providers</p>
            <p className="mt-1 text-2xl font-extrabold text-brand tabular-nums">
              {analytics.activeProviderCount}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold text-slate-500">Active Pro Plans</p>
            <p className="mt-1 text-2xl font-extrabold text-emerald-700 tabular-nums">
              {analytics.activeSubscriptionCount}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold text-slate-500">Pending GCash</p>
            <p className="mt-1 text-2xl font-extrabold text-amber-600 tabular-nums">
              {pendingPayments.length}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm col-span-2 sm:col-span-1">
            <p className="text-xs font-semibold text-slate-500">Open Reports</p>
            <p className="mt-1 text-2xl font-extrabold text-rose-600 tabular-nums">
              {openReportsCount}
            </p>
          </div>
        </div>

        {/* Analytics Charts: Growth, GCash Revenue & Top Categories */}
        <AdminAnalyticsCharts
          profileDates={profileDates}
          bookingDates={bookingDates}
          paymentRecords={payments}
          categoryStats={categoryStats}
        />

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
              { id: 'reports', label: `Reports (${openReportsCount})` },
              { id: 'users', label: `Users & Providers (${usersList.length})` },
              { id: 'audit', label: `Audit Logs (${auditLogs.length})` },
              { id: 'staff', label: `Staff & Admins (${staffList.length})` },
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
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-base font-bold text-slate-900">
                          {v.applicant_name ?? 'Provider Applicant'}
                        </h3>
                        <p className="text-xs text-slate-500">
                          {v.applicant_barangay ? `${v.applicant_barangay} • ` : ''}
                          <span className="font-mono">{v.user_id.slice(0, 8)}</span>
                        </p>
                      </div>
                      <div className="text-right space-y-1">
                        <span className="inline-block rounded-full bg-brand-light px-2.5 py-0.5 text-xs font-bold text-brand">
                          {v.verification_method}
                        </span>
                        <p className="text-xs text-slate-500">{v.created_at.slice(0, 10)}</p>
                      </div>
                    </div>

                    {v.document_type ? (
                      <p className="text-xs font-semibold text-slate-700">
                        Document: <span className="text-slate-600">{v.document_type}</span>
                      </p>
                    ) : null}

                    <p className="rounded-xl bg-slate-50 p-2.5 text-xs text-slate-600">
                      {v.reference_notes}
                    </p>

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
                            <img
                              src={url}
                              alt="Verification document"
                              className="h-28 w-full object-cover"
                            />
                          </a>
                        ))}
                      </div>
                    ) : null}

                    <input
                      type="text"
                      placeholder="Rejection reason (optional, e.g. blurry ID photo)"
                      value={verifRejectReasons[v.id] ?? ''}
                      onChange={(e) =>
                        setVerifRejectReasons((prev) => ({ ...prev, [v.id]: e.target.value }))
                      }
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-brand"
                    />

                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={actionBusyId === v.id}
                        onClick={() => handleApproveVerification(v)}
                        className="flex-1 rounded-xl bg-brand py-2.5 text-xs font-bold text-white hover:bg-brand-dark disabled:opacity-50 cursor-pointer"
                      >
                        {actionBusyId === v.id ? 'Processing...' : 'Approve Verification'}
                      </button>
                      <button
                        type="button"
                        disabled={actionBusyId === v.id}
                        onClick={() => handleRejectVerification(v)}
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
        ) : null}

        {/* Tab 3 / Dedicated Page: Safety & User Reports */}
        {activeTab === 'reports' ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Safety &amp; Marketplace Reports
                </h2>
                <p className="text-xs text-slate-500">
                  Review reports submitted from user profiles, services, and booking chats.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { id: 'active', label: `Open (${openReportsCount})` },
                    { id: 'resolved', label: 'Resolved' },
                    { id: 'dismissed', label: 'Dismissed' },
                    { id: 'all', label: `All (${reports.length})` },
                  ] as const
                ).map((pill) => (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setReportFilter(pill.id)}
                    className={`rounded-full px-3 py-1.5 text-xs font-semibold border transition cursor-pointer ${
                      reportFilter === pill.id
                        ? 'border-brand bg-brand text-white'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-brand/40'
                    }`}
                  >
                    {pill.label}
                  </button>
                ))}

                <label className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={urgentOnly}
                    onChange={(e) => setUrgentOnly(e.target.checked)}
                    className="accent-rose-600"
                  />
                  Urgent Only
                </label>
              </div>
            </div>

            {filteredReports.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                No reports match this filter.
              </div>
            ) : (
              <div className="space-y-3.5">
                {filteredReports.map((rep) => {
                  const isOpen = rep.status === 'open' || rep.status === 'investigating';
                  return (
                    <div
                      key={rep.id}
                      className={`rounded-2xl border bg-white p-5 shadow-sm space-y-3 ${
                        rep.is_safety_urgent && isOpen ? 'border-rose-300' : 'border-slate-200'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          {rep.is_safety_urgent ? (
                            <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-bold text-rose-700">
                              URGENT SAFETY
                            </span>
                          ) : null}
                          <span className="rounded-full bg-brand-light px-2.5 py-0.5 text-xs font-bold text-brand">
                            {REASON_LABELS[rep.reason_category] ?? rep.reason_category}
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase ${
                              rep.status === 'resolved'
                                ? 'bg-emerald-100 text-emerald-800'
                                : rep.status === 'dismissed'
                                  ? 'bg-slate-100 text-slate-600'
                                  : rep.status === 'investigating'
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-blue-100 text-blue-800'
                            }`}
                          >
                            {rep.status}
                          </span>
                        </div>
                        <span className="text-xs text-slate-500">{rep.created_at.slice(0, 10)}</span>
                      </div>

                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                        <span>
                          Reporter:{' '}
                          <strong className="text-slate-800">{rep.reporter_name}</strong>
                        </span>
                        {rep.target_user_name ? (
                          <span>
                            Reported User:{' '}
                            <strong className="text-slate-800">{rep.target_user_name}</strong>
                          </span>
                        ) : null}
                        {rep.target_service_title ? (
                          <span>
                            Service:{' '}
                            <strong className="text-slate-800">{rep.target_service_title}</strong>
                          </span>
                        ) : null}
                        {rep.target_booking_id ? (
                          <span className="font-mono">
                            Booking: #{rep.target_booking_id.slice(0, 8)}
                          </span>
                        ) : null}
                      </div>

                      <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700 leading-relaxed">
                        {rep.description}
                      </p>

                      {isOpen ? (
                        <div className="space-y-3 pt-1">
                          <input
                            type="text"
                            placeholder="Moderation action notes..."
                            value={reportNotes[rep.id] ?? ''}
                            onChange={(e) =>
                              setReportNotes((prev) => ({ ...prev, [rep.id]: e.target.value }))
                            }
                            className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs outline-none focus:border-brand"
                          />

                          {(rep.target_service_id || rep.target_review_id) ? (
                            <div className="flex flex-wrap gap-4 text-xs text-slate-600">
                              {rep.target_service_id ? (
                                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(hideServiceFlag[rep.id])}
                                    onChange={(e) =>
                                      setHideServiceFlag((prev) => ({
                                        ...prev,
                                        [rep.id]: e.target.checked,
                                      }))
                                    }
                                    className="accent-brand"
                                  />
                                  Hide reported service listing
                                </label>
                              ) : null}
                              {rep.target_review_id ? (
                                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(hideReviewFlag[rep.id])}
                                    onChange={(e) =>
                                      setHideReviewFlag((prev) => ({
                                        ...prev,
                                        [rep.id]: e.target.checked,
                                      }))
                                    }
                                    className="accent-brand"
                                  />
                                  Hide reported review
                                </label>
                              ) : null}
                            </div>
                          ) : null}

                          <div className="flex flex-wrap gap-2">
                            {rep.status === 'open' ? (
                              <button
                                type="button"
                                disabled={actionBusyId === rep.id}
                                onClick={() => handleResolveReport(rep, 'investigating')}
                                className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-800 hover:bg-amber-100 cursor-pointer"
                              >
                                Investigate
                              </button>
                            ) : null}
                            <button
                              type="button"
                              disabled={actionBusyId === rep.id}
                              onClick={() => handleResolveReport(rep, 'resolved')}
                              className="rounded-xl bg-brand px-4 py-2 text-xs font-bold text-white hover:bg-brand-dark cursor-pointer"
                            >
                              Mark Resolved
                            </button>
                            <button
                              type="button"
                              disabled={actionBusyId === rep.id}
                              onClick={() => handleResolveReport(rep, 'dismissed')}
                              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                            >
                              Dismiss
                            </button>
                            {rep.target_user_id ? (
                              <button
                                type="button"
                                disabled={actionBusyId === rep.id}
                                onClick={() => setReportSuspendTarget(rep)}
                                className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 cursor-pointer"
                              >
                                Suspend User &amp; Resolve
                              </button>
                            ) : null}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : null}

        {/* Tab 4: Users & Providers Directory */}
        {activeTab === 'users' ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  User &amp; Provider Directory
                </h2>
                <p className="text-xs text-slate-500">
                  Search accounts and suspend or reactivate customer and provider access.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Search name, email, barangay..."
                    className="rounded-xl border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs outline-none focus:border-brand"
                  />
                </div>
                <select
                  value={userRoleFilter}
                  onChange={(e) => setUserRoleFilter(e.target.value as UserRoleFilter)}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
                >
                  <option value="all">All Roles</option>
                  <option value="customer">Customers</option>
                  <option value="provider">Providers</option>
                  <option value="staff">Staff</option>
                </select>
                <select
                  value={userStatusFilter}
                  onChange={(e) => setUserStatusFilter(e.target.value as UserStatusFilter)}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
                >
                  <option value="all">All Statuses</option>
                  <option value="active">Active</option>
                  <option value="suspended">Suspended</option>
                </select>
              </div>
            </div>

            {filteredUsers.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                No users match your current search or filters.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase">
                    <tr>
                      <th className="px-4 py-3">User / Provider</th>
                      <th className="px-4 py-3">Roles &amp; Verification</th>
                      <th className="px-4 py-3">Barangay</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Joined</th>
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredUsers.map((u) => {
                      const isSelf = u.user_id === currentStaffUserId;
                      const isSuspended = u.account_status === 'suspended';
                      return (
                        <tr key={u.user_id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3">
                            <p className="font-bold text-slate-900">{u.full_name}</p>
                            {u.provider_display_name && u.provider_display_name !== u.full_name ? (
                              <p className="text-[11px] font-medium text-[#087F5B]">
                                Provider: {u.provider_display_name}
                              </p>
                            ) : null}
                            <p className="text-[11px] text-slate-500">
                              {u.email || <span className="font-mono">{u.user_id.slice(0, 12)}…</span>}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap gap-1">
                              {u.roles.map((r) => (
                                <span
                                  key={r}
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                                    r === 'admin' || r === 'moderator'
                                      ? 'bg-purple-100 text-purple-800'
                                      : r === 'provider'
                                        ? 'bg-emerald-100 text-emerald-800'
                                        : 'bg-slate-100 text-slate-700'
                                  }`}
                                >
                                  {r}
                                </span>
                              ))}
                              {u.verification_status === 'identity_checked' ||
                              u.verification_status === 'credential_verified' ||
                              u.verification_status === 'business_verified' ? (
                                <span className="inline-flex items-center gap-0.5 rounded-full bg-brand-light px-2 py-0.5 text-[10px] font-bold text-brand">
                                  <ShieldCheck className="h-3 w-3" /> Verified
                                </span>
                              ) : null}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-slate-600">
                            {u.barangay_label ?? '—'}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                                u.account_status === 'active'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : u.account_status === 'suspended'
                                    ? 'bg-rose-100 text-rose-700'
                                    : 'bg-slate-200 text-slate-600'
                              }`}
                            >
                              {u.account_status}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-slate-500">{u.created_at.slice(0, 10)}</td>
                          <td className="px-4 py-3 text-right">
                            {isSelf ? (
                              <span className="text-[11px] font-semibold text-slate-400">
                                Current session
                              </span>
                            ) : u.account_status === 'deleted' ? (
                              <span className="text-[11px] text-slate-400">Deleted</span>
                            ) : isSuspended ? (
                              <button
                                type="button"
                                disabled={actionBusyId === u.user_id}
                                onClick={() => {
                                  setUserStatusNote('');
                                  setUserActionTarget({ user: u, nextStatus: 'active' });
                                }}
                                className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                              >
                                <UserCheck className="h-3.5 w-3.5" />
                                Reactivate
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={actionBusyId === u.user_id}
                                onClick={() => {
                                  setUserStatusNote('');
                                  setUserActionTarget({ user: u, nextStatus: 'suspended' });
                                }}
                                className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100 cursor-pointer"
                              >
                                <UserX className="h-3.5 w-3.5" />
                                Suspend
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : null}

        {/* Tab 5: Audit Logs Viewer */}
        {activeTab === 'audit' ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">Admin &amp; Security Audit Logs</h2>
                <p className="text-xs text-slate-500">
                  Immutable log of verifications, account suspensions, report resolutions, and payments.
                </p>
              </div>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  placeholder="Filter action, actor, notes..."
                  className="rounded-xl border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs outline-none focus:border-brand"
                />
              </div>
            </div>

            {auditRestricted ? (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-800">
                Audit logs require full <strong>admin</strong> role privileges.
              </div>
            ) : filteredAuditLogs.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                No audit logs recorded yet matching this filter.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase">
                    <tr>
                      <th className="px-4 py-3">Timestamp</th>
                      <th className="px-4 py-3">Action</th>
                      <th className="px-4 py-3">Actor</th>
                      <th className="px-4 py-3">Target</th>
                      <th className="px-4 py-3">Details / Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredAuditLogs.map((log) => {
                      const metaEntries = log.metadata
                        ? Object.entries(log.metadata).filter(([, v]) => v !== null && v !== '')
                        : [];
                      return (
                        <tr key={log.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 whitespace-nowrap text-slate-500 font-mono">
                            {new Date(log.created_at).toLocaleString('en-PH', {
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </td>
                          <td className="px-4 py-3">
                            <span className="inline-block rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-slate-800">
                              {log.action}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-semibold text-slate-800">
                            {log.actor_name}
                          </td>
                          <td className="px-4 py-3 text-slate-600">
                            <span className="font-semibold">{log.target_type}</span>{' '}
                            <span className="font-mono text-[11px] text-slate-400">
                              #{log.target_id.slice(0, 8)}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-slate-600 max-w-md">
                            {metaEntries.length > 0
                              ? metaEntries.map(([k, v]) => `${k}: ${String(v)}`).join(' • ')
                              : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : null}

        {/* Tab 6: Staff & Admin Accounts */}
        {activeTab === 'staff' ? (
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
              <h2 className="text-base font-bold text-slate-900">Current Staff Accounts</h2>
              {staffList.length === 0 ? (
                <p className="text-xs text-slate-500">No staff accounts found.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {staffList.map((s) => (
                    <div
                      key={`${s.user_id}-${s.role}`}
                      className="py-2.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <p className="font-bold text-slate-900">{s.full_name}</p>
                        <p className="text-slate-500">{s.email}</p>
                      </div>
                      <span className="rounded-full bg-brand-light px-2.5 py-0.5 font-bold uppercase text-brand">
                        {s.role}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {isAdminRole ? (
              <div className="space-y-5">
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
                  <h3 className="text-sm font-bold text-slate-900">
                    Create Single-Use Admin Invite Code
                  </h3>
                  <p className="text-xs text-slate-500">
                    Share this code with a trusted teammate so they can create an Admin account on{' '}
                    <code className="font-mono">/ops-admin</code>.
                  </p>
                  <button
                    type="button"
                    disabled={actionBusyId === 'create-invite'}
                    onClick={handleGenerateInvite}
                    className="rounded-xl bg-brand px-4 py-2.5 text-xs font-bold text-white hover:bg-brand-dark disabled:opacity-50 cursor-pointer"
                  >
                    {actionBusyId === 'create-invite' ? 'Generating...' : 'Generate Invite Code'}
                  </button>

                  {generatedInvite ? (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 flex items-center justify-between gap-2">
                      <span className="font-mono text-sm font-extrabold text-emerald-900">
                        {generatedInvite}
                      </span>
                      <button
                        type="button"
                        onClick={() => navigator.clipboard?.writeText(generatedInvite)}
                        className="rounded-lg bg-white border border-emerald-200 px-2.5 py-1 text-xs font-semibold text-emerald-800 cursor-pointer"
                      >
                        Copy
                      </button>
                    </div>
                  ) : null}
                </div>

                <form
                  onSubmit={handleGrantRoleByEmail}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3"
                >
                  <h3 className="text-sm font-bold text-slate-900">
                    Grant Staff Role to Existing User
                  </h3>
                  <input
                    type="email"
                    required
                    placeholder="user@neighborly.ph"
                    value={grantEmail}
                    onChange={(e) => setGrantEmail(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs outline-none focus:border-brand"
                  />
                  <div className="flex gap-2">
                    <select
                      value={grantRole}
                      onChange={(e) => setGrantRole(e.target.value as 'admin' | 'moderator')}
                      className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                    >
                      <option value="admin">Admin</option>
                      <option value="moderator">Moderator</option>
                    </select>
                    <button
                      type="submit"
                      disabled={actionBusyId === 'grant-role'}
                      className="flex-1 rounded-xl bg-brand py-2 text-xs font-bold text-white hover:bg-brand-dark disabled:opacity-50 cursor-pointer"
                    >
                      Grant Role
                    </button>
                  </div>
                </form>
              </div>
            ) : null}
          </div>
        ) : null}
      </main>

      {userActionTarget ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="user-status-modal-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
            <div>
              <h2 id="user-status-modal-title" className="text-base font-bold text-slate-900">
                {userActionTarget.nextStatus === 'suspended'
                  ? `Suspend ${userActionTarget.user.full_name}?`
                  : `Reactivate ${userActionTarget.user.full_name}?`}
              </h2>
              <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                {userActionTarget.nextStatus === 'suspended'
                  ? 'Suspending blocks this account from logging in/transacting and automatically pauses any active provider profile and service listings.'
                  : 'Reactivating restores account access and re-enables a suspended provider profile.'}
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Audit Log Note
              </label>
              <input
                type="text"
                value={userStatusNote}
                onChange={(e) => setUserStatusNote(e.target.value)}
                placeholder={
                  userActionTarget.nextStatus === 'suspended'
                    ? 'Reason for suspension (e.g. repeated policy violations)...'
                    : 'Reason for reactivation...'
                }
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs outline-none focus:border-brand"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setUserActionTarget(null)}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={actionBusyId === userActionTarget.user.user_id}
                onClick={handleExecuteUserStatusChange}
                className={`rounded-xl px-4 py-2 text-xs font-bold text-white cursor-pointer disabled:opacity-50 ${
                  userActionTarget.nextStatus === 'suspended'
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-[#065F46] hover:bg-[#087F5B]'
                }`}
              >
                {actionBusyId === userActionTarget.user.user_id
                  ? 'Updating...'
                  : userActionTarget.nextStatus === 'suspended'
                    ? 'Confirm Suspend'
                    : 'Confirm Reactivate'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {reportSuspendTarget ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="report-suspend-modal-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
            <div>
              <h2 id="report-suspend-modal-title" className="text-base font-bold text-slate-900">
                Suspend {reportSuspendTarget.target_user_name ?? 'reported user'} &amp; Resolve?
              </h2>
              <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                This will suspend the reported user&apos;s account, pause their active listings, and
                mark the{' '}
                <strong>
                  {REASON_LABELS[reportSuspendTarget.reason_category] ??
                    reportSuspendTarget.reason_category}
                </strong>{' '}
                report as resolved.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Moderation Action Note
              </label>
              <input
                type="text"
                value={reportNotes[reportSuspendTarget.id] ?? ''}
                onChange={(e) =>
                  setReportNotes((prev) => ({
                    ...prev,
                    [reportSuspendTarget.id]: e.target.value,
                  }))
                }
                placeholder={`Suspended following safety report (${reportSuspendTarget.reason_category})`}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs outline-none focus:border-brand"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setReportSuspendTarget(null)}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={actionBusyId === reportSuspendTarget.id}
                onClick={() => handleSuspendReportedUser(reportSuspendTarget)}
                className="rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 cursor-pointer disabled:opacity-50"
              >
                {actionBusyId === reportSuspendTarget.id
                  ? 'Suspending...'
                  : 'Confirm Suspend & Resolve'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {confirmAction !== null ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-confirm-title"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2 id="admin-confirm-title" className="text-base font-bold text-slate-900">
              {confirmAction === 'signout' ? 'Sign out of Admin?' : 'Leave Admin Portal?'}
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              {confirmAction === 'signout'
                ? 'You will be signed out of the Neighborly Admin portal and returned to the login screen.'
                : 'You are about to navigate away from Neighborly Admin to the public website.'}
            </p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (confirmAction === 'signout') {
                    setConfirmAction(null);
                    await handleSignOut();
                  } else {
                    setConfirmAction(null);
                    window.location.href = '/';
                  }
                }}
                className={`rounded-xl px-4 py-2 text-xs font-bold text-white cursor-pointer ${
                  confirmAction === 'signout'
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-[#065F46] hover:bg-[#087F5B]'
                }`}
              >
                {confirmAction === 'signout' ? 'Yes, Sign Out' : 'Go to Public Site'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
