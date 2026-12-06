import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/utils/dates.dart';
import '../../../core/widgets/common.dart';
import '../progress/log_sheets.dart';
import 'phone_steps.dart';
import 'steps_controller.dart';
import 'steps_ring.dart';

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
const _monthsShort = [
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
const _weekdaysLong = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday'
];
const _letters = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

DateTime _mondayOf(DateTime d) =>
    DateTime(d.year, d.month, d.day - (d.weekday - 1));
DateTime _addDays(DateTime d, int n) => DateTime(d.year, d.month, d.day + n);

/// Steps in detail: a week of rings, the chosen day, the week as bars, the month.
class StepsScreen extends ConsumerStatefulWidget {
  const StepsScreen({super.key});
  @override
  ConsumerState<StepsScreen> createState() => _StepsScreenState();
}

class _StepsScreenState extends ConsumerState<StepsScreen> {
  late DateTime _day = dateOnly(DateTime.now());
  late DateTime _month = DateTime(_day.year, _day.month);

  void _select(DateTime d) {
    Haptics.tap();
    setState(() => _day = dateOnly(d));
  }

  void _moveWeek(int weeks, DateTime today) {
    final next = _addDays(_day, weeks * 7);
    final clamped = next.isAfter(today) ? today : next;
    ref.read(stepsProvider.notifier).ensureLoadedFrom(_mondayOf(clamped));
    _select(clamped);
  }

  void _moveMonth(int months, DateTime today) {
    final next = DateTime(_month.year, _month.month + months);
    if (next.isAfter(DateTime(today.year, today.month))) return;
    ref.read(stepsProvider.notifier).ensureLoadedFrom(next);
    setState(() => _month = next);
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final s = ref.watch(stepsProvider);
    final today = s.today;
    if (_day.isAfter(today)) _day = today;
    final side = math.max(16.0, (MediaQuery.sizeOf(context).width - 640) / 2);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Steps'),
        actions: [
          IconButton(
            tooltip: 'Daily goal',
            icon: const Icon(Icons.flag_outlined),
            onPressed: () => _pickGoal(context, ref, s.goal),
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: () => ref.read(stepsProvider.notifier).reload(),
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: EdgeInsets.fromLTRB(side, 4, side, 32),
          children: [
            _WeekRings(
              state: s,
              selected: _day,
              onSelect: _select,
              onPrev: () => _moveWeek(-1, today),
              onNext: _mondayOf(_day) == _mondayOf(today)
                  ? null
                  : () => _moveWeek(1, today),
            ),
            const SizedBox(height: 14),
            _DayDetail(state: s, day: _day),
            const SizedBox(height: 22),
            SectionHeader(_mondayOf(_day) == _mondayOf(today)
                ? 'This week'
                : 'Week of ${_mondayOf(_day).day} ${_monthsShort[_mondayOf(_day).month - 1]}'),
            _WeekBars(
                state: s,
                monday: _mondayOf(_day),
                selected: _day,
                onSelect: _select),
            const SizedBox(height: 22),
            SectionHeader(
              '${_monthsLong[_month.month - 1]} ${_month.year}',
              action: Row(mainAxisSize: MainAxisSize.min, children: [
                IconButton(
                  tooltip: 'Previous month',
                  icon: const Icon(Icons.chevron_left_rounded),
                  onPressed: () => _moveMonth(-1, today),
                ),
                IconButton(
                  tooltip: 'Next month',
                  icon: const Icon(Icons.chevron_right_rounded),
                  onPressed: _month == DateTime(today.year, today.month)
                      ? null
                      : () => _moveMonth(1, today),
                ),
              ]),
            ),
            _MonthGrid(
              state: s,
              month: _month,
              selected: _day,
              onSelect: (d) {
                ref.read(stepsProvider.notifier).ensureLoadedFrom(_mondayOf(d));
                _select(d);
              },
            ),
            const SizedBox(height: 22),
            _SourceCard(state: s),
            if (s.error != null) ...[
              const SizedBox(height: 12),
              NoticeBar(
                  text: "Couldn't load everything. ${s.error}",
                  icon: Icons.error_outline_rounded,
                  color: p.bad),
            ],
          ],
        ),
      ),
    );
  }
}

