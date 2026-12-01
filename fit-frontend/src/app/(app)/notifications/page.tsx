'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/toast';
import { Chip, Empty, ErrorNote, LoadingRows, PageHeader, Plate } from '@/components/ui';
import { get, post } from '@/lib/api';
import { relativeTime } from '@/lib/format';
import type { ClientNotification, NotificationsResult } from '@/lib/types';

function routeForCoachLink(link: string | null): string | null {
  if (!link) return null;
  if (link.startsWith('client:')) {
    const parts = link.split(':');
    const clientId = parts[1];
    if (!clientId) return null;
    if (parts[2] === 'pain') return `/clients/${clientId}?tab=progress`;
    return `/clients/${clientId}`;
  }
  if (link.startsWith('review:')) return '/checkins';
  if (link === 'checkins') return '/checkins';
  return null;
}

export default function CoachNotificationsPage() {
  const qc = useQueryClient();
  const router = useRouter();
  const toast = useToast();

  const q = useQuery({
    queryKey: ['coach-notifications'],
    queryFn: () => get<NotificationsResult>('me/notifications', { limit: 50 }),
  });

  const markAll = useMutation({
    mutationFn: () => post('me/notifications/read-all'),
    onSuccess: () => {
      toast.ok('All notifications marked as read');
      qc.invalidateQueries({ queryKey: ['coach-notifications'] });
      qc.invalidateQueries({ queryKey: ['coach-notifications-unread'] });
    },
    onError: toast.error,
  });

  const markOne = useMutation({
    mutationFn: (id: string) => post(`me/notifications/${id}/read`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['coach-notifications'] });
      qc.invalidateQueries({ queryKey: ['coach-notifications-unread'] });
    },
  });

  function openNotif(n: ClientNotification) {
    if (!n.readAt) markOne.mutate(n.id);
    const dest = routeForCoachLink(n.link);
    if (dest) router.push(dest);
  }

  const items = q.data?.items ?? [];
  const unread = q.data?.unreadCount ?? 0;

  return (
    <>
      <PageHeader
        title="Notifications"
        note="Client workout completions, check-in submissions, pain alerts, and profile updates from the last 60 days."
        actions={
          unread > 0 ? (
            <button type="button" onClick={() => markAll.mutate()} disabled={markAll.isPending} className="btn btn-quiet">
              {markAll.isPending ? 'Marking…' : `Mark all read (${unread})`}
            </button>
          ) : null
        }
      />

      <div className="panel overflow-hidden">
        {q.isLoading ? (
          <LoadingRows rows={5} />
        ) : q.isError ? (
          <div className="p-4"><ErrorNote error={q.error} retry={() => q.refetch()} /></div>
        ) : items.length === 0 ? (
          <Empty title="No notifications yet">When clients log workouts, submit check-ins, or report discomfort, it appears here.</Empty>
        ) : (
          <ul className="divide-y divide-rule">
            {items.map((n) => {
              const isUnread = !n.readAt;
              return (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => openNotif(n)}
                    className={clsx(
                      'flex w-full items-start justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-paper',
                      isUnread && 'bg-blue-tint/40',
                    )}
                  >
                    <div className="flex items-start gap-3">
                      <Plate tone={isUnread ? 'blue' : 'none'} className="mt-0.5 !h-5" />
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className={clsx('text-sm text-ink', isUnread ? 'font-bold' : 'font-semibold')}>{n.title}</p>
                          {isUnread ? <Chip tone="blue">New</Chip> : null}
                        </div>
                        {n.body ? <p className="mt-1 text-sm text-ink-2">{n.body}</p> : null}
                        <p className="faint mt-1 text-xs font-medium">{relativeTime(n.createdAt)}</p>
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </>
  );
}
