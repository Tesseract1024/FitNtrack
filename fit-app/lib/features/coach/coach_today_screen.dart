import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/common.dart';
import '../../core/widgets/plate.dart';
import '../auth/session_controller.dart';
import '../client/profile/change_password_sheet.dart';
import '../messages/messages.dart';
import '../notifications/notifications.dart';
import 'data/coach_models.dart';
import 'data/coach_providers.dart';
import 'widgets/coach_widgets.dart';

const _weekdays = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday'
];
const _months = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
];

class CoachTodayScreen extends ConsumerWidget {
  const CoachTodayScreen({super.key});

  Future<void> _refresh(WidgetRef ref) async {
    ref.invalidate(overviewProvider);
    ref.invalidate(activityProvider);
    ref.invalidate(unreadCountProvider);
    try {
      await Future.wait([
        ref.read(overviewProvider.future),
        ref.read(activityProvider.future)
      ]);
    } catch (_) {
      // Each section shows its own error.
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = context.palette;
    final coach = ref.watch(sessionProvider.select((s) => s.user));
    final overview = ref.watch(overviewProvider);
    final unread = ref.watch(coachUnreadMessagesProvider).asData?.value ?? 0;
    final now = DateTime.now();
    final side = math.max(16.0, (MediaQuery.sizeOf(context).width - 760) / 2);

    return SafeArea(
      bottom: false,
      child: RefreshIndicator(
        onRefresh: () => _refresh(ref),
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: EdgeInsets.fromLTRB(side, 16, side, 24),
          children: [
            Row(children: [
              Expanded(
                child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                          '${_weekdays[now.weekday - 1]}, ${now.day} ${_months[now.month - 1]}',
                          style: AppText.label.copyWith(color: p.muted)),
                      const SizedBox(height: 2),
                      Text('Home', style: AppText.display),
                    ]),
              ),
              IconButton(
                tooltip: 'Messages',
                onPressed: () => context.push('/coach/messages'),
                icon: Badge(
                  isLabelVisible: unread > 0,
                  label: Text(unread > 99 ? '99+' : '$unread'),
                  child: Icon(Icons.chat_bubble_outline_rounded, color: p.text),
                ),
              ),
              const NotificationBell(),
              const SizedBox(width: 4),
              Semantics(
                button: true,
                label: 'Open admin menu',
                child: InkWell(
                  customBorder: const CircleBorder(),
                  onTap: () {
                    Haptics.tap();
                    final scaffold = Scaffold.maybeOf(context);
                    if (scaffold != null && scaffold.hasEndDrawer) {
                      scaffold.openEndDrawer();
                    } else {
                      _account(context, ref);
                    }
                  },
                  child: Initials(name: coach?.fullName ?? 'Coach', size: 44),
                ),
              ),
            ]),
            const SizedBox(height: 18),
            overview.when(
              loading: () => const _Loading(),
              error: (e, _) => SizedBox(
                  height: 260,
                  child: ErrorView(
                      error: e,
                      onRetry: () => ref.invalidate(overviewProvider))),
              data: (o) => _Body(o: o),
            ),
          ],
        ),
      ),
    );
  }

  void _account(BuildContext context, WidgetRef ref) {
    showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      builder: (ctx) {
        final u = ref.read(sessionProvider).user;
        return SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
            child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(u?.fullName ?? 'Coach', style: AppText.title),
                  Text(u?.email ?? '',
                      style: AppText.body.copyWith(color: ctx.palette.muted)),
                  const SizedBox(height: 16),
                  OutlinedButton.icon(
                    onPressed: () {
                      Navigator.of(ctx).pop();
                      showChangePassword(context);
                    },
                    icon: const Icon(Icons.lock_outline_rounded),
                    label: const Text('Change password'),
                  ),
                  const SizedBox(height: 8),
                  OutlinedButton.icon(
                    onPressed: () {
                      Navigator.of(ctx).pop();
                      ref.read(sessionProvider.notifier).signOut();
                    },
                    icon: const Icon(Icons.logout_rounded),
                    label: const Text('Sign out'),
                  ),
                ]),
          ),
        );
      },
    );
  }
}

