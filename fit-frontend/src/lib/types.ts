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
  targetDate: string | null;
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
  /** Still signing in with the admin-issued username#713 */
  usingDefaultPassword: boolean;
  fullName: string;
  phone: string | null;
  avatarPath: string | null;
  timezone: string;
  status: UserStatus;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
  profile: ClientProfile | null;
}

/** Returned when a client is added or their password is reset. */
export interface LoginDetails {
  username: string;
  password: string;
}

export interface RestoreClientResult extends Client {
  login: LoginDetails | null;
  restored: true;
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
  checkedInThisPeriod: boolean;
  pendingCheckins: number;
  loggedToday: boolean;
  workoutsThisWeek: number;
  unreviewedCheckins: number;
  daysSinceActivity: number | null;
}

export interface Overview {
  date: string;
  clients: { active: number; invited: number; suspended: number; withoutProgram: number };
  today: { checkinsSubmitted: number; dailyLogs: number; workoutsCompleted: number; checkinsPending: number };
  checkins: { submittedThisPeriod: number; pendingThisPeriod: number; totalClientsWithForms: number; submittedToday: number };
  week: { workoutsCompleted: number };
  reviewQueue: number;
  needsAttention: { id: string; fullName: string; lastActivityAt: string | null; daysSinceActivity: number | null }[];
  painAlerts?: { id: string; clientId: string; clientName: string; bodyArea: string; severity: number; exerciseName: string | null; reportedDate: string }[];
  plateauAlerts?: { clientId: string; fullName: string; kind: 'weight' | 'strength' | 'pain'; reason: string }[];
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
    checkins: { submitted: number; expected: number; monthlySubmitted: number; compliancePct: number };
    dailyLogs: number;
    avgSteps: number | null;
    avgSleepHours: number | null;
  };
  streakDays: number;
  weight: { startingKg: number | null; currentKg: number | null; goalKg: number | null; targetDate?: string | null; changeKg: number | null; remainingKg?: number | null; goalProgressPct?: number | null };
  unreviewedCheckins: number;
  activePainReports?: number;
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
  /** Workout guide file (PDF / Excel / CSV), if one is attached. */
  attachment: ExerciseFile | null;
}

export interface ExerciseFile {
  name: string;
  mimeType: string;
  sizeBytes: number | null;
  kind: 'pdf' | 'spreadsheet';
}

