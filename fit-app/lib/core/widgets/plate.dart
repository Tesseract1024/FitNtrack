import 'package:flutter/material.dart';

import '../theme/app_colors.dart';

enum PlateStatus { onTrack, due, attention, none }

extension PlateStatusColor on PlateStatus {
  Color color(AppPalette p) => switch (this) {
        PlateStatus.onTrack => p.good,
        PlateStatus.due => p.due,
        PlateStatus.attention => p.bad,
        PlateStatus.none => p.line,
      };
}

/// One vertical bar that encodes a status ("plate" motif from the website).
class StatusPlate extends StatelessWidget {
  const StatusPlate(
      {super.key, required this.status, this.height = 28, this.width = 6});
  final PlateStatus status;
  final double height, width;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: width,
      height: height,
      decoration: BoxDecoration(
        color: status.color(context.palette),
        borderRadius: BorderRadius.circular(width / 2.2),
      ),
    );
  }
}

/// Seven plates for a 7-day adherence read-out (oldest first).
class AdherencePlates extends StatelessWidget {
  const AdherencePlates({super.key, required this.days, this.height = 24});
  final List<PlateStatus> days;
  final double height;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: 'Last ${days.length} days: '
          '${days.where((d) => d == PlateStatus.onTrack).length} on track',
      excludeSemantics: true,
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          for (var i = 0; i < days.length; i++) ...[
            if (i > 0) const SizedBox(width: 3),
            StatusPlate(status: days[i], height: height, width: 5),
          ],
        ],
      ),
    );
  }
}

/// App logo: three plates on a bar, tallest to shortest.
class PlateLogo extends StatelessWidget {
  const PlateLogo({super.key, this.size = 56, this.onDark = false});
  final double size;
  final bool onDark;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final base = onDark || p.brightness == Brightness.dark
        ? AppColors.white
        : AppColors.ink;
    return SizedBox(
      width: size,
      height: size,
      child: CustomPaint(painter: _LogoPainter(base, p.action, p.celebrate)),
    );
  }
}

class _LogoPainter extends CustomPainter {
  _LogoPainter(this.a, this.b, this.c);
  final Color a, b, c;

  @override
  void paint(Canvas canvas, Size s) {
    final w = s.width * 0.22;
    final gap = s.width * 0.09;
    final total = w * 3 + gap * 2;
    var x = (s.width - total) / 2;
    final heights = [1.0, 0.74, 0.5];
    final colors = [a, b, c];
    for (var i = 0; i < 3; i++) {
      final h = s.height * heights[i];
      final r = RRect.fromRectAndRadius(
        Rect.fromLTWH(x, (s.height - h) / 2, w, h),
        Radius.circular(w * 0.38),
      );
      canvas.drawRRect(r, Paint()..color = colors[i]);
      x += w + gap;
    }
  }

  @override
  bool shouldRepaint(covariant _LogoPainter old) =>
      old.a != a || old.b != b || old.c != c;
}
