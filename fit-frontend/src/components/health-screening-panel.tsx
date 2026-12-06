'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useToast } from './toast';
import { Chip, ErrorNote, Field, LoadingRows } from './ui';
import { get, post } from '@/lib/api';
import { fmtDayYear, relativeTime } from '@/lib/format';
import type { CoachClientScreeningsResponse, ScreeningStatus } from '@/lib/types';

const STATUS_META: Record<ScreeningStatus, { label: string; tone: 'green' | 'yellow' | 'red' | 'blue' | 'grey' }> = {
  PENDING: { label: 'Pending', tone: 'grey' },
  NEEDS_FOLLOW_UP: { label: 'Needs Follow-up', tone: 'yellow' },
  AWAITING_MEDICAL_CLEARANCE: { label: 'Awaiting Medical Clearance', tone: 'blue' },
  CLEARED: { label: 'Cleared', tone: 'green' },
  DECLINED: { label: 'Declined', tone: 'red' },
};

const Q_LABELS: { key: keyof Pick<NonNullable<CoachClientScreeningsResponse['latestSubmission']>, 'q1HeartProblems' | 'q2ChestPain' | 'q3DizzinessFainting' | 'q4JointMuscleBack' | 'q5HealthCondition' | 'q6Medication' | 'q7RecentSurgeryInjury'>; label: string }[] = [
  { key: 'q1HeartProblems', label: 'Heart problems' },
  { key: 'q2ChestPain', label: 'Chest pain during exercise' },
  { key: 'q3DizzinessFainting', label: 'Dizziness or fainting' },
  { key: 'q4JointMuscleBack', label: 'Joint, muscle, or back problems' },
  { key: 'q5HealthCondition', label: 'Health condition affecting exercise' },
  { key: 'q6Medication', label: 'Medication affecting exercise' },
  { key: 'q7RecentSurgeryInjury', label: 'Recent surgery or injury' },
];

