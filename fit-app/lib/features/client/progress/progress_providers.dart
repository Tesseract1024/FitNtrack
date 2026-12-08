import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/utils/json.dart';
import '../../auth/session_controller.dart';
import 'progress_models.dart';

final weightTrendProvider =
    FutureProvider.autoDispose<WeightTrend>((ref) async {
  ref.watch(sessionProvider.select((s) => s.user?.id));
  final r = await ref.watch(apiProvider).get('/me/progress/weight');
  return WeightTrend.fromJson(jmap(r.data) ?? const {});
});

final measurementsProvider =
    FutureProvider.autoDispose<List<Measurement>>((ref) async {
  ref.watch(sessionProvider.select((s) => s.user?.id));
  final r = await ref.watch(apiProvider).get('/me/measurements');
  return jlist(r.data).map(Measurement.fromJson).toList();
});

final dailyLogsProvider =
    FutureProvider.autoDispose<List<DailyLog>>((ref) async {
  ref.watch(sessionProvider.select((s) => s.user?.id));
  final r = await ref.watch(apiProvider).get('/me/daily-logs');
  return jlist(r.data).map(DailyLog.fromJson).toList();
});

final weeklyLogProvider =
    FutureProvider.autoDispose<({String weekStart, String weekEnd, DailyLog? log})>(
        (ref) async {
  ref.watch(sessionProvider.select((s) => s.user?.id));
  final r = await ref.watch(apiProvider).get('/me/weekly-log');
  final map = jmap(r.data) ?? const {};
  final rawLog = jmap(map['log']);
  return (
    weekStart: js(map['weekStart']) ?? '',
    weekEnd: js(map['weekEnd']) ?? '',
    log: rawLog == null ? null : DailyLog.fromJson(rawLog),
  );
});

final progressPhotosProvider =
    FutureProvider.autoDispose<List<ProgressPhoto>>((ref) async {
  ref.watch(sessionProvider.select((s) => s.user?.id));
  final r = await ref.watch(apiProvider).get('/me/photos');
  return jlist(r.data).map(ProgressPhoto.fromJson).toList();
});
