import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_colors.dart'; // context.palette
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/common.dart';
import 'water_controller.dart';

/// Home-screen water tracker: a glass that fills toward the daily goal, the
/// litres in large type, and two big buttons that add or remove 0.5 L.
class WaterCard extends ConsumerStatefulWidget {
  const WaterCard({super.key});

  @override
  ConsumerState<WaterCard> createState() => _WaterCardState();
}

class _WaterCardState extends ConsumerState<WaterCard> with SingleTickerProviderStateMixin {
  // Gentle, slow wave on the water surface. Stopped when the OS asks for less motion.
  late final AnimationController _wave = AnimationController(vsync: this, duration: const Duration(milliseconds: 2600));

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (reduceMotion(context)) {
      _wave.stop();
    } else if (!_wave.isAnimating) {
      _wave.repeat();
    }
  }

  @override
  void dispose() {
    _wave.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final s = ref.watch(waterProvider);
    final ctl = ref.read(waterProvider.notifier);

    // A small celebration the moment the goal is reached (not on every rebuild).
    ref.listen<WaterState>(waterProvider, (prev, next) {
      if (prev != null && prev.loaded && next.loaded && prev.day == next.day && !prev.reached && next.reached) {
        Haptics.success();
      }
    });

    return AppCard(
      padding: const EdgeInsets.fromLTRB(18, 16, 18, 18),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          IconTile(icon: Icons.water_drop_rounded, color: p.water, size: 44),
          const SizedBox(width: 14),
          Expanded(child: Text('Water', style: AppText.bodyStrong.copyWith(fontSize: 16.5))),
          _GoalChip(goal: s.goal, onTap: () => _pickGoal(context, s.goal)),
        ]),
        const SizedBox(height: 14),
        if (s.loading && !s.loaded)
          const _Skeleton()
        else if (!s.loaded)
          _LoadError(message: s.error ?? "Couldn't load today's water.", onRetry: ctl.reload)
        else ...[
          LayoutBuilder(builder: (context, c) {
            // Scales from small phones (~280 dp content) to tablets.
            final glassW = c.maxWidth < 300 ? 68.0 : (c.maxWidth > 480 ? 104.0 : 86.0);
            return Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
              Semantics(
                label: 'Water today ${formatLiters(s.liters)} litres of ${formatLiters(s.goal)} litres',
                excludeSemantics: true,
                child: TweenAnimationBuilder<double>(
                  tween: Tween(end: s.progress),
                  duration: reduceMotion(context) ? Duration.zero : const Duration(milliseconds: 650),
                  curve: Curves.easeOutCubic,
                  builder: (_, level, __) => SizedBox(
                    width: glassW,
                    height: glassW * 1.38,
                    child: CustomPaint(
                      painter: _GlassPainter(
                        level: level,
                        wave: _wave,
                        water: p.water,
                        waterSoft: p.waterSoft,
                        outline: p.brightness == Brightness.dark ? p.muted.withValues(alpha: 0.55) : p.line,
                        glass: p.brightness == Brightness.dark ? p.surfaceHigh : p.bg,
                        reached: s.reached,
                        good: p.good,
                      ),
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 18),
              Expanded(child: _Readout(state: s)),
            ]);
          }),
          const SizedBox(height: 16),
          Row(children: [
            Expanded(
              child: _StepButton(
                label: '0.5 L',
                icon: Icons.remove_rounded,
                semantics: 'Remove half a litre',
                filled: false,
                onPressed: s.canRemove
                    ? () {
                        Haptics.light();
                        ctl.remove();
                      }
                    : null,
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: _StepButton(
                label: '0.5 L',
                icon: Icons.add_rounded,
                semantics: 'Add half a litre',
                filled: true,
                onPressed: s.canAdd
                    ? () {
                        Haptics.light();
                        ctl.add();
                      }
                    : null,
              ),
            ),
          ]),
          AnimatedSize(
            duration: const Duration(milliseconds: 200),
            child: s.error == null
                ? const SizedBox(width: double.infinity)
                : Padding(
                    padding: const EdgeInsets.only(top: 12),
                    child: Row(children: [
                      Icon(Icons.error_outline_rounded, size: 18, color: p.bad),
                      const SizedBox(width: 8),
                      Expanded(child: Text(s.error!, style: AppText.caption.copyWith(color: p.bad, fontSize: 14))),
                      IconButton(
                        tooltip: 'Dismiss',
                        visualDensity: VisualDensity.compact,
                        icon: const Icon(Icons.close_rounded, size: 18),
                        onPressed: ctl.dismissError,
                      ),
                    ]),
                  ),
          ),
        ],
      ]),
    );
  }

  Future<void> _pickGoal(BuildContext context, double current) async {
    final picked = await showModalBottomSheet<double>(
      context: context,
      showDragHandle: true,
      builder: (ctx) => _GoalSheet(current: current),
    );
    if (picked != null && picked != current) {
      Haptics.tap();
      await ref.read(waterProvider.notifier).setGoal(picked);
    }
  }
}

