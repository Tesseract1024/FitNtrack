import '../../../core/utils/dates.dart';
import '../../../core/utils/json.dart';

DateTime? _instant(dynamic v) =>
    v is String ? DateTime.tryParse(v)?.toLocal() : null;
DateTime? _day(dynamic v) =>
    v is String && v.length >= 10 ? parseDateOnly(v) : null;

// --------------------------------------------------------------- dashboard --

class RosterRow {
  const RosterRow({
    required this.id,
    required this.fullName,
    this.programName,
    this.lastActivityAt,
    this.checkedInToday = false,
    this.checkedInThisPeriod = false,
    this.pendingCheckins = 0,
    this.loggedToday = false,
    this.workoutsThisWeek = 0,
    this.unreviewedCheckins = 0,
    this.daysSinceActivity,
  });

  final String id, fullName;
  final String? programName;
  final DateTime? lastActivityAt;
  final bool checkedInToday, checkedInThisPeriod, loggedToday;
  final int pendingCheckins, workoutsThisWeek, unreviewedCheckins;
  final int? daysSinceActivity;

  factory RosterRow.fromJson(Map<String, dynamic> j) => RosterRow(
        id: js(j['id']) ?? '',
        fullName: js(j['fullName']) ?? '',
        programName: js(j['programName']),
        lastActivityAt: _instant(j['lastActivityAt']),
        checkedInToday: jb(j['checkedInToday']),
        checkedInThisPeriod: jb(j['checkedInThisPeriod']),
        pendingCheckins: ji(j['pendingCheckins']) ?? 0,
        loggedToday: jb(j['loggedToday']),
        workoutsThisWeek: ji(j['workoutsThisWeek']) ?? 0,
        unreviewedCheckins: ji(j['unreviewedCheckins']) ?? 0,
        daysSinceActivity: ji(j['daysSinceActivity']),
      );
}

class QuietClient {
  const QuietClient(this.id, this.fullName, this.daysSinceActivity);
  final String id, fullName;
  final int? daysSinceActivity;
}

class PlateauAlertItem {
  const PlateauAlertItem({
    required this.clientId,
    required this.fullName,
    required this.kind,
    required this.reason,
  });

  final String clientId, fullName, kind, reason;

  factory PlateauAlertItem.fromJson(Map<String, dynamic> j) => PlateauAlertItem(
        clientId: js(j['clientId']) ?? '',
        fullName: js(j['fullName']) ?? '',
        kind: js(j['kind']) ?? 'weight',
        reason: js(j['reason']) ?? '',
      );
}

class CoachSetLog {
  const CoachSetLog({
    required this.exerciseId,
    required this.exerciseName,
    required this.setNumber,
    this.weightKg,
    this.reps,
    this.durationSec,
    this.distanceM,
    this.rpe,
    this.isWarmup = false,
    this.notes,
  });

  final String exerciseId, exerciseName;
  final int setNumber;
  final double? weightKg, distanceM, rpe;
  final int? reps, durationSec;
  final bool isWarmup;
  final String? notes;

  factory CoachSetLog.fromJson(Map<String, dynamic> j) => CoachSetLog(
        exerciseId: js(j['exerciseId']) ?? '',
        exerciseName: js(jmap(j['exercise'])?['name']) ?? 'Exercise',
        setNumber: ji(j['setNumber']) ?? 1,
        weightKg: jd(j['weightKg']),
        reps: ji(j['reps']),
        durationSec: ji(j['durationSec']),
        distanceM: jd(j['distanceM']),
        rpe: jd(j['rpe']),
        isWarmup: jb(j['isWarmup']),
        notes: js(j['notes']),
      );
}

class CoachSessionDetail {
  const CoachSessionDetail({
    required this.id,
    required this.title,
    required this.status,
    required this.scheduledDate,
    this.durationSec,
    this.rating,
    this.notes,
    this.programName,
    this.sets = const [],
  });

  final String id, title, status;
  final DateTime? scheduledDate;
  final int? durationSec, rating;
  final String? notes, programName;
  final List<CoachSetLog> sets;

