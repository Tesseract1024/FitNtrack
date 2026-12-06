import 'package:fit_n_track/core/theme/app_theme.dart';
import 'package:fit_n_track/core/utils/dates.dart';
import 'package:fit_n_track/features/client/water/water_card.dart';
import 'package:fit_n_track/features/client/water/water_controller.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

/// Stands in for the real controller: no network, same state rules.
class FakeWater extends WaterController {
  @override
  WaterState build() => WaterState(
      day: dateOnly(DateTime.now()),
      liters: 1.0,
      goal: 2.0,
      loading: false,
      loaded: true);

  @override
  void add() =>
      state = state.copyWith(liters: roundToStep(state.liters + kWaterStep));

  @override
  void remove() =>
      state = state.copyWith(liters: roundToStep(state.liters - kWaterStep));
}

void main() {
  group('water maths', () {
    test('steps are exact half litres, no float drift', () {
      var v = 0.0;
      for (var i = 0; i < 7; i++) {
        v = roundToStep(v + kWaterStep);
      }
      expect(v, 3.5);
      expect(roundToStep(2.26), 2.5);
      expect(roundToStep(2.24), 2.0);
    });

    test('formats without a trailing .0', () {
      expect(formatLiters(2), '2');
      expect(formatLiters(2.5), '2.5');
      expect(formatLiters(0), '0');
    });

    test('state rules: limits, progress and goal', () {
      final day = DateTime(2026, 11, 22);
      const goal = 3.0;
      final empty =
          WaterState(day: day, goal: goal, loading: false, loaded: true);
      expect(empty.canRemove, isFalse);
      expect(empty.canAdd, isTrue);
      expect(empty.remaining, 3.0);

      final half = empty.copyWith(liters: 1.5);
      expect(half.progress, 0.5);
      expect(half.reached, isFalse);

      final over = empty.copyWith(liters: 4.0);
      expect(over.progress, 1.0);
      expect(over.reached, isTrue);
      expect(over.remaining, 0);

      final max = empty.copyWith(liters: kWaterMax);
      expect(max.canAdd, isFalse);
    });

    test('buttons stay off until the real value is known', () {
      final s = WaterState(day: DateTime(2026, 11, 22));
      expect(s.loaded, isFalse);
      expect(s.canAdd, isFalse);
      expect(s.canRemove, isFalse);
      expect(s.reached, isFalse);
    });
  });

  group('water card', () {
    Future<void> pump(WidgetTester t, {double width = 390}) async {
      t.view.devicePixelRatio = 2;
      t.view.physicalSize = Size(width * 2, 1800);
      addTearDown(t.view.reset);
      await t.pumpWidget(ProviderScope(
        overrides: [waterProvider.overrideWith(FakeWater.new)],
        child: MaterialApp(
          theme: AppTheme.light(),
          home: const Scaffold(
            body: SingleChildScrollView(
                padding: EdgeInsets.all(16), child: WaterCard()),
          ),
        ),
      ));
      // The wave repeats forever, so pump a fixed time instead of pumpAndSettle.
      await t.pump(const Duration(milliseconds: 700));
    }

    testWidgets('+ and - change the litres by 0.5 and the goal is celebrated',
        (t) async {
      await pump(t);
      expect(find.text('1'), findsOneWidget);
      expect(find.text('1 L to go'), findsOneWidget);

      await t.tap(find.byIcon(Icons.add_rounded));
      await t.pump(const Duration(milliseconds: 400));
      expect(find.text('1.5'), findsOneWidget);
      expect(find.text('0.5 L to go'), findsOneWidget);

      await t.tap(find.byIcon(Icons.add_rounded));
      await t.pump(const Duration(milliseconds: 400));
      expect(find.text('Goal reached. Nice work.'), findsOneWidget);

      await t.tap(find.byIcon(Icons.remove_rounded));
      await t.pump(const Duration(milliseconds: 400));
      expect(find.text('1.5'), findsOneWidget);
    });

    testWidgets('fits a small phone without overflow', (t) async {
      await pump(t, width: 280);
      expect(t.takeException(), isNull);
      expect(find.byIcon(Icons.add_rounded), findsOneWidget);
    });

    testWidgets('fits a tablet without overflow', (t) async {
      await pump(t, width: 820);
      expect(t.takeException(), isNull);
    });
  });
}
