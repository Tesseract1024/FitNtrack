import 'package:fit_n_track/core/widgets/plate.dart';
import 'package:fit_n_track/features/client/data/client_logic.dart';
import 'package:fit_n_track/features/client/models/client_models.dart';
import 'package:flutter_test/flutter_test.dart';

ScheduleEntry e(DateTime d, {bool training = true, SessionStatus? s}) =>
    ScheduleEntry(date: d, isTrainingDay: training, sessionStatus: s);

void main() {
  final today = DateTime(2026, 11, 20);

  test('statusFor: completed, due, missed, future, rest', () {
    expect(statusFor(e(today, s: SessionStatus.completed), today),
        PlateStatus.onTrack);
    expect(statusFor(e(today), today), PlateStatus.due);
    expect(statusFor(e(DateTime(2026, 11, 18)), today), PlateStatus.attention);
    expect(statusFor(e(DateTime(2026, 11, 22)), today), PlateStatus.none);
    expect(statusFor(e(DateTime(2026, 11, 18), training: false), today),
        PlateStatus.none);
  });

  test('weekOf returns Monday to Sunday', () {
    final w = weekOf(today); // Friday
    expect(w.length, 7);
    expect(w.first.weekday, DateTime.monday);
    expect(w.last.weekday, DateTime.sunday);
    expect(w.contains(today), isTrue);
  });
}
