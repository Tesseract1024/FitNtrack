import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/utils/dates.dart';
import '../../../core/widgets/common.dart';
import '../../../core/widgets/plate.dart';
import '../../auth/session_controller.dart';
import '../data/client_logic.dart';
import '../data/client_providers.dart';
import '../models/client_models.dart';
import '../checkin/checkin_providers.dart';
import '../checkin/checkin_screen.dart';
import '../profile/change_password_sheet.dart';
import '../progress/log_sheets.dart';
import '../progress/progress_models.dart';
import '../progress/progress_providers.dart';
import '../steps/steps_card.dart';
import '../steps/steps_controller.dart';
import '../water/water_card.dart';
import '../water/water_controller.dart';
import '../../messages/messages.dart';
import '../../notifications/notifications.dart';
import 'weight_progress_card.dart';

const _weekdays = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday'
];
const _monthsLong = [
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

class TodayScreen extends ConsumerWidget {
  const TodayScreen({super.key});

  Future<void> _refresh(WidgetRef ref) async {
    await ref.read(syncRunnerProvider).run();
    ref.invalidate(todayProvider);
    ref.invalidate(scheduleProvider);
    ref.invalidate(pendingOpsProvider);
    ref.invalidate(dueCheckinsProvider);
    ref.invalidate(dailyLogsProvider);
    ref.invalidate(weeklyLogProvider);
    ref.invalidate(unreadCountProvider);
    ref.invalidate(clientUnreadMessagesProvider);
    ref.invalidate(weightTrendProvider);
    final steps = ref.read(stepsProvider.notifier).reload();
    final water = ref.read(waterProvider.notifier).reload();
    Future<void> quiet(Future<Object?> f) async {
      try {
        await f;
      } catch (_) {
        // Errors are shown by the screen itself; refresh just waits.
      }
    }

    await Future.wait([
      quiet(ref.read(todayProvider.future)),
      quiet(ref.read(scheduleProvider.future)),
      quiet(water),
      quiet(steps)
    ]);
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(sessionProvider.select((s) => s.user));
    final today = ref.watch(todayProvider);
    final schedule = ref.watch(scheduleProvider);
    final pending = ref.watch(pendingOpsProvider).asData?.value ?? 0;
    final now = DateTime.now();

    final entries = schedule.asData?.value.value ?? const <ScheduleEntry>[];
    final streak = computeStreak(entries, now);

    // Phones use the full width; on tablets the column stays readable (max 640 dp).
    final side = math.max(16.0, (MediaQuery.sizeOf(context).width - 640) / 2);

    final p = context.palette;

    return SafeArea(
      bottom: false,
      child: RefreshIndicator(
        onRefresh: () => _refresh(ref),
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: EdgeInsets.fromLTRB(side, 8, side, 28),
          children: [
            Row(children: [
              Expanded(
                child: Text(
                  '${_weekdays[now.weekday - 1]}, ${now.day} ${_monthsLong[now.month - 1]}',
                  style: AppText.caption
                      .copyWith(color: p.muted, fontWeight: FontWeight.w600),
                ),
              ),
              const MessagesButton(),
              const NotificationBell(),
            ]),
            Text(
              '${greeting(now)}, ${user?.firstName ?? ''}',
              style: AppText.display,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
            const SizedBox(height: 14),
            const _DefaultPasswordReminder(),
            if (today.asData?.value.fromCache == true) ...[
              const NoticeBar(
                  text: "You're offline. Showing your last saved plan."),
              const SizedBox(height: 10),
            ],
            if (pending > 0) ...[
              NoticeBar(
                icon: Icons.sync_rounded,
                text:
                    '$pending ${pending == 1 ? 'change is' : 'changes are'} waiting to sync.',
              ),
              const SizedBox(height: 10),
            ],
            today.when(
              loading: () => const _CardSkeleton(),
              error: (e, _) => AppCard(
                  child: ErrorViewInline(
                      error: e, onRetry: () => ref.invalidate(todayProvider))),
              data: (c) => _WorkoutCard(data: c.value),
            ),
            const SizedBox(height: 10),
            _WeekStrip(
                entries: entries,
                loading: schedule.isLoading && entries.isEmpty,
                streak: streak),
            const SizedBox(height: 16),
            const SectionHeader('Daily habits'),
            const StepsCard(),
            const SizedBox(height: 10),
            const WaterCard(),
            const CheckinCard(),
            const SizedBox(height: 10),
            const _DailyLogCard(),
            const SizedBox(height: 16),
            const SectionHeader('Your progress'),
            const WeightProgressCard(),
          ],
        ),
      ),
    );
  }
}

class ErrorViewInline extends StatelessWidget {
  const ErrorViewInline(
      {super.key, required this.error, required this.onRetry});
  final Object error;
  final VoidCallback onRetry;
  @override
  Widget build(BuildContext context) =>
      SizedBox(height: 180, child: ErrorView(error: error, onRetry: onRetry));
}

class _CardSkeleton extends StatelessWidget {
  const _CardSkeleton();
  @override
  Widget build(BuildContext context) => const AppCard(
        padding: EdgeInsets.all(20),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          SkeletonBox(height: 14, width: 110),
          SizedBox(height: 12),
          SkeletonBox(height: 26, width: 200),
          SizedBox(height: 10),
          SkeletonBox(height: 14, width: 160),
          SizedBox(height: 22),
          SkeletonBox(height: 54, radius: 14),
        ]),
      );
}

