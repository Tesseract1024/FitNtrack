'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState, type FormEvent } from 'react';
import { useToast } from '@/components/toast';
import { Chip, Empty, ErrorNote, Field, LoadingRows, PageHeader, Pager, Sheet, Tabs } from '@/components/ui';
import { apiPage, errorText, get, post } from '@/lib/api';
import { PHOTO_ACCEPT, uploadClientPhoto } from '@/lib/exercise-files';
import { fmtDay, ordinal, relativeTime } from '@/lib/format';
import type { CheckinQuestion, CheckinTemplate, DueCheckin, Submission } from '@/lib/types';

type TabId = 'due' | 'history';
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;

function CheckinFormSheet({
  target,
  onClose,
}: {
  target: { template: CheckinTemplate; forDate: string; submission: Submission | null } | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const open = !!target;

  const [values, setValues] = useState<Record<string, unknown>>({});
  const [notes, setNotes] = useState('');
  const [uploadingQ, setUploadingQ] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!target) return;
    const next: Record<string, unknown> = {};
    if (target.submission) {
      for (const a of target.submission.answers) {
        if (a.valueNumber != null) next[a.questionId] = a.valueNumber;
        else if (a.valueBool != null) next[a.questionId] = a.valueBool;
        else if (a.valueText != null) next[a.questionId] = a.valueText;
        else if (a.valuePath != null) next[a.questionId] = a.valuePath;
      }
    }
    setValues(next);
    setNotes(target.submission?.clientNotes ?? '');
    setErr(null);
  }, [target]);

  const submitMut = useMutation({
    mutationFn: () => {
      if (!target) throw new Error('No form selected');
      const answers: {
        questionId: string;
        valueNumber?: number;
        valueText?: string;
        valueBool?: boolean;
        valuePath?: string;
      }[] = [];

      for (const q of target.template.questions) {
        const v = values[q.id];
        if (v === undefined || v === null || v === '') {
          if (q.isRequired) throw new Error(`Please answer: ${q.label}`);
          continue;
        }
        if (q.type === 'NUMBER' || q.type === 'SCALE') {
          const num = Number(v);
          if (!Number.isFinite(num)) throw new Error(`Enter a valid number for: ${q.label}`);
          answers.push({ questionId: q.id, valueNumber: num });
        } else if (q.type === 'BOOLEAN') {
          answers.push({ questionId: q.id, valueBool: Boolean(v) });
        } else if (q.type === 'PHOTO') {
          answers.push({ questionId: q.id, valuePath: String(v) });
        } else {
          answers.push({ questionId: q.id, valueText: String(v) });
        }
      }

      return post<Submission>('me/checkins', {
        templateId: target.template.id,
        forDate: target.forDate.slice(0, 10),
        answers,
        ...(notes.trim() ? { clientNotes: notes.trim() } : {}),
      });
    },
    onSuccess: () => {
      toast.ok('Check-in submitted');
      qc.invalidateQueries({ queryKey: ['me-checkins-due'] });
      qc.invalidateQueries({ queryKey: ['me-checkins-history'] });
      qc.invalidateQueries({ queryKey: ['me-metrics'] });
      onClose();
    },
    onError: (e) => setErr(errorText(e)),
  });

  async function handlePhoto(q: CheckinQuestion, file?: File) {
    if (!file) return;
    setUploadingQ(q.id);
    setErr(null);
    try {
      const up = await uploadClientPhoto(file, 'checkin');
      setValues((v) => ({ ...v, [q.id]: up.storagePath }));
      toast.ok('Photo uploaded');
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setUploadingQ(null);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErr(null);
    submitMut.mutate();
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      wide
      title={target ? `${target.template.name} · ${fmtDay(target.forDate)}` : 'Check-in'}
      footer={
        <>
          <button type="button" className="btn btn-quiet" onClick={onClose}>Cancel</button>
          <button type="submit" form="checkin-form" className="btn btn-primary" disabled={submitMut.isPending || !!uploadingQ}>
            {submitMut.isPending ? 'Submitting…' : target?.submission ? 'Update Check-in' : 'Submit Check-in'}
          </button>
        </>
      }
    >
      {target ? (
        <form id="checkin-form" onSubmit={handleSubmit} className="space-y-5">
          {target.template.description ? <p className="text-sm text-ink-2">{target.template.description}</p> : null}

          {target.template.questions.map((q) => {
            const val = values[q.id];
            return (
              <div key={q.id} className="rounded-[var(--radius-control)] border border-rule bg-paper/60 p-4">
                <label className="block">
                  <span className="text-sm font-bold text-ink">
                    {q.label}
                    {q.unit ? <span className="faint ml-1 font-normal">({q.unit})</span> : null}
                    {q.isRequired ? <span className="ml-1 text-red">*</span> : null}
                  </span>
                  {q.helpText ? <span className="faint mt-0.5 block text-xs">{q.helpText}</span> : null}
                </label>

                <div className="mt-2.5">
                  {q.type === 'NUMBER' ? (
                    <input
                      className="input max-w-[14rem]"
                      inputMode="decimal"
                      value={val != null ? String(val) : ''}
                      onChange={(e) => setValues((v) => ({ ...v, [q.id]: e.target.value }))}
                      placeholder={q.unit ? `Value in ${q.unit}` : 'Enter number'}
                    />
                  ) : q.type === 'SCALE' ? (
                    <div className="grid grid-cols-5 gap-1.5">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setValues((v) => ({ ...v, [q.id]: n }))}
                          className={clsx(
                            'rounded-[var(--radius-control)] border py-2 text-xs font-bold',
                            Number(val) === n ? 'border-blue bg-blue text-white' : 'border-rule-strong bg-surface text-ink-2 hover:bg-paper',
                          )}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  ) : q.type === 'BOOLEAN' ? (
                    <div className="flex gap-2">
                      {([
                        [true, 'Yes'],
                        [false, 'No'],
                      ] as const).map(([b, label]) => (
                        <button
                          key={label}
                          type="button"
                          onClick={() => setValues((v) => ({ ...v, [q.id]: b }))}
                          className={clsx(
                            'btn btn-sm min-w-[5rem]',
                            val === b ? 'btn-primary' : 'btn-quiet',
                          )}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  ) : q.type === 'SINGLE_CHOICE' ? (
                    <div className="flex flex-wrap gap-2">
                      {q.options.map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setValues((v) => ({ ...v, [q.id]: opt }))}
                          className={clsx(
                            'btn btn-sm',
                            val === opt ? 'btn-primary' : 'btn-quiet',
                          )}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  ) : q.type === 'PHOTO' ? (
                    <div className="flex flex-wrap items-center gap-3">
                      <label className="btn btn-quiet btn-sm cursor-pointer">
                        {uploadingQ === q.id ? 'Uploading…' : val ? 'Replace Photo' : 'Upload Photo'}
                        <input
                          type="file"
                          accept={PHOTO_ACCEPT}
                          className="sr-only"
                          disabled={!!uploadingQ}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            void handlePhoto(q, f);
                          }}
                        />
                      </label>
                      {val ? <Chip tone="green">Photo attached ✓</Chip> : <span className="faint text-xs">JPG, PNG, WebP up to 5 MB</span>}
                    </div>
                  ) : (
                    <textarea
                      className="input"
                      value={val != null ? String(val) : ''}
                      onChange={(e) => setValues((v) => ({ ...v, [q.id]: e.target.value }))}
                      placeholder="Write your answer…"
                      maxLength={4000}
                    />
                  )}
                </div>
              </div>
            );
          })}

          <Field label="Notes for your coach (optional)">
            <textarea
              className="input"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Anything else your coach should know?"
              maxLength={2000}
            />
          </Field>

          {err ? <p role="alert" className="text-sm font-medium text-red">{err}</p> : null}
        </form>
      ) : null}
    </Sheet>
  );
}

function SubmissionDetailSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const q = useQuery({
    queryKey: ['me-checkin-detail', id],
    queryFn: () => get<Submission>(`me/checkins/${id}`),
    enabled: !!id,
  });
  const s = q.data;

  return (
    <Sheet open={!!id} onClose={onClose} wide title={s ? `${s.template.name} · ${fmtDay(s.forDate)}` : 'Check-in details'}>
      {q.isLoading ? (
        <LoadingRows rows={4} />
      ) : q.isError ? (
        <ErrorNote error={q.error} retry={() => q.refetch()} />
      ) : s ? (
        <div className="space-y-5">
          {s.coachReply ? (
            <div className="rounded-[var(--radius-control)] border border-[#a7f3d0] bg-green-tint p-4">
              <p className="text-xs font-bold uppercase tracking-wider text-[#065f46]">
                Coach Reply {s.reviewedBy ? `· ${s.reviewedBy.fullName}` : ''}
              </p>
              <p className="mt-1 whitespace-pre-wrap text-sm font-medium text-ink">{s.coachReply}</p>
            </div>
          ) : (
            <Chip tone={s.reviewedAt ? 'green' : 'yellow'}>
              {s.reviewedAt ? 'Reviewed by coach' : 'Waiting for coach review'}
            </Chip>
          )}

          <dl className="divide-y divide-rule rounded-[var(--radius-control)] border border-rule">
            {s.answers.map((a) => {
              const photoUrl = a.valuePath && s.photoUrls ? s.photoUrls[a.valuePath] : null;
              return (
                <div key={a.id} className="p-3.5">
                  <dt className="text-xs font-bold text-ink-2">{a.question.label}</dt>
                  <dd className="mt-1 text-sm font-semibold text-ink">
                    {photoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={photoUrl} alt={a.question.label} className="mt-1 max-h-72 rounded-[var(--radius-control)] border border-rule object-contain" />
                    ) : a.valueBool != null ? (
                      a.valueBool ? 'Yes' : 'No'
                    ) : a.valueNumber != null ? (
                      `${a.valueNumber}${a.question.unit ? ` ${a.question.unit}` : ''}${a.question.type === 'SCALE' ? ' / 5' : ''}`
                    ) : (
                      a.valueText || '—'
                    )}
                  </dd>
                </div>
              );
            })}
          </dl>

          {s.clientNotes ? (
            <div className="rounded-[var(--radius-control)] bg-paper p-3.5">
              <p className="text-xs font-bold text-ink-3">Your notes</p>
              <p className="mt-1 text-sm text-ink">{s.clientNotes}</p>
            </div>
          ) : null}
        </div>
      ) : null}
    </Sheet>
  );
}