  factory CoachSessionDetail.fromJson(Map<String, dynamic> j) =>
      CoachSessionDetail(
        id: js(j['id']) ?? '',
        title: js(j['title']) ?? 'Workout',
        status: js(j['status']) ?? 'COMPLETED',
        scheduledDate: _day(j['scheduledDate']),
        durationSec: ji(j['durationSec']),
        rating: ji(j['rating']),
        notes: js(j['notes']),
        programName: js(jmap(jmap(j['assignment'])?['program'])?['name']),
        sets: jlist(j['sets']).map(CoachSetLog.fromJson).toList(),
      );
}

class CoachSessionSet {
  const CoachSessionSet({
    required this.id,
    required this.setNumber,
    this.reps,
    this.weightKg,
    this.rpe,
    this.durationSec,
    this.distanceM,
    this.isWarmup = false,
    this.completed = true,
    this.notes,
  });

  final String id;
  final int setNumber;
  final int? reps, durationSec, distanceM;
  final double? weightKg, rpe;
  final bool isWarmup, completed;
  final String? notes;

  factory CoachSessionSet.fromJson(Map<String, dynamic> j) => CoachSessionSet(
        id: js(j['id']) ?? '',
        setNumber: ji(j['setNumber']) ?? 1,
        reps: ji(j['reps']),
        weightKg: jd(j['weightKg']),
        rpe: jd(j['rpe']),
        durationSec: ji(j['durationSec']),
        distanceM: ji(j['distanceM']),
        isWarmup: jb(j['isWarmup']),
        completed: jb(j['completed'], or: true),
        notes: js(j['notes']),
      );
}

class CoachSessionExercise {
  const CoachSessionExercise({
    required this.letter,
    required this.exerciseId,
    required this.name,
    required this.muscleGroup,
    this.targetSets,
    this.targetReps,
    this.targetWeightKg,
    this.notes,
    this.volumeKg = 0,
    this.volumeDeltaKg,
    this.isPb = false,
    this.sets = const [],
  });

  final String letter, exerciseId, name, muscleGroup;
  final int? targetSets;
  final String? targetReps, notes;
  final double? targetWeightKg, volumeDeltaKg;
  final double volumeKg;
  final bool isPb;
  final List<CoachSessionSet> sets;

  factory CoachSessionExercise.fromJson(Map<String, dynamic> j) =>
      CoachSessionExercise(
        letter: js(j['letter']) ?? 'A',
        exerciseId: js(j['exerciseId']) ?? '',
        name: js(j['name']) ?? '',
        muscleGroup: js(j['muscleGroup']) ?? '',
        targetSets: ji(j['targetSets']),
        targetReps: js(j['targetReps']),
        targetWeightKg: jd(j['targetWeightKg']),
        notes: js(j['notes']),
        volumeKg: jd(j['volumeKg']) ?? 0,
        volumeDeltaKg: jd(j['volumeDeltaKg']),
        isPb: jb(j['isPb']),
        sets: jlist(j['sets']).map(CoachSessionSet.fromJson).toList(),
      );
}

class CoachSessionBreakdown {
  const CoachSessionBreakdown({
    required this.id,
    required this.title,
    required this.status,
    this.scheduledDate,
    this.durationSec,
    this.rating,
    this.notes,
    this.programName,
    this.totalVolumeKg = 0,
    this.loggedSets = 0,
    this.prescribedSets = 0,
    this.exercises = const [],
  });

  final String id, title, status;
  final DateTime? scheduledDate;
  final int? durationSec, rating;
  final String? notes, programName;
  final double totalVolumeKg;
  final int loggedSets, prescribedSets;
  final List<CoachSessionExercise> exercises;

