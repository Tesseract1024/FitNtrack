import 'dart:async';

import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'core/routing/router.dart';
import 'core/theme/app_theme.dart';
import 'features/auth/session_controller.dart';
import 'features/client/data/client_providers.dart';
import 'features/client/impersonation_banner.dart';
import 'features/client/steps/steps_controller.dart';
import 'features/messages/messages.dart';
import 'features/notifications/notifications.dart';
import 'features/settings/settings_provider.dart';

class FitApp extends ConsumerStatefulWidget {
  const FitApp({super.key});
  @override
  ConsumerState<FitApp> createState() => _FitAppState();
}

class _FitAppState extends ConsumerState<FitApp> with WidgetsBindingObserver {
  StreamSubscription<List<ConnectivityResult>>? _net;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    Future.microtask(() => ref.read(sessionProvider.notifier).bootstrap());
    _net = Connectivity().onConnectivityChanged.listen((r) {
      if (r.any((x) => x != ConnectivityResult.none)) _sync();
    });
  }

  void _sync() {
    try {
      ref.read(syncRunnerProvider).run();
    } catch (_) {}
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      ref.read(sessionProvider.notifier).checkImpersonationExpiry();
      _sync();
      if (ref.read(sessionProvider).isSignedIn) {
        ref.invalidate(unreadCountProvider);
        ref.invalidate(clientUnreadMessagesProvider);
        ref.invalidate(coachUnreadMessagesProvider);
        // Steps moved while the app was in the background.
        if (ref.read(sessionProvider).user?.isClient == true)
          ref.read(stepsProvider.notifier).reload();
      }
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _net?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final themeMode = ref.watch(settingsProvider.select((s) => s.themeMode));
    return MaterialApp.router(
      title: 'Fit N Track',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.light(),
      darkTheme: AppTheme.dark(),
      themeMode: themeMode,
      routerConfig: ref.watch(routerProvider),
      builder: (context, child) =>
          ImpersonationOverlay(child: child ?? const SizedBox.shrink()),
    );
  }
}
