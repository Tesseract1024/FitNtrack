class ScreeningStatusInfo {
  const ScreeningStatusInfo({
    required this.required,
    required this.canAccessDashboard,
    required this.status,
    required this.formVersion,
  });

  final bool required;
  final bool canAccessDashboard;
  final String status;
  final String formVersion;

  factory ScreeningStatusInfo.fromJson(Map<String, dynamic> j) {
    return ScreeningStatusInfo(
      required: j['required'] == true,
      canAccessDashboard: j['canAccessDashboard'] == true,
      status: (j['status'] ?? 'PENDING') as String,
      formVersion: (j['formVersion'] ?? '1.0') as String,
    );
  }
}
