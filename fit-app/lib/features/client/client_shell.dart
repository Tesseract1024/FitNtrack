import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/widgets/common.dart';
import '../messages/messages.dart';

/// Client tabs: Home, Workouts, Calendar, Progress, Profile.
/// Messages live behind the chat icon on Home (beside the bell).
class ClientShell extends ConsumerWidget {
  const ClientShell({super.key, required this.shell});
  final StatefulNavigationShell shell;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return PeriodicRefresh(
      // Keeps the unread badge on Home's chat icon fresh.
      every: const Duration(seconds: 30),
      onTick: () => ref.invalidate(clientUnreadMessagesProvider),
      child: Scaffold(
        body: shell,
        bottomNavigationBar: NavBarFrame(
          child: NavigationBar(
            selectedIndex: shell.currentIndex,
            onDestinationSelected: (i) {
              Haptics.tap();
              shell.goBranch(i, initialLocation: i == shell.currentIndex);
            },
            destinations: const [
              NavigationDestination(
                  icon: Icon(Icons.home_outlined),
                  selectedIcon: Icon(Icons.home_rounded),
                  label: 'Home'),
              NavigationDestination(
                  icon: Icon(Icons.fitness_center_rounded),
                  selectedIcon: Icon(Icons.fitness_center_rounded),
                  label: 'Workouts'),
              NavigationDestination(
                  icon: Icon(Icons.calendar_month_outlined),
                  selectedIcon: Icon(Icons.calendar_month_rounded),
                  label: 'Calendar'),
              NavigationDestination(
                  icon: Icon(Icons.insights_outlined),
                  selectedIcon: Icon(Icons.insights_rounded),
                  label: 'Progress'),
              NavigationDestination(
                  icon: Icon(Icons.person_outline_rounded),
                  selectedIcon: Icon(Icons.person_rounded),
                  label: 'Profile'),
            ],
          ),
        ),
      ),
    );
  }
}
