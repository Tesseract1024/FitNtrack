import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/api/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/utils/dates.dart';
import '../../../core/utils/json.dart';
import '../../../core/widgets/common.dart';
import '../../auth/session_controller.dart';
import '../../client/progress/progress_models.dart';
import '../../client/progress/weight_chart.dart';
import '../data/coach_models.dart';
import '../data/coach_providers.dart';
import 'coach_widgets.dart';

final coachClientWeightProvider = FutureProvider.autoDispose
    .family<WeightTrend, ({String clientId, int days})>((ref, arg) async {
  final today = dateOnly(DateTime.now());
  final from = today.subtract(Duration(days: arg.days));
  final res = await ref.watch(apiProvider).get(
    '/admin/clients/${arg.clientId}/progress/weight',
    query: {'from': formatApiDate(from), 'to': formatApiDate(today)},
  );
  return WeightTrend.fromJson(jmap(res.data) ?? const {});
});

final coachClientMeasurementsProvider = FutureProvider.autoDispose
    .family<List<Measurement>, String>((ref, clientId) async {
  final res = await ref
      .watch(apiProvider)
      .get('/admin/clients/$clientId/measurements');
  return jlist(res.data).map(Measurement.fromJson).toList();
});

final coachClientMetricsProvider = FutureProvider.autoDispose
    .family<List<Map<String, dynamic>>, ({String clientId, int days})>(
        (ref, arg) async {
  final today = dateOnly(DateTime.now());
  final from = today.subtract(Duration(days: arg.days));
  final res = await ref.watch(apiProvider).get(
    '/admin/clients/${arg.clientId}/progress/metrics',
    query: {'from': formatApiDate(from), 'to': formatApiDate(today)},
  );
  return jlist(res.data);
});

String _fmtNum(double? v) => v == null
    ? '–'
    : (v == v.roundToDouble() ? v.toStringAsFixed(0) : v.toStringAsFixed(1));

String _stepsFmt(int n) {
  final s = n.toString();
  final buf = StringBuffer();
  for (var i = 0; i < s.length; i++) {
    if (i > 0 && (s.length - i) % 3 == 0) buf.write(',');
    buf.write(s[i]);
  }
  return buf.toString();
}

enum _CoachProgFilter { overview, body, logs, recovery }

class CoachClientProgressTab extends ConsumerStatefulWidget {
  const CoachClientProgressTab({
    super.key,
    required this.o,
    required this.onRespondPain,
  });

  final ClientOverview o;
  final Future<void> Function(CoachPainReport report) onRespondPain;

  @override
  ConsumerState<CoachClientProgressTab> createState() =>
      _CoachClientProgressTabState();
}

