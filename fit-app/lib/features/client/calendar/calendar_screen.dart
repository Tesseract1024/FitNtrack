import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/utils/dates.dart';
import '../../../core/widgets/common.dart';
import '../../auth/session_controller.dart';
import '../models/client_models.dart';
import '../progress/progress_models.dart';
import '../steps/steps_controller.dart';
import '../water/water_controller.dart';
import 'calendar_data.dart';

const _monthsLong = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const _weekdaysLong = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const _letters = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

String _kg(double v) => v == v.roundToDouble() ? v.toStringAsFixed(0) : v.toStringAsFixed(1);

/// Colour and words for a day's training, shared by the grid, legend and day panel.
extension on DayWorkout {
  Color color(AppPalette p) => switch (this) {
        DayWorkout.done => p.good,
        DayWorkout.extra => p.action,
        DayWorkout.skipped => p.due,
        DayWorkout.missed => p.bad,
        DayWorkout.today => p.action,
        DayWorkout.planned => p.muted,
        DayWorkout.rest => p.line,
      };

  String get label => switch (this) {
        DayWorkout.done => 'Workout done',
        DayWorkout.extra => 'Extra session',
        DayWorkout.skipped => 'Skipped',
        DayWorkout.missed => 'Missed',
        DayWorkout.today => 'Planned today',
        DayWorkout.planned => 'Planned',
        DayWorkout.rest => 'Rest day',
      };
}

/// Calendar tab: the month at a glance, and everything logged on the chosen day.
class CalendarScreen extends ConsumerStatefulWidget {
  const CalendarScreen({super.key});
  @override
  ConsumerState<CalendarScreen> createState() => _CalendarScreenState();
}

class _CalendarScreenState extends ConsumerState<CalendarScreen> {
  late DateTime _selected = dateOnly(DateTime.now());
  late DateTime _month = DateTime(_selected.year, _selected.month);
  int _dir = 0; // -1 back, 1 forward: which way the month slides

  DateTime get _today => dateOnly(DateTime.now());
  DateTime get _maxMonth => DateTime(_today.year, _today.month + 2);

  void _goMonth(int delta) {
    final next = DateTime(_month.year, _month.month + delta);
    if (next.isAfter(_maxMonth)) return;
    Haptics.tap();
    setState(() {
      _dir = delta;
      _month = next;
      // Keep the selection inside the visible month.
      final sameMonthToday = next.year == _today.year && next.month == _today.month;
      _selected = sameMonthToday ? _today : DateTime(next.year, next.month, 1);
    });
    ref.read(stepsProvider.notifier).ensureLoadedFrom(gridRange(next).$1);
  }

  void _goToday() {
    Haptics.tap();
    final m = DateTime(_today.year, _today.month);
    setState(() {
      _dir = m.isBefore(_month) ? -1 : 1;
      _month = m;
      _selected = _today;
    });
  }

