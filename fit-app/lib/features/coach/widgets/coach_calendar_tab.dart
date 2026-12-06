import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/utils/dates.dart';
import '../../../core/utils/json.dart';
import '../../../core/widgets/common.dart';
import '../../auth/session_controller.dart';
import '../../client/calendar/calendar_data.dart';
import '../../client/models/client_models.dart';
import '../data/coach_providers.dart';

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
const _letters = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

final coachClientScheduleProvider = FutureProvider.autoDispose
    .family<Map<DateTime, ScheduleEntry>, ({String clientId, DateTime month})>(
        (ref, arg) async {
  final api = ref.watch(apiProvider);
  final (from, to) = gridRange(arg.month);
  final res = await api.get(
    '/admin/clients/${arg.clientId}/schedule',
    query: {'from': formatApiDate(from), 'to': formatApiDate(to)},
  );
  final map = <DateTime, ScheduleEntry>{};
  for (final raw in jlist(res.data)) {
    final e = ScheduleEntry.fromJson(raw);
    map[dateOnly(e.date)] = e;
  }
  return map;
});

enum _CoachCalFilter { all, done, planned, missed, skipped, rest }

extension on _CoachCalFilter {
  String get label => switch (this) {
        _CoachCalFilter.all => 'All',
        _CoachCalFilter.done => 'Done',
        _CoachCalFilter.planned => 'Planned',
        _CoachCalFilter.missed => 'Missed',
        _CoachCalFilter.skipped => 'Skipped',
        _CoachCalFilter.rest => 'Rest',
      };

  bool matches(DayWorkout w) => switch (this) {
        _CoachCalFilter.all => true,
        _CoachCalFilter.done => w == DayWorkout.done || w == DayWorkout.extra,
        _CoachCalFilter.planned =>
          w == DayWorkout.planned || w == DayWorkout.today,
        _CoachCalFilter.missed => w == DayWorkout.missed,
        _CoachCalFilter.skipped => w == DayWorkout.skipped,
        _CoachCalFilter.rest => w == DayWorkout.rest,
      };
}

DayWorkout _statusFor(ScheduleEntry? e, DateTime d, DateTime today) {
  final planned = e != null && e.isTrainingDay;
  if (e?.sessionStatus == SessionStatus.completed) {
    return planned ? DayWorkout.done : DayWorkout.extra;
  }
  if (e?.sessionStatus == SessionStatus.skipped) return DayWorkout.skipped;
  if (!planned) return DayWorkout.rest;
  if (d == today) return DayWorkout.today;
  return d.isAfter(today) ? DayWorkout.planned : DayWorkout.missed;
}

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
        DayWorkout.done => 'Completed',
        DayWorkout.extra => 'Extra session',
        DayWorkout.skipped => 'Skipped',
        DayWorkout.missed => 'Missed',
        DayWorkout.today => 'Scheduled today',
        DayWorkout.planned => 'Planned',
        DayWorkout.rest => 'Rest day',
      };
}

/// Top-level Coach Calendar screen reachable from the Coach Today header.
class CoachCalendarScreen extends ConsumerStatefulWidget {
  const CoachCalendarScreen({super.key});

  @override
  ConsumerState<CoachCalendarScreen> createState() =>
      _CoachCalendarScreenState();
}

class _CoachCalendarScreenState extends ConsumerState<CoachCalendarScreen> {
  String? _selectedClientId;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final clients = ref.watch(clientsProvider(('', '')));

