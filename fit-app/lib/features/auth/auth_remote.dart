import '../../core/api/api_client.dart';
import '../../core/auth/token_models.dart';
import 'session_models.dart';

/// Everything the session layer needs from the server (faked in tests).
abstract class AuthRemote {
  Future<LoginResult> login(String identifier, String password);
  Future<SessionUser> me();

  /// Revokes ONE refresh token. Always sends the token explicitly: calling
  /// /auth/logout without one signs the user out everywhere, which while
  /// impersonating would kick the real client off their own phone.
  Future<void> logoutWith(TokenPair tokens);

  /// Coach only. Returns a separate client session (new token family).
  Future<LoginResult> impersonate(String clientId);
}

class HttpAuthRemote implements AuthRemote {
  HttpAuthRemote(this._api);
  final Api _api;

  @override
  Future<LoginResult> login(String identifier, String password) async {
    final r = await _api.request('POST', '/auth/login',
        body: {'identifier': identifier.trim(), 'password': password},
        auth: false);
    return LoginResult.fromApi(r.map);
  }

  @override
  Future<SessionUser> me() async {
    final r = await _api.get('/auth/me');
    return SessionUser.fromJson(r.map);
  }

  @override
  Future<void> logoutWith(TokenPair t) async {
    await _api.request(
      'POST',
      '/auth/logout',
      body: {'refreshToken': t.refreshToken},
      auth: false,
      headers: {'Authorization': 'Bearer ${t.accessToken}'},
      timeout: const Duration(seconds: 6),
    );
  }

  @override
  Future<LoginResult> impersonate(String clientId) async {
    final r = await _api.post('/admin/clients/$clientId/impersonate');
    return LoginResult.fromApi(r.map);
  }
}