  void _select(DateTime d) {
    Haptics.tap();
    setState(() {
      if (d.month != _month.month || d.year != _month.year) {
        _dir = d.isBefore(_month) ? -1 : 1;
        _month = DateTime(d.year, d.month);
      }
      _selected = d;
    });
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final data = ref.watch(calendarMonthProvider(_month));
    final side = math.max(16.0, (MediaQuery.sizeOf(context).width - 640) / 2);
    final onToday = _selected == _today;

    return SafeArea(
      bottom: false,
      child: RefreshIndicator(
        onRefresh: () async {
          ref.invalidate(calendarMonthProvider(_month));
          await ref.read(calendarMonthProvider(_month).future).catchError((_) => CalendarMonth(month: _month, days: const {}, exerciseNames: const {}));
        },
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: EdgeInsets.fromLTRB(side, 16, side, 32),
          children: [
            ScreenTitle(
              'Calendar',
              subtitle: 'Everything you did, day by day',
              trailing: onToday
                  ? null
                  : TextButton.icon(
                      onPressed: _goToday,
                      icon: const Icon(Icons.today_rounded, size: 18),
                      label: const Text('Today'),
                    ),
            ),
            const SizedBox(height: 16),
            AppCard(
              padding: const EdgeInsets.fromLTRB(10, 8, 10, 12),
              child: Column(children: [
                Row(children: [
                  IconButton(tooltip: 'Previous month', onPressed: () => _goMonth(-1), icon: const Icon(Icons.chevron_left_rounded)),
                  Expanded(
                    child: Center(
                      child: Text('${_monthsLong[_month.month - 1]} ${_month.year}', style: AppText.subtitle),
                    ),
                  ),
                  IconButton(
                    tooltip: 'Next month',
                    onPressed: DateTime(_month.year, _month.month + 1).isAfter(_maxMonth) ? null : () => _goMonth(1),
                    icon: const Icon(Icons.chevron_right_rounded),
                  ),
                ]),
                const SizedBox(height: 6),
                Row(children: [
                  for (var i = 0; i < 7; i++)
                    Expanded(
                      child: Center(
                        child: Text(_letters[i],
                            style: AppText.caption.copyWith(
                              color: i >= 5 ? p.muted.withValues(alpha: 0.8) : p.muted,
                              fontWeight: FontWeight.w600,
                            )),
                      ),
                    ),
                ]),
                const SizedBox(height: 6),
                GestureDetector(
                  behavior: HitTestBehavior.translucent,
                  onHorizontalDragEnd: (d) {
                    final v = d.primaryVelocity ?? 0;
                    if (v < -250) _goMonth(1);
                    if (v > 250) _goMonth(-1);
                  },
                  child: AnimatedSwitcher(
                    duration: reduceMotion(context) ? Duration.zero : const Duration(milliseconds: 240),
                    transitionBuilder: (child, anim) {
                      final incoming = child.key == ValueKey(_month);
                      final dx = (incoming ? 0.12 : -0.12) * (_dir == 0 ? 1 : _dir);
                      return FadeTransition(
                        opacity: anim,
                        child: SlideTransition(
                          position: Tween(begin: Offset(dx, 0), end: Offset.zero).animate(anim),
                          child: child,
                        ),
                      );
                    },
                    child: _MonthGrid(
                      key: ValueKey(_month),
                      month: _month,
                      data: data.asData?.value,
                      loading: data.isLoading,
                      selected: _selected,
                      today: _today,
                      onSelect: _select,
                    ),
                  ),
                ),
              ]),
            ),
            const SizedBox(height: 12),
            const _Legend(),
            const SizedBox(height: 20),
            if (data.hasError && data.asData == null)
              AppCard(
                child: SizedBox(
                  height: 180,
                  child: ErrorView(error: data.error!, onRetry: () => ref.invalidate(calendarMonthProvider(_month))),
                ),
              )
            else ...[
              AnimatedSwitcher(
                duration: reduceMotion(context) ? Duration.zero : const Duration(milliseconds: 200),
                child: _DayPanel(
                  key: ValueKey(_selected),
                  date: _selected,
                  today: _today,
                  day: data.asData?.value.on(_selected),
                  names: data.asData?.value.exerciseNames ?? const {},
                  loading: data.isLoading && data.asData == null,
                ),
              ),
              const SizedBox(height: 22),
              if (data.asData != null) ...[
                SectionHeader('${_monthsLong[_month.month - 1]} in numbers'),
                _MonthSummary(month: data.asData!.value, today: _today),
              ],
            ],
          ],
        ),
      ),
    );
  }
}

// -------------------------------------------------------------------- grid

class _MonthGrid extends ConsumerWidget {
  const _MonthGrid({
    super.key,
    required this.month,
    required this.data,
    required this.loading,
    required this.selected,
    required this.today,
    required this.onSelect,
  });
  final DateTime month;
  final CalendarMonth? data;
  final bool loading;
  final DateTime selected, today;
  final ValueChanged<DateTime> onSelect;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final (from, to) = gridRange(month);
    final weeks = ((to.difference(from).inHours / 24).round() + 1) ~/ 7;
    final steps = ref.watch(stepsProvider);
    final waterGoal = ref.watch(waterProvider.select((w) => w.goal));

    return Column(children: [
      for (var w = 0; w < weeks; w++)
        Row(children: [
          for (var i = 0; i < 7; i++)
            Expanded(
              child: Builder(builder: (_) {
                final d = DateTime(from.year, from.month, from.day + w * 7 + i);
                return _DayCell(
                  date: d,
                  inMonth: d.month == month.month,
                  isToday: d == today,
                  isSelected: d == selected,
                  day: data?.on(d),
                  loading: loading && data == null,
                  stepsGoalMet: _stepsFor(d, data?.on(d), steps) >= steps.goal && steps.goal > 0,
                  waterGoalMet: (data?.on(d)?.log?.waterLiters ?? 0) >= waterGoal && waterGoal > 0,
                  onTap: () => onSelect(d),
                );
              }),
            ),
        ]),
    ]);
  }
}

