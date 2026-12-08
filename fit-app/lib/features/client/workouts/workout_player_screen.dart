import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/common.dart';
import '../../auth/home_location.dart';
import '../../auth/session_controller.dart';
import '../data/client_logic.dart';
import '../data/client_providers.dart';
import '../models/client_models.dart';
import '../progress/pain_reports.dart';
import 'rest_bar.dart';
import 'set_row_tile.dart';
import 'workout_controller.dart';

class WorkoutPlayerScreen extends ConsumerWidget {
  const WorkoutPlayerScreen({super.key, this.initialToday});
  final TodayData? initialToday;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final ws = ref.watch(workoutControllerProvider);

    ref.listen<String?>(workoutControllerProvider.select((s) => s?.message),
        (_, msg) {
      if (msg == null) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));
      ref.read(workoutControllerProvider.notifier).clearMessage();
    });

    if (ws == null) {
      if (initialToday != null && initialToday!.programDay != null) {
        WidgetsBinding.instance.addPostFrameCallback((_) {
          ref.read(workoutControllerProvider.notifier).load(initialToday!);
        });
        return const Scaffold(body: _PlayerSkeleton());
      }
      final today = ref.watch(todayProvider);
      return Scaffold(
        appBar: AppBar(),
        body: today.when(
          loading: () => const _PlayerSkeleton(),
          error: (e, _) =>
              ErrorView(error: e, onRetry: () => ref.invalidate(todayProvider)),
          data: (c) {
            if (c.value.programDay == null || c.value.isRestDay) {
              return const Center(
                  child: Padding(
                      padding: EdgeInsets.all(24),
                      child: Text('There is no workout planned for today.')));
            }
            WidgetsBinding.instance.addPostFrameCallback((_) {
              ref.read(workoutControllerProvider.notifier).load(c.value);
            });
            return const _PlayerSkeleton();
          },
        ),
      );
    }
    return _Player(state: ws);
  }
}

class _PlayerSkeleton extends StatelessWidget {
  const _PlayerSkeleton();
  @override
  Widget build(BuildContext context) => ListView(
        padding: const EdgeInsets.all(16),
        children: const [
          SkeletonBox(height: 56),
          SizedBox(height: 12),
          SkeletonBox(height: 60),
          SizedBox(height: 8),
          SkeletonBox(height: 60),
          SizedBox(height: 8),
          SkeletonBox(height: 60),
        ],
      );
}

class _Player extends ConsumerStatefulWidget {
  const _Player({required this.state});
  final WorkoutState state;

  @override
  ConsumerState<_Player> createState() => _PlayerState();
}

class _PlayerState extends ConsumerState<_Player> {
  Timer? _timer;
  int _elapsedSec = 0;
  bool _paused = false;

  @override
  void initState() {
    super.initState();
    _timer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted && !_paused) {
        setState(() => _elapsedSec++);
      }
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  Future<void> _finish(BuildContext context, WidgetRef ref) async {
    final state = widget.state;
    final ctl = ref.read(workoutControllerProvider.notifier);
    final defaultMinutes = _elapsedSec >= 60 ? (_elapsedSec / 60).round() : 5;
    final choice = await showModalBottomSheet<_FinishChoice>(
      context: context,
      isScrollControlled: true,
      builder: (_) => _FinishSheet(
        sets: state.doneCount,
        total: state.rows.length,
        defaultMinutes: defaultMinutes,
      ),
    );
    if (choice == null) return;
    final summary = await ctl.finish(
      rating: choice.rating,
      notes: choice.notes,
      durationSec: choice.minutes * 60,
    );
    if (summary != null && context.mounted) {
      Haptics.success();
      ref.read(restTimerProvider.notifier).stop();
      await showDialog<void>(
        context: context,
        builder: (ctx) => AlertDialog(
          content: const Text('Workout saved successfully.'),
          actions: [
            TextButton(
                onPressed: () => Navigator.pop(ctx), child: const Text('Ok')),
          ],
        ),
      );
      if (context.mounted) {
        context.go('/client/workout-complete', extra: summary);
      }
    }
  }

