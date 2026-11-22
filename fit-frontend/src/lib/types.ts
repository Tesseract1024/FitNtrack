export type UserStatus = 'INVITED' | 'ACTIVE' | 'SUSPENDED';
export type Gender = string;
/** What a user signs in with: a custom name, their email or their mobile number */
export type UsernameType = 'CUSTOM' | 'EMAIL' | 'PHONE';

export interface SessionUser {
  id: string;
  email: string;
  username: string | null;
  usernameType: UsernameType;
  usingDefaultPassword: boolean;
  fullName: string;
  role: 'ADMIN' | 'CLIENT';
  timezone: string;
  avatarPath: string | null;
  impersonatedBy?: { id: string; fullName: string } | null;
}

export interface ClientProfile {
  dateOfBirth: string | null;
  gender: string | null;
  heightCm: number | null;
  startingWeightKg: number | null;
  goalWeightKg: number | null;
  goal: string | null;
  experienceLevel: string | null;
  injuriesNotes: string | null;
  emergencyContact: string | null;
  startedAt: string | null;
}

export interface Client {
  id: string;
  email: string;
  username: string | null;
  usernameType: UsernameType;
  /** Still signing in with the admin-issued username)(713)( */
  usingDefaultPassword: boolean;
  fullName: string;
  phone: string | null;
  avatarPath: string | null;
  timezone: string;
  status: UserStatus;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
  profile: ClientProfile | null;
}

/** Returned when a client is added or their password is reset. */
export interface LoginDetails {
  username: string;
  password: string;
}

export interface CoachNote {
  id: string;
  body: string;
  isPinned: boolean;
  createdAt: string;
  updatedAt: string;
  author?: { id: string; fullName: string };
}

export interface RosterRow {
  id: string;
  fullName: string;
  avatarPath: string | null;
  status: UserStatus;
  programName: string | null;
  lastLoginAt: string | null;
  lastActivityAt: string | null;
  checkedInToday: boolean;
  loggedToday: boolean;
  workoutsThisWeek: number;
  unreviewedCheckins: number;
  daysSinceActivity: number | null;
}

export interface Overview {
  date: string;
  clients: { active: number; invited: number; suspended: number; withoutProgram: number };
  today: { checkinsSubmitted: number; dailyLogs: number; workoutsCompleted: number; checkinsPending: number };
  week: { workoutsCompleted: number };
  reviewQueue: number;
  needsAttention: { id: string; fullName: string; lastActivityAt: string | null; daysSinceActivity: number | null }[];
  roster: RosterRow[];
}

export interface ActivityEvent {
  type: 'workout_completed' | 'checkin_submitted' | 'daily_log' | 'photo_uploaded' | 'login';
  at: string;
  client: { id: string; fullName: string };
  entityId: string | null;
  summary: string;
}

export interface ClientOverview {
  client: Client;
  program: { assignmentId: string; programId: string; name: string; startDate: string; endDate: string | null; trainingWeekdays: number[] } | null;
  last30Days: {
    workouts: { scheduled: number; completed: number; skipped: number; adherencePct: number | null };
    checkins: { dailySubmitted: number; compliancePct: number };
    dailyLogs: number;
    avgSteps: number | null;
    avgSleepHours: number | null;
  };
  streakDays: number;
  weight: { startingKg: number | null; currentKg: number | null; goalKg: number | null; changeKg: number | null };
  unreviewedCheckins: number;
  photoCount: number;
  latestMeasurement: Measurement | null;
  recentSessions: { id: string; title: string; scheduledDate: string; status: string; durationSec: number | null; rating: number | null; _count: { sets: number } }[];
  pinnedNotes: CoachNote[];
}

export const MUSCLE_GROUPS = [
  'CHEST', 'BACK', 'SHOULDERS', 'BICEPS', 'TRICEPS', 'FOREARMS', 'CORE', 'QUADS', 'HAMSTRINGS',
  'GLUTES', 'CALVES', 'FULL_BODY', 'CARDIO', 'MOBILITY', 'OTHER',
] as const;
export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];

export interface Exercise {
  id: string;
  name: string;
  description: string | null;
  instructions: string | null;
  muscleGroup: MuscleGroup;
  secondaryMuscles: string[];
  equipment: string | null;
  videoUrl: string | null;
  youtubeVideoId: string | null;
  thumbnailUrl: string | null;
  embedUrl?: string | null;
  tags: string[];
  archivedAt: string | null;
}

export interface DayExercise {
  id?: string;
  exerciseId: string;
  sortOrder: number;
  supersetGroup: string | null;
  targetSets: number;
  targetReps: string;
  targetWeightKg: number | null;
  targetRpe: number | null;
  restSeconds: number | null;
  tempo: string | null;
  notes: string | null;
  exercise: { id: string; name: string; muscleGroup: MuscleGroup; equipment: string | null; thumbnailUrl: string | null; youtubeVideoId: string | null; archivedAt: string | null };
}

export interface ProgramDay {
  id: string;
  dayNumber: number;
  name: string;
  notes: string | null;
  isRestDay: boolean;
  exercises: DayExercise[];
}

export interface ProgramSummary {
  id: string;
  name: string;
  description: string | null;
  goal: string | null;
  durationWeeks: number | null;
  kind: 'TEMPLATE' | 'CLIENT_PLAN';
  version: number;
  sourceVersion: number | null;
  locallyEditedAt: string | null;
  archivedAt: string | null;
  updatedAt: string;
  client: { id: string; fullName: string } | null;
  sourceTemplate: { id: string; name: string; version: number } | null;
  _count: { assignments: number; days: number; snapshots: number };
}