  factory CoachSessionBreakdown.fromJson(Map<String, dynamic> j) {
    final summary = jmap(j['summary']) ?? const {};
    return CoachSessionBreakdown(
      id: js(j['id']) ?? '',
      title: js(j['title']) ?? 'Workout',
      status: js(j['status']) ?? 'COMPLETED',
      scheduledDate: _day(j['scheduledDate']),
      durationSec: ji(j['durationSec']),
      rating: ji(j['rating']),
      notes: js(j['notes']),
      programName: js(jmap(jmap(j['assignment'])?['program'])?['name']),
      totalVolumeKg: jd(summary['totalVolumeKg']) ?? 0,
      loggedSets: ji(summary['loggedSets']) ?? 0,
      prescribedSets: ji(summary['prescribedSets']) ?? 0,
      exercises:
          jlist(j['exercises']).map(CoachSessionExercise.fromJson).toList(),
    );
  }
}

class PainAlertItem {
  const PainAlertItem({
    required this.id,
    required this.clientId,
    required this.clientName,
    required this.bodyArea,
    required this.severity,
    this.exerciseName,
    this.reportedDate,
  });

  final String id, clientId, clientName, bodyArea;
  final int severity;
  final String? exerciseName;
  final DateTime? reportedDate;

  factory PainAlertItem.fromJson(Map<String, dynamic> j) => PainAlertItem(
        id: js(j['id']) ?? '',
        clientId: js(j['clientId']) ?? '',
        clientName: js(j['clientName']) ?? '',
        bodyArea: js(j['bodyArea']) ?? '',
        severity: ji(j['severity']) ?? 1,
        exerciseName: js(j['exerciseName']),
        reportedDate: _day(j['reportedDate']),
      );
}

class CoachPainReport {
  const CoachPainReport({
    required this.id,
    required this.bodyArea,
    required this.severity,
    required this.timing,
    required this.status,
    this.notes,
    this.coachResponse,
    this.reportedDate,
    this.exerciseName,
  });

  final String id, bodyArea, timing, status;
  final int severity;
  final String? notes, coachResponse, exerciseName;
  final DateTime? reportedDate;

  bool get isActive => status == 'ACTIVE';

  factory CoachPainReport.fromJson(Map<String, dynamic> j) => CoachPainReport(
        id: js(j['id']) ?? '',
        bodyArea: js(j['bodyArea']) ?? '',
        severity: ji(j['severity']) ?? 1,
        timing: js(j['timing']) ?? 'DURING_WORKOUT',
        status: js(j['status']) ?? 'ACTIVE',
        notes: js(j['notes']),
        coachResponse: js(j['coachResponse']),
        reportedDate: _day(j['reportedDate']),
        exerciseName: js(jmap(j['exercise'])?['name']),
      );
}

class ClientPhoto {
  const ClientPhoto(
      {required this.id,
      required this.url,
      required this.pose,
      this.takenAt,
      this.notes});
  final String id, url, pose;
  final DateTime? takenAt;
  final String? notes;

  factory ClientPhoto.fromJson(Map<String, dynamic> j) => ClientPhoto(
        id: js(j['id']) ?? '',
        url: js(j['url']) ?? '',
        pose: js(j['pose']) ?? 'FRONT',
        takenAt: _day(j['takenAt']),
        notes: js(j['notes']),
      );
}

class Overview {
  const Overview({
    required this.activeClients,
    required this.invitedClients,
    required this.withoutProgram,
    required this.trainedToday,
    required this.checkinsToday,
    required this.checkinsSubmittedPeriod,
    required this.checkinsWithForms,
    required this.checkinsPending,
    required this.workoutsWeek,
    required this.reviewQueue,
    required this.needsAttention,
    required this.painAlerts,
    required this.plateauAlerts,
    required this.roster,
  });

  final int activeClients, invitedClients, withoutProgram;
  final int trainedToday,
      checkinsToday,
      checkinsSubmittedPeriod,
      checkinsWithForms,
      checkinsPending,
      workoutsWeek,
      reviewQueue;
  final List<QuietClient> needsAttention;
  final List<PainAlertItem> painAlerts;
  final List<PlateauAlertItem> plateauAlerts;
  final List<RosterRow> roster;

