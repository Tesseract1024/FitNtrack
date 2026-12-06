import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/api/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/common.dart';
import '../../auth/session_controller.dart';
import 'log_sheets.dart';
import 'pain_reports.dart';
import 'progress_models.dart';
import 'progress_providers.dart';
import 'weight_chart.dart';

const _mon = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec'
];
String _fmt(DateTime d) => '${d.day} ${_mon[d.month - 1]}';
String _kg(double v) =>
    v == v.roundToDouble() ? '${v.toInt()}' : v.toStringAsFixed(1);

String _stepsFmt(int n) {
  final s = n.toString();
  final buf = StringBuffer();
  for (var i = 0; i < s.length; i++) {
    if (i > 0 && (s.length - i) % 3 == 0) buf.write(',');
    buf.write(s[i]);
  }
  return buf.toString();
}

enum _ProgressTab { overview, body, logs, recovery }

class ProgressScreen extends ConsumerStatefulWidget {
  const ProgressScreen({super.key});

  @override
  ConsumerState<ProgressScreen> createState() => _ProgressScreenState();
}

class _ProgressScreenState extends ConsumerState<ProgressScreen> {
  _ProgressTab _tab = _ProgressTab.overview;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final weight = ref.watch(weightTrendProvider);
    final meas = ref.watch(measurementsProvider);
    final logs = ref.watch(dailyLogsProvider);
    final photos = ref.watch(progressPhotosProvider);
    final canWrite = !ref.watch(sessionProvider).isImpersonating;

    final wData = weight.asData?.value;
    final logList = logs.asData?.value ?? const <DailyLog>[];
    final nonEmptyLogs = logList.where((l) =>
        l.weightKg != null ||
        (l.steps != null && l.steps! > 0) ||
        l.sleepHours != null ||
        (l.waterLiters != null && l.waterLiters! > 0) ||
        l.energy != null ||
        l.mood != null ||
        l.soreness != null).toList();

    final recent7 = logList.take(7).toList();
    final stepLogs = recent7.where((l) => l.steps != null && l.steps! > 0).toList();
    final avgSteps = stepLogs.isEmpty
        ? null
        : (stepLogs.fold<int>(0, (s, l) => s + l.steps!) / stepLogs.length).round();
    final waterLogs = recent7.where((l) => l.waterLiters != null && l.waterLiters! > 0).toList();
    final avgWater = waterLogs.isEmpty
        ? null
        : waterLogs.fold<double>(0, (s, l) => s + l.waterLiters!) / waterLogs.length;

