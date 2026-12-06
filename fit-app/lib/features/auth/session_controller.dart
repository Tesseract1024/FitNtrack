import 'dart:async';
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_client.dart';
import '../../core/api/api_exception.dart';
import '../../core/auth/token_models.dart';
import '../../core/auth/token_refresher.dart';
import '../../core/auth/token_store.dart';
import '../../core/auth/token_vault.dart';
import '../../core/config/env.dart';
import 'auth_remote.dart';
import 'session_models.dart';

// ----------------------------------------------------------------- providers

final tokenStoreProvider = Provider<TokenStore>((ref) => SecureTokenStore());
final clockProvider = Provider<DateTime Function()>((ref) => DateTime.now);
final vaultProvider =
    Provider<TokenVault>((ref) => TokenVault(ref.watch(tokenStoreProvider)));

final bareDioProvider = Provider<Dio>((ref) => buildBareDio(Env.apiUrl));

final refresherProvider = Provider<TokenRefresher>((ref) {
  return TokenRefresher(
    vault: ref.watch(vaultProvider),
    call: buildRefreshCall(ref.watch(bareDioProvider)),
    onFailed: (slot) =>
        ref.read(sessionProvider.notifier).handleRefreshFailed(slot),
  );
});

final dioProvider = Provider<Dio>((ref) {
  final dio = buildBareDio(Env.apiUrl);
  dio.interceptors.add(AuthInterceptor(
    vault: ref.watch(vaultProvider),
    refresher: ref.watch(refresherProvider),
    dio: dio,
  ));
  return dio;
});

final apiProvider = Provider<Api>((ref) => Api(ref.watch(dioProvider)));
final authRemoteProvider =
    Provider<AuthRemote>((ref) => HttpAuthRemote(ref.watch(apiProvider)));

final sessionProvider =
    NotifierProvider<SessionController, SessionState>(SessionController.new);

// ---------------------------------------------------------------- controller

const _kUserMain = 'user.main';
const _kUserImp = 'user.imp';
const _kImpMeta = 'imp.meta';
const _kScreeningCleared = 'screening.cleared';

/// Owns who is signed in and whether the coach is acting as a client.
///
/// Impersonation uses the backend flow exactly: POST /admin/clients/:id/impersonate
/// returns a separate token pair (`act` = coach). The coach's own pair is kept
/// untouched in the `main` slot; the client pair lives in the `imp` slot and wins
/// while present. Exiting is purely local plus a best-effort revoke of the client
/// session's refresh token.
class SessionController extends Notifier<SessionState> {
  Timer? _capTimer;

  AuthRemote get _remote => ref.read(authRemoteProvider);
  TokenVault get _vault => ref.read(vaultProvider);
  DateTime _now() => ref.read(clockProvider)();

  @override
  SessionState build() {
    ref.onDispose(() => _capTimer?.cancel());
    return const SessionState.booting();
  }

  // ------------------------------------------------------------- bootstrap --

  Future<void> bootstrap() async {
    await _vault.load();

    if (_vault.get(Slot.imp) != null) {
      final info = ImpersonationInfo.tryParse(await _vault.readMeta(_kImpMeta));
      final coach = _decodeUser(await _vault.readMeta(_kUserMain));
      if (info != null && coach != null && !info.isExpiredAt(_now())) {
        final clientUser = await _verify(Slot.imp);
        if (clientUser != null) {
          state = SessionState.signedIn(clientUser,
              coach: coach, impersonation: info);
          _scheduleCap(info);
          return;
        }
      }
      // Expired, corrupt or rejected: never leave the coach stuck in a client session.
      await _dropImp(revoke: true);
    }

    if (_vault.get(Slot.main) == null) {
      state = const SessionState.signedOut();
      return;
    }
    final user = await _verify(Slot.main);
    if (user == null) {
      await _vault.clearAll();
      state = const SessionState.signedOut(
          notice: 'Your session expired. Please sign in again.');
      return;
    }
    final cleared = await _fetchScreeningCleared(user);
    state = SessionState.signedIn(user, screeningCleared: cleared);
  }

  Future<bool> _fetchScreeningCleared(SessionUser u) async {
    if (u.isAdmin || u.impersonatedBy != null) return true;
    final cached = await _vault.readMeta(_kScreeningCleared);
    try {
      final raw = await ref
          .read(apiProvider)
          .get('/me/health-screening/status');
      final cleared = raw.map['canAccessDashboard'] == true;
      await _vault.writeMeta(_kScreeningCleared, cleared ? '1' : '0');
      return cleared;
    } catch (_) {
      if (cached == '1') return true;
      if (cached == '0') return false;
      return false;
    }
  }

  /// Confirms the active session with /auth/me. Offline: trust the cached user.
  Future<SessionUser?> _verify(Slot slot) async {
    final key = slot == Slot.imp ? _kUserImp : _kUserMain;
    final cached = _decodeUser(await _vault.readMeta(key));
    try {
      final u = await _remote.me();
      await _vault.writeMeta(key, jsonEncode(u.toJson()));
      return u;
    } on ApiException catch (e) {
      if (e.isAuthFailure) return null;
      return cached;
    } catch (_) {
      return cached;
    }
  }

  // ---------------------------------------------------------- sign in / out --

  Future<void> login(String identifier, String password) async {
    final r = await _remote.login(identifier, password);
    await _startSession(r);
  }