/// Big number, goal, a row of half-litre segments and what is left.
class _Readout extends StatelessWidget {
  const _Readout({required this.state});
  final WaterState state;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final s = state;
    final segments = (s.goal / kWaterStep).round().clamp(1, 12);
    final filled = (s.liters / kWaterStep).floor();

    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      FittedBox(
        fit: BoxFit.scaleDown,
        alignment: Alignment.centerLeft,
        child: Row(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.baseline, textBaseline: TextBaseline.alphabetic, children: [
          AnimatedSwitcher(
            duration: reduceMotion(context) ? Duration.zero : const Duration(milliseconds: 220),
            transitionBuilder: (child, a) => FadeTransition(
              opacity: a,
              child: SlideTransition(
                position: Tween(begin: const Offset(0, 0.25), end: Offset.zero).animate(a),
                child: child,
              ),
            ),
            child: Text(
              formatLiters(s.liters),
              key: ValueKey(s.liters),
              style: AppText.number.copyWith(color: p.water, fontSize: 52),
            ),
          ),
          const SizedBox(width: 4),
          Text('L', style: AppText.numberSmall.copyWith(color: p.water, fontSize: 24)),
        ]),
      ),
      const SizedBox(height: 2),
      Text('of ${formatLiters(s.goal)} L today', style: AppText.caption.copyWith(color: p.muted, fontSize: 14)),
      const SizedBox(height: 10),
      // One segment per half litre of the goal.
      Row(children: [
        for (var i = 0; i < segments; i++) ...[
          if (i > 0) const SizedBox(width: 3),
          Expanded(
            child: AnimatedContainer(
              duration: reduceMotion(context) ? Duration.zero : Duration(milliseconds: 180 + i * 12),
              height: 8,
              decoration: BoxDecoration(
                color: i < filled ? (s.reached ? p.good : p.water) : p.surfaceHigh,
                borderRadius: BorderRadius.circular(4),
              ),
            ),
          ),
        ],
      ]),
      const SizedBox(height: 10),
      AnimatedSwitcher(
        duration: const Duration(milliseconds: 200),
        child: s.reached
            ? Row(key: const ValueKey('done'), children: [
                Icon(Icons.check_circle_rounded, size: 18, color: p.good),
                const SizedBox(width: 6),
                Flexible(
                  child: Text(
                    s.liters > s.goal ? 'Goal reached, ${formatLiters(s.liters - s.goal)} L extra' : 'Goal reached. Nice work.',
                    style: AppText.label.copyWith(color: p.good),
                  ),
                ),
              ])
            : Text(
                '${formatLiters(s.remaining)} L to go',
                key: const ValueKey('left'),
                style: AppText.label.copyWith(color: p.text),
              ),
      ),
    ]);
  }
}

class _StepButton extends StatelessWidget {
  const _StepButton({
    required this.label,
    required this.icon,
    required this.semantics,
    required this.filled,
    required this.onPressed,
  });
  final String label, semantics;
  final IconData icon;
  final bool filled;
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final shape = RoundedRectangleBorder(borderRadius: BorderRadius.circular(14));
    final text = Text(label, style: AppText.label.copyWith(fontSize: 17));
    final child = Row(mainAxisAlignment: MainAxisAlignment.center, mainAxisSize: MainAxisSize.min, children: [
      Icon(icon, size: 22),
      const SizedBox(width: 6),
      Flexible(child: FittedBox(fit: BoxFit.scaleDown, child: text)),
    ]);
    return Semantics(
      button: true,
      label: semantics,
      excludeSemantics: true,
      child: SizedBox(
        height: 56,
        child: filled
            ? FilledButton(
                onPressed: onPressed,
                style: FilledButton.styleFrom(
                  backgroundColor: p.water,
                  foregroundColor: onColor(p.water),
                  disabledBackgroundColor: p.surfaceHigh,
                  shape: shape,
                  padding: const EdgeInsets.symmetric(horizontal: 12),
                ),
                child: child,
              )
            : OutlinedButton(
                onPressed: onPressed,
                style: OutlinedButton.styleFrom(
                  foregroundColor: p.water,
                  side: BorderSide(color: onPressed == null ? p.line : p.water.withValues(alpha: 0.55), width: 1.5),
                  shape: shape,
                  padding: const EdgeInsets.symmetric(horizontal: 12),
                ),
                child: child,
              ),
      ),
    );
  }
}

class _GoalChip extends StatelessWidget {
  const _GoalChip({required this.goal, required this.onTap});
  final double goal;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Semantics(
      button: true,
      label: 'Daily goal ${formatLiters(goal)} litres. Change goal',
      excludeSemantics: true,
      child: Material(
        color: p.surfaceHigh,
        borderRadius: BorderRadius.circular(20),
        child: InkWell(
          borderRadius: BorderRadius.circular(20),
          onTap: onTap,
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 40),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                Text('Goal ${formatLiters(goal)} L', style: AppText.label.copyWith(fontSize: 13)),
                const SizedBox(width: 4),
                Icon(Icons.edit_rounded, size: 14, color: p.muted),
              ]),
            ),
          ),
        ),
      ),
    );
  }
}