/// The phone's count when it has one, else the daily log.
int _stepsFor(DateTime d, CalendarDay? day, StepsState steps) {
  final fromPhone = steps.stepsOn(d);
  final fromLog = day?.log?.steps ?? 0;
  return math.max(fromPhone, fromLog);
}

class _DayCell extends StatelessWidget {
  const _DayCell({
    required this.date,
    required this.inMonth,
    required this.isToday,
    required this.isSelected,
    required this.day,
    required this.loading,
    required this.stepsGoalMet,
    required this.waterGoalMet,
    required this.onTap,
  });
  final DateTime date;
  final bool inMonth, isToday, isSelected, loading, stepsGoalMet, waterGoalMet;
  final CalendarDay? day;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final w = day?.workout ?? DayWorkout.rest;
    final hasCheckin = (day?.checkins.isNotEmpty ?? false);
    final dim = !inMonth;

    // Workout marker under the number: filled for what happened, outlined for what's planned.
    Widget marker() {
      if (loading) return const SizedBox(height: 5);
      if (w == DayWorkout.rest) return const SizedBox(height: 5, width: 18);
      final c = w.color(p);
      final outlined = w == DayWorkout.planned || w == DayWorkout.today;
      return Container(
        width: 18,
        height: 5,
        decoration: BoxDecoration(
          color: outlined ? Colors.transparent : c,
          borderRadius: BorderRadius.circular(3),
          border: outlined ? Border.all(color: c, width: 1.4) : null,
        ),
      );
    }

    Widget dot(bool on, Color c) => Container(
          width: 5,
          height: 5,
          margin: const EdgeInsets.symmetric(horizontal: 1.5),
          decoration: BoxDecoration(color: on ? c : Colors.transparent, shape: BoxShape.circle),
        );

    final label = [
      '${_weekdaysLong[date.weekday - 1]} ${date.day} ${_monthsLong[date.month - 1]}',
      if (day != null && w != DayWorkout.rest) w.label,
      if (hasCheckin) 'check-in sent',
      if (stepsGoalMet) 'step goal reached',
      if (waterGoalMet) 'water goal reached',
    ].join(', ');

    return Semantics(
      button: true,
      selected: isSelected,
      label: label,
      excludeSemantics: true,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(14),
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 160),
          height: 62,
          margin: const EdgeInsets.all(2),
          decoration: BoxDecoration(
            color: isSelected ? p.action.withValues(alpha: p.brightness == Brightness.dark ? 0.22 : 0.09) : Colors.transparent,
            borderRadius: BorderRadius.circular(14),
            border: Border.all(color: isSelected ? p.action : Colors.transparent, width: 1.5),
          ),
          child: Opacity(
            opacity: dim ? 0.38 : 1,
            child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
              Container(
                width: 30,
                height: 30,
                alignment: Alignment.center,
                decoration: BoxDecoration(color: isToday ? p.text : Colors.transparent, shape: BoxShape.circle),
                child: Text(
                  '${date.day}',
                  style: AppText.label.copyWith(
                    fontSize: 14.5,
                    color: isToday ? p.bg : p.text,
                    fontWeight: isToday || isSelected ? FontWeight.w800 : FontWeight.w600,
                  ),
                ),
              ),
              const SizedBox(height: 4),
              marker(),
              const SizedBox(height: 4),
              Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                dot(hasCheckin, p.celebrate),
                dot(stepsGoalMet, p.good),
                dot(waterGoalMet, p.water),
              ]),
            ]),
          ),
        ),
      ),
    );
  }
}