class _CoachClientProgressTabState
    extends ConsumerState<CoachClientProgressTab> {
  int _days = 90;
  _CoachProgFilter _filter = _CoachProgFilter.overview;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final o = widget.o;
    final clientId = o.client.id;

    final weight =
        ref.watch(coachClientWeightProvider((clientId: clientId, days: _days)));
    final meas = ref.watch(coachClientMeasurementsProvider(clientId));
    final metrics = ref
        .watch(coachClientMetricsProvider((clientId: clientId, days: _days)));
    final logs = ref.watch(clientDailyLogsProvider(clientId));
    final painReports = ref.watch(clientPainReportsProvider(clientId));
    final photos = ref.watch(clientPhotosProvider(clientId));

    final side = math.max(16.0, (MediaQuery.sizeOf(context).width - 760) / 2);
    final logList = logs.asData?.value ?? const <ClientDailyLog>[];
    final recent7 = logList.take(7).toList();
    final stepLogs = recent7.where((l) => l.steps != null && l.steps! > 0).toList();
    final avgSteps = stepLogs.isEmpty
        ? null
        : (stepLogs.fold<int>(0, (s, l) => s + (l.steps ?? 0)) / stepLogs.length)
            .round();
    final waterLogs =
        recent7.where((l) => l.waterLiters != null && l.waterLiters! > 0).toList();
    final avgWater = waterLogs.isEmpty
        ? null
        : waterLogs.fold<double>(0, (s, l) => s + (l.waterLiters ?? 0)) /
            waterLogs.length;

    final wData = weight.asData?.value;

    return RefreshIndicator(
      onRefresh: () async {
        ref.invalidate(
            coachClientWeightProvider((clientId: clientId, days: _days)));
        ref.invalidate(coachClientMeasurementsProvider(clientId));
        ref.invalidate(
            coachClientMetricsProvider((clientId: clientId, days: _days)));
        ref.invalidate(clientDailyLogsProvider(clientId));
        ref.invalidate(clientPainReportsProvider(clientId));
        ref.invalidate(clientPhotosProvider(clientId));
      },
      child: ListView(
        padding: EdgeInsets.fromLTRB(side, 12, side, 32),
        children: [
          // KPI Summary Strip
          AppCard(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
            child: Row(children: [
              _KpiCell(
                label: 'Weight',
                value: wData?.latest != null
                    ? '${_fmtNum(wData!.latest)} kg'
                    : (o.currentKg == null ? '—' : '${_fmtNum(o.currentKg)} kg'),
                sub: (wData?.change ?? o.changeKg) == null
                    ? 'No trend'
                    : '${(wData?.change ?? o.changeKg)! > 0 ? '+' : ''}${_fmtNum(wData?.change ?? o.changeKg)} kg',
                subColor: p.action,
              ),
              Container(width: 1, height: 32, color: p.line),
              _KpiCell(
                label: 'Avg steps',
                value: avgSteps == null ? '—' : _stepsFmt(avgSteps),
                sub: '${recent7.length}d window',
                subColor: p.muted,
              ),
              Container(width: 1, height: 32, color: p.line),
              _KpiCell(
                label: 'Avg water',
                value: avgWater == null ? '—' : '${_fmtNum(avgWater)} L',
                sub: 'per day',
                subColor: avgWater != null ? p.water : p.muted,
              ),
            ]),
          ),
          const SizedBox(height: 12),

          // Category filter + Timeframe selector
          Row(children: [
            Expanded(
              child: SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: Row(children: [
                  _PillBtn(
                    label: 'Overview',
                    selected: _filter == _CoachProgFilter.overview,
                    onTap: () =>
                        setState(() => _filter = _CoachProgFilter.overview),
                  ),
                  const SizedBox(width: 6),
                  _PillBtn(
                    label: 'Body',
                    selected: _filter == _CoachProgFilter.body,
                    onTap: () =>
                        setState(() => _filter = _CoachProgFilter.body),
                  ),
                  const SizedBox(width: 6),
                  _PillBtn(
                    label: 'Logs',
                    selected: _filter == _CoachProgFilter.logs,
                    onTap: () =>
                        setState(() => _filter = _CoachProgFilter.logs),
                  ),
                  const SizedBox(width: 6),
                  _PillBtn(
                    label: 'Pain & Photos',
                    selected: _filter == _CoachProgFilter.recovery,
                    onTap: () =>
                        setState(() => _filter = _CoachProgFilter.recovery),
                  ),
                ]),
              ),
            ),
            const SizedBox(width: 8),
            DropdownButton<int>(
              value: _days,
              underline: const SizedBox.shrink(),
              isDense: true,
              items: const [
                DropdownMenuItem(value: 30, child: Text('30d')),
                DropdownMenuItem(value: 90, child: Text('90d')),
                DropdownMenuItem(value: 365, child: Text('1y')),
              ],
              onChanged: (v) {
                if (v != null) setState(() => _days = v);
              },
            ),
          ]),
          const SizedBox(height: 12),

          if (_filter == _CoachProgFilter.overview ||
              _filter == _CoachProgFilter.body) ...[
            // Weight Trend Card
            weight.when(
              loading: () => const SkeletonBox(height: 180),
              error: (e, _) => AppCard(
                child: ErrorView(
                  error: e,
                  onRetry: () => ref.invalidate(coachClientWeightProvider(
                      (clientId: clientId, days: _days))),
                ),
              ),
              data: (w) => AppCard(
                padding: const EdgeInsets.all(14),
                child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('Weight trend', style: AppText.bodyStrong),
                      const SizedBox(height: 10),
                      Container(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 10, vertical: 8),
                        decoration: BoxDecoration(
                          color: p.surfaceHigh,
                          borderRadius: BorderRadius.circular(AppRadius.control),
                        ),
                        child: Row(
                            mainAxisAlignment: MainAxisAlignment.spaceAround,
                            children: [
                              _MiniStat(
                                  label: 'Start',
                                  value: '${_fmtNum(w.start ?? o.startingKg)} kg'),
                              _MiniStat(
                                  label: 'Now',
                                  value: '${_fmtNum(w.latest ?? o.currentKg)} kg'),
                              _MiniStat(
                                  label: 'Goal',
                                  value: '${_fmtNum(w.goal ?? o.goalKg)} kg'),
                              _MiniStat(
                                label: 'Change',
                                value: (w.change ?? o.changeKg) == null
                                    ? '–'
                                    : '${(w.change ?? o.changeKg)! > 0 ? '+' : ''}${_fmtNum(w.change ?? o.changeKg)} kg',
                              ),
                            ]),
                      ),
                      const SizedBox(height: 12),
                      if (w.points.length < 2)
                        Text(
                          'Needs at least 2 weight logs in this range to plot a trend.',
                          style: AppText.caption.copyWith(color: p.muted),
                        )
                      else
                        WeightChart(points: w.points, goal: w.goal),
                    ]),
              ),
            ),
            const SizedBox(height: 14),

            // Body Measurements Card + Coach Add button
            SectionHeader(
              'Body measurements',
              action: !o.client.isDeleted
                  ? TextButton.icon(
                      onPressed: () => _openAddMeasurement(context, clientId),
                      style: TextButton.styleFrom(
                        minimumSize: const Size(0, 32),
                        padding: const EdgeInsets.symmetric(horizontal: 8),
                      ),
                      icon: const Icon(Icons.add_rounded, size: 17),
                      label: const Text('Add'),
                    )
                  : null,
            ),
            meas.when(
              loading: () => const SkeletonBox(height: 90),
              error: (e, _) => ErrorView(
                error: e,
                onRetry: () =>
                    ref.invalidate(coachClientMeasurementsProvider(clientId)),
              ),
              data: (list) => list.isEmpty
                  ? AppCard(
                      padding: const EdgeInsets.all(14),
                      child: Text(
                        'No measurements recorded yet.',
                        style: AppText.caption.copyWith(color: p.muted),
                      ),
                    )
                  : AppCard(
                      padding: EdgeInsets.zero,
                      child: Column(children: [
                        for (var i = 0; i < list.take(5).length; i++) ...[
                          if (i > 0)
                            Divider(
                                height: 1, indent: 14, endIndent: 14, color: p.line),
                          Padding(
                            padding: const EdgeInsets.all(14),
                            child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(shortDate(list[i].date),
                                      style: AppText.bodyStrong),
                                  const SizedBox(height: 6),
                                  Wrap(spacing: 6, runSpacing: 5, children: [
                                    for (final entry
                                        in list[i].values.entries)
                                      _MetricPill(
                                        text:
                                            '${Measurement.fields[entry.key]!.split(' (').first}: ${_fmtNum(entry.value)}',
                                      ),
                                  ]),
                                ]),
                          ),
                        ],
                      ]),
                    ),
            ),
            const SizedBox(height: 14),

            // Check-in Numeric Metric Series
            metrics.when(
              loading: () => const SizedBox.shrink(),
              error: (_, __) => const SizedBox.shrink(),
              data: (series) {
                if (series.isEmpty) return const SizedBox.shrink();
                return Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const SectionHeader('Check-in metrics'),
                    for (final s in series) ...[
                      Builder(builder: (_) {
                        final label = js(s['label']) ?? 'Metric';
                        final unit = js(s['unit']) ?? '';
                        final pts = jlist(s['points']);
                        final latest =
                            pts.isEmpty ? null : jd(pts.last['value']);
                        return Padding(
                          padding: const EdgeInsets.only(bottom: 8),
                          child: AppCard(
                            padding: const EdgeInsets.all(12),
                            child: Row(children: [
                              Expanded(
                                child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(label, style: AppText.bodyStrong),
                                      Text(
                                        '${pts.length} ${pts.length == 1 ? 'entry' : 'entries'}',
                                        style: AppText.caption
                                            .copyWith(color: p.muted),
                                      ),
                                    ]),
                              ),
                              Text(
                                latest == null
                                    ? '—'
                                    : '${_fmtNum(latest)}${unit.isEmpty ? '' : ' $unit'}',
                                style: AppText.subtitle
                                    .copyWith(fontWeight: FontWeight.w700),
                              ),
                            ]),
                          ),
                        );
                      }),
                    ],
                    const SizedBox(height: 6),
                  ],
                );
              },
            ),
          ],

          if (_filter == _CoachProgFilter.overview ||
              _filter == _CoachProgFilter.logs) ...[
            const SectionHeader('Daily activity & logs'),
            logs.when(
              loading: () => const SkeletonBox(height: 140),
              error: (e, _) => ErrorView(
                error: e,
                onRetry: () =>
                    ref.invalidate(clientDailyLogsProvider(clientId)),
              ),
              data: (list) {
                if (list.isEmpty) {
                  return AppCard(
                    padding: const EdgeInsets.all(14),
                    child: Text('No daily logs yet.',
                        style: AppText.caption.copyWith(color: p.muted)),
                  );
                }
                final chartLogs = list.take(7).toList().reversed.toList();
                final maxSteps = chartLogs.fold<int>(
                    1, (m, l) => (l.steps ?? 0) > m ? (l.steps ?? 0) : m);
                return Column(children: [
                  if (chartLogs.any((l) => (l.steps ?? 0) > 0)) ...[
                    AppCard(
                      padding: const EdgeInsets.all(14),
                      child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(children: [
                              Text('7-day steps', style: AppText.label),
                              const Spacer(),
                              Text('Peak ${_stepsFmt(maxSteps)}',
                                  style: AppText.caption
                                      .copyWith(color: p.muted)),
                            ]),
                            const SizedBox(height: 10),
                            SizedBox(
                              height: 58,
                              child: Row(
                                crossAxisAlignment: CrossAxisAlignment.end,
                                children: [
                                  for (final l in chartLogs)
                                    Expanded(
                                      child: Padding(
                                        padding: const EdgeInsets.symmetric(
                                            horizontal: 4),
                                        child: Column(
                                            mainAxisAlignment:
                                                MainAxisAlignment.end,
                                            children: [
                                              Expanded(
                                                child: Align(
                                                  alignment:
                                                      Alignment.bottomCenter,
                                                  child: FractionallySizedBox(
                                                    heightFactor:
                                                        (l.steps ?? 0) <= 0
                                                            ? 0.08
                                                            : (l.steps! /
                                                                    maxSteps)
                                                                .clamp(
                                                                    0.14, 1.0),
                                                    child: Container(
                                                      decoration: BoxDecoration(
                                                        color: (l.steps ?? 0) >=
                                                                6000
                                                            ? p.good
                                                            : ((l.steps ?? 0) >
                                                                    0
                                                                ? p.action
                                                                : p.surfaceHigh),
                                                        borderRadius:
                                                            BorderRadius
                                                                .circular(4),
                                                      ),
                                                    ),
                                                  ),
                                                ),
                                              ),
                                              const SizedBox(height: 4),
                                              Text('${l.date.day}',
                                                  style: AppText.caption
                                                      .copyWith(
                                                          color: p.muted,
                                                          fontSize: 10.5)),
                                            ]),
                                      ),
                                    ),
                                ],
                              ),
                            ),
                          ]),
                    ),
                    const SizedBox(height: 10),
                  ],
                  AppCard(
                    padding: EdgeInsets.zero,
                    child: Column(children: [
                      for (var i = 0; i < list.length; i++) ...[
                        if (i > 0)
                          Divider(
                              height: 1, indent: 14, endIndent: 14, color: p.line),
                        Padding(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 14, vertical: 10),
                          child: Row(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                SizedBox(
                                  width: 56,
                                  child: Text(shortDate(list[i].date),
                                      style: AppText.bodyStrong
                                          .copyWith(fontSize: 13.5)),
                                ),
                                Expanded(
                                  child: Wrap(
                                      spacing: 6,
                                      runSpacing: 5,
                                      children: [
                                        if (list[i].weightKg != null)
                                          _MetricPill(
                                              text:
                                                  '${_fmtNum(list[i].weightKg)} kg'),
                                        if (list[i].steps != null &&
                                            list[i].steps! > 0)
                                          _MetricPill(
                                              text:
                                                  '${_stepsFmt(list[i].steps!)} steps'),
                                        if (list[i].waterLiters != null &&
                                            list[i].waterLiters! > 0)
                                          _MetricPill(
                                              text:
                                                  '${_fmtNum(list[i].waterLiters)} L',
                                              color: p.water),
                                        if (list[i].sleepHours != null)
                                          _MetricPill(
                                              text:
                                                  '${_fmtNum(list[i].sleepHours)} h sleep'),
                                        if (list[i].energy != null)
                                          _MetricPill(
                                              text:
                                                  'Energy ${list[i].energy}/5'),
                                        if (list[i].mood != null)
                                          _MetricPill(
                                              text: 'Mood ${list[i].mood}/5'),
                                      ]),
                                ),
                              ]),
                        ),
                      ],
                    ]),
                  ),
                ]);
              },
            ),
            const SizedBox(height: 14),
          ],

          if (_filter == _CoachProgFilter.overview ||
              _filter == _CoachProgFilter.recovery) ...[
            const SectionHeader('Pain & discomfort'),
            painReports.when(
              loading: () => const SkeletonBox(height: 80),
              error: (e, _) => ErrorView(
                error: e,
                onRetry: () =>
                    ref.invalidate(clientPainReportsProvider(clientId)),
              ),
              data: (list) => list.isEmpty
                  ? AppCard(
                      padding: const EdgeInsets.all(14),
                      child: Text('No pain or discomfort reports.',
                          style: AppText.caption.copyWith(color: p.muted)),
                    )
                  : Column(children: [
                      for (final r in list.take(6))
                        Padding(
                          padding: const EdgeInsets.only(bottom: 8),
                          child: AppCard(
                            child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(children: [
                                    Expanded(
                                        child: Text(r.bodyArea,
                                            style: AppText.bodyStrong)),
                                    StatusChip(
                                      r.isActive
                                          ? 'Active · ${r.severity}/10'
                                          : 'Resolved',
                                      tone: r.isActive
                                          ? ChipTone.bad
                                          : ChipTone.good,
                                    ),
                                  ]),
                                  const SizedBox(height: 4),
                                  Text(
                                    [
                                      if (r.reportedDate != null)
                                        shortDate(r.reportedDate!),
                                      if (r.exerciseName != null)
                                        r.exerciseName!,
                                    ].join('  ·  '),
                                    style:
                                        AppText.caption.copyWith(color: p.muted),
                                  ),
                                  if ((r.notes ?? '').isNotEmpty) ...[
                                    const SizedBox(height: 6),
                                    Text(r.notes!,
                                        style:
                                            AppText.body.copyWith(fontSize: 13.5)),
                                  ],
                                  if ((r.coachResponse ?? '').isNotEmpty) ...[
                                    const SizedBox(height: 6),
                                    Text('Coach response: ${r.coachResponse!}',
                                        style: AppText.caption
                                            .copyWith(color: p.text)),
                                  ],
                                  if (!o.client.isDeleted) ...[
                                    const SizedBox(height: 4),
                                    Align(
                                      alignment: Alignment.centerRight,
                                      child: TextButton(
                                        onPressed: () => widget.onRespondPain(r),
                                        child: Text(r.isActive
                                            ? 'Respond / Resolve'
                                            : 'Update response'),
                                      ),
                                    ),
                                  ],
                                ]),
                          ),
                        ),
                    ]),
            ),
            const SizedBox(height: 14),
            const SectionHeader('Progress photos'),
            photos.when(
              loading: () => const SkeletonBox(height: 110),
              error: (e, _) => ErrorView(
                error: e,
                onRetry: () => ref.invalidate(clientPhotosProvider(clientId)),
              ),
              data: (list) => list.isEmpty
                  ? AppCard(
                      padding: const EdgeInsets.all(14),
                      child: Text('No progress photos yet.',
                          style: AppText.caption.copyWith(color: p.muted)),
                    )
                  : SizedBox(
                      height: 170,
                      child: ListView.separated(
                        scrollDirection: Axis.horizontal,
                        itemCount: list.length,
                        separatorBuilder: (_, __) => const SizedBox(width: 10),
                        itemBuilder: (_, i) {
                          final ph = list[i];
                          return SizedBox(
                            width: 128,
                            child: AppCard(
                              padding: const EdgeInsets.all(6),
                              child: Column(
                                  crossAxisAlignment:
                                      CrossAxisAlignment.stretch,
                                  children: [
                                    Expanded(
                                      child: ClipRRect(
                                        borderRadius: BorderRadius.circular(8),
                                        child: Image.network(
                                          ph.url,
                                          fit: BoxFit.cover,
                                          errorBuilder: (_, __, ___) => Center(
                                              child: Icon(
                                                  Icons.broken_image_outlined,
                                                  color: p.muted)),
                                        ),
                                      ),
                                    ),
                                    const SizedBox(height: 4),
                                    Text(
                                      '${ph.pose.toLowerCase()}${ph.takenAt != null ? ' · ${shortDate(ph.takenAt!)}' : ''}',
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: AppText.caption.copyWith(
                                          color: p.muted, fontSize: 11.5),
                                    ),
                                  ]),
                            ),
                          );
                        },
                      ),
                    ),
            ),
          ],
        ],
      ),
    );
  }

  Future<void> _openAddMeasurement(
      BuildContext context, String clientId) async {
    final saved = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => _CoachMeasurementSheet(clientId: clientId),
    );
    if (saved == true) {
      ref.invalidate(coachClientMeasurementsProvider(clientId));
      ref.invalidate(
          coachClientWeightProvider((clientId: clientId, days: _days)));
      ref.invalidate(clientOverviewProvider(clientId));
    }
  }
}

