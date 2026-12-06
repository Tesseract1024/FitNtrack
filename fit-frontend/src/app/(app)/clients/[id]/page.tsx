'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState, type FormEvent } from 'react';
import { DEFAULT_PASSWORD_SUFFIX, defaultPassword, LoginDetailsPanel, statusLabel, statusTone, suggestUsername, usernameProblem } from '@/components/client-bits';
import { CoachClientChat } from '@/components/coach-client-chat';
import { useToast } from '@/components/toast';
import { Chip, ConfirmSheet, ErrorNote, Field, Figure, LoadingRows, PageHeader, Sheet, Skeleton, Tabs } from '@/components/ui';
import { del, errorText, get, post } from '@/lib/api';
import { fmtDayYear } from '@/lib/format';
import type { Client, ClientOverview, LoginDetails, RestoreClientResult, UsernameType } from '@/lib/types';
import type { Tracker } from '../../tracker/types';
import { OverviewTab } from './tab-overview';
import { TrainingTab } from './tab-training';
import { CheckinsTab } from './tab-checkins';
import { ProgressTab } from './tab-progress';
import { NotesTab, ProfileTab } from './tab-notes';

type TabId = 'overview' | 'training' | 'checkins' | 'progress' | 'messages' | 'notes' | 'profile';

const USERNAME_KIND: Record<UsernameType, string> = { CUSTOM: 'custom', EMAIL: 'their email', PHONE: 'their mobile number' };

/** For clients added through the old invite link, who never got a login. */
function SetUpLoginSheet({ open, clientId, fullName, onClose, onDone }: {
  open: boolean; clientId: string; fullName: string; onClose: () => void; onDone: (d: LoginDetails) => void;
}) {
  const [username, setUsername] = useState('');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (open) { setUsername(suggestUsername(fullName)); setError(null); } }, [open, fullName]);
  const problem = usernameProblem(username);
  const save = useMutation({
    mutationFn: () => post<LoginDetails>(`admin/clients/${clientId}/reset-password`, { username }),
    onSuccess: onDone,
    onError: (e) => setError(errorText(e)),
  });
  const submit = (e: FormEvent) => { e.preventDefault(); setError(null); save.mutate(); };
  return (
    <Sheet open={open} onClose={onClose} title="Set up login">
      <form onSubmit={submit} className="space-y-4">
        <p className="muted text-sm">{fullName} was added with an invitation link and has no login yet. Give them a username. Their starting password is the username followed by <span className="font-semibold text-ink">{DEFAULT_PASSWORD_SUFFIX}</span></p>
        <Field label="Username" error={problem ?? undefined} hint={username ? `Starting password: ${defaultPassword(username)}` : undefined}>
          <input className="input" required autoFocus autoCapitalize="none" autoCorrect="off" spellCheck={false} value={username}
            onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/\s/g, ''))} />
        </Field>
        {error ? <p role="alert" className="rounded-[var(--radius-control)] bg-red/10 px-3 py-2 text-sm text-red">{error}</p> : null}
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn btn-quiet" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={save.isPending || !username || !!problem}>{save.isPending ? 'Saving…' : 'Create login'}</button>
        </div>
      </form>
    </Sheet>
  );
}

