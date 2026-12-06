import '../../../core/utils/dates.dart';
import '../../../core/utils/json.dart';

class WeightPoint {
  const WeightPoint(this.date, this.kg);
  final DateTime date;
  final double kg;
}

class WeightTrend {
  const WeightTrend(
      {this.start, this.goal, this.change, this.points = const []});
  final double? start, goal, change;
  final List<WeightPoint> points;

  double? get latest => points.isEmpty ? null : points.last.kg;

  factory WeightTrend.fromJson(Map<String, dynamic> j) => WeightTrend(
        start: jd(j['startingWeightKg']),
        goal: jd(j['goalWeightKg']),
        change: jd(j['changeKg']),
        points: jlist(j['points'])
            .where((p) => jd(p['weightKg']) != null && js(p['date']) != null)
            .map((p) => WeightPoint(
                parseDateOnly(p['date'] as String), jd(p['weightKg'])!))
            .toList()
          ..sort((a, b) => a.date.compareTo(b.date)),
      );
}

class Measurement {
  const Measurement(
      {required this.id, required this.date, required this.values});
  final String id;
  final DateTime date;
  final Map<String, double> values;

  static const fields = {
    'weightKg': 'Weight (kg)',
    'bodyFatPct': 'Body fat (%)',
    'chestCm': 'Chest (cm)',
    'waistCm': 'Waist (cm)',
    'hipsCm': 'Hips (cm)',
    'leftArmCm': 'Left arm (cm)',
    'rightArmCm': 'Right arm (cm)',
    'leftThighCm': 'Left thigh (cm)',
    'rightThighCm': 'Right thigh (cm)',
  };

  factory Measurement.fromJson(Map<String, dynamic> j) {
    final v = <String, double>{};
    for (final k in fields.keys) {
      final d = jd(j[k]);
      if (d != null) v[k] = d;
    }
    return Measurement(
        id: js(j['id']) ?? '',
        date: parseDateOnly(js(j['measuredAt']) ?? '1970-01-01'),
        values: v);
  }
}

class DailyLog {
  const DailyLog({
    required this.date,
    this.weightKg,
    this.steps,
    this.sleepHours,
    this.waterLiters,
    this.energy,
    this.mood,
    this.soreness,
  });
  final DateTime date;
  final double? weightKg, sleepHours, waterLiters;
  final int? steps, energy, mood, soreness;

  factory DailyLog.fromJson(Map<String, dynamic> j) => DailyLog(
        date: parseDateOnly(js(j['logDate']) ?? '1970-01-01'),
        weightKg: jd(j['weightKg']),
        sleepHours: jd(j['sleepHours']),
        waterLiters: jd(j['waterLiters']),
        steps: ji(j['steps']),
        energy: ji(j['energyLevel']),
        mood: ji(j['moodLevel']),
        soreness: ji(j['sorenessLevel']),
      );
}

class ProgressPhoto {
  const ProgressPhoto({
    required this.id,
    required this.url,
    required this.pose,
    required this.takenAt,
    this.notes,
  });

  final String id, url, pose;
  final DateTime takenAt;
  final String? notes;

  factory ProgressPhoto.fromJson(Map<String, dynamic> j) => ProgressPhoto(
        id: js(j['id']) ?? '',
        url: js(j['url']) ?? '',
        pose: js(j['pose']) ?? 'FRONT',
        takenAt: DateTime.tryParse(js(j['takenAt']) ?? '') ?? DateTime.now(),
        notes: js(j['notes']),
      );
}