    return SafeArea(
      bottom: false,
      child: RefreshIndicator(
        onRefresh: () async {
          ref.invalidate(weightTrendProvider);
          ref.invalidate(measurementsProvider);
          ref.invalidate(dailyLogsProvider);
          ref.invalidate(myPainReportsProvider);
          ref.invalidate(progressPhotosProvider);
          await ref
              .read(weightTrendProvider.future)
              .catchError((_) => const WeightTrend());
        },
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 28),
          children: [
            const ScreenTitle(
              'Progress',
              subtitle: 'Body metrics, daily habits & recovery',
            ),
            const SizedBox(height: 12),
            if (canWrite)
              Row(children: [
                Expanded(
                  child: FilledButton.icon(
                    onPressed: () => showDailyLogSheet(context),
                    icon: const Icon(Icons.add_rounded, size: 18),
                    label: const Text('Log today'),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: () => showMeasurementSheet(context),
                    icon: const Icon(Icons.straighten_rounded, size: 18),
                    label: const Text('Measure'),
                  ),
                ),
              ])
            else
              Text(
                'Logging is off while you view this client\'s account.',
                style: AppText.caption.copyWith(color: p.muted),
              ),
            const SizedBox(height: 12),

            // 3-column KPI summary strip
            _KpiStrip(
              weight: wData,
              avgSteps: avgSteps,
              avgWater: avgWater,
              loggedDays: nonEmptyLogs.take(7).length,
            ),
            const SizedBox(height: 12),

            // Category filter pills
            SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(children: [
                _FilterTab(
                  label: 'Overview',
                  selected: _tab == _ProgressTab.overview,
                  onTap: () => setState(() => _tab = _ProgressTab.overview),
                ),
                const SizedBox(width: 6),
                _FilterTab(
                  label: 'Body & Weight',
                  selected: _tab == _ProgressTab.body,
                  onTap: () => setState(() => _tab = _ProgressTab.body),
                ),
                const SizedBox(width: 6),
                _FilterTab(
                  label: 'Daily Logs',
                  selected: _tab == _ProgressTab.logs,
                  onTap: () => setState(() => _tab = _ProgressTab.logs),
                ),
                const SizedBox(width: 6),
                _FilterTab(
                  label: 'Pain & Photos',
                  selected: _tab == _ProgressTab.recovery,
                  onTap: () => setState(() => _tab = _ProgressTab.recovery),
                ),
              ]),
            ),
            const SizedBox(height: 14),

            if (_tab == _ProgressTab.overview || _tab == _ProgressTab.body) ...[
              _WeightSection(
                weight: weight,
                onRetry: () => ref.invalidate(weightTrendProvider),
              ),
              const SizedBox(height: 14),
            ],

            if (_tab == _ProgressTab.overview || _tab == _ProgressTab.logs) ...[
              _LogsSection(
                logs: logs,
                nonEmptyLogs: nonEmptyLogs,
                canWrite: canWrite,
                showAll: _tab == _ProgressTab.logs,
                onRetry: () => ref.invalidate(dailyLogsProvider),
                onLogTap: () => showDailyLogSheet(context),
              ),
              const SizedBox(height: 14),
            ],

            if (_tab == _ProgressTab.overview || _tab == _ProgressTab.body) ...[
              _MeasurementsSection(
                meas: meas,
                canWrite: canWrite,
                onRetry: () => ref.invalidate(measurementsProvider),
                onAdd: () => showMeasurementSheet(context),
              ),
              const SizedBox(height: 14),
            ],

            if (_tab == _ProgressTab.overview || _tab == _ProgressTab.recovery) ...[
              ClientPainReportsSection(canWrite: canWrite),
              const SizedBox(height: 14),
              _PhotosSection(
                photos: photos,
                canWrite: canWrite,
                onRetry: () => ref.invalidate(progressPhotosProvider),
                onDelete: (ph) => _deletePhoto(context, ph),
              ),
            ],
          ],
        ),
      ),
    );
  }

  Future<void> _deletePhoto(BuildContext ctx, ProgressPhoto ph) async {
    final ok = await showDialog<bool>(
      context: ctx,
      builder: (d) => AlertDialog(
        title: const Text('Delete photo?'),
        content: const Text('This removes the progress photo permanently.'),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(d).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(d).pop(true),
            child: const Text('Delete'),
          ),
        ],
      ),
    );
    if (ok != true) return;
    try {
      await ref.read(apiProvider).delete('/me/photos/${ph.id}');
      ref.invalidate(progressPhotosProvider);
    } catch (e) {
      if (ctx.mounted) {
        ScaffoldMessenger.of(ctx).showSnackBar(
          SnackBar(content: Text(ApiException.wrap(e).message)),
        );
      }
    }
  }
}

class _KpiStrip extends StatelessWidget {
  const _KpiStrip({
    required this.weight,
    required this.avgSteps,
    required this.avgWater,
    required this.loggedDays,
  });

  final WeightTrend? weight;
  final int? avgSteps;
  final double? avgWater;
  final int loggedDays;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final latest = weight?.latest;
    final change = weight?.change;
    final deltaText = change == null
        ? 'No trend'
        : '${change > 0 ? '+' : ''}${_kg(change)} kg';

    return AppCard(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
      child: Row(children: [
        _KpiCell(
          label: 'Weight',
          value: latest == null ? '—' : '${_kg(latest)} kg',
          sub: deltaText,
          subColor: change != null && change != 0 ? p.action : p.muted,
        ),
        Container(width: 1, height: 34, color: p.line),
        _KpiCell(
          label: 'Avg steps',
          value: avgSteps == null ? '—' : _stepsFmt(avgSteps!),
          sub: '$loggedDays/7d logged',
          subColor: p.muted,
        ),
        Container(width: 1, height: 34, color: p.line),
        _KpiCell(
          label: 'Avg water',
          value: avgWater == null ? '—' : '${_kg(avgWater!)} L',
          sub: 'per day',
          subColor: avgWater != null ? p.water : p.muted,
        ),
      ]),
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
        padding: const EdgeInsets.symmetric(horizontal: 8),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(label, style: AppText.caption.copyWith(color: p.muted, fontSize: 11)),
          const SizedBox(height: 2),
          FittedBox(
            fit: BoxFit.scaleDown,
            alignment: Alignment.centerLeft,
            child: Text(value, style: AppText.subtitle.copyWith(fontWeight: FontWeight.w700)),
          ),
          const SizedBox(height: 1),
          Text(
            sub,
            style: AppText.caption.copyWith(color: subColor, fontSize: 11, fontWeight: FontWeight.w600),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
        ]),
      ),
    );
  }
}

