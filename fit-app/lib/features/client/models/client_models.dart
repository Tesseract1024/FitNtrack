import '../../../core/utils/dates.dart';
import '../../../core/utils/json.dart';

class ExerciseRef {
  const ExerciseRef({
    required this.id,
    required this.name,
    this.muscleGroup,
    this.equipment,
    this.youtubeVideoId,
    this.thumbnailUrl,
    this.videoUrl,
    this.attachmentName,
    this.attachmentMime,
  });

  final String id, name;
  final String? muscleGroup, equipment, youtubeVideoId, thumbnailUrl, videoUrl;

  /// A workout guide file (PDF or spreadsheet) the coach attached, if any.
  final String? attachmentName, attachmentMime;
  bool get hasFile => attachmentName != null;

  String? get demoUrl =>
      videoUrl ??
      (youtubeVideoId != null
          ? 'https://www.youtube.com/watch?v=$youtubeVideoId'
          : null);

  factory ExerciseRef.fromJson(Map<String, dynamic> j) => ExerciseRef(
        id: j['id'] as String,
        name: (j['name'] ?? 'Exercise') as String,
        muscleGroup: js(j['muscleGroup']),
        equipment: js(j['equipment']),
        youtubeVideoId: js(j['youtubeVideoId']),
        thumbnailUrl: js(j['thumbnailUrl']),
        videoUrl: js(j['videoUrl']),
        attachmentName:
            js(j['attachmentName']) ?? js(jmap(j['attachment'])?['name']),
        attachmentMime:
            js(j['attachmentMime']) ?? js(jmap(j['attachment'])?['mimeType']),
      );
}

class DayExercise {
  const DayExercise({
    required this.id,
    required this.exerciseId,
    required this.sortOrder,
    required this.targetSets,
    required this.targetReps,
    required this.exercise,
    this.supersetGroup,
    this.targetWeightKg,
    this.targetRpe,
    this.restSeconds,
    this.tempo,
    this.notes,
  });

  final String id, exerciseId, targetReps;
  final int sortOrder, targetSets;
  final String? supersetGroup, tempo, notes;
  final double? targetWeightKg, targetRpe;
  final int? restSeconds;
  final ExerciseRef exercise;

  /// "8-10" -> 8, "12" -> 12, "AMRAP" -> null.
  int? get repsHint {
    final m = RegExp(r'\d+').firstMatch(targetReps);
    return m == null ? null : int.parse(m.group(0)!);
  }

  factory DayExercise.fromJson(Map<String, dynamic> j) => DayExercise(
        id: (j['id'] ?? j['exerciseId']) as String,
        exerciseId: j['exerciseId'] as String,
        sortOrder: ji(j['sortOrder']) ?? 0,
        supersetGroup: js(j['supersetGroup']),
        targetSets: ji(j['targetSets']) ?? 3,
        targetReps: (j['targetReps'] ?? '10').toString(),
        targetWeightKg: jd(j['targetWeightKg']),
        targetRpe: jd(j['targetRpe']),
        restSeconds: ji(j['restSeconds']),
        tempo: js(j['tempo']),
        notes: js(j['notes']),
        exercise: ExerciseRef.fromJson(
            jmap(j['exercise']) ?? {'id': j['exerciseId'], 'name': 'Exercise'}),
      );
}

class ProgramDay {
  const ProgramDay({
    required this.id,
    required this.dayNumber,
    required this.name,
    required this.isRestDay,
    required this.exercises,
    this.notes,
  });

  final String id, name;
  final int dayNumber;
  final bool isRestDay;
  final String? notes;
  final List<DayExercise> exercises;

  factory ProgramDay.fromJson(Map<String, dynamic> j) => ProgramDay(
        id: j['id'] as String,
        dayNumber: ji(j['dayNumber']) ?? 1,
        name: (j['name'] ?? 'Workout') as String,
        isRestDay: jb(j['isRestDay']),
        notes: js(j['notes']),
        exercises: jlist(j['exercises']).map(DayExercise.fromJson).toList()
          ..sort((a, b) => a.sortOrder.compareTo(b.sortOrder)),
      );
}

class LoggedSet {
  const LoggedSet({
    required this.exerciseId,
    required this.setNumber,
    this.reps,
    this.weightKg,
    this.rpe,
    this.isWarmup = false,
    this.completed = true,
  });

  final String exerciseId;
  final int setNumber;
  final int? reps;
  final double? weightKg;
  final double? rpe;
  final bool isWarmup, completed;

  factory LoggedSet.fromJson(Map<String, dynamic> j) => LoggedSet(
        exerciseId: j['exerciseId'] as String,
        setNumber: ji(j['setNumber']) ?? 1,
        reps: ji(j['reps']),
        weightKg: jd(j['weightKg']),
        rpe: jd(j['rpe']),
        isWarmup: jb(j['isWarmup']),
        completed: jb(j['completed'], or: true),
      );
}

enum SessionStatus { inProgress, completed, skipped }

SessionStatus _status(dynamic v) => switch (v) {
      'COMPLETED' => SessionStatus.completed,
      'SKIPPED' => SessionStatus.skipped,
      _ => SessionStatus.inProgress,
    };

