import 'package:flutter/material.dart';

import 'app_colors.dart';

/// Type scale. One variable family (Archivo): the width axis gives a slightly
/// condensed cut for headings and numbers, a normal width for reading.
class AppText {
  const AppText._();

  static const family = 'Archivo';

  static TextStyle _s(double size, double weight,
          {double width = 100, double? height, double? spacing}) =>
      TextStyle(
        fontFamily: family,
        fontSize: size,
        height: height,
        letterSpacing: spacing,
        fontWeight: FontWeight.values[((weight / 100).round() - 1).clamp(0, 8)],
        fontVariations: [
          FontVariation('wght', weight),
          FontVariation('wdth', width)
        ],
      );

  /// Screen titles ("Workouts", "Progress").
  static TextStyle get display =>
      _s(23, 720, width: 100, height: 1.15, spacing: -0.4);
  static TextStyle get title =>
      _s(18, 680, width: 100, height: 1.2, spacing: -0.2);
  static TextStyle get subtitle =>
      _s(15, 640, width: 100, height: 1.25, spacing: -0.1);
  static TextStyle get body => _s(14, 430, height: 1.40);
  static TextStyle get bodyStrong => _s(14, 620, height: 1.35);
  static TextStyle get caption => _s(12, 480, height: 1.35);
  static TextStyle get label => _s(13, 620, width: 100);

  /// Big numbers for workout logging and stats.
  static TextStyle get number =>
      _s(32, 740, width: 100, height: 1.0, spacing: -0.8);
  static TextStyle get numberSmall =>
      _s(20, 700, width: 100, height: 1.0, spacing: -0.3);
}

/// Shared geometry so every screen lines up.
class AppRadius {
  const AppRadius._();
  static const card = 16.0;
  static const control = 12.0;
  static const small = 8.0;
}

/// Soft, low shadow for cards on the light theme (dark theme uses borders).
List<BoxShadow> cardShadow(AppPalette p) => p.brightness == Brightness.dark
    ? const []
    : const [
        BoxShadow(
            color: Color(0x060F172A), blurRadius: 2, offset: Offset(0, 1)),
        BoxShadow(
            color: Color(0x080F172A), blurRadius: 10, offset: Offset(0, 3)),
      ];

class AppTheme {
  const AppTheme._();

  static ThemeData light() => _build(AppPalette.light);
  static ThemeData dark() => _build(AppPalette.dark);

