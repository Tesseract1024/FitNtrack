import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/utils/json.dart';
import '../../auth/session_controller.dart';

/// GET /me/profile: the account fields the profile screen shows and edits.
class MyProfile {
  const MyProfile({
    required this.fullName,
    required this.email,
    this.phone,
    this.username,
    this.usernameType = 'CUSTOM',
  });

  final String fullName, email, usernameType;
  final String? phone, username;

  bool get hasPhone => (phone ?? '').replaceAll(RegExp(r'\D'), '').length >= 7;

  factory MyProfile.fromJson(Map<String, dynamic> j) => MyProfile(
        fullName: js(j['fullName']) ?? '',
        email: js(j['email']) ?? '',
        phone: js(j['phone']),
        username: js(j['username']),
        usernameType: js(j['usernameType']) ?? 'CUSTOM',
      );
}

final myProfileProvider = FutureProvider.autoDispose<MyProfile>((ref) async {
  ref.watch(sessionProvider.select((s) => s.user?.id));
  final r = await ref.watch(apiProvider).get('/me/profile');
  return MyProfile.fromJson(r.map);
});

/// Same rules as the backend.
final usernamePattern = RegExp(r'^[a-z0-9][a-z0-9._-]{2,29}$');
final passwordPattern = RegExp(r'^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$');
final phonePattern = RegExp(r'^\+?[0-9 ()-]{7,20}$');

/// Plain-language problem with a custom username, or null when it is fine.
String? usernameProblem(String u) {
  if (u.isEmpty) return 'Enter a username.';
  if (u.length < 3) return 'Use at least 3 characters.';
  if (u.length > 30) return 'Use at most 30 characters.';
  if (!usernamePattern.hasMatch(u))
    return 'Use letters, numbers, dot, underscore or hyphen. Start with a letter or number.';
  if (!RegExp('[a-z]').hasMatch(u)) return 'Include at least one letter.';
  return null;
}

String usernameKindLabel(String type) => switch (type) {
      'EMAIL' => 'Email',
      'PHONE' => 'Mobile number',
      _ => 'Username',
    };
