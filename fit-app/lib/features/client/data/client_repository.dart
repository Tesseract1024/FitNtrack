import 'dart:convert';

import '../../../core/api/api_client.dart';
import '../../../core/api/api_exception.dart';
import '../../../core/storage/local_store.dart';
import '../../../core/utils/dates.dart';
import '../models/client_models.dart';
import 'write_queue.dart';

class Cached<T> {
  const Cached(this.value, {this.fromCache = false});
  final T value;

  /// True when the network was unreachable and this is the last saved copy.
  final bool fromCache;
}

class SaveResult {
  const SaveResult({required this.queued});

  /// True when the write was kept on the device to sync later.
  final bool queued;
}

/// Everything the client screens read and write through `/me/**`.
/// One instance per effective user (client, or the coach acting as one).
class ClientRepository {
  ClientRepository({
    required this.api,
    required this.store,
    required this.userId,
    required this.canQueue,
  }) : queue = WriteQueue(store, userId, api);

  final Api api;
  final LocalStore store;
  final String userId;

  /// Offline queueing is disabled while the coach acts as a client, so a write
  /// made "as the client" can never be replayed later under the wrong session.
  final bool canQueue;
  final WriteQueue queue;

  // ----------------------------------------------------------------- reads --

  Future<Cached<T>> _cached<T>(
    String key,
    Future<ApiResult> Function() fetch,
    T Function(dynamic data) parse,
  ) async {
    final storeKey = 'cache.$userId.$key';
    try {
      final r = await fetch();
      await store.write(storeKey, jsonEncode(r.data));
      return Cached(parse(r.data));
    } on ApiException catch (e) {
      if (!e.isOffline) rethrow;
      final raw = await store.read(storeKey);
      if (raw == null) rethrow;
      return Cached(parse(jsonDecode(raw)), fromCache: true);
    }
  }

  Future<Cached<TodayData>> today() => _cached(
        'today',
        () => api.get('/me/workouts/today'),
        (d) => TodayData.fromJson(Map<String, dynamic>.from(d as Map)),
      );

  Future<Cached<ProgramData?>> program() => _cached(
        'program',
        () => api.get('/me/program'),
        (d) => d is Map
            ? ProgramData.fromJson(Map<String, dynamic>.from(d))
            : null,
      );

  Future<Cached<List<ScheduleEntry>>> schedule(DateTime from, DateTime to) =>
      _cached(
        'schedule',
        () => api.get('/me/schedule',
            query: {'from': formatApiDate(from), 'to': formatApiDate(to)}),
        (d) => (d as List)
            .whereType<Map>()
            .map((e) => ScheduleEntry.fromJson(Map<String, dynamic>.from(e)))
            .toList(),
      );

  Future<SessionData> session(String id) async {
    final r = await api.get('/me/sessions/$id');
    return SessionData.fromJson(r.map);
  }

  // ---------------------------------------------------------------- writes --

  /// Returns the session reference (real id, or `local:` key when offline).
  Future<String> ensureSession(
      {required String? current, required Map<String, dynamic> body}) async {
    if (current != null) return current;
    try {
      final r = await api.post('/me/sessions', body: body);
      return r.map['id'] as String;
    } on ApiException catch (e) {
      if (canQueue && isRetryable(e)) {
        final key = queue.newLocalSessionKey();
        await queue.enqueue(QueuedOp(
            id: queue.newId(),
            type: 'start',
            payload: {'localKey': key, 'body': body}));
        return key;
      }
      rethrow;
    }
  }

  Future<SaveResult> saveSets(
      String sessionRef, List<Map<String, dynamic>> sets) async {
    // If anything is already queued, queue behind it so an older write can never
    // overwrite a newer one when the queue drains.
    if (sessionRef.startsWith('local:') || await queue.hasPending()) {
      await queue.enqueue(QueuedOp(
          id: queue.newId(),
          type: 'sets',
          payload: {'sessionRef': sessionRef, 'sets': sets}));
      return const SaveResult(queued: true);
    }
    try {
      await api.put('/me/sessions/$sessionRef/sets', body: {'sets': sets});
      return const SaveResult(queued: false);
    } on ApiException catch (e) {
      if (canQueue && isRetryable(e)) {
        await queue.enqueue(QueuedOp(
            id: queue.newId(),
            type: 'sets',
            payload: {'sessionRef': sessionRef, 'sets': sets}));
        return const SaveResult(queued: true);
      }
      rethrow;
    }
  }

  Future<SaveResult> finish(String sessionRef, Map<String, dynamic> body) =>
      _terminal('complete', sessionRef, body);

  Future<SaveResult> skip(String sessionRef, Map<String, dynamic> body) =>
      _terminal('skip', sessionRef, body);

  Future<SaveResult> _terminal(
      String type, String sessionRef, Map<String, dynamic> body) async {
    final op = QueuedOp(
        id: queue.newId(),
        type: type,
        payload: {'sessionRef': sessionRef, 'body': body});
    if (sessionRef.startsWith('local:') || await queue.hasPending()) {
      await queue.enqueue(op);
      return const SaveResult(queued: true);
    }
    try {
      await api.post('/me/sessions/$sessionRef/$type', body: body);
      return const SaveResult(queued: false);
    } on ApiException catch (e) {
      if (canQueue && isRetryable(e)) {
        await queue.enqueue(op);
        return const SaveResult(queued: true);
      }
      rethrow;
    }
  }
}