  factory Overview.fromJson(Map<String, dynamic> j) {
    final clients = jmap(j['clients']) ?? const {};
    final today = jmap(j['today']) ?? const {};
    final checkins = jmap(j['checkins']) ?? const {};
    final week = jmap(j['week']) ?? const {};
    return Overview(
      activeClients: ji(clients['active']) ?? 0,
      invitedClients: ji(clients['invited']) ?? 0,
      withoutProgram: ji(clients['withoutProgram']) ?? 0,
      trainedToday: ji(today['workoutsCompleted']) ?? 0,
      checkinsToday: ji(today['checkinsSubmitted']) ?? 0,
      checkinsSubmittedPeriod: ji(checkins['submittedThisPeriod']) ?? 0,
      checkinsWithForms: ji(checkins['totalClientsWithForms']) ?? 0,
      checkinsPending: ji(checkins['pendingThisPeriod']) ??
          ji(today['checkinsPending']) ??
          0,
      workoutsWeek: ji(week['workoutsCompleted']) ?? 0,
      reviewQueue: ji(j['reviewQueue']) ?? 0,
      needsAttention: jlist(j['needsAttention'])
          .map((x) => QuietClient(js(x['id']) ?? '', js(x['fullName']) ?? '',
              ji(x['daysSinceActivity'])))
          .toList(),
      painAlerts: jlist(j['painAlerts']).map(PainAlertItem.fromJson).toList(),
      plateauAlerts:
          jlist(j['plateauAlerts']).map(PlateauAlertItem.fromJson).toList(),
      roster: jlist(j['roster']).map(RosterRow.fromJson).toList(),
    );
  }
}

class ActivityEvent {
  const ActivityEvent(
      {required this.type,
      required this.at,
      required this.clientId,
      required this.clientName,
      required this.summary});
  final String type, clientId, clientName, summary;
  final DateTime? at;

  factory ActivityEvent.fromJson(Map<String, dynamic> j) {
    final c = jmap(j['client']) ?? const {};
    return ActivityEvent(
      type: js(j['type']) ?? '',
      at: _instant(j['at']),
      clientId: js(c['id']) ?? '',
      clientName: js(c['fullName']) ?? '',
      summary: js(j['summary']) ?? '',
    );
  }
}

// ----------------------------------------------------------------- clients --

class ClientSummary {
  const ClientSummary({
    required this.id,
    required this.fullName,
    required this.email,
    required this.status,
    this.username,
    this.usernameType = 'CUSTOM',
    this.usingDefaultPassword = false,
    this.phone,
    this.lastLoginAt,
    this.createdAt,
    this.deletedAt,
    this.goal,
  });

  final String id, fullName, email, status, usernameType;
  final String? username, phone, goal;
  final bool usingDefaultPassword;
  final DateTime? lastLoginAt, createdAt, deletedAt;

  bool get isDeleted => deletedAt != null;
  bool get isActive => !isDeleted && status == 'ACTIVE';
  bool get hasNoLogin => !isDeleted && status == 'INVITED';
  bool get isSuspended => !isDeleted && status == 'SUSPENDED';

  factory ClientSummary.fromJson(Map<String, dynamic> j) => ClientSummary(
        id: js(j['id']) ?? '',
        fullName: js(j['fullName']) ?? '',
        email: js(j['email']) ?? '',
        status: js(j['status']) ?? 'ACTIVE',
        username: js(j['username']),
        usernameType: js(j['usernameType']) ?? 'CUSTOM',
        usingDefaultPassword: jb(j['usingDefaultPassword']),
        phone: js(j['phone']),
        lastLoginAt: _instant(j['lastLoginAt']),
        createdAt: _instant(j['createdAt']),
        deletedAt: _instant(j['deletedAt']),
        goal: js(jmap(j['profile'])?['goal']),
      );
}

/// What to pass on to a client after adding them or resetting their password.
class LoginDetails {
  const LoginDetails(this.username, this.password);
  final String username, password;
  factory LoginDetails.fromJson(Map<String, dynamic> j) =>
      LoginDetails(js(j['username']) ?? '', js(j['password']) ?? '');
}

