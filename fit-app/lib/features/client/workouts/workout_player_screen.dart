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
import 'rest_bar.dart';
import 'set_row_tile.dart';
import 'workout_controller.dart';

class WorkoutPlayerScreen extends ConsumerWidget {
  const WorkoutPlayerScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final ws = ref.watch(workoutControllerProvider);

    ref.listen<String?>(workoutControllerProvider.select((s) => s?.message), (_, msg) {
      if (msg == null) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));
      ref.read(workoutControllerProvider.notifier).clearMessage();
    });

    if (ws == null) {
      final today = ref.watch(todayProvider);
      return Scaffold(
        appBar: AppBar(),
        body: today.when(
          loading: () => const _PlayerSkeleton(),
          error: (e, _) => ErrorView(error: e, onRetry: () => ref.invalidate(todayProvider)),
          data: (c) {
            if (c.value.programDay == null || c.value.isRestDay) {
              return const Center(child: Padding(padding: EdgeInsets.all(24), child: Text('There is no workout planned for today.')));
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

class _Player extends ConsumerWidget {
  const _Player({required this.state});
  final WorkoutState state;

  Future<void> _finish(BuildContext context, WidgetRef ref) async {
    final ctl = ref.read(workoutControllerProvider.notifier);
    final choice = await showModalBottomSheet<_FinishChoice>(
      context: context,
      isScrollControlled: true,
      builder: (_) => _FinishSheet(sets: state.doneCount, total: state.rows.length),
    );
    if (choice == null) return;
    final summary = await ctl.finish(rating: choice.rating);
    if (summary != null && context.mounted) {
      Haptics.success();
      ref.read(restTimerProvider.notifier).stop();
      context.go('/client/workout-complete', extra: summary);
    }
  }

  Future<void> _skip(BuildContext context, WidgetRef ref) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Skip this workout?'),
        content: const Text('It will be marked as skipped for today. Your coach will see that.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Keep training')),
          TextButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Skip workout')),
        ],
      ),
    );
    if (ok != true) return;
    final done = await ref.read(workoutControllerProvider.notifier).skipWorkout();
    if (done && context.mounted) {
      ref.read(restTimerProvider.notifier).stop();
      context.go(homeLocation(ref.read(sessionProvider)));
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = context.palette;
    final ctl = ref.read(workoutControllerProvider.notifier);
    final day = state.day;

    final byExercise = <String, List<int>>{};
    for (var i = 0; i < state.rows.length; i++) {
      byExercise.putIfAbsent(state.rows[i].exerciseId, () => []).add(i);
    }

    return Scaffold(
      appBar: AppBar(
        titleSpacing: 0,
        title: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(day.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: AppText.subtitle),
          _Elapsed(startedAt: state.startedAt),
        ]),
        actions: [
          PopupMenuButton<String>(
            tooltip: 'More',
            onSelected: (v) {
              if (v == 'skip') _skip(context, ref);
            },
            itemBuilder: (_) => const [PopupMenuItem(value: 'skip', child: Text('Skip this workout'))],
          ),
        ],
      ),
      body: Column(
        children: [
          if (state.queued)
            const Padding(
              padding: EdgeInsets.fromLTRB(16, 0, 16, 8),
              child: NoticeBar(text: 'Saved on this phone. It will sync when you are back online.'),
            ),
          Expanded(
            child: ListView(
              padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
              children: [
                if (day.notes != null && day.notes!.trim().isNotEmpty) ...[
                  Text(day.notes!, style: AppText.body.copyWith(color: p.muted)),
                  const SizedBox(height: 12),
                ],
                for (final ex in day.exercises) ...[
                  _ExerciseHeader(ex: ex),
                  const SizedBox(height: 8),
                  for (final i in byExercise[ex.exerciseId] ?? const <int>[])
                    SetRowTile(
                      key: ValueKey('${ex.exerciseId}#${state.rows[i].setNumber}'),
                      row: state.rows[i],
                      exerciseName: ex.exercise.name,
                      previousText: _previousText(state.today, ex.exerciseId, state.rows[i].setNumber),
                      onWeight: (v) => ctl.setWeight(i, v),
                      onReps: (v) => ctl.setReps(i, v),
                      onRpe: (v) => ctl.setRpe(i, v),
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
                  const SizedBox(height: 18),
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
                    onPressed: state.finishing || state.doneCount == 0 ? null : () => _finish(context, ref),
                    child: state.finishing
                        ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.5))
                        : Text(state.doneCount == 0
                            ? 'Complete a set to finish'
                            : 'Finish workout · ${state.doneCount}/${state.rows.length} sets'),
                  ),
                ),
              ]),
            ),
          ),
        ],
      ),
    );
  }

  String? _previousText(TodayData t, String exerciseId, int setNumber) {
    final prev = t.previous[exerciseId];
    if (prev == null || prev.sets.isEmpty) return null;
    final s = prev.sets.where((e) => e.setNumber == setNumber).firstOrNull ?? prev.sets.last;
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
      onTap: () => context.push('/client/exercise/${ex.exerciseId}', extra: ex.exercise),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 4),
        child: Row(
          children: [
            ExerciseThumb(url: ex.exercise.thumbnailUrl, heroTag: 'ex-${ex.exerciseId}', showPlay: ex.exercise.demoUrl != null),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                if (ex.supersetGroup != null && ex.supersetGroup!.isNotEmpty)
                  Text('Superset ${ex.supersetGroup}', style: AppText.caption.copyWith(color: p.celebrate, fontWeight: FontWeight.w700)),
                Text(ex.exercise.name, style: AppText.subtitle),
                const SizedBox(height: 2),
                Text(bits.join('  ·  '), style: AppText.caption.copyWith(color: p.muted)),
                if (ex.notes != null && ex.notes!.trim().isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(top: 2),
                    child: Text(ex.notes!, style: AppText.caption.copyWith(color: p.text)),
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
        style: AppText.caption.copyWith(color: context.palette.muted, fontFeatures: const [FontFeature.tabularFigures()]));
  }
}

