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

class _WaterCardState extends ConsumerState<WaterCard>
    with TickerProviderStateMixin {
  // Gentle, slow wave on the water surface. Stopped when the OS asks for less motion.
  late final AnimationController _wave = AnimationController(
      vsync: this, duration: const Duration(milliseconds: 2800));
  // Interactive splash/slosh + spring bounce when tapping the glass or +/- buttons.
  late final AnimationController _splash = AnimationController(
      vsync: this, duration: const Duration(milliseconds: 700));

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
    _splash.dispose();
    super.dispose();
  }

  void _triggerSplash() {
    if (!reduceMotion(context)) {
      _splash.forward(from: 0);
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final s = ref.watch(waterProvider);
    final ctl = ref.read(waterProvider.notifier);

    // A small celebration the moment the goal is reached (not on every rebuild).
    ref.listen<WaterState>(waterProvider, (prev, next) {
      if (prev != null &&
          prev.loaded &&
          next.loaded &&
          prev.day == next.day &&
          !prev.reached &&
          next.reached) {
        Haptics.success();
      }
    });

    return AppCard(
      padding: const EdgeInsets.fromLTRB(14, 12, 14, 14),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          IconTile(icon: Icons.water_drop_rounded, color: p.water, size: 32),
          const SizedBox(width: 10),
          Expanded(
              child: Text('Water',
                  style: AppText.bodyStrong.copyWith(fontSize: 15))),
          _GoalChip(goal: s.goal, onTap: () => _pickGoal(context, s.goal)),
        ]),
        const SizedBox(height: 10),
        if (s.loading && !s.loaded)
          const _Skeleton()
        else if (!s.loaded)
          _LoadError(
              message: s.error ?? "Couldn't load today's water.",
              onRetry: ctl.reload)
        else ...[
          LayoutBuilder(builder: (context, c) {
            // Scales from small phones (~280 dp content) to tablets.
            final glassW =
                c.maxWidth < 300 ? 60.0 : (c.maxWidth > 480 ? 84.0 : 70.0);
            final pct = (s.progress * 100).round().clamp(0, 100);
            return Row(
                crossAxisAlignment: CrossAxisAlignment.center,
                children: [
                  _InteractiveWaterGlass(
                    width: glassW,
                    state: s,
                    pct: pct,
                    wave: _wave,
                    splash: _splash,
                    onTap: () {
                      _triggerSplash();
                      if (s.canAdd) {
                        Haptics.light();
                        ctl.add();
                      } else {
                        Haptics.tap();
                      }
                    },
                  ),
                  const SizedBox(width: 14),
                  Expanded(child: _Readout(state: s)),
                ]);
          }),
          const SizedBox(height: 12),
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
                        _triggerSplash();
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
                        _triggerSplash();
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
                      Expanded(
                          child: Text(s.error!,
                              style: AppText.caption
                                  .copyWith(color: p.bad, fontSize: 14))),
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
        child: Row(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.baseline,
            textBaseline: TextBaseline.alphabetic,
            children: [
              AnimatedSwitcher(
                duration: reduceMotion(context)
                    ? Duration.zero
                    : const Duration(milliseconds: 220),
                transitionBuilder: (child, a) => FadeTransition(
                  opacity: a,
                  child: SlideTransition(
                    position:
                        Tween(begin: const Offset(0, 0.25), end: Offset.zero)
                            .animate(a),
                    child: child,
                  ),
                ),
                child: Text(
                  formatLiters(s.liters),
                  key: ValueKey(s.liters),
                  style: AppText.number.copyWith(color: p.text, fontSize: 34),
                ),
              ),
              const SizedBox(width: 3),
              Text('L',
                  style: AppText.numberSmall
                      .copyWith(color: p.water, fontSize: 18)),
            ]),
      ),
      const SizedBox(height: 2),
      Text('of ${formatLiters(s.goal)} L today',
          style: AppText.caption.copyWith(color: p.muted, fontSize: 12.5)),
      const SizedBox(height: 8),
      // One segment per half litre of the goal.
      Row(children: [
        for (var i = 0; i < segments; i++) ...[
          if (i > 0) const SizedBox(width: 3),
          Expanded(
            child: AnimatedContainer(
              duration: reduceMotion(context)
                  ? Duration.zero
                  : Duration(milliseconds: 180 + i * 12),
              height: 6,
              decoration: BoxDecoration(
                color:
                    i < filled ? (s.reached ? p.good : p.water) : p.surfaceHigh,
                borderRadius: BorderRadius.circular(3),
              ),
            ),
          ),
        ],
      ]),
      const SizedBox(height: 8),
      AnimatedSwitcher(
        duration: const Duration(milliseconds: 200),
        child: s.reached
            ? Row(key: const ValueKey('done'), children: [
                Icon(Icons.check_circle_rounded, size: 18, color: p.good),
                const SizedBox(width: 6),
                Flexible(
                  child: Text(
                    s.liters > s.goal
                        ? 'Goal reached, ${formatLiters(s.liters - s.goal)} L extra'
                        : 'Goal reached. Nice work.',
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
    final shape = RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppRadius.control));
    final text = Text(label,
        style:
            AppText.label.copyWith(fontSize: 14, fontWeight: FontWeight.w700));
    final child = Row(
        mainAxisAlignment: MainAxisAlignment.center,
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 18),
          const SizedBox(width: 5),
          Flexible(child: FittedBox(fit: BoxFit.scaleDown, child: text)),
        ]);
    return Semantics(
      button: true,
      label: semantics,
      excludeSemantics: true,
      child: SizedBox(
        height: 42,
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
                  side: BorderSide(
                      color: onPressed == null
                          ? p.line
                          : p.water.withValues(alpha: 0.55),
                      width: 1.5),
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
                Text('Goal ${formatLiters(goal)} L',
                    style: AppText.label.copyWith(fontSize: 13)),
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
        child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Daily water goal', style: AppText.title),
              const SizedBox(height: 4),
              Text(
                  'Your coach can tell you what suits you. You can change it any time.',
                  style:
                      AppText.caption.copyWith(color: p.muted, fontSize: 14)),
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
            child:
                Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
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
      Expanded(
          child: Text(message, style: AppText.body.copyWith(fontSize: 15))),
      const SizedBox(width: 8),
      OutlinedButton(onPressed: onRetry, child: const Text('Retry')),
    ]);
  }
}

