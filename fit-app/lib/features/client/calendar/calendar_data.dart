import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/utils/dates.dart';
import '../../../core/utils/json.dart';
import '../../auth/session_controller.dart';
import '../models/client_models.dart';
import '../progress/progress_models.dart';

/// What happened with training on a day.
enum DayWorkout {
  /// Planned and completed.
  done,

  /// Completed on a day with nothing planned.
  extra,
  skipped,

  /// Planned, in the past, nothing logged.
  missed,

  /// Planned for today and not finished yet.
  today,

  /// Planned for a future day.
  planned,
  rest,
}

class DayCheckin {
  const DayCheckin(
      {required this.id,
      required this.name,
      required this.reviewed,
      this.coachReply});
  final String id, name;
  final bool reviewed;
  final String? coachReply;
}

/// One calendar day with everything the client logged on it.
class CalendarDay {
  const CalendarDay({
    required this.date,
    required this.workout,
    this.plannedName,
    this.plannedExercises = 0,
    this.session,
    this.log,
    this.checkins = const [],
  });

  final DateTime date;
  final DayWorkout workout;
  final String? plannedName;
  final int plannedExercises;
  final SessionData? session;
  final DailyLog? log;
  final List<DayCheckin> checkins;

  bool get hasAnything =>
      session != null ||
      log != null ||
      checkins.isNotEmpty ||
      workout == DayWorkout.missed;
}

/// A month view: every day shown on the grid (whole weeks, Monday first),
/// plus exercise names for the logged sets.
class CalendarMonth {
  const CalendarMonth(
      {required this.month, required this.days, required this.exerciseNames});
  final DateTime month;
  final Map<DateTime, CalendarDay> days;
  final Map<String, String> exerciseNames;

  CalendarDay? on(DateTime d) => days[dateOnly(d)];
}

/// First Monday on or before the 1st, last Sunday on or after the month's end.
(DateTime, DateTime) gridRange(DateTime month) {
  final first = DateTime(month.year, month.month, 1);
  final last = DateTime(month.year, month.month + 1, 0);
  final from =
      DateTime(first.year, first.month, first.day - (first.weekday - 1));
  final to = DateTime(last.year, last.month, last.day + (7 - last.weekday));
  return (from, to);
}

DayWorkout _workoutFor(
    ScheduleEntry? e, SessionData? s, DateTime d, DateTime today) {
  final planned = e != null && e.isTrainingDay;
  if (s?.status == SessionStatus.completed)
    return planned ? DayWorkout.done : DayWorkout.extra;
  if (s?.status == SessionStatus.skipped) return DayWorkout.skipped;
  if (!planned) return DayWorkout.rest;
  if (d == today) return DayWorkout.today;
  return d.isAfter(today) ? DayWorkout.planned : DayWorkout.missed;
}

/// Loads one month (schedule, sessions with sets, daily logs, check-ins) in parallel.
final calendarMonthProvider = FutureProvider.autoDispose
    .family<CalendarMonth, DateTime>((ref, month) async {
  ref.watch(sessionProvider.select((s) => s.user?.id));
  final api = ref.watch(apiProvider);
  final (from, to) = gridRange(month);
  final q = {'from': formatApiDate(from), 'to': formatApiDate(to)};
  final today = dateOnly(DateTime.now());

  final results = await Future.wait([
    api.get('/me/schedule', query: q),
    api.get('/me/sessions', query: q),
    api.get('/me/daily-logs', query: q),
    api.get('/me/checkins', query: {...q, 'pageSize': 100}),
  ]);

  final schedule = <DateTime, ScheduleEntry>{};
  for (final e in jlist(results[0].data)) {
    final entry = ScheduleEntry.fromJson(e);
    schedule[dateOnly(entry.date)] = entry;
  }

  // One session per day: a completed one wins over a skipped or unfinished one.
  int rank(SessionStatus s) => switch (s) {
        SessionStatus.completed => 0,
        SessionStatus.skipped => 1,
        SessionStatus.inProgress => 2,
      };
  final sessions = <DateTime, SessionData>{};
  final names = <String, String>{};
  for (final raw in jlist(results[1].data)) {
    final s = SessionData.fromJson(raw);
    for (final set in jlist(raw['sets'])) {
      final ex = jmap(set['exercise']);
      final id = js(ex?['id']);
      final name = js(ex?['name']);
      if (id != null && name != null) names[id] = name;
    }
    final d = dateOnly(s.scheduledDate);
    final cur = sessions[d];
    if (cur == null || rank(s.status) < rank(cur.status)) sessions[d] = s;
  }

  final logs = <DateTime, DailyLog>{};
  for (final raw in jlist(results[2].data)) {
    final l = DailyLog.fromJson(raw);
    logs[dateOnly(l.date)] = l;
  }

  final checkins = <DateTime, List<DayCheckin>>{};
  for (final raw in jlist(results[3].data)) {
    final date = js(raw['forDate']);
    if (date == null) continue;
    final d = parseDateOnly(date);
    (checkins[d] ??= []).add(DayCheckin(
      id: js(raw['id']) ?? '',
      name: js(jmap(raw['template'])?['name']) ?? 'Check-in',
      reviewed: raw['reviewedAt'] != null,
      coachReply: js(raw['coachReply']),
    ));
  }

  final days = <DateTime, CalendarDay>{};
  for (var d = from; !d.isAfter(to); d = DateTime(d.year, d.month, d.day + 1)) {
    final e = schedule[d];
    final s = sessions[d];
    days[d] = CalendarDay(
      date: d,
      workout: _workoutFor(e, s, d, today),
      plannedName: e?.isTrainingDay == true ? e?.dayName : null,
      plannedExercises: e?.exerciseCount ?? 0,
      session: s,
      log: logs[d],
      checkins: checkins[d] ?? const [],
    );
  }
  return CalendarMonth(
      month: DateTime(month.year, month.month),
      days: days,
      exerciseNames: names);
});
