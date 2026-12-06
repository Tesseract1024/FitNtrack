import 'dart:convert';

import '../../../core/api/api_client.dart';
import '../../../core/api/api_exception.dart';
import '../../../core/storage/local_store.dart';

/// One pending write. `type`: start | sets | complete | skip.
class QueuedOp {
  QueuedOp({required this.id, required this.type, required this.payload});
  final String id, type;
  final Map<String, dynamic> payload;

  Map<String, dynamic> toJson() => {'id': id, 'type': type, 'payload': payload};
  factory QueuedOp.fromJson(Map<String, dynamic> j) => QueuedOp(
        id: j['id'] as String,
        type: j['type'] as String,
        payload: Map<String, dynamic>.from(j['payload'] as Map),
      );
}

class FlushResult {
  const FlushResult({this.synced = 0, this.remaining = 0, this.dropped = 0});
  final int synced, remaining, dropped;
}

bool isRetryable(ApiException e) {
  final s = e.statusCode;
  return s == null || s >= 500 || s == 429 || s == 401;
}

/// Offline-friendly writes for workout logging, scoped to one user.
///
/// Why this is safe from duplicates: starting a program-day session resumes the
/// existing one on the server, set writes are upserts by (exercise, setNumber),
/// and every op is removed only after the server confirmed it. A session created
/// offline gets a `local:` key that is mapped to the real id on sync.
class WriteQueue {
  WriteQueue(this._store, this.userId, this._api);
  final LocalStore _store;
  final String userId;
  final Api _api;

  bool _flushing = false;
  int _counter = 0;

  String get _key => 'queue.$userId';
  String get _mapKey => 'queue.map.$userId';

  String newId() => '${DateTime.now().microsecondsSinceEpoch}-${_counter++}';
  String newLocalSessionKey() => 'local:${newId()}';

  Future<List<QueuedOp>> load() async {
    final raw = await _store.read(_key);
    if (raw == null) return [];
    try {
      return (jsonDecode(raw) as List)
          .map((e) => QueuedOp.fromJson(Map<String, dynamic>.from(e as Map)))
          .toList();
    } catch (_) {
      return [];
    }
  }

  Future<void> _save(List<QueuedOp> ops) async {
    if (ops.isEmpty) {
      await _store.delete(_key);
    } else {
      await _store.write(_key, jsonEncode(ops.map((o) => o.toJson()).toList()));
    }
  }

  Future<Map<String, String>> _loadMap() async {
    final raw = await _store.read(_mapKey);
    if (raw == null) return {};
    try {
      return Map<String, String>.from(jsonDecode(raw) as Map);
    } catch (_) {
      return {};
    }
  }

  Future<int> pendingCount() async => (await load()).length;
  Future<bool> hasPending() async => (await pendingCount()) > 0;

  Future<void> enqueue(QueuedOp op) async {
    final ops = await load();
    // Keep the queue small: consecutive set writes for one session merge, newest wins.
    if (op.type == 'sets' &&
        ops.isNotEmpty &&
        ops.last.type == 'sets' &&
        ops.last.payload['sessionRef'] == op.payload['sessionRef']) {
      final merged = <String, Map<String, dynamic>>{};
      for (final s in [
        ...(ops.last.payload['sets'] as List),
        ...(op.payload['sets'] as List)
      ]) {
        final m = Map<String, dynamic>.from(s as Map);
        merged['${m['exerciseId']}#${m['setNumber']}'] = m;
      }
      ops[ops.length - 1] = QueuedOp(id: ops.last.id, type: 'sets', payload: {
        'sessionRef': op.payload['sessionRef'],
        'sets': merged.values.toList(),
      });
    } else {
      ops.add(op);
    }
    await _save(ops);
  }

  /// Sends pending writes in order. Stops at the first network/server problem
  /// (retry later); drops an op the server rejects as invalid so it cannot block the rest.
  Future<FlushResult> flush() async {
    if (_flushing) return FlushResult(remaining: await pendingCount());
    _flushing = true;
    var synced = 0, dropped = 0;
    try {
      var ops = await load();
      final map = await _loadMap();
      while (ops.isNotEmpty) {
        final op = ops.first;
        try {
          await _run(op, map);
          synced++;
        } on ApiException catch (e) {
          if (isRetryable(e)) break;
          dropped++; // rejected: re-sending the same thing will never work
        } catch (_) {
          dropped++;
        }
        ops = ops.sublist(1);
        await _save(ops);
        await _store.write(_mapKey, jsonEncode(map));
      }
      return FlushResult(
          synced: synced, remaining: ops.length, dropped: dropped);
    } finally {
      _flushing = false;
    }
  }

  String? _resolve(String ref, Map<String, String> map) =>
      ref.startsWith('local:') ? map[ref] : ref;

  Future<void> _run(QueuedOp op, Map<String, String> map) async {
    switch (op.type) {
      case 'start':
        final r = await _api.post('/me/sessions', body: op.payload['body']);
        map[op.payload['localKey'] as String] = r.map['id'] as String;
      case 'sets':
        final id = _resolve(op.payload['sessionRef'] as String, map);
        if (id == null)
          throw const ApiException(message: 'orphan', statusCode: 400);
        await _api
            .put('/me/sessions/$id/sets', body: {'sets': op.payload['sets']});
      case 'complete':
        final id = _resolve(op.payload['sessionRef'] as String, map);
        if (id == null)
          throw const ApiException(message: 'orphan', statusCode: 400);
        await _api.post('/me/sessions/$id/complete', body: op.payload['body']);
      case 'skip':
        final id = _resolve(op.payload['sessionRef'] as String, map);
        if (id == null)
          throw const ApiException(message: 'orphan', statusCode: 400);
        await _api.post('/me/sessions/$id/skip', body: op.payload['body']);
    }
  }
}