/// Interactive 3D-style water glass: tap to add 0.5 L with a spring bounce,
/// splash slosh, rising bubbles, and live percentage pill.
class _InteractiveWaterGlass extends StatelessWidget {
  const _InteractiveWaterGlass({
    required this.width,
    required this.state,
    required this.pct,
    required this.wave,
    required this.splash,
    required this.onTap,
  });

  final double width;
  final WaterState state;
  final int pct;
  final Animation<double> wave;
  final Animation<double> splash;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final isDark = p.brightness == Brightness.dark;
    final accent = state.reached ? p.good : p.water;

    return Semantics(
      button: true,
      label:
          'Water today ${formatLiters(state.liters)} litres of ${formatLiters(state.goal)} litres. Tap glass to add 0.5 litres',
      excludeSemantics: true,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          GestureDetector(
            onTap: onTap,
            behavior: HitTestBehavior.opaque,
            child: AnimatedBuilder(
              animation: splash,
              builder: (_, child) {
                final t = splash.value;
                // Quick springy pop on tap: peaks around t=0.25 then settles.
                final pulse = t > 0 && t < 1
                    ? math.sin(t * math.pi) * (1 - t * 0.4) * 0.055
                    : 0.0;
                return Transform.scale(
                  scale: 1.0 + pulse,
                  child: child,
                );
              },
              child: TweenAnimationBuilder<double>(
                tween: Tween(end: state.progress.clamp(0.0, 1.0)),
                duration: reduceMotion(context)
                    ? Duration.zero
                    : const Duration(milliseconds: 680),
                curve: Curves.easeOutCubic,
                builder: (_, level, __) => SizedBox(
                  width: width,
                  height: width * 1.40,
                  child: CustomPaint(
                    painter: _GlassPainter(
                      level: level,
                      wave: wave,
                      splash: splash,
                      water: p.water,
                      waterSoft: p.waterSoft,
                      outline: isDark
                          ? p.muted.withValues(alpha: 0.45)
                          : const Color(0xFFC5D5E6),
                      isDark: isDark,
                      reached: state.reached,
                      good: p.good,
                    ),
                  ),
                ),
              ),
            ),
          ),
          const SizedBox(height: 6),
          AnimatedContainer(
            duration: const Duration(milliseconds: 220),
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
            decoration: BoxDecoration(
              color: accent.withValues(alpha: isDark ? 0.20 : 0.11),
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: accent.withValues(alpha: 0.24)),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (state.reached) ...[
                  Icon(Icons.check_rounded, size: 12, color: p.good),
                  const SizedBox(width: 3),
                ] else if (state.canAdd) ...[
                  Icon(Icons.touch_app_rounded, size: 12, color: accent),
                  const SizedBox(width: 3),
                ],
                Text(
                  '$pct%',
                  style: AppText.caption.copyWith(
                    color: accent,
                    fontWeight: FontWeight.w700,
                    fontSize: 11.5,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// A dimensional 3D drinking glass with elliptical rim, frosted glass body,
/// layered aqua gradient waves, glossy meniscus, rising bubbles, and tick marks.
class _GlassPainter extends CustomPainter {
  _GlassPainter({
    required this.level,
    required this.wave,
    required this.splash,
    required this.water,
    required this.waterSoft,
    required this.outline,
    required this.isDark,
    required this.reached,
    required this.good,
  }) : super(repaint: Listenable.merge([wave, splash]));

  final double level;
  final Animation<double> wave;
  final Animation<double> splash;
  final Color water, waterSoft, outline, good;
  final bool isDark, reached;

  static const _bubbles = [
    (x: 0.26, r: 0.026, speed: 1.0, phase: 0.12),
    (x: 0.48, r: 0.036, speed: 0.78, phase: 0.45),
    (x: 0.68, r: 0.022, speed: 1.25, phase: 0.73),
    (x: 0.36, r: 0.020, speed: 1.38, phase: 0.88),
    (x: 0.58, r: 0.030, speed: 0.92, phase: 0.28),
    (x: 0.76, r: 0.024, speed: 1.12, phase: 0.60),
  ];

  Path _glassPath(Size s, double rimRy) {
    final inset = s.width * 0.12;
    final r = s.width * 0.16;
    final topY = rimRy;
    final botY = s.height - 4; // leave space for soft ambient shadow
    return Path()
      ..moveTo(0, topY)
      ..arcToPoint(Offset(s.width, topY),
          radius: Radius.elliptical(s.width / 2, rimRy), clockwise: false)
      ..lineTo(s.width - inset, botY - r)
      ..quadraticBezierTo(s.width - inset - 1, botY, s.width - inset - r, botY)
      ..lineTo(inset + r, botY)
      ..quadraticBezierTo(inset + 1, botY, inset, botY - r)
      ..close();
  }

  @override
  void paint(Canvas canvas, Size size) {
    final rimRy = size.width * 0.082;
    final body = _glassPath(size, rimRy);
    final botY = size.height - 4;
    final inset = size.width * 0.12;

    // 1. Soft ambient shadow beneath the glass base.
    final shadowColor = level > 0
        ? (reached ? good : water).withValues(alpha: isDark ? 0.24 : 0.18)
        : Colors.black.withValues(alpha: isDark ? 0.28 : 0.08);
    canvas.drawOval(
      Rect.fromCenter(
          center: Offset(size.width / 2, size.height - 3),
          width: size.width * 0.66,
          height: 8),
      Paint()
        ..color = shadowColor
        ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 5),
    );

    // 2. Frosted translucent glass interior.
    canvas.drawPath(
      body,
      Paint()
        ..shader = LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: isDark
              ? [const Color(0xFF1F2D40), const Color(0xFF162130)]
              : [const Color(0xFFF6FAFF), const Color(0xFFE9F2FA)],
        ).createShader(Rect.fromLTWH(0, 0, size.width, botY)),
    );

    canvas.save();
    canvas.clipPath(body);

    // 3. Liquid layers inside the glass.
    if (level > 0) {
      final topArea = rimRy * 1.4;
      final usableH = botY - topArea;
      final top = botY - usableH * level;
      final splashT = splash.value;
      final splashBoost = splashT > 0 && splashT < 1
          ? math.sin(splashT * 4 * math.pi).abs() * (1 - splashT) * 4.5
          : 0.0;
      final baseAmp = level >= 0.995 ? 0.6 : math.max(2.2, size.height * 0.021);
      final amp = baseAmp + splashBoost;
      final phase = wave.value * 2 * math.pi;

      final crestColor = reached
          ? const Color(0xFF6EE7B7)
          : (isDark ? const Color(0xFFBAE6FD) : const Color(0xFF7DD3FC));
      final midColor = reached ? const Color(0xFF34D399) : waterSoft;
      final deepColor = reached ? good : water;

      Path surface(double shift, double ampScale) {
        final path = Path()..moveTo(0, top);
        for (double x = 0; x <= size.width; x += 2) {
          final y = top +
              math.sin((x / size.width) * 2 * math.pi + phase + shift) *
                  amp *
                  ampScale;
          path.lineTo(x, y);
        }
        return path
          ..lineTo(size.width, botY + 2)
          ..lineTo(0, botY + 2)
          ..close();
      }

      // Back wave for depth.
      canvas.drawPath(surface(math.pi * 0.85, 0.78),
          Paint()..color = midColor.withValues(alpha: 0.45));

      // Front wave with luminous 3-stop aqua gradient.
      canvas.drawPath(
        surface(0, 1.0),
        Paint()
          ..shader = LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            colors: [crestColor, midColor, deepColor],
            stops: const [0.0, 0.32, 1.0],
          ).createShader(
              Rect.fromLTWH(0, top - amp, size.width, botY - top + amp + 2)),
      );

      // Glossy meniscus highlight along the front wave crest.
      final meniscus = Path();
      for (double x = 0; x <= size.width; x += 2) {
        final y = top + math.sin((x / size.width) * 2 * math.pi + phase) * amp;
        if (x == 0) {
          meniscus.moveTo(x, y);
        } else {
          meniscus.lineTo(x, y);
        }
      }
      canvas.drawPath(
        meniscus,
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = 2.0
          ..color = Colors.white.withValues(alpha: 0.65),
      );

      // Rising micro-bubbles inside the water.
      final waterHeight = (botY - top).clamp(0.0, botY);
      if (waterHeight > 14) {
        final bubblePaint = Paint()
          ..color = Colors.white.withValues(alpha: 0.36);
        for (final b in _bubbles) {
          final progress = (wave.value * b.speed + b.phase) % 1.0;
          final by = botY - 6 - progress * (waterHeight - 10);
          if (by > top + 4) {
            final wobble = math.sin(progress * 4 * math.pi + b.phase * 6) * 2.2;
            final bx = size.width * b.x + wobble;
            canvas.drawCircle(Offset(bx, by), size.width * b.r, bubblePaint);
          }
        }
      }
    }

    // 4. Subtle measurement tick marks on the right inner wall (25%, 50%, 75%).
    final tickPaint = Paint()
      ..strokeWidth = 1.3
      ..strokeCap = StrokeCap.round
      ..color = (isDark ? Colors.white : const Color(0xFF334155))
          .withValues(alpha: 0.22);
    for (final frac in const [0.25, 0.50, 0.75]) {
      final ty = botY - (botY - rimRy * 1.4) * frac;
      final rightX = size.width - inset * frac - 4;
      final tickLen = frac == 0.50 ? 9.0 : 5.5;
      canvas.drawLine(
          Offset(rightX - tickLen, ty), Offset(rightX, ty), tickPaint);
    }

    // 5. Curved specular glass highlights (left primary + right secondary).
    final leftShine = Path()
      ..moveTo(size.width * 0.13, rimRy * 1.9)
      ..lineTo(size.width * 0.21, botY * 0.84)
      ..lineTo(size.width * 0.27, botY * 0.84)
      ..lineTo(size.width * 0.19, rimRy * 1.9)
      ..close();
    canvas.drawPath(
      leftShine,
      Paint()
        ..shader = LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [
            Colors.white.withValues(alpha: 0.52),
            Colors.white.withValues(alpha: 0.08)
          ],
        ).createShader(Rect.fromLTWH(0, 0, size.width, botY)),
    );

    final rightShine = Path()
      ..moveTo(size.width * 0.84, rimRy * 2.2)
      ..lineTo(size.width * 0.79, botY * 0.78)
      ..lineTo(size.width * 0.82, botY * 0.78)
      ..lineTo(size.width * 0.87, rimRy * 2.2)
      ..close();
    canvas.drawPath(
        rightShine, Paint()..color = Colors.white.withValues(alpha: 0.24));

    // Thick glass floor refraction band at the bottom.
    canvas.drawRect(
      Rect.fromLTWH(0, botY - 5, size.width, 6),
      Paint()..color = Colors.white.withValues(alpha: isDark ? 0.12 : 0.35),
    );

    canvas.restore();

    // 6. 3D Top rim ellipse (back + front lip) and outer glass outline.
    final rimColor = reached ? good : outline;
    canvas.drawOval(
      Rect.fromLTWH(0, 0, size.width, rimRy * 2),
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2.0
        ..color = rimColor.withValues(alpha: 0.85),
    );
    canvas.drawPath(
      body,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2.2
        ..strokeJoin = StrokeJoin.round
        ..color = rimColor,
    );
  }

  @override
  bool shouldRepaint(covariant _GlassPainter old) =>
      old.level != level ||
      old.water != water ||
      old.waterSoft != waterSoft ||
      old.outline != outline ||
      old.isDark != isDark ||
      old.reached != reached;
}