  Future<void> _skip(BuildContext context, WidgetRef ref) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Skip this workout?'),
        content: const Text(
            'It will be marked as skipped for today. Your coach will see that.'),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: const Text('Keep training')),
          TextButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: const Text('Skip workout')),
        ],
      ),
    );
    if (ok != true) return;
    final done =
        await ref.read(workoutControllerProvider.notifier).skipWorkout();
    if (done && context.mounted) {
      ref.read(restTimerProvider.notifier).stop();
      context.go(homeLocation(ref.read(sessionProvider)));
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final state = widget.state;
    final ctl = ref.read(workoutControllerProvider.notifier);
    final day = state.day;

    final byExercise = <String, List<int>>{};
    for (var i = 0; i < state.rows.length; i++) {
      byExercise.putIfAbsent(state.rows[i].exerciseId, () => []).add(i);
    }

    return PopScope(
      canPop: state.finishing,
      onPopInvokedWithResult: (didPop, _) async {
        if (didPop) return;
        final navigator = Navigator.of(context);
        final ok = await showDialog<bool>(
              context: context,
              builder: (d) => AlertDialog(
                title: const Text('Leave active workout?'),
                content: const Text(
                    'Your logged sets are saved, and you can resume anytime.'),
                actions: [
                  TextButton(
                      onPressed: () => Navigator.of(d).pop(false),
                      child: const Text('Cancel')),
                  FilledButton(
                      onPressed: () => Navigator.of(d).pop(true),
                      child: const Text('Leave workout')),
                ],
              ),
            ) ??
            false;
        if (ok && mounted) {
          navigator.pop();
        }
      },
      child: Scaffold(
      appBar: AppBar(
        titleSpacing: 0,
        title: Text(day.name,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: AppText.subtitle),
        actions: [
          Container(
            margin: const EdgeInsets.symmetric(vertical: 8),
            padding: const EdgeInsets.only(left: 10, right: 2),
            decoration: BoxDecoration(
              color: p.surfaceHigh,
              borderRadius: BorderRadius.circular(20),
              border: Border.all(color: p.line),
            ),
            child: Row(mainAxisSize: MainAxisSize.min, children: [
              Icon(Icons.timer_outlined, size: 16, color: p.action),
              const SizedBox(width: 5),
              Text(
                formatDuration(Duration(seconds: _elapsedSec)),
                style: AppText.caption.copyWith(
                  color: p.text,
                  fontWeight: FontWeight.w700,
                  fontFeatures: const [FontFeature.tabularFigures()],
                ),
              ),
              IconButton(
                visualDensity: VisualDensity.compact,
                padding: EdgeInsets.zero,
                constraints: const BoxConstraints(minWidth: 32, minHeight: 32),
                tooltip: _paused ? 'Resume timer' : 'Pause timer',
                icon: Icon(
                    _paused ? Icons.play_arrow_rounded : Icons.pause_rounded,
                    size: 18,
                    color: p.action),
                onPressed: () => setState(() => _paused = !_paused),
              ),
            ]),
          ),
          IconButton(
            tooltip: 'Report discomfort',
            icon: const Icon(Icons.healing_outlined),
            onPressed: () =>
                showPainReportSheet(context, sessionId: state.sessionRef),
          ),
          PopupMenuButton<String>(
            tooltip: 'More',
            onSelected: (v) {
              if (v == 'skip') _skip(context, ref);
            },
            itemBuilder: (_) => const [
              PopupMenuItem(value: 'skip', child: Text('Skip this workout'))
            ],
          ),
        ],
      ),
      body: Column(
        children: [
          if (state.queued)
            const Padding(
              padding: EdgeInsets.fromLTRB(16, 0, 16, 8),
              child: NoticeBar(
                  text:
                      'Saved on this phone. It will sync when you are back online.'),
            ),
          Expanded(
            child: ListView(
              padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
              children: [
                if (day.notes != null && day.notes!.trim().isNotEmpty) ...[
                  Text(day.notes!,
                      style: AppText.body.copyWith(color: p.muted)),
                  const SizedBox(height: 12),
                ],
                for (final ex in day.exercises) ...[
                  _ExerciseHeader(ex: ex),
                  const SizedBox(height: 8),
                  for (final i in byExercise[ex.exerciseId] ?? const <int>[])
                    SetRowTile(
                      key: ValueKey(
                          '${ex.exerciseId}#${state.rows[i].setNumber}'),
                      row: state.rows[i],
                      exerciseName: ex.exercise.name,
                      previousText: _previousText(
                          state.today, ex.exerciseId, state.rows[i].setNumber),
                      onWeight: (v) => ctl.setWeight(i, v),
                      onReps: (v) => ctl.setReps(i, v),
                      onRpe: (v) => ctl.setRpe(i, v),
                      onToggleWarmup: () => ctl.toggleWarmup(i),
                      onToggle: () {
                        final rest = ctl.toggleDone(i);
                        if (rest != null) {
                          Haptics.light();
                          ref.read(restTimerProvider.notifier).start(rest);
                        } else {
                          Haptics.tap();
                        }
                      },
                    ),
                  Row(children: [
                    TextButton.icon(
                      onPressed: () => ctl.addSet(ex.exerciseId),
                      icon: const Icon(Icons.add_rounded, size: 18),
                      label: const Text('Add set'),
                    ),
                    if ((byExercise[ex.exerciseId]?.length ?? 0) > 1)
                      TextButton.icon(
                        onPressed: () => ctl.removeLastSet(ex.exerciseId),
                        icon: const Icon(Icons.remove_rounded, size: 18),
                        label: const Text('Remove set'),
                      ),
                  ]),
                  const SizedBox(height: 14),
                ],
              ],
            ),
          ),
          SafeArea(
            top: false,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
              child: Column(mainAxisSize: MainAxisSize.min, children: [
                const RestBar(),
                SizedBox(
                  width: double.infinity,
                  child: FilledButton(
                    onPressed: state.finishing || state.doneCount == 0
                        ? null
                        : () => _finish(context, ref),
                    child: state.finishing
                        ? const SizedBox(
                            width: 22,
                            height: 22,
                            child: CircularProgressIndicator(strokeWidth: 2.5))
                        : Text(state.doneCount == 0
                            ? 'Complete a set to finish'
                            : 'Complete Workout · ${state.doneCount}/${state.rows.length} sets'),
                  ),
                ),
              ]),
            ),
          ),
        ],
      ),
    ),
    );
  }

  String? _previousText(TodayData t, String exerciseId, int setNumber) {
    final prev = t.previous[exerciseId];
    if (prev == null || prev.sets.isEmpty) return null;
    final s = prev.sets.where((e) => e.setNumber == setNumber).firstOrNull ??
        prev.sets.last;
    if (s.weightKg == null && s.reps == null) return null;
    final w = s.weightKg == null ? '' : '${formatKg(s.weightKg)} kg';
    final r = s.reps == null ? '' : '${s.reps} reps';
    return [w, r].where((e) => e.isNotEmpty).join(' × ');
  }
}