class RecentSession {
  const RecentSession(
      {required this.id,
      required this.title,
      required this.date,
      required this.status,
      this.durationSec,
      this.sets = 0});
  final String id, title, status;
  final DateTime? date;
  final int? durationSec;
  final int sets;
}

class CoachNote {
  const CoachNote(
      {required this.id,
      required this.body,
      required this.isPinned,
      this.createdAt});
  final String id, body;
  final bool isPinned;
  final DateTime? createdAt;
  factory CoachNote.fromJson(Map<String, dynamic> j) => CoachNote(
        id: js(j['id']) ?? '',
        body: js(j['body']) ?? '',
        isPinned: jb(j['isPinned']),
        createdAt: _instant(j['createdAt']),
      );
}

class ClientOverview {
  const ClientOverview({
    required this.client,
    this.programName,
    this.programId,
    this.programStart,
    this.trainingWeekdays = const [],
    this.workoutsScheduled = 0,
    this.workoutsCompleted = 0,
    this.adherencePct,
    this.checkinCompliancePct = 0,
    this.streakDays = 0,
    this.currentKg,
    this.startingKg,
    this.goalKg,
    this.changeKg,
    this.avgSteps,
    this.avgSleepHours,
    this.unreviewedCheckins = 0,
    this.recentSessions = const [],
    this.pinnedNotes = const [],
  });

  final ClientSummary client;
  final String? programName;

  /// The client's own plan (a copy of the template), editable for them alone.
  final String? programId;
  final DateTime? programStart;
  final List<int> trainingWeekdays;
  final int workoutsScheduled,
      workoutsCompleted,
      checkinCompliancePct,
      streakDays,
      unreviewedCheckins;
  final int? adherencePct;
  final double? currentKg,
      startingKg,
      goalKg,
      changeKg,
      avgSteps,
      avgSleepHours;
  final List<RecentSession> recentSessions;
  final List<CoachNote> pinnedNotes;

  factory ClientOverview.fromJson(Map<String, dynamic> j) {
    final program = jmap(j['program']);
    final last = jmap(j['last30Days']) ?? const {};
    final w = jmap(last['workouts']) ?? const {};
    final c = jmap(last['checkins']) ?? const {};
    final weight = jmap(j['weight']) ?? const {};
    return ClientOverview(
      client: ClientSummary.fromJson(jmap(j['client']) ?? const {}),
      programName: js(program?['name']),
      programId: js(program?['programId']),
      programStart: _day(program?['startDate']),
      trainingWeekdays: (program?['trainingWeekdays'] is List)
          ? (program!['trainingWeekdays'] as List)
              .map((e) => ji(e) ?? 0)
              .where((e) => e >= 1 && e <= 7)
              .toList()
          : const [],
      workoutsScheduled: ji(w['scheduled']) ?? 0,
      workoutsCompleted: ji(w['completed']) ?? 0,
      adherencePct: ji(w['adherencePct']),
      checkinCompliancePct: ji(c['compliancePct']) ?? 0,
      streakDays: ji(j['streakDays']) ?? 0,
      currentKg: jd(weight['currentKg']),
      startingKg: jd(weight['startingKg']),
      goalKg: jd(weight['goalKg']),
      changeKg: jd(weight['changeKg']),
      avgSteps: jd(last['avgSteps']),
      avgSleepHours: jd(last['avgSleepHours']),
      unreviewedCheckins: ji(j['unreviewedCheckins']) ?? 0,
      recentSessions: jlist(j['recentSessions'])
          .map((s) => RecentSession(
                id: js(s['id']) ?? '',
                title: js(s['title']) ?? 'Workout',
                date: _day(s['scheduledDate']),
                status: js(s['status']) ?? '',
                durationSec: ji(s['durationSec']),
                sets: ji(jmap(s['_count'])?['sets']) ?? 0,
              ))
          .toList(),
      pinnedNotes: jlist(j['pinnedNotes']).map(CoachNote.fromJson).toList(),
    );
  }
}

