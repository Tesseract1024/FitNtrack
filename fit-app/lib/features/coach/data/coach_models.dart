import '../../../core/utils/dates.dart';
import '../../../core/utils/json.dart';

DateTime? _instant(dynamic v) => v is String ? DateTime.tryParse(v)?.toLocal() : null;
DateTime? _day(dynamic v) => v is String && v.length >= 10 ? parseDateOnly(v) : null;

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
    required this.roster,
  });

  final int activeClients, invitedClients, withoutProgram;
  final int trainedToday, checkinsToday, checkinsSubmittedPeriod, checkinsWithForms, checkinsPending, workoutsWeek, reviewQueue;
  final List<QuietClient> needsAttention;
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
      checkinsPending: ji(checkins['pendingThisPeriod']) ?? ji(today['checkinsPending']) ?? 0,
      workoutsWeek: ji(week['workoutsCompleted']) ?? 0,
      reviewQueue: ji(j['reviewQueue']) ?? 0,
      needsAttention: jlist(j['needsAttention'])
          .map((x) => QuietClient(js(x['id']) ?? '', js(x['fullName']) ?? '', ji(x['daysSinceActivity'])))
          .toList(),
      roster: jlist(j['roster']).map(RosterRow.fromJson).toList(),
    );
  }
}

class ActivityEvent {
  const ActivityEvent({required this.type, required this.at, required this.clientId, required this.clientName, required this.summary});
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
    this.goal,
  });

  final String id, fullName, email, status, usernameType;
  final String? username, phone, goal;
  final bool usingDefaultPassword;
  final DateTime? lastLoginAt, createdAt;

  bool get isActive => status == 'ACTIVE';
  bool get hasNoLogin => status == 'INVITED';
  bool get isSuspended => status == 'SUSPENDED';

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
        goal: js(jmap(j['profile'])?['goal']),
      );
}

/// What to pass on to a client after adding them or resetting their password.
class LoginDetails {
  const LoginDetails(this.username, this.password);
  final String username, password;
  factory LoginDetails.fromJson(Map<String, dynamic> j) => LoginDetails(js(j['username']) ?? '', js(j['password']) ?? '');
}

class RecentSession {
  const RecentSession({required this.id, required this.title, required this.date, required this.status, this.durationSec, this.sets = 0});
  final String id, title, status;
  final DateTime? date;
  final int? durationSec;
  final int sets;
}

class CoachNote {
  const CoachNote({required this.id, required this.body, required this.isPinned, this.createdAt});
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
  final int workoutsScheduled, workoutsCompleted, checkinCompliancePct, streakDays, unreviewedCheckins;
  final int? adherencePct;
  final double? currentKg, startingKg, goalKg, changeKg, avgSteps, avgSleepHours;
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
          ? (program!['trainingWeekdays'] as List).map((e) => ji(e) ?? 0).where((e) => e >= 1 && e <= 7).toList()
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
  const ClientDailyLog({required this.date, this.weightKg, this.steps, this.sleepHours, this.waterLiters, this.energy, this.mood});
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
  const SubmissionAnswer({required this.label, required this.type, this.unit, this.number, this.text, this.boolValue, this.path});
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
  'CHEST', 'BACK', 'SHOULDERS', 'BICEPS', 'TRICEPS', 'FOREARMS', 'CORE', 'QUADS', 'HAMSTRINGS',
  'GLUTES', 'CALVES', 'FULL_BODY', 'CARDIO', 'MOBILITY', 'OTHER',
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
  const ProgramSummary({required this.id, required this.name, this.goal, this.days = 0, this.assigned = 0, this.version = 1, this.durationWeeks});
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
  const ProgramExercise({required this.name, required this.sets, required this.reps, this.muscle, this.weightKg, this.restSeconds, this.thumbnailUrl, this.notes});
  final String name, reps;
  final int sets;
  final String? muscle, thumbnailUrl, notes;
  final double? weightKg;
  final int? restSeconds;
}

class ProgramDayView {
  const ProgramDayView({required this.dayNumber, required this.name, required this.isRestDay, this.exercises = const []});
  final int dayNumber;
  final String name;
  final bool isRestDay;
  final List<ProgramExercise> exercises;
}

class ProgramDetail {
  const ProgramDetail({required this.summary, this.description, this.days = const [], this.kind = 'TEMPLATE', this.clientName, this.raw = const {}});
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
        days: ([...jlist(j['days'])]..sort((a, b) => (ji(a['dayNumber']) ?? 0).compareTo(ji(b['dayNumber']) ?? 0)))
            .map((d) => ProgramDayView(
                  dayNumber: ji(d['dayNumber']) ?? 0,
                  name: js(d['name']) ?? '',
                  isRestDay: jb(d['isRestDay']),
                  exercises: ([...jlist(d['exercises'])]..sort((a, b) => (ji(a['sortOrder']) ?? 0).compareTo(ji(b['sortOrder']) ?? 0)))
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