Future<void> _pickGoal(BuildContext context, WidgetRef ref, int current) async {
  final p = context.palette;
  final picked = await showModalBottomSheet<int>(
    context: context,
    showDragHandle: true,
    builder: (ctx) => SafeArea(
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(8, 0, 8, 12),
        child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(12, 0, 12, 4),
                child: Text('Daily step goal',
                    style: AppText.title.copyWith(fontSize: 20)),
              ),
              Padding(
                padding: const EdgeInsets.fromLTRB(12, 0, 12, 8),
                child: Text(
                    'Pick a number you can reach most days. Your coach may suggest one.',
                    style:
                        AppText.body.copyWith(color: p.muted, fontSize: 14.5)),
              ),
              for (final g in kStepGoals)
                ListTile(
                  title: Text('${groupThousands(g)} steps'),
                  trailing: g == current
                      ? Icon(Icons.check_rounded, color: p.action)
                      : null,
                  onTap: () => Navigator.of(ctx).pop(g),
                ),
            ]),
      ),
    ),
  );
  if (picked != null) await ref.read(stepsProvider.notifier).setGoal(picked);
}

// ------------------------------------------------------------- week rings

class _WeekRings extends StatelessWidget {
  const _WeekRings(
      {required this.state,
      required this.selected,
      required this.onSelect,
      required this.onPrev,
      this.onNext});
  final StepsState state;
  final DateTime selected;
  final ValueChanged<DateTime> onSelect;
  final VoidCallback onPrev;
  final VoidCallback? onNext;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final monday = _mondayOf(selected);
    final sunday = _addDays(monday, 6);
    final label = monday == _mondayOf(state.today)
        ? 'This week'
        : '${monday.day} ${_monthsShort[monday.month - 1]} to ${sunday.day} ${_monthsShort[sunday.month - 1]}';

    return Column(children: [
      Row(children: [
        IconButton(
            tooltip: 'Previous week',
            onPressed: onPrev,
            icon: const Icon(Icons.chevron_left_rounded)),
        Expanded(
          child: Center(
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 8),
              decoration: BoxDecoration(
                  color: p.surfaceHigh,
                  borderRadius: BorderRadius.circular(20)),
              child: Text(label, style: AppText.label),
            ),
          ),
        ),
        IconButton(
            tooltip: 'Next week',
            onPressed: onNext,
            icon: const Icon(Icons.chevron_right_rounded)),
      ]),
      const SizedBox(height: 10),
      Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
        for (var i = 0; i < 7; i++)
          Builder(builder: (_) {
            final d = _addDays(monday, i);
            final future = d.isAfter(state.today);
            final isSel = d == selected;
            return Semantics(
              button: !future,
              selected: isSel,
              label:
                  '${_weekdaysLong[i]}, ${groupThousands(state.stepsOn(d))} steps',
              excludeSemantics: true,
              child: GestureDetector(
                onTap: future ? null : () => onSelect(d),
                child: Column(children: [
                  Text(_letters[i],
                      style: AppText.caption.copyWith(
                        color: isSel ? p.text : p.muted,
                        fontWeight: isSel ? FontWeight.w800 : FontWeight.w600,
                      )),
                  const SizedBox(height: 6),
                  AnimatedContainer(
                    duration: const Duration(milliseconds: 180),
                    padding: const EdgeInsets.all(3),
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      border: Border.all(
                          color: isSel ? p.text : Colors.transparent, width: 2),
                    ),
                    child: Opacity(
                      opacity: future ? 0.35 : 1,
                      child: StepsRing(
                        progress: future
                            ? 0
                            : (state.goal <= 0
                                ? 0
                                : state.stepsOn(d) / state.goal),
                        size: 36,
                        stroke: 4.5,
                        animate: false,
                        child: Text('${d.day}',
                            style: AppText.caption.copyWith(
                                fontSize: 11, fontWeight: FontWeight.w700)),
                      ),
                    ),
                  ),
                ]),
              ),
            );
          }),
      ]),
    ]);
  }
}