class _Legend extends StatelessWidget {
  const _Legend();
  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    Widget bar(Color c, {bool outlined = false}) => Container(
          width: 16,
          height: 5,
          decoration: BoxDecoration(
            color: outlined ? Colors.transparent : c,
            borderRadius: BorderRadius.circular(3),
            border: outlined ? Border.all(color: c, width: 1.4) : null,
          ),
        );
    Widget dot(Color c) => Container(width: 7, height: 7, decoration: BoxDecoration(color: c, shape: BoxShape.circle));
    Widget item(Widget mark, String text) => Row(mainAxisSize: MainAxisSize.min, children: [
          mark,
          const SizedBox(width: 6),
          Text(text, style: AppText.caption.copyWith(color: p.muted, fontSize: 12.5)),
        ]);
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 4),
      child: Wrap(spacing: 14, runSpacing: 8, children: [
        item(bar(p.good), 'Done'),
        item(bar(p.bad), 'Missed'),
        item(bar(p.due), 'Skipped'),
        item(bar(p.action), 'Extra'),
        item(bar(p.muted, outlined: true), 'Planned'),
        item(dot(p.celebrate), 'Check-in'),
        item(dot(p.good), 'Step goal'),
        item(dot(p.water), 'Water goal'),
      ]),
    );
  }
}

// --------------------------------------------------------------- day panel

class _DayPanel extends ConsumerWidget {
  const _DayPanel({
    super.key,
    required this.date,
    required this.today,
    required this.day,
    required this.names,
    required this.loading,
  });
  final DateTime date, today;
  final CalendarDay? day;
  final Map<String, String> names;
  final bool loading;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = context.palette;
    final steps = ref.watch(stepsProvider);
    final waterGoal = ref.watch(waterProvider.select((w) => w.goal));
    final title = date == today
        ? 'Today'
        : date == DateTime(today.year, today.month, today.day - 1)
            ? 'Yesterday'
            : _weekdaysLong[date.weekday - 1];
    final sub = '${date.day} ${_monthsLong[date.month - 1]} ${date.year}';

    if (loading) {
      return const AppCard(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          SkeletonBox(height: 22, width: 160),
          SizedBox(height: 14),
          SkeletonBox(height: 64),
          SizedBox(height: 10),
          SkeletonBox(height: 90),
        ]),
      );
    }

    final d = day;
    final log = d?.log;
    final stepCount = _stepsFor(date, d, steps);
    final future = date.isAfter(today);

    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(4, 0, 4, 10),
        child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
          Text(title, style: AppText.title),
          const SizedBox(width: 10),
          Padding(
            padding: const EdgeInsets.only(bottom: 3),
            child: Text(sub, style: AppText.body.copyWith(color: p.muted, fontSize: 14.5)),
          ),
        ]),
      ),
      _WorkoutBlock(day: d, date: date, today: today, names: names),
      if (!future) ...[
        const SizedBox(height: 12),
        Row(children: [
          Expanded(
            child: _HabitTile(
              icon: Icons.directions_walk_rounded,
              color: p.good,
              label: 'Steps',
              value: stepCount > 0 ? groupThousands(stepCount) : null,
              note: stepCount > 0 && steps.goal > 0 ? '${(stepCount * 100 / steps.goal).round()}% of goal' : null,
              reached: stepCount >= steps.goal && steps.goal > 0,
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: _HabitTile(
              icon: Icons.water_drop_rounded,
              color: p.water,
              label: 'Water',
              value: (log?.waterLiters ?? 0) > 0 ? '${formatLiters(log!.waterLiters!)} L' : null,
              note: (log?.waterLiters ?? 0) > 0 ? 'of ${formatLiters(waterGoal)} L' : null,
              reached: (log?.waterLiters ?? 0) >= waterGoal && waterGoal > 0,
            ),
          ),
        ]),
        const SizedBox(height: 10),
        Row(children: [
          Expanded(
            child: _HabitTile(
              icon: Icons.bedtime_rounded,
              color: p.action,
              label: 'Sleep',
              value: log?.sleepHours != null ? '${_kg(log!.sleepHours!)} h' : null,
              reached: (log?.sleepHours ?? 0) >= 7,
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: _HabitTile(
              icon: Icons.monitor_weight_outlined,
              color: p.celebrate,
              label: 'Weight',
              value: log?.weightKg != null ? '${_kg(log!.weightKg!)} kg' : null,
            ),
          ),
        ]),
        if (log != null && (log.energy != null || log.mood != null || log.soreness != null)) ...[
          const SizedBox(height: 12),
          _FeelingCard(log: log),
        ],
        if ((d?.checkins ?? const []).isNotEmpty) ...[
          const SizedBox(height: 12),
          _CheckinsCard(items: d!.checkins),
        ],
      ],
    ]);
  }
}