class SessionData {
  const SessionData({
    required this.id,
    required this.status,
    required this.scheduledDate,
    required this.title,
    required this.sets,
    this.programDayId,
    this.startedAt,
    this.completedAt,
    this.durationSec,
    this.rating,
    this.notes,
  });

  final String id, title;
  final SessionStatus status;
  final DateTime scheduledDate;
  final String? programDayId, notes;
  final DateTime? startedAt, completedAt;
  final int? durationSec, rating;
  final List<LoggedSet> sets;

  factory SessionData.fromJson(Map<String, dynamic> j) => SessionData(
        id: j['id'] as String,
        status: _status(j['status']),
        scheduledDate:
            parseDateOnly((j['scheduledDate'] ?? '1970-01-01') as String),
        title: (j['title'] ?? 'Workout') as String,
        programDayId: js(j['programDayId']),
        startedAt: j['startedAt'] is String
            ? DateTime.tryParse(j['startedAt'] as String)
            : null,
        completedAt: j['completedAt'] is String
            ? DateTime.tryParse(j['completedAt'] as String)
            : null,
        durationSec: ji(j['durationSec']),
        rating: ji(j['rating']),
        notes: js(j['notes']),
        sets: jlist(j['sets']).map(LoggedSet.fromJson).toList(),
      );
}

class PreviousSet {
  const PreviousSet({required this.setNumber, this.reps, this.weightKg});
  final int setNumber;
  final int? reps;
  final double? weightKg;
}

class PreviousPerf {
  const PreviousPerf({required this.date, required this.sets});
  final DateTime date;
  final List<PreviousSet> sets;

  factory PreviousPerf.fromJson(Map<String, dynamic> j) => PreviousPerf(
        date: parseDateOnly((j['date'] ?? '1970-01-01') as String),
        sets: jlist(j['sets'])
            .map((s) => PreviousSet(
                setNumber: ji(s['setNumber']) ?? 1,
                reps: ji(s['reps']),
                weightKg: jd(s['weightKg'])))
            .toList(),
      );
}

class TodayData {
  const TodayData({
    required this.date,
    required this.previous,
    this.assignmentId,
    this.programName,
    this.programDay,
    this.session,
  });

  final DateTime date;
  final String? assignmentId, programName;
  final ProgramDay? programDay;
  final SessionData? session;
  final Map<String, PreviousPerf> previous;

  bool get hasProgram => assignmentId != null;
  bool get isRestDay => programDay == null || programDay!.isRestDay;

  factory TodayData.fromJson(Map<String, dynamic> j) {
    final a = jmap(j['assignment']);
    final pd = jmap(j['programDay']);
    final s = jmap(j['session']);
    final prev = <String, PreviousPerf>{};
    (jmap(j['previous']) ?? {}).forEach((k, v) {
      final m = jmap(v);
      if (m != null) prev[k] = PreviousPerf.fromJson(m);
    });
    return TodayData(
      date:
          parseDateOnly((j['date'] ?? formatApiDate(DateTime.now())) as String),
      assignmentId: a == null ? null : js(a['id']),
      programName: a == null ? null : js(a['programName']),
      programDay: pd == null ? null : ProgramDay.fromJson(pd),
      session: s == null ? null : SessionData.fromJson(s),
      previous: prev,
    );
  }
}

class ScheduleEntry {
  const ScheduleEntry({
    required this.date,
    required this.isTrainingDay,
    this.dayId,
    this.dayName,
    this.isRestDay = false,
    this.exerciseCount = 0,
    this.sessionId,
    this.sessionStatus,
  });

  final DateTime date;
  final bool isTrainingDay, isRestDay;
  final String? dayId, dayName, sessionId;
  final int exerciseCount;
  final SessionStatus? sessionStatus;

  factory ScheduleEntry.fromJson(Map<String, dynamic> j) {
    final d = jmap(j['programDay']);
    final s = jmap(j['session']);
    return ScheduleEntry(
      date: parseDateOnly(j['date'] as String),
      isTrainingDay: jb(j['isTrainingDay']),
      dayId: d == null ? null : js(d['id']),
      dayName: d == null ? null : js(d['name']),
      isRestDay: d != null && jb(d['isRestDay']),
      exerciseCount: d == null ? 0 : (ji(d['exerciseCount']) ?? 0),
      sessionId: s == null ? null : js(s['id']),
      sessionStatus: s == null ? null : _status(s['status']),
    );
  }
}

/// Full active plan (for the Workouts tab, cached for offline).
class ProgramData {
  const ProgramData(
      {required this.name, required this.days, this.assignmentId});
  final String name;
  final String? assignmentId;
  final List<ProgramDay> days;

  ProgramDay? dayById(String? id) {
    for (final d in days) {
      if (d.id == id) return d;
    }
    return null;
  }

  /// `/me/program` returns the assignment with `program.days`.
  static ProgramData? fromJson(Map<String, dynamic>? j) {
    if (j == null) return null;
    final p = jmap(j['program']);
    if (p == null) return null;
    return ProgramData(
      name: (p['name'] ?? 'Program') as String,
      assignmentId: js(j['id']),
      days: jlist(p['days']).map(ProgramDay.fromJson).toList(),
    );
  }
}