export function HealthScreeningPanel({ clientId }: { clientId: string }) {
  const qc = useQueryClient();
  const toast = useToast();

  const q = useQuery({
    queryKey: ['admin-health-screening', clientId],
    queryFn: () => get<CoachClientScreeningsResponse>(`admin/clients/${clientId}/health-screenings`),
  });

  const latest = q.data?.latestSubmission ?? null;
  const [status, setStatus] = useState<Exclude<ScreeningStatus, 'PENDING'>>('CLEARED');
  const [coachReviewNotes, setCoachReviewNotes] = useState('');
  const [medicalClearanceRequired, setMedicalClearanceRequired] = useState(false);
  const [medicalClearanceReceived, setMedicalClearanceReceived] = useState(false);
  const [medicalClearanceNotes, setMedicalClearanceNotes] = useState('');
  const [medicalClearanceDate, setMedicalClearanceDate] = useState('');

  useEffect(() => {
    if (!latest) return;
    setStatus(latest.status === 'PENDING' ? 'CLEARED' : latest.status);
    setCoachReviewNotes(latest.coachReviewNotes ?? '');
    setMedicalClearanceRequired(latest.medicalClearanceRequired);
    setMedicalClearanceReceived(latest.medicalClearanceReceived);
    setMedicalClearanceNotes(latest.medicalClearanceNotes ?? '');
    setMedicalClearanceDate(latest.medicalClearanceDate ? latest.medicalClearanceDate.slice(0, 10) : '');
  }, [latest]);

  const reviewMut = useMutation({
    mutationFn: () =>
      post(`admin/health-screenings/${latest!.id}/review`, {
        status,
        ...(coachReviewNotes.trim() ? { coachReviewNotes: coachReviewNotes.trim() } : {}),
        medicalClearanceRequired,
        medicalClearanceReceived,
        ...(medicalClearanceNotes.trim() ? { medicalClearanceNotes: medicalClearanceNotes.trim() } : {}),
        ...(medicalClearanceDate ? { medicalClearanceDate } : {}),
      }),
    onSuccess: () => {
      toast.ok('Health screening review saved');
      qc.invalidateQueries({ queryKey: ['admin-health-screening', clientId] });
      qc.invalidateQueries({ queryKey: ['client-overview', clientId] });
    },
    onError: toast.error,
  });

  if (q.isLoading) {
    return (
      <section className="panel p-5">
        <h2 className="section-title mb-3">Health &amp; Fitness Check</h2>
        <LoadingRows rows={3} />
      </section>
    );
  }

  if (q.isError || !q.data) {
    return (
      <section className="panel p-5">
        <h2 className="section-title mb-3">Health &amp; Fitness Check</h2>
        <ErrorNote error={q.error} retry={() => q.refetch()} />
      </section>
    );
  }

  const meta = STATUS_META[q.data.currentStatus];

  return (
    <section className="panel space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="section-title">Health &amp; Fitness Check</h2>
          {latest ? (
            <p className="faint text-xs">
              Submitted {fmtDayYear(latest.submittedAt)} ({relativeTime(latest.submittedAt)}) · Form v{latest.formVersion}
            </p>
          ) : null}
        </div>
        <Chip tone={meta.tone}>{meta.label}</Chip>
      </div>

      {!latest ? (
        <p className="muted text-sm">
          This client has not completed their Health &amp; Fitness Check yet. They will be prompted automatically on their next login.
        </p>
      ) : (
        <>
          <div className="grid gap-2 sm:grid-cols-2">
            {Q_LABELS.map((item) => {
              const yes = latest[item.key];
              return (
                <div key={item.key} className="flex items-center justify-between gap-2 rounded-lg border border-rule bg-paper/60 px-3 py-2 text-xs">
                  <span className="font-medium text-ink-2">{item.label}</span>
                  <Chip tone={yes ? 'yellow' : 'green'}>{yes ? 'YES' : 'NO'}</Chip>
                </div>
              );
            })}
          </div>

          {latest.currentInjuriesDiscomfort || latest.additionalNotes ? (
            <div className="space-y-2 rounded-xl border border-rule bg-paper/60 p-3.5 text-sm">
              {latest.currentInjuriesDiscomfort ? (
                <div>
                  <p className="text-xs font-bold text-ink-3">Current injuries or discomfort</p>
                  <p className="mt-0.5 text-ink">{latest.currentInjuriesDiscomfort}</p>
                </div>
              ) : null}
              {latest.additionalNotes ? (
                <div>
                  <p className="text-xs font-bold text-ink-3">Additional notes</p>
                  <p className="mt-0.5 whitespace-pre-wrap text-ink">{latest.additionalNotes}</p>
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="flex flex-wrap gap-2 text-xs font-semibold text-ink-2">
            <span>Agreement: {latest.agreed ? 'Agreed ✓' : 'Declined'}</span>
            <span>·</span>
            <span>Honest answers: {latest.confirmHonestAnswers ? 'Yes' : 'No'}</span>
            <span>·</span>
            <span>Medical clearance required: {latest.medicalClearanceRequired ? 'Yes' : 'No'}</span>
            {latest.medicalClearanceReceived ? (
              <>
                <span>·</span>
                <span className="text-green">Clearance received ✓</span>
              </>
            ) : null}
          </div>

          <div className="space-y-3 border-t border-rule pt-4">
            <h3 className="text-sm font-bold text-ink">Coach Review &amp; Clearance</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Screening decision">
                <select
                  className="input"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as Exclude<ScreeningStatus, 'PENDING'>)}
                >
                  <option value="CLEARED">Cleared (unlock dashboard)</option>
                  <option value="NEEDS_FOLLOW_UP">Needs Follow-up</option>
                  <option value="AWAITING_MEDICAL_CLEARANCE">Awaiting Medical Clearance</option>
                  <option value="DECLINED">Declined</option>
                </select>
              </Field>
              <Field label="Medical clearance date" hint="Optional">
                <input
                  type="date"
                  className="input"
                  value={medicalClearanceDate}
                  onChange={(e) => setMedicalClearanceDate(e.target.value)}
                />
              </Field>
            </div>

            <div className="flex flex-wrap gap-5 text-xs font-semibold text-ink-2">
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={medicalClearanceRequired}
                  onChange={(e) => setMedicalClearanceRequired(e.target.checked)}
                />
                <span>Medical clearance required</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={medicalClearanceReceived}
                  onChange={(e) => setMedicalClearanceReceived(e.target.checked)}
                />
                <span>Medical clearance received</span>
              </label>
            </div>

            <Field label="Medical clearance notes" hint="Optional">
              <input
                type="text"
                className="input"
                maxLength={1000}
                value={medicalClearanceNotes}
                onChange={(e) => setMedicalClearanceNotes(e.target.value)}
                placeholder="e.g. Doctor clearance note received via email"
              />
            </Field>

            <Field label="Private coach review notes" hint="Private — never shown to the client">
              <textarea
                className="input"
                rows={2}
                maxLength={2000}
                value={coachReviewNotes}
                onChange={(e) => setCoachReviewNotes(e.target.value)}
                placeholder="Internal notes for your coaching records..."
              />
            </Field>

            <div className="flex justify-end">
              <button
                type="button"
                disabled={reviewMut.isPending}
                onClick={() => reviewMut.mutate()}
                className="btn btn-primary btn-sm"
              >
                {reviewMut.isPending ? 'Saving…' : 'Save Screening Review'}
              </button>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