    return Scaffold(
      appBar: AppBar(title: const Text('Calendar')),
      body: clients.when(
        loading: () => const Padding(
          padding: EdgeInsets.all(16),
          child: Column(children: [
            SkeletonBox(height: 44),
            SizedBox(height: 12),
            SkeletonBox(height: 300),
          ]),
        ),
        error: (e, _) => ErrorView(
          error: e,
          onRetry: () => ref.invalidate(clientsProvider(('', ''))),
        ),
        data: (list) {
          final active = list.where((c) => c.isActive).toList();
          final pool = active.isNotEmpty ? active : list;
          if (pool.isEmpty) {
            return Center(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Text(
                  'No clients yet. Add a client to view their training calendar.',
                  textAlign: TextAlign.center,
                  style: AppText.body.copyWith(color: p.muted),
                ),
              ),
            );
          }

          final currentId = _selectedClientId != null &&
                  pool.any((c) => c.id == _selectedClientId)
              ? _selectedClientId!
              : pool.first.id;

          return Column(
            children: [
              SizedBox(
                height: 48,
                child: ListView.separated(
                  scrollDirection: Axis.horizontal,
                  padding:
                      const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
                  itemCount: pool.length,
                  separatorBuilder: (_, __) => const SizedBox(width: 8),
                  itemBuilder: (_, i) {
                    final c = pool[i];
                    final selected = c.id == currentId;
                    return Material(
                      color: selected ? p.text : p.surface,
                      borderRadius: BorderRadius.circular(20),
                      child: InkWell(
                        borderRadius: BorderRadius.circular(20),
                        onTap: () {
                          Haptics.tap();
                          setState(() => _selectedClientId = c.id);
                        },
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 13, vertical: 6),
                          decoration: BoxDecoration(
                            borderRadius: BorderRadius.circular(20),
                            border:
                                Border.all(color: selected ? p.text : p.line),
                          ),
                          child: Center(
                            child: Text(
                              c.fullName,
                              style: AppText.caption.copyWith(
                                color: selected ? p.surface : p.text,
                                fontWeight: selected
                                    ? FontWeight.w700
                                    : FontWeight.w600,
                              ),
                            ),
                          ),
                        ),
                      ),
                    );
                  },
                ),
              ),
              Expanded(child: CoachClientCalendarView(clientId: currentId)),
            ],
          );
        },
      ),
    );
  }
}

/// Interactive monthly calendar for one client (used in ClientDetailScreen & CoachCalendarScreen).
class CoachClientCalendarView extends ConsumerStatefulWidget {
  const CoachClientCalendarView({super.key, required this.clientId});
  final String clientId;

  @override
  ConsumerState<CoachClientCalendarView> createState() =>
      _CoachClientCalendarViewState();
}

