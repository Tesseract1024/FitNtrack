import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/utils/dates.dart';
import '../../../core/widgets/common.dart';
import '../../../core/widgets/plate.dart';
import '../data/client_logic.dart';
import '../data/client_providers.dart';
import '../models/client_models.dart';

const _months = [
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
const _weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

final sessionDetailProvider =
    FutureProvider.autoDispose.family<SessionData, String>((ref, id) {
  return ref.watch(clientRepoProvider).session(id);
});

/// Swipe between days: the last week, today, and the week ahead.
class WorkoutsScreen extends ConsumerStatefulWidget {
  const WorkoutsScreen({super.key});
  @override
  ConsumerState<WorkoutsScreen> createState() => _WorkoutsScreenState();
}

class _WorkoutsScreenState extends ConsumerState<WorkoutsScreen> {
  static const _back = 6, _ahead = 7;
  static const _dayWidth = 50.0, _dayGap = 7.0, _dayStep = _dayWidth + _dayGap;
  late final PageController _pages = PageController(initialPage: _back);
  late final ScrollController _strip =
      ScrollController(initialScrollOffset: _back * _dayStep);
  int _index = _back;

  @override
  void dispose() {
    _pages.dispose();
    _strip.dispose();
    super.dispose();
  }

  void _syncStrip(int i) {
    if (!_strip.hasClients) return;
    final pos = _strip.position;
    final itemStart = i * _dayStep;
    final itemEnd = itemStart + _dayWidth;
    final viewStart = pos.pixels;
    final viewEnd = viewStart + pos.viewportDimension - 32;
    double? target;
    if (i == _back) {
      target = (_back * _dayStep).clamp(0.0, pos.maxScrollExtent);
    } else if (itemStart < viewStart) {
      target = itemStart.clamp(0.0, pos.maxScrollExtent);
    } else if (itemEnd > viewEnd) {
      target = (itemEnd - pos.viewportDimension + 32)
          .clamp(0.0, pos.maxScrollExtent);
    }
    if (target == null) return;
    if (reduceMotion(context)) {
      _strip.jumpTo(target);
    } else {
      _strip.animateTo(target,
          duration: const Duration(milliseconds: 240),
          curve: Curves.easeOutCubic);
    }
  }

  void _go(int i) {
    if (reduceMotion(context)) {
      _pages.jumpToPage(i);
    } else {
      _pages.animateToPage(i,
          duration: const Duration(milliseconds: 280),
          curve: Curves.easeOutCubic);
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final schedule = ref.watch(scheduleProvider);
    final program = ref.watch(programProvider);
    final today = dateOnly(DateTime.now());
    final dates = List.generate(
        _back + 1 + _ahead, (i) => today.add(Duration(days: i - _back)));

    return SafeArea(
      bottom: false,
      child: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 10),
            child: ScreenTitle(
              'Workouts',
              subtitle: program.asData?.value.value?.name,
              trailing: _index == _back
                  ? null
                  : TextButton(
                      onPressed: () => _go(_back),
                      style: TextButton.styleFrom(
                        minimumSize: const Size(0, 34),
                        padding: const EdgeInsets.symmetric(horizontal: 12),
                        backgroundColor: p.surfaceHigh,
                        foregroundColor: p.text,
                        shape: const StadiumBorder(),
                      ),
                      child: Text('Today', style: AppText.caption.copyWith(fontWeight: FontWeight.w700, color: p.text)),
                    ),
            ),
          ),
          SizedBox(
            height: 68,
            child: ListView.separated(
              controller: _strip,
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: 16),
              itemCount: dates.length,
              separatorBuilder: (_, __) => const SizedBox(width: _dayGap),
              itemBuilder: (_, i) {
                final d = dates[i];
                final e = schedule.asData?.value.value
                    .where((x) => x.date == d)
                    .firstOrNull;
                final selected = i == _index;
                final isTodayCell = d == today;
                final status =
                    e == null ? PlateStatus.none : statusFor(e, today);
                final selBg = p.text;
                final selFg = p.surface;
                return Semantics(
                  button: true,
                  selected: selected,
                  label:
                      '${_weekdays[d.weekday - 1]} ${d.day} ${_months[d.month - 1]}',
                  child: InkWell(
                    borderRadius: BorderRadius.circular(14),
                    onTap: () => _go(i),
                    child: AnimatedContainer(
                      duration: const Duration(milliseconds: 180),
                      width: 50,
                      padding: const EdgeInsets.symmetric(vertical: 8),
                      decoration: BoxDecoration(
                        color: selected ? selBg : p.surface,
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(
                          color: selected
                              ? selBg
                              : (isTodayCell ? p.action : p.line),
                          width: isTodayCell && !selected ? 1.4 : 1.0,
                        ),
                      ),
                      child: Column(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Text(_weekdays[d.weekday - 1],
                                style: AppText.caption.copyWith(
                                    fontSize: 11,
                                    color: selected
                                        ? selFg.withValues(alpha: 0.72)
                                        : (isTodayCell ? p.action : p.muted),
                                    fontWeight: FontWeight.w600)),
                            Text('${d.day}',
                                style: AppText.numberSmall.copyWith(
                                    fontSize: 17,
                                    color: selected ? selFg : p.text)),
                            StatusPlate(status: status, height: 4, width: 16),
                          ]),
                    ),
                  ),
                );
              },
            ),
          ),
          const SizedBox(height: 8),
          Expanded(
            child: PageView.builder(
              controller: _pages,
              itemCount: dates.length,
              onPageChanged: (i) {
                Haptics.tap();
                setState(() => _index = i);
                _syncStrip(i);
              },
              itemBuilder: (_, i) {
                final d = dates[i];
                final e = schedule.asData?.value.value
                    .where((x) => x.date == d)
                    .firstOrNull;
                return RefreshIndicator(
                  onRefresh: () async {
                    ref.invalidate(scheduleProvider);
                    ref.invalidate(programProvider);
                    await ref.read(scheduleProvider.future);
                  },
                  child: ListView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
                    children: [
                      if (schedule.isLoading && e == null)
                        const _DaySkeleton()
                      else if (schedule.hasError && e == null)
                        SizedBox(
                            height: 220,
                            child: ErrorView(
                                error: schedule.error!,
                                onRetry: () =>
                                    ref.invalidate(scheduleProvider)))
                      else
                        _DayView(
                            date: d,
                            today: today,
                            entry: e,
                            program: program.asData?.value.value),
                    ],
                  ),
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}

class _DaySkeleton extends StatelessWidget {
  const _DaySkeleton();
  @override
  Widget build(BuildContext context) => const Column(children: [
        SkeletonBox(height: 28, width: 200),
        SizedBox(height: 16),
        SkeletonBox(height: 56),
        SizedBox(height: 8),
        SkeletonBox(height: 56),
      ]);
}

class _DayView extends ConsumerWidget {
  const _DayView(
      {required this.date,
      required this.today,
      required this.entry,
      required this.program});
  final DateTime date, today;
  final ScheduleEntry? entry;
  final ProgramData? program;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = context.palette;
    final e = entry;
    final isToday = date == today;
    final isPast = date.isBefore(today);
    final day = program?.dayById(e?.dayId);

    if (e == null || (!e.isTrainingDay && !e.isRestDay)) {
      return _Empty(
          icon: Icons.self_improvement_rounded,
          text: isToday
              ? 'Nothing planned today. Enjoy the rest.'
              : 'Nothing planned for this day.');
    }
    if (e.isRestDay) {
      return _Empty(
          icon: Icons.self_improvement_rounded,
          text: '${e.dayName ?? 'Rest day'}. Recovery is part of the plan.');
    }

    final done = e.sessionStatus == SessionStatus.completed;
    final skipped = e.sessionStatus == SessionStatus.skipped;
    final inProgress = e.sessionStatus == SessionStatus.inProgress;
    final exCount = day?.exercises.length ?? e.exerciseCount;
    final totalSets = day?.exercises.fold<int>(0, (sum, x) => sum + x.targetSets) ?? 0;
    final muscles = day == null
        ? const <String>[]
        : day.exercises
            .map((x) => x.exercise.muscleGroup?.trim() ?? '')
            .where((m) => m.isNotEmpty)
            .toSet()
            .toList();
    final focusText = muscles.isEmpty ? 'Full session' : muscles.take(2).join(' · ');
    final dateLabel = isToday
        ? 'Today · ${_weekdays[date.weekday - 1]}, ${date.day} ${_months[date.month - 1]}'
        : '${_weekdays[date.weekday - 1]}, ${date.day} ${_months[date.month - 1]}';

    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      AppCard(
        padding: const EdgeInsets.all(14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Expanded(
              child: Text(
                dateLabel,
                style: AppText.caption.copyWith(color: p.muted, fontWeight: FontWeight.w600),
              ),
            ),
            if (done) _Pill(text: 'Completed', color: p.good),
            if (skipped) _Pill(text: 'Skipped', color: p.muted),
            if (!done && !skipped && isPast) _Pill(text: 'Missed', color: p.bad),
            if (!done && !skipped && isToday) _Pill(text: 'Today', color: p.action),
            if (!done && !skipped && !isPast && !isToday) _Pill(text: 'Scheduled', color: p.muted),
          ]),
          const SizedBox(height: 6),
          Text(e.dayName ?? 'Workout', style: AppText.title),
          const SizedBox(height: 12),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
            decoration: BoxDecoration(
              color: p.surfaceHigh,
              borderRadius: BorderRadius.circular(AppRadius.control),
            ),
            child: Row(children: [
              _SummaryStat(label: 'Exercises', value: '$exCount'),
              Container(width: 1, height: 24, color: p.line),
              _SummaryStat(label: 'Target sets', value: totalSets > 0 ? '$totalSets' : '—'),
              Container(width: 1, height: 24, color: p.line),
              _SummaryStat(label: 'Focus', value: focusText, flex: 2),
            ]),
          ),
          if (isToday && !done && !skipped) ...[
            const SizedBox(height: 12),
            SizedBox(
              width: double.infinity,
              child: FilledButton.icon(
                onPressed: () => context.push('/client/workout'),
                icon: const Icon(Icons.play_arrow_rounded, size: 20),
                label: Text(inProgress ? 'Continue workout' : 'Log This Workout'),
              ),
            ),
          ] else if (done && e.sessionId != null && day != null) ...[
            const SizedBox(height: 12),
            SizedBox(
              width: double.infinity,
              child: OutlinedButton.icon(
                onPressed: () async {
                  final sess = await ref
                      .read(sessionDetailProvider(e.sessionId!).future);
                  if (!context.mounted) return;
                  await context.push(
                    '/client/workout',
                    extra: TodayData(
                      date: date,
                      previous: const {},
                      programName: program?.name,
                      programDay: day,
                      session: sess,
                    ),
                  );
                  ref.invalidate(sessionDetailProvider(e.sessionId!));
                  ref.invalidate(scheduleProvider);
                  ref.invalidate(todayProvider);
                },
                icon: const Icon(Icons.edit_outlined, size: 18),
                label: const Text('Edit workout'),
              ),
            ),
          ],
        ]),
      ),
      const SizedBox(height: 14),
      SectionHeader(
        done ? 'Logged sets' : 'Exercises',
        action: Text(
          exCount == 1 ? '1 exercise' : '$exCount exercises',
          style: AppText.caption.copyWith(color: p.muted, fontWeight: FontWeight.w600),
        ),
      ),
      if (done && e.sessionId != null)
        _LoggedSets(sessionId: e.sessionId!, day: day)
      else if (day != null)
        _Plan(day: day)
      else
        const SizedBox.shrink(),
    ]);
  }
}