// --------------------------------------------------------------- day card

class _DayDetail extends StatelessWidget {
  const _DayDetail({required this.state, required this.day});
  final StepsState state;
  final DateTime day;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final steps = state.stepsOn(day);
    final goal = state.goal;
    final reached = state.reachedOn(day);
    final left = math.max(0, goal - steps);
    final isToday = day == state.today;
    final title = isToday
        ? 'Today'
        : day == _addDays(state.today, -1)
            ? 'Yesterday'
            : '${_weekdaysLong[day.weekday - 1]}, ${day.day} ${_monthsShort[day.month - 1]}';

    return AppCard(
      padding: const EdgeInsets.fromLTRB(20, 18, 20, 20),
      child: Column(children: [
        Row(children: [
          Expanded(child: Text(title, style: AppText.subtitle)),
          if (reached)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
              decoration: BoxDecoration(
                  color: p.good.withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(20)),
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                Icon(Icons.emoji_events_rounded, size: 15, color: p.good),
                const SizedBox(width: 4),
                Text('Goal reached',
                    style: AppText.caption
                        .copyWith(color: p.good, fontWeight: FontWeight.w700)),
              ]),
            ),
        ]),
        const SizedBox(height: 18),
        StepsRing(
          key: ValueKey(day),
          progress: goal <= 0 ? 0 : steps / goal,
          size: 200,
          stroke: 18,
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            Text(groupThousands(steps),
                style: AppText.number.copyWith(fontSize: 44)),
            const SizedBox(height: 4),
            Text('of ${groupThousands(goal)} steps',
                style:
                    AppText.caption.copyWith(color: p.muted, fontSize: 13.5)),
          ]),
        ),
        const SizedBox(height: 20),
        Row(children: [
          Expanded(
              child: _Tile(
                  label: 'Distance',
                  value: kmForSteps(steps).toStringAsFixed(2),
                  unit: 'km (est.)')),
          const SizedBox(width: 10),
          Expanded(
              child: _Tile(
                  label: 'Of goal',
                  value: goal <= 0 ? '0' : '${(steps * 100 / goal).round()}',
                  unit: '%')),
          const SizedBox(width: 10),
          Expanded(
              child: _Tile(
                  label: reached ? 'Over goal' : 'To go',
                  value: groupThousands(reached ? steps - goal : left),
                  unit: 'steps')),
        ]),
        if (isToday && !reached && steps > 0) ...[
          const SizedBox(height: 14),
          Text(_nudge(left),
              textAlign: TextAlign.center,
              style: AppText.body.copyWith(color: p.muted, fontSize: 14.5)),
        ],
      ]),
    );
  }

  /// A walking-time hint makes "4,000 to go" feel doable (about 100 steps a minute).
  String _nudge(int left) {
    final mins = (left / 100).ceil();
    if (mins <= 10) return 'Almost there. A $mins minute walk will do it.';
    return 'About $mins minutes of walking left to reach your goal.';
  }
}

class _Tile extends StatelessWidget {
  const _Tile({required this.label, required this.value, required this.unit});
  final String label, value, unit;
  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 8),
      decoration: BoxDecoration(
          color: p.surfaceHigh,
          borderRadius: BorderRadius.circular(AppRadius.control)),
      child: Column(children: [
        Text(label,
            style: AppText.caption
                .copyWith(color: p.muted, fontWeight: FontWeight.w600)),
        const SizedBox(height: 4),
        FittedBox(
            fit: BoxFit.scaleDown,
            child:
                Text(value, style: AppText.numberSmall.copyWith(fontSize: 22))),
        Text(unit,
            style: AppText.caption.copyWith(color: p.muted, fontSize: 11.5)),
      ]),
    );
  }
}