class _CoachClientCalendarViewState
    extends ConsumerState<CoachClientCalendarView> {
  late DateTime _selected = dateOnly(DateTime.now());
  late DateTime _month = DateTime(_selected.year, _selected.month);
  _CoachCalFilter _filter = _CoachCalFilter.all;

  DateTime get _today => dateOnly(DateTime.now());
  DateTime get _maxMonth => DateTime(_today.year, _today.month + 2);

  void _goMonth(int delta) {
    final next = DateTime(_month.year, _month.month + delta);
    if (next.isAfter(_maxMonth)) return;
    Haptics.tap();
    setState(() {
      _month = next;
      final sameMonth =
          next.year == _today.year && next.month == _today.month;
      _selected = sameMonth ? _today : DateTime(next.year, next.month, 1);
    });
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final key = (clientId: widget.clientId, month: _month);
    final schedule = ref.watch(coachClientScheduleProvider(key));
    final map = schedule.asData?.value ?? const <DateTime, ScheduleEntry>{};
    final daysInMonth = DateUtils.getDaysInMonth(_month.year, _month.month);
    final (from, to) = gridRange(_month);
    final weeks = ((to.difference(from).inHours / 24).round() + 1) ~/ 7;

    int countFor(_CoachCalFilter f) {
      if (f == _CoachCalFilter.all) return daysInMonth;
      var c = 0;
      for (var day = 1; day <= daysInMonth; day++) {
        final d = DateTime(_month.year, _month.month, day);
        final w = _statusFor(map[d], d, _today);
        if (f.matches(w)) c++;
      }
      return c;
    }

    final selectedEntry = map[_selected];
    final selectedWorkout = _statusFor(selectedEntry, _selected, _today);

    return RefreshIndicator(
      onRefresh: () async {
        ref.invalidate(coachClientScheduleProvider(key));
        await ref.read(coachClientScheduleProvider(key).future);
      },
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 28),
        children: [
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(children: [
              for (final f in _CoachCalFilter.values) ...[
                if (f != _CoachCalFilter.all) const SizedBox(width: 6),
                Builder(builder: (_) {
                  final active = f == _filter;
                  final count = countFor(f);
                  return Material(
                    color: active ? p.text : p.surface,
                    borderRadius: BorderRadius.circular(20),
                    child: InkWell(
                      borderRadius: BorderRadius.circular(20),
                      onTap: () {
                        Haptics.tap();
                        setState(() => _filter = f);
                      },
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 11, vertical: 6),
                        decoration: BoxDecoration(
                          borderRadius: BorderRadius.circular(20),
                          border: Border.all(color: active ? p.text : p.line),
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
          AppCard(
            padding: const EdgeInsets.fromLTRB(10, 6, 10, 10),
            child: Column(children: [
              Row(children: [
                IconButton(
                  tooltip: 'Previous month',
                  visualDensity: VisualDensity.compact,
                  onPressed: () => _goMonth(-1),
                  icon: const Icon(Icons.chevron_left_rounded, size: 22),
                ),
                Expanded(
                  child: Center(
                    child: Text(
                      '${_monthsLong[_month.month - 1]} ${_month.year}',
                      style: AppText.subtitle
                          .copyWith(fontWeight: FontWeight.w700),
                    ),
                  ),
                ),
                IconButton(
                  tooltip: 'Next month',
                  visualDensity: VisualDensity.compact,
                  onPressed: DateTime(_month.year, _month.month + 1)
                          .isAfter(_maxMonth)
                      ? null
                      : () => _goMonth(1),
                  icon: const Icon(Icons.chevron_right_rounded, size: 22),
                ),
              ]),
              const SizedBox(height: 4),
              Row(children: [
                for (var i = 0; i < 7; i++)
                  Expanded(
                    child: Center(
                      child: Text(
                        _letters[i],
                        style: AppText.caption.copyWith(
                          fontSize: 11,
                          color: i >= 5
                              ? p.muted.withValues(alpha: 0.75)
                              : p.muted,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                  ),
              ]),
              const SizedBox(height: 4),
              if (schedule.isLoading && schedule.asData == null)
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 24),
                  child: SkeletonBox(height: 220),
                )
              else if (schedule.hasError && schedule.asData == null)
                Padding(
                  padding: const EdgeInsets.all(12),
                  child: ErrorView(
                    error: schedule.error!,
                    onRetry: () =>
                        ref.invalidate(coachClientScheduleProvider(key)),
                  ),
                )
              else
                Column(children: [
                  for (var w = 0; w < weeks; w++)
                    Row(children: [
                      for (var i = 0; i < 7; i++)
                        Expanded(
                          child: Builder(builder: (_) {
                            final d = DateTime(
                                from.year, from.month, from.day + w * 7 + i);
                            final inMonth = d.month == _month.month;
                            final isToday = d == _today;
                            final isSelected = d == _selected;
                            final workout = _statusFor(map[d], d, _today);
                            final matches = _filter == _CoachCalFilter.all ||
                                (inMonth && _filter.matches(workout));
                            final c = workout.color(p);
                            final outlined = workout == DayWorkout.planned ||
                                workout == DayWorkout.today;

                            return InkWell(
                              onTap: () {
                                Haptics.tap();
                                setState(() => _selected = d);
                              },
                              borderRadius: BorderRadius.circular(11),
                              child: AnimatedContainer(
                                duration: const Duration(milliseconds: 160),
                                height: 50,
                                margin: const EdgeInsets.all(2),
                                decoration: BoxDecoration(
                                  color: isSelected
                                      ? p.text.withValues(
                                          alpha: p.brightness == Brightness.dark
                                              ? 0.14
                                              : 0.06)
                                      : Colors.transparent,
                                  borderRadius: BorderRadius.circular(11),
                                  border: Border.all(
                                    color: isSelected
                                        ? p.text
                                        : Colors.transparent,
                                    width: 1.4,
                                  ),
                                ),
                                child: Opacity(
                                  opacity:
                                      inMonth ? (matches ? 1.0 : 0.22) : 0.28,
                                  child: Column(
                                    mainAxisAlignment: MainAxisAlignment.center,
                                    children: [
                                      Container(
                                        width: 26,
                                        height: 26,
                                        alignment: Alignment.center,
                                        decoration: BoxDecoration(
                                          color: isToday
                                              ? p.action
                                              : Colors.transparent,
                                          shape: BoxShape.circle,
                                        ),
                                        child: Text(
                                          '${d.day}',
                                          style: AppText.label.copyWith(
                                            fontSize: 13.5,
                                            color:
                                                isToday ? p.onAction : p.text,
                                            fontWeight: isToday || isSelected
                                                ? FontWeight.w800
                                                : FontWeight.w600,
                                          ),
                                        ),
                                      ),
                                      const SizedBox(height: 4),
                                      if (workout == DayWorkout.rest)
                                        const SizedBox(height: 4, width: 16)
                                      else
                                        Container(
                                          width: 16,
                                          height: 4,
                                          decoration: BoxDecoration(
                                            color: outlined
                                                ? Colors.transparent
                                                : c,
                                            borderRadius:
                                                BorderRadius.circular(2),
                                            border: outlined
                                                ? Border.all(
                                                    color: c, width: 1.2)
                                                : null,
                                          ),
                                        ),
                                    ],
                                  ),
                                ),
                              ),
                            );
                          }),
                        ),
                    ]),
                ]),
              const SizedBox(height: 8),
              Divider(height: 1, color: p.line.withValues(alpha: 0.7)),
              const SizedBox(height: 8),
              Wrap(
                spacing: 12,
                runSpacing: 6,
                alignment: WrapAlignment.center,
                children: [
                  _LegendMark(color: p.good, label: 'Done'),
                  _LegendMark(color: p.bad, label: 'Missed'),
                  _LegendMark(color: p.due, label: 'Skipped'),
                  _LegendMark(color: p.action, label: 'Today'),
                  _LegendMark(
                      color: p.muted, label: 'Planned', outlined: true),
                ],
              ),
            ]),
          ),
          const SizedBox(height: 14),
          AppCard(
            padding: const EdgeInsets.all(14),
            child: Row(children: [
              IconTile(
                icon: selectedWorkout == DayWorkout.rest
                    ? Icons.self_improvement_rounded
                    : Icons.fitness_center_rounded,
                color: selectedWorkout == DayWorkout.rest
                    ? p.muted
                    : selectedWorkout.color(p),
                size: 36,
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        '${_selected.day} ${_monthsLong[_selected.month - 1]} ${_selected.year}',
                        style: AppText.caption
                            .copyWith(color: p.muted, fontWeight: FontWeight.w600),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        selectedEntry?.isTrainingDay == true
                            ? (selectedEntry?.dayName ?? 'Workout')
                            : 'Rest day',
                        style: AppText.bodyStrong,
                      ),
                      if (selectedEntry?.isTrainingDay == true)
                        Text(
                          '${selectedEntry!.exerciseCount} ${selectedEntry.exerciseCount == 1 ? 'exercise' : 'exercises'}',
                          style: AppText.caption.copyWith(color: p.muted),
                        ),
                    ]),
              ),
              Container(
                padding:
                    const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
                decoration: BoxDecoration(
                  color: selectedWorkout.color(p).withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(14),
                ),
                child: Text(
                  selectedWorkout.label,
                  style: AppText.caption.copyWith(
                    color: selectedWorkout == DayWorkout.rest
                        ? p.muted
                        : selectedWorkout.color(p),
                    fontWeight: FontWeight.w700,
                    fontSize: 11.5,
                  ),
                ),
              ),
            ]),
          ),
        ],
      ),
    );
  }
}

class _LegendMark extends StatelessWidget {
  const _LegendMark(
      {required this.color, required this.label, this.outlined = false});
  final Color color;
  final String label;
  final bool outlined;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Row(mainAxisSize: MainAxisSize.min, children: [
      Container(
        width: 14,
        height: 4,
        decoration: BoxDecoration(
          color: outlined ? Colors.transparent : color,
          borderRadius: BorderRadius.circular(2),
          border: outlined ? Border.all(color: color, width: 1.2) : null,
        ),
      ),
      const SizedBox(width: 5),
      Text(label,
          style: AppText.caption.copyWith(color: p.muted, fontSize: 11)),
    ]);
  }
}