enum _TodayPanel { clients, activity }

enum _RosterFilter { all, active, attention }

PlateStatus _rosterStatus(RosterRow r) {
  if (r.daysSinceActivity == null || r.daysSinceActivity! >= 3) {
    return PlateStatus.attention;
  }
  if ((!r.loggedToday && !r.checkedInToday) || r.pendingCheckins > 0) {
    return PlateStatus.due;
  }
  return PlateStatus.onTrack;
}

class _Body extends ConsumerStatefulWidget {
  const _Body({required this.o});
  final Overview o;

  @override
  ConsumerState<_Body> createState() => _BodyState();
}

class _BodyState extends ConsumerState<_Body> {
  _TodayPanel _panel = _TodayPanel.clients;
  _RosterFilter _rosterFilter = _RosterFilter.all;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final o = widget.o;

    final filteredRoster = switch (_rosterFilter) {
      _RosterFilter.all => o.roster,
      _RosterFilter.active =>
        o.roster.where((r) => _rosterStatus(r) == PlateStatus.onTrack).toList(),
      _RosterFilter.attention =>
        o.roster.where((r) => _rosterStatus(r) != PlateStatus.onTrack).toList(),
    };

    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      LayoutBuilder(builder: (context, c) {
        final cols = c.maxWidth >= 560 ? 4 : 2;
        final tiles = [
          FigureTile(
            label: 'Trained today, of ${plural(o.activeClients, 'client')}',
            value: '${o.trainedToday}',
            color: o.trainedToday > 0 ? p.good : null,
          ),
          FigureTile(
            label: o.checkinsWithForms > 0
                ? (o.checkinsPending > 0
                    ? 'Monthly check-ins, ${o.checkinsPending} pending'
                    : 'Monthly check-ins, all done')
                : 'Checked in today',
            value: o.checkinsWithForms > 0
                ? '${o.checkinsSubmittedPeriod}/${o.checkinsWithForms}'
                : '${o.checkinsToday}',
            color: o.checkinsWithForms > 0 && o.checkinsPending == 0
                ? p.good
                : null,
          ),
          FigureTile(
            label: 'Waiting for your review',
            value: '${o.reviewQueue}',
            color: o.reviewQueue > 0 ? p.dueText : null,
            onTap: () => context.go('/coach/checkins'),
          ),
          FigureTile(
              label: 'Workouts in the last 7 days', value: '${o.workoutsWeek}'),
        ];
        const gap = 10.0;
        final w = (c.maxWidth - gap * (cols - 1)) / cols;
        return Wrap(
            spacing: gap,
            runSpacing: gap,
            children: [for (final t in tiles) SizedBox(width: w, child: t)]);
      }),
      const SizedBox(height: 14),
      _NeedsYou(o: o),
      const SizedBox(height: 16),

