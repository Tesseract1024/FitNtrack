import 'dart:io' show Platform;

import 'package:flutter/foundation.dart';
import 'package:health/health.dart';

import '../../../core/utils/dates.dart';

/// Where the phone's step count can come from right now.
enum PhoneStepsStatus {
  /// Not Android or iOS (web, desktop, tests).
  unsupported,

  /// Android without the Health Connect app (or it needs an update).
  needsHealthConnect,

  /// The store exists but the client has not allowed Fit N Track to read steps.
  needsPermission,

  /// Steps can be read.
  ready,
}

/// The only file that talks to Health Connect (Android) / Apple Health (iOS).
/// Read-only: Fit N Track never writes health data.
class PhoneSteps {
  PhoneSteps();

  final Health _health = Health();
  bool _configured = false;

  static const _types = [HealthDataType.STEPS];
  static const _access = [HealthDataAccess.READ];

  bool get isSupported => !kIsWeb && (Platform.isAndroid || Platform.isIOS);
  bool get isAndroid => !kIsWeb && Platform.isAndroid;

  Future<void> _configure() async {
    if (_configured) return;
    await _health.configure();
    _configured = true;
  }

  Future<PhoneStepsStatus> status() async {
    if (!isSupported) return PhoneStepsStatus.unsupported;
    try {
      await _configure();
      if (isAndroid) {
        final sdk = await _health.getHealthConnectSdkStatus();
        if (sdk != HealthConnectSdkStatus.sdkAvailable)
          return PhoneStepsStatus.needsHealthConnect;
      }
      final has = await _health.hasPermissions(_types, permissions: _access);
      // iOS never says whether read access was granted (Apple's privacy rule): it returns null.
      // Treat that as "ask once"; after that a read simply returns 0 if the client said no.
      if (has == true) return PhoneStepsStatus.ready;
      if (has == null && !isAndroid)
        return await _askedBefore()
            ? PhoneStepsStatus.ready
            : PhoneStepsStatus.needsPermission;
      return PhoneStepsStatus.needsPermission;
    } catch (e) {
      debugPrint('[steps] status failed: $e');
      return PhoneStepsStatus.unsupported;
    }
  }

  /// Shows the system permission screen. True when reading is now allowed.
  Future<bool> requestAccess() async {
    if (!isSupported) return false;
    try {
      await _configure();
      final ok =
          await _health.requestAuthorization(_types, permissions: _access);
      if (!isAndroid) _iosAsked = true;
      return ok;
    } catch (e) {
      debugPrint('[steps] permission request failed: $e');
      return false;
    }
  }

  /// Opens the Play Store page for Health Connect.
  Future<void> installHealthConnect() async {
    try {
      await _health.installHealthConnect();
    } catch (e) {
      debugPrint('[steps] install Health Connect failed: $e');
    }
  }

  /// Total steps for each calendar day from [from] to [to] (inclusive, local time).
  /// Days the phone has nothing for are left out.
  Future<Map<DateTime, int>> dailySteps(DateTime from, DateTime to) async {
    final out = <DateTime, int>{};
    if (!isSupported) return out;
    await _configure();
    final now = DateTime.now();
    for (var d = dateOnly(from);
        !d.isAfter(dateOnly(to));
        d = DateTime(d.year, d.month, d.day + 1)) {
      final end = DateTime(d.year, d.month, d.day + 1);
      try {
        final n = await _health.getTotalStepsInInterval(
            d, end.isAfter(now) ? now : end);
        if (n != null && n > 0) out[d] = n;
      } catch (e) {
        debugPrint('[steps] read ${formatApiDate(d)} failed: $e');
      }
    }
    return out;
  }

  // iOS cannot report read permission, so remember that we already asked.
  bool _iosAsked = false;
  Future<bool> _askedBefore() async => _iosAsked;
  set iosAsked(bool v) => _iosAsked = v;
}
