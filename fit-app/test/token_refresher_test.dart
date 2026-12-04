import 'dart:async';

import 'package:fit_n_track/core/auth/token_models.dart';
import 'package:fit_n_track/core/auth/token_refresher.dart';
import 'package:fit_n_track/core/auth/token_store.dart';
import 'package:fit_n_track/core/auth/token_vault.dart';
import 'package:flutter_test/flutter_test.dart';

TokenPair pair(String n) => TokenPair(accessToken: 'a$n', refreshToken: 'r$n');

void main() {
  late TokenVault vault;
  late int calls;
  late List<Slot> failed;
  late Completer<TokenPair> gate;
  late TokenRefresher refresher;
  Object? failWith;

  setUp(() async {
    vault = TokenVault(MemoryTokenStore());
    await vault.set(Slot.main, pair('1'));
    calls = 0;
    failed = [];
    failWith = null;
    gate = Completer<TokenPair>();
    refresher = TokenRefresher(
      vault: vault,
      call: (rt) async {
        calls++;
        if (failWith != null) throw failWith!;
        expect(rt, 'r1');
        return gate.future;
      },
      onFailed: (s) async => failed.add(s),
    );
  });

  test('concurrent 401s share ONE refresh call (no double rotation)', () async {
    final futures = List.generate(6, (_) => refresher.refresh(Slot.main, 'a1'));
    await Future<void>.delayed(Duration.zero);
    expect(calls, 1);
    gate.complete(pair('2'));
    final results = await Future.wait(futures);
    expect(calls, 1);
    expect(results.every((p) => p?.accessToken == 'a2'), isTrue);
    expect(vault.get(Slot.main)?.refreshToken, 'r2');
  });

  test(
      'a request that was sent with an already-replaced token reuses the new one',
      () async {
    gate.complete(pair('2'));
    await refresher.refresh(Slot.main, 'a1');
    final late = await refresher.refresh(Slot.main, 'a1'); // stale access token
    expect(late?.accessToken, 'a2');
    expect(calls, 1);
  });

  test('rejected refresh token clears the slot and reports failure once',
      () async {
    failWith = const RefreshRejected();
    final results = await Future.wait([
      refresher.refresh(Slot.main, 'a1'),
      refresher.refresh(Slot.main, 'a1'),
    ]);
    expect(results, [null, null]);
    expect(vault.get(Slot.main), isNull);
    expect(failed, [Slot.main]);
    expect(calls, 1);
  });

  test('transient failure keeps the session and rethrows', () async {
    failWith = StateError('offline');
    await expectLater(refresher.refresh(Slot.main, 'a1'), throwsStateError);
    expect(vault.get(Slot.main)?.refreshToken, 'r1');
    expect(failed, isEmpty);
  });

  test('result is dropped if the slot was cleared while refreshing', () async {
    final f = refresher.refresh(Slot.main, 'a1');
    await Future<void>.delayed(Duration.zero);
    await vault.clear(Slot.main); // e.g. user signed out meanwhile
    gate.complete(pair('2'));
    expect(await f, isNull);
    expect(vault.get(Slot.main), isNull);
  });

  test('slots refresh independently', () async {
    await vault.set(Slot.imp, pair('9'));
    final seen = <String>[];
    final r = TokenRefresher(
      vault: vault,
      call: (rt) async {
        seen.add(rt);
        return pair('x$rt');
      },
      onFailed: (_) async {},
    );
    await Future.wait([r.refresh(Slot.main, 'a1'), r.refresh(Slot.imp, 'a9')]);
    expect(seen.toSet(), {'r1', 'r9'});
    expect(vault.get(Slot.imp)?.refreshToken, 'rxr9');
    expect(vault.get(Slot.main)?.refreshToken, 'rxr1');
  });
}
