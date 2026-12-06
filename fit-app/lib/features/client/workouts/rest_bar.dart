import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/common.dart';
import '../data/client_logic.dart';
import 'workout_controller.dart';

/// Rest countdown pinned above the Finish button. Vibrates lightly when time is up.
class RestBar extends ConsumerStatefulWidget {
  const RestBar({super.key});
  @override
  ConsumerState<RestBar> createState() => _RestBarState();
}

class _RestBarState extends ConsumerState<RestBar> {
  Timer? _tick;
  bool _alerted = false;
  DateTime? _alertedFor;

  @override
  void initState() {
    super.initState();
    _tick = Timer.periodic(const Duration(milliseconds: 250), (_) {
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    _tick?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final rest = ref.watch(restTimerProvider);
    if (rest == null) return const SizedBox.shrink();
    final p = context.palette;

    if (_alertedFor != rest.endsAt) {
      _alertedFor = rest.endsAt;
      _alerted = false;
    }
    final left = rest.endsAt.difference(DateTime.now());
    final over = left.isNegative || left == Duration.zero;
    if (over && !_alerted) {
      _alerted = true;
      Haptics.heavy();
    }
    final progress = over
        ? 1.0
        : 1 -
            (left.inMilliseconds / (rest.totalSeconds * 1000)).clamp(0.0, 1.0);
    final color = over ? p.good : p.action;

    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.fromLTRB(14, 10, 6, 10),
      decoration: BoxDecoration(
        color: p.surface,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: color, width: 1.5),
      ),
      child: Row(
        children: [
          SizedBox(
            width: 40,
            height: 40,
            child: Stack(alignment: Alignment.center, children: [
              CircularProgressIndicator(
                  value: progress,
                  strokeWidth: 4,
                  color: color,
                  backgroundColor: p.line),
              Icon(over ? Icons.check_rounded : Icons.timer_outlined,
                  size: 18, color: color),
            ]),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Semantics(
              liveRegion: over,
              child: Text(
                over
                    ? 'Rest over. Go!'
                    : 'Rest  ${formatDuration(left + const Duration(milliseconds: 900))}',
                style: AppText.subtitle.copyWith(color: over ? p.good : p.text),
              ),
            ),
          ),
          if (!over)
            TextButton(
                onPressed: () => ref.read(restTimerProvider.notifier).add(30),
                child: const Text('+30s')),
          TextButton(
            onPressed: () => ref.read(restTimerProvider.notifier).stop(),
            style:
                TextButton.styleFrom(foregroundColor: over ? p.good : p.muted),
            child: Text(over ? 'Dismiss' : 'Skip'),
          ),
        ],
      ),
    );
  }
}
