import 'package:flutter/material.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import 'progress_models.dart';

/// Simple line chart drawn by hand: no chart package, nothing to license.
class WeightChart extends StatelessWidget {
  const WeightChart(
      {super.key, required this.points, this.goal, this.height = 180});
  final List<WeightPoint> points;
  final double? goal;
  final double height;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Semantics(
      label: points.isEmpty
          ? 'No weight data yet'
          : 'Weight chart, latest ${points.last.kg.toStringAsFixed(1)} kilograms',
      child: SizedBox(
        height: height,
        width: double.infinity,
        child: CustomPaint(
            painter: _Painter(
                points, goal, p, AppText.caption.copyWith(color: p.muted))),
      ),
    );
  }
}

class _Painter extends CustomPainter {
  _Painter(this.points, this.goal, this.p, this.label);
  final List<WeightPoint> points;
  final double? goal;
  final AppPalette p;
  final TextStyle label;

  void _text(Canvas c, String s, Offset o, {bool right = false}) {
    final tp = TextPainter(
        text: TextSpan(text: s, style: label), textDirection: TextDirection.ltr)
      ..layout();
    c.drawString(tp, right ? Offset(o.dx - tp.width, o.dy) : o);
  }

  @override
  void paint(Canvas canvas, Size size) {
    if (points.isEmpty) return;
    const left = 40.0, bottom = 20.0, top = 8.0, right = 8.0;
    final w = size.width - left - right, h = size.height - top - bottom;
    var lo = points.map((e) => e.kg).reduce((a, b) => a < b ? a : b);
    var hi = points.map((e) => e.kg).reduce((a, b) => a > b ? a : b);
    if (goal != null) {
      lo = lo < goal! ? lo : goal!;
      hi = hi > goal! ? hi : goal!;
    }
    if (hi - lo < 1) {
      lo -= 0.5;
      hi += 0.5;
    }
    final pad = (hi - lo) * 0.1;
    lo -= pad;
    hi += pad;

    final t0 = points.first.date.millisecondsSinceEpoch.toDouble();
    final span = (points.last.date.millisecondsSinceEpoch -
            points.first.date.millisecondsSinceEpoch)
        .toDouble();
    double x(WeightPoint e) =>
        left +
        (span == 0 ? w / 2 : (e.date.millisecondsSinceEpoch - t0) / span * w);
    double y(double kg) => top + (hi - kg) / (hi - lo) * h;

    final grid = Paint()
      ..color = p.line
      ..strokeWidth = 1;
    for (var i = 0; i < 3; i++) {
      final v = lo + (hi - lo) * i / 2;
      canvas.drawLine(
          Offset(left, y(v)), Offset(size.width - right, y(v)), grid);
      _text(canvas, v.toStringAsFixed(0), Offset(left - 6, y(v) - 8),
          right: true);
    }
    if (goal != null) {
      final gp = Paint()
        ..color = p.good
        ..strokeWidth = 1.5;
      var dx = left;
      while (dx < size.width - right) {
        canvas.drawLine(Offset(dx, y(goal!)),
            Offset((dx + 6).clamp(0, size.width - right), y(goal!)), gp);
        dx += 12;
      }
    }
    final path = Path();
    for (var i = 0; i < points.length; i++) {
      final o = Offset(x(points[i]), y(points[i].kg));
      i == 0 ? path.moveTo(o.dx, o.dy) : path.lineTo(o.dx, o.dy);
    }
    canvas.drawPath(
      path,
      Paint()
        ..color = p.action
        ..style = PaintingStyle.stroke
        ..strokeWidth = 3
        ..strokeJoin = StrokeJoin.round
        ..strokeCap = StrokeCap.round,
    );
    final last = points.last;
    canvas.drawCircle(
        Offset(x(last), y(last.kg)), 5, Paint()..color = p.celebrate);
  }

  @override
  bool shouldRepaint(_Painter o) =>
      o.points != points || o.goal != goal || o.p != p;
}

extension on Canvas {
  void drawString(TextPainter tp, Offset o) => tp.paint(this, o);
}
