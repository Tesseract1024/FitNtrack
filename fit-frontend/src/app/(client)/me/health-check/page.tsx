'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useToast } from '@/components/toast';
import { Chip, ErrorNote, LoadingRows } from '@/components/ui';
import { errorText, get, post } from '@/lib/api';
import { useMe } from '@/lib/hooks';
import type { HealthScreeningStatusResponse } from '@/lib/types';

const HEALTH_QUESTIONS = [
  { key: 'q1HeartProblems', label: 'Do you have any heart problems?' },
  { key: 'q2ChestPain', label: 'Do you feel chest pain during exercise?' },
  { key: 'q3DizzinessFainting', label: 'Do you experience dizziness or fainting?' },
  { key: 'q4JointMuscleBack', label: 'Do you have any joint, muscle, or back problems?' },
  { key: 'q5HealthCondition', label: 'Do you have any health condition that affects exercise?' },
  { key: 'q6Medication', label: 'Do you take medication that affects exercise?' },
  { key: 'q7RecentSurgeryInjury', label: 'Have you had any recent surgery or injury?' },
] as const;

type QuestionKey = (typeof HEALTH_QUESTIONS)[number]['key'];

export default function HealthCheckPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const me = useMe();
  const isImpersonating = Boolean(me.data?.impersonatedBy);

  const statusQ = useQuery({
    queryKey: ['me-health-screening-status'],
    queryFn: () => get<HealthScreeningStatusResponse>('me/health-screening/status'),
  });

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [retake, setRetake] = useState(false);
  const [answers, setAnswers] = useState<Record<QuestionKey, boolean | null>>({
    q1HeartProblems: null,
    q2ChestPain: null,
    q3DizzinessFainting: null,
    q4JointMuscleBack: null,
    q5HealthCondition: null,
    q6Medication: null,
    q7RecentSurgeryInjury: null,
  });
  const [currentInjuriesDiscomfort, setCurrentInjuriesDiscomfort] = useState('');
  const [additionalNotes, setAdditionalNotes] = useState('');
  const [confirmHonestAnswers, setConfirmHonestAnswers] = useState(false);
  const [confirmInjuryRisk, setConfirmInjuryRisk] = useState(false);
  const [confirmInformCoach, setConfirmInformCoach] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (statusQ.data?.canAccessDashboard) {
      router.replace('/me');
    }
  }, [statusQ.data?.canAccessDashboard, router]);

  const submitMut = useMutation({
    mutationFn: (agreed: boolean) =>
      post<{ required: boolean; canAccessDashboard: boolean; status: string }>('me/health-screening', {
        q1HeartProblems: Boolean(answers.q1HeartProblems),
        q2ChestPain: Boolean(answers.q2ChestPain),
        q3DizzinessFainting: Boolean(answers.q3DizzinessFainting),
        q4JointMuscleBack: Boolean(answers.q4JointMuscleBack),
        q5HealthCondition: Boolean(answers.q5HealthCondition),
        q6Medication: Boolean(answers.q6Medication),
        q7RecentSurgeryInjury: Boolean(answers.q7RecentSurgeryInjury),
        ...(currentInjuriesDiscomfort.trim() ? { currentInjuriesDiscomfort: currentInjuriesDiscomfort.trim() } : {}),
        ...(additionalNotes.trim() ? { additionalNotes: additionalNotes.trim() } : {}),
        confirmHonestAnswers,
        confirmInjuryRisk,
        confirmInformCoach,
        agreed,
      }),
    onSuccess: async (res) => {
      setRetake(false);
      await qc.invalidateQueries({ queryKey: ['me-health-screening-status'] });
      if (res.canAccessDashboard) {
        toast.ok('Thank you! Your Health & Fitness Check is complete.');
        router.replace('/me');
      } else if (res.status === 'DECLINED') {
        toast.ok('Your response has been saved.');
      } else {
        toast.ok('Submitted! Your coach has been notified.');
      }
    },
    onError: (e) => setErr(errorText(e)),
  });

  if (statusQ.isLoading) {
    return (
      <div className="mx-auto max-w-2xl py-6">
        <div className="panel p-6"><LoadingRows rows={5} /></div>
      </div>
    );
  }

  if (statusQ.isError || !statusQ.data) {
    return (
      <div className="mx-auto max-w-2xl py-6">
        <ErrorNote error={statusQ.error} retry={() => statusQ.refetch()} />
      </div>
    );
  }

  const s = statusQ.data;

  // Show friendly status cards when already submitted and awaiting review / declined
  if (!retake && !s.canAccessDashboard && s.status !== 'PENDING') {
    return (
      <div className="mx-auto max-w-xl py-6">
        <div className="panel space-y-5 p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Chip tone={s.status === 'DECLINED' ? 'yellow' : 'blue'}>
              {s.status === 'DECLINED'
                ? 'Agreement Declined'
                : s.status === 'AWAITING_MEDICAL_CLEARANCE'
                  ? 'Awaiting Medical Clearance'
                  : 'Needs Follow-up'}
            </Chip>
            <span className="faint text-xs">Form v{s.formVersion}</span>
          </div>

          <h1 className="text-2xl font-bold text-ink">Health &amp; Fitness Check</h1>

          {s.status === 'DECLINED' ? (
            <p className="text-sm leading-relaxed text-ink-2">
              No problem. Please contact your coach if you&apos;d like to discuss this before continuing.
            </p>
          ) : s.status === 'AWAITING_MEDICAL_CLEARANCE' ? (
            <p className="text-sm leading-relaxed text-ink-2">
              Your coach has asked for medical clearance before starting your workouts. Once you&apos;ve spoken with your doctor and shared clearance with your coach, they will unlock your dashboard.
            </p>
          ) : (
            <p className="text-sm leading-relaxed text-ink-2">
              Thank you for sharing your health details. Because you answered YES to one or more questions, your coach will review your form and follow up with you before unlocking your workouts.
            </p>
          )}

          <div className="flex flex-wrap gap-3 border-t border-rule pt-4">
            <button
              type="button"
              onClick={() => statusQ.refetch()}
              disabled={statusQ.isFetching}
              className="btn btn-primary"
            >
              {statusQ.isFetching ? 'Checking…' : 'Check Status'}
            </button>
            {s.status === 'DECLINED' && !isImpersonating ? (
              <button
                type="button"
                onClick={() => {
                  setRetake(true);
                  setStep(1);
                }}
                className="btn btn-quiet"
              >
                Review &amp; Complete Form
              </button>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  const allSevenAnswered = HEALTH_QUESTIONS.every((q) => answers[q.key] !== null);
  const allChecked = confirmHonestAnswers && confirmInjuryRisk && confirmInformCoach;

  return (
    <div className="mx-auto max-w-2xl space-y-6 pb-10">
      {/* Header & Progress */}
      <div className="panel p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="chip chip-blue">Step {step} of 3</span>
          <span className="faint text-xs font-semibold">Takes 2–3 minutes</span>
        </div>
        <h1 className="mt-3 text-2xl font-bold text-ink sm:text-3xl">Health &amp; Fitness Check</h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-2">
          Before starting your fitness journey, we&apos;d like to know a little about your health. This helps your coach guide you better.
        </p>

        {/* Progress Bar */}
        <div className="mt-5 grid grid-cols-3 gap-2">
          {[
            { num: 1, label: 'Health Questions' },
            { num: 2, label: 'Exercise Safety' },
            { num: 3, label: 'Agreement' },
          ].map((item) => (
            <div key={item.num} className="space-y-1.5">
              <div
                className={clsx(
                  'h-1.5 rounded-full transition-colors',
                  step >= item.num ? 'bg-blue' : 'bg-surface-2',
                )}
              />
              <p className={clsx('text-[0.72rem] font-bold', step === item.num ? 'text-ink' : 'text-ink-3')}>
                {item.num}. {item.label}
              </p>
            </div>
          ))}
        </div>
      </div>

      {isImpersonating ? (
        <div className="rounded-xl border border-[#fde68a] bg-yellow-tint px-4 py-3 text-xs font-semibold text-yellow">
          You are viewing as this client. Only the client themselves can submit their Health &amp; Fitness Check consent.
        </div>
      ) : null}

      {/* Step 1: Health Questions + Optional Info */}
      {step === 1 ? (
        <div className="space-y-4">
          <div className="space-y-3">
            {HEALTH_QUESTIONS.map((q, idx) => {
              const val = answers[q.key];
              return (
                <div key={q.key} className="panel flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink">
                      <span className="mr-1.5 font-mono text-xs text-ink-3">{idx + 1}.</span>
                      {q.label}
                      <span className="ml-1.5 text-xs font-medium text-blue">*</span>
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-2" role="group" aria-label={q.label}>
                    <button
                      type="button"
                      aria-pressed={val === true}
                      onClick={() => setAnswers((a) => ({ ...a, [q.key]: true }))}
                      className={clsx(
                        'min-w-[4.5rem] rounded-xl border px-4 py-2 text-xs font-extrabold transition-colors',
                        val === true
                          ? 'border-ink bg-ink text-white'
                          : 'border-rule-strong bg-paper text-ink-2 hover:bg-surface',
                      )}
                    >
                      YES
                    </button>
                    <button
                      type="button"
                      aria-pressed={val === false}
                      onClick={() => setAnswers((a) => ({ ...a, [q.key]: false }))}
                      className={clsx(
                        'min-w-[4.5rem] rounded-xl border px-4 py-2 text-xs font-extrabold transition-colors',
                        val === false
                          ? 'border-green bg-green text-white'
                          : 'border-rule-strong bg-paper text-ink-2 hover:bg-surface',
                      )}
                    >
                      NO
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="panel space-y-4 p-5">
            <h2 className="text-base font-bold text-ink">Additional Information (Optional)</h2>
            <div>
              <label className="label mb-1.5 block" htmlFor="injuries-field">
                8. Do you have any current injuries or discomfort? <span className="faint font-normal">(optional)</span>
              </label>
              <input
                id="injuries-field"
                type="text"
                className="input"
                maxLength={1000}
                value={currentInjuriesDiscomfort}
                onChange={(e) => setCurrentInjuriesDiscomfort(e.target.value)}
                placeholder="e.g. mild knee soreness, tight lower back..."
              />
            </div>
            <div>
              <label className="label mb-1.5 block" htmlFor="notes-field">
                9. Is there anything else your coach should know? <span className="faint font-normal">(optional)</span>
              </label>
              <textarea
                id="notes-field"
                className="input"
                rows={3}
                maxLength={2000}
                value={additionalNotes}
                onChange={(e) => setAdditionalNotes(e.target.value)}
                placeholder="Share any helpful context for your coach..."
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <p className="faint text-xs">* Questions 1–7 are required</p>
            <button
              type="button"
              disabled={!allSevenAnswered}
              onClick={() => {
                setErr(null);
                setStep(2);
              }}
              className="btn btn-primary"
            >
              Continue →
            </button>
          </div>
        </div>
      ) : null}

      {/* Step 2: Exercise Safety & Coach's Role */}
      {step === 2 ? (
        <div className="space-y-4">
          <div className="panel space-y-3 p-6">
            <h2 className="text-lg font-bold text-ink">A Little Reminder</h2>
            <p className="text-sm text-ink-2">
              Exercise is great for your health, but injuries can sometimes happen.
            </p>
            <ul className="list-disc space-y-1.5 pl-5 text-sm text-ink-2">
              <li>Follow your coach&apos;s instructions.</li>
              <li>Listen to your body.</li>
              <li>Let your coach know if something doesn&apos;t feel right.</li>
              <li>Stop exercising if you experience unusual pain, dizziness, or chest discomfort.</li>
              <li>Seek medical advice when needed.</li>
            </ul>
          </div>

          <div className="panel space-y-3 p-6">
            <h2 className="text-lg font-bold text-ink">Your Coach&apos;s Role</h2>
            <p className="text-sm leading-relaxed text-ink-2">
              Your coach is here to guide you with workouts and fitness support.
            </p>
            <p className="text-sm leading-relaxed text-ink-2">
              Your coach is not a substitute for a doctor or medical professional. Exercise can sometimes cause injuries, and your coach cannot guarantee that every workout will be injury-free.
            </p>
            <p className="text-sm leading-relaxed text-ink-2">
              Please share your health concerns honestly and follow the exercise instructions provided.
            </p>
            <p className="text-sm leading-relaxed text-ink-2">
              Nothing in this agreement removes any legal responsibility that cannot lawfully be excluded.
            </p>
          </div>

          <div className="flex items-center justify-between gap-3">
            <button type="button" onClick={() => setStep(1)} className="btn btn-quiet">
              ← Back
            </button>
            <button type="button" onClick={() => setStep(3)} className="btn btn-primary">
              Continue →
            </button>
          </div>
        </div>
      ) : null}

      {/* Step 3: Client Agreement */}
      {step === 3 ? (
        <div className="space-y-4">
          <div className="panel space-y-4 p-6">
            <h2 className="text-lg font-bold text-ink">Before You Continue</h2>

            <div className="space-y-3">
              {[
                {
                  checked: confirmHonestAnswers,
                  set: setConfirmHonestAnswers,
                  label: 'I have answered all questions honestly.',
                },
                {
                  checked: confirmInjuryRisk,
                  set: setConfirmInjuryRisk,
                  label: 'I understand that exercise can sometimes cause injuries.',
                },
                {
                  checked: confirmInformCoach,
                  set: setConfirmInformCoach,
                  label: 'I will inform my coach about any health concerns or discomfort.',
                },
              ].map((item, i) => (
                <label
                  key={i}
                  className="flex cursor-pointer items-start gap-3 rounded-xl border border-rule bg-paper/70 p-3.5 hover:border-ink/25"
                >
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 accent-[#d64014]"
                    checked={item.checked}
                    onChange={(e) => item.set(e.target.checked)}
                  />
                  <span className="text-sm font-medium text-ink">{item.label}</span>
                </label>
              ))}
            </div>

            {err ? (
              <p role="alert" className="rounded-xl bg-red-tint px-3.5 py-2.5 text-sm font-medium text-red">
                {err}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-4">
              <button type="button" onClick={() => setStep(2)} className="btn btn-quiet">
                ← Back
              </button>
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  disabled={submitMut.isPending || isImpersonating}
                  onClick={() => {
                    setErr(null);
                    submitMut.mutate(false);
                  }}
                  className="btn btn-quiet"
                >
                  I Don&apos;t Agree
                </button>
                <button
                  type="button"
                  disabled={!allChecked || submitMut.isPending || isImpersonating}
                  onClick={() => {
                    setErr(null);
                    submitMut.mutate(true);
                  }}
                  className="btn btn-primary"
                >
                  {submitMut.isPending ? 'Submitting…' : 'I Agree and Continue'}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
