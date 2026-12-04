import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/api/api_exception.dart';
import '../../../core/utils/dates.dart';
import '../../auth/session_controller.dart';
import '../data/client_providers.dart';
import '../models/client_models.dart';

const _unset = Object();

class SetRow {
  const SetRow({
    required this.exerciseId,
    required this.setNumber,
    this.weightKg,
    this.reps,
    this.rpe,
    this.isWarmup = false,
    this.done = false,
  });

  final String exerciseId;
  final int setNumber;
  final double? weightKg, rpe;
  final int? reps;
  final bool isWarmup;
  final bool done;

  SetRow copyWith({
    Object? weightKg = _unset,
    Object? reps = _unset,
    Object? rpe = _unset,
    bool? isWarmup,
    bool? done,
  }) =>
      SetRow(
        exerciseId: exerciseId,
        setNumber: setNumber,
        weightKg:
            identical(weightKg, _unset) ? this.weightKg : weightKg as double?,
        reps: identical(reps, _unset) ? this.reps : reps as int?,
        rpe: identical(rpe, _unset) ? this.rpe : rpe as double?,
        isWarmup: isWarmup ?? this.isWarmup,
        done: done ?? this.done,
      );

  Map<String, dynamic> toApi() => {
        'exerciseId': exerciseId,
        'setNumber': setNumber,
        if (reps != null) 'reps': reps,
        if (weightKg != null) 'weightKg': weightKg,
        if (rpe != null) 'rpe': rpe,
        'isWarmup': isWarmup,
        'completed': done,
      };
}

class WorkoutState {
  const WorkoutState({
    required this.today,
    required this.rows,
    required this.startedAt,
    this.sessionRef,
    this.queued = false,
    this.finishing = false,
    this.message,
  });

  final TodayData today;
  final List<SetRow> rows;
  final DateTime startedAt;
  final String? sessionRef;
  final bool queued, finishing;
  final String? message;

  ProgramDay get day => today.programDay!;
  int get doneCount => rows.where((r) => r.done).length;
  double get volumeKg => rows
      .where((r) => r.done)
      .fold(0.0, (sum, r) => sum + (r.weightKg ?? 0) * (r.reps ?? 0));

  WorkoutState copyWith({
    List<SetRow>? rows,
    String? sessionRef,
    bool? queued,
    bool? finishing,
    Object? message = _unset,
  }) =>
      WorkoutState(
        today: today,
        rows: rows ?? this.rows,
        startedAt: startedAt,
        sessionRef: sessionRef ?? this.sessionRef,
        queued: queued ?? this.queued,
        finishing: finishing ?? this.finishing,
        message: identical(message, _unset) ? this.message : message as String?,
      );
}

class FinishSummary {
  const FinishSummary({
    required this.title,
    required this.durationSec,
    required this.sets,
    required this.volumeKg,
    required this.queued,
  });
  final String title;
  final int durationSec, sets;
  final double volumeKg;
  final bool queued;
}

/// Builds one row per planned set, filled with what was already logged, else last
/// session's numbers, else the coach's targets.
List<SetRow> buildRows(TodayData today) {
  final day = today.programDay;
  if (day == null) return [];
  final logged = <String, Map<int, LoggedSet>>{};
  for (final s in today.session?.sets ?? const <LoggedSet>[]) {
    if (s.isWarmup) continue;
    (logged[s.exerciseId] ??= {})[s.setNumber] = s;
  }
  final rows = <SetRow>[];
  for (final ex in day.exercises) {
    final prev = today.previous[ex.exerciseId]?.sets ?? const <PreviousSet>[];
    final byNumber = {for (final p in prev) p.setNumber: p};
    final lastPrev = prev.isEmpty ? null : prev.last;
    final l = logged[ex.exerciseId] ?? const {};
    final total = [
      ex.targetSets,
      if (l.isNotEmpty) l.keys.reduce((a, b) => a > b ? a : b)
    ].reduce((a, b) => a > b ? a : b);
    for (var n = 1; n <= total; n++) {
      final got = l[n];
      final p = byNumber[n] ?? lastPrev;
      rows.add(SetRow(
        exerciseId: ex.exerciseId,
        setNumber: n,
        weightKg: got?.weightKg ?? p?.weightKg ?? ex.targetWeightKg,
        reps: got?.reps ?? p?.reps ?? ex.repsHint,
        rpe: got?.rpe,
        isWarmup: got?.isWarmup ?? false,
        done: got?.completed ?? false,
      ));
    }
  }
  return rows;
}