class _WorkoutBlock extends ConsumerWidget {
  const _WorkoutBlock({required this.day, required this.date, required this.today, required this.names});
  final CalendarDay? day;
  final DateTime date, today;
  final Map<String, String> names;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = context.palette;
    final w = day?.workout ?? DayWorkout.rest;
    final s = day?.session;
    final viewing = ref.watch(sessionProvider.select((x) => x.isImpersonating));

    final (IconData icon, String title, String text) = switch (w) {
      DayWorkout.done || DayWorkout.extra => (
          Icons.check_rounded,
          s?.title ?? 'Workout',
          [
            if (s?.durationSec != null) '${(s!.durationSec! / 60).round()} min',
            '${_workSets(s).length} sets',
            if (_volume(s) > 0) '${groupThousands(_volume(s).round())} kg lifted',
            if (s?.rating != null) 'felt ${s!.rating}/5',
          ].join(', '),
        ),
      DayWorkout.skipped => (Icons.remove_rounded, s?.title ?? 'Workout', 'Skipped${(s?.notes ?? '').trim().isEmpty ? '' : ': ${s!.notes!.trim()}'}'),
      DayWorkout.missed => (Icons.close_rounded, day?.plannedName ?? 'Workout', 'Planned, but nothing was logged.'),
      DayWorkout.today => (
          Icons.play_arrow_rounded,
          day?.plannedName ?? 'Workout',
          s?.status == SessionStatus.inProgress ? 'Started, not finished yet.' : '${day?.plannedExercises ?? 0} exercises planned for today.',
        ),
      DayWorkout.planned => (Icons.event_rounded, day?.plannedName ?? 'Workout', '${day?.plannedExercises ?? 0} exercises planned.'),
      DayWorkout.rest => (Icons.self_improvement_rounded, 'Rest day', date.isAfter(today) ? 'Nothing planned.' : 'No workout this day. Recovery counts too.'),
    };
    final color = w == DayWorkout.rest ? p.muted : w.color(p);
    final byExercise = <String, List<LoggedSet>>{};
    for (final x in _workSets(s)) {
      byExercise.putIfAbsent(x.exerciseId, () => []).add(x);
    }

    return AppCard(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 16),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          IconTile(icon: icon, color: color, size: 46),
          const SizedBox(width: 14),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Flexible(child: Text(title, style: AppText.bodyStrong.copyWith(fontSize: 16.5), maxLines: 1, overflow: TextOverflow.ellipsis)),
                if (w != DayWorkout.rest) ...[
                  const SizedBox(width: 8),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                    decoration: BoxDecoration(color: color.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(20)),
                    child: Text(w.label, style: AppText.caption.copyWith(color: w == DayWorkout.skipped ? p.dueText : color, fontWeight: FontWeight.w700, fontSize: 11.5)),
                  ),
                ],
              ]),
              const SizedBox(height: 3),
              Text(text, style: AppText.caption.copyWith(color: p.muted, fontSize: 13.5)),
            ]),
          ),
        ]),
        if (byExercise.isNotEmpty) ...[
          const SizedBox(height: 14),
          Divider(height: 1, color: p.line),
          for (final e in byExercise.entries)
            Padding(
              padding: const EdgeInsets.only(top: 12),
              child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Expanded(
                  flex: 5,
                  child: Text(names[e.key] ?? 'Exercise', style: AppText.label, maxLines: 2, overflow: TextOverflow.ellipsis),
                ),
                const SizedBox(width: 10),
                Expanded(
                  flex: 6,
                  child: Wrap(alignment: WrapAlignment.end, spacing: 4, runSpacing: 4, children: [
                    for (final x in e.value)
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
                        decoration: BoxDecoration(color: p.surfaceHigh, borderRadius: BorderRadius.circular(8)),
                        child: Text(
                          x.weightKg != null && x.weightKg! > 0 ? '${_kg(x.weightKg!)}×${x.reps ?? '-'}' : '${x.reps ?? '-'} reps',
                          style: AppText.caption.copyWith(fontWeight: FontWeight.w600, fontSize: 12),
                        ),
                      ),
                  ]),
                ),
              ]),
            ),
        ],
        if (w == DayWorkout.today && !viewing) ...[
          const SizedBox(height: 14),
          FilledButton.icon(
            onPressed: () => context.push('/client/workout'),
            icon: const Icon(Icons.play_arrow_rounded),
            label: Text(s?.status == SessionStatus.inProgress ? 'Continue workout' : 'Start workout'),
          ),
        ],
      ]),
    );
  }

  static List<LoggedSet> _workSets(SessionData? s) =>
      s == null ? const [] : s.sets.where((x) => x.completed && !x.isWarmup).toList();

  static double _volume(SessionData? s) =>
      _workSets(s).fold<double>(0, (a, x) => a + (x.weightKg ?? 0) * (x.reps ?? 0));
}

