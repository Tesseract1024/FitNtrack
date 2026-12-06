import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/common.dart';
import '../../auth/home_location.dart';
import '../../auth/session_controller.dart';
import '../data/client_logic.dart';
import 'workout_controller.dart';

/// The one celebratory moment: a coral ring that pops in, then the numbers.
class WorkoutCompleteScreen extends ConsumerWidget {
  const WorkoutCompleteScreen({super.key, this.summary});
  final FinishSummary? summary;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = context.palette;
    final s = summary;
    final calm = reduceMotion(context);

    return Scaffold(
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            children: [
              const Spacer(),
              TweenAnimationBuilder<double>(
                tween: Tween(begin: calm ? 1 : 0, end: 1),
                duration: const Duration(milliseconds: 700),
                curve: Curves.elasticOut,
                builder: (_, v, child) =>
                    Transform.scale(scale: v.clamp(0.0, 1.2), child: child),
                child: Container(
                  width: 128,
                  height: 128,
                  decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: p.celebrate.withValues(alpha: 0.14),
                      border: Border.all(color: p.celebrate, width: 6)),
                  child:
                      Icon(Icons.check_rounded, size: 72, color: p.celebrate),
                ),
              ),
              const SizedBox(height: 28),
              Text('Workout complete',
                  style: AppText.display, textAlign: TextAlign.center),
              if (s != null) ...[
                const SizedBox(height: 6),
                Text(s.title,
                    style: AppText.body.copyWith(color: p.muted),
                    textAlign: TextAlign.center),
                const SizedBox(height: 28),
                Row(children: [
                  Expanded(
                      child: _Stat(
                          label: 'Time',
                          value: formatDuration(
                              Duration(seconds: s.durationSec)))),
                  const SizedBox(width: 10),
                  Expanded(child: _Stat(label: 'Sets', value: '${s.sets}')),
                  const SizedBox(width: 10),
                  Expanded(
                      child: _Stat(
                          label: 'Volume', value: '${s.volumeKg.round()} kg')),
                ]),
                if (s.queued) ...[
                  const SizedBox(height: 16),
                  const NoticeBar(
                      text:
                          'Saved on this phone. It will upload when you are back online.'),
                ],
              ],
              const Spacer(),
              SizedBox(
                width: double.infinity,
                child: FilledButton(
                  onPressed: () =>
                      context.go(homeLocation(ref.read(sessionProvider))),
                  child: const Text('Back to Today'),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _Stat extends StatelessWidget {
  const _Stat({required this.label, required this.value});
  final String label, value;

  @override
  Widget build(BuildContext context) {
    return AppCard(
      padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 8),
      child: Column(children: [
        FittedBox(child: Text(value, style: AppText.numberSmall)),
        const SizedBox(height: 4),
        Text(label,
            style: AppText.caption.copyWith(color: context.palette.muted)),
      ]),
    );
  }
}

// ignore: unused_element
const _keep = AppColors.ink;