/// This week at a glance: one column per day, a status plate under each date.
class _WeekStrip extends StatelessWidget {
  const _WeekStrip(
      {required this.entries, required this.loading, required this.streak});
  final List<ScheduleEntry> entries;
  final bool loading;
  final int streak;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final today = DateTime.now();
    final days = weekOf(today);
    const letters = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

    var completed = 0;
    var planned = 0;
    for (final d in days) {
      final e = entries.where((x) => x.date == d).firstOrNull;
      if (e != null) {
        final s = statusFor(e, today);
        if (s == PlateStatus.onTrack) completed++;
        if (e.isTrainingDay || s == PlateStatus.onTrack) planned++;
      }
    }
    final pct = planned > 0 ? (completed / planned).clamp(0.0, 1.0) : 0.0;
    final pctInt = (pct * 100).round();

    return AppCard(
      padding: const EdgeInsets.fromLTRB(14, 14, 14, 14),
      child: Column(children: [
        Row(children: [
          Padding(
            padding: const EdgeInsets.only(left: 4),
            child: Text('This week', style: AppText.bodyStrong),
          ),
          const Spacer(),
          Semantics(
            label: streak == 1 ? '1 day streak' : '$streak day streak',
            excludeSemantics: true,
            child: Container(
              padding: const EdgeInsets.fromLTRB(8, 4, 10, 4),
              decoration: BoxDecoration(
                color: (streak > 0 ? p.celebrate : p.muted)
                    .withValues(alpha: 0.11),
                borderRadius: BorderRadius.circular(20),
              ),
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                Icon(Icons.local_fire_department_rounded,
                    size: 16, color: streak > 0 ? p.celebrate : p.muted),
                const SizedBox(width: 4),
                Text(
                  streak == 1 ? '1 day streak' : '$streak day streak',
                  style: AppText.caption.copyWith(
                      fontWeight: FontWeight.w700,
                      color: streak > 0 ? p.text : p.muted),
                ),
              ]),
            ),
          ),
        ]),
        const SizedBox(height: 14),
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            for (var i = 0; i < 7; i++)
              Builder(builder: (_) {
                final d = days[i];
                final e = entries.where((x) => x.date == d).firstOrNull;
                final isToday = d.year == today.year &&
                    d.month == today.month &&
                    d.day == today.day;
                final status = e == null || loading
                    ? PlateStatus.none
                    : statusFor(e, today);
                return Semantics(
                  label: '${_weekdays[i]}: ${_statusWord(status, e)}',
                  excludeSemantics: true,
                  child: SizedBox(
                    width: 38,
                    child: Column(mainAxisSize: MainAxisSize.min, children: [
                      Text(letters[i],
                          style: AppText.caption.copyWith(
                              color: p.muted, fontWeight: FontWeight.w600)),
                      const SizedBox(height: 6),
                      Container(
                        width: 34,
                        height: 34,
                        alignment: Alignment.center,
                        decoration: BoxDecoration(
                          color: isToday ? p.text : Colors.transparent,
                          shape: BoxShape.circle,
                        ),
                        child: Text(
                          '${d.day}',
                          style: AppText.label.copyWith(
                            color: isToday ? p.bg : p.text,
                            fontWeight:
                                isToday ? FontWeight.w800 : FontWeight.w600,
                          ),
                        ),
                      ),
                      const SizedBox(height: 7),
                      StatusPlate(status: status, height: 5, width: 20),
                    ]),
                  ),
                );
              }),
          ],
        ),
        const SizedBox(height: 14),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 9),
          decoration: BoxDecoration(
            color: p.surfaceHigh,
            borderRadius: BorderRadius.circular(AppRadius.control),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(children: [
                Text(
                  planned > 0
                      ? '$completed of $planned workouts done'
                      : '$completed workouts done this week',
                  style: AppText.caption.copyWith(
                      color: p.text, fontWeight: FontWeight.w600),
                ),
                const Spacer(),
                Text(
                  '$pctInt%',
                  style: AppText.caption.copyWith(
                      color: pct >= 1.0 ? p.good : p.action,
                      fontWeight: FontWeight.w800),
                ),
              ]),
              const SizedBox(height: 6),
              ClipRRect(
                borderRadius: BorderRadius.circular(999),
                child: LinearProgressIndicator(
                  value: pct,
                  minHeight: 6,
                  backgroundColor: p.line,
                  valueColor: AlwaysStoppedAnimation(
                      pct >= 1.0 ? p.good : p.action),
                ),
              ),
            ],
          ),
        ),
      ]),
    );
  }

  String _statusWord(PlateStatus s, ScheduleEntry? e) => switch (s) {
        PlateStatus.onTrack => 'workout done',
        PlateStatus.due => 'workout due today',
        PlateStatus.attention => 'missed',
        PlateStatus.none =>
          e?.isTrainingDay == true ? 'upcoming workout' : 'rest',
      };
}