class _HabitTile extends StatelessWidget {
  const _HabitTile({required this.icon, required this.color, required this.label, this.value, this.note, this.reached = false});
  final IconData icon;
  final Color color;
  final String label;
  final String? value, note;
  final bool reached;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return AppCard(
      padding: const EdgeInsets.fromLTRB(14, 12, 12, 12),
      child: Row(children: [
        IconTile(icon: icon, color: value == null ? p.muted : color, size: 36),
        const SizedBox(width: 10),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(label, style: AppText.caption.copyWith(color: p.muted, fontWeight: FontWeight.w600)),
            const SizedBox(height: 1),
            Text(value ?? 'Not logged',
                style: value == null
                    ? AppText.body.copyWith(color: p.muted, fontSize: 14)
                    : AppText.bodyStrong.copyWith(fontSize: 16),
                maxLines: 1,
                overflow: TextOverflow.ellipsis),
            if (note != null) Text(note!, style: AppText.caption.copyWith(color: reached ? color : p.muted, fontSize: 11.5)),
          ]),
        ),
        if (reached) Icon(Icons.check_circle_rounded, size: 18, color: color),
      ]),
    );
  }
}

class _FeelingCard extends StatelessWidget {
  const _FeelingCard({required this.log});
  final DailyLog log;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    Widget scale(String label, int? v, Color c) => Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(label, style: AppText.caption.copyWith(color: p.muted, fontWeight: FontWeight.w600)),
            const SizedBox(height: 6),
            Row(children: [
              for (var i = 1; i <= 5; i++)
                Container(
                  width: 12,
                  height: 12,
                  margin: const EdgeInsets.only(right: 3),
                  decoration: BoxDecoration(
                    color: v != null && i <= v ? c : p.surfaceHigh,
                    borderRadius: BorderRadius.circular(3),
                  ),
                ),
            ]),
            const SizedBox(height: 4),
            Text(v == null ? 'Not logged' : '$v of 5', style: AppText.caption.copyWith(fontSize: 11.5, color: p.muted)),
          ]),
        );
    return AppCard(
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 14),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('How you felt', style: AppText.bodyStrong),
        const SizedBox(height: 12),
        Row(children: [
          scale('Energy', log.energy, p.good),
          scale('Mood', log.mood, p.action),
          scale('Soreness', log.soreness, p.bad),
        ]),
      ]),
    );
  }
}

class _CheckinsCard extends ConsumerWidget {
  const _CheckinsCard({required this.items});
  final List<DayCheckin> items;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = context.palette;
    return AppCard(
      padding: EdgeInsets.zero,
      child: Column(children: [
        for (var i = 0; i < items.length; i++) ...[
          if (i > 0) Divider(height: 1, indent: 66, color: p.line),
          Padding(
            padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              IconTile(icon: Icons.fact_check_outlined, color: p.celebrate, size: 38),
              const SizedBox(width: 14),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(items[i].name, style: AppText.bodyStrong),
                  const SizedBox(height: 2),
                  Text(items[i].reviewed ? 'Reviewed by your coach' : 'Sent, waiting for your coach',
                      style: AppText.caption.copyWith(color: items[i].reviewed ? p.good : p.muted, fontSize: 13)),
                  if ((items[i].coachReply ?? '').trim().isNotEmpty) ...[
                    const SizedBox(height: 8),
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.fromLTRB(12, 8, 12, 8),
                      decoration: BoxDecoration(color: p.surfaceHigh, borderRadius: BorderRadius.circular(12)),
                      child: Text(items[i].coachReply!.trim(), style: AppText.body.copyWith(fontSize: 14)),
                    ),
                  ],
                ]),
              ),
            ]),
          ),
        ],
      ]),
    );
  }
}

// ------------------------------------------------------------ month summary

class _MonthSummary extends ConsumerWidget {
  const _MonthSummary({required this.month, required this.today});
  final CalendarMonth month;
  final DateTime today;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = context.palette;
    final steps = ref.watch(stepsProvider);
    final waterGoal = ref.watch(waterProvider.select((w) => w.goal));
    final days = month.days.values
        .where((d) => d.date.month == month.month.month && d.date.year == month.month.year && !d.date.isAfter(today))
        .toList()
      ..sort((a, b) => a.date.compareTo(b.date));