export interface ExerciseFileLink extends ExerciseFile {
  url: string;
  expiresInSeconds: number;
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
  exercise: { id: string; name: string; muscleGroup: MuscleGroup; equipment: string | null; thumbnailUrl: string | null; youtubeVideoId: string | null; archivedAt: string | null; attachmentName?: string | null; attachmentMime?: string | null };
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
  frequency: 'WEEKLY' | 'MONTHLY';
  dueWeekday: number | null;
  dueDayOfMonth: number | null;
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
  programDay?: { id: string; dayNumber: number; name: string } | null;
  assignment?: { id: string; program: { id: string; name: string } } | null;
  sets: { id: string; exerciseId: string; setNumber: number; reps: number | null; weightKg: number | null; durationSec?: number | null; distanceM?: number | null; rpe: number | null; isWarmup: boolean; completed: boolean; notes?: string | null; exercise: { id: string; name: string } }[];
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

export interface ClientSessionSet {
  id: string;
  exerciseId: string;
  setNumber: number;
  reps: number | null;
  weightKg: number | null;
  durationSec: number | null;
  distanceM: number | null;
  rpe: number | null;
  isWarmup: boolean;
  completed: boolean;
  notes: string | null;
  exercise: {
    id: string;
    name: string;
    muscleGroup: MuscleGroup;
    equipment?: string | null;
    thumbnailUrl?: string | null;
    youtubeVideoId?: string | null;
    attachmentName?: string | null;
    attachmentMime?: string | null;
  };
}

export interface ClientSessionDetail {
  id: string;
  clientId: string;
  assignmentId: string | null;
  programDayId: string | null;
  scheduledDate: string;
  title: string;
  status: 'IN_PROGRESS' | 'COMPLETED' | 'SKIPPED';
  startedAt: string;
  completedAt: string | null;
  durationSec: number | null;
  rating: number | null;
  notes: string | null;
  programDay?: { id: string; dayNumber: number; name: string } | null;
  assignment?: { id: string; program: { id: string; name: string } } | null;
  sets: ClientSessionSet[];
}

export interface TodayWorkout {
  date: string;
  assignment: { id: string; programId: string; programName: string } | null;
  programDay: ProgramDay | null;
  session: ClientSessionDetail | null;
  previous: Record<string, { date: string; sets: { setNumber: number; reps: number | null; weightKg: number | null }[] }>;
}

export interface ActiveProgramAssignment {
  id: string;
  programId: string;
  startDate: string;
  endDate: string | null;
  trainingWeekdays: number[];
  notes: string | null;
  program: ProgramDetail;
}

export interface DueCheckin {
  template: CheckinTemplate;
  forDate: string;
  submission: Submission | null;
}

export interface ExerciseHistory {
  exercise: { id: string; name: string; muscleGroup: MuscleGroup; youtubeVideoId: string | null };
  best: { weightKg: number; reps: number; date: string; estimated1Rm: number } | null;
  sessions: {
    sessionId: string;
    date: string;
    sets: { id: string; setNumber: number; reps: number | null; weightKg: number | null; rpe: number | null }[];
  }[];
}

export interface ClientWeightTrend {
  startingWeightKg: number | null;
  currentWeightKg: number | null;
  goalWeightKg: number | null;
  targetDate: string | null;
  changeKg: number | null;
  totalChangeKg: number | null;
  remainingKg: number | null;
  goalProgressPct: number | null;
  points: { date: string; weightKg: number }[];
}

export type PainTiming = 'DURING_WORKOUT' | 'AFTER_WORKOUT' | 'GENERAL';
export type PainStatus = 'ACTIVE' | 'RESOLVED';

export type ScreeningStatus =
  | 'PENDING'
  | 'NEEDS_FOLLOW_UP'
  | 'AWAITING_MEDICAL_CLEARANCE'
  | 'CLEARED'
  | 'DECLINED';

export interface HealthScreeningRecord {
  id: string;
  formVersion: string;
  q1HeartProblems: boolean;
  q2ChestPain: boolean;
  q3DizzinessFainting: boolean;
  q4JointMuscleBack: boolean;
  q5HealthCondition: boolean;
  q6Medication: boolean;
  q7RecentSurgeryInjury: boolean;
  currentInjuriesDiscomfort: string | null;
  additionalNotes: string | null;
  confirmHonestAnswers: boolean;
  confirmInjuryRisk: boolean;
  confirmInformCoach: boolean;
  agreed: boolean;
  status: ScreeningStatus;
  submittedAt: string;
  reviewedAt: string | null;
  reviewedBy?: { id: string; fullName: string } | null;
  coachReviewNotes?: string | null;
  medicalClearanceRequired: boolean;
  medicalClearanceReceived: boolean;
  medicalClearanceNotes?: string | null;
  medicalClearanceDate: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface HealthScreeningStatusResponse {
  required: boolean;
  canAccessDashboard: boolean;
  status: ScreeningStatus;
  formVersion: string;
  latestSubmission: HealthScreeningRecord | null;
  historyCount: number;
}

export interface CoachClientScreeningsResponse {
  clientId: string;
  clientName: string;
  currentStatus: ScreeningStatus;
  latestSubmission: HealthScreeningRecord | null;
  history: HealthScreeningRecord[];
}

export interface PainReport {
  id: string;
  clientId: string;
  sessionId: string | null;
  exerciseId: string | null;
  reportedDate: string;
  bodyArea: string;
  severity: number;
  timing: PainTiming;
  notes: string | null;
  status: PainStatus;
  coachResponse: string | null;
  respondedAt: string | null;
  resolvedAt: string | null;
  createdAt: string;
  exercise: { id: string; name: string; muscleGroup: MuscleGroup } | null;
  session: { id: string; title: string; scheduledDate: string } | null;
  respondedBy: { id: string; fullName: string } | null;
}

export interface ClientNotification {
  id: string;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationsResult {
  items: ClientNotification[];
  unreadCount: number;
}
