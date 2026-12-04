'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState, type FormEvent } from 'react';
import { useToast } from '@/components/toast';
import { Avatar, Chip, Empty, ErrorNote, Field, LoadingRows, PageHeader, Pager, Sheet, Tabs } from '@/components/ui';
import { apiPage, errorText, get, post } from '@/lib/api';
import { fmtDayYear, relativeTime } from '@/lib/format';
import { DEFAULT_PASSWORD_SUFFIX, defaultPassword, LoginDetailsPanel, statusLabel, statusTone, suggestUsername, usernameProblem } from '@/components/client-bits';
import { fetchAllMatchingPages, filterAndPaginateStalledClients } from '@/lib/stalled-clients';
import type { Client, LoginDetails, Overview, UserStatus } from '@/lib/types';

function AddClientSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const blank = { fullName: '', email: '', username: '', phone: '', goal: '', startingWeightKg: '' };
  const [form, setForm] = useState(blank);
  // The username follows the name until the coach types their own.
  const [usernameTouched, setUsernameTouched] = useState(false);
  const [result, setResult] = useState<{ login: LoginDetails; name: string; restored: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) { setResult(null); setError(null); setForm(blank); setUsernameTouched(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const username = form.username.trim().toLowerCase();
  const problem = usernameProblem(username);

  const create = useMutation({
    mutationFn: () => {
      const profile: Record<string, unknown> = {};
      if (form.goal.trim()) profile.goal = form.goal.trim();
      if (form.startingWeightKg) profile.startingWeightKg = Number(form.startingWeightKg);
      return post<Client & { login: LoginDetails; restored: boolean }>('admin/clients', {
        fullName: form.fullName.trim(),
        email: form.email.trim(),
        username,
        ...(form.phone.trim() ? { phone: form.phone.trim() } : {}),
        ...(Object.keys(profile).length ? { profile } : {}),
      });
    },
    onSuccess: (c) => {
      setResult({ login: c.login, name: c.fullName, restored: c.restored });
      qc.invalidateQueries({ queryKey: ['clients'] });
      qc.invalidateQueries({ queryKey: ['deleted-clients'] });
      qc.invalidateQueries({ queryKey: ['deleted-clients-count'] });
      qc.invalidateQueries({ queryKey: ['overview'] });
    },
    onError: (e) => setError(errorText(e)),
  });

  const submit = (e: FormEvent) => { e.preventDefault(); setError(null); create.mutate(); };
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const setName = (e: { target: { value: string } }) => {
    const fullName = e.target.value;
    setForm((f) => ({ ...f, fullName, ...(usernameTouched ? {} : { username: suggestUsername(fullName) }) }));
  };

  return (
    <Sheet open={open} onClose={onClose} title={result ? (result.restored ? 'Client restored' : 'Client added') : 'Add a client'}>
      {result ? (
        <LoginDetailsPanel login={result.login} name={result.name} intro={result.restored
          ? `${result.name} had deleted their account or was removed earlier. Their account and all their history are back, with a new login. Share these details with them.`
          : `${result.name} can sign in to the app now. Share these details with them.`} />
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Field label="Full name"><input className="input" required autoFocus value={form.fullName} onChange={setName} /></Field>
          <Field label="Email" hint="To bring back a client who deleted their account, use their old email. Their history comes back too."><input className="input" type="email" required value={form.email} onChange={set('email')} /></Field>
          <Field
            label="Username"
            error={problem ?? undefined}
            hint={username ? `Starting password: ${defaultPassword(username)}` : `Starting password: username${DEFAULT_PASSWORD_SUFFIX}`}
          >
            <input
              className="input"
              required
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={form.username}
              onChange={(e) => { setUsernameTouched(true); setForm((f) => ({ ...f, username: e.target.value.toLowerCase().replace(/\s/g, '') })); }}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Phone" hint="Optional"><input className="input" inputMode="tel" value={form.phone} onChange={set('phone')} placeholder="+91 98765 43210" /></Field>
            <Field label="Starting weight (kg)" hint="Optional"><input className="input" inputMode="decimal" value={form.startingWeightKg} onChange={set('startingWeightKg')} /></Field>
          </div>
          <Field label="Goal" hint="Optional. For example: lose 8 kg, build strength"><input className="input" value={form.goal} onChange={set('goal')} /></Field>
          {error ? <p role="alert" className="rounded-[var(--radius-control)] bg-red/10 px-3 py-2 text-sm text-red">{error}</p> : null}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn btn-quiet" onClick={onClose}>Cancel</button>
            <button className="btn btn-primary" disabled={create.isPending || !form.fullName.trim() || !form.email.trim() || !username || !!problem}>{create.isPending ? 'Adding…' : 'Add client'}</button>
          </div>
        </form>
      )}
    </Sheet>
  );
}

const FILTERS: { id: '' | UserStatus; label: string }[] = [
  { id: '', label: 'All' }, { id: 'ACTIVE', label: 'Active' }, { id: 'INVITED', label: 'No login yet' }, { id: 'SUSPENDED', label: 'Suspended' },
];

function ClientsInner() {
  const router = useRouter();
  const params = useSearchParams();
  const view: 'active' | 'deleted' = params.get('view') === 'deleted' ? 'deleted' : 'active';
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [status, setStatus] = useState<'' | UserStatus>('');
  const [onlyStalled, setOnlyStalled] = useState(false);
  const [page, setPage] = useState(1);

  const [deletedSearch, setDeletedSearch] = useState('');
  const [deletedDebounced, setDeletedDebounced] = useState('');
  const [deletedPage, setDeletedPage] = useState(1);
  const [adding, setAdding] = useState(params.get('add') === '1');

  useEffect(() => { const t = setTimeout(() => { setDebounced(search); setPage(1); }, 250); return () => clearTimeout(t); }, [search]);
  useEffect(() => { const t = setTimeout(() => { setDeletedDebounced(deletedSearch); setDeletedPage(1); }, 250); return () => clearTimeout(t); }, [deletedSearch]);

  const q = useQuery({
    queryKey: ['clients', debounced, status, page],
    queryFn: () => apiPage<Client>('admin/clients', { search: debounced, status, page, pageSize: 20 }),
    placeholderData: (p) => p,
    enabled: view === 'active' && !onlyStalled,
  });

  const stalledAllQ = useQuery({
    queryKey: ['clients-all-stalled', debounced, status],
    queryFn: () =>
      fetchAllMatchingPages<Client>((p, pageSize) =>
        apiPage<Client>('admin/clients', { search: debounced, status, page: p, pageSize }),
      ),
    enabled: view === 'active' && onlyStalled,
  });

  const deletedCountQ = useQuery({
    queryKey: ['deleted-clients-count'],
    queryFn: () => apiPage<Client>('admin/clients/deleted', { page: 1, pageSize: 1 }),
  });

  const overviewQ = useQuery({
    queryKey: ['overview'],
    queryFn: () => get<Overview>('admin/dashboard/overview'),
    enabled: view === 'active',
  });
  const plateauByClient = new Map<string, string>();
  for (const a of overviewQ.data?.plateauAlerts ?? []) {
    if (!plateauByClient.has(a.clientId)) plateauByClient.set(a.clientId, a.reason);
  }
  const stalledIds = new Set(plateauByClient.keys());
  const stalledPaginated = onlyStalled
    ? filterAndPaginateStalledClients(stalledAllQ.data ?? [], stalledIds, page, 20)
    : null;
  const activeLoading = onlyStalled ? stalledAllQ.isLoading || overviewQ.isLoading : q.isLoading;
  const activeError = onlyStalled ? stalledAllQ.error ?? overviewQ.error : q.error;
  const activeIsError = onlyStalled ? stalledAllQ.isError || overviewQ.isError : q.isError;
  const activeRows = onlyStalled ? (stalledPaginated?.items ?? []) : (q.data?.items ?? []);
  const activeMeta = onlyStalled ? stalledPaginated?.meta : q.data?.meta;

  const deletedQ = useQuery({
    queryKey: ['deleted-clients', deletedDebounced, deletedPage],
    queryFn: () => apiPage<Client>('admin/clients/deleted', { search: deletedDebounced, page: deletedPage, pageSize: 20 }),
    placeholderData: (p) => p,
    enabled: view === 'deleted',
  });

  const switchView = (next: 'active' | 'deleted') => {
    router.replace(next === 'deleted' ? '/clients?view=deleted' : '/clients', { scroll: false });
  };

  return (
    <>
      <PageHeader
        title="Clients"
        note="Everyone you coach. Only you can add or restore clients."
        actions={<button className="btn btn-primary" onClick={() => setAdding(true)}>+ Add a client</button>}
      />

      <Tabs<'active' | 'deleted'>
        value={view}
        onChange={switchView}
        items={[
          { id: 'active', label: 'Active Clients' },
          { id: 'deleted', label: 'Deleted Accounts', count: deletedCountQ.data?.meta.total || undefined },
        ]}
      />

      {view === 'active' ? (
        <>
          <div className="panel mb-5 flex flex-wrap items-center justify-between gap-3 p-3.5">
            <input className="input max-w-xs" type="search" placeholder="Search name, email or username" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search clients" />
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by status">
              {FILTERS.map((f) => {
                const selected = !onlyStalled && status === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      setStatus(f.id);
                      setOnlyStalled(false);
                      setPage(1);
                    }}
                    className={`btn btn-sm ${selected ? 'btn-primary' : 'btn-quiet'}`}
                  >
                    {f.label}
                  </button>
                );
              })}
              <button
                type="button"
                aria-pressed={onlyStalled}
                onClick={() => {
                  setOnlyStalled((v) => !v);
                  setStatus('');
                  setPage(1);
                }}
                className={`btn btn-sm ${onlyStalled ? 'btn-primary' : 'btn-quiet'}`}
              >
                Not progressing{plateauByClient.size ? ` (${plateauByClient.size})` : ''}
              </button>
            </div>
          </div>

          {activeIsError ? <ErrorNote error={activeError} retry={() => (onlyStalled ? stalledAllQ.refetch() : q.refetch())} /> : (
            <div className="panel overflow-x-auto">
              {activeLoading ? <LoadingRows /> : activeRows.length === 0 ? (
                <Empty title={debounced || status || onlyStalled ? 'No clients match' : 'No clients yet'} action={!debounced && !status && !onlyStalled ? <button className="btn btn-primary" onClick={() => setAdding(true)}>Add a client</button> : undefined}>
                  {debounced || status || onlyStalled ? 'Try a different search or filter.' : 'Add your first client and share their username and password with them.'}
                </Empty>
              ) : (
                <table className="ledger">
                  <thead><tr><th>Name</th><th>Status</th><th>Phone</th><th>Last sign-in</th></tr></thead>
                  <tbody>
                    {activeRows.map((c) => (
                      <tr key={c.id} className="row-link" onClick={() => router.push(`/clients/${c.id}`)}>
                        <td>
                          <Link href={`/clients/${c.id}`} className="flex items-center gap-3" onClick={(e) => e.stopPropagation()}>
                            <Avatar name={c.fullName} />
                            <span><span className="block font-semibold leading-tight">{c.fullName}</span><span className="faint block text-[0.82rem]">{c.username ?? c.email}</span></span>
                          </Link>
                        </td>
                        <td>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Chip tone={statusTone(c.status)}>{statusLabel(c.status)}</Chip>
                            {plateauByClient.has(c.id) ? (
                              <span title={plateauByClient.get(c.id)}>
                                <Chip tone="yellow">Not progressing</Chip>
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td className="muted">{c.phone ?? ''}</td>
                        <td className="muted whitespace-nowrap">{c.lastLoginAt ? relativeTime(c.lastLoginAt) : 'Never'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {activeMeta ? <Pager page={activeMeta.page} totalPages={activeMeta.totalPages} onPage={setPage} /> : null}
            </div>
          )}
        </>
      ) : (
        <>
          <div className="panel mb-5 flex flex-wrap items-center justify-between gap-3 p-3.5">
            <input
              className="input max-w-xs"
              type="search"
              placeholder="Search deleted name, email or phone"
              value={deletedSearch}
              onChange={(e) => setDeletedSearch(e.target.value)}
              aria-label="Search deleted clients"
            />
            <p className="muted text-xs">
              Deleted accounts cannot sign in, while their workout history, check-ins, and photos stay preserved.
            </p>
          </div>

          {deletedQ.isError ? <ErrorNote error={deletedQ.error} retry={() => deletedQ.refetch()} /> : (
            <div className="panel overflow-x-auto">
              {deletedQ.isLoading ? <LoadingRows /> : deletedQ.data && deletedQ.data.items.length === 0 ? (
                <Empty title={deletedDebounced ? 'No deleted clients match' : 'No deleted accounts'}>
                  {deletedDebounced
                    ? 'Try a different name, email, or phone number.'
                    : 'Clients who delete their account or are removed appear here with all training records preserved.'}
                </Empty>
              ) : (
                <table className="ledger">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Status</th>
                      <th>Phone</th>
                      <th>Deleted on</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {deletedQ.data?.items.map((c) => (
                      <tr key={c.id} className="row-link" onClick={() => router.push(`/clients/${c.id}`)}>
                        <td>
                          <Link href={`/clients/${c.id}`} className="flex items-center gap-3" onClick={(e) => e.stopPropagation()}>
                            <Avatar name={c.fullName} />
                            <span>
                              <span className="block font-semibold leading-tight">{c.fullName}</span>
                              <span className="faint block text-[0.82rem]">{c.email}</span>
                            </span>
                          </Link>
                        </td>
                        <td><Chip tone="red">Deleted</Chip></td>
                        <td className="muted">{c.phone ?? ''}</td>
                        <td className="muted whitespace-nowrap">
                          {c.deletedAt ? (
                            <span title={c.deletedAt}>
                              {fmtDayYear(c.deletedAt)} <span className="faint">({relativeTime(c.deletedAt)})</span>
                            </span>
                          ) : '—'}
                        </td>
                        <td className="text-right">
                          <Link
                            href={`/clients/${c.id}`}
                            className="btn btn-quiet btn-sm"
                            onClick={(e) => e.stopPropagation()}
                          >
                            View &amp; Restore
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {deletedQ.data ? <Pager page={deletedQ.data.meta.page} totalPages={deletedQ.data.meta.totalPages} onPage={setDeletedPage} /> : null}
            </div>
          )}
        </>
      )}
      <AddClientSheet open={adding} onClose={() => { setAdding(false); if (params.get('add')) router.replace('/clients'); }} />
    </>
  );
}

export default function ClientsPage() {
  return <Suspense><ClientsInner /></Suspense>;
}