      // Segmented switcher between Clients & Recent activity so Today stays clean
      Container(
        padding: const EdgeInsets.all(4),
        decoration: BoxDecoration(
          color: p.surfaceHigh,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: p.line),
        ),
        child: Row(children: [
          Expanded(
            child: _SegmentBtn(
              label: 'Clients (${o.roster.length})',
              selected: _panel == _TodayPanel.clients,
              onTap: () => setState(() => _panel = _TodayPanel.clients),
            ),
          ),
          Expanded(
            child: _SegmentBtn(
              label: 'Recent activity',
              selected: _panel == _TodayPanel.activity,
              onTap: () => setState(() => _panel = _TodayPanel.activity),
            ),
          ),
        ]),
      ),
      const SizedBox(height: 12),

      if (_panel == _TodayPanel.clients) ...[
        Row(children: [
          Expanded(
            child: SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(children: [
                _FilterChipBtn(
                  label: 'All',
                  selected: _rosterFilter == _RosterFilter.all,
                  onTap: () => setState(() => _rosterFilter = _RosterFilter.all),
                ),
                const SizedBox(width: 6),
                _FilterChipBtn(
                  label: 'Active today',
                  selected: _rosterFilter == _RosterFilter.active,
                  onTap: () =>
                      setState(() => _rosterFilter = _RosterFilter.active),
                ),
                const SizedBox(width: 6),
                _FilterChipBtn(
                  label: 'Needs attention',
                  selected: _rosterFilter == _RosterFilter.attention,
                  onTap: () =>
                      setState(() => _rosterFilter = _RosterFilter.attention),
                ),
              ]),
            ),
          ),
          TextButton(
            onPressed: () => context.go('/coach/clients'),
            style: TextButton.styleFrom(
              minimumSize: const Size(0, 32),
              padding: const EdgeInsets.symmetric(horizontal: 8),
            ),
            child: const Text('See all'),
          ),
        ]),
        const SizedBox(height: 8),
        if (o.roster.isEmpty)
          AppCard(
            child:
                Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('No active clients yet', style: AppText.bodyStrong),
              const SizedBox(height: 4),
              Text(
                  'Add a client and share their username and password with them.',
                  style: AppText.body.copyWith(color: p.muted, fontSize: 14)),
              const SizedBox(height: 12),
              FilledButton(
                  onPressed: () => context.go('/coach/clients?add=1'),
                  child: const Text('Add a client')),
            ]),
          )
        else if (filteredRoster.isEmpty)
          AppCard(
            padding: const EdgeInsets.all(16),
            child: Text(
              'No clients match this filter.',
              style: AppText.caption.copyWith(color: p.muted),
            ),
          )
        else
          AppCard(
            padding: EdgeInsets.zero,
            child: Column(children: [
              for (var i = 0; i < filteredRoster.length; i++) ...[
                if (i > 0)
                  Divider(height: 1, color: p.line, indent: 16, endIndent: 16),
                _RosterTile(r: filteredRoster[i]),
              ],
            ]),
          ),
        const SizedBox(height: 10),
        Wrap(spacing: 14, runSpacing: 6, children: [
          const _Legend(status: PlateStatus.onTrack, text: 'Active today'),
          const _Legend(
              status: PlateStatus.due, text: 'Check-in due or not logged'),
          const _Legend(status: PlateStatus.attention, text: 'Quiet 3+ days'),
        ]),
      ] else ...[
        const _Activity(),
      ],
    ]);
  }
}

