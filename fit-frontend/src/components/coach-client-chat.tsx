'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { EmojiPicker } from '@/components/emoji-picker';
import { ErrorNote, LoadingRows } from '@/components/ui';
import { errorText, get, post } from '@/lib/api';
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
  return d.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric',
  });
};

const timeLabel = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

function Bubble({ m, showRead }: { m: ChatMessage; showRead: boolean }) {
  const mine = m.fromCoach;
  return (
    <div className={clsx('flex', mine ? 'justify-end' : 'justify-start')}>
      <div className={clsx('max-w-[78%]', mine ? 'items-end' : 'items-start', 'flex flex-col')}>
        <div
          className={clsx(
            'whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-[0.95rem] leading-snug',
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

export function CoachClientChat({
  clientId,
  clientName,
  canSend,
}: {
  clientId: string;
  clientName: string;
  canSend: boolean;
}) {
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const [older, setOlder] = useState<ChatMessage[]>([]);
  const [hasMoreOlder, setHasMoreOlder] = useState<boolean | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setOlder([]);
    setHasMoreOlder(null);
    setText('');
    setError(null);
  }, [clientId]);

  const thread = useQuery({
    queryKey: ['thread', clientId],
    queryFn: () => get<ChatPage>(`admin/messages/${clientId}`),
    refetchInterval: canSend ? 5_000 : false,
  });

  const messages = useMemo(() => {
    const seen = new Set<string>();
    return [...older, ...(thread.data?.messages ?? [])].filter((m) =>
      seen.has(m.id) ? false : (seen.add(m.id), true),
    );
  }, [older, thread.data]);

  const canLoadOlder = hasMoreOlder ?? thread.data?.hasMore ?? false;
  const lastId = messages[messages.length - 1]?.id;

  const unreadFromClient = messages.some((m) => !m.fromCoach && !m.readAt);
  useEffect(() => {
    if (!unreadFromClient || !canSend) return;
    post(`admin/messages/${clientId}/read`)
      .then(() => {
        qc.invalidateQueries({ queryKey: ['conversations'] });
        qc.invalidateQueries({ queryKey: ['messages-unread'] });
        qc.invalidateQueries({ queryKey: ['tracker', clientId] });
      })
      .catch(() => undefined);
  }, [clientId, unreadFromClient, lastId, qc, canSend]);

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [lastId]);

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
    if (!body || send.isPending || !canSend) return;
    if (charCount(body) > MAX_CHARS) {
      setError(`Messages can be up to ${MAX_CHARS} characters.`);
      return;
    }
    setError(null);
    send.mutate(body);
  };

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  };

  const insertEmoji = (emoji: string) => {
    const el = field.current;
    if (!el) {
      setText((t) => t + emoji);
      return;
    }
    const start = el.selectionStart ?? text.length;
    const stop = el.selectionEnd ?? text.length;
    const next = text.slice(0, start) + emoji + text.slice(stop);
    setText(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + emoji.length, start + emoji.length);
    });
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

  const lastMine = [...messages].reverse().find((m) => m.fromCoach)?.id;
  const left = charCount(text);

  return (
    <div className="panel flex h-[34rem] flex-col overflow-hidden">
      <div className="flex items-center justify-between border-b border-rule px-4 py-3">
        <div>
          <h2 className="section-title">Conversation with {clientName}</h2>
          {!canSend ? <p className="text-xs text-red">Read-only history (account is not active)</p> : null}
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto bg-paper px-4 py-4" aria-live="polite">
        {thread.isLoading ? (
          <LoadingRows rows={4} />
        ) : thread.isError ? (
          <ErrorNote error={thread.error} retry={() => thread.refetch()} />
        ) : (
          <>
            {canLoadOlder ? (
              <div className="text-center">
                <button type="button" className="btn btn-quiet btn-sm" disabled={loadingOlder} onClick={loadOlder}>
                  {loadingOlder ? 'Loading…' : 'Load earlier messages'}
                </button>
              </div>
            ) : null}
            {messages.length === 0 ? (
              <p className="muted py-10 text-center text-sm">No messages yet.</p>
            ) : (
              messages.map((m, i) => (
                <div key={m.id}>
                  {i === 0 || dayLabel(messages[i - 1].createdAt) !== dayLabel(m.createdAt) ? (
                    <p className="faint my-3 text-center text-[0.75rem] font-semibold">{dayLabel(m.createdAt)}</p>
                  ) : null}
                  <Bubble m={m} showRead={m.id === lastMine} />
                </div>
              ))
            )}
          </>
        )}
        <div ref={end} />
      </div>

      {canSend ? (
        <form
          className="border-t border-rule bg-surface p-3"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          {error ? <p role="alert" className="mb-2 text-sm text-red">{error}</p> : null}
          <div className="flex items-end gap-2">
            <EmojiPicker onPick={insertEmoji} disabled={send.isPending} />
            <textarea
              ref={field}
              className="input max-h-36 min-h-10 flex-1 resize-none"
              rows={Math.min(4, Math.max(1, text.split('\n').length))}
              placeholder={`Message ${clientName.split(' ')[0]}…`}
              value={text}
              disabled={send.isPending}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={onKey}
              aria-label="Message"
            />
            <button className="btn btn-primary h-10" disabled={send.isPending || !text.trim() || left > MAX_CHARS}>
              {send.isPending ? 'Sending…' : 'Send'}
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