/// The centrepiece of Home: today's session on a dark card, with one clear action.
class _WorkoutCard extends StatelessWidget {
  const _WorkoutCard({required this.data});
  final TodayData data;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;

    if (!data.hasProgram) {
      return _QuietCard(
        icon: Icons.hourglass_empty_rounded,
        color: p.muted,
        title: 'No program yet',
        text:
            "Your coach hasn't assigned a program. It appears here as soon as they do.",
      );
    }

    final s = data.session;
    if (s?.status == SessionStatus.completed) {
      final mins =
          s?.durationSec == null ? null : (s!.durationSec! / 60).round();
      return _QuietCard(
        icon: Icons.check_rounded,
        color: p.good,
        title: 'Workout done',
        text: mins == null ? s!.title : '${s!.title}, $mins min. Great work.',
        trailing: data.programDay == null
            ? null
            : TextButton(
                onPressed: () => context.push('/client/workout', extra: data),
                style: TextButton.styleFrom(
                  minimumSize: const Size(0, 34),
                  padding: const EdgeInsets.symmetric(horizontal: 12),
                  backgroundColor: p.surfaceHigh,
                  foregroundColor: p.text,
                  shape: const StadiumBorder(),
                ),
                child: Text('Edit',
                    style: AppText.caption.copyWith(
                        fontWeight: FontWeight.w700, color: p.text)),
              ),
      );
    }

    if (s?.status == SessionStatus.skipped) {
      return _QuietCard(
        icon: Icons.remove_circle_outline_rounded,
        color: p.dueText,
        title: 'Workout skipped',
        text: 'Rest up. Your next session is on the Workouts tab.',
      );
    }

    final day = data.programDay;
    if (day == null || day.isRestDay) {
      return _QuietCard(
        icon: Icons.self_improvement_rounded,
        color: p.good,
        title: 'Rest day',
        text: day == null
            ? 'Recovery is part of the plan.'
            : '${day.name}. Recovery is part of the plan.',
      );
    }

    final started = (s?.sets.isNotEmpty ?? false);
    final minutes =
        (day.exercises.fold<int>(0, (a, e) => a + e.targetSets) * 3.5).round();
    final dark = p.brightness == Brightness.dark;
    final bg = dark ? p.surfaceHigh : AppColors.ink;
    const fg = AppColors.white;
    final soft = fg.withValues(alpha: 0.66);

