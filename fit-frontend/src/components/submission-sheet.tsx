'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useToast } from './toast';
import { Chip, ErrorNote, LoadingRows, Sheet } from './ui';
import { get, post } from '@/lib/api';
import { fmtDayYear, fmtTime } from '@/lib/format';
import type { Submission } from '@/lib/types';

function answerText(a: Submission['answers'][number], photoUrls?: Record<string, string>) {
  const { question: q } = a;
  if (q.type === 'BOOLEAN') return a.valueBool === null ? '' : a.valueBool ? 'Yes' : 'No';
  if (q.type === 'PHOTO') {
    const url = a.valuePath ? photoUrls?.[a.valuePath] : undefined;
    return url ? <a href={url} target="_blank" rel="noreferrer" className="block"><img src={url} alt={q.label} className="mt-1 max-h-56 rounded-[var(--radius-control)] border border-rule" /></a> : 'Photo unavailable';
  }
  if (a.valueNumber !== null) return `${a.valueNumber}${q.unit ? ' ' + q.unit : ''}${q.type === 'SCALE' ? ' out of 5' : ''}`;
  return a.valueText ?? '';
}

export function SubmissionSheet({ id, onClose, readOnly = false }: { id: string | null; onClose: () => void; readOnly?: boolean }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [reply, setReply] = useState('');
  const q = useQuery({ queryKey: ['submission', id], queryFn: () => get<Submission>(`admin/checkins/submissions/${id}`), enabled: !!id });
  const s = q.data;
  useEffect(() => { setReply(s?.coachReply ?? ''); }, [s?.id, s?.coachReply]);

  const review = useMutation({
    mutationFn: () => post(`admin/checkins/submissions/${id}/review`, reply.trim() ? { coachReply: reply.trim() } : {}),
    onSuccess: () => {
      toast.ok(s?.reviewedAt ? 'Reply updated' : 'Marked as reviewed');
      for (const k of ['submissions', 'submission', 'overview', 'client-overview']) qc.invalidateQueries({ queryKey: [k] });
      onClose();
    },
    onError: toast.error,
  });

  return (
    <Sheet open={!!id} onClose={onClose} wide title={s ? `${s.client.fullName}, ${s.template.name}` : 'Check-in'}
      footer={s ? (
        <>
          <button className="btn btn-quiet" onClick={onClose}>Close</button>
          {!readOnly ? (
            <button className="btn btn-primary" disabled={review.isPending} onClick={() => review.mutate()}>
              {s.reviewedAt ? 'Update reply' : reply.trim() ? 'Send reply and mark reviewed' : 'Mark as reviewed'}
            </button>
          ) : null}
        </>
      ) : undefined}>
      {q.isLoading ? <LoadingRows /> : q.isError ? <ErrorNote error={q.error} /> : s ? (
        <div className="space-y-6">
          <p className="muted flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <span>For {fmtDayYear(s.forDate)}</span><span>Submitted {fmtDayYear(s.submittedAt)} at {fmtTime(s.submittedAt)}</span>
            {s.reviewedAt ? <Chip tone="green">Reviewed by {s.reviewedBy?.fullName ?? 'you'}</Chip> : <Chip tone="yellow">Not reviewed</Chip>}
          </p>
          <dl className="divide-y divide-rule border-y border-rule">
            {s.answers.map((a) => (
              <div key={a.id} className="grid gap-1 py-3 sm:grid-cols-[14rem_1fr] sm:gap-4">
                <dt className="muted text-sm">{a.question.label}</dt>
                <dd className="font-semibold">{answerText(a, s.photoUrls) || <span className="faint font-normal">No answer</span>}</dd>
              </div>
            ))}
          </dl>
          {s.clientNotes ? <div><p className="label mb-1">Client&apos;s note</p><p className="whitespace-pre-wrap">{s.clientNotes}</p></div> : null}
          {readOnly ? (
            s.coachReply ? <div><p className="label mb-1">Coach reply</p><p className="whitespace-pre-wrap">{s.coachReply}</p></div> : null
          ) : (
            <div>
              <label className="label mb-1 block" htmlFor="reply">Your reply to the client</label>
              <textarea id="reply" className="input" value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Optional. The client sees this in the app." maxLength={2000} />
            </div>
          )}
        </div>
      ) : null}
    </Sheet>
  );
}
