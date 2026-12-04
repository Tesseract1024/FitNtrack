import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/common.dart';
import '../auth/session_controller.dart';
import '../messages/messages.dart';
import 'data/coach_providers.dart';

/// Coach navigation: Today, Clients, Check-ins (with a review badge), Library.
class CoachShell extends ConsumerWidget {
  const CoachShell({super.key, required this.shell});
  final StatefulNavigationShell shell;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = context.palette;
    final notice = ref.watch(sessionProvider.select((s) => s.notice));
    final toReview = ref.watch(overviewProvider).asData?.value.reviewQueue ?? 0;
    final unread = ref.watch(coachUnreadMessagesProvider).asData?.value ?? 0;

    return PeriodicRefresh(
      every: const Duration(seconds: 30),
      onTick: () => ref.invalidate(coachUnreadMessagesProvider),
      child: Scaffold(
        body: Column(children: [
          if (notice != null)
            Material(
              color: p.action.withValues(alpha: 0.10),
              child: SafeArea(
                bottom: false,
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(16, 8, 8, 8),
                  child: Row(children: [
                    Icon(Icons.info_outline_rounded, color: p.action),
                    const SizedBox(width: 10),
                    Expanded(
                        child: Text(notice,
                            style: AppText.body.copyWith(fontSize: 15))),
                    TextButton(
                        onPressed: () =>
                            ref.read(sessionProvider.notifier).clearNotice(),
                        child: const Text('OK')),
                  ]),
                ),
              ),
            ),
          Expanded(
            child: notice == null
                ? shell
                : MediaQuery.removePadding(
                    context: context, removeTop: true, child: shell),
          ),
        ]),
        bottomNavigationBar: NavBarFrame(
          child: NavigationBar(
            selectedIndex: shell.currentIndex,
            onDestinationSelected: (i) {
              Haptics.tap();
              shell.goBranch(i, initialLocation: i == shell.currentIndex);
            },
            destinations: [
              const NavigationDestination(
                  icon: Icon(Icons.space_dashboard_outlined),
                  selectedIcon: Icon(Icons.space_dashboard_rounded),
                  label: 'Today'),
              const NavigationDestination(
                  icon: Icon(Icons.people_outline_rounded),
                  selectedIcon: Icon(Icons.people_rounded),
                  label: 'Clients'),
              NavigationDestination(
                icon: Badge(
                    isLabelVisible: toReview > 0,
                    label: Text('$toReview'),
                    child: const Icon(Icons.fact_check_outlined)),
                selectedIcon: Badge(
                    isLabelVisible: toReview > 0,
                    label: Text('$toReview'),
                    child: const Icon(Icons.fact_check_rounded)),
                label: 'Check-ins',
              ),
              NavigationDestination(
                icon: Badge(
                    isLabelVisible: unread > 0,
                    label: Text(unread > 99 ? '99+' : '$unread'),
                    child: const Icon(Icons.chat_bubble_outline_rounded)),
                selectedIcon: Badge(
                    isLabelVisible: unread > 0,
                    label: Text(unread > 99 ? '99+' : '$unread'),
                    child: const Icon(Icons.chat_bubble_rounded)),
                label: 'Messages',
              ),
              const NavigationDestination(
                  icon: Icon(Icons.menu_book_outlined),
                  selectedIcon: Icon(Icons.menu_book_rounded),
                  label: 'Library'),
            ],
          ),
        ),
      ),
    );
  }
}

// ignore: unused_element
const _keep = AppColors.ink;