class _CoachMeasurementSheet extends ConsumerStatefulWidget {
  const _CoachMeasurementSheet({required this.clientId});
  final String clientId;

  @override
  ConsumerState<_CoachMeasurementSheet> createState() =>
      _CoachMeasurementSheetState();
}

class _CoachMeasurementSheetState
    extends ConsumerState<_CoachMeasurementSheet> {
  final Map<String, TextEditingController> _ctrls = {
    for (final k in Measurement.fields.keys) k: TextEditingController(),
  };
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    for (final c in _ctrls.values) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _save() async {
    final body = <String, dynamic>{
      'measuredAt': formatApiDate(dateOnly(DateTime.now())),
    };
    var count = 0;
    for (final e in _ctrls.entries) {
      final v = double.tryParse(e.value.text.trim().replaceAll(',', '.'));
      if (v != null) {
        body[e.key] = v;
        count++;
      }
    }
    if (count == 0) {
      setState(() => _error = 'Enter at least one measurement.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref
          .read(apiProvider)
          .post('/admin/clients/${widget.clientId}/measurements', body: body);
      if (!mounted) return;
      Haptics.success();
      Navigator.of(context).pop(true);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = ApiException.wrap(e).message;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return SafeArea(
      child: Padding(
        padding: EdgeInsets.fromLTRB(
            16, 0, 16, MediaQuery.viewInsetsOf(context).bottom + 16),
        child: SingleChildScrollView(
          child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text('Add body measurements', style: AppText.title),
                const SizedBox(height: 12),
                Wrap(spacing: 10, runSpacing: 10, children: [
                  for (final e in Measurement.fields.entries)
                    SizedBox(
                      width: (MediaQuery.sizeOf(context).width - 44) / 2,
                      child: TextField(
                        controller: _ctrls[e.key],
                        keyboardType: const TextInputType.numberWithOptions(
                            decimal: true),
                        decoration: InputDecoration(labelText: e.value),
                      ),
                    ),
                ]),
                if (_error != null) ...[
                  const SizedBox(height: 10),
                  Text(_error!, style: AppText.caption.copyWith(color: p.bad)),
                ],
                const SizedBox(height: 14),
                FilledButton(
                  onPressed: _busy ? null : _save,
                  child: Text(_busy ? 'Saving...' : 'Save measurements'),
                ),
              ]),
        ),
      ),
    );
  }
}

