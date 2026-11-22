import 'package:flutter/foundation.dart';

/// API base URL.
///
/// Override with `--dart-define=API_URL=http://192.168.1.20:4000/api/v1` (real phone on LAN).
/// Defaults: Android emulator -> 10.0.2.2, iOS simulator -> localhost.
/// (Uses defaultTargetPlatform, not dart:io, so it never crashes on web.)
class Env {
  const Env._();

  static const String _define = String.fromEnvironment('API_URL');

  static String get apiUrl {
    if (_define.isNotEmpty) return _define;
    if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android) {
      return 'http://10.0.2.2:4000/api/v1';
    }
    return 'http://localhost:4000/api/v1';
  }
}
