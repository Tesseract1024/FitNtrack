import '../../../core/utils/dates.dart';
import '../../../core/widgets/plate.dart';
import '../models/client_models.dart';

/// Consecutive training days completed, counting back from [today].
/// Rest days are neutral. Today does not break the streak until it is over.
int computeStreak(List<ScheduleEntry> entries, DateTime today) {
  final t = dateOnly(today);
  final past = entries.where((e) => !e.date.isAfter(t)).toList()
    ..sort((a, b) => b.date.compareTo(a.date));
  var streak = 0;
  for (final e in past) {
    final isToday = e.date == t;
    if (!e.isTrainingDay) continue;
    if (e.sessionStatus == SessionStatus.completed) {
      streak++;
    } else if (isToday && e.sessionStatus != SessionStatus.skipped) {
      continue; // still to do today
    } else {
      break;
    }
  }
  return streak;
}

PlateStatus statusFor(ScheduleEntry e, DateTime today) {
  final t = dateOnly(today);
  if (e.sessionStatus == SessionStatus.completed) return PlateStatus.onTrack;
  if (!e.isTrainingDay) return PlateStatus.none;
  if (e.date.isAfter(t)) return PlateStatus.none;
  if (e.date == t) return PlateStatus.due;
  return PlateStatus.attention; // a missed training day
}

/// Monday..Sunday of the week containing [day].
List<DateTime> weekOf(DateTime day) {
  final d = dateOnly(day);
  final monday = d.subtract(Duration(days: d.weekday - 1));
  return List.generate(
      7, (i) => DateTime(monday.year, monday.month, monday.day + i));
}

String greeting(DateTime now) {
  final h = now.hour;
  if (h < 5) return 'Late night';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

String formatDuration(Duration d) {
  String two(int n) => n.toString().padLeft(2, '0');
  final h = d.inHours;
  final m = d.inMinutes.remainder(60);
  final s = d.inSeconds.remainder(60);
  return h > 0 ? '$h:${two(m)}:${two(s)}' : '${two(m)}:${two(s)}';
}

String formatKg(double? v) {
  if (v == null) return '';
  return v == v.roundToDouble() ? v.toStringAsFixed(0) : v.toStringAsFixed(1);
}
