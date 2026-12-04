import 'dart:async';
import 'dart:math' as math;

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/api/api_exception.dart';
import '../../../core/utils/dates.dart';
import '../../../core/utils/json.dart';
import '../../auth/session_controller.dart';
import '../data/client_providers.dart';
import '../progress/progress_providers.dart';
import 'phone_steps.dart';

const kDefaultStepGoal = 6000;
const kStepGoals = <int>[
  3000,
  4000,
  5000,
  6000,
  7000,
  8000,
  10000,
  12000,
  15000
];

/// Average walking stride, used only for the "about x km" estimate.
const kStrideMeters = 0.762;
double kmForSteps(int steps) => steps * kStrideMeters / 1000;

/// "6,462"
String groupThousands(int n) {
  final s = n.abs().toString();
  final b = StringBuffer(n < 0 ? '-' : '');
  for (var i = 0; i < s.length; i++) {
    if (i > 0 && (s.length - i) % 3 == 0) b.write(',');
    b.write(s[i]);
  }
  return b.toString();
}

final phoneStepsProvider = Provider<PhoneSteps>((ref) => PhoneSteps());

class StepsState {
  const StepsState({
    required this.today,
    required this.from,
    this.days = const {},
    this.goal = kDefaultStepGoal,
    this.phone = PhoneStepsStatus.unsupported,
    this.viewOnly = false,
    this.loading = true,
    this.loaded = false,
    this.connecting = false,
    this.updatedAt,
    this.error,
  });

  final DateTime today;

  /// Earliest day loaded so far (older months load on demand).
  final DateTime from;

  /// Steps per calendar day: the phone's count when connected, else the daily log.
  final Map<DateTime, int> days;
  final int goal;
  final PhoneStepsStatus phone;

  /// The coach is viewing this client: show saved numbers only, never read this phone.
  final bool viewOnly;
  final bool loading, loaded, connecting;
  final DateTime? updatedAt;
  final String? error;

  bool get usingPhone => phone == PhoneStepsStatus.ready && !viewOnly;
  int get todaySteps => stepsOn(today);
  int stepsOn(DateTime d) => days[dateOnly(d)] ?? 0;
  double progressOn(DateTime d) =>
      goal <= 0 ? 0 : math.min(stepsOn(d) / goal, 1.0);
  bool reachedOn(DateTime d) => stepsOn(d) >= goal && goal > 0;

  StepsState copyWith({
    DateTime? from,
    Map<DateTime, int>? days,
    int? goal,
    PhoneStepsStatus? phone,
    bool? loading,
    bool? loaded,
    bool? connecting,
    DateTime? updatedAt,
    String? error,
    bool clearError = false,
  }) =>
      StepsState(
        today: today,
        from: from ?? this.from,
        days: days ?? this.days,
        goal: goal ?? this.goal,
        phone: phone ?? this.phone,
        viewOnly: viewOnly,
        loading: loading ?? this.loading,
        loaded: loaded ?? this.loaded,
        connecting: connecting ?? this.connecting,
        updatedAt: updatedAt ?? this.updatedAt,
        error: clearError ? null : (error ?? this.error),
      );
}

final stepsProvider =
    NotifierProvider<StepsController, StepsState>(StepsController.new);

/// Daily steps for the signed-in client.
///
/// With Health Connect / Apple Health allowed, the phone is the source and the
/// last week is copied into the daily log (`steps`) so the coach sees it too.
/// Without it, the numbers come from the daily log the client fills in by hand.
class StepsController extends Notifier<StepsState> {
  String _userId = '';
  int _gen = 0;
  final Map<DateTime, int> _server = {};
  DateTime? _lastTodaySync;

  static const _initialDays = 42; // six weeks: this month plus the week strip

  @override
  StepsState build() {
    _userId = ref.watch(sessionProvider.select((s) => s.user?.id ?? ''));
    final viewOnly =
        ref.watch(sessionProvider.select((s) => s.isImpersonating));
    _server.clear();
    _lastTodaySync = null;
    final today = dateOnly(DateTime.now());
    Future.microtask(_load);
    return StepsState(
        today: today,
        from: today.subtract(const Duration(days: _initialDays - 1)),
        viewOnly: viewOnly);
  }

  PhoneSteps get _phone => ref.read(phoneStepsProvider);

  /// Everything again: pull to refresh, app resume, a new day.
  Future<void> reload() => _load();

  Future<void> _load() async {
    final gen = ++_gen;
    if (!ref.mounted) return;
    final today = dateOnly(DateTime.now());
    final from = today.subtract(const Duration(days: _initialDays - 1));
    final prev = state;
    final sameDay = prev.today == today;
    state = sameDay
        ? prev.copyWith(loading: true, clearError: true)
        : StepsState(
            today: today,
            from: from,
            goal: prev.goal,
            phone: prev.phone,
            viewOnly: prev.viewOnly);

    final goal = await _readGoal();
    if (!ref.mounted || gen != _gen) return;

    String? error;
    try {
      await _fetchServer(from, today);
    } catch (e) {
      error = ApiException.wrap(e).message;
    }
    if (!ref.mounted || gen != _gen) return;

    var phone = PhoneStepsStatus.unsupported;
    var fromPhone = <DateTime, int>{};
    if (!state.viewOnly) {
      _phone.iosAsked =
          (await ref.read(localStoreProvider).read(_askedKey)) == '1';
      phone = await _phone.status();
      if (phone == PhoneStepsStatus.ready)
        fromPhone = await _phone.dailySteps(from, today);
    }
    if (!ref.mounted || gen != _gen) return;

    state = state.copyWith(
      from: sameDay && prev.from.isBefore(from) ? prev.from : from,
      days: _merge(fromPhone),
      goal: goal,
      phone: phone,
      loading: false,
      loaded: true,
      updatedAt: DateTime.now(),
      error: error,
      clearError: error == null,
    );
    if (fromPhone.isNotEmpty) unawaited(_syncToLog(fromPhone, today));
  }