class _KpiCell extends StatelessWidget {
  const _KpiCell({
    required this.label,
    required this.value,
    required this.sub,
    required this.subColor,
  });

  final String label, value, sub;
  final Color subColor;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Expanded(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 6),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(label,
              style: AppText.caption.copyWith(color: p.muted, fontSize: 11)),
          const SizedBox(height: 2),
          FittedBox(
            fit: BoxFit.scaleDown,
            alignment: Alignment.centerLeft,
            child: Text(value,
                style: AppText.subtitle.copyWith(fontWeight: FontWeight.w700)),
          ),
          Text(
            sub,
            style: AppText.caption
                .copyWith(color: subColor, fontSize: 11, fontWeight: FontWeight.w600),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
        ]),
      ),
    );
  }
}

class _PillBtn extends StatelessWidget {
  const _PillBtn({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Material(
      color: selected ? p.text : p.surface,
      borderRadius: BorderRadius.circular(18),
      child: InkWell(
        borderRadius: BorderRadius.circular(18),
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 6),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(18),
            border: Border.all(color: selected ? p.text : p.line),
          ),
          child: Text(
            label,
            style: AppText.caption.copyWith(
              color: selected ? p.surface : p.text,
              fontWeight: selected ? FontWeight.w700 : FontWeight.w600,
              fontSize: 12,
            ),
          ),
        ),
      ),
    );
  }
}

class _MiniStat extends StatelessWidget {
  const _MiniStat({required this.label, required this.value});
  final String label, value;
  @override
  Widget build(BuildContext context) => Column(children: [
        Text(value, style: AppText.bodyStrong.copyWith(fontSize: 13.5)),
        Text(label,
            style: AppText.caption
                .copyWith(color: context.palette.muted, fontSize: 11)),
      ]);
}

class _MetricPill extends StatelessWidget {
  const _MetricPill({required this.text, this.color});
  final String text;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: p.surfaceHigh,
        borderRadius: BorderRadius.circular(6),
        border: Border.all(color: p.line.withValues(alpha: 0.85)),
      ),
      child: Text(
        text,
        style: AppText.caption.copyWith(
          fontSize: 11.5,
          color: color ?? p.text,
          fontWeight: FontWeight.w600,
        ),
      ),
    );
  }
}