class _FilterTab extends StatelessWidget {
  const _FilterTab({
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
      borderRadius: BorderRadius.circular(20),
      child: InkWell(
        borderRadius: BorderRadius.circular(20),
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 7),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(20),
            border: Border.all(color: selected ? p.text : p.line),
          ),
          child: Text(
            label,
            style: AppText.caption.copyWith(
              color: selected ? p.surface : p.text,
              fontWeight: selected ? FontWeight.w700 : FontWeight.w600,
              fontSize: 12.5,
            ),
          ),
        ),
      ),
    );
  }
}

class _WeightSection extends StatelessWidget {
  const _WeightSection({required this.weight, required this.onRetry});
  final AsyncValue<WeightTrend> weight;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return weight.when(
      loading: () => const SkeletonBox(height: 180, radius: 14),
      error: (e, _) => AppCard(child: ErrorView(error: e, onRetry: onRetry)),
      data: (w) => AppCard(
        padding: const EdgeInsets.all(14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            IconTile(icon: Icons.monitor_weight_outlined, color: p.text, size: 32),
            const SizedBox(width: 10),
            Expanded(child: Text('Weight trend', style: AppText.bodyStrong.copyWith(fontSize: 15))),
            if (w.change != null)
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(
                  color: p.surfaceHigh,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: p.line),
                ),
                child: Text(
                  '${w.change! > 0 ? '+' : ''}${_kg(w.change!)} kg',
                  style: AppText.caption.copyWith(fontWeight: FontWeight.w700, fontSize: 11.5),
                ),
              ),
          ]),
          const SizedBox(height: 12),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
            decoration: BoxDecoration(
              color: p.surfaceHigh,
              borderRadius: BorderRadius.circular(AppRadius.control),
            ),
            child: Row(children: [
              _MiniCol(label: 'Start', value: w.start == null ? '—' : '${_kg(w.start!)} kg'),
              Container(width: 1, height: 22, color: p.line),
              _MiniCol(label: 'Current', value: w.latest == null ? '—' : '${_kg(w.latest!)} kg'),
              Container(width: 1, height: 22, color: p.line),
              _MiniCol(label: 'Goal', value: w.goal == null ? '—' : '${_kg(w.goal!)} kg'),
            ]),
          ),
          const SizedBox(height: 12),
          if (w.points.length < 2)
            Container(
              width: double.infinity,
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 14),
              decoration: BoxDecoration(
                color: p.surfaceHigh.withValues(alpha: 0.6),
                borderRadius: BorderRadius.circular(AppRadius.small),
                border: Border.all(color: p.line.withValues(alpha: 0.7)),
              ),
              child: Text(
                'Log your weight on at least two different days to plot your trend line.',
                style: AppText.caption.copyWith(color: p.muted),
              ),
            )
          else ...[
            WeightChart(points: w.points, goal: w.goal),
            if (w.goal != null) ...[
              const SizedBox(height: 6),
              Text('Dashed line = goal (${_kg(w.goal!)} kg)',
                  style: AppText.caption.copyWith(color: p.muted, fontSize: 11.5)),
            ],
          ],
        ]),
      ),
    );
  }
}

class _MiniCol extends StatelessWidget {
  const _MiniCol({required this.label, required this.value});
  final String label, value;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Expanded(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 8),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(label, style: AppText.caption.copyWith(color: p.muted, fontSize: 11)),
          const SizedBox(height: 1),
          Text(value, style: AppText.label.copyWith(fontWeight: FontWeight.w700, fontSize: 13.5)),
        ]),
      ),
    );
  }
}

class _LogsSection extends StatelessWidget {
  const _LogsSection({
    required this.logs,
    required this.nonEmptyLogs,
    required this.canWrite,
    required this.showAll,
    required this.onRetry,
    required this.onLogTap,
  });

