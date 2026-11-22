'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState, type FormEvent } from 'react';
import { useToast } from '@/components/toast';
import { Avatar, Chip, Empty, ErrorNote, Field, LoadingRows, PageHeader, Pager, Sheet } from '@/components/ui';
import { apiPage, errorText, post } from '@/lib/api';
import { relativeTime } from '@/lib/format';
import { DEFAULT_PASSWORD_SUFFIX, defaultPassword, LoginDetailsPanel, statusLabel, statusTone, suggestUsername, usernameProblem } from '@/components/client-bits';
import type { Client, LoginDetails, UserStatus } from '@/lib/types';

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
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [status, setStatus] = useState<'' | UserStatus>('');
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(params.get('add') === '1');

  useEffect(() => { const t = setTimeout(() => { setDebounced(search); setPage(1); }, 250); return () => clearTimeout(t); }, [search]);

  const q = useQuery({
    queryKey: ['clients', debounced, status, page],
    queryFn: () => apiPage<Client>('admin/clients', { search: debounced, status, page, pageSize: 20 }),
    placeholderData: (p) => p,
  });

  return (
    <>
      <PageHeader title="Clients" note="Everyone you coach. Only you can add clients." actions={<button className="btn btn-primary" onClick={() => setAdding(true)}>Add a client</button>} />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input className="input max-w-xs" type="search" placeholder="Search name, email or username" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search clients" />
        <div className="flex gap-1" role="group" aria-label="Filter by status">
          {FILTERS.map((f) => (
            <button key={f.id} aria-pressed={status === f.id} onClick={() => { setStatus(f.id); setPage(1); }}
              className={`btn btn-sm ${status === f.id ? 'btn-primary' : 'btn-quiet'}`}>{f.label}</button>
          ))}
        </div>
      </div>

      {q.isError ? <ErrorNote error={q.error} retry={() => q.refetch()} /> : (
        <div className="panel overflow-x-auto">
          {q.isLoading ? <LoadingRows /> : q.data && q.data.items.length === 0 ? (
            <Empty title={debounced || status ? 'No clients match' : 'No clients yet'} action={!debounced && !status ? <button className="btn btn-primary" onClick={() => setAdding(true)}>Add a client</button> : undefined}>
              {debounced || status ? 'Try a different search or filter.' : 'Add your first client and share their username and password with them.'}
            </Empty>
          ) : (
            <table className="ledger">
              <thead><tr><th>Name</th><th>Status</th><th>Phone</th><th>Last sign-in</th></tr></thead>
              <tbody>
                {q.data?.items.map((c) => (
                  <tr key={c.id} className="row-link" onClick={() => router.push(`/clients/${c.id}`)}>
                    <td>
                      <Link href={`/clients/${c.id}`} className="flex items-center gap-3" onClick={(e) => e.stopPropagation()}>
                        <Avatar name={c.fullName} />
                        <span><span className="block font-semibold leading-tight">{c.fullName}</span><span className="faint block text-[0.82rem]">{c.username ?? c.email}</span></span>
                      </Link>
                    </td>
                    <td><Chip tone={statusTone(c.status)}>{statusLabel(c.status)}</Chip></td>
                    <td className="muted">{c.phone ?? ''}</td>
                    <td className="muted whitespace-nowrap">{c.lastLoginAt ? relativeTime(c.lastLoginAt) : 'Never'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {q.data ? <Pager page={q.data.meta.page} totalPages={q.data.meta.totalPages} onPage={setPage} /> : null}
        </div>
      )}
      <AddClientSheet open={adding} onClose={() => { setAdding(false); if (params.get('add')) router.replace('/clients'); }} />
    </>
  );
}

export default function ClientsPage() {
  return <Suspense><ClientsInner /></Suspense>;
}
