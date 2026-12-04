import 'package:flutter/material.dart';

/// Brand + status palette. Status colours mean the same thing everywhere:
/// green = on track, amber = due, red = needs attention.
class AppColors {
  const AppColors._();

  // Ink and paper: deep obsidian ink on warm stone off-white (matches Fit N Track web).
  static const ink = Color(0xFF111315);
  static const paper = Color(0xFFF6F5F2);
  static const white = Color(0xFFFFFFFF);
  // Signature athletic burnt orange action colour; everything else stays restrained.
  static const action = Color(0xFFE04F26);
  static const green = Color(0xFF16804A);
  static const amber = Color(0xFFD97706);
  static const red = Color(0xFFDC2626);
  static const coral = Color(0xFFE04F26);

  // Water: refined deep ocean-teal & crisp ice-cyan highlight (not neon).
  static const water = Color(0xFF0E7490);
  static const waterSoft = Color(0xFF38BDF8);

  // Amber is too light for text on white; use this for amber *text*.
  static const amberText = Color(0xFF92400E);

  // Dark mode.
  static const darkBg = Color(0xFF0C0E10);
  static const darkSurface = Color(0xFF15181C);
  static const darkSurfaceHigh = Color(0xFF1F242A);
  static const darkText = Color(0xFFF3F4F6);
  static const darkMuted = Color(0xFF9CA3AF);
  static const darkAction = Color(0xFFFF6B3D);
  static const darkGreen = Color(0xFF34D399);
  static const darkAmber = Color(0xFFFBBF24);
  static const darkRed = Color(0xFFF87171);
  static const darkCoral = Color(0xFFFF6B3D);
  static const darkWater = Color(0xFF38BDF8);
  static const darkWaterSoft = Color(0xFF0C4A6E);
}

/// Colours that depend on light/dark, read with `context.palette`.
@immutable
class AppPalette {
  const AppPalette({
    required this.bg,
    required this.surface,
    required this.surfaceHigh,
    required this.text,
    required this.muted,
    required this.line,
    required this.action,
    required this.onAction,
    required this.good,
    required this.due,
    required this.dueText,
    required this.bad,
    required this.celebrate,
    required this.water,
    required this.waterSoft,
    required this.brightness,
  });

  final Color bg, surface, surfaceHigh, text, muted, line;
  final Color action, onAction, good, due, dueText, bad, celebrate;

  /// [water] is the strong tone (text, filled button); [waterSoft] the light tone
  /// at the top of the water in the glass.
  final Color water, waterSoft;
  final Brightness brightness;

  static const light = AppPalette(
    bg: AppColors.paper,
    surface: AppColors.white,
    surfaceHigh: Color(0xFFEFEDE8),
    text: AppColors.ink,
    muted: Color(0xFF6B7280),
    line: Color(0xFFE5E3DD),
    action: AppColors.action,
    onAction: AppColors.white,
    good: AppColors.green,
    due: AppColors.amber,
    dueText: AppColors.amberText,
    bad: AppColors.red,
    celebrate: AppColors.coral,
    water: AppColors.water,
    waterSoft: AppColors.waterSoft,
    brightness: Brightness.light,
  );

  static const dark = AppPalette(
    bg: AppColors.darkBg,
    surface: AppColors.darkSurface,
    surfaceHigh: AppColors.darkSurfaceHigh,
    text: AppColors.darkText,
    muted: AppColors.darkMuted,
    line: Color(0xFF232830),
    action: AppColors.darkAction,
    onAction: AppColors.darkBg,
    good: AppColors.darkGreen,
    due: AppColors.darkAmber,
    dueText: AppColors.darkAmber,
    bad: AppColors.darkRed,
    celebrate: AppColors.darkCoral,
    water: AppColors.darkWater,
    waterSoft: AppColors.darkWaterSoft,
    brightness: Brightness.dark,
  );
}

extension PaletteX on BuildContext {
  AppPalette get palette => Theme.of(this).brightness == Brightness.dark
      ? AppPalette.dark
      : AppPalette.light;
}
