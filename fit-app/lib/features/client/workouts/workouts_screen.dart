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

const _months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const _weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

final sessionDetailProvider = FutureProvider.autoDispose.family<SessionData, String>((ref, id) {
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
  late final PageController _pages = PageController(initialPage: _back);
  int _index = _back;

  @override
  void dispose() {
    _pages.dispose();
    super.dispose();
  }

  void _go(int i) {
    if (reduceMotion(context)) {
      _pages.jumpToPage(i);
    } else {
      _pages.animateToPage(i, duration: const Duration(milliseconds: 280), curve: Curves.easeOutCubic);
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final schedule = ref.watch(scheduleProvider);
    final program = ref.watch(programProvider);
    final today = dateOnly(DateTime.now());
    final dates = List.generate(_back + 1 + _ahead, (i) => today.add(Duration(days: i - _back)));

    return SafeArea(
      bottom: false,
      child: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 12),
            child: ScreenTitle('Workouts', subtitle: program.asData?.value.value?.name),
          ),
          SizedBox(
            height: 88,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: 16),
              itemCount: dates.length,
              separatorBuilder: (_, __) => const SizedBox(width: 8),
              itemBuilder: (_, i) {
                final d = dates[i];
                final e = schedule.asData?.value.value.where((x) => x.date == d).firstOrNull;
                final selected = i == _index;
                final status = e == null ? PlateStatus.none : statusFor(e, today);
                return Semantics(
                  button: true,
                  selected: selected,
                  label: '${_weekdays[d.weekday - 1]} ${d.day} ${_months[d.month - 1]}',
                  child: InkWell(
                    borderRadius: BorderRadius.circular(18),
                    onTap: () => _go(i),
                    child: AnimatedContainer(
                      duration: const Duration(milliseconds: 180),
                      width: 54,
                      padding: const EdgeInsets.symmetric(vertical: 10),
                      decoration: BoxDecoration(
                        color: selected ? p.action : p.surface,
                        borderRadius: BorderRadius.circular(18),
                        boxShadow: selected ? const [] : cardShadow(p),
                        border: d == today && !selected ? Border.all(color: p.action, width: 1.5) : null,
                      ),
                      child: Column(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
                        Text(_weekdays[d.weekday - 1],
                            style: AppText.caption.copyWith(color: selected ? p.onAction.withValues(alpha: 0.8) : p.muted, fontWeight: FontWeight.w600)),
                        Text('${d.day}', style: AppText.numberSmall.copyWith(fontSize: 21, color: selected ? p.onAction : p.text)),
                        StatusPlate(status: status, height: 4, width: 18),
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
              },
              itemBuilder: (_, i) {
                final d = dates[i];
                final e = schedule.asData?.value.value.where((x) => x.date == d).firstOrNull;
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
                        SizedBox(height: 220, child: ErrorView(error: schedule.error!, onRetry: () => ref.invalidate(scheduleProvider)))
                      else
                        _DayView(date: d, today: today, entry: e, program: program.asData?.value.value),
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
  const _DayView({required this.date, required this.today, required this.entry, required this.program});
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
      return _Empty(icon: Icons.self_improvement_rounded, text: isToday ? 'Nothing planned today. Enjoy the rest.' : 'Nothing planned for this day.');
    }
    if (e.isRestDay) {
      return _Empty(icon: Icons.self_improvement_rounded, text: '${e.dayName ?? 'Rest day'}. Recovery is part of the plan.');
    }

    final done = e.sessionStatus == SessionStatus.completed;
    final skipped = e.sessionStatus == SessionStatus.skipped;
    final inProgress = e.sessionStatus == SessionStatus.inProgress;

    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
        Expanded(child: Text(e.dayName ?? 'Workout', style: AppText.title)),
        if (done) _Pill(text: 'Done', color: p.good),
        if (skipped) _Pill(text: 'Skipped', color: p.muted),
        if (!done && !skipped && isPast) _Pill(text: 'Missed', color: p.bad),
        if (!done && !skipped && isToday) _Pill(text: 'Today', color: p.action),
      ]),
      const SizedBox(height: 4),
      Text('${e.exerciseCount} exercises', style: AppText.body.copyWith(color: p.muted)),
      const SizedBox(height: 16),
      if (done && e.sessionId != null) _LoggedSets(sessionId: e.sessionId!, day: day) else if (day != null) _Plan(day: day) else const SizedBox.shrink(),
      if (isToday && !done && !skipped) ...[
        const SizedBox(height: 16),
        SizedBox(
          width: double.infinity,
          child: FilledButton.icon(
            onPressed: () => context.push('/client/workout'),
            icon: const Icon(Icons.play_arrow_rounded),
            label: Text(inProgress ? 'Continue workout' : 'Log This Workout'),
          ),
        ),
      ],
    ]);
  }
}

class _Empty extends StatelessWidget {
  const _Empty({required this.icon, required this.text});
  final IconData icon;
  final String text;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(top: 56),
        child: Column(children: [
          IconTile(icon: icon, color: context.palette.good, size: 64),
          const SizedBox(height: 16),
          Text(text, textAlign: TextAlign.center, style: AppText.body.copyWith(color: context.palette.muted)),
        ]),
      );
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
          if (i > 0) Divider(height: 1, indent: 80, color: p.line),
          Builder(builder: (_) {
            final ex = day.exercises[i];
            return InkWell(
              onTap: () => context.push('/client/exercise/${ex.exerciseId}', extra: ex.exercise),
              child: Padding(
                padding: const EdgeInsets.fromLTRB(14, 12, 12, 12),
                child: Row(children: [
                  ExerciseThumb(url: ex.exercise.thumbnailUrl, size: 52, heroTag: 'plan-${day.id}-${ex.exerciseId}', showPlay: true),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(ex.exercise.name, style: AppText.bodyStrong, maxLines: 2, overflow: TextOverflow.ellipsis),
                      const SizedBox(height: 2),
                      Text(
                        '${ex.targetSets} sets × ${ex.targetReps}${ex.exercise.hasFile ? ', guide attached' : ''}',
                        style: AppText.caption.copyWith(color: p.muted, fontSize: 13.5),
                      ),
                    ]),
                  ),
                  Icon(Icons.chevron_right_rounded, color: p.muted),
                ]),
              ),
            );
          }),
        ],
      ]),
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
        decoration: BoxDecoration(color: color.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(20)),
        child: Text(text, style: AppText.caption.copyWith(color: color, fontWeight: FontWeight.w700)),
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
      error: (e, _) => SizedBox(height: 160, child: ErrorView(error: e, onRetry: () => ref.invalidate(sessionDetailProvider(sessionId)))),
      data: (sess) {
        final byEx = <String, List<LoggedSet>>{};
        for (final x in sess.sets.where((x) => x.completed && !x.isWarmup)) {
          byEx.putIfAbsent(x.exerciseId, () => []).add(x);
        }
        String nameOf(String id) =>
            day?.exercises.where((e) => e.exerciseId == id).firstOrNull?.exercise.name ?? 'Exercise';
        if (byEx.isEmpty) {
          return Text('No sets were logged for this session.', style: AppText.body.copyWith(color: p.muted));
        }
        final entries = byEx.entries.toList();
        return AppCard(
          padding: EdgeInsets.zero,
          child: Column(children: [
            for (var i = 0; i < entries.length; i++) ...[
              if (i > 0) Divider(height: 1, indent: 16, color: p.line),
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 14, 16, 14),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(nameOf(entries[i].key), style: AppText.bodyStrong),
                  const SizedBox(height: 8),
                  Wrap(spacing: 6, runSpacing: 6, children: [
                    for (final x in entries[i].value)
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                        decoration: BoxDecoration(color: p.surfaceHigh, borderRadius: BorderRadius.circular(10)),
                        child: Text('${formatKg(x.weightKg)} kg × ${x.reps ?? '-'}', style: AppText.label.copyWith(fontSize: 13)),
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