  final AsyncValue<List<DailyLog>> logs;
  final List<DailyLog> nonEmptyLogs;
  final bool canWrite, showAll;
  final VoidCallback onRetry, onLogTap;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      SectionHeader(
        'Daily activity & logs',
        action: canWrite
            ? TextButton(
                onPressed: onLogTap,
                style: TextButton.styleFrom(
                  minimumSize: const Size(0, 30),
                  padding: const EdgeInsets.symmetric(horizontal: 8),
                ),
                child: Text('+ Log', style: AppText.caption.copyWith(color: p.action, fontWeight: FontWeight.w700)),
              )
            : null,
      ),
      logs.when(
        loading: () => const SkeletonBox(height: 100),
        error: (e, _) => AppCard(child: ErrorView(error: e, onRetry: onRetry)),
        data: (list) {
          final items = (showAll ? nonEmptyLogs : nonEmptyLogs.take(7)).toList();
          if (items.isEmpty) {
            return AppCard(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 18),
              child: Row(children: [
                IconTile(icon: Icons.event_note_outlined, color: p.muted, size: 32),
                const SizedBox(width: 12),
                Expanded(
                  child: Text(
                    'No daily logs yet. Tap "Log today" to track steps, water, sleep, and mood.',
                    style: AppText.caption.copyWith(color: p.muted),
                  ),
                ),
              ]),
            );
          }

          final chartLogs = list.take(7).toList().reversed.toList();
          final maxSteps = chartLogs.fold<int>(
              1, (m, l) => (l.steps ?? 0) > m ? (l.steps ?? 0) : m);

          return Column(children: [
            if (chartLogs.any((l) => (l.steps ?? 0) > 0)) ...[
              AppCard(
                padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Row(children: [
                    Text('7-day steps', style: AppText.label.copyWith(fontWeight: FontWeight.w700)),
                    const Spacer(),
                    Text('Peak ${_stepsFmt(maxSteps)}', style: AppText.caption.copyWith(color: p.muted, fontSize: 11.5)),
                  ]),
                  const SizedBox(height: 10),
                  SizedBox(
                    height: 62,
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.end,
                      children: [
                        for (final l in chartLogs)
                          Expanded(
                            child: Padding(
                              padding: const EdgeInsets.symmetric(horizontal: 4),
                              child: Column(
                                mainAxisAlignment: MainAxisAlignment.end,
                                children: [
                                  Expanded(
                                    child: Align(
                                      alignment: Alignment.bottomCenter,
                                      child: FractionallySizedBox(
                                        heightFactor: (l.steps ?? 0) <= 0
                                            ? 0.08
                                            : ((l.steps! / maxSteps).clamp(0.14, 1.0)),
                                        child: Container(
                                          decoration: BoxDecoration(
                                            color: (l.steps ?? 0) >= 6000
                                                ? p.good
                                                : ((l.steps ?? 0) > 0 ? p.action : p.surfaceHigh),
                                            borderRadius: BorderRadius.circular(4),
                                          ),
                                        ),
                                      ),
                                    ),
                                  ),
                                  const SizedBox(height: 5),
                                  Text(
                                    '${l.date.day}',
                                    style: AppText.caption.copyWith(color: p.muted, fontSize: 10.5),
                                  ),
                                ],
                              ),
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
                for (var i = 0; i < items.length; i++) ...[
                  if (i > 0) Divider(height: 1, indent: 14, endIndent: 14, color: p.line),
                  Builder(builder: (_) {
                    final l = items[i];
                    return InkWell(
                      onTap: canWrite ? onLogTap : null,
                      child: Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
                        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          SizedBox(
                            width: 56,
                            child: Text(_fmt(l.date), style: AppText.bodyStrong.copyWith(fontSize: 13.5)),
                          ),
                          Expanded(
                            child: Wrap(
                              spacing: 6,
                              runSpacing: 5,
                              children: [
                                if (l.weightKg != null)
                                  _MetricChip(text: '${_kg(l.weightKg!)} kg'),
                                if (l.steps != null && l.steps! > 0)
                                  _MetricChip(text: '${_stepsFmt(l.steps!)} steps'),
                                if (l.waterLiters != null && l.waterLiters! > 0)
                                  _MetricChip(text: '${_kg(l.waterLiters!)} L water', color: p.water),
                                if (l.sleepHours != null)
                                  _MetricChip(text: '${_kg(l.sleepHours!)} h sleep'),
                                if (l.mood != null)
                                  _MetricChip(text: 'Mood ${l.mood}/5'),
                                if (l.energy != null)
                                  _MetricChip(text: 'Energy ${l.energy}/5'),
                              ],
                            ),
                          ),
                        ]),
                      ),
                    );
                  }),
                ],
              ]),
            ),
          ]);
        },
      ),
    ]);
  }
}

