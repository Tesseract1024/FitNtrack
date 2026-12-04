import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/storage/local_store.dart';
import '../../../core/utils/dates.dart';
import '../../auth/session_controller.dart';
import '../models/client_models.dart';
import 'client_repository.dart';
import 'write_queue.dart';

final localStoreProvider = Provider<LocalStore>((ref) => PrefsLocalStore());

/// Rebuilt whenever the effective user changes (client <-> coach acting as client),
/// so cached data and the write queue can never leak between people.
final clientRepoProvider = Provider<ClientRepository>((ref) {
  final who = ref.watch(
      sessionProvider.select((s) => (s.user?.id ?? '', s.isImpersonating)));
  return ClientRepository(
    api: ref.watch(apiProvider),
    store: ref.watch(localStoreProvider),
    userId: who.$1,
    canQueue: !who.$2,
  );
});

final todayProvider = FutureProvider.autoDispose<Cached<TodayData>>((ref) {
  return ref.watch(clientRepoProvider).today();
});

final programProvider = FutureProvider.autoDispose<Cached<ProgramData?>>((ref) {
  return ref.watch(clientRepoProvider).program();
});

/// 5 weeks back to 1 week ahead: feeds the streak, the week strip and the Workouts tab.
final scheduleProvider =
    FutureProvider.autoDispose<Cached<List<ScheduleEntry>>>((ref) {
  final today = dateOnly(DateTime.now());
  return ref.watch(clientRepoProvider).schedule(
        today.subtract(const Duration(days: 34)),
        today.add(const Duration(days: 7)),
      );
});

final pendingOpsProvider = FutureProvider.autoDispose<int>((ref) {
  return ref.watch(clientRepoProvider).queue.pendingCount();
});

/// Drains the offline queue. Called on app resume, reconnect and after saves.
class SyncRunner {
  SyncRunner(this._ref);
  final Ref _ref;

  Future<FlushResult?> run() async {
    if (!_ref.read(sessionProvider).isSignedIn) return null;
    final result = await _ref.read(clientRepoProvider).queue.flush();
    _ref.invalidate(pendingOpsProvider);
    if (result.synced > 0) {
      _ref.invalidate(todayProvider);
      _ref.invalidate(scheduleProvider);
    }
    return result;
  }
}

final syncRunnerProvider = Provider<SyncRunner>((ref) => SyncRunner(ref));