class _SegmentBtn extends StatelessWidget {
  const _SegmentBtn({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Material(
      color: selected ? p.surface : Colors.transparent,
      borderRadius: BorderRadius.circular(10),
      child: InkWell(
        borderRadius: BorderRadius.circular(10),
        onTap: () {
          Haptics.tap();
          onTap();
        },
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 8),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(10),
            border: selected ? Border.all(color: p.line) : null,
          ),
          child: Center(
            child: Text(
              label,
              style: AppText.caption.copyWith(
                color: selected ? p.text : p.muted,
                fontWeight: selected ? FontWeight.w700 : FontWeight.w600,
                fontSize: 12.5,
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _FilterChipBtn extends StatelessWidget {
  const _FilterChipBtn({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Material(
      color: selected ? p.text : p.surface,
      borderRadius: BorderRadius.circular(18),
      child: InkWell(
        borderRadius: BorderRadius.circular(18),
        onTap: () {
          Haptics.tap();
          onTap();
        },
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(18),
            border: Border.all(color: selected ? p.text : p.line),
          ),
          child: Text(
            label,
            style: AppText.caption.copyWith(
              color: selected ? p.surface : p.text,
              fontWeight: selected ? FontWeight.w700 : FontWeight.w600,
              fontSize: 11.5,
            ),
          ),
        ),
      ),
    );
  }
}

class _NeedsYou extends StatelessWidget {
  const _NeedsYou({required this.o});
  final Overview o;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final items = <(PlateStatus, String, VoidCallback)>[
      for (final a in o.painAlerts)
        (
          PlateStatus.attention,
          '${a.clientName}: ${a.bodyArea} (${a.severity}/10)${a.exerciseName != null ? ' · ${a.exerciseName}' : ''}',
          () => context.push('/coach/clients/${a.clientId}'),
        ),
      for (final pAlert in o.plateauAlerts)
        (
          PlateStatus.due,
          '${pAlert.fullName}: ${pAlert.reason}',
          () => context.push('/coach/clients/${pAlert.clientId}'),
        ),
      if (o.reviewQueue > 0)
        (
          PlateStatus.due,
          '${plural(o.reviewQueue, 'check-in')} waiting for review',
          () => context.go('/coach/checkins')
        ),
      for (final q in o.needsAttention)
        (
          PlateStatus.attention,
          '${q.fullName} has been quiet ${q.daysSinceActivity == null ? 'since joining' : 'for ${plural(q.daysSinceActivity!, 'day')}'}',
          () => context.push('/coach/clients/${q.id}'),
        ),
      if (o.withoutProgram > 0)
        (
          PlateStatus.due,
          '${plural(o.withoutProgram, 'client')} without a program',
          () => context.go('/coach/clients')
        ),
      if (o.invitedClients > 0)
        (
          PlateStatus.none,
          '${plural(o.invitedClients, 'client')} without a login yet',
          () => context.go('/coach/clients')
        ),
    ];

    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      const SectionHeader('Needs you'),
      if (items.isEmpty)
        AppCard(
          child: Row(children: [
            IconTile(icon: Icons.check_rounded, color: p.good, size: 44),
            const SizedBox(width: 14),
            Expanded(
                child: Text('Nothing needs you right now.',
                    style: AppText.bodyStrong)),
          ]),
        )
      else
        AppCard(
          padding: EdgeInsets.zero,
          child: Column(children: [
            for (var i = 0; i < items.length; i++) ...[
              if (i > 0)
                Divider(height: 1, color: p.line, indent: 16, endIndent: 16),
              InkWell(
                onTap: items[i].$3,
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(16, 14, 10, 14),
                  child: Row(children: [
                    StatusPlate(status: items[i].$1, height: 22),
                    const SizedBox(width: 12),
                    Expanded(
                        child: Text(items[i].$2,
                            style: AppText.bodyStrong.copyWith(fontSize: 15))),
                    Icon(Icons.chevron_right_rounded, color: p.muted),
                  ]),
                ),
              ),
            ],
          ]),
        ),
    ]);
  }
}

class _RosterTile extends ConsumerWidget {
  const _RosterTile({required this.r});
  final RosterRow r;

  PlateStatus get _status {
    if (r.daysSinceActivity == null || r.daysSinceActivity! >= 3)
      return PlateStatus.attention;
    if ((!r.loggedToday && !r.checkedInToday) || r.pendingCheckins > 0)
      return PlateStatus.due;
    return PlateStatus.onTrack;
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = context.palette;
    final week = List<PlateStatus>.generate(7,
        (i) => i < r.workoutsThisWeek ? PlateStatus.onTrack : PlateStatus.none);
    return InkWell(
      onTap: () => context.push('/coach/clients/${r.id}'),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(14, 12, 4, 12),
        child: Row(children: [
          StatusPlate(status: _status, height: 36),
          const SizedBox(width: 12),
          Expanded(
            child:
                Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Flexible(
                    child: Text(r.fullName,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: AppText.bodyStrong)),
                if (r.unreviewedCheckins > 0) ...[
                  const SizedBox(width: 6),
                  StatusChip('${r.unreviewedCheckins} to review',
                      tone: ChipTone.due),
                ],
              ]),
              const SizedBox(height: 2),
              Text(
                '${r.programName ?? 'No program'}  ·  ${relativeTime(r.lastActivityAt, never: 'No activity yet')}',
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: AppText.caption.copyWith(color: p.muted, fontSize: 13),
              ),
              const SizedBox(height: 6),
              AdherencePlates(days: week, height: 12),
            ]),
          ),
          IconButton(
            tooltip: 'View as ${r.fullName}',
            icon: Icon(Icons.visibility_outlined, color: p.action),
            onPressed: () =>
                viewAsClient(context, ref, id: r.id, name: r.fullName),
          ),
        ]),
      ),
    );
  }
}