class _ExerciseHeader extends StatelessWidget {
  const _ExerciseHeader({required this.ex});
  final DayExercise ex;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final bits = <String>[
      '${ex.targetSets} × ${ex.targetReps}',
      if (ex.targetWeightKg != null) '${formatKg(ex.targetWeightKg)} kg',
      if (ex.targetRpe != null) 'RPE ${formatKg(ex.targetRpe)}',
      if (ex.restSeconds != null) 'rest ${ex.restSeconds}s',
      if (ex.tempo != null && ex.tempo!.isNotEmpty) 'tempo ${ex.tempo}',
    ];
    return InkWell(
      borderRadius: BorderRadius.circular(12),
      onTap: () =>
          context.push('/client/exercise/${ex.exerciseId}', extra: ex.exercise),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 4),
        child: Row(
          children: [
            ExerciseThumb(
                url: ex.exercise.thumbnailUrl,
                heroTag: 'ex-${ex.exerciseId}',
                showPlay: ex.exercise.demoUrl != null),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    if (ex.supersetGroup != null &&
                        ex.supersetGroup!.isNotEmpty)
                      Text('Superset ${ex.supersetGroup}',
                          style: AppText.caption.copyWith(
                              color: p.celebrate, fontWeight: FontWeight.w700)),
                    Text(ex.exercise.name, style: AppText.subtitle),
                    const SizedBox(height: 2),
                    Text(bits.join('  ·  '),
                        style: AppText.caption.copyWith(color: p.muted)),
                    if (ex.notes != null && ex.notes!.trim().isNotEmpty)
                      Padding(
                        padding: const EdgeInsets.only(top: 2),
                        child: Text(ex.notes!,
                            style: AppText.caption.copyWith(color: p.text)),
                      ),
                  ]),
            ),
            Icon(Icons.chevron_right_rounded, color: p.muted),
          ],
        ),
      ),
    );
  }
}