    final done = days.where((d) => d.workout == DayWorkout.done || d.workout == DayWorkout.extra).length;
    final plannedPast = days.where((d) => d.workout != DayWorkout.rest && d.workout != DayWorkout.extra && d.workout != DayWorkout.today).length;
    final doneOfPlanned = days.where((d) => d.workout == DayWorkout.done).length;
    final adherence = plannedPast == 0 ? null : (doneOfPlanned * 100 / plannedPast).round();
    final checkins = days.fold<int>(0, (a, d) => a + d.checkins.length);
    final stepDays = [for (final d in days) _stepsFor(d.date, d, steps)].where((n) => n > 0).toList();
    final avgSteps = stepDays.isEmpty ? null : (stepDays.reduce((a, b) => a + b) / stepDays.length).round();
    final sleep = [for (final d in days) d.log?.sleepHours].whereType<double>().toList();
    final avgSleep = sleep.isEmpty ? null : sleep.reduce((a, b) => a + b) / sleep.length;
    final waterDays = days.where((d) => (d.log?.waterLiters ?? 0) >= waterGoal && waterGoal > 0).length;
    final active = days.where((d) => d.session?.status == SessionStatus.completed || d.log != null || d.checkins.isNotEmpty).length;

    // Longest run of active days in the month.
    var best = 0, run = 0;
    for (final d in days) {
      final on = d.session?.status == SessionStatus.completed || d.log != null || d.checkins.isNotEmpty;
      run = on ? run + 1 : 0;
      best = math.max(best, run);
    }

    final tiles = <(String, String, String?)>[
      ('Workouts done', '$done', adherence == null ? null : '$adherence% of plan'),
      ('Active days', '$active', 'of ${days.length}'),
      ('Best streak', '$best', best == 1 ? 'day' : 'days'),
      ('Check-ins', '$checkins', null),
      ('Avg steps', avgSteps == null ? '–' : groupThousands(avgSteps), null),
      ('Avg sleep', avgSleep == null ? '–' : '${_kg(avgSleep)} h', null),
      ('Water goal', '$waterDays', waterDays == 1 ? 'day' : 'days'),
    ];

    return AppCard(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 16),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        if (adherence != null) ...[
          Row(children: [
            Text('Plan followed', style: AppText.bodyStrong),
            const Spacer(),
            Text('$adherence%', style: AppText.numberSmall.copyWith(fontSize: 22, color: adherence >= 80 ? p.good : (adherence >= 50 ? p.dueText : p.bad))),
          ]),
          const SizedBox(height: 8),
          ClipRRect(
            borderRadius: BorderRadius.circular(6),
            child: LinearProgressIndicator(
              value: adherence / 100,
              minHeight: 8,
              color: adherence >= 80 ? p.good : (adherence >= 50 ? p.due : p.bad),
              backgroundColor: p.surfaceHigh,
            ),
          ),
          const SizedBox(height: 16),
        ],
        LayoutBuilder(builder: (context, c) {
          final cols = c.maxWidth > 420 ? 4 : 3;
          final wTile = (c.maxWidth - (cols - 1) * 10) / cols;
          return Wrap(spacing: 10, runSpacing: 10, children: [
            for (final t in tiles)
              Container(
                width: wTile,
                padding: const EdgeInsets.fromLTRB(12, 10, 12, 10),
                decoration: BoxDecoration(color: p.surfaceHigh, borderRadius: BorderRadius.circular(AppRadius.control)),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(t.$1, style: AppText.caption.copyWith(color: p.muted, fontSize: 12), maxLines: 1, overflow: TextOverflow.ellipsis),
                  const SizedBox(height: 4),
                  FittedBox(
                    fit: BoxFit.scaleDown,
                    alignment: Alignment.centerLeft,
                    child: Text(t.$2, style: AppText.numberSmall.copyWith(fontSize: 22)),
                  ),
                  if (t.$3 != null) Text(t.$3!, style: AppText.caption.copyWith(color: p.muted, fontSize: 11.5), maxLines: 1, overflow: TextOverflow.ellipsis),
                ]),
              ),
          ]);
        }),
      ]),
    );
  }
}
