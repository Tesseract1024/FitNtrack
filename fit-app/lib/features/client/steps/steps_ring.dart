import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/widgets/common.dart';

/// Progress ring for steps. Fills clockwise from the top; a second lap shows
/// as a brighter overlay so going past the goal is visible too.
class StepsRing extends StatelessWidget {
  const StepsRing({
    super.key,
    required this.progress,
    this.size = 120,
    this.stroke = 12,
    this.child,
    this.animate = true,
    this.color,
  });

  /// steps / goal, may be above 1.
  final double progress;
  final double size, stroke;
  final Widget? child;
  final bool animate;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final c = color ?? p.good;
    final target = progress.isNaN ? 0.0 : progress.clamp(0.0, 2.0).toDouble();
    Widget paint(double v) => SizedBox(
          width: size,
          height: size,
          child: CustomPaint(
            painter: _RingPainter(
              value: v,
              stroke: stroke,
              track: p.brightness == Brightness.dark
                  ? p.surfaceHigh
                  : p.surfaceHigh,
              color: c,
            ),
            child: child == null ? null : Center(child: child),
          ),
        );
    if (!animate || reduceMotion(context)) return paint(target);
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: target),
      duration: const Duration(milliseconds: 900),
      curve: Curves.easeOutCubic,
      builder: (_, v, __) => paint(v),
    );
  }
}

class _RingPainter extends CustomPainter {
  _RingPainter(
      {required this.value,
      required this.stroke,
      required this.track,
      required this.color});
  final double value, stroke;
  final Color track, color;

  @override
  void paint(Canvas canvas, Size size) {
    final rect = Rect.fromLTWH(
        stroke / 2, stroke / 2, size.width - stroke, size.height - stroke);
    final base = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = stroke
      ..strokeCap = StrokeCap.round;
    canvas.drawArc(rect, 0, math.pi * 2, false, base..color = track);
    if (value <= 0) return;
    final first = math.min(value, 1.0);
    canvas.drawArc(
      rect,
      -math.pi / 2,
      math.pi * 2 * first,
      false,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = stroke
        ..strokeCap = StrokeCap.round
        ..shader = SweepGradient(
          startAngle: 0,
          endAngle: math.pi * 2,
          transform: const GradientRotation(-math.pi / 2),
          colors: [color.withValues(alpha: 0.75), color],
        ).createShader(rect),
    );
    if (value > 1) {
      canvas.drawArc(
        rect,
        -math.pi / 2,
        math.pi * 2 * math.min(value - 1, 1.0),
        false,
        base..color = Color.lerp(color, Colors.white, 0.35)!,
      );
    }
  }

  @override
  bool shouldRepaint(covariant _RingPainter old) =>
      old.value != value ||
      old.color != color ||
      old.track != track ||
      old.stroke != stroke;
}
