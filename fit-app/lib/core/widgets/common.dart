import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../api/api_exception.dart';
import '../theme/app_colors.dart';
import '../theme/app_theme.dart';

/// True when the user asked the OS to reduce motion.
bool reduceMotion(BuildContext context) =>
    MediaQuery.of(context).disableAnimations;

class Haptics {
  const Haptics._();
  static void tap() => HapticFeedback.selectionClick();
  static void light() => HapticFeedback.lightImpact();
  static void success() => HapticFeedback.mediumImpact();
  static void heavy() => HapticFeedback.heavyImpact();
}

/// Pulsing placeholder shown while data loads (no spinners on content screens).
class SkeletonBox extends StatefulWidget {
  const SkeletonBox(
      {super.key, this.height = 16, this.width, this.radius = 10});
  final double height, radius;
  final double? width;

  @override
  State<SkeletonBox> createState() => _SkeletonBoxState();
}

class _SkeletonBoxState extends State<SkeletonBox>
    with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(
      vsync: this, duration: const Duration(milliseconds: 1100));

  @override
  void initState() {
    super.initState();
    _c.repeat(reverse: true);
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    if (reduceMotion(context)) _c.stop();
    return AnimatedBuilder(
      animation: _c,
      builder: (_, __) => Container(
        height: widget.height,
        width: widget.width,
        decoration: BoxDecoration(
          color: Color.lerp(p.surfaceHigh, p.line, _c.value),
          borderRadius: BorderRadius.circular(widget.radius),
        ),
      ),
    );
  }
}

/// Plain-language error with a retry button. Never shows raw exceptions.
class ErrorView extends StatelessWidget {
  const ErrorView({super.key, required this.error, required this.onRetry});
  final Object error;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final e = ApiException.wrap(error);
    return Center(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            IconTile(
                icon: e.isOffline
                    ? Icons.wifi_off_rounded
                    : Icons.error_outline_rounded,
                color: p.muted,
                size: 52),
            const SizedBox(height: 14),
            Text(e.message, textAlign: TextAlign.center, style: AppText.body),
            const SizedBox(height: 16),
            OutlinedButton(
              onPressed: onRetry,
              style: OutlinedButton.styleFrom(minimumSize: const Size(140, 46)),
              child: const Text('Try again'),
            ),
          ],
        ),
      ),
    );
  }
}

/// The standard surface: white, rounded, a soft shadow on light (a hairline on dark).
class AppCard extends StatelessWidget {
  const AppCard(
      {super.key,
      required this.child,
      this.padding = const EdgeInsets.all(14),
      this.onTap,
      this.color});
  final Widget child;
  final EdgeInsets padding;
  final VoidCallback? onTap;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final radius = BorderRadius.circular(AppRadius.card);
    final tinted = color != null && color != p.surface;
    return DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: radius,
        boxShadow: tinted ? const [] : cardShadow(p),
      ),
      child: Material(
        color: color ?? p.surface,
        borderRadius: radius,
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: Container(
            padding: padding,
            decoration: BoxDecoration(
              borderRadius: radius,
              border: !tinted
                  ? Border.all(
                      color: p.brightness == Brightness.dark
                          ? p.line
                          : p.line.withValues(alpha: 0.75))
                  : null,
            ),
            child: child,
          ),
        ),
      ),
    );
  }
}

/// A crisp neutral-framed icon badge. Used to anchor rows and cards without pastel clutter.
class IconTile extends StatelessWidget {
  const IconTile(
      {super.key, required this.icon, required this.color, this.size = 32});
  final IconData icon;
  final Color color;
  final double size;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        color: p.surfaceHigh,
        borderRadius: BorderRadius.circular(size * 0.28),
        border: Border.all(color: p.line.withValues(alpha: 0.9)),
      ),
      child: Icon(icon, color: color, size: size * 0.52),
    );
  }
}