    return Container(
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(AppRadius.card + 4),
        boxShadow: dark
            ? const []
            : const [
                BoxShadow(
                    color: Color(0x290F1A2C),
                    blurRadius: 24,
                    offset: Offset(0, 10))
              ],
      ),
      padding: const EdgeInsets.fromLTRB(20, 18, 20, 20),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
            decoration: BoxDecoration(
                color: fg.withValues(alpha: 0.12),
                borderRadius: BorderRadius.circular(20)),
            child: Text(started ? 'In progress' : "Today's session",
                style: AppText.caption.copyWith(
                    color: fg, fontWeight: FontWeight.w700, fontSize: 12.5)),
          ),
          const Spacer(),
          const PlateLogo(size: 26, onDark: true),
        ]),
        const SizedBox(height: 16),
        Text(day.name, style: AppText.title.copyWith(color: fg, fontSize: 26)),
        const SizedBox(height: 6),
        Row(children: [
          Icon(Icons.fitness_center_rounded, size: 16, color: soft),
          const SizedBox(width: 6),
          Text('${day.exercises.length} exercises',
              style: AppText.label.copyWith(color: soft)),
          const SizedBox(width: 16),
          Icon(Icons.schedule_rounded, size: 16, color: soft),
          const SizedBox(width: 6),
          Text('About $minutes min',
              style: AppText.label.copyWith(color: soft)),
        ]),
        const SizedBox(height: 16),
        Container(height: 1, color: fg.withValues(alpha: 0.10)),
        for (final ex in day.exercises.take(4))
          Padding(
            padding: const EdgeInsets.only(top: 12),
            child: Row(children: [
              ExerciseThumb(url: ex.exercise.thumbnailUrl, size: 38),
              const SizedBox(width: 12),
              Expanded(
                child: Text(ex.exercise.name,
                    style: AppText.bodyStrong.copyWith(color: fg),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis),
              ),
              const SizedBox(width: 8),
              Text('${ex.targetSets} × ${ex.targetReps}',
                  style: AppText.label.copyWith(color: soft)),
            ]),
          ),
        if (day.exercises.length > 4)
          Padding(
            padding: const EdgeInsets.only(top: 10),
            child: Text('and ${day.exercises.length - 4} more',
                style: AppText.caption.copyWith(color: soft)),
          ),
        const SizedBox(height: 20),
        SizedBox(
          width: double.infinity,
          child: FilledButton.icon(
            onPressed: () => context.push('/client/workout'),
            style: FilledButton.styleFrom(
              backgroundColor: dark ? p.action : AppColors.white,
              foregroundColor: dark ? p.onAction : AppColors.ink,
            ),
            icon: const Icon(Icons.play_arrow_rounded),
            label: Text(started ? 'Continue workout' : 'Start workout'),
          ),
        ),
      ]),
    );
  }
}

/// Calm card for the non-training states (done, rest, skipped, no program).
class _QuietCard extends StatelessWidget {
  const _QuietCard(
      {required this.icon,
      required this.color,
      required this.title,
      required this.text,
      this.trailing});
  final IconData icon;
  final Color color;
  final String title, text;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return AppCard(
      padding: const EdgeInsets.all(16),
      child: Row(children: [
        IconTile(icon: icon, color: color, size: 42),
        const SizedBox(width: 14),
        Expanded(
          child:
              Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(title, style: AppText.title.copyWith(fontSize: 18)),
            const SizedBox(height: 2),
            Text(text,
                style: AppText.body.copyWith(color: p.muted, fontSize: 13.5)),
          ]),
        ),
        if (trailing != null) ...[
          const SizedBox(width: 8),
          trailing!,
        ],
      ]),
    );
  }
}

/// Shown while the client still signs in with the coach-issued starting
/// password. Changing it is optional, so "Not now" hides this for good.
final _pwReminderDismissedProvider =
    FutureProvider.autoDispose<bool>((ref) async {
  final id = ref.watch(sessionProvider.select((s) => s.user?.id ?? ''));
  return (await ref.watch(localStoreProvider).read('reminder.defaultPw.$id')) ==
      '1';
});

