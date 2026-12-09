'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { EmojiPicker } from '@/components/emoji-picker';
import { Avatar, Empty, ErrorNote, LoadingRows, PageHeader } from '@/components/ui';
import { errorText, get, post } from '@/lib/api';
import { relativeTime } from '@/lib/format';
import type { ChatMessage, ChatPage, Conversation } from '@/lib/types';

const MAX_CHARS = 2000;
const charCount = (s: string) => Array.from(s).length; // emojis count once

const dayLabel = (iso: string) => {
  const d = new Date(iso);
  const today = new Date();
  const y = new Date(today);
  y.setDate(today.getDate() - 1);
  const same = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  if (same(d, today)) return 'Today';
  if (same(d, y)) return 'Yesterday';
  return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
};
const timeLabel = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

function ConversationList({ selected, onSelect }: { selected: string | null; onSelect: (id: string) => void }) {
  const [q, setQ] = useState('');
  const list = useQuery({ queryKey: ['conversations'], queryFn: () => get<Conversation[]>('admin/messages'), refetchInterval: 10_000 });
  const items = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (list.data ?? []).filter((c) => !s || c.client.fullName.toLowerCase().includes(s) || (c.client.username ?? '').includes(s));
  }, [list.data, q]);

  return (
    <div className="flex min-h-0 flex-col">
      <div className="border-b border-rule p-3">
        <input className="input" type="search" placeholder="Search clients" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search clients" />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {list.isLoading ? <LoadingRows rows={5} /> : list.isError ? <div className="p-3"><ErrorNote error={list.error} retry={() => list.refetch()} /></div> : items.length === 0 ? (
          <Empty title={q ? 'No clients match' : 'No clients yet'}>{q ? 'Try another name.' : 'Add a client first, then you can message them here.'}</Empty>
        ) : (
          <ul>
            {items.map((c) => (
              <li key={c.client.id}>
                <button
                  type="button"
                  onClick={() => onSelect(c.client.id)}
                  aria-current={selected === c.client.id ? 'true' : undefined}
                  className={clsx(
                    'flex w-full items-center gap-3 border-b border-rule px-3 py-3 text-left',
                    selected === c.client.id ? 'bg-blue-tint' : 'hover:bg-paper',
                  )}
                >
                  <Avatar name={c.client.fullName} size={38} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className={clsx('truncate', c.unread > 0 ? 'font-bold' : 'font-semibold')}>{c.client.fullName}</span>
                      {c.lastMessage ? <span className="faint flex-none text-[0.75rem]">{relativeTime(c.lastMessage.createdAt)}</span> : null}
                    </span>
                    <span className="flex items-center justify-between gap-2">
                      <span className={clsx('truncate text-sm', c.unread > 0 ? 'text-ink' : 'muted')}>
                        {c.lastMessage ? `${c.lastMessage.fromCoach ? 'You: ' : ''}${c.lastMessage.body}` : <span className="faint">No messages yet</span>}
                      </span>
                      {c.unread > 0 ? (
                        <span className="flex h-5 min-w-5 flex-none items-center justify-center rounded-full bg-blue px-1.5 text-[0.72rem] font-bold text-white">{c.unread}</span>
                      ) : null}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function Bubble({ m, showRead }: { m: ChatMessage; showRead: boolean }) {
  const mine = m.fromCoach;
  return (
    <div className={clsx('flex', mine ? 'justify-end' : 'justify-start')}>
      <div className={clsx('max-w-[78%]', mine ? 'items-end' : 'items-start', 'flex flex-col')}>
        <div
          className={clsx(
            'whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-[0.96rem] leading-snug',
            mine ? 'rounded-br-md bg-blue text-white' : 'rounded-bl-md border border-rule bg-surface',
          )}
        >
          {m.body}
        </div>
        <span className="faint mt-0.5 px-1 text-[0.72rem]">
          {timeLabel(m.createdAt)}
          {mine && showRead ? (m.readAt ? ', seen' : ', sent') : ''}
        </span>
      </div>
    </div>
  );
}

function Thread({ clientId, onBack }: { clientId: string; onBack: () => void }) {
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const [older, setOlder] = useState<ChatMessage[]>([]);
  const [hasMoreOlder, setHasMoreOlder] = useState<boolean | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { setOlder([]); setHasMoreOlder(null); setText(''); setError(null); }, [clientId]);

  const conv = useQuery({ queryKey: ['conversations'], queryFn: () => get<Conversation[]>('admin/messages') });
  const client = conv.data?.find((c) => c.client.id === clientId)?.client;
  const thread = useQuery({
    queryKey: ['thread', clientId],
    queryFn: () => get<ChatPage>(`admin/messages/${clientId}`),
    refetchInterval: 5_000,
  });

  const messages = useMemo(() => {
    const seen = new Set<string>();
    return [...older, ...(thread.data?.messages ?? [])].filter((m) => (seen.has(m.id) ? false : (seen.add(m.id), true)));
  }, [older, thread.data]);
  const canLoadOlder = hasMoreOlder ?? thread.data?.hasMore ?? false;
  const lastId = messages[messages.length - 1]?.id;

  // Mark the client's messages read whenever new ones arrive while open.
  const unreadFromClient = messages.some((m) => !m.fromCoach && !m.readAt);
  useEffect(() => {
    if (!unreadFromClient) return;
    post(`admin/messages/${clientId}/read`).then(() => {
      qc.invalidateQueries({ queryKey: ['conversations'] });
      qc.invalidateQueries({ queryKey: ['messages-unread'] });
    }).catch(() => undefined);
  }, [clientId, unreadFromClient, lastId, qc]);

  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [lastId]);

  const send = useMutation({
    mutationFn: (body: string) => post<ChatMessage>(`admin/messages/${clientId}`, { body }),
    onSuccess: () => {
      setText('');
      qc.invalidateQueries({ queryKey: ['thread', clientId] });
      qc.invalidateQueries({ queryKey: ['conversations'] });
      field.current?.focus();
    },
    onError: (e) => setError(errorText(e)),
  });

  const submit = () => {
    const body = text.trim();
    if (!body || send.isPending) return;
    if (charCount(body) > MAX_CHARS) { setError(`Messages can be up to ${MAX_CHARS} characters.`); return; }
    setError(null);
    send.mutate(body);
  };

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); }
  };

  const insertEmoji = (emoji: string) => {
    const el = field.current;
    if (!el) { setText((t) => t + emoji); return; }
    const start = el.selectionStart ?? text.length;
    const stop = el.selectionEnd ?? text.length;
    const next = text.slice(0, start) + emoji + text.slice(stop);
    setText(next);
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(start + emoji.length, start + emoji.length); });
  };

  const loadOlder = async () => {
    const first = messages[0];
    if (!first) return;
    setLoadingOlder(true);
    try {
      const page = await get<ChatPage>(`admin/messages/${clientId}`, { before: first.createdAt });
      setOlder((o) => [...page.messages, ...o]);
      setHasMoreOlder(page.hasMore);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoadingOlder(false);
    }
  };

  const active = client?.status === 'ACTIVE';
  const lastMine = [...messages].reverse().find((m) => m.fromCoach)?.id;
  const left = charCount(text);

  return (
    <div className="flex min-h-0 flex-col">
      <div className="flex items-center gap-3 border-b border-rule px-3 py-2.5">
        <button type="button" className="btn btn-text -ml-1 lg:hidden" onClick={onBack}>Back</button>
        {client ? <Avatar name={client.fullName} size={34} /> : null}
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{client?.fullName ?? ''}</p>
          {client && !active ? <p className="text-[0.78rem] text-red">Can't receive messages until their account is active</p> : null}
        </div>
        <Link href={`/clients/${clientId}`} className="btn btn-quiet btn-sm">Client page</Link>
      </div>

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto bg-paper px-3 py-4 sm:px-5" aria-live="polite">
        {thread.isLoading ? <LoadingRows rows={4} /> : thread.isError ? <ErrorNote error={thread.error} retry={() => thread.refetch()} /> : (
          <>
            {canLoadOlder ? (
              <div className="text-center"><button type="button" className="btn btn-quiet btn-sm" disabled={loadingOlder} onClick={loadOlder}>{loadingOlder ? 'Loading…' : 'Load earlier messages'}</button></div>
            ) : null}
            {messages.length === 0 ? (
              <p className="muted py-10 text-center text-sm">No messages yet. Say hello 👋</p>
            ) : messages.map((m, i) => (
              <div key={m.id}>
                {i === 0 || dayLabel(messages[i - 1].createdAt) !== dayLabel(m.createdAt) ? (
                  <p className="faint my-3 text-center text-[0.75rem] font-semibold">{dayLabel(m.createdAt)}</p>
                ) : null}
                <Bubble m={m} showRead={m.id === lastMine} />
              </div>
            ))}
          </>
        )}
        <div ref={end} />
      </div>

      <form className="border-t border-rule bg-surface p-3" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        {error ? <p role="alert" className="mb-2 text-sm text-red">{error}</p> : null}
        <div className="flex items-end gap-2">
          <EmojiPicker onPick={insertEmoji} disabled={!active || send.isPending} />
          <textarea
            ref={field}
            className="input max-h-40 min-h-10 flex-1 resize-none"
            rows={Math.min(5, Math.max(1, text.split('\n').length))}
            placeholder={active ? 'Write a message' : 'This client cannot receive messages'}
            value={text}
            disabled={!active || send.isPending}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKey}
            aria-label="Message"
          />
          <button className="btn btn-primary h-10" disabled={!active || send.isPending || !text.trim() || left > MAX_CHARS}>
            {send.isPending ? 'Sending…' : 'Send'}
          </button>
        </div>
        <p className="faint mt-1 text-[0.72rem]">
          Enter to send, Shift+Enter for a new line.{left > MAX_CHARS - 200 ? ` ${MAX_CHARS - left} characters left.` : ''}
        </p>
      </form>
    </div>
  );
}

function Inner() {
  const router = useRouter();
  const sp = useSearchParams();
  const selected = sp.get('client');
  const select = (id: string | null) => router.replace(id ? `/messages?client=${id}` : '/messages', { scroll: false });

  return (
    <>
      <PageHeader title="Messages" note="Private conversations with each client. Clients can only message you, never each other." />
      <div className="panel grid h-[calc(100dvh-13rem)] min-h-[22rem] overflow-hidden lg:grid-cols-[20rem_1fr]">
        <div className={clsx('min-h-0 border-rule lg:flex lg:flex-col lg:border-r', selected ? 'hidden lg:flex' : 'flex flex-col')}>
          <ConversationList selected={selected} onSelect={select} />
        </div>
        <div className={clsx('min-h-0', selected ? 'flex flex-col' : 'hidden lg:flex lg:flex-col')}>
          {selected ? (
            <Thread clientId={selected} onBack={() => select(null)} />
          ) : (
            <div className="flex flex-1 items-center justify-center p-6"><p className="muted text-center">Choose a client to see your conversation.</p></div>
          )}
        </div>
      </div>
    </>
  );
}

export default function MessagesPage() {
  return <Suspense><Inner /></Suspense>;
}
