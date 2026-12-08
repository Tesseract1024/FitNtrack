import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/common.dart';
import '../auth/session_controller.dart';
import '../client/profile/change_password_sheet.dart';
import '../messages/messages.dart';
import 'data/coach_providers.dart';
import 'widgets/coach_widgets.dart';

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
        endDrawer: _CoachDrawer(
          shell: shell,
          toReview: toReview,
          unread: unread,
        ),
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
                  icon: Icon(Icons.home_outlined),
                  selectedIcon: Icon(Icons.home_rounded),
                  label: 'Home'),
              const NavigationDestination(
                  icon: Icon(Icons.people_outline_rounded),
                  selectedIcon: Icon(Icons.people_rounded),
                  label: 'Clients'),
              const NavigationDestination(
                  icon: Icon(Icons.calendar_month_outlined),
                  selectedIcon: Icon(Icons.calendar_month_rounded),
                  label: 'Calendar'),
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

class _CoachDrawer extends ConsumerWidget {
  const _CoachDrawer({
    required this.shell,
    required this.toReview,
    required this.unread,
  });

  final StatefulNavigationShell shell;
  final int toReview;
  final int unread;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = context.palette;
    final u = ref.watch(sessionProvider.select((s) => s.user));

    void goBranch(int idx) {
      Navigator.of(context).pop();
      Haptics.tap();
      shell.goBranch(idx, initialLocation: idx == shell.currentIndex);
    }

    return Drawer(
      backgroundColor: p.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.horizontal(left: Radius.circular(20)),
      ),
      child: SafeArea(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(18, 16, 14, 16),
              child: Row(children: [
                Initials(name: u?.fullName ?? 'Coach', size: 46),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          u?.fullName ?? 'Coach',
                          style: AppText.bodyStrong.copyWith(fontSize: 15.5),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                        const SizedBox(height: 2),
                        Text(
                          u?.email ?? '',
                          style: AppText.caption.copyWith(color: p.muted),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                        const SizedBox(height: 4),
                        Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 7, vertical: 2),
                          decoration: BoxDecoration(
                            color: p.surfaceHigh,
                            borderRadius: BorderRadius.circular(8),
                            border: Border.all(color: p.line),
                          ),
                          child: Text(
                            'Admin Portal',
                            style: AppText.caption.copyWith(
                              fontSize: 10.5,
                              color: p.muted,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ),
                      ]),
                ),
                IconButton(
                  tooltip: 'Close',
                  onPressed: () => Navigator.of(context).pop(),
                  icon: Icon(Icons.close_rounded, color: p.muted, size: 20),
                ),
              ]),
            ),
            Divider(height: 1, color: p.line),
            Expanded(
              child: ListView(
                padding:
                    const EdgeInsets.symmetric(horizontal: 10, vertical: 10),
                children: [
                  _DrawerItem(
                    icon: Icons.home_outlined,
                    label: 'Home',
                    selected: shell.currentIndex == 0,
                    onTap: () => goBranch(0),
                  ),
                  _DrawerItem(
                    icon: Icons.people_outline_rounded,
                    label: 'Clients',
                    selected: shell.currentIndex == 1,
                    onTap: () => goBranch(1),
                  ),
                  _DrawerItem(
                    icon: Icons.calendar_month_outlined,
                    label: 'Calendar',
                    selected: shell.currentIndex == 2,
                    onTap: () => goBranch(2),
                  ),
                  _DrawerItem(
                    icon: Icons.fact_check_outlined,
                    label: 'Check-ins',
                    badge: toReview > 0 ? '$toReview' : null,
                    selected: shell.currentIndex == 3,
                    onTap: () => goBranch(3),
                  ),
                  _DrawerItem(
                    icon: Icons.chat_bubble_outline_rounded,
                    label: 'Messages',
                    badge: unread > 0 ? (unread > 99 ? '99+' : '$unread') : null,
                    onTap: () {
                      Navigator.of(context).pop();
                      Haptics.tap();
                      context.push('/coach/messages');
                    },
                  ),
                  _DrawerItem(
                    icon: Icons.menu_book_outlined,
                    label: 'Library',
                    selected: shell.currentIndex == 4,
                    onTap: () => goBranch(4),
                  ),
                  _DrawerItem(
                    icon: Icons.bar_chart_rounded,
                    label: 'Progress',
                    onTap: () {
                      Navigator.of(context).pop();
                      Haptics.tap();
                      context.push('/coach/progress');
                    },
                  ),
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 10),
                    child: Divider(height: 1, color: p.line),
                  ),
                  _DrawerItem(
                    icon: Icons.tune_rounded,
                    label: 'Settings & theme',
                    onTap: () {
                      Navigator.of(context).pop();
                      Haptics.tap();
                      context.push('/settings');
                    },
                  ),
                  _DrawerItem(
                    icon: Icons.lock_outline_rounded,
                    label: 'Change password',
                    onTap: () {
                      Navigator.of(context).pop();
                      showChangePassword(context);
                    },
                  ),
                  _DrawerItem(
                    icon: Icons.logout_rounded,
                    label: 'Sign out',
                    color: p.bad,
                    onTap: () {
                      Navigator.of(context).pop();
                      ref.read(sessionProvider.notifier).signOut();
                    },
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _DrawerItem extends StatelessWidget {
  const _DrawerItem({
    required this.icon,
    required this.label,
    required this.onTap,
    this.selected = false,
    this.badge,
    this.color,
  });

  final IconData icon;
  final String label;
  final VoidCallback onTap;
  final bool selected;
  final String? badge;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final fg = color ?? (selected ? p.action : p.text);
    return Padding(
      padding: const EdgeInsets.only(bottom: 2),
      child: Material(
        color: selected ? p.action.withValues(alpha: 0.08) : Colors.transparent,
        borderRadius: BorderRadius.circular(12),
        child: InkWell(
          borderRadius: BorderRadius.circular(12),
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 11),
            child: Row(children: [
              Icon(icon, size: 20, color: fg),
              const SizedBox(width: 12),
              Expanded(
                child: Text(
                  label,
                  style: AppText.bodyStrong.copyWith(
                    fontSize: 14,
                    color: fg,
                    fontWeight: selected ? FontWeight.w700 : FontWeight.w600,
                  ),
                ),
              ),
              if (badge != null)
                Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                  decoration: BoxDecoration(
                    color: p.action,
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Text(
                    badge!,
                    style: AppText.caption.copyWith(
                      color: p.onAction,
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
            ]),
          ),
        ),
      ),
    );
  }
}

// ignore: unused_element
const _keep = AppColors.ink;
