import 'token_models.dart';
import 'token_vault.dart';

/// Thrown by the refresh call when the server says the refresh token is dead
/// (401/403/400). Anything else (network, 5xx, 429) is transient: keep the session.
class RefreshRejected implements Exception {
  const RefreshRejected();
}

typedef RefreshCall = Future<TokenPair> Function(String refreshToken);

/// Single-flight token refresh.
///
/// The backend rotates refresh tokens and treats reuse of an old one as theft
/// (it revokes the whole family). So two refreshes must NEVER run at once:
/// concurrent 401s all wait on the same in-flight call.
class TokenRefresher {
  TokenRefresher(
      {required this.vault, required this.call, required this.onFailed});

  final TokenVault vault;
  final RefreshCall call;
  final Future<void> Function(Slot slot) onFailed;

  final Map<Slot, Future<TokenPair?>> _inflight = {};
  int callCount = 0; // for tests/diagnostics

  /// [sentAccessToken] is the access token the failed request carried.
  /// Returns the new pair, or null when the session is gone.
  /// Throws on transient failures (the caller keeps the session and surfaces the original error).
  Future<TokenPair?> refresh(Slot slot, String sentAccessToken) {
    final current = vault.get(slot);
    if (current == null) return Future.value(null);

    // Another request already refreshed after this one was sent: just use that.
    if (current.accessToken != sentAccessToken) return Future.value(current);

    final running = _inflight[slot];
    if (running != null) return running;

    // NB: the callback must return void. `() => _inflight.remove(slot)` would return
    // this very future, and whenComplete would wait on itself forever.
    final future = _run(slot, current).whenComplete(() {
      _inflight.remove(slot);
    });
    _inflight[slot] = future;
    return future;
  }

  Future<TokenPair?> _run(Slot slot, TokenPair current) async {
    callCount++;
    try {
      final next = await call(current.refreshToken);
      // The slot may have been cleared (exit/sign-out) or replaced while we waited.
      if (vault.get(slot)?.refreshToken != current.refreshToken) return null;
      await vault.set(slot, next);
      return next;
    } on RefreshRejected {
      if (vault.get(slot)?.refreshToken == current.refreshToken) {
        await vault.clear(slot);
        await onFailed(slot);
      }
      return null;
    }
  }
}