// --------------------------------------------------------------- week bars

class _WeekBars extends StatelessWidget {
  const _WeekBars(
      {required this.state,
      required this.monday,
      required this.selected,
      required this.onSelect});
  final StepsState state;
  final DateTime monday;
  final DateTime selected;
  final ValueChanged<DateTime> onSelect;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final days = [for (var i = 0; i < 7; i++) _addDays(monday, i)];
    final values = [
      for (final d in days) d.isAfter(state.today) ? 0 : state.stepsOn(d)
    ];
    final max = math.max(state.goal, values.fold<int>(0, math.max)).toDouble();
    final past = [
      for (var i = 0; i < 7; i++)
        if (!days[i].isAfter(state.today)) values[i]
    ];
    final total = past.fold<int>(0, (a, b) => a + b);
    final avg = past.isEmpty ? 0 : (total / past.length).round();
    const chartH = 150.0;
    final goalY = max <= 0 ? 0.0 : chartH * (state.goal / max);

    return AppCard(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 14),
      child: Column(children: [
        Row(children: [
          _Figure(label: 'Total', value: groupThousands(total)),
          const SizedBox(width: 24),
          _Figure(label: 'Daily average', value: groupThousands(avg)),
          const Spacer(),
          _Figure(
              label: 'Goal days',
              value: '${[
                for (final d in days)
                  if (!d.isAfter(state.today) && state.reachedOn(d)) d
              ].length}/7',
              end: true),
        ]),
        const SizedBox(height: 16),
        SizedBox(
          height: chartH + 22,
          child: Stack(children: [
            // goal line
            Positioned(
              left: 0,
              right: 0,
              bottom: 22 + goalY,
              child: Row(children: [
                Expanded(
                    child: CustomPaint(
                        size: const Size(double.infinity, 1),
                        painter: _DashPainter(p.muted.withValues(alpha: 0.6)))),
                const SizedBox(width: 4),
                Text('Goal',
                    style: AppText.caption
                        .copyWith(fontSize: 10.5, color: p.muted)),
              ]),
            ),
            Positioned.fill(
              child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
                for (var i = 0; i < 7; i++)
                  Expanded(
                    child: GestureDetector(
                      behavior: HitTestBehavior.opaque,
                      onTap: days[i].isAfter(state.today)
                          ? null
                          : () => onSelect(days[i]),
                      child: Column(
                          mainAxisAlignment: MainAxisAlignment.end,
                          children: [
                            AnimatedContainer(
                              duration: const Duration(milliseconds: 300),
                              curve: Curves.easeOutCubic,
                              width: 22,
                              height: max <= 0
                                  ? 0
                                  : math
                                      .max(values[i] > 0 ? 4 : 0,
                                          chartH * values[i] / max)
                                      .toDouble(),
                              decoration: BoxDecoration(
                                color: days[i] == selected
                                    ? p.good
                                    : (state.reachedOn(days[i])
                                        ? p.good.withValues(alpha: 0.7)
                                        : p.good.withValues(alpha: 0.32)),
                                borderRadius: BorderRadius.circular(6),
                              ),
                            ),
                            const SizedBox(height: 6),
                            Text(_letters[i],
                                style: AppText.caption.copyWith(
                                  fontSize: 12,
                                  color: days[i] == selected ? p.text : p.muted,
                                  fontWeight: days[i] == selected
                                      ? FontWeight.w800
                                      : FontWeight.w500,
                                )),
                          ]),
                    ),
                  ),
              ]),
            ),
          ]),
        ),
      ]),
    );
  }
}

