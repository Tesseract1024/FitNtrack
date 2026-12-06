/// Defensive JSON readers: the API sends numbers, ISO strings and nulls; none
/// of them should ever crash a screen.
double? jd(dynamic v) =>
    v is num ? v.toDouble() : (v is String ? double.tryParse(v) : null);
int? ji(dynamic v) =>
    v is num ? v.toInt() : (v is String ? int.tryParse(v) : null);
String? js(dynamic v) => v is String ? v : null;
bool jb(dynamic v, {bool or = false}) => v is bool ? v : or;
Map<String, dynamic>? jmap(dynamic v) =>
    v is Map ? Map<String, dynamic>.from(v) : null;
List<Map<String, dynamic>> jlist(dynamic v) => v is List
    ? v.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList()
    : const [];