final workoutControllerProvider =
    NotifierProvider.autoDispose<WorkoutController, WorkoutState?>(
        WorkoutController.new);

class WorkoutController extends Notifier<WorkoutState?> {
  Future<void> _tail = Future.value();
  Timer? _saveDebounce;
  int? _pendingDebounceIndex;

  @override
  WorkoutState? build() {
    ref.onDispose(() => _saveDebounce?.cancel());
    return null;
  }

  /// Runs writes strictly one after another so a quick double tap can never
  /// race two session creations or reorder two saves.
  Future<T> _serial<T>(Future<T> Function() job) {
    final completer = Completer<T>();
    _tail = _tail.then((_) async {
      try {
        completer.complete(await job());
      } catch (e, st) {
        completer.completeError(e, st);
      }
    });
    return completer.future;
  }

  void load(TodayData today) {
    if (state != null || today.programDay == null) return;
    state = WorkoutState(
      today: today,
      rows: buildRows(today),
      startedAt: today.session?.startedAt ?? DateTime.now(),
      sessionRef: today.session?.id,
    );
  }

  void clearMessage() {
    final s = state;
    if (s != null && s.message != null) state = s.copyWith(message: null);
  }

  Map<String, dynamic> get _startBody {
    final t = state!.today;
    return {
      'scheduledDate': formatApiDate(t.date),
      'programDayId': t.programDay!.id
    };
  }

  void _replace(int i, SetRow row) {
    final s = state!;
    final rows = [...s.rows]..[i] = row;
    state = s.copyWith(rows: rows);
  }

  void setWeight(int i, double? v) {
    final row = state!.rows[i].copyWith(weightKg: v);
    _replace(i, row);
    if (row.done) _debouncedSave(i);
  }

  void setReps(int i, int? v) {
    final row = state!.rows[i].copyWith(reps: v);
    _replace(i, row);
    if (row.done) _debouncedSave(i);
  }

  void setRpe(int i, double? v) {
    final row = state!.rows[i].copyWith(rpe: v);
    _replace(i, row);
    if (row.done) _debouncedSave(i);
  }

  void toggleWarmup(int i) {
    final row = state!.rows[i];
    final next = row.copyWith(isWarmup: !row.isWarmup);
    _replace(i, next);
    if (next.done) _save(i, revertTo: row);
  }

  void addSet(String exerciseId) {
    final s = state;
    if (s == null) return;
    final exRows = s.rows.where((r) => r.exerciseId == exerciseId).toList();
    final last = exRows.isEmpty ? null : exRows.last;
    final nextNum = (last?.setNumber ?? 0) + 1;
    final inserted = SetRow(
      exerciseId: exerciseId,
      setNumber: nextNum,
      weightKg: last?.weightKg,
      reps: last?.reps,
      rpe: last?.rpe,
    );
    final lastIdx = s.rows.lastIndexWhere((r) => r.exerciseId == exerciseId);
    final rows = [...s.rows];
    if (lastIdx >= 0) {
      rows.insert(lastIdx + 1, inserted);
    } else {
      rows.add(inserted);
    }
    state = s.copyWith(rows: rows);
  }

  Future<void> removeLastSet(String exerciseId) async {
    final s = state;
    if (s == null) return;
    final exIndices = <int>[];
    for (var i = 0; i < s.rows.length; i++) {
      if (s.rows[i].exerciseId == exerciseId) exIndices.add(i);
    }
    if (exIndices.length <= 1) return;
    final idx = exIndices.last;
    final target = s.rows[idx];
    final rows = [...s.rows]..removeAt(idx);
    state = s.copyWith(rows: rows);
    final sessionId = s.sessionRef;
    if (sessionId != null) {
      try {
        await ref.read(apiProvider).delete(
            '/me/sessions/$sessionId/sets/$exerciseId/${target.setNumber}');
        ref.invalidate(todayProvider);
        ref.invalidate(scheduleProvider);
      } catch (e) {
        state = state?.copyWith(message: ApiException.wrap(e).message);
      }
    }
  }

  void _debouncedSave(int i) {
    final prev = _pendingDebounceIndex;
    _saveDebounce?.cancel();
    if (prev != null && prev != i) {
      unawaited(_save(prev));
    }
    _pendingDebounceIndex = i;
    _saveDebounce = Timer(const Duration(milliseconds: 500), () {
      _pendingDebounceIndex = null;
      unawaited(_save(i));
    });
  }

