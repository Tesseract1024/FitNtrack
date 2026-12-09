'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { EmojiPicker } from '@/components/emoji-picker';
import { Empty, ErrorNote, LoadingRows, PageHeader } from '@/components/ui';
import { errorText, get, post } from '@/lib/api';
import { useMe } from '@/lib/hooks';
import type { ChatMessage, ChatPage } from '@/lib/types';

const MAX_CHARS = 2000;
const charCount = (s: string) => Array.from(s).length;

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

export default function ClientMessagesPage() {
  const qc = useQueryClient();
  const me = useMe();
  const canUseClientMessages = Boolean(me.data && (me.data.role === 'CLIENT' || me.data.impersonatedBy));
  const [older, setOlder] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [sendError, setSendError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const lastCount = useRef(0);

  const thread = useQuery({
    queryKey: ['me-messages'],
    queryFn: () => get<ChatPage>('me/messages', { limit: 50 }),
    refetchInterval: 5_000,
    enabled: canUseClientMessages,
  });

  const markRead = useMutation({
    mutationFn: () => post('me/messages/read'),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['me-messages-unread'] }),
  });

  const loadOlder = useMutation({
    mutationFn: (before: string) => get<ChatPage>('me/messages', { before, limit: 50 }),
    onSuccess: (p) => {
      setOlder((prev) => {
        const seen = new Set(prev.map((m) => m.id));
        return [...p.messages.filter((m) => !seen.has(m.id)), ...prev];
      });
    },
  });

  const allMessages = useMemo(() => {
    const latest = thread.data?.messages ?? [];
    const seen = new Set(latest.map((m) => m.id));
    return [...older.filter((m) => !seen.has(m.id)), ...latest];
  }, [older, thread.data]);

  const newestId = allMessages.at(-1)?.id;
  const newestFromCoach = allMessages.at(-1)?.fromCoach;
  useEffect(() => {
    if (newestId && newestFromCoach) markRead.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newestId, newestFromCoach]);

  useEffect(() => {
    if (allMessages.length > lastCount.current) {
      endRef.current?.scrollIntoView({ behavior: lastCount.current ? 'smooth' : 'auto' });
    }
    lastCount.current = allMessages.length;
  }, [allMessages.length]);

  const send = useMutation({
    mutationFn: (body: string) => post<ChatMessage>('me/messages', { body }),
    onMutate: () => setSendError(null),
    onSuccess: () => {
      setDraft('');
      qc.invalidateQueries({ queryKey: ['me-messages'] });
      requestAnimationFrame(() => inputRef.current?.focus());
    },
    onError: (e) => setSendError(errorText(e)),
  });

  function submit() {
    const body = draft.trim();
    if (!body || send.isPending || charCount(body) > MAX_CHARS) return;
    send.mutate(body);
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  }

  function insertEmoji(emoji: string) {
    const el = inputRef.current;
    if (!el) { setDraft((d) => d + emoji); return; }
    const start = el.selectionStart ?? draft.length;
    const end = el.selectionEnd ?? draft.length;
    const next = draft.slice(0, start) + emoji + draft.slice(end);
    setDraft(next);
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + emoji.length;
      el.setSelectionRange(pos, pos);
    });
  }

  const hasMore = loadOlder.data ? loadOlder.data.hasMore : (thread.data?.hasMore ?? false);
  const count = charCount(draft);
  const tooLong = count > MAX_CHARS;

  if (me.data?.role === 'ADMIN' && !me.data.impersonatedBy) {
    return (
      <>
        <PageHeader title="Messages" note="Client-to-coach messaging is only available for client accounts." />
        <div className="panel">
          <Empty
            title="You are signed in as the coach"
            action={<Link href="/messages" className="btn btn-primary">Open Coach Messages</Link>}
          >
            Use Coach Portal Messages to chat with your clients.
          </Empty>
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader title="Messages" note="Direct private conversation with your coach." />

      <div className="panel flex h-[min(70dvh,46rem)] min-h-[20rem] flex-col overflow-hidden">
        <div className="flex items-center justify-between border-b border-rule bg-paper/60 px-5 py-3.5">
          <div>
            <p className="font-bold text-ink">Your Coach</p>
            <p className="text-xs font-medium text-ink-3">Private 1-on-1 coaching thread</p>
          </div>
          <span className="chip chip-green">Private</span>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
          {thread.isLoading ? (
            <LoadingRows rows={6} />
          ) : thread.isError ? (
            <ErrorNote error={thread.error} retry={() => thread.refetch()} />
          ) : (
            <>
              {hasMore && allMessages[0] ? (
                <div className="text-center">
                  <button
                    type="button"
                    disabled={loadOlder.isPending}
                    onClick={() => loadOlder.mutate(allMessages[0].createdAt)}
                    className="btn btn-quiet btn-sm"
                  >
                    {loadOlder.isPending ? 'Loading…' : 'Load earlier messages'}
                  </button>
                </div>
              ) : null}

              {allMessages.length === 0 ? (
                <Empty title="No messages yet">Send a message below to check in with your coach.</Empty>
              ) : (
                allMessages.map((m, i) => {
                  const prev = i > 0 ? allMessages[i - 1] : null;
                  const showDay = !prev || new Date(prev.createdAt).toDateString() !== new Date(m.createdAt).toDateString();
                  const mine = !m.fromCoach;
                  return (
                    <div key={m.id}>
                      {showDay ? (
                        <div className="my-3 text-center">
                          <span className="rounded-full bg-paper px-3 py-0.5 text-xs font-semibold text-ink-3">{dayLabel(m.createdAt)}</span>
                        </div>
                      ) : null}
                      <div className={clsx('flex', mine ? 'justify-end' : 'justify-start')}>
                        <div className={clsx('flex max-w-[78%] flex-col', mine ? 'items-end' : 'items-start')}>
                          <div
                            className={clsx(
                              'whitespace-pre-wrap break-words rounded-2xl px-4 py-2.5 text-[0.94rem] leading-snug',
                              mine ? 'rounded-br-md bg-blue text-white' : 'rounded-bl-md border border-rule bg-paper text-ink',
                            )}
                          >
                            {m.body}
                          </div>
                          <span className="faint mt-1 px-1 text-[0.72rem]">
                            {m.fromCoach ? `${m.sender.fullName} · ` : ''}
                            {timeLabel(m.createdAt)}
                            {mine && i === allMessages.length - 1 ? (m.readAt ? ' · seen' : ' · sent') : ''}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={endRef} />
            </>
          )}
        </div>

        <div className="border-t border-rule bg-surface p-3.5">
          {sendError ? <p role="alert" className="mb-2 text-xs font-semibold text-red">{sendError}</p> : null}
          <div className="flex items-end gap-2">
            <EmojiPicker onPick={insertEmoji} />
            <textarea
              ref={inputRef}
              rows={2}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder="Write a message to your coach… (Enter to send)"
              className="input min-h-[2.75rem] flex-1 resize-none py-2"
            />
            <button
              type="button"
              onClick={submit}
              disabled={!draft.trim() || send.isPending || tooLong}
              className="btn btn-primary"
            >
              {send.isPending ? 'Sending…' : 'Send'}
            </button>
          </div>
          {count > 1800 ? (
            <p className={clsx('mt-1 text-right text-xs font-semibold', tooLong ? 'text-red' : 'text-ink-3')}>
              {count} / {MAX_CHARS}
            </p>
          ) : null}
        </div>
      </div>
    </>
  );
}
