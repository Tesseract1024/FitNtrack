export type DayState = 'done' | 'extra' | 'skipped' | 'missed' | 'today' | 'rest';

export interface DayLog {
  weightKg: number | null;
  steps: number | null;
  sleepHours: number | null;
  waterLiters: number | null;
  energy: number | null;
  mood: number | null;
  soreness: number | null;
  activeMinutes: number | null;
}

export interface TrackerDay {
  date: string;
  planned: string | null;
  state: DayState;
  session: { id: string; status: 'COMPLETED' | 'SKIPPED' | 'IN_PROGRESS'; title: string; durationSec: number | null; rating: number | null; sets: number; volumeKg: number } | null;
  log: DayLog | null;
  checkin: { id: string; reviewed: boolean } | null;
}

export interface Metrics {
  planned: number;
  completed: number;
  extra: number;
  skipped: number;
  missed: number;
  adherencePct: number | null;
  trainingMinutes: number;
  volumeKg: number;
  sets: number;
  avgRating: number | null;
  avgSleepHours: number | null;
  avgSteps: number | null;
  avgWaterLiters: number | null;
  avgEnergy: number | null;
  avgMood: number | null;
  avgSoreness: number | null;
  loggedDays: number;
  checkins: number;
  activeDays: number;
}

export interface Tracker {
  range: { days: 7 | 30 | 90; from: string; to: string; previousFrom: string };
  client: {
    id: string;
    fullName: string;
    email: string;
    phone: string | null;
    username: string | null;
    status: 'ACTIVE' | 'INVITED' | 'SUSPENDED';
    timezone: string;
    lastLoginAt: string | null;
    memberSince: string;
    age: number | null;
    gender: string | null;
    heightCm: number | null;
    goal: string | null;
    experienceLevel: string | null;
    injuriesNotes: string | null;
  };
  program: { name: string; startDate: string; endDate: string | null; week: number; trainingWeekdays: number[]; endsInDays: number | null } | null;
  upcoming: { date: string; title: string }[];
  flags: { tone: 'red' | 'yellow' | 'green'; text: string }[];
  metrics: Metrics;
  previous: Metrics;
  streak: { current: number; best: number };
  lastActivityAt: string | null;
  daysSinceActivity: number | null;
  days: TrackerDay[];
  weight: { startingKg: number | null; currentKg: number | null; goalKg: number | null; targetDate?: string | null; goalProgressPct: number | null; remainingKg?: number | null; changeInRangeKg: number | null; points: { date: string; value: number }[] };
  weekly: { weekStart: string; volumeKg: number; sessions: number; minutes: number }[];
  muscleSets: { group: string; sets: number }[];
  lifts: { exerciseId: string; name: string; muscleGroup: string; sets: number; best: { weightKg: number; reps: number; e1rm: number; date: string }; previousE1rm: number | null; isPersonalBest: boolean }[];
  body: { key: string; label: string; first: number; firstDate: string; latest: number; latestDate: string; change: number }[];
  checkins: { unreviewed: number; recent: { id: string; template: string; forDate: string; submittedAt: string; reviewed: boolean; coachReply: string | null }[] };
  messages: { unread: number; last: { body: string; createdAt: string; fromCoach: boolean } | null };
  photos: { count: number; lastTakenAt: string | null };
  pinnedNotes: { id: string; body: string; updatedAt: string }[];
}