class _Elapsed extends StatefulWidget {
  const _Elapsed({required this.startedAt});
  final DateTime startedAt;
  @override
  State<_Elapsed> createState() => _ElapsedState();
}

class _ElapsedState extends State<_Elapsed> {
  Timer? _t;
  @override
  void initState() {
    super.initState();
    _t = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    _t?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final d = DateTime.now().difference(widget.startedAt);
    return Text(formatDuration(d.isNegative ? Duration.zero : d),
        style: AppText.caption.copyWith(
            color: context.palette.muted,
            fontFeatures: const [FontFeature.tabularFigures()]));
  }
}

class _FinishChoice {
  const _FinishChoice(this.minutes, this.rating, this.notes);
  final int minutes;
  final int rating;
  final String? notes;
}

class _FinishSheet extends StatefulWidget {
  const _FinishSheet(
      {required this.sets, required this.total, required this.defaultMinutes});
  final int sets, total, defaultMinutes;
  @override
  State<_FinishSheet> createState() => _FinishSheetState();
}

class _FinishSheetState extends State<_FinishSheet> {
  late int _minutes = widget.defaultMinutes;
  bool _editingTime = false;
  late final _timeCtrl =
      TextEditingController(text: '${widget.defaultMinutes}');
  double _rating = 3;
  final _notes = TextEditingController();

  @override
  void dispose() {
    _timeCtrl.dispose();
    _notes.dispose();
    super.dispose();
  }

  static const _levels = [
    (1, '😌', 'Breeze', 'Light recovery pace — easy and controlled.'),
    (2, '🙂', 'Smooth', 'Clean reps with plenty left in the tank.'),
    (3, '😤', 'Solid', 'Right in the sweet spot — focused work.'),
    (4, '🥵', 'Tough', 'Heavy effort — pushed past comfort!'),
    (5, '🔥', 'All out', 'Max effort — left it all on the floor!'),
  ];

