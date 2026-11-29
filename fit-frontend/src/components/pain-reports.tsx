'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { useEffect, useState } from 'react';
import { useToast } from '@/components/toast';
import { Chip, Field, Sheet } from '@/components/ui';
import { post } from '@/lib/api';
import { fmtDayYear } from '@/lib/format';
import type { PainReport, PainTiming } from '@/lib/types';

const BODY_AREAS = [
  'Shoulder',
  'Lower back',
  'Knee',
  'Neck / Upper back',
  'Elbow / Wrist',
  'Hip / Groin',
  'Ankle / Foot',
  'Chest / Ribs',
];

const TIMINGS: { value: PainTiming; label: string }[] = [
  { value: 'DURING_WORKOUT', label: 'During workout' },
  { value: 'AFTER_WORKOUT', label: 'After workout' },
  { value: 'GENERAL', label: 'General / outside gym' },
];

export function PainReportSheet({
  open,
  onClose,
  sessionId,
  defaultExercise,
  exerciseOptions,
}: {
  open: boolean;
  onClose: () => void;
  sessionId?: string | null;
  defaultExercise?: { id: string; name: string } | null;
  exerciseOptions?: { id: string; name: string }[];
}) {
  const qc = useQueryClient();
  const toast = useToast();

  const [bodyArea, setBodyArea] = useState('');
  const [severity, setSeverity] = useState(5);
  const [timing, setTiming] = useState<PainTiming>('DURING_WORKOUT');
  const [exerciseId, setExerciseId] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!open) return;
    setBodyArea('');
    setSeverity(5);
    setTiming(sessionId ? 'DURING_WORKOUT' : 'GENERAL');
    setExerciseId(defaultExercise?.id ?? '');
    setNotes('');
  }, [open, sessionId, defaultExercise?.id]);

  const submit = useMutation({
    mutationFn: () =>
      post<PainReport>('me/pain-reports', {
        bodyArea: bodyArea.trim(),
        severity,
        timing,
        ...(sessionId ? { sessionId } : {}),
        ...(exerciseId ? { exerciseId } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      }),
    onSuccess: () => {
      toast.ok('Discomfort report sent to your coach');
      qc.invalidateQueries({ queryKey: ['me-pain-reports'] });
      onClose();
    },
    onError: toast.error,
  });

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Report Pain or Discomfort"
      footer={
        <>
          <button type="button" className="btn btn-quiet" onClick={onClose}>Cancel</button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!bodyArea.trim() || submit.isPending}
            onClick={() => submit.mutate()}
          >
            {submit.isPending ? 'Sending…' : 'Submit Report'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Affected body area">
          <div className="mb-2 flex flex-wrap gap-1.5">
            {BODY_AREAS.map((area) => (
              <button
                key={area}
                type="button"
                onClick={() => setBodyArea(area)}
                className={clsx(
                  'rounded-[var(--radius-control)] border px-2.5 py-1 text-xs font-semibold',
                  bodyArea === area ? 'border-blue bg-blue text-white' : 'border-rule-strong bg-surface text-ink-2 hover:bg-paper',
                )}
              >
                {area}
              </button>
            ))}
          </div>
          <input
            className="input"
            placeholder="Or type exact area, e.g. Left shoulder"
            value={bodyArea}
            onChange={(e) => setBodyArea(e.target.value)}
            maxLength={80}
          />
        </Field>

        <div>
          <span className="label mb-1.5 block">Severity ({severity}/10)</span>
          <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-10">
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setSeverity(n)}
                className={clsx(
                  'rounded-[var(--radius-control)] border py-1.5 text-xs font-bold',
                  severity === n
                    ? n >= 7
                      ? 'border-red bg-red text-white'
                      : 'border-blue bg-blue text-white'
                    : 'border-rule-strong bg-surface text-ink-2 hover:bg-paper',
                )}
              >
                {n}
              </button>
            ))}
          </div>
          <p className="faint mt-1 text-[0.72rem]">1–3 mild discomfort · 4–6 moderate · 7–10 sharp or limiting pain</p>
        </div>

        <Field label="When did it happen?">
          <div className="flex flex-wrap gap-2">
            {TIMINGS.map((t) => (
              <button
                key={t.value}
                type="button"
                onClick={() => setTiming(t.value)}
                className={clsx('btn btn-sm', timing === t.value ? 'btn-primary' : 'btn-quiet')}
              >
                {t.label}
              </button>
            ))}
          </div>
        </Field>

        {defaultExercise ? (
          <Field label="Exercise">
            <input className="input bg-paper" value={defaultExercise.name} readOnly />
          </Field>
        ) : exerciseOptions && exerciseOptions.length > 0 ? (
          <Field label="Exercise (optional)">
            <select className="input" value={exerciseId} onChange={(e) => setExerciseId(e.target.value)}>
              <option value="">Not tied to a specific exercise</option>
              {exerciseOptions.map((ex) => (
                <option key={ex.id} value={ex.id}>{ex.name}</option>
              ))}
            </select>
          </Field>
        ) : null}

        <Field label="Notes (optional)" hint="Describe what triggered it, e.g. pinch at lockout or knee soreness on deep squat.">
          <textarea
            className="input"
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={1500}
            placeholder="Movement, rep range, sharp vs dull, fatigue…"
          />
        </Field>
      </div>
    </Sheet>
  );
}

export function PainReportBadge({ report }: { report: PainReport }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="font-bold text-ink">{report.bodyArea}</span>
      <Chip tone={report.severity >= 7 ? 'red' : report.severity >= 4 ? 'yellow' : 'grey'}>
        Severity {report.severity}/10
      </Chip>
      <Chip tone={report.status === 'ACTIVE' ? 'red' : 'green'}>
        {report.status === 'ACTIVE' ? 'Active' : 'Resolved'}
      </Chip>
      <span className="faint text-xs">{fmtDayYear(report.reportedDate)}</span>
    </div>
  );
}