  /// Toggles a set. Returns the rest time to start when a set was just completed.
  int? toggleDone(int i) {
    final row = state!.rows[i];
    final nowDone = !row.done;
    _replace(i, row.copyWith(done: nowDone));
    _save(i, revertTo: row);
    if (!nowDone) return null;
    final ex = state!.day.exercises
        .where((e) => e.exerciseId == row.exerciseId)
        .firstOrNull;
    return ex?.restSeconds ?? 90;
  }

  /// Optimistic: the UI already shows the change; failures roll it back and explain.
  Future<void> _save(int i, {SetRow? revertTo}) {
    return _serial(() async {
      final repo = ref.read(clientRepoProvider);
      try {
        final s = state;
        if (s == null) return;
        final sessionRef =
            await repo.ensureSession(current: s.sessionRef, body: _startBody);
        state = state?.copyWith(sessionRef: sessionRef);
        final row = state!.rows[i];
        final r = await repo.saveSets(sessionRef, [row.toApi()]);
        ref.invalidate(todayProvider);
        ref.invalidate(scheduleProvider);
        if (r.queued) {
          state = state?.copyWith(queued: true);
          ref.invalidate(pendingOpsProvider);
          unawaited(ref.read(syncRunnerProvider).run());
        }
      } catch (e) {
        final err = ApiException.wrap(e);
        if (revertTo != null && state != null) _replace(i, revertTo);
        state = state?.copyWith(
            message: err.isOffline
                ? "No connection. That set wasn't saved."
                : err.message);
      }
    });
  }

  Future<FinishSummary?> finish(
      {int? rating, String? notes, int? durationSec}) {
    final pendingIdx = _pendingDebounceIndex;
    _saveDebounce?.cancel();
    _pendingDebounceIndex = null;
    return _serial(() async {
      final s = state;
      if (s == null) return null;
      state = s.copyWith(finishing: true, message: null);
      final repo = ref.read(clientRepoProvider);
      final secs =
          (durationSec ?? DateTime.now().difference(s.startedAt).inSeconds)
              .clamp(60, 6 * 3600);
      try {
        final sessionRef =
            await repo.ensureSession(current: s.sessionRef, body: _startBody);
        state = state?.copyWith(sessionRef: sessionRef);
        if (pendingIdx != null &&
            pendingIdx < state!.rows.length &&
            state!.rows[pendingIdx].done) {
          await repo.saveSets(sessionRef, [state!.rows[pendingIdx].toApi()]);
        }
        final r = await repo.finish(sessionRef, {
          'durationSec': secs,
          if (rating != null) 'rating': rating,
          if (notes != null && notes.trim().isNotEmpty) 'notes': notes.trim(),
        });
        final done = state!;
        _afterWrite();
        return FinishSummary(
          title: done.day.name,
          durationSec: secs,
          sets: done.doneCount,
          volumeKg: done.volumeKg,
          queued: r.queued,
        );
      } catch (e) {
        state = state?.copyWith(
            finishing: false, message: ApiException.wrap(e).message);
        return null;
      }
    });
  }

  Future<bool> skipWorkout({String? notes}) {
    _saveDebounce?.cancel();
    _pendingDebounceIndex = null;
    return _serial(() async {
      final s = state;
      if (s == null) return false;
      state = s.copyWith(finishing: true, message: null);
      final repo = ref.read(clientRepoProvider);
      try {
        final sessionRef =
            await repo.ensureSession(current: s.sessionRef, body: _startBody);
        await repo.skip(sessionRef, {
          if (notes != null && notes.trim().isNotEmpty) 'notes': notes.trim()
        });
        _afterWrite();
        return true;
      } catch (e) {
        state = state?.copyWith(
            finishing: false, message: ApiException.wrap(e).message);
        return false;
      }
    });
  }

  void _afterWrite() {
    ref.invalidate(todayProvider);
    ref.invalidate(scheduleProvider);
    ref.invalidate(pendingOpsProvider);
    unawaited(ref.read(syncRunnerProvider).run());
  }
}

// ----------------------------------------------------------------- rest timer

class RestState {
  const RestState({required this.endsAt, required this.totalSeconds});
  final DateTime endsAt;
  final int totalSeconds;
}

final restTimerProvider =
    NotifierProvider<RestTimer, RestState?>(RestTimer.new);

class RestTimer extends Notifier<RestState?> {
  @override
  RestState? build() => null;

  void start(int seconds) => state = RestState(
      endsAt: DateTime.now().add(Duration(seconds: seconds)),
      totalSeconds: seconds);

  void add(int seconds) {
    final s = state;
    if (s == null) return;
    state = RestState(
        endsAt: s.endsAt.add(Duration(seconds: seconds)),
        totalSeconds: s.totalSeconds + seconds);
  }

  void stop() => state = null;
}
