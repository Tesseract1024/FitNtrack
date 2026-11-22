/// Calendar dates from the API are DATE columns: `2026-11-17` or
/// `2026-11-17T00:00:00.000Z`. They are calendar days, never instants, so we
/// read the first 10 characters and build a local date. No time-zone shifting.
DateTime parseDateOnly(String s) {
  final p = s.substring(0, 10).split('-');
  return DateTime(int.parse(p[0]), int.parse(p[1]), int.parse(p[2]));
}

/// `YYYY-MM-DD` for request bodies/queries.
String formatApiDate(DateTime d) {
  String two(int n) => n.toString().padLeft(2, '0');
  return '${d.year.toString().padLeft(4, '0')}-${two(d.month)}-${two(d.day)}';
}

DateTime dateOnly(DateTime d) => DateTime(d.year, d.month, d.day);