class _SummaryStat extends StatelessWidget {
  const _SummaryStat({required this.label, required this.value, this.flex = 1});
  final String label, value;
  final int flex;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Expanded(
      flex: flex,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 8),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(label, style: AppText.caption.copyWith(color: p.muted, fontSize: 11)),
          const SizedBox(height: 2),
          Text(
            value,
            style: AppText.label.copyWith(fontWeight: FontWeight.w700, fontSize: 13),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
        ]),
      ),
    );
  }
}

class _Empty extends StatelessWidget {
  const _Empty({required this.icon, required this.text});
  final IconData icon;
  final String text;
  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return AppCard(
      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 28),
      child: Column(children: [
        IconTile(icon: icon, color: p.text, size: 42),
        const SizedBox(height: 12),
        Text(
          text,
          textAlign: TextAlign.center,
          style: AppText.body.copyWith(color: p.muted),
        ),
      ]),
    );
  }
}

class _Plan extends StatelessWidget {
  const _Plan({required this.day});
  final ProgramDay day;
  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return AppCard(
      padding: EdgeInsets.zero,
      child: Column(children: [
        for (var i = 0; i < day.exercises.length; i++) ...[
          if (i > 0) Divider(height: 1, indent: 14, endIndent: 14, color: p.line),
          Builder(builder: (_) {
            final ex = day.exercises[i];
            final numLabel = (i + 1).toString().padLeft(2, '0');
            return InkWell(
              onTap: () => context.push('/client/exercise/${ex.exerciseId}',
                  extra: ex.exercise),
              child: Padding(
                padding: const EdgeInsets.fromLTRB(14, 12, 12, 12),
                child: Row(children: [
                  SizedBox(
                    width: 22,
                    child: Text(
                      numLabel,
                      style: AppText.caption.copyWith(
                        color: p.muted,
                        fontWeight: FontWeight.w700,
                        fontSize: 11.5,
                      ),
                    ),
                  ),
                  ExerciseThumb(
                      url: ex.exercise.thumbnailUrl,
                      size: 48,
                      heroTag: 'plan-${day.id}-${ex.exerciseId}',
                      showPlay: true),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(ex.exercise.name,
                              style: AppText.bodyStrong,
                              maxLines: 2,
                              overflow: TextOverflow.ellipsis),
                          const SizedBox(height: 5),
                          Wrap(
                            spacing: 6,
                            runSpacing: 4,
                            children: [
                              _MetaTag(text: '${ex.targetSets} × ${ex.targetReps}', highlight: true),
                              if (ex.exercise.muscleGroup != null && ex.exercise.muscleGroup!.isNotEmpty)
                                _MetaTag(text: ex.exercise.muscleGroup!),
                              if (ex.exercise.equipment != null && ex.exercise.equipment!.isNotEmpty)
                                _MetaTag(text: ex.exercise.equipment!),
                              if (ex.restSeconds != null && ex.restSeconds! > 0)
                                _MetaTag(text: '${ex.restSeconds}s rest'),
                              if (ex.exercise.hasFile) const _MetaTag(text: 'Guide'),
                            ],
                          ),
                        ]),
                  ),
                  const SizedBox(width: 4),
                  Icon(Icons.chevron_right_rounded, size: 18, color: p.muted),
                ]),
              ),
            );
          }),
        ],
      ]),
    );
  }
}

