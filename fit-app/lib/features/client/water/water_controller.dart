import 'dart:async';
import 'dart:math' as math;

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/api/api_exception.dart';
import '../../../core/utils/dates.dart';
import '../../../core/utils/json.dart';
import '../../auth/session_controller.dart';
import '../data/client_providers.dart';
import '../progress/progress_providers.dart';

/// One tap on + or - changes the day's water by this much (litres).
const kWaterStep = 0.5;

/// The backend accepts 0 to 20 litres a day.
const kWaterMax = 20.0;

const kWaterGoals = <double>[1.5, 2.0, 2.5, 3.0, 3.5, 4.0, 4.5, 5.0];
const kDefaultWaterGoal = 3.0;

/// Rounds to the nearest half litre so float sums never drift (0.1 + 0.2 ...).
double roundToStep(double v) => (v / kWaterStep).round() * kWaterStep;

/// "2", "2.5" - no trailing ".0".
String formatLiters(double v) =>
    v == v.roundToDouble() ? v.toStringAsFixed(0) : v.toStringAsFixed(1);

class WaterState {
  const WaterState({
    required this.day,
    this.liters = 0,
    this.goal = kDefaultWaterGoal,
    this.loading = true,
    this.loaded = false,
    this.saving = false,
    this.error,
  });

  final DateTime day;
  final double liters, goal;

  /// [loaded] is true once today's real value came from the server. Until then
  /// the buttons stay off, so a tap can never overwrite a value we haven't seen.
  final bool loading, loaded, saving;
  final String? error;

  double get progress =>
      goal <= 0 ? 0 : (liters / goal).clamp(0.0, 1.0).toDouble();
  bool get reached => loaded && liters >= goal;
  double get remaining => math.max(0, goal - liters).toDouble();
  bool get canAdd => loaded && liters + kWaterStep <= goal + 1e-9;
  bool get canRemove => loaded && liters >= kWaterStep - 1e-9;

  WaterState copyWith({
    double? liters,
    double? goal,
    bool? loading,
    bool? loaded,
    bool? saving,
    String? error,
    bool clearError = false,
  }) =>
      WaterState(
        day: day,
        liters: liters ?? this.liters,
        goal: goal ?? this.goal,
        loading: loading ?? this.loading,
        loaded: loaded ?? this.loaded,
        saving: saving ?? this.saving,
        error: clearError ? null : (error ?? this.error),
      );
}

final waterProvider =
    NotifierProvider<WaterController, WaterState>(WaterController.new);

/// Today's water, stored in the daily log (`waterLiters`).
///
/// Taps update the screen at once; the value is sent 600 ms after the last tap,
/// so ten quick taps make one request. If saving fails the number goes back to
/// the last value the server confirmed and the card says so.
class WaterController extends Notifier<WaterState> {
  Timer? _debounce;
  double _saved = 0;
  int _gen = 0;
  String _userId = '';

  @override
  WaterState build() {
    // Rebuilt when the effective user changes (client <-> coach viewing as client).
    _userId = ref.watch(sessionProvider.select((s) => s.user?.id ?? ''));
    ref.onDispose(() => _debounce?.cancel());
    final day = dateOnly(DateTime.now());
    Future.microtask(() => _load(day));
    return WaterState(day: day);
  }

  /// Fetch today's value again (pull to refresh, app resume, a new day).
  /// A tap still waiting to be sent is sent first, so a refresh never loses it.
  Future<void> reload() async {
    final pending = _debounce?.isActive ?? false;
    _debounce?.cancel();
    if (pending && state.loaded) await _save(state.liters, state.day);
    if (!ref.mounted) return;
    await _load(dateOnly(DateTime.now()));
  }

  Future<void> _load(DateTime day) async {
    final gen = ++_gen;
    if (!ref.mounted) return;
    final prev = state;
    // Same day and already known: keep showing it (and keep the buttons on) while refreshing.
    final keep = prev.loaded && prev.day == day;
    state = keep
        ? prev.copyWith(loading: true, clearError: true)
        : WaterState(day: day, goal: prev.goal);
    final goal = await _readGoal();
    if (!ref.mounted || gen != _gen) return;
    try {
      final d = formatApiDate(day);
      final r = await ref
          .read(apiProvider)
          .get('/me/daily-logs', query: {'from': d, 'to': d});
      if (!ref.mounted || gen != _gen) return;
      final log = jlist(r.data)
          .where((l) => (js(l['logDate']) ?? '').startsWith(d))
          .firstOrNull;
      _saved = roundToStep(jd(log?['waterLiters']) ?? 0);
      state = WaterState(
          day: day, liters: _saved, goal: goal, loading: false, loaded: true);
    } catch (e) {
      if (!ref.mounted || gen != _gen) return;
      final msg = ApiException.wrap(e).message;
      state = keep
          ? state.copyWith(
              goal: goal, loading: false, error: "Couldn't refresh. $msg")
          : WaterState(
              day: day, goal: goal, loading: false, loaded: false, error: msg);
    }
  }

  void add() => _change(kWaterStep);
  void remove() => _change(-kWaterStep);

  void _change(double delta) {
    final s = state;
    if (!s.loaded) return;

    // The app was left open past midnight: start the new day from the server.
    final today = dateOnly(DateTime.now());
    if (today != s.day) {
      unawaited(reload());
      return;
    }

    if (delta > 0 && s.liters >= s.goal - 1e-9) return;
    final upper = delta > 0 ? s.goal : kWaterMax;
    final next = roundToStep((s.liters + delta).clamp(0.0, upper).toDouble());
    if (next == s.liters) return;
    state = s.copyWith(liters: next, saving: true, clearError: true);
    _debounce?.cancel();
    _debounce =
        Timer(const Duration(milliseconds: 600), () => _save(next, s.day));
  }

  Future<void> _save(double value, DateTime day) async {
    final gen = _gen;
    if (!ref.mounted) return;
    try {
      await ref.read(apiProvider).put('/me/daily-logs', body: {
        'logDate': formatApiDate(day),
        'waterLiters': value,
      });
      if (!ref.mounted || gen != _gen) return;
      _saved = value;
      // A newer tap may be waiting to send; it will finish the "saving" state.
      if (state.liters == value) state = state.copyWith(saving: false);
      ref.invalidate(dailyLogsProvider);
    } catch (e) {
      if (!ref.mounted || gen != _gen) return;
      if (state.liters != value) return; // a newer value is about to be sent
      state = state.copyWith(
        liters: _saved,
        saving: false,
        error: 'Not saved. ${ApiException.wrap(e).message}',
      );
    }
  }

  void dismissError() {
    if (state.error != null) state = state.copyWith(clearError: true);
  }

  Future<void> setGoal(double goal) async {
    state = state.copyWith(goal: goal);
    await ref.read(localStoreProvider).write(_goalKey, goal.toString());
  }

  String get _goalKey => 'water.goal.$_userId';

  Future<double> _readGoal() async {
    final raw = await ref.read(localStoreProvider).read(_goalKey);
    final g = double.tryParse(raw ?? '');
    return (g != null && g > 0 && g <= kWaterMax) ? g : kDefaultWaterGoal;
  }
}