function Inner() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const sp = useSearchParams();
  const qc = useQueryClient();
  const toast = useToast();
  const tab = (sp.get('tab') as TabId) || 'overview';
  const [confirm, setConfirm] = useState<null | 'suspend' | 'remove' | 'permanent' | 'reset' | 'restore'>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [exporting, setExporting] = useState<null | 'pdf' | 'xlsx' | 'docx' | 'csv'>(null);
  const [login, setLogin] = useState<{ details: LoginDetails; intro: string } | null>(null);
  const [settingUp, setSettingUp] = useState(false);

  const overview = useQuery({ queryKey: ['client-overview', id], queryFn: () => get<ClientOverview>(`admin/dashboard/clients/${id}`), retry: false });
  const tracker = useQuery({ queryKey: ['tracker', id, 30], queryFn: () => get<Tracker>(`admin/dashboard/clients/${id}/tracker`, { days: 30 }), retry: false });
  const c = overview.data?.client;
  const isDeleted = Boolean(c?.deletedAt);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['client-overview', id] });
    qc.invalidateQueries({ queryKey: ['tracker', id] });
    qc.invalidateQueries({ queryKey: ['clients'] });
    qc.invalidateQueries({ queryKey: ['deleted-clients'] });
    qc.invalidateQueries({ queryKey: ['deleted-clients-count'] });
    qc.invalidateQueries({ queryKey: ['overview'] });
  };

  const act = useMutation({
    mutationFn: async (what: 'suspend' | 'reactivate' | 'remove' | 'permanent' | 'reset' | 'restore') => {
      switch (what) {
        case 'suspend': return post(`admin/clients/${id}/suspend`);
        case 'reactivate': return post(`admin/clients/${id}/reactivate`);
        case 'remove': return del(`admin/clients/${id}`);
        case 'permanent': return del(`admin/clients/${id}/permanent`);
        case 'reset': return post<LoginDetails>(`admin/clients/${id}/reset-password`, {});
        case 'restore': return post<RestoreClientResult>(`admin/clients/${id}/restore`, {});
      }
    },
    onSuccess: (data, what) => {
      if (what === 'restore') {
        const restored = data as RestoreClientResult;
        qc.setQueryData<ClientOverview>(['client-overview', id], (prev) =>
          prev
            ? {
                ...prev,
                client: {
                  ...prev.client,
                  ...restored,
                  deletedAt: null,
                  status: 'ACTIVE',
                },
              }
            : prev,
        );
        refresh();
        setConfirm(null);
        if (restored.login) {
          setLogin({
            details: restored.login,
            intro: `${restored.fullName}'s account has been restored with a new starting login. Share these details with them.`,
          });
        } else {
          toast.ok(
            `${restored.fullName}'s account has been restored${restored.username ? ` (@${restored.username})` : ''}. Their existing password was kept.`,
          );
        }
        return;
      }
      refresh();
      setConfirm(null);
      if (what === 'remove') { toast.ok('Client removed'); router.replace('/clients'); }
      else if (what === 'permanent') { toast.ok('Client permanently deleted from database'); router.replace('/clients'); }
      else if (what === 'suspend') toast.ok('Client suspended. They are signed out of the app.');
      else if (what === 'reactivate') toast.ok('Client reactivated');
      else if (what === 'reset') {
        setLogin({ details: data as LoginDetails, intro: 'The password is back to the default and the client is signed out everywhere. Share the details again.' });
      }
    },
    onError: toast.error,
  });

  const viewAs = useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/auth/impersonate', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ clientId: id }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.message || 'Could not view as client');
      return json;
    },
    onSuccess: () => {
      qc.clear();
      router.replace('/me');
    },
    onError: toast.error,
  });

  async function downloadExport(format: 'pdf' | 'xlsx' | 'docx' | 'csv') {
    setExporting(format);
    try {
      const res = await fetch(`/api/bff/admin/clients/${id}/export?format=${format}`);
      if (!res.ok) {
        const json = await res.json().catch(() => null);
        throw new Error(json?.message || 'Could not export client data');
      }
      const blob = await res.blob();
      const disp = res.headers.get('content-disposition') ?? '';
      const match = disp.match(/filename="([^"]+)"/);
      const filename = match?.[1] ?? `client-data.${format}`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setExportOpen(false);
      toast.ok(`Downloaded ${filename}`);
    } catch (err) {
      toast.error(err);
    } finally {
      setExporting(null);
    }
  }

  if (overview.isError) return <><Link href="/clients" className="btn btn-text mb-4 -ml-2">All clients</Link><ErrorNote error={overview.error} retry={() => overview.refetch()} /></>;

  const o = overview.data;
  const setTab = (t: TabId) => router.replace(`/clients/${id}?tab=${t}`, { scroll: false });

  return (
    <>
      <div className="mb-3 flex items-center gap-2">
        <button
          type="button"
          onClick={() => router.push(isDeleted ? '/clients?view=deleted' : '/clients')}
          className="btn btn-quiet btn-sm"
        >
          ← Back
        </button>
        <Link href={isDeleted ? '/clients?view=deleted' : '/clients'} className="btn btn-text">
          {isDeleted ? 'Deleted accounts' : 'All clients'}
        </Link>
      </div>
      {!c ? (
        <div className="mb-8 space-y-3"><Skeleton className="h-9 w-64" /><Skeleton className="h-4 w-80" /></div>
      ) : (
        <PageHeader
          title={c.fullName}
          note={
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {isDeleted ? (
                <Chip tone="red">Deleted</Chip>
              ) : (
                <Chip tone={statusTone(c.status)}>{statusLabel(c.status)}</Chip>
              )}
              {c.username ? (
                <span>
                  Signs in as <span className="font-semibold text-ink">{c.username}</span>
                  {c.usernameType !== 'CUSTOM' ? <span className="faint"> ({USERNAME_KIND[c.usernameType]})</span> : null}
                </span>
              ) : null}
              {!isDeleted && c.usingDefaultPassword ? <Chip tone="yellow">Default password</Chip> : null}
              <span>{c.email}</span>
              {c.phone ? <span>{c.phone}</span> : null}
              {isDeleted && c.deletedAt ? (
                <span className="faint">Deleted {fmtDayYear(c.deletedAt)}</span>
              ) : (
                <span className="faint">Joined {fmtDayYear(c.createdAt)}</span>
              )}
            </span>
          }
          actions={
            isDeleted ? (
              <>
                <button className="btn btn-quiet" onClick={() => setExportOpen(true)}>Download data</button>
                <button className="btn btn-primary" disabled={act.isPending} onClick={() => setConfirm('restore')}>
                  Restore Account
                </button>
                <button className="btn btn-danger" disabled={act.isPending} onClick={() => setConfirm('permanent')}>
                  Permanently delete
                </button>
              </>
            ) : (
              <>
                {c.status === 'INVITED' ? <button className="btn btn-primary" onClick={() => setSettingUp(true)}>Set up login</button> : null}
                {c.status === 'ACTIVE' ? <Link href={`/messages?client=${c.id}`} className="btn btn-primary">Message</Link> : null}
                {c.status === 'ACTIVE' ? (
                  <button className="btn btn-quiet" disabled={viewAs.isPending} onClick={() => viewAs.mutate()}>
                    {viewAs.isPending ? 'Opening…' : `View as ${c.fullName.split(' ')[0]}`}
                  </button>
                ) : null}
                <Link href={`/tracker?client=${c.id}`} className="btn btn-quiet">Tracker</Link>
                <button className="btn btn-quiet" onClick={() => setExportOpen(true)}>Download data</button>
                {c.status === 'ACTIVE' ? <button className="btn btn-quiet" onClick={() => setConfirm('reset')}>Reset password</button> : null}
                {c.status === 'ACTIVE' ? <button className="btn btn-quiet" onClick={() => setConfirm('suspend')}>Suspend</button> : null}
                {c.status === 'SUSPENDED' ? <button className="btn btn-primary" disabled={act.isPending} onClick={() => act.mutate('reactivate')}>Reactivate</button> : null}
                <button className="btn btn-quiet text-red" onClick={() => setConfirm('remove')}>Remove</button>
                <button className="btn btn-danger" onClick={() => setConfirm('permanent')}>Permanently delete</button>
              </>
            )
          }
        />
      )}

      {isDeleted ? (
        <div role="status" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-panel)] border border-[#e8c3be] bg-red-tint px-4 py-3 text-sm">
          <div className="min-w-0">
            <p className="font-semibold text-ink">Deleted account · Read-only history</p>
            <p className="muted text-xs">
              This client cannot sign in, and editing or messaging is disabled. Their profile, workouts, check-ins, measurements, photos, and notes are preserved.
            </p>
          </div>
        </div>
      ) : null}

      {o ? (
        <div className="mb-8 grid grid-cols-2 gap-x-8 gap-y-5 border-y border-rule py-5 sm:grid-cols-4">
          <Figure label="Workouts, 30 days" tone={o.last30Days.workouts.adherencePct === null ? 'none' : o.last30Days.workouts.adherencePct >= 75 ? 'green' : o.last30Days.workouts.adherencePct >= 40 ? 'yellow' : 'red'}
            value={o.last30Days.workouts.adherencePct === null ? 'No plan' : `${o.last30Days.workouts.completed} of ${o.last30Days.workouts.scheduled}`} />
          <Figure label="Check-in compliance" value={`${o.last30Days.checkins.compliancePct}%`} unit={`${o.last30Days.checkins.submitted} of ${o.last30Days.checkins.expected}`} />
          <Figure label="Current streak" value={o.streakDays} unit={o.streakDays === 1 ? 'day' : 'days'} />
          <Figure label="Weight" value={o.weight.currentKg ?? 'Not logged'} unit={o.weight.currentKg ? 'kg' : undefined} />
        </div>
      ) : null}

      <Tabs<TabId> value={tab} onChange={setTab} items={[
        { id: 'overview', label: 'Overview' },
        { id: 'training', label: 'Training' },
        { id: 'checkins', label: 'Check-ins', count: o?.unreviewedCheckins },
        { id: 'progress', label: 'Progress' },
        { id: 'messages', label: 'Messages', count: tracker.data?.messages.unread },
        { id: 'notes', label: 'Coach notes' },
        { id: 'profile', label: 'Profile' },
      ]} />

      {!o ? <LoadingRows /> : tab === 'overview' ? <OverviewTab o={o} tracker={tracker.data} onTab={setTab} readOnly={isDeleted} /> : tab === 'training' ? <TrainingTab clientId={id} o={o} tracker={tracker.data} readOnly={isDeleted} onReply={() => setTab('messages')} /> : tab === 'checkins' ? <CheckinsTab clientId={id} readOnly={isDeleted} />
        : tab === 'progress' ? <ProgressTab clientId={id} o={o} readOnly={isDeleted} /> : tab === 'messages' ? <CoachClientChat clientId={id} clientName={o.client.fullName} canSend={!isDeleted && o.client.status === 'ACTIVE'} /> : tab === 'notes' ? <NotesTab clientId={id} readOnly={isDeleted} /> : <ProfileTab client={o.client as Client} onSaved={refresh} readOnly={isDeleted} />}

      <ConfirmSheet open={confirm === 'suspend'} onClose={() => setConfirm(null)} title="Suspend this client?" confirmLabel="Suspend" busy={act.isPending} onConfirm={() => act.mutate('suspend')}
        body="They are signed out and cannot use the app until you reactivate them. Their history is kept." />
      <ConfirmSheet open={confirm === 'reset'} onClose={() => setConfirm(null)} title="Reset password?" confirmLabel="Reset password" busy={act.isPending} onConfirm={() => act.mutate('reset')}
        body={`The client is signed out on every device and their password goes back to: ${defaultPassword(c?.username ?? 'username')}`} />
      <ConfirmSheet open={confirm === 'remove'} onClose={() => setConfirm(null)} title={`Remove ${c?.fullName ?? 'this client'}?`} danger confirmLabel="Remove client" busy={act.isPending} onConfirm={() => act.mutate('remove')}
        body="They can no longer sign in and disappear from your active list. Their logged history is kept in Deleted Accounts so you can restore them later." />
      <ConfirmSheet
        open={confirm === 'permanent'}
        onClose={() => { if (!act.isPending) setConfirm(null); }}
        title={`Permanently delete ${c?.fullName ?? 'this client'} from database?`}
        danger
        confirmLabel="Delete permanently"
        busy={act.isPending}
        onConfirm={() => act.mutate('permanent')}
        body="This permanently erases the client account and all of their workouts, check-ins, measurements, daily logs, pain reports, photos, notes, and messages from the database. This cannot be undone."
      />
      <Sheet open={exportOpen} onClose={() => { if (!exporting) setExportOpen(false); }} title={`Download ${c?.fullName ?? 'client'}'s data`}>
        <div className="space-y-4">
          <p className="muted text-sm">
            Export profile, workouts, measurements, daily logs, check-ins, pain reports, and coach notes.
          </p>
          <div className="grid grid-cols-2 gap-3">
            {([
              { id: 'pdf', label: 'PDF Report (.pdf)', desc: 'Formatted summary document' },
              { id: 'xlsx', label: 'Excel (.xlsx)', desc: 'Multi-sheet workbook' },
              { id: 'docx', label: 'Word (.docx)', desc: 'Editable Word tables' },
              { id: 'csv', label: 'CSV (.csv)', desc: 'Universal spreadsheet text' },
            ] as const).map((fmt) => (
              <button
                key={fmt.id}
                type="button"
                disabled={exporting !== null}
                onClick={() => downloadExport(fmt.id)}
                className="flex flex-col items-start rounded-[var(--radius-control)] border border-rule-strong bg-paper px-4 py-3 text-left transition-colors hover:border-blue hover:bg-blue-tint/40 disabled:opacity-60"
              >
                <span className="text-sm font-bold text-ink">
                  {exporting === fmt.id ? 'Preparing…' : fmt.label}
                </span>
                <span className="faint mt-0.5 text-xs">{fmt.desc}</span>
              </button>
            ))}
          </div>
        </div>
      </Sheet>
      <ConfirmSheet
        open={confirm === 'restore'}
        onClose={() => { if (!act.isPending) setConfirm(null); }}
        title={`Restore ${c?.fullName ?? 'this client'}'s account?`}
        confirmLabel="Restore Account"
        busy={act.isPending}
        onConfirm={() => act.mutate('restore')}
        body="Their original account will become active again with their original user ID, profile, workouts, check-ins, measurements, progress photos, coach notes, and messages still attached. A unique username will be assigned automatically, and their existing password will remain unchanged."
      />
      <Sheet open={!!login} onClose={() => setLogin(null)} title="Login details" footer={<button className="btn btn-primary" onClick={() => setLogin(null)}>Done</button>}>
        {login && c ? <LoginDetailsPanel login={login.details} name={c.fullName} intro={login.intro} /> : null}
      </Sheet>
      {c ? (
        <SetUpLoginSheet
          open={settingUp}
          clientId={id}
          fullName={c.fullName}
          onClose={() => setSettingUp(false)}
          onDone={(details) => {
            setSettingUp(false);
            refresh();
            setLogin({ details, intro: `${c.fullName} can sign in to the app now. Share these details with them.` });
          }}
        />
      ) : null}
    </>
  );
}

export default function ClientPage() {
  return <Suspense><Inner /></Suspense>;
}