class _GoalSheet extends StatelessWidget {
  const _GoalSheet({required this.current});
  final double current;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('Daily water goal', style: AppText.title),
          const SizedBox(height: 4),
          Text('Your coach can tell you what suits you. You can change it any time.',
              style: AppText.caption.copyWith(color: p.muted, fontSize: 14)),
          const SizedBox(height: 16),
          Wrap(spacing: 8, runSpacing: 8, children: [
            for (final g in kWaterGoals)
              ChoiceChip(
                label: Text('${formatLiters(g)} L'),
                selected: g == current,
                onSelected: (_) => Navigator.of(context).pop(g),
              ),
          ]),
        ]),
      ),
    );
  }
}

class _Skeleton extends StatelessWidget {
  const _Skeleton();
  @override
  Widget build(BuildContext context) => const Column(children: [
        Row(children: [
          SkeletonBox(width: 86, height: 118, radius: 16),
          SizedBox(width: 18),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              SkeletonBox(width: 96, height: 44),
              SizedBox(height: 10),
              SkeletonBox(height: 8),
              SizedBox(height: 10),
              SkeletonBox(width: 80, height: 14),
            ]),
          ),
        ]),
        SizedBox(height: 16),
        SkeletonBox(height: 56, radius: 14),
      ]);
}

class _LoadError extends StatelessWidget {
  const _LoadError({required this.message, required this.onRetry});
  final String message;
  final Future<void> Function() onRetry;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Row(children: [
      Icon(Icons.cloud_off_rounded, color: p.muted),
      const SizedBox(width: 12),
      Expanded(child: Text(message, style: AppText.body.copyWith(fontSize: 15))),
      const SizedBox(width: 8),
      OutlinedButton(onPressed: onRetry, child: const Text('Retry')),
    ]);
  }
}

/// A drinking glass (wider at the top) with water that fills to [level] (0..1).
class _GlassPainter extends CustomPainter {
  _GlassPainter({
    required this.level,
    required this.wave,
    required this.water,
    required this.waterSoft,
    required this.outline,
    required this.glass,
    required this.reached,
    required this.good,
  }) : super(repaint: wave);

  final double level;
  final Animation<double> wave;
  final Color water, waterSoft, outline, glass, good;
  final bool reached;

  Path _glassPath(Size s) {
    final inset = s.width * 0.10; // the bottom is narrower than the top
    final r = s.width * 0.16;
    return Path()
      ..moveTo(0, 0)
      ..lineTo(s.width, 0)
      ..lineTo(s.width - inset, s.height - r)
      ..quadraticBezierTo(s.width - inset - 1, s.height, s.width - inset - r, s.height)
      ..lineTo(inset + r, s.height)
      ..quadraticBezierTo(inset + 1, s.height, inset, s.height - r)
      ..close();
  }

  @override
  void paint(Canvas canvas, Size size) {
    final body = _glassPath(size);

    // Glass body.
    canvas.drawPath(body, Paint()..color = glass);

    canvas.save();
    canvas.clipPath(body);

    if (level > 0) {
      final h = size.height;
      final top = h - h * level;
      final amp = level >= 0.999 ? 0.0 : math.max(2.0, size.height * 0.022);
      final phase = wave.value * 2 * math.pi;

      Path surface(double shift, double ampScale) {
        final path = Path()..moveTo(0, top);
        for (double x = 0; x <= size.width; x += 2) {
          final y = top + math.sin((x / size.width) * 2 * math.pi + phase + shift) * amp * ampScale;
          path.lineTo(x, y);
        }
        return path
          ..lineTo(size.width, h)
          ..lineTo(0, h)
          ..close();
      }

      // Back wave (lighter) then front wave, for a little depth.
      canvas.drawPath(surface(math.pi * 0.8, 0.8), Paint()..color = waterSoft.withValues(alpha: 0.55));
      canvas.drawPath(
        surface(0, 1),
        Paint()
          ..shader = LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            colors: [waterSoft, water],
          ).createShader(Rect.fromLTWH(0, top, size.width, h - top)),
      );
    }

    // Shine on the glass.
    canvas.drawRRect(
      RRect.fromRectAndRadius(
        Rect.fromLTWH(size.width * 0.16, size.height * 0.08, size.width * 0.07, size.height * 0.55),
        const Radius.circular(4),
      ),
      Paint()..color = Colors.white.withValues(alpha: 0.28),
    );
    canvas.restore();

    // Outline: green once the goal is reached.
    canvas.drawPath(
      body,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2.5
        ..strokeJoin = StrokeJoin.round
        ..color = reached ? good : outline,
    );
  }

  @override
  bool shouldRepaint(covariant _GlassPainter old) =>
      old.level != level ||
      old.water != water ||
      old.waterSoft != waterSoft ||
      old.outline != outline ||
      old.glass != glass ||
      old.reached != reached;
}