  Future<void> _startSession(LoginResult r) async {
    _capTimer?.cancel();
    await _vault.clearAll();
    await _vault.set(Slot.main, r.tokens);
    await _vault.writeMeta(_kUserMain, jsonEncode(r.user.toJson()));
    final cleared = await _fetchScreeningCleared(r.user);
    state = SessionState.signedIn(r.user, screeningCleared: cleared);
  }

  Future<void> setScreeningCleared(bool cleared) async {
    await _vault.writeMeta(_kScreeningCleared, cleared ? '1' : '0');
    final s = state;
    if (!s.isSignedIn || s.user == null) return;
    state = SessionState(
      phase: s.phase,
      user: s.user,
      coach: s.coach,
      impersonation: s.impersonation,
      returnTo: s.returnTo,
      notice: s.notice,
      screeningCleared: cleared,
    );
  }

  /// Re-reads the signed-in user (after a username or password change) so
  /// screens see the new username and the default-password flag at once.
  Future<void> refreshUser() async {
    final s = state;
    if (!s.isSignedIn) return;
    final slot = s.isImpersonating ? Slot.imp : Slot.main;
    final u = await _verify(slot);
    if (u == null) return;
    final cleared = s.isImpersonating ? true : await _fetchScreeningCleared(u);
    state = SessionState(
      phase: s.phase,
      user: u,
      coach: s.coach,
      impersonation: s.impersonation,
      returnTo: s.returnTo,
      notice: s.notice,
      screeningCleared: cleared,
    );
  }

  /// The server already closed the account (Delete my account): drop the
  /// local session without calling logout, which would fail anyway.
  Future<void> accountDeleted() async {
    _capTimer?.cancel();
    await _vault.clearAll();
    state =
        const SessionState.signedOut(notice: 'Your account has been deleted.');
  }

  Future<void> signOut() async {
    if (state.isImpersonating) await exitClientView();
    _capTimer?.cancel();
    final tokens = _vault.get(Slot.main);
    await _vault.clearAll();
    state = const SessionState.signedOut();
    if (tokens != null) unawaited(_revoke(tokens));
  }

  // ---------------------------------------------------------- impersonation --

  /// One tap: coach -> client's real experience.
  Future<void> enterClientView({
    required String clientId,
    required String clientName,
    required String returnLocation,
  }) async {
    final me = state.user;
    if (!state.isSignedIn || me == null || !me.isAdmin || state.isImpersonating)
      return;

    final r = await _remote
        .impersonate(clientId); // throws ApiException (e.g. client not active)
    final info = ImpersonationInfo(
      clientId: clientId,
      clientName: clientName,
      startedAt: _now(),
      returnLocation: returnLocation,
    );
    await _vault.set(Slot.imp, r.tokens);
    await _vault.writeMeta(_kImpMeta, info.encode());
    await _vault.writeMeta(_kUserImp, jsonEncode(r.user.toJson()));
    state = SessionState.signedIn(r.user, coach: me, impersonation: info);
    _scheduleCap(info);
  }

  /// One tap back to the coach's own session and the screen they left.
  Future<void> exitClientView({String? notice}) async {
    final info = state.impersonation;
    final coach = state.coach;
    if (info == null || coach == null) return;
    _capTimer?.cancel();
    final tokens = _vault.get(Slot.imp);
    await _dropImp(revoke: false);
    state = SessionState.signedIn(coach,
        returnTo: info.returnLocation, notice: notice);
    if (tokens != null) unawaited(_revoke(tokens));
  }

  /// Call when the app returns to the foreground.
  Future<void> checkImpersonationExpiry() async {
    final info = state.impersonation;
    if (info != null && info.isExpiredAt(_now())) {
      await exitClientView(
          notice:
              'Client view ended after 1 hour. You are back in your own account.');
    }
  }

  /// Called by the refresher when a refresh token was rejected.
  Future<void> handleRefreshFailed(Slot slot) async {
    if (state.phase == SessionPhase.booting) return; // bootstrap handles it
    if (slot == Slot.imp) {
      if (state.isImpersonating) {
        await exitClientView(
            notice:
                'The client view expired. You are back in your own account.');
      }
      return;
    }
    _capTimer?.cancel();
    await _vault.clearAll();
    state = const SessionState.signedOut(
        notice: 'Your session expired. Please sign in again.');
  }

  void clearNotice() {
    final s = state;
    if (s.notice == null) return;
    state = SessionState(
      phase: s.phase,
      user: s.user,
      coach: s.coach,
      impersonation: s.impersonation,
      returnTo: s.returnTo,
    );
  }

  // --------------------------------------------------------------- helpers --

  void _scheduleCap(ImpersonationInfo info) {
    _capTimer?.cancel();
    var wait = info.expiresAt.difference(_now());
    if (wait.isNegative) wait = Duration.zero;
    _capTimer = Timer(
        wait,
        () => exitClientView(
            notice:
                'Client view ended after 1 hour. You are back in your own account.'));
  }

  Future<void> _dropImp({required bool revoke}) async {
    final tokens = _vault.get(Slot.imp);
    await _vault.clear(Slot.imp);
    await _vault.deleteMeta(_kImpMeta);
    await _vault.deleteMeta(_kUserImp);
    if (revoke && tokens != null) unawaited(_revoke(tokens));
  }

  Future<void> _revoke(TokenPair tokens) async {
    try {
      await _remote.logoutWith(tokens);
    } catch (_) {
      // Best effort: the local copy is already gone.
    }
  }

  SessionUser? _decodeUser(String? raw) {
    if (raw == null) return null;
    try {
      return SessionUser.fromJson(jsonDecode(raw) as Map<String, dynamic>);
    } catch (_) {
      return null;
    }
  }
}