class _Legend extends StatelessWidget {
  const _Legend({required this.status, required this.text});
  final PlateStatus status;
  final String text;
  @override
  Widget build(BuildContext context) =>
      Row(mainAxisSize: MainAxisSize.min, children: [
        StatusPlate(status: status, height: 12, width: 4),
        const SizedBox(width: 6),
        Text(text,
            style: AppText.caption
                .copyWith(color: context.palette.muted, fontSize: 12)),
      ]);
}

enum _ActivityFilter { all, workouts, logs, checkins }

extension on _ActivityFilter {
  String get label => switch (this) {
        _ActivityFilter.all => 'All',
        _ActivityFilter.workouts => 'Workouts',
        _ActivityFilter.logs => 'Daily logs',
        _ActivityFilter.checkins => 'Check-ins',
      };

  bool matches(String type) => switch (this) {
        _ActivityFilter.all => true,
        _ActivityFilter.workouts => type == 'workout_completed',
        _ActivityFilter.logs => type == 'daily_log',
        _ActivityFilter.checkins =>
          type == 'checkin_submitted' || type == 'photo_uploaded',
      };
}

class _Activity extends ConsumerStatefulWidget {
  const _Activity();

  @override
  ConsumerState<_Activity> createState() => _ActivityState();
}

class _ActivityState extends ConsumerState<_Activity> {
  _ActivityFilter _filter = _ActivityFilter.all;
  bool _expanded = false;
  static const _collapsedCount = 5;

  IconData _icon(String type) => switch (type) {
        'workout_completed' => Icons.fitness_center_rounded,
        'checkin_submitted' => Icons.fact_check_rounded,
        'daily_log' => Icons.edit_calendar_rounded,
        'photo_uploaded' => Icons.photo_camera_outlined,
        _ => Icons.login_rounded,
      };

