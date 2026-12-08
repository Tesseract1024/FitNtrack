import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/utils/json.dart';
import '../auth/session_controller.dart';

class UserSettings {
  const UserSettings({
    this.theme = 'light',
    this.units = 'metric',
    this.defaultRestSeconds = 90,
    this.notifyCheckins = true,
    this.notifyWorkouts = true,
    this.notifyMessages = true,
    this.notifyHealthAlerts = true,
    this.notifyWeeklyDigest = false,
    this.autoSaveDrafts = true,
    this.loading = false,
    this.loaded = false,
  });

  final String theme; // 'light' | 'dark' | 'system'
  final String units; // 'metric' | 'imperial'
  final int defaultRestSeconds;
  final bool notifyCheckins;
  final bool notifyWorkouts;
  final bool notifyMessages;
  final bool notifyHealthAlerts;
  final bool notifyWeeklyDigest;
  final bool autoSaveDrafts;
  final bool loading;
  final bool loaded;

  ThemeMode get themeMode => switch (theme) {
        'dark' => ThemeMode.dark,
        'system' => ThemeMode.system,
        _ => ThemeMode.light,
      };

  UserSettings copyWith({
    String? theme,
    String? units,
    int? defaultRestSeconds,
    bool? notifyCheckins,
    bool? notifyWorkouts,
    bool? notifyMessages,
    bool? notifyHealthAlerts,
    bool? notifyWeeklyDigest,
    bool? autoSaveDrafts,
    bool? loading,
    bool? loaded,
  }) =>
      UserSettings(
        theme: theme ?? this.theme,
        units: units ?? this.units,
        defaultRestSeconds: defaultRestSeconds ?? this.defaultRestSeconds,
        notifyCheckins: notifyCheckins ?? this.notifyCheckins,
        notifyWorkouts: notifyWorkouts ?? this.notifyWorkouts,
        notifyMessages: notifyMessages ?? this.notifyMessages,
        notifyHealthAlerts: notifyHealthAlerts ?? this.notifyHealthAlerts,
        notifyWeeklyDigest: notifyWeeklyDigest ?? this.notifyWeeklyDigest,
        autoSaveDrafts: autoSaveDrafts ?? this.autoSaveDrafts,
        loading: loading ?? this.loading,
        loaded: loaded ?? this.loaded,
      );

  factory UserSettings.fromJson(Map<String, dynamic> j) => UserSettings(
        theme: switch (js(j['theme'])) {
          'dark' => 'dark',
          'system' => 'system',
          _ => 'light',
        },
        units: js(j['units']) == 'imperial' ? 'imperial' : 'metric',
        defaultRestSeconds: ji(j['defaultRestSeconds']) ?? 90,
        notifyCheckins: j['notifyCheckins'] is bool ? j['notifyCheckins'] as bool : true,
        notifyWorkouts: j['notifyWorkouts'] is bool ? j['notifyWorkouts'] as bool : true,
        notifyMessages: j['notifyMessages'] is bool ? j['notifyMessages'] as bool : true,
        notifyHealthAlerts: j['notifyHealthAlerts'] is bool ? j['notifyHealthAlerts'] as bool : true,
        notifyWeeklyDigest: j['notifyWeeklyDigest'] is bool ? j['notifyWeeklyDigest'] as bool : false,
        autoSaveDrafts: j['autoSaveDrafts'] is bool ? j['autoSaveDrafts'] as bool : true,
        loading: false,
        loaded: true,
      );
}

final settingsProvider =
    NotifierProvider<SettingsController, UserSettings>(SettingsController.new);

class SettingsController extends Notifier<UserSettings> {
  @override
  UserSettings build() {
    final userId = ref.watch(sessionProvider.select((s) => s.user?.id));
    if (userId != null) {
      Future.microtask(load);
    }
    return const UserSettings();
  }

  Future<void> load() async {
    state = state.copyWith(loading: true);
    try {
      final res = await ref.read(apiProvider).get('/me/settings');
      if (!ref.mounted) return;
      final map = jmap(res.data);
      if (map != null) {
        state = UserSettings.fromJson(map);
      } else {
        state = state.copyWith(loading: false, loaded: true);
      }
    } catch (_) {
      if (ref.mounted) state = state.copyWith(loading: false);
    }
  }

  Future<void> updatePatch(Map<String, dynamic> patch) async {
    final prev = state;
    state = state.copyWith(
      theme: patch['theme'] as String? ?? state.theme,
      units: patch['units'] as String? ?? state.units,
      defaultRestSeconds:
          patch['defaultRestSeconds'] as int? ?? state.defaultRestSeconds,
      notifyCheckins:
          patch['notifyCheckins'] as bool? ?? state.notifyCheckins,
      notifyWorkouts:
          patch['notifyWorkouts'] as bool? ?? state.notifyWorkouts,
      notifyMessages:
          patch['notifyMessages'] as bool? ?? state.notifyMessages,
      notifyHealthAlerts:
          patch['notifyHealthAlerts'] as bool? ?? state.notifyHealthAlerts,
      notifyWeeklyDigest:
          patch['notifyWeeklyDigest'] as bool? ?? state.notifyWeeklyDigest,
      autoSaveDrafts:
          patch['autoSaveDrafts'] as bool? ?? state.autoSaveDrafts,
    );
    try {
      final res = await ref.read(apiProvider).patch('/me/settings', body: patch);
      if (!ref.mounted) return;
      final map = jmap(res.data);
      if (map != null) state = UserSettings.fromJson(map);
    } catch (_) {
      if (ref.mounted) state = prev;
    }
  }
}
