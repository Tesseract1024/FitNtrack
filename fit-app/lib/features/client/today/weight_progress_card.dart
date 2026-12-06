import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/common.dart';
import '../../auth/session_controller.dart';
import '../progress/log_sheets.dart';
import '../progress/progress_models.dart';
import '../progress/progress_providers.dart';
import '../progress/weight_chart.dart';

String _kg(double v) =>
    v == v.roundToDouble() ? v.toStringAsFixed(0) : v.toStringAsFixed(1);

/// Home: where the client's weight is heading, against their goal, in plain words.
class WeightProgressCard extends ConsumerWidget {
  const WeightProgressCard({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = context.palette;
    final trend = ref.watch(weightTrendProvider);
    final canLog = !ref.watch(sessionProvider.select((s) => s.isImpersonating));

    return AppCard(
      onTap: () => context.go('/client/progress'),
      padding: const EdgeInsets.fromLTRB(18, 16, 18, 18),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          IconTile(
              icon: Icons.monitor_weight_outlined, color: p.action, size: 44),
          const SizedBox(width: 14),
          Expanded(
              child: Text('Weight',
                  style: AppText.bodyStrong.copyWith(fontSize: 16.5))),
          if (canLog)
            TextButton.icon(
              onPressed: () => showDailyLogSheet(context),
              style: TextButton.styleFrom(
                  minimumSize: const Size(0, 38),
                  padding: const EdgeInsets.symmetric(horizontal: 10)),
              icon: const Icon(Icons.add_rounded, size: 18),
              label: const Text('Log'),
            ),
        ]),
        const SizedBox(height: 14),
        trend.when(
          loading: () => const Column(children: [
            SkeletonBox(height: 34, width: 140),
            SizedBox(height: 14),
            SkeletonBox(height: 140)
          ]),
          error: (e, _) => SizedBox(
              height: 180,
              child: ErrorView(
                  error: e,
                  onRetry: () => ref.invalidate(weightTrendProvider))),
          data: (w) => _Body(w: w),
        ),
      ]),
    );
  }
}

class _Body extends StatelessWidget {
  const _Body({required this.w});
  final WeightTrend w;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final latest = w.latest;
    if (latest == null) {
      return Text(
          'Log your weight to start your progress line. Once a week, same time of day, works best.',
          style: AppText.body.copyWith(color: p.muted, fontSize: 14.5));
    }

    final start = w.start ?? w.points.first.kg;
    final goal = w.goal;
    final change = latest - start;
    // Which way is "good": toward the goal; without a goal, losing is not assumed.
    final losing = goal != null ? goal < start : null;
    final toward = losing == null ? null : (losing ? -change : change);
    final good = toward != null && toward > 0.05;
    final badgeColor = toward == null ? p.muted : (good ? p.good : p.dueText);

    double? pct;
    if (goal != null && (start - goal).abs() > 0.01) {
      pct = ((start - latest) / (start - goal)).clamp(0.0, 1.0).toDouble();
    }

    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
        Text(_kg(latest), style: AppText.number.copyWith(fontSize: 40)),
        const SizedBox(width: 4),
        Padding(
            padding: const EdgeInsets.only(bottom: 5),
            child: Text('kg', style: AppText.body.copyWith(color: p.muted))),
        const Spacer(),
        if (change.abs() >= 0.05)
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
            decoration: BoxDecoration(
                color: badgeColor.withValues(alpha: 0.12),
                borderRadius: BorderRadius.circular(20)),
            child: Row(mainAxisSize: MainAxisSize.min, children: [
              Icon(
                  change < 0
                      ? Icons.south_east_rounded
                      : Icons.north_east_rounded,
                  size: 15,
                  color: badgeColor),
              const SizedBox(width: 4),
              Text(
                  '${change > 0 ? '+' : '−'}${_kg(change.abs())} kg since start',
                  style: AppText.caption.copyWith(
                      color: badgeColor, fontWeight: FontWeight.w700)),
            ]),
          ),
      ]),
      const SizedBox(height: 12),
      if (w.points.length >= 2)
        WeightChart(points: w.points, goal: goal, height: 150)
      else
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 8),
          child: Text('Log your weight on another day to see your trend line.',
              style: AppText.body.copyWith(color: p.muted, fontSize: 14.5)),
        ),
      if (goal != null && pct != null) ...[
        const SizedBox(height: 14),
        _GoalTrack(start: start, goal: goal, current: latest, pct: pct),
      ],
      const SizedBox(height: 12),
      Text(_message(goal: goal, latest: latest, toward: toward, pct: pct),
          style: AppText.bodyStrong
              .copyWith(fontSize: 14.5, color: good ? p.good : p.text)),
    ]);
  }

  String _message(
      {required double? goal,
      required double latest,
      required double? toward,
      required double? pct}) {
    if (goal == null)
      return 'Ask your coach to set a goal weight so you can see how close you are.';
    final left = (latest - goal).abs();
    if (pct != null && pct >= 1)
      return 'Goal reached. Brilliant work. Talk to your coach about what comes next.';
    if (toward != null && toward > 0.05) {
      return '${_kg(toward)} kg closer to your goal. ${_kg(left)} kg to go, keep showing up.';
    }
    if (toward != null && toward < -0.05) {
      return 'Small ups and downs are normal. Stay consistent and the trend will follow.';
    }
    return '${_kg(left)} kg to your goal. Every logged day helps you and your coach.';
  }
}

/// Start ---●--- Goal: how far along the client is.
class _GoalTrack extends StatelessWidget {
  const _GoalTrack(
      {required this.start,
      required this.goal,
      required this.current,
      required this.pct});
  final double start, goal, current, pct;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      LayoutBuilder(builder: (context, c) {
        final x = (c.maxWidth - 16) * pct;
        return SizedBox(
          height: 16,
          child: Stack(alignment: Alignment.centerLeft, children: [
            Container(
                height: 8,
                decoration: BoxDecoration(
                    color: p.surfaceHigh,
                    borderRadius: BorderRadius.circular(8))),
            TweenAnimationBuilder<double>(
              tween: Tween(begin: 0, end: pct),
              duration: reduceMotion(context)
                  ? Duration.zero
                  : const Duration(milliseconds: 800),
              curve: Curves.easeOutCubic,
              builder: (_, v, __) => FractionallySizedBox(
                widthFactor: v <= 0 ? 0.001 : v,
                child: Container(
                    height: 8,
                    decoration: BoxDecoration(
                        color: p.good, borderRadius: BorderRadius.circular(8))),
              ),
            ),
            Positioned(
              left: x,
              child: Container(
                width: 16,
                height: 16,
                decoration: BoxDecoration(
                  color: p.surface,
                  shape: BoxShape.circle,
                  border: Border.all(color: p.good, width: 3),
                ),
              ),
            ),
          ]),
        );
      }),
      const SizedBox(height: 6),
      Row(children: [
        Text('Start ${_kg(start)} kg',
            style: AppText.caption.copyWith(color: p.muted)),
        const Spacer(),
        Text('${(pct * 100).round()}% there',
            style: AppText.caption.copyWith(fontWeight: FontWeight.w700)),
        const Spacer(),
        Text('Goal ${_kg(goal)} kg',
            style: AppText.caption.copyWith(color: p.muted)),
      ]),
    ]);
  }
}