class ClientDailyLog {
  const ClientDailyLog(
      {required this.date,
      this.weightKg,
      this.steps,
      this.sleepHours,
      this.waterLiters,
      this.energy,
      this.mood});
  final DateTime date;
  final double? weightKg, sleepHours, waterLiters;
  final int? steps, energy, mood;
  factory ClientDailyLog.fromJson(Map<String, dynamic> j) => ClientDailyLog(
        date: _day(j['logDate']) ?? DateTime(1970),
        weightKg: jd(j['weightKg']),
        steps: ji(j['steps']),
        sleepHours: jd(j['sleepHours']),
        waterLiters: jd(j['waterLiters']),
        energy: ji(j['energyLevel']),
        mood: ji(j['moodLevel']),
      );
}

// ---------------------------------------------------------------- check-ins --

class SubmissionAnswer {
  const SubmissionAnswer(
      {required this.label,
      required this.type,
      this.unit,
      this.number,
      this.text,
      this.boolValue,
      this.path});
  final String label, type;
  final String? unit, text, path;
  final double? number;
  final bool? boolValue;
}

class Submission {
  const Submission({
    required this.id,
    required this.forDate,
    required this.templateName,
    required this.clientId,
    required this.clientName,
    this.submittedAt,
    this.clientNotes,
    this.reviewedAt,
    this.coachReply,
    this.answers = const [],
    this.photoUrls = const {},
  });

  final String id, templateName, clientId, clientName;
  final DateTime? forDate, submittedAt, reviewedAt;
  final String? clientNotes, coachReply;
  final List<SubmissionAnswer> answers;
  final Map<String, String> photoUrls;

  bool get reviewed => reviewedAt != null;

  factory Submission.fromJson(Map<String, dynamic> j) {
    final client = jmap(j['client']) ?? const {};
    final photos = jmap(j['photoUrls']) ?? const {};
    final answers = jlist(j['answers']).map((a) {
      final q = jmap(a['question']) ?? const {};
      return (
        order: ji(q['sortOrder']) ?? 0,
        answer: SubmissionAnswer(
          label: js(q['label']) ?? '',
          type: js(q['type']) ?? 'TEXT',
          unit: js(q['unit']),
          number: jd(a['valueNumber']),
          text: js(a['valueText']),
          boolValue: a['valueBool'] is bool ? a['valueBool'] as bool : null,
          path: js(a['valuePath']),
        ),
      );
    }).toList()
      ..sort((a, b) => a.order.compareTo(b.order));
    return Submission(
      id: js(j['id']) ?? '',
      forDate: _day(j['forDate']),
      submittedAt: _instant(j['submittedAt']),
      templateName: js(jmap(j['template'])?['name']) ?? 'Check-in',
      clientId: js(client['id']) ?? '',
      clientName: js(client['fullName']) ?? '',
      clientNotes: js(j['clientNotes']),
      reviewedAt: _instant(j['reviewedAt']),
      coachReply: js(j['coachReply']),
      answers: answers.map((x) => x.answer).toList(),
      photoUrls: photos.map((k, v) => MapEntry(k, v.toString())),
    );
  }
}

// ------------------------------------------------------------------ library --

const muscleGroups = [
  'CHEST',
  'BACK',
  'SHOULDERS',
  'BICEPS',
  'TRICEPS',
  'FOREARMS',
  'CORE',
  'QUADS',
  'HAMSTRINGS',
  'GLUTES',
  'CALVES',
  'FULL_BODY',
  'CARDIO',
  'MOBILITY',
  'OTHER',
];

String muscleLabel(String m) {
  final s = m.replaceAll('_', ' ').toLowerCase();
  return s.isEmpty ? s : s[0].toUpperCase() + s.substring(1);
}

class ExerciseItem {
  const ExerciseItem({
    required this.id,
    required this.name,
    required this.muscleGroup,
    this.equipment,
    this.description,
    this.videoUrl,
    this.youtubeVideoId,
    this.thumbnailUrl,
    this.archived = false,
  });
  final String id, name, muscleGroup;
  final String? equipment, description, videoUrl, youtubeVideoId, thumbnailUrl;
  final bool archived;

