import 'package:flutter/material.dart';

/// Brand + status palette. Status colours mean the same thing everywhere:
/// green = on track, amber = due, red = needs attention.
class AppColors {
  const AppColors._();

  // Ink and paper: a deep navy ink on cool white, like a printed training card.
  static const ink = Color(0xFF0F1A2C);
  static const paper = Color(0xFFF3F5F8);
  static const white = Color(0xFFFFFFFF);
  // Cobalt is the one action colour. Everything else is status.
  static const action = Color(0xFF2250D9);
  static const green = Color(0xFF14804F);
  static const amber = Color(0xFFE2A008);
  static const red = Color(0xFFD03A2B);
  static const coral = Color(0xFFEC6A3C);

  // Water: a clear sky blue, distinct from cobalt.
  static const water = Color(0xFF1570EF);
  static const waterSoft = Color(0xFF84C5FF);

  // Amber is too light for text on white; use this for amber *text*.
  static const amberText = Color(0xFF8A5A00);

  // Dark mode.
  static const darkBg = Color(0xFF0A1019);
  static const darkSurface = Color(0xFF131B28);
  static const darkSurfaceHigh = Color(0xFF1C2636);
  static const darkText = Color(0xFFEEF2F7);
  static const darkMuted = Color(0xFF9AA6B8);
  static const darkAction = Color(0xFF7D9CFF);
  static const darkGreen = Color(0xFF4CC58C);
  static const darkAmber = Color(0xFFF5B83D);
  static const darkRed = Color(0xFFFF7B6E);
  static const darkCoral = Color(0xFFFF8E63);
  static const darkWater = Color(0xFF5CB4FF);
  static const darkWaterSoft = Color(0xFF235A9E);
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
    surfaceHigh: Color(0xFFEDF0F4),
    text: AppColors.ink,
    muted: Color(0xFF5F6B7D),
    line: Color(0xFFE2E6EC),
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
    line: Color(0xFF253043),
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
  AppPalette get palette =>
      Theme.of(this).brightness == Brightness.dark ? AppPalette.dark : AppPalette.light;
}