  Color _fireColor(int level, AppPalette p) => switch (level) {
        1 => p.good,
        2 => p.good,
        3 => p.dueText,
        4 => p.celebrate,
        _ => p.bad,
      };

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final level = _rating.round().clamp(1, 5);
    final current = _levels[level - 1];
    final levelLabel = current.$3;
    final activeColor = _fireColor(level, p);
    return SafeArea(
      child: Padding(
        padding: EdgeInsets.fromLTRB(
            16, 16, 16, MediaQuery.viewInsetsOf(context).bottom + 16),
        child: SingleChildScrollView(
          child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Workout Completed!', style: AppText.title),
                const SizedBox(height: 4),
                Text(
                    'Check your results here: ${widget.sets} of ${widget.total} sets logged.',
                    style: AppText.caption.copyWith(color: p.muted)),
                const SizedBox(height: 16),
                Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                  decoration: BoxDecoration(
                    color: p.surfaceHigh,
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: p.line),
                  ),
                  child: Row(children: [
                    Text('Workout Time:', style: AppText.bodyStrong),
                    const Spacer(),
                    if (_editingTime) ...[
                      SizedBox(
                        width: 68,
                        child: TextField(
                          controller: _timeCtrl,
                          keyboardType: TextInputType.number,
                          textAlign: TextAlign.center,
                          decoration: const InputDecoration(
                              isDense: true,
                              contentPadding: EdgeInsets.symmetric(
                                  vertical: 6, horizontal: 6)),
                          onChanged: (v) {
                            final parsed = int.tryParse(v);
                            if (parsed != null &&
                                parsed >= 1 &&
                                parsed <= 600) {
                              setState(() => _minutes = parsed);
                            }
                          },
                        ),
                      ),
                      const SizedBox(width: 6),
                      Text('min', style: AppText.caption),
                      IconButton(
                        icon: const Icon(Icons.check_rounded, size: 18),
                        onPressed: () => setState(() => _editingTime = false),
                      ),
                    ] else ...[
                      Container(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 12, vertical: 6),
                        decoration: BoxDecoration(
                          color: p.surface,
                          borderRadius: BorderRadius.circular(20),
                          border: Border.all(color: p.line),
                        ),
                        child: Text('$_minutes m', style: AppText.bodyStrong),
                      ),
                      IconButton(
                        tooltip: 'Edit workout time',
                        icon: const Icon(Icons.edit_outlined, size: 18),
                        onPressed: () => setState(() => _editingTime = true),
                      ),
                    ],
                  ]),
                ),
                const SizedBox(height: 14),
                Container(
                  padding: const EdgeInsets.fromLTRB(14, 12, 14, 10),
                  decoration: BoxDecoration(
                    color: p.surfaceHigh,
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: p.line),
                  ),
                  child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(children: [
                          Expanded(
                              child: Text('How hard was this workout?',
                                  style: AppText.bodyStrong)),
                          Container(
                            padding: const EdgeInsets.symmetric(
                                horizontal: 10, vertical: 4),
                            decoration: BoxDecoration(
                              color: activeColor.withValues(alpha: 0.12),
                              borderRadius: BorderRadius.circular(20),
                            ),
                            child: Text(
                              '${current.$2} $level/5 · $levelLabel',
                              style: AppText.caption.copyWith(
                                  fontWeight: FontWeight.w700,
                                  color: activeColor),
                            ),
                          ),
                        ]),
                        const SizedBox(height: 12),
                        Row(children: [
                          for (final entry in _levels) ...[
                            if (entry.$1 > 1) const SizedBox(width: 6),
                            Expanded(
                              child: InkWell(
                                borderRadius: BorderRadius.circular(14),
                                onTap: () {
                                  Haptics.tap();
                                  setState(() => _rating = entry.$1.toDouble());
                                },
                                child: AnimatedContainer(
                                  duration: const Duration(milliseconds: 160),
                                  height: 68,
                                  decoration: BoxDecoration(
                                    color: entry.$1 == level
                                        ? activeColor.withValues(alpha: 0.14)
                                        : p.surface,
                                    borderRadius: BorderRadius.circular(14),
                                    border: Border.all(
                                      color: entry.$1 == level
                                          ? activeColor
                                          : p.line,
                                      width: entry.$1 == level ? 1.5 : 1,
                                    ),
                                  ),
                                  child: Column(
                                      mainAxisAlignment:
                                          MainAxisAlignment.center,
                                      children: [
                                        Text(entry.$2,
                                            style:
                                                const TextStyle(fontSize: 22)),
                                        const SizedBox(height: 4),
                                        Text(
                                          entry.$3,
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: AppText.caption.copyWith(
                                            fontSize: 10.5,
                                            fontWeight: FontWeight.w700,
                                            color: entry.$1 == level
                                                ? activeColor
                                                : p.muted,
                                          ),
                                        ),
                                      ]),
                                ),
                              ),
                            ),
                          ],
                        ]),
                        const SizedBox(height: 10),
                        ClipRRect(
                          borderRadius: BorderRadius.circular(4),
                          child: Container(
                            height: 6,
                            color: p.line,
                            alignment: Alignment.centerLeft,
                            child: FractionallySizedBox(
                              widthFactor: level / 5,
                              child: Container(
                                decoration: BoxDecoration(
                                  gradient: LinearGradient(
                                      colors: [p.good, p.due, p.bad]),
                                ),
                              ),
                            ),
                          ),
                        ),
                        const SizedBox(height: 8),
                        Text(current.$4,
                            style: AppText.caption
                                .copyWith(color: p.muted, fontSize: 12)),
                      ]),
                ),
                const SizedBox(height: 14),
                Text('Other:', style: AppText.label),
                const SizedBox(height: 6),
                TextField(
                  controller: _notes,
                  maxLines: 3,
                  textCapitalization: TextCapitalization.sentences,
                  decoration: const InputDecoration(
                    hintText: 'Add note for your coach…',
                  ),
                ),
                const SizedBox(height: 16),
                SizedBox(
                  width: double.infinity,
                  child: FilledButton(
                    onPressed: () => Navigator.pop(
                        context, _FinishChoice(_minutes, level, _notes.text)),
                    child: const Text('Finish workout'),
                  ),
                ),
                const SizedBox(height: 8),
                SizedBox(
                  width: double.infinity,
                  child: OutlinedButton(
                    onPressed: () => Navigator.pop(context),
                    child: const Text('Cancel, go back'),
                  ),
                ),
              ]),
        ),
      ),
    );
  }
}

// ignore: unused_element
const _keep = AppColors.ink;
