import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/common.dart';

/// Animated streak ring: fills toward a 7-day goal, coral (used sparingly).
class StreakRing extends StatelessWidget {
  const StreakRing({super.key, required this.days, this.size = 72});
  final int days;
  final double size;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final target = math.min(days / 7, 1.0);
    return Semantics(
      label: days == 1 ? '1 day streak' : '$days day streak',
      excludeSemantics: true,
      child: TweenAnimationBuilder<double>(
        tween: Tween(begin: reduceMotion(context) ? target : 0, end: target),
        duration: const Duration(milliseconds: 900),
        curve: Curves.easeOutCubic,
        builder: (_, v, __) => SizedBox(
          width: size,
          height: size,
          child: CustomPaint(
            painter:
                _RingPainter(progress: v, track: p.line, color: p.celebrate),
            child: Center(
              child: Column(mainAxisSize: MainAxisSize.min, children: [
                Text('$days',
                    style: AppText.numberSmall
                        .copyWith(fontSize: size * 0.36, height: 1)),
                Text(days == 1 ? 'day' : 'days',
                    style: AppText.caption
                        .copyWith(color: p.muted, fontSize: 11, height: 1.1)),
              ]),
            ),
          ),
        ),
      ),
    );
  }
}

class _RingPainter extends CustomPainter {
  _RingPainter(
      {required this.progress, required this.track, required this.color});
  final double progress;
  final Color track, color;

  @override
  void paint(Canvas canvas, Size size) {
    const stroke = 7.0;
    final rect = Rect.fromLTWH(
        stroke / 2, stroke / 2, size.width - stroke, size.height - stroke);
    final base = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = stroke
      ..strokeCap = StrokeCap.round;
    canvas.drawArc(rect, 0, math.pi * 2, false, base..color = track);
    if (progress > 0) {
      canvas.drawArc(rect, -math.pi / 2, math.pi * 2 * progress, false,
          base..color = color);
    }
  }

  @override
  bool shouldRepaint(covariant _RingPainter old) =>
      old.progress != progress || old.color != color || old.track != track;
}

// ignore: unused_element
const _keep = AppColors.ink;
