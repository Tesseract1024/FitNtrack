import 'dart:convert';

import '../../core/auth/token_models.dart';

class ImpersonatorRef {
  const ImpersonatorRef({required this.id, required this.fullName});
  final String id, fullName;
}

class SessionUser {
  const SessionUser({
    required this.id,
    required this.email,
    required this.fullName,
    required this.role,
    required this.timezone,
    this.username,
    this.usernameType = 'CUSTOM',
    this.usingDefaultPassword = false,
    this.avatarPath,
    this.impersonatedBy,
  });

  final String id, email, fullName, role, timezone;
  final String? username, avatarPath;

  /// What the user signs in with: CUSTOM, EMAIL or PHONE.
  final String usernameType;

  /// True while the password is still the coach-issued `<username>#713`.
  final bool usingDefaultPassword;
  final ImpersonatorRef? impersonatedBy;

  bool get isAdmin => role == 'ADMIN';
  bool get isClient => role == 'CLIENT';
  String get firstName => fullName.trim().split(RegExp(r'\s+')).first;

  factory SessionUser.fromJson(Map<String, dynamic> j) {
    final imp = j['impersonatedBy'];
    return SessionUser(
      id: j['id'] as String,
      email: (j['email'] ?? '') as String,
      username: j['username'] as String?,
      usernameType: (j['usernameType'] as String?) ?? 'CUSTOM',
      usingDefaultPassword: j['usingDefaultPassword'] == true,
      fullName: (j['fullName'] ?? '') as String,
      role: j['role'] as String,
      timezone: (j['timezone'] ?? 'Asia/Kolkata') as String,
      avatarPath: j['avatarPath'] as String?,
      impersonatedBy: imp is Map
          ? ImpersonatorRef(
              id: imp['id'] as String,
              fullName: (imp['fullName'] ?? '') as String)
          : null,
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'email': email,
        'username': username,
        'usernameType': usernameType,
        'usingDefaultPassword': usingDefaultPassword,
        'fullName': fullName,
        'role': role,
        'timezone': timezone,
        'avatarPath': avatarPath,
        if (impersonatedBy != null)
          'impersonatedBy': {
            'id': impersonatedBy!.id,
            'fullName': impersonatedBy!.fullName
          },
      };
}

class LoginResult {
  const LoginResult(this.tokens, this.user);
  final TokenPair tokens;
  final SessionUser user;

  /// `data` of /auth/login and /admin/clients/:id/impersonate.
  factory LoginResult.fromApi(Map<String, dynamic> data) => LoginResult(
        TokenPair.fromApi(Map<String, dynamic>.from(data['tokens'] as Map)),
        SessionUser.fromJson(Map<String, dynamic>.from(data['user'] as Map)),
      );
}

/// The coach is looking at the app as a client.
class ImpersonationInfo {
  const ImpersonationInfo({
    required this.clientId,
    required this.clientName,
    required this.startedAt,
    required this.returnLocation,
  });

  /// The backend session lasts 1 h; we also enforce it on the device.
  static const maxDuration = Duration(hours: 1);

  final String clientId, clientName, returnLocation;
  final DateTime startedAt;

  DateTime get expiresAt => startedAt.add(maxDuration);
  bool isExpiredAt(DateTime now) => !now.isBefore(expiresAt);

  String encode() => jsonEncode({
        'clientId': clientId,
        'clientName': clientName,
        'startedAt': startedAt.toIso8601String(),
        'returnLocation': returnLocation,
      });

  static ImpersonationInfo? tryParse(String? raw) {
    if (raw == null) return null;
    try {
      final j = jsonDecode(raw) as Map<String, dynamic>;
      return ImpersonationInfo(
        clientId: j['clientId'] as String,
        clientName: j['clientName'] as String,
        startedAt: DateTime.parse(j['startedAt'] as String),
        returnLocation: (j['returnLocation'] ?? '/coach/today') as String,
      );
    } catch (_) {
      return null;
    }
  }
}

enum SessionPhase { booting, signedOut, signedIn }

class SessionState {
  const SessionState({
    required this.phase,
    this.user,
    this.coach,
    this.impersonation,
    this.returnTo,
    this.notice,
    this.screeningCleared = true,
  });

  const SessionState.booting() : this(phase: SessionPhase.booting);
  const SessionState.signedOut({String? notice})
      : this(phase: SessionPhase.signedOut, notice: notice);
  const SessionState.signedIn(
    SessionUser user, {
    SessionUser? coach,
    ImpersonationInfo? impersonation,
    String? returnTo,
    String? notice,
    bool screeningCleared = true,
  }) : this(
          phase: SessionPhase.signedIn,
          user: user,
          coach: coach,
          impersonation: impersonation,
          returnTo: returnTo,
          notice: notice,
          screeningCleared: screeningCleared,
        );

  final SessionPhase phase;

  /// The effective user: the client while impersonating, otherwise the signed-in user.
  final SessionUser? user;

  /// The coach's own profile while impersonating.
  final SessionUser? coach;
  final ImpersonationInfo? impersonation;

  /// Where to land after leaving the client view (consumed by the router).
  final String? returnTo;

  /// One-off message to show (e.g. "Client view ended after 1 hour").
  final String? notice;

  /// True once the client has a CLEARED Health & Fitness Check (or for admin/impersonation).
  final bool screeningCleared;

  bool get isImpersonating => impersonation != null;
  bool get isSignedIn => phase == SessionPhase.signedIn;
}
