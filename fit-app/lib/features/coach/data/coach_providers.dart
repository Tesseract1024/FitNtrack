import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/utils/json.dart';
import '../../auth/session_controller.dart';
import 'coach_models.dart';

/// Everything is keyed on the signed-in coach so nothing survives a sign-out.
void _scope(Ref ref) => ref.watch(sessionProvider.select((s) => s.user?.id));

final overviewProvider = FutureProvider.autoDispose<Overview>((ref) async {
  _scope(ref);
  final r = await ref.watch(apiProvider).get('/admin/dashboard/overview');
  return Overview.fromJson(r.map);
});

final activityProvider =
    FutureProvider.autoDispose<List<ActivityEvent>>((ref) async {
  _scope(ref);
  final r = await ref
      .watch(apiProvider)
      .get('/admin/dashboard/activity', query: {'limit': 20});
  return jlist(r.data).map(ActivityEvent.fromJson).toList();
});

/// (status, search). Status '' means everyone; 'DELETED' fetches deleted accounts.
final clientsProvider = FutureProvider.autoDispose
    .family<List<ClientSummary>, (String, String)>((ref, q) async {
  _scope(ref);
  final path = q.$1 == 'DELETED' ? '/admin/clients/deleted' : '/admin/clients';
  final r = await ref.watch(apiProvider).get(path, query: {
    'pageSize': 100,
    if (q.$1.isNotEmpty && q.$1 != 'DELETED') 'status': q.$1,
    if (q.$2.trim().isNotEmpty) 'search': q.$2.trim(),
  });
  return jlist(r.data).map(ClientSummary.fromJson).toList();
});

final clientOverviewProvider =
    FutureProvider.autoDispose.family<ClientOverview, String>((ref, id) async {
  _scope(ref);
  final r = await ref.watch(apiProvider).get('/admin/dashboard/clients/$id');
  return ClientOverview.fromJson(r.map);
});

final clientNotesProvider =
    FutureProvider.autoDispose.family<List<CoachNote>, String>((ref, id) async {
  _scope(ref);
  final r = await ref.watch(apiProvider).get('/admin/clients/$id/notes');
  return jlist(r.data).map(CoachNote.fromJson).toList();
});

final clientDailyLogsProvider = FutureProvider.autoDispose
    .family<List<ClientDailyLog>, String>((ref, id) async {
  _scope(ref);
  final r = await ref.watch(apiProvider).get('/admin/clients/$id/daily-logs');
  return jlist(r.data).map(ClientDailyLog.fromJson).toList()
    ..sort((a, b) => b.date.compareTo(a.date));
});

final clientPainReportsProvider = FutureProvider.autoDispose
    .family<List<CoachPainReport>, String>((ref, id) async {
  _scope(ref);
  final r = await ref
      .watch(apiProvider)
      .get('/admin/clients/$id/pain-reports', query: {'pageSize': 30});
  return jlist(r.data).map(CoachPainReport.fromJson).toList();
});

final clientPhotosProvider = FutureProvider.autoDispose
    .family<List<ClientPhoto>, String>((ref, id) async {
  _scope(ref);
  final r = await ref.watch(apiProvider).get('/admin/clients/$id/photos');
  return jlist(r.data).map(ClientPhoto.fromJson).toList();
});

final clientSessionsProvider = FutureProvider.autoDispose
    .family<List<CoachSessionDetail>, String>((ref, id) async {
  _scope(ref);
  final r = await ref.watch(apiProvider).get('/admin/clients/$id/sessions');
  return jlist(r.data).map(CoachSessionDetail.fromJson).toList();
});

final coachSessionDetailProvider = FutureProvider.autoDispose
    .family<CoachSessionBreakdown, String>((ref, sessionId) async {
  _scope(ref);
  final r = await ref.watch(apiProvider).get('/admin/sessions/$sessionId');
  return CoachSessionBreakdown.fromJson(r.map);
});

final coachExerciseHistoryProvider = FutureProvider.autoDispose
    .family<Map<String, dynamic>, (String, String)>((ref, q) async {
  _scope(ref);
  final r = await ref
      .watch(apiProvider)
      .get('/admin/clients/${q.$1}/exercises/${q.$2}/history');
  return r.map;
});

final clientSubmissionsProvider = FutureProvider.autoDispose
    .family<List<Submission>, String>((ref, id) async {
  _scope(ref);
  final r = await ref.watch(apiProvider).get('/admin/checkins/submissions',
      query: {'clientId': id, 'pageSize': 30});
  return jlist(r.data).map(Submission.fromJson).toList();
});

final reviewQueueProvider =
    FutureProvider.autoDispose<List<Submission>>((ref) async {
  _scope(ref);
  final r = await ref.watch(apiProvider).get('/admin/checkins/submissions',
      query: {'unreviewed': 'true', 'pageSize': 50});
  return jlist(r.data).map(Submission.fromJson).toList();
});

final submissionProvider =
    FutureProvider.autoDispose.family<Submission, String>((ref, id) async {
  _scope(ref);
  final r = await ref.watch(apiProvider).get('/admin/checkins/submissions/$id');
  return Submission.fromJson(r.map);
});

final programsProvider = FutureProvider.autoDispose
    .family<List<ProgramSummary>, String>((ref, search) async {
  _scope(ref);
  final r = await ref.watch(apiProvider).get('/admin/programs', query: {
    'kind': 'TEMPLATE',
    'pageSize': 100,
    if (search.trim().isNotEmpty) 'search': search.trim(),
  });
  return jlist(r.data).map(ProgramSummary.fromJson).toList();
});

final programDetailProvider =
    FutureProvider.autoDispose.family<ProgramDetail, String>((ref, id) async {
  _scope(ref);
  final r = await ref.watch(apiProvider).get('/admin/programs/$id');
  return ProgramDetail.fromJson(r.map);
});

final exercisesProvider = FutureProvider.autoDispose
    .family<List<ExerciseItem>, String>((ref, search) async {
  _scope(ref);
  final r = await ref.watch(apiProvider).get('/admin/exercises', query: {
    'pageSize': 100,
    if (search.trim().isNotEmpty) 'search': search.trim(),
  });
  return jlist(r.data).map(ExerciseItem.fromJson).toList();
});

/// After any change to a client, refresh everything that shows them.
void invalidateClient(WidgetRef ref, String id) {
  ref.invalidate(clientOverviewProvider(id));
  ref.invalidate(clientsProvider);
  ref.invalidate(overviewProvider);
}