class _DefaultPasswordReminder extends ConsumerWidget {
  const _DefaultPasswordReminder();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = context.palette;
    final s = ref.watch(sessionProvider);
    final u = s.user;
    final dismissed =
        ref.watch(_pwReminderDismissedProvider).asData?.value ?? true;
    if (u == null || !u.usingDefaultPassword || s.isImpersonating || dismissed)
      return const SizedBox.shrink();

    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: AppCard(
        color: p.due
            .withValues(alpha: p.brightness == Brightness.dark ? 0.16 : 0.10),
        padding: const EdgeInsets.fromLTRB(16, 16, 8, 6),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Padding(
              padding: const EdgeInsets.only(top: 2),
              child: Icon(Icons.lock_outline_rounded, color: p.dueText),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('You are using your starting password',
                        style: AppText.bodyStrong),
                    const SizedBox(height: 2),
                    Text(
                        'You can change it to one only you know. It takes a minute.',
                        style: AppText.caption
                            .copyWith(color: p.muted, fontSize: 14)),
                  ]),
            ),
          ]),
          Row(mainAxisAlignment: MainAxisAlignment.end, children: [
            TextButton(
              onPressed: () async {
                final id = u.id;
                await ref
                    .read(localStoreProvider)
                    .write('reminder.defaultPw.$id', '1');
                ref.invalidate(_pwReminderDismissedProvider);
              },
              style: TextButton.styleFrom(foregroundColor: p.muted),
              child: const Text('Not now'),
            ),
            TextButton(
                onPressed: () => showChangePassword(context),
                child: const Text('Change password')),
          ]),
        ]),
      ),
    );
  }
}

/// Current week's weight, steps and sleep at a glance; tap to log or edit.
class _DailyLogCard extends ConsumerWidget {
  const _DailyLogCard();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = context.palette;
    final weekly = ref.watch(weeklyLogProvider).asData?.value;
    final today = dateOnly(DateTime.now());
    final logs =
        ref.watch(dailyLogsProvider).asData?.value ?? const <DailyLog>[];
    final t = weekly?.log ?? logs.where((l) => l.date == today).firstOrNull;

    final stats = <String>[
      if (t?.weightKg != null) '${formatKg(t!.weightKg)} kg',
      if (t?.steps != null) '${_thousands(t!.steps!)} steps',
      if (t?.sleepHours != null) '${formatKg(t!.sleepHours)} h sleep',
    ];

    return AppCard(
      onTap: () => showDailyLogSheet(context, weekly: true),
      child: Row(children: [
        IconTile(
            icon: Icons.monitor_weight_outlined, color: p.text, size: 34),
        const SizedBox(width: 12),
        Expanded(
          child:
              Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Text('Weekly log', style: AppText.bodyStrong),
              if (weekly != null &&
                  weekly.weekStart.isNotEmpty &&
                  weekly.weekEnd.isNotEmpty) ...[
                const SizedBox(width: 8),
                Text(
                  '${weekly.weekStart.substring(5)} – ${weekly.weekEnd.substring(5)}',
                  style: AppText.caption.copyWith(color: p.muted, fontSize: 11),
                ),
              ],
            ]),
            const SizedBox(height: 4),
            if (stats.isEmpty)
              Text('Weight, steps, sleep and how you feel',
                  style: AppText.caption.copyWith(color: p.muted, fontSize: 14))
            else
              Wrap(spacing: 6, runSpacing: 6, children: [
                for (final x in stats)
                  Container(
                    padding:
                        const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                    decoration: BoxDecoration(
                        color: p.surfaceHigh,
                        borderRadius: BorderRadius.circular(20)),
                    child: Text(x, style: AppText.label.copyWith(fontSize: 13)),
                  ),
              ]),
          ]),
        ),
        const SizedBox(width: 8),
        Icon(stats.isEmpty ? Icons.add_rounded : Icons.chevron_right_rounded,
            color: p.muted),
      ]),
    );
  }
}

String _thousands(int n) {
  final s = n.toString();
  final b = StringBuffer();
  for (var i = 0; i < s.length; i++) {
    if (i > 0 && (s.length - i) % 3 == 0) b.write(',');
    b.write(s[i]);
  }
  return b.toString();
}

// ignore: unused_element
const _keep = AppColors.ink;