/// Page title row: large title, optional line underneath, optional actions on the right.
class ScreenTitle extends StatelessWidget {
  const ScreenTitle(this.title, {super.key, this.subtitle, this.trailing});
  final String title;
  final String? subtitle;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
      Expanded(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(title,
              style: AppText.display,
              maxLines: 1,
              overflow: TextOverflow.ellipsis),
          if (subtitle != null) ...[
            const SizedBox(height: 3),
            Text(subtitle!,
                style: AppText.body.copyWith(color: p.muted, fontSize: 14.5)),
          ],
        ]),
      ),
      if (trailing != null) trailing!,
    ]);
  }
}

/// Small section heading inside a screen, with an optional action on the right.
class SectionHeader extends StatelessWidget {
  const SectionHeader(this.title,
      {super.key,
      this.action,
      this.padding = const EdgeInsets.fromLTRB(2, 4, 0, 8)});
  final String title;
  final Widget? action;
  final EdgeInsets padding;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: padding,
      child: Row(children: [
        Expanded(
            child: Text(title,
                style: AppText.subtitle
                    .copyWith(fontSize: 15, fontWeight: FontWeight.w700))),
        if (action != null) action!,
      ]),
    );
  }
}

/// Bottom navigation frame: a hairline above the bar so it sits cleanly on the page.
class NavBarFrame extends StatelessWidget {
  const NavBarFrame({super.key, required this.child});
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return DecoratedBox(
      decoration: BoxDecoration(
          border: Border(top: BorderSide(color: context.palette.line))),
      child: child,
    );
  }
}

/// Small, calm status notice (offline copy, queued writes...).
class NoticeBar extends StatelessWidget {
  const NoticeBar(
      {super.key,
      required this.text,
      this.icon = Icons.cloud_off_rounded,
      this.color});
  final String text;
  final IconData icon;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final c = color ?? p.dueText;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      decoration: BoxDecoration(
        color:
            c.withValues(alpha: p.brightness == Brightness.dark ? 0.16 : 0.08),
        borderRadius: BorderRadius.circular(AppRadius.control),
      ),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Padding(
            padding: const EdgeInsets.only(top: 1),
            child: Icon(icon, size: 19, color: c)),
        const SizedBox(width: 10),
        Expanded(
            child: Text(text,
                style: AppText.caption
                    .copyWith(color: p.text, fontSize: 14, height: 1.4))),
      ]),
    );
  }
}

/// Square thumbnail (YouTube still) with a play badge when a demo exists.
class ExerciseThumb extends StatelessWidget {
  const ExerciseThumb(
      {super.key,
      required this.url,
      this.size = 56,
      this.heroTag,
      this.showPlay = false});
  final String? url;
  final double size;
  final Object? heroTag;
  final bool showPlay;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    Widget img = ClipRRect(
      borderRadius: BorderRadius.circular(size * 0.24),
      child: SizedBox(
        width: size,
        height: size,
        child: url == null
            ? ColoredBox(
                color: p.surfaceHigh,
                child: Icon(Icons.fitness_center_rounded, color: p.muted))
            : Image.network(
                url!,
                fit: BoxFit.cover,
                errorBuilder: (_, __, ___) => ColoredBox(
                    color: p.surfaceHigh,
                    child: Icon(Icons.fitness_center_rounded, color: p.muted)),
              ),
      ),
    );
    if (showPlay && url != null) {
      img = Stack(alignment: Alignment.center, children: [
        img,
        Container(
          width: size * 0.42,
          height: size * 0.42,
          decoration: const BoxDecoration(
              color: Color(0x99000000), shape: BoxShape.circle),
          child: Icon(Icons.play_arrow_rounded,
              color: Colors.white, size: size * 0.3),
        ),
      ]);
    }
    return heroTag == null ? img : Hero(tag: heroTag!, child: img);
  }
}

Color onColor(Color c) =>
    c.computeLuminance() > 0.5 ? AppColors.ink : AppColors.white;