class _Figure extends StatelessWidget {
  const _Figure({required this.label, required this.value, this.end = false});
  final String label, value;
  final bool end;
  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Column(
        crossAxisAlignment:
            end ? CrossAxisAlignment.end : CrossAxisAlignment.start,
        children: [
          Text(label, style: AppText.caption.copyWith(color: p.muted)),
          const SizedBox(height: 2),
          Text(value, style: AppText.numberSmall.copyWith(fontSize: 20)),
        ]);
  }
}

class _DashPainter extends CustomPainter {
  _DashPainter(this.color);
  final Color color;
  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = color
      ..strokeWidth = 1;
    for (double x = 0; x < size.width; x += 8) {
      canvas.drawLine(
          Offset(x, 0), Offset(math.min(x + 4, size.width), 0), paint);
    }
  }

  @override
  bool shouldRepaint(covariant _DashPainter old) => old.color != color;
}

// -------------------------------------------------------------- month grid

class _MonthGrid extends StatelessWidget {
  const _MonthGrid(
      {required this.state,
      required this.month,
      required this.selected,
      required this.onSelect});
  final StepsState state;
  final DateTime month;
  final DateTime selected;
  final ValueChanged<DateTime> onSelect;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final first = DateTime(month.year, month.month, 1);
    final daysInMonth = DateTime(month.year, month.month + 1, 0).day;
    final lead = first.weekday - 1;
    final cells = lead + daysInMonth;
    final rows = (cells / 7).ceil();
    final shown = [
      for (var d = 1; d <= daysInMonth; d++)
        if (!DateTime(month.year, month.month, d).isAfter(state.today))
          DateTime(month.year, month.month, d),
    ];
    final withData = shown.where((d) => state.stepsOn(d) > 0).toList();
    final reached = shown.where(state.reachedOn).length;
    final avg = withData.isEmpty
        ? 0
        : (withData.fold<int>(0, (a, d) => a + state.stepsOn(d)) /
                withData.length)
            .round();
    DateTime? best;
    for (final d in withData) {
      if (best == null || state.stepsOn(d) > state.stepsOn(best)) best = d;
    }

    return AppCard(
      padding: const EdgeInsets.fromLTRB(12, 14, 12, 16),
      child: Column(children: [
        Row(children: [
          for (final l in _letters)
            Expanded(
                child: Center(
                    child: Text(l,
                        style: AppText.caption.copyWith(
                            color: p.muted, fontWeight: FontWeight.w600)))),
        ]),
        const SizedBox(height: 8),
        for (var r = 0; r < rows; r++)
          Padding(
            padding: const EdgeInsets.only(bottom: 6),
            child: Row(children: [
              for (var c = 0; c < 7; c++)
                Expanded(
                  child: Builder(builder: (_) {
                    final n = r * 7 + c - lead + 1;
                    if (n < 1 || n > daysInMonth)
                      return const SizedBox(height: 48);
                    final d = DateTime(month.year, month.month, n);
                    final future = d.isAfter(state.today);
                    final isSel = d == selected;
                    return GestureDetector(
                      onTap: future ? null : () => onSelect(d),
                      child: Column(children: [
                        Opacity(
                          opacity: future ? 0.3 : 1,
                          child: Container(
                            padding: const EdgeInsets.all(2),
                            decoration: BoxDecoration(
                              shape: BoxShape.circle,
                              border: Border.all(
                                  color: isSel ? p.text : Colors.transparent,
                                  width: 1.5),
                            ),
                            child: StepsRing(
                              progress: future
                                  ? 0
                                  : (state.goal <= 0
                                      ? 0
                                      : state.stepsOn(d) / state.goal),
                              size: 28,
                              stroke: 3.5,
                              animate: false,
                            ),
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text('$n',
                            style: AppText.caption.copyWith(
                              fontSize: 11,
                              color: d == state.today
                                  ? p.action
                                  : (future ? p.muted : p.text),
                              fontWeight: d == state.today || isSel
                                  ? FontWeight.w800
                                  : FontWeight.w500,
                            )),
                      ]),
                    );
                  }),
                ),
            ]),
          ),
        const SizedBox(height: 8),
        Divider(color: p.line),
        const SizedBox(height: 10),
        Row(children: [
          Expanded(
              child: _Figure(
                  label: 'Goal reached',
                  value: '$reached of ${shown.length} days')),
          Expanded(
              child:
                  _Figure(label: 'Daily average', value: groupThousands(avg))),
          Expanded(
            child: _Figure(
              label: best == null
                  ? 'Best day'
                  : 'Best day, ${best.day} ${_monthsShort[best.month - 1]}',
              value: best == null ? '–' : groupThousands(state.stepsOn(best)),
              end: true,
            ),
          ),
        ]),
      ]),
    );
  }
}

// ------------------------------------------------------------- source card

class _SourceCard extends ConsumerWidget {
  const _SourceCard({required this.state});
  final StepsState state;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = context.palette;
    final s = state;
    final ios = Theme.of(context).platform == TargetPlatform.iOS;
    final store = ios ? 'Apple Health' : 'Health Connect';

