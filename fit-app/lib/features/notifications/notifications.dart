import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/api/api_exception.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/json.dart';
import '../../core/widgets/common.dart';
import '../auth/session_controller.dart';
import '../client/data/client_providers.dart';
import '../coach/data/coach_providers.dart';
import '../coach/widgets/review_sheet.dart';

class AppNotification {
  const AppNotification(
      {required this.id,
      required this.type,
      required this.title,
      this.body,
      this.link,
      this.read = false,
      this.at});
  final String id, type, title;
  final String? body, link;
  final bool read;
  final DateTime? at;

  factory AppNotification.fromJson(Map<String, dynamic> j) => AppNotification(
        id: js(j['id']) ?? '',
        type: js(j['type']) ?? '',
        title: js(j['title']) ?? '',
        body: js(j['body']),
        link: js(j['link']),
        read: j['readAt'] != null,
        at: DateTime.tryParse(js(j['createdAt']) ?? '')?.toLocal(),
      );
}

final notificationsProvider =
    FutureProvider.autoDispose<List<AppNotification>>((ref) async {
  ref.watch(sessionProvider.select((s) => s.user?.id));
  final r = await ref
      .watch(apiProvider)
      .get('/me/notifications', query: {'limit': 50});
  return jlist(r.map['items']).map(AppNotification.fromJson).toList();
});

final unreadCountProvider = FutureProvider.autoDispose<int>((ref) async {
  ref.watch(sessionProvider.select((s) => s.user?.id));
  final r = await ref.watch(apiProvider).get('/me/notifications/unread-count');
  return ji(r.map['count']) ?? 0;
});

/// The bell with an unread badge. Checks for new notifications every minute
/// while it is on screen (and the app refreshes it when it comes back to the front).
class NotificationBell extends ConsumerStatefulWidget {
  const NotificationBell({super.key, this.color});
  final Color? color;
  @override
  ConsumerState<NotificationBell> createState() => _NotificationBellState();
}

class _NotificationBellState extends ConsumerState<NotificationBell> {
  Timer? _poll;

  @override
  void initState() {
    super.initState();
    _poll = Timer.periodic(const Duration(seconds: 60), (_) {
      if (mounted) ref.invalidate(unreadCountProvider);
    });
  }

  @override
  void dispose() {
    _poll?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final count = ref.watch(unreadCountProvider).asData?.value ?? 0;
    return Semantics(
      button: true,
      label: count == 0 ? 'Notifications' : 'Notifications, $count unread',
      excludeSemantics: true,
      child: IconButton(
        tooltip: 'Notifications',
        onPressed: () {
          Haptics.tap();
          context.push('/notifications');
        },
        icon: Badge(
          isLabelVisible: count > 0,
          backgroundColor: p.bad,
          label: Text(count > 99 ? '99+' : '$count'),
          child: Icon(
              count > 0
                  ? Icons.notifications_active_rounded
                  : Icons.notifications_none_rounded,
              color: widget.color ?? p.text,
              size: 26),
        ),
      ),
    );
  }
}

String _when(DateTime? t) {
  if (t == null) return '';
  final d = DateTime.now().difference(t);
  if (d.inMinutes < 1) return 'Just now';
  if (d.inMinutes < 60) return '${d.inMinutes} min ago';
  if (d.inHours < 24) return '${d.inHours} h ago';
  if (d.inDays == 1) return 'Yesterday';
  if (d.inDays < 7) return '${d.inDays} days ago';
  const m = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec'
  ];
  return '${t.day} ${m[t.month - 1]}';
}

class NotificationsScreen extends ConsumerWidget {
  const NotificationsScreen({super.key});

  (IconData, Color) _look(String type, AppPalette p) => switch (type) {
        'program_assigned' => (Icons.event_note_rounded, p.action),
        'program_updated' => (Icons.update_rounded, p.action),
        'checkin_reviewed' => (Icons.mark_chat_read_rounded, p.good),
        'checkin_submitted' => (Icons.fact_check_rounded, p.action),
        'workout_completed' => (Icons.fitness_center_rounded, p.good),
        'workout_skipped' => (Icons.remove_circle_outline_rounded, p.dueText),
        'pain_reported' => (Icons.healing_rounded, p.bad),
        'pain_response' => (Icons.healing_rounded, p.good),
        'client_deleted_account' => (Icons.person_off_outlined, p.bad),
        _ => (Icons.notifications_rounded, p.muted),
      };