function CheckinsInner() {
  const sp = useSearchParams();
  const [tab, setTab] = useState<TabId>('due');
  const [page, setPage] = useState(1);
  const [activeForm, setActiveForm] = useState<{ template: CheckinTemplate; forDate: string; submission: Submission | null } | null>(null);
  const [viewId, setViewId] = useState<string | null>(null);

  const dueQ = useQuery({ queryKey: ['me-checkins-due'], queryFn: () => get<DueCheckin[]>('me/checkins/due') });
  const historyQ = useQuery({
    queryKey: ['me-checkins-history', page],
    queryFn: () => apiPage<Submission>('me/checkins', { page, pageSize: 15 }),
    placeholderData: (p) => p,
  });

  useEffect(() => {
    const tid = sp.get('template');
    if (tid && dueQ.data && !activeForm) {
      const found = dueQ.data.find((d) => d.template.id === tid);
      if (found) setActiveForm(found);
    }
  }, [sp, dueQ.data, activeForm]);

  const pendingCount = (dueQ.data ?? []).filter((d) => !d.submission).length;

  return (
    <>
      <PageHeader title="Check-ins" note="Submit your weekly and monthly check-in forms and read feedback from your coach." />

      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { id: 'due', label: 'Current Check-ins', count: pendingCount || undefined },
          { id: 'history', label: 'Past Submissions' },
        ]}
      />

      {tab === 'due' ? (
        dueQ.isLoading ? (
          <div className="panel"><LoadingRows rows={3} /></div>
        ) : dueQ.isError ? (
          <ErrorNote error={dueQ.error} retry={() => dueQ.refetch()} />
        ) : (dueQ.data ?? []).length === 0 ? (
          <div className="panel"><Empty title="No check-ins scheduled right now">When your coach assigns weekly or monthly check-in forms, they appear here.</Empty></div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {(dueQ.data ?? []).map((item) => {
              const isWeekly = item.template.frequency === 'WEEKLY';
              const weekdayLabel =
                item.template.dueWeekday && item.template.dueWeekday >= 1 && item.template.dueWeekday <= 7
                  ? WEEKDAYS[item.template.dueWeekday - 1]
                  : null;
              return (
              <div key={item.template.id} className="panel flex flex-col justify-between p-5">
                <div>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <Chip tone={isWeekly ? 'green' : 'blue'}>
                      {isWeekly
                        ? weekdayLabel
                          ? `Weekly · Due ${weekdayLabel}`
                          : 'Weekly'
                        : item.template.dueDayOfMonth
                          ? `Monthly · Due ${ordinal(item.template.dueDayOfMonth)}`
                          : 'Monthly'}
                    </Chip>
                    {item.submission ? (
                      <Chip tone="green">Submitted ✓</Chip>
                    ) : (
                      <Chip tone="yellow">{isWeekly ? 'Due this week' : 'Due this month'}</Chip>
                    )}
                  </div>
                  <h2 className="text-lg font-bold text-ink">{item.template.name}</h2>
                  {item.template.description ? <p className="mt-1 text-sm text-ink-2">{item.template.description}</p> : null}
                  <p className="mt-2 text-xs font-medium text-ink-3">
                    For {fmtDay(item.forDate)} · {item.template.questions.length} questions
                  </p>
                </div>

                <div className="mt-5 flex items-center gap-2 border-t border-rule pt-4">
                  <button
                    type="button"
                    onClick={() => setActiveForm(item)}
                    className={clsx('btn btn-sm flex-1', item.submission ? 'btn-quiet' : 'btn-primary')}
                  >
                    {item.submission ? 'Edit Submission' : 'Fill Check-in →'}
                  </button>
                  {item.submission ? (
                    <button type="button" onClick={() => setViewId(item.submission!.id)} className="btn btn-quiet btn-sm">
                      View
                    </button>
                  ) : null}
                </div>
              </div>
              );
            })}
          </div>
        )
      ) : (
        <div className="panel overflow-x-auto">
          {historyQ.isLoading ? (
            <LoadingRows />
          ) : historyQ.isError ? (
            <div className="p-4"><ErrorNote error={historyQ.error} retry={() => historyQ.refetch()} /></div>
          ) : historyQ.data && historyQ.data.items.length === 0 ? (
            <Empty title="No past check-ins yet">Your submitted check-ins and coach replies will appear here.</Empty>
          ) : (
            <table className="ledger">
              <thead>
                <tr>
                  <th>Form</th>
                  <th>For date</th>
                  <th>Submitted</th>
                  <th>Coach feedback</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {historyQ.data?.items.map((s) => (
                  <tr key={s.id} className="row-link" onClick={() => setViewId(s.id)}>
                    <td className="font-semibold text-ink">{s.template.name}</td>
                    <td className="whitespace-nowrap">{fmtDay(s.forDate)}</td>
                    <td className="muted whitespace-nowrap">{relativeTime(s.submittedAt)}</td>
                    <td className="max-w-xs truncate text-sm text-ink-2">{s.coachReply || <span className="faint">—</span>}</td>
                    <td>{s.reviewedAt ? <Chip tone="green">Reviewed</Chip> : <Chip tone="yellow">Pending</Chip>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {historyQ.data ? <Pager page={historyQ.data.meta.page} totalPages={historyQ.data.meta.totalPages} onPage={setPage} /> : null}
        </div>
      )}

      <CheckinFormSheet target={activeForm} onClose={() => setActiveForm(null)} />
      <SubmissionDetailSheet id={viewId} onClose={() => setViewId(null)} />
    </>
  );
}

export default function ClientCheckinsPage() {
  return (
    <Suspense fallback={<div className="panel"><LoadingRows /></div>}>
      <CheckinsInner />
    </Suspense>
  );
}