    final (IconData icon, Color color, String title, String text) =
        switch (s.phone) {
      _ when s.viewOnly => (
          Icons.visibility_outlined,
          p.muted,
          'Viewing as the client',
          'These are the steps saved to their daily log.'
        ),
      PhoneStepsStatus.ready => (
          Icons.sync_rounded,
          p.good,
          'Counting automatically',
          'Steps come from $store on this phone and are shared with your coach.'
        ),
      PhoneStepsStatus.needsPermission => (
          Icons.bolt_rounded,
          p.action,
          'Count steps automatically',
          'Allow Fit N Track to read steps from $store. Nothing else is read.'
        ),
      PhoneStepsStatus.needsHealthConnect => (
          Icons.download_rounded,
          p.action,
          'Get Health Connect',
          'Android keeps your steps in the free Health Connect app. Install it, then come back.'
        ),
      PhoneStepsStatus.unsupported => (
          Icons.edit_outlined,
          p.muted,
          'Add steps yourself',
          'Type in your steps in today\'s log.'
        ),
    };

    return AppCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          IconTile(icon: icon, color: color, size: 44),
          const SizedBox(width: 14),
          Expanded(
            child:
                Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(title, style: AppText.bodyStrong),
              const SizedBox(height: 2),
              Text(text,
                  style:
                      AppText.caption.copyWith(color: p.muted, fontSize: 13.5)),
              if (s.usingPhone && s.updatedAt != null) ...[
                const SizedBox(height: 4),
                Text('Updated ${_ago(s.updatedAt!)}',
                    style: AppText.caption
                        .copyWith(color: p.muted, fontSize: 12.5)),
              ],
            ]),
          ),
        ]),
        if (!s.viewOnly) ...[
          const SizedBox(height: 14),
          Row(children: [
            if (s.phone == PhoneStepsStatus.needsPermission ||
                s.phone == PhoneStepsStatus.needsHealthConnect) ...[
              Expanded(
                child: FilledButton(
                  onPressed: s.connecting
                      ? null
                      : () => ref.read(stepsProvider.notifier).connect(),
                  style: FilledButton.styleFrom(minimumSize: const Size(0, 46)),
                  child: Text(s.phone == PhoneStepsStatus.needsHealthConnect
                      ? 'Install'
                      : 'Allow'),
                ),
              ),
              const SizedBox(width: 10),
            ],
            Expanded(
              child: OutlinedButton(
                onPressed: () => showDailyLogSheet(context),
                style: OutlinedButton.styleFrom(minimumSize: const Size(0, 46)),
                child: const Text('Enter manually'),
              ),
            ),
          ]),
        ],
      ]),
    );
  }

  String _ago(DateTime t) {
    final d = DateTime.now().difference(t);
    if (d.inMinutes < 1) return 'just now';
    if (d.inMinutes < 60) return '${d.inMinutes} min ago';
    return '${d.inHours} h ago';
  }
}