  Future<void> _open(
      BuildContext context, WidgetRef ref, AppNotification n) async {
    final session = ref.read(sessionProvider);
    // A coach viewing as a client only looks; the client's unread marks stay.
    if (!n.read && !session.isImpersonating) {
      try {
        await ref.read(apiProvider).post('/me/notifications/${n.id}/read');
      } catch (_) {
        // Not worth bothering the user about.
      }
      ref.invalidate(notificationsProvider);
      ref.invalidate(unreadCountProvider);
    }
    if (!context.mounted) return;

    final link = n.link ?? '';
    final isCoach = session.user?.isAdmin == true;
    if (link == 'program' && !isCoach) {
      ref.invalidate(todayProvider);
      ref.invalidate(scheduleProvider);
      ref.invalidate(programProvider);
      context.go('/client/workouts');
    } else if (link == 'checkins' && !isCoach) {
      context.go('/client/today');
    } else if (link == 'progress' && !isCoach) {
      context.go('/client/progress');
    } else if (link.startsWith('client:') && isCoach) {
      context.push('/coach/clients/${link.substring(7)}');
    } else if (link.startsWith('review:') && isCoach) {
      ref.invalidate(reviewQueueProvider);
      await showReviewSheet(context, link.substring(7));
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = context.palette;
    final list = ref.watch(notificationsProvider);
    final impersonating =
        ref.watch(sessionProvider.select((s) => s.isImpersonating));
    final hasUnread = list.asData?.value.any((n) => !n.read) ?? false;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Notifications'),
        actions: [
          if (hasUnread && !impersonating)
            TextButton(
              onPressed: () async {
                final messenger = ScaffoldMessenger.of(context);
                try {
                  await ref
                      .read(apiProvider)
                      .post('/me/notifications/read-all');
                  ref.invalidate(notificationsProvider);
                  ref.invalidate(unreadCountProvider);
                } catch (e) {
                  messenger.showSnackBar(
                      SnackBar(content: Text(ApiException.wrap(e).message)));
                }
              },
              child: const Text('Mark all read'),
            ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: () async {
          ref.invalidate(notificationsProvider);
          ref.invalidate(unreadCountProvider);
          try {
            await ref.read(notificationsProvider.future);
          } catch (_) {}
        },
        child: list.when(
          loading: () =>
              ListView(padding: const EdgeInsets.all(16), children: const [
            SkeletonBox(height: 64),
            SizedBox(height: 8),
            SkeletonBox(height: 64),
            SizedBox(height: 8),
            SkeletonBox(height: 64),
          ]),
          error: (e, _) => ListView(children: [
            SizedBox(
                height: 320,
                child: ErrorView(
                    error: e,
                    onRetry: () => ref.invalidate(notificationsProvider))),
          ]),
          data: (items) => items.isEmpty
              ? ListView(children: [
                  const SizedBox(height: 120),
                  Icon(Icons.notifications_none_rounded,
                      size: 48, color: p.muted),
                  const SizedBox(height: 12),
                  Text('No notifications yet',
                      textAlign: TextAlign.center, style: AppText.subtitle),
                  const SizedBox(height: 4),
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 32),
                    child: Text(
                      'New programs, check-in replies and client activity show up here.',
                      textAlign: TextAlign.center,
                      style: AppText.body.copyWith(color: p.muted),
                    ),
                  ),
                ])
              : ListView.separated(
                  padding: const EdgeInsets.symmetric(vertical: 8),
                  itemCount: items.length,
                  separatorBuilder: (_, __) =>
                      Divider(height: 1, color: p.line, indent: 72),
                  itemBuilder: (_, i) {
                    final n = items[i];
                    final (icon, color) = _look(n.type, p);
                    return Material(
                      color: n.read
                          ? Colors.transparent
                          : p.action.withValues(alpha: 0.06),
                      child: InkWell(
                        onTap: () => _open(context, ref, n),
                        child: Padding(
                          padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
                          child: Row(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Container(
                                  width: 40,
                                  height: 40,
                                  decoration: BoxDecoration(
                                      color: color.withValues(alpha: 0.12),
                                      shape: BoxShape.circle),
                                  child: Icon(icon, color: color, size: 20),
                                ),
                                const SizedBox(width: 16),
                                Expanded(
                                  child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Text(n.title,
                                            style: n.read
                                                ? AppText.body
                                                    .copyWith(fontSize: 15)
                                                : AppText.bodyStrong
                                                    .copyWith(fontSize: 15)),
                                        if ((n.body ?? '').isNotEmpty) ...[
                                          const SizedBox(height: 2),
                                          Text(n.body!,
                                              maxLines: 3,
                                              overflow: TextOverflow.ellipsis,
                                              style: AppText.caption.copyWith(
                                                  color: p.muted,
                                                  fontSize: 14)),
                                        ],
                                        const SizedBox(height: 4),
                                        Text(_when(n.at),
                                            style: AppText.caption.copyWith(
                                                color: p.muted, fontSize: 12)),
                                      ]),
                                ),
                                if (!n.read)
                                  Padding(
                                    padding:
                                        const EdgeInsets.only(top: 6, left: 8),
                                    child: Container(
                                        width: 9,
                                        height: 9,
                                        decoration: BoxDecoration(
                                            color: p.action,
                                            shape: BoxShape.circle)),
                                  ),
                              ]),
                        ),
                      ),
                    );
                  },
                ),
        ),
      ),
    );
  }
}

// ignore: unused_element
const _keep = AppColors.ink;
