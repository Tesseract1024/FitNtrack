import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/common.dart';
import '../../auth/session_controller.dart';
import '../progress/log_sheets.dart';
import 'phone_steps.dart';
import 'steps_controller.dart';
import 'steps_ring.dart';

/// Home: today's steps in a ring. Tap for the full steps screen.
class StepsCard extends ConsumerStatefulWidget {
  const StepsCard({super.key});
  @override
  ConsumerState<StepsCard> createState() => _StepsCardState();
}

class _StepsCardState extends ConsumerState<StepsCard> {
  Timer? _poll;

  @override
  void initState() {
    super.initState();
    // While Home is on screen, follow the phone's count once a minute.
    _poll = Timer.periodic(const Duration(seconds: 60), (_) {
      if (mounted) ref.read(stepsProvider.notifier).refreshToday();
    });
  }

  @override
  void dispose() {
    _poll?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final s = ref.watch(stepsProvider);
    final steps = s.todaySteps;
    final pct = s.goal <= 0 ? 0 : (steps * 100 / s.goal).round();
    final reached = s.reachedOn(s.today);

    return AppCard(
      onTap: () => context.push('/client/steps'),
      padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          IconTile(
              icon: Icons.directions_walk_rounded, color: p.text, size: 32),
          const SizedBox(width: 10),
          Expanded(
              child: Text('Steps',
                  style: AppText.bodyStrong.copyWith(fontSize: 15))),
          Text('Goal ${groupThousands(s.goal)}',
              style: AppText.caption
                  .copyWith(color: p.muted, fontWeight: FontWeight.w600)),
          const SizedBox(width: 2),
          Icon(Icons.chevron_right_rounded, size: 18, color: p.muted),
        ]),
        const SizedBox(height: 12),
        if (!s.loaded && s.loading)
          const Row(children: [
            SkeletonBox(height: 90, width: 90, radius: 45),
            SizedBox(width: 16),
            Expanded(
                child: Column(children: [
              SkeletonBox(height: 14),
              SizedBox(height: 10),
              SkeletonBox(height: 14),
              SizedBox(height: 10),
              SkeletonBox(height: 14)
            ])),
          ])
        else
          Row(children: [
            Semantics(
              label:
                  '${groupThousands(steps)} steps of ${groupThousands(s.goal)}',
              excludeSemantics: true,
              child: StepsRing(
                progress: s.goal <= 0 ? 0 : steps / s.goal,
                size: 90,
                stroke: 9,
                color: reached ? p.good : p.action,
                child: Column(mainAxisSize: MainAxisSize.min, children: [
                  FittedBox(
                    fit: BoxFit.scaleDown,
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 12),
                      child: Text(groupThousands(steps),
                          style: AppText.numberSmall.copyWith(fontSize: 20)),
                    ),
                  ),
                  Text('steps',
                      style: AppText.caption
                          .copyWith(color: p.muted, fontSize: 11)),
                ]),
              ),
            ),
            const SizedBox(width: 16),
            Expanded(
              child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    _Stat(
                        label: 'Distance',
                        value:
                            'about ${kmForSteps(steps).toStringAsFixed(1)} km'),
                    const SizedBox(height: 6),
                    _Stat(
                      label: 'Goal',
                      value: reached ? 'Reached' : '$pct%',
                      color: reached ? p.good : null,
                    ),
                    const SizedBox(height: 8),
                    _WeekMini(state: s),
                  ]),
            ),
          ]),
        const SizedBox(height: 10),
        _SourceLine(state: s),
      ]),
    );
  }
}

class _Stat extends StatelessWidget {
  const _Stat({required this.label, required this.value, this.color});
  final String label, value;
  final Color? color;
  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Row(children: [
      Text(label,
          style: AppText.caption.copyWith(color: p.muted, fontSize: 13.5)),
      const Spacer(),
      Text(value, style: AppText.label.copyWith(color: color ?? p.text)),
    ]);
  }
}

/// Seven small bars, Monday to today, relative to the goal.
class _WeekMini extends StatelessWidget {
  const _WeekMini({required this.state});
  final StepsState state;
  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final today = state.today;
    final monday = today.subtract(Duration(days: today.weekday - 1));
    const letters = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
    return Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
      for (var i = 0; i < 7; i++)
        Builder(builder: (_) {
          final d = DateTime(monday.year, monday.month, monday.day + i);
          final future = d.isAfter(today);
          final v = future ? 0.0 : state.progressOn(d);
          return Column(mainAxisSize: MainAxisSize.min, children: [
            Container(
              width: 8,
              height: 30,
              alignment: Alignment.bottomCenter,
              decoration: BoxDecoration(
                  color: p.surfaceHigh, borderRadius: BorderRadius.circular(4)),
              child: FractionallySizedBox(
                heightFactor: v <= 0 ? 0 : v.clamp(0.12, 1.0).toDouble(),
                child: Container(
                  decoration: BoxDecoration(
                    color: state.reachedOn(d)
                        ? p.good
                        : p.good.withValues(alpha: 0.5),
                    borderRadius: BorderRadius.circular(4),
                  ),
                ),
              ),
            ),
            const SizedBox(height: 4),
            Text(letters[i],
                style: AppText.caption.copyWith(
                  fontSize: 10.5,
                  color: d == today ? p.text : p.muted,
                  fontWeight: d == today ? FontWeight.w800 : FontWeight.w500,
                )),
          ]);
        }),
    ]);
  }
}

/// One line saying where the count comes from, with the one action that helps.
class _SourceLine extends ConsumerWidget {
  const _SourceLine({required this.state});
  final StepsState state;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = context.palette;
    final s = state;
    final store = Theme.of(context).platform == TargetPlatform.iOS
        ? 'Apple Health'
        : 'Health Connect';

    if (s.viewOnly) {
      final name = ref.watch(
              sessionProvider.select((x) => x.impersonation?.clientName)) ??
          'the client';
      return _line(context, Icons.visibility_outlined,
          "Steps saved to $name's daily log.");
    }
    switch (s.phone) {
      case PhoneStepsStatus.ready:
        return _line(
            context, Icons.sync_rounded, 'Counting automatically from $store.');
      case PhoneStepsStatus.needsPermission:
      case PhoneStepsStatus.needsHealthConnect:
        return SizedBox(
          height: 38,
          child: FilledButton.tonalIcon(
            onPressed: s.connecting
                ? null
                : () => ref.read(stepsProvider.notifier).connect(),
            style: FilledButton.styleFrom(
              minimumSize: const Size(0, 38),
              backgroundColor: p.surfaceHigh,
              foregroundColor: p.text,
              side: BorderSide(color: p.line),
              textStyle: AppText.label
                  .copyWith(fontSize: 13, fontWeight: FontWeight.w600),
            ),
            icon: Icon(Icons.bolt_rounded, size: 17, color: p.action),
            label: Text(s.phone == PhoneStepsStatus.needsHealthConnect
                ? 'Install Health Connect to count steps'
                : 'Count my steps automatically'),
          ),
        );
      case PhoneStepsStatus.unsupported:
        return Row(children: [
          Expanded(
              child: _line(context, Icons.edit_outlined,
                  'Add your steps in today\'s log.')),
          TextButton(
              onPressed: () => showDailyLogSheet(context),
              child: const Text('Add')),
        ]);
    }
  }

  Widget _line(BuildContext context, IconData icon, String text) {
    final p = context.palette;
    return Row(children: [
      Icon(icon, size: 16, color: p.muted),
      const SizedBox(width: 6),
      Expanded(
          child: Text(text,
              style: AppText.caption.copyWith(color: p.muted, fontSize: 13))),
    ]);
  }
}