  Color _iconColor(AppPalette p, String type) => switch (type) {
        'workout_completed' => p.action,
        'checkin_submitted' => p.good,
        'photo_uploaded' => p.water,
        _ => p.text,
      };

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final feed = ref.watch(activityProvider);
    return feed.when(
      loading: () => const SkeletonBox(height: 120),
      error: (e, _) => SizedBox(
          height: 180,
          child: ErrorView(
              error: e, onRetry: () => ref.invalidate(activityProvider))),
      data: (list) {
        if (list.isEmpty) {
          return AppCard(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 16),
            child: Text(
              'When clients train, check in or log, it shows up here.',
              style: AppText.caption.copyWith(color: p.muted),
            ),
          );
        }

        final filtered = list.where((a) => _filter.matches(a.type)).toList();
        final visible = _expanded
            ? filtered
            : filtered.take(_collapsedCount).toList();
        final hasMore = filtered.length > _collapsedCount;

        return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(children: [
              for (final f in _ActivityFilter.values) ...[
                if (f != _ActivityFilter.all) const SizedBox(width: 6),
                Builder(builder: (_) {
                  final active = f == _filter;
                  final count =
                      list.where((a) => f.matches(a.type)).length;
                  return Material(
                    color: active ? p.text : p.surface,
                    borderRadius: BorderRadius.circular(20),
                    child: InkWell(
                      borderRadius: BorderRadius.circular(20),
                      onTap: () {
                        Haptics.tap();
                        setState(() {
                          _filter = f;
                          _expanded = false;
                        });
                      },
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 11, vertical: 6),
                        decoration: BoxDecoration(
                          borderRadius: BorderRadius.circular(20),
                          border: Border.all(
                              color: active ? p.text : p.line),
                        ),
                        child: Row(mainAxisSize: MainAxisSize.min, children: [
                          Text(
                            f.label,
                            style: AppText.caption.copyWith(
                              color: active ? p.surface : p.text,
                              fontWeight:
                                  active ? FontWeight.w700 : FontWeight.w600,
                              fontSize: 12,
                            ),
                          ),
                          const SizedBox(width: 5),
                          Text(
                            '$count',
                            style: AppText.caption.copyWith(
                              color: active
                                  ? p.surface.withValues(alpha: 0.7)
                                  : p.muted,
                              fontSize: 11,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ]),
                      ),
                    ),
                  );
                }),
              ],
            ]),
          ),
          const SizedBox(height: 10),
          if (filtered.isEmpty)
            AppCard(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 16),
              child: Text(
                'No ${_filter.label.toLowerCase()} activity yet.',
                style: AppText.caption.copyWith(color: p.muted),
              ),
            )
          else
            AppCard(
              padding: EdgeInsets.zero,
              child: Column(children: [
                for (var i = 0; i < visible.length; i++) ...[
                  if (i > 0)
                    Divider(height: 1, color: p.line, indent: 58, endIndent: 14),
                  Builder(builder: (_) {
                    final item = visible[i];
                    return InkWell(
                      onTap: item.clientId.isEmpty
                          ? null
                          : () => context
                              .push('/coach/clients/${item.clientId}'),
                      child: Padding(
                        padding: const EdgeInsets.fromLTRB(14, 10, 12, 10),
                        child: Row(
                            crossAxisAlignment: CrossAxisAlignment.center,
                            children: [
                              IconTile(
                                icon: _icon(item.type),
                                color: _iconColor(p, item.type),
                                size: 32,
                              ),
                              const SizedBox(width: 12),
                              Expanded(
                                child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Row(children: [
                                        Expanded(
                                          child: Text(
                                            item.clientName,
                                            style: AppText.bodyStrong
                                                .copyWith(fontSize: 13.5),
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                          ),
                                        ),
                                        const SizedBox(width: 8),
                                        Text(
                                          relativeTime(item.at),
                                          style: AppText.caption.copyWith(
                                              color: p.muted, fontSize: 11),
                                        ),
                                      ]),
                                      const SizedBox(height: 2),
                                      Text(
                                        item.summary,
                                        style: AppText.caption.copyWith(
                                            color: p.muted, fontSize: 12),
                                        maxLines: 2,
                                        overflow: TextOverflow.ellipsis,
                                      ),
                                    ]),
                              ),
                              if (item.clientId.isNotEmpty) ...[
                                const SizedBox(width: 4),
                                Icon(Icons.chevron_right_rounded,
                                    size: 18, color: p.muted),
                              ],
                            ]),
                      ),
                    );
                  }),
                ],
                if (hasMore) ...[
                  Divider(height: 1, color: p.line),
                  InkWell(
                    onTap: () {
                      Haptics.tap();
                      setState(() => _expanded = !_expanded);
                    },
                    child: Padding(
                      padding: const EdgeInsets.symmetric(vertical: 10),
                      child: Center(
                        child: Text(
                          _expanded
                              ? 'Show less'
                              : 'Show all (${filtered.length})',
                          style: AppText.caption.copyWith(
                            color: p.action,
                            fontWeight: FontWeight.w700,
                            fontSize: 12.5,
                          ),
                        ),
                      ),
                    ),
                  ),
                ],
              ]),
            ),
        ]);
      },
    );
  }
}

class _Loading extends StatelessWidget {
  const _Loading();
  @override
  Widget build(BuildContext context) => const Column(children: [
        Row(children: [
          Expanded(child: SkeletonBox(height: 84)),
          SizedBox(width: 10),
          Expanded(child: SkeletonBox(height: 84)),
        ]),
        SizedBox(height: 10),
        Row(children: [
          Expanded(child: SkeletonBox(height: 84)),
          SizedBox(width: 10),
          Expanded(child: SkeletonBox(height: 84)),
        ]),
        SizedBox(height: 20),
        SkeletonBox(height: 160),
      ]);
}

// ignore: unused_element
const _keep = AppColors.ink;