  factory ExerciseItem.fromJson(Map<String, dynamic> j) => ExerciseItem(
        id: js(j['id']) ?? '',
        name: js(j['name']) ?? '',
        muscleGroup: js(j['muscleGroup']) ?? 'OTHER',
        equipment: js(j['equipment']),
        description: js(j['description']),
        videoUrl: js(j['videoUrl']),
        youtubeVideoId: js(j['youtubeVideoId']),
        thumbnailUrl: js(j['thumbnailUrl']),
        archived: j['archivedAt'] != null,
      );
}

class ProgramSummary {
  const ProgramSummary(
      {required this.id,
      required this.name,
      this.goal,
      this.days = 0,
      this.assigned = 0,
      this.version = 1,
      this.durationWeeks});
  final String id, name;
  final String? goal;
  final int days, assigned, version;
  final int? durationWeeks;

  factory ProgramSummary.fromJson(Map<String, dynamic> j) {
    final count = jmap(j['_count']) ?? const {};
    return ProgramSummary(
      id: js(j['id']) ?? '',
      name: js(j['name']) ?? '',
      goal: js(j['goal']),
      days: ji(count['days']) ?? 0,
      assigned: ji(count['assignments']) ?? 0,
      version: ji(j['version']) ?? 1,
      durationWeeks: ji(j['durationWeeks']),
    );
  }
}

class ProgramExercise {
  const ProgramExercise(
      {required this.name,
      required this.sets,
      required this.reps,
      this.muscle,
      this.weightKg,
      this.restSeconds,
      this.thumbnailUrl,
      this.notes});
  final String name, reps;
  final int sets;
  final String? muscle, thumbnailUrl, notes;
  final double? weightKg;
  final int? restSeconds;
}

class ProgramDayView {
  const ProgramDayView(
      {required this.dayNumber,
      required this.name,
      required this.isRestDay,
      this.exercises = const []});
  final int dayNumber;
  final String name;
  final bool isRestDay;
  final List<ProgramExercise> exercises;
}

class ProgramDetail {
  const ProgramDetail(
      {required this.summary,
      this.description,
      this.days = const [],
      this.kind = 'TEMPLATE',
      this.clientName,
      this.raw = const {}});
  final ProgramSummary summary;
  final String? description;
  final List<ProgramDayView> days;

  /// TEMPLATE (library) or CLIENT_PLAN (one client's own copy).
  final String kind;
  final String? clientName;

  /// The full server response, so the editor can keep fields it does not show.
  final Map<String, dynamic> raw;

  bool get isTemplate => kind == 'TEMPLATE';

  factory ProgramDetail.fromJson(Map<String, dynamic> j) => ProgramDetail(
        summary: ProgramSummary.fromJson(j),
        description: js(j['description']),
        kind: js(j['kind']) ?? 'TEMPLATE',
        clientName: js(jmap(j['client'])?['fullName']),
        raw: j,
        days: ([...jlist(j['days'])]..sort((a, b) =>
                (ji(a['dayNumber']) ?? 0).compareTo(ji(b['dayNumber']) ?? 0)))
            .map((d) => ProgramDayView(
                  dayNumber: ji(d['dayNumber']) ?? 0,
                  name: js(d['name']) ?? '',
                  isRestDay: jb(d['isRestDay']),
                  exercises: ([...jlist(d['exercises'])]..sort((a, b) =>
                          (ji(a['sortOrder']) ?? 0)
                              .compareTo(ji(b['sortOrder']) ?? 0)))
                      .map((e) {
                    final ex = jmap(e['exercise']) ?? const {};
                    return ProgramExercise(
                      name: js(ex['name']) ?? '',
                      muscle: js(ex['muscleGroup']),
                      thumbnailUrl: js(ex['thumbnailUrl']),
                      sets: ji(e['targetSets']) ?? 0,
                      reps: js(e['targetReps']) ?? '',
                      weightKg: jd(e['targetWeightKg']),
                      restSeconds: ji(e['restSeconds']),
                      notes: js(e['notes']),
                    );
                  }).toList(),
                ))
            .toList(),
      );
}