class _MetaTag extends StatelessWidget {
  const _MetaTag({required this.text, this.highlight = false});
  final String text;
  final bool highlight;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2.5),
      decoration: BoxDecoration(
        color: highlight ? p.text.withValues(alpha: 0.06) : p.surfaceHigh,
        borderRadius: BorderRadius.circular(6),
        border: Border.all(color: p.line.withValues(alpha: 0.8)),
      ),
      child: Text(
        text,
        style: AppText.caption.copyWith(
          fontSize: 11,
          color: highlight ? p.text : p.muted,
          fontWeight: highlight ? FontWeight.w700 : FontWeight.w500,
        ),
      ),
    );
  }
}

/// Small rounded status label.
class _Pill extends StatelessWidget {
  const _Pill({required this.text, required this.color});
  final String text;
  final Color color;
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
        decoration: BoxDecoration(
            color: color.withValues(alpha: 0.12),
            borderRadius: BorderRadius.circular(20)),
        child: Text(text,
            style: AppText.caption
                .copyWith(color: color, fontWeight: FontWeight.w700)),
      );
}

class _LoggedSets extends ConsumerWidget {
  const _LoggedSets({required this.sessionId, required this.day});
  final String sessionId;
  final ProgramDay? day;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = context.palette;
    final s = ref.watch(sessionDetailProvider(sessionId));
    return s.when(
      loading: () => const _DaySkeleton(),
      error: (e, _) => SizedBox(
          height: 160,
          child: ErrorView(
              error: e,
              onRetry: () => ref.invalidate(sessionDetailProvider(sessionId)))),
      data: (sess) {
        final byEx = <String, List<LoggedSet>>{};
        for (final x in sess.sets.where((x) => x.completed && !x.isWarmup)) {
          byEx.putIfAbsent(x.exerciseId, () => []).add(x);
        }
        String nameOf(String id) =>
            day?.exercises
                .where((e) => e.exerciseId == id)
                .firstOrNull
                ?.exercise
                .name ??
            'Exercise';
        if (byEx.isEmpty) {
          return Text('No sets were logged for this session.',
              style: AppText.body.copyWith(color: p.muted));
        }
        final entries = byEx.entries.toList();
        return AppCard(
          padding: EdgeInsets.zero,
          child: Column(children: [
            for (var i = 0; i < entries.length; i++) ...[
              if (i > 0) Divider(height: 1, indent: 16, color: p.line),
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 14, 16, 14),
                child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(nameOf(entries[i].key), style: AppText.bodyStrong),
                      const SizedBox(height: 8),
                      Wrap(spacing: 6, runSpacing: 6, children: [
                        for (final x in entries[i].value)
                          Container(
                            padding: const EdgeInsets.symmetric(
                                horizontal: 10, vertical: 5),
                            decoration: BoxDecoration(
                                color: p.surfaceHigh,
                                borderRadius: BorderRadius.circular(10)),
                            child: Text(
                                '${formatKg(x.weightKg)} kg × ${x.reps ?? '-'}',
                                style: AppText.label.copyWith(fontSize: 13)),
                          ),
                      ]),
                    ]),
              ),
            ],
          ]),
        );
      },
    );
  }
}