export interface ProgramDetail extends Omit<ProgramSummary, '_count'> {
  days: ProgramDay[];
  _count: { assignments: number };
}

export interface Assignment {
  id: string;
  status: 'ACTIVE' | 'COMPLETED' | 'CANCELLED';
  startDate: string;
  endDate: string | null;
  trainingWeekdays: number[];
  notes: string | null;
  program: { id: string; name: string; kind: string; goal: string | null; durationWeeks: number | null; sourceTemplateId: string | null; sourceVersion: number | null; locallyEditedAt: string | null; _count: { days: number } };
  client: { id: string; fullName: string; email: string };
}

export interface UsageRow {
  assignmentId: string;
  status: string;
  startDate: string;
  client: { id: string; fullName: string };
  plan: { id: string; name: string; locallyEditedAt: string | null };
  sourceVersion: number | null;
  isBehind: boolean;
  contentDiffers: boolean;
  pendingChanges: string;
}

export interface ProgramDiff {
  hasChanges: boolean;
  summary: string;
  addedDays: { dayNumber: number; name: string; exerciseCount: number }[];
  removedDays: { dayNumber: number; name: string }[];
  changedDays: {
    dayNumber: number;
    name: string;
    renamedFrom?: string;
    becameRestDay?: boolean;
    becameTrainingDay?: boolean;
    addedExercises: { sortOrder: number; exerciseName: string }[];
    removedExercises: { sortOrder: number; exerciseName: string }[];
    replacedExercises: { sortOrder: number; from: string; to: string }[];
    changedExercises: { sortOrder: number; exerciseName: string; changes: { field: string; from: string | number | null; to: string | number | null }[] }[];
  }[];
}

export interface PushRow { clientId: string; fullName: string; planId: string; summary: string }
export interface PushResult {
  templateId: string;
  templateVersion: number;
  updated: PushRow[];
  unchanged: PushRow[];
  blocked: (PushRow & { reason: string })[];
}

export const QUESTION_TYPES = ['NUMBER', 'SCALE', 'BOOLEAN', 'TEXT', 'SINGLE_CHOICE', 'PHOTO'] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

export interface CheckinQuestion {
  id: string;
  label: string;
  helpText: string | null;
  type: QuestionType;
  options: string[];
  unit: string | null;
  isRequired: boolean;
  isMetric: boolean;
  sortOrder: number;
}

export interface CheckinTemplate {
  id: string;
  name: string;
  description: string | null;
  frequency: 'DAILY' | 'WEEKLY';
  dueWeekday: number | null;
  isDefault: boolean;
  isActive: boolean;
  questions: CheckinQuestion[];
  _count: { assignments: number; submissions: number };
}

export interface Submission {
  id: string;
  forDate: string;
  submittedAt: string;
  clientNotes: string | null;
  reviewedAt: string | null;
  coachReply: string | null;
  template: { id: string; name: string; frequency: string };
  client: { id: string; fullName: string; avatarPath: string | null };
  reviewedBy: { id: string; fullName: string } | null;
  answers: {
    id: string;
    questionId: string;
    valueNumber: number | null;
    valueText: string | null;
    valueBool: boolean | null;
    valuePath: string | null;
    question: { id: string; label: string; type: QuestionType; unit: string | null; sortOrder: number; isMetric: boolean };
  }[];
  photoUrls?: Record<string, string>;
}

export interface DailyLog {
  id: string;
  logDate: string;
  weightKg: number | null;
  steps: number | null;
  sleepHours: number | null;
  waterLiters: number | null;
  energyLevel: number | null;
  moodLevel: number | null;
  sorenessLevel: number | null;
  activeMinutes: number | null;
  notes: string | null;
}

export interface Measurement {
  id: string;
  measuredAt: string;
  weightKg: number | null;
  bodyFatPct: number | null;
  neckCm: number | null;
  shouldersCm: number | null;
  chestCm: number | null;
  waistCm: number | null;
  hipsCm: number | null;
  leftArmCm: number | null;
  rightArmCm: number | null;
  leftThighCm: number | null;
  rightThighCm: number | null;
  leftCalfCm: number | null;
  rightCalfCm: number | null;
  notes: string | null;
}

export interface Photo { id: string; takenAt: string; pose: string; notes: string | null; url: string | null }

export interface WeightTrend { points: { date: string; weightKg: number }[] }
export interface MetricSeries { questionId: string; label: string; unit: string | null; points: { date: string; value: number }[] }

export interface ScheduleEntry {
  date: string;
  isTrainingDay: boolean;
  programDay: { id: string; dayNumber: number; name: string; isRestDay: boolean; exerciseCount: number } | null;
  session: { id: string; status: string; completedAt: string | null } | null;
}

export interface SessionRow {
  id: string;
  title: string;
  scheduledDate: string;
  status: 'IN_PROGRESS' | 'COMPLETED' | 'SKIPPED';
  durationSec: number | null;
  rating: number | null;
  notes: string | null;
  sets: { id: string; exerciseId: string; setNumber: number; reps: number | null; weightKg: number | null; rpe: number | null; isWarmup: boolean; completed: boolean; exercise: { id: string; name: string } }[];
}

export interface ChatMessage {
  id: string;
  body: string;
  createdAt: string;
  /** True when a coach wrote it. */
  fromCoach: boolean;
  sender: { id: string; fullName: string };
  /** When the other side read it. */
  readAt: string | null;
}

export interface ChatPage {
  messages: ChatMessage[]; // oldest first
  hasMore: boolean;
}

export interface Conversation {
  client: { id: string; fullName: string; status: UserStatus; username: string | null };
  lastMessage: { body: string; createdAt: string; fromCoach: boolean } | null;
  unread: number;
}