  static ThemeData _build(AppPalette p) {
    final isDark = p.brightness == Brightness.dark;
    final scheme = ColorScheme(
      brightness: p.brightness,
      primary: p.action,
      onPrimary: p.onAction,
      secondary: p.celebrate,
      onSecondary: isDark ? AppColors.darkBg : AppColors.white,
      error: p.bad,
      onError: isDark ? AppColors.darkBg : AppColors.white,
      surface: p.surface,
      onSurface: p.text,
      onSurfaceVariant: p.muted,
      surfaceContainerHighest: p.surfaceHigh,
      surfaceContainerHigh: p.surfaceHigh,
      surfaceContainer: p.surface,
      surfaceContainerLow: p.surface,
      surfaceContainerLowest: p.surface,
      outline: p.line,
      outlineVariant: p.line,
      surfaceTint: Colors.transparent,
    );

    final textTheme = TextTheme(
      displayLarge: AppText.display,
      displayMedium: AppText.display,
      headlineLarge: AppText.title,
      headlineMedium: AppText.title,
      headlineSmall: AppText.title,
      titleLarge: AppText.subtitle,
      titleMedium: AppText.bodyStrong,
      titleSmall: AppText.label,
      bodyLarge: AppText.body,
      bodyMedium: AppText.body,
      bodySmall: AppText.caption,
      labelLarge: AppText.label,
      labelMedium: AppText.caption,
      labelSmall: AppText.caption,
    ).apply(bodyColor: p.text, displayColor: p.text);

    final controlShape = RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppRadius.control));
    OutlineInputBorder border(Color c, [double w = 1]) => OutlineInputBorder(
          borderRadius: BorderRadius.circular(AppRadius.control),
          borderSide: BorderSide(color: c, width: w),
        );
    final buttonText =
        AppText.label.copyWith(fontSize: 14, fontWeight: FontWeight.w700);

    return ThemeData(
      useMaterial3: true,
      brightness: p.brightness,
      colorScheme: scheme,
      scaffoldBackgroundColor: p.bg,
      canvasColor: p.bg,
      fontFamily: AppText.family,
      textTheme: textTheme,
      splashFactory: InkRipple.splashFactory,
      dividerColor: p.line,
      visualDensity: VisualDensity.standard,
      appBarTheme: AppBarTheme(
        backgroundColor: p.bg,
        foregroundColor: p.text,
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        scrolledUnderElevation: 0,
        centerTitle: false,
        titleSpacing: 16,
        titleTextStyle: AppText.subtitle.copyWith(color: p.text, fontSize: 18),
        iconTheme: IconThemeData(color: p.text, size: 24),
      ),
      iconTheme: IconThemeData(color: p.text, size: 24),
      cardTheme: CardThemeData(
        color: p.surface,
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppRadius.card),
          side: BorderSide(
              color: isDark ? p.line : p.line.withValues(alpha: 0.75)),
        ),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          minimumSize: const Size(64, 44),
          padding: const EdgeInsets.symmetric(horizontal: 16),
          shape: controlShape,
          textStyle: buttonText,
          backgroundColor: p.action,
          foregroundColor: p.onAction,
          disabledBackgroundColor: p.surfaceHigh,
          disabledForegroundColor: p.muted,
          elevation: 0,
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          minimumSize: const Size(64, 44),
          padding: const EdgeInsets.symmetric(horizontal: 16),
          shape: controlShape,
          side: BorderSide(color: p.line, width: 1.2),
          backgroundColor: p.surface,
          foregroundColor: p.text,
          textStyle: buttonText,
        ),
      ),
      textButtonTheme: TextButtonThemeData(
        style: TextButton.styleFrom(
          minimumSize: const Size(48, 46),
          foregroundColor: p.action,
          shape: controlShape,
          textStyle:
              AppText.label.copyWith(fontSize: 15, fontWeight: FontWeight.w700),
        ),
      ),
      floatingActionButtonTheme: FloatingActionButtonThemeData(
        backgroundColor: p.action,
        foregroundColor: p.onAction,
        elevation: 2,
        focusElevation: 2,
        hoverElevation: 3,
        highlightElevation: 3,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
        extendedTextStyle: buttonText,
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: isDark ? p.surfaceHigh : p.surface,
        contentPadding:
            const EdgeInsets.symmetric(horizontal: 16, vertical: 17),
        border: border(p.line, 1.2),
        enabledBorder: border(p.line, 1.2),
        focusedBorder: border(p.action, 1.8),
        errorBorder: border(p.bad, 1.2),
        focusedErrorBorder: border(p.bad, 1.8),
        disabledBorder: border(p.line.withValues(alpha: 0.6)),
        labelStyle: AppText.body.copyWith(color: p.muted),
        floatingLabelStyle: AppText.label.copyWith(color: p.action),
        hintStyle: AppText.body.copyWith(color: p.muted),
        prefixIconColor: p.muted,
        suffixIconColor: p.muted,
      ),
      chipTheme: ChipThemeData(
        backgroundColor: p.surfaceHigh,
        selectedColor: p.action.withValues(alpha: 0.12),
        side: BorderSide.none,
        shape: const StadiumBorder(),
        labelStyle: AppText.label.copyWith(fontSize: 13, color: p.text),
        padding: const EdgeInsets.symmetric(horizontal: 6),
        showCheckmark: false,
      ),
      bottomSheetTheme: BottomSheetThemeData(
        backgroundColor: p.surface,
        surfaceTintColor: Colors.transparent,
        modalBackgroundColor: p.surface,
        showDragHandle: true,
        dragHandleColor: p.line,
        dragHandleSize: const Size(40, 4),
        shape: const RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(26)),
        ),
      ),
      dialogTheme: DialogThemeData(
        backgroundColor: p.surface,
        surfaceTintColor: Colors.transparent,
        shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(AppRadius.card)),
        titleTextStyle: AppText.title.copyWith(color: p.text, fontSize: 20),
        contentTextStyle: AppText.body.copyWith(color: p.text),
      ),
      snackBarTheme: SnackBarThemeData(
        behavior: SnackBarBehavior.floating,
        backgroundColor: isDark ? AppColors.darkSurfaceHigh : AppColors.ink,
        contentTextStyle:
            AppText.body.copyWith(color: AppColors.white, fontSize: 15),
        actionTextColor:
            isDark ? AppColors.darkAction : const Color(0xFFA9BEFF),
        shape: controlShape,
        elevation: 0,
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: p.surface,
        surfaceTintColor: Colors.transparent,
        shadowColor: Colors.transparent,
        elevation: 0,
        height: 60,
        indicatorColor: Colors.transparent,
        indicatorShape: const StadiumBorder(),
        labelBehavior: NavigationDestinationLabelBehavior.alwaysShow,
        iconTheme: WidgetStateProperty.resolveWith(
          (states) => IconThemeData(
            size: 22,
            color: states.contains(WidgetState.selected) ? p.action : p.muted,
          ),
        ),
        labelTextStyle: WidgetStateProperty.resolveWith(
          (states) => AppText.caption.copyWith(
            fontSize: 11,
            color: states.contains(WidgetState.selected) ? p.text : p.muted,
            fontWeight: states.contains(WidgetState.selected)
                ? FontWeight.w700
                : FontWeight.w500,
          ),
        ),
      ),
      tabBarTheme: TabBarThemeData(
        labelColor: p.text,
        unselectedLabelColor: p.muted,
        labelStyle:
            AppText.label.copyWith(fontSize: 15, fontWeight: FontWeight.w700),
        unselectedLabelStyle:
            AppText.label.copyWith(fontSize: 15, fontWeight: FontWeight.w500),
        indicatorColor: p.action,
        indicatorSize: TabBarIndicatorSize.label,
        dividerColor: p.line,
        overlayColor: WidgetStatePropertyAll(p.action.withValues(alpha: 0.06)),
      ),
      listTileTheme: ListTileThemeData(
        iconColor: p.muted,
        textColor: p.text,
        titleTextStyle: AppText.bodyStrong.copyWith(color: p.text),
        subtitleTextStyle:
            AppText.caption.copyWith(color: p.muted, fontSize: 13.5),
        contentPadding: const EdgeInsets.symmetric(horizontal: 16),
        shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(AppRadius.control)),
      ),
      dividerTheme: DividerThemeData(color: p.line, thickness: 1, space: 1),
      switchTheme: SwitchThemeData(
        thumbColor: WidgetStateProperty.resolveWith(
          (s) => s.contains(WidgetState.selected)
              ? AppColors.white
              : (isDark ? p.muted : AppColors.white),
        ),
        trackColor: WidgetStateProperty.resolveWith(
            (s) => s.contains(WidgetState.selected) ? p.action : p.line),
        trackOutlineColor: const WidgetStatePropertyAll(Colors.transparent),
      ),
      checkboxTheme: CheckboxThemeData(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(6)),
        side: BorderSide(color: p.muted, width: 1.5),
      ),
      progressIndicatorTheme: ProgressIndicatorThemeData(
        color: p.action,
        linearTrackColor: p.surfaceHigh,
        circularTrackColor: Colors.transparent,
      ),
      badgeTheme: BadgeThemeData(
        backgroundColor: p.bad,
        textColor: AppColors.white,
        textStyle:
            AppText.caption.copyWith(fontSize: 11, fontWeight: FontWeight.w700),
      ),
      popupMenuTheme: PopupMenuThemeData(
        color: p.surface,
        surfaceTintColor: Colors.transparent,
        elevation: 6,
        shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(AppRadius.control)),
        textStyle: AppText.body.copyWith(color: p.text),
      ),
      segmentedButtonTheme: SegmentedButtonThemeData(
        style: ButtonStyle(
          shape: WidgetStatePropertyAll(controlShape),
          side: WidgetStatePropertyAll(BorderSide(color: p.line)),
          textStyle: WidgetStatePropertyAll(AppText.label),
          backgroundColor: WidgetStateProperty.resolveWith(
            (s) => s.contains(WidgetState.selected)
                ? p.action.withValues(alpha: 0.12)
                : p.surface,
          ),
          foregroundColor: WidgetStateProperty.resolveWith(
              (s) => s.contains(WidgetState.selected) ? p.action : p.text),
        ),
      ),
    );
  }
}
