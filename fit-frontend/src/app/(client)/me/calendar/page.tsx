'use client';

import { useRouter } from 'next/navigation';
import { ClientWorkoutCalendar } from '@/components/client-workout-calendar';
import { PageHeader } from '@/components/ui';
import { todayISO } from '@/lib/format';

export default function ClientCalendarPage() {
  const router = useRouter();
  const today = todayISO();

  return (
    <>
      <PageHeader
        title="Calendar"
        note="See your scheduled workout days, rest days, and completed sessions. Click any date to log or review it."
      />
      <ClientWorkoutCalendar
        selectedDate={today}
        onSelectDate={(iso) => router.push(`/me/workouts?date=${iso}`)}
      />
    </>
  );
}