class _MetricChip extends StatelessWidget {
  const _MetricChip({required this.text, this.color});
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

class _MeasurementsSection extends StatelessWidget {
  const _MeasurementsSection({
    required this.meas,
    required this.canWrite,
    required this.onRetry,
    required this.onAdd,
  });

  final AsyncValue<List<Measurement>> meas;
  final bool canWrite;
  final VoidCallback onRetry, onAdd;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      SectionHeader(
        'Body measurements',
        action: canWrite
            ? TextButton(
                onPressed: onAdd,
                style: TextButton.styleFrom(
                  minimumSize: const Size(0, 30),
                  padding: const EdgeInsets.symmetric(horizontal: 8),
                ),
                child: Text('+ Add', style: AppText.caption.copyWith(color: p.action, fontWeight: FontWeight.w700)),
              )
            : null,
      ),
      meas.when(
        loading: () => const SkeletonBox(height: 80),
        error: (e, _) => AppCard(child: ErrorView(error: e, onRetry: onRetry)),
        data: (list) => list.isEmpty
            ? AppCard(
                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 16),
                child: Row(children: [
                  IconTile(icon: Icons.straighten_rounded, color: p.text, size: 32),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Text(
                      'No body measurements yet. Track waist, chest, arms & body fat.',
                      style: AppText.caption.copyWith(color: p.muted),
                    ),
                  ),
                ]),
              )
            : AppCard(
                padding: EdgeInsets.zero,
                child: Column(children: [
                  for (var i = 0; i < list.take(5).length; i++) ...[
                    if (i > 0) Divider(height: 1, indent: 14, endIndent: 14, color: p.line),
                    Builder(builder: (_) {
                      final m = list[i];
                      return Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text(_fmt(m.date), style: AppText.bodyStrong.copyWith(fontSize: 13.5)),
                          const SizedBox(height: 6),
                          Wrap(
                            spacing: 6,
                            runSpacing: 5,
                            children: [
                              for (final e in m.values.entries)
                                _MetricChip(
                                  text: '${Measurement.fields[e.key]!.split(' (').first}: ${_kg(e.value)}',
                                ),
                            ],
                          ),
                        ]),
                      );
                    }),
                  ],
                ]),
              ),
      ),
    ]);
  }
}

class _PhotosSection extends StatelessWidget {
  const _PhotosSection({
    required this.photos,
    required this.canWrite,
    required this.onRetry,
    required this.onDelete,
  });

  final AsyncValue<List<ProgressPhoto>> photos;
  final bool canWrite;
  final VoidCallback onRetry;
  final Future<void> Function(ProgressPhoto ph) onDelete;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      const SectionHeader('Progress photos'),
      photos.when(
        loading: () => const SkeletonBox(height: 120),
        error: (e, _) => AppCard(child: ErrorView(error: e, onRetry: onRetry)),
        data: (list) => list.isEmpty
            ? AppCard(
                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 16),
                child: Row(children: [
                  IconTile(icon: Icons.photo_library_outlined, color: p.muted, size: 32),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Text(
                      'No progress photos yet. Upload photos from the web portal to compare check-ins.',
                      style: AppText.caption.copyWith(color: p.muted),
                    ),
                  ),
                ]),
              )
            : SizedBox(
                height: 196,
                child: ListView.separated(
                  scrollDirection: Axis.horizontal,
                  itemCount: list.length,
                  separatorBuilder: (_, __) => const SizedBox(width: 10),
                  itemBuilder: (ctx, i) {
                    final ph = list[i];
                    return SizedBox(
                      width: 140,
                      child: AppCard(
                        padding: const EdgeInsets.all(6),
                        child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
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
                              const SizedBox(height: 6),
                              Row(children: [
                                Expanded(
                                  child: Text(
                                      '${ph.pose.toLowerCase()} · ${_fmt(ph.takenAt)}',
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: AppText.caption
                                          .copyWith(color: p.muted)),
                                ),
                                if (canWrite)
                                  IconButton(
                                    visualDensity: VisualDensity.compact,
                                    padding: EdgeInsets.zero,
                                    constraints: const BoxConstraints(
                                        minWidth: 28, minHeight: 28),
                                    tooltip: 'Delete photo',
                                    icon: Icon(
                                        Icons.delete_outline_rounded,
                                        size: 18,
                                        color: p.bad),
                                    onPressed: () => onDelete(ph),
                                  ),
                              ]),
                            ]),
                      ),
                    );
                  },
                ),
              ),
      ),
    ]);
  }
}