  /// Quick refresh of today only (the Home ring polls this while visible).
  Future<void> refreshToday() async {
    final s = state;
    if (!s.loaded || s.loading) return;
    final today = dateOnly(DateTime.now());
    if (today != s.today) return _load();
    if (!s.usingPhone) return;
    final gen = _gen;
    final m = await _phone.dailySteps(today, today);
    if (!ref.mounted || gen != _gen) return;
    final n = m[today] ?? 0;
    if (n == s.todaySteps) {
      state = state.copyWith(updatedAt: DateTime.now());
      return;
    }
    state = state
        .copyWith(days: {...state.days, today: n}, updatedAt: DateTime.now());
    // Keep the coach's view close behind without sending on every tick.
    final last = _lastTodaySync;
    if (last == null ||
        DateTime.now().difference(last) > const Duration(minutes: 3)) {
      unawaited(_syncToLog({today: n}, today));
    }
  }

  /// Loads older days so a past month can be shown in full.
  Future<void> ensureLoadedFrom(DateTime day) async {
    final want = dateOnly(day);
    final s = state;
    if (!s.loaded || !want.isBefore(s.from)) return;
    final gen = _gen;
    final to = s.from.subtract(const Duration(days: 1));
    state = s.copyWith(loading: true);
    try {
      await _fetchServer(want, to);
      var fromPhone = <DateTime, int>{};
      if (state.usingPhone) fromPhone = await _phone.dailySteps(want, to);
      if (!ref.mounted || gen != _gen) return;
      state = state.copyWith(
          from: want,
          days: {
            ...state.days,
            ..._merge(fromPhone, only: (d) => !d.isAfter(to))
          },
          loading: false);
    } catch (e) {
      if (!ref.mounted || gen != _gen) return;
      state =
          state.copyWith(loading: false, error: ApiException.wrap(e).message);
    }
  }

  /// Turns on automatic steps (asks the system), or opens the Health Connect store page.
  Future<void> connect() async {
    if (state.viewOnly || state.connecting) return;
    if (state.phone == PhoneStepsStatus.needsHealthConnect) {
      await _phone.installHealthConnect();
      return;
    }
    state = state.copyWith(connecting: true);
    await _phone.requestAccess();
    await ref.read(localStoreProvider).write(_askedKey, '1');
    if (!ref.mounted) return;
    state = state.copyWith(connecting: false);
    await _load();
  }

  Future<void> setGoal(int goal) async {
    state = state.copyWith(goal: goal);
    await ref.read(localStoreProvider).write(_goalKey, goal.toString());
  }

  // ---------------------------------------------------------------- private

  Future<void> _fetchServer(DateTime from, DateTime to) async {
    final r = await ref.read(apiProvider).get('/me/daily-logs',
        query: {'from': formatApiDate(from), 'to': formatApiDate(to)});
    for (final l in jlist(r.data)) {
      final date = js(l['logDate']);
      final steps = ji(l['steps']);
      if (date == null) continue;
      final d = parseDateOnly(date);
      if (steps != null) {
        _server[d] = steps;
      } else {
        _server.remove(d);
      }
    }
  }

  /// Phone wins for a day it has a count for; otherwise the saved log value.
  Map<DateTime, int> _merge(Map<DateTime, int> fromPhone,
      {bool Function(DateTime d)? only}) {
    final out = <DateTime, int>{};
    for (final e in _server.entries) {
      if (only == null || only(e.key)) out[e.key] = e.value;
    }
    for (final e in fromPhone.entries) {
      if (only == null || only(e.key)) out[e.key] = e.value;
    }
    return out;
  }

  /// Copies phone counts for the last 7 days into the daily log when they differ.
  Future<void> _syncToLog(Map<DateTime, int> fromPhone, DateTime today) async {
    if (state.viewOnly) return;
    final oldest = today.subtract(const Duration(days: 6));
    final api = ref.read(apiProvider);
    var changed = false;
    for (final e in fromPhone.entries) {
      if (e.key.isBefore(oldest) || e.key.isAfter(today)) continue;
      final value = math.min(e.value, 200000);
      if (_server[e.key] == value) continue;
      try {
        await api.put('/me/daily-logs',
            body: {'logDate': formatApiDate(e.key), 'steps': value});
        _server[e.key] = value;
        changed = true;
      } catch (_) {
        // Offline or a hiccup: the next refresh tries again.
      }
      if (!ref.mounted) return;
    }
    if (fromPhone.containsKey(today)) _lastTodaySync = DateTime.now();
    if (changed && ref.mounted) ref.invalidate(dailyLogsProvider);
  }

  String get _goalKey => 'steps.goal.$_userId';
  String get _askedKey => 'steps.iosAsked';

  Future<int> _readGoal() async {
    final raw = await ref.read(localStoreProvider).read(_goalKey);
    final g = int.tryParse(raw ?? '');
    return (g != null && g >= 500 && g <= 100000) ? g : kDefaultStepGoal;
  }
}