class _FinishChoice {
  const _FinishChoice(this.rating);
  final int? rating;
}

class _FinishSheet extends StatefulWidget {
  const _FinishSheet({required this.sets, required this.total});
  final int sets, total;
  @override
  State<_FinishSheet> createState() => _FinishSheetState();
}

class _FinishSheetState extends State<_FinishSheet> {
  int? _rating;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('Finish workout?', style: AppText.title),
          const SizedBox(height: 4),
          Text('${widget.sets} of ${widget.total} sets logged.', style: AppText.body.copyWith(color: p.muted)),
          const SizedBox(height: 16),
          Text('How did it feel?', style: AppText.label),
          const SizedBox(height: 8),
          Row(children: [
            for (var i = 1; i <= 5; i++)
              IconButton(
                tooltip: '$i out of 5',
                iconSize: 36,
                constraints: const BoxConstraints(minWidth: 52, minHeight: 52),
                icon: Icon(i <= (_rating ?? 0) ? Icons.star_rounded : Icons.star_outline_rounded,
                    color: i <= (_rating ?? 0) ? p.celebrate : p.muted),
                onPressed: () {
                  Haptics.tap();
                  setState(() => _rating = i);
                },
              ),
          ]),
          const SizedBox(height: 16),
          SizedBox(width: double.infinity, child: FilledButton(onPressed: () => Navigator.pop(context, _FinishChoice(_rating)), child: const Text('Finish workout'))),
          const SizedBox(height: 8),
          SizedBox(width: double.infinity, child: OutlinedButton(onPressed: () => Navigator.pop(context), child: const Text('Not yet'))),
        ]),
      ),
    );
  }
}

// ignore: unused_element
const _keep = AppColors.ink;
