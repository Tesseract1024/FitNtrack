import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/common.dart';
import '../../auth/session_controller.dart';
import 'log_sheets.dart';
import 'progress_models.dart';
import 'progress_providers.dart';
import 'weight_chart.dart';

const _mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
String _fmt(DateTime d) => '${d.day} ${_mon[d.month - 1]}';
String _kg(double v) => v == v.roundToDouble() ? '${v.toInt()}' : v.toStringAsFixed(1);

class ProgressScreen extends ConsumerWidget {
  const ProgressScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = context.palette;
    final weight = ref.watch(weightTrendProvider);
    final meas = ref.watch(measurementsProvider);
    final logs = ref.watch(dailyLogsProvider);
    final canWrite = !ref.watch(sessionProvider).isImpersonating;

    return SafeArea(
      bottom: false,
      child: RefreshIndicator(
        onRefresh: () async {
          ref.invalidate(weightTrendProvider);
          ref.invalidate(measurementsProvider);
          ref.invalidate(dailyLogsProvider);
          await ref.read(weightTrendProvider.future).catchError((_) => const WeightTrend());
        },
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
          children: [
            const ScreenTitle('Progress', subtitle: 'Weight, measurements and how you feel'),
            const SizedBox(height: 16),
            if (canWrite)
              Row(children: [
                Expanded(
                  child: FilledButton.icon(
                    onPressed: () => showDailyLogSheet(context),
                    icon: const Icon(Icons.add_rounded),
                    label: const Text('Log today'),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: () => showMeasurementSheet(context),
                    icon: const Icon(Icons.straighten_rounded),
                    label: const Text('Measure'),
                  ),
                ),
              ])
            else
              Text('Logging is off while you view this client\'s account.', style: AppText.caption.copyWith(color: p.muted)),
            const SizedBox(height: 16),
            weight.when(
              loading: () => const SkeletonBox(height: 240, radius: 14),
              error: (e, _) => AppCard(child: ErrorView(error: e, onRetry: () => ref.invalidate(weightTrendProvider))),
              data: (w) => AppCard(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('Weight', style: AppText.bodyStrong.copyWith(color: p.muted)),
                  const SizedBox(height: 4),
                  Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
                    Text(w.latest == null ? '--' : _kg(w.latest!), style: AppText.number),
                    const SizedBox(width: 6),
                    Padding(padding: const EdgeInsets.only(bottom: 6), child: Text('kg', style: AppText.body.copyWith(color: p.muted))),
                    const Spacer(),
                    if (w.change != null)
                      Text('${w.change! > 0 ? '+' : ''}${_kg(w.change!)} kg since start', style: AppText.caption.copyWith(color: p.muted)),
                  ]),
                  const SizedBox(height: 12),
                  if (w.points.length < 2)
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 24),
                      child: Text('Log your weight on two different days to see a trend.', style: AppText.body.copyWith(color: p.muted)),
                    )
                  else
                    WeightChart(points: w.points, goal: w.goal),
                  if (w.goal != null) ...[
                    const SizedBox(height: 8),
                    Text('Goal ${_kg(w.goal!)} kg (dashed line)', style: AppText.caption.copyWith(color: p.muted)),
                  ],
                ]),
              ),
            ),
            const SizedBox(height: 20),
            Text('Recent days', style: AppText.subtitle),
            const SizedBox(height: 8),
            logs.when(
              loading: () => const SkeletonBox(height: 80),
              error: (e, _) => ErrorView(error: e, onRetry: () => ref.invalidate(dailyLogsProvider)),
              data: (list) => list.isEmpty
                  ? Text('No daily logs yet.', style: AppText.body.copyWith(color: p.muted))
                  : Column(children: [
                      for (final l in list.take(7))
                        Padding(
                          padding: const EdgeInsets.only(bottom: 8),
                          child: AppCard(
                            padding: const EdgeInsets.all(12),
                            child: Row(children: [
                              SizedBox(width: 56, child: Text(_fmt(l.date), style: AppText.bodyStrong)),
                              Expanded(
                                child: Text(
                                  [
                                    if (l.weightKg != null) '${_kg(l.weightKg!)} kg',
                                    if (l.steps != null) '${l.steps} steps',
                                    if (l.sleepHours != null) '${_kg(l.sleepHours!)} h sleep',
                                    if (l.waterLiters != null && l.waterLiters! > 0) '${_kg(l.waterLiters!)} L water',
                                  ].join('  ·  '),
                                  style: AppText.caption.copyWith(color: p.muted),
                                ),
                              ),
                            ]),
                          ),
                        ),
                    ]),
            ),
            const SizedBox(height: 20),
            Text('Measurements', style: AppText.subtitle),
            const SizedBox(height: 8),
            meas.when(
              loading: () => const SkeletonBox(height: 80),
              error: (e, _) => ErrorView(error: e, onRetry: () => ref.invalidate(measurementsProvider)),
              data: (list) => list.isEmpty
                  ? Text('No measurements yet.', style: AppText.body.copyWith(color: p.muted))
                  : Column(children: [
                      for (final m in list.take(5))
                        Padding(
                          padding: const EdgeInsets.only(bottom: 8),
                          child: AppCard(
                            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                              Text(_fmt(m.date), style: AppText.bodyStrong),
                              const SizedBox(height: 4),
                              Text(
                                m.values.entries.map((e) => '${Measurement.fields[e.key]!.split(' (').first} ${_kg(e.value)}').join('  ·  '),
                                style: AppText.caption.copyWith(color: p.muted),
                              ),
                            ]),
                          ),
                        ),
                    ]),
            ),
            const SizedBox(height: 12),
            Text('Progress photos will appear here once photo storage is switched on.', style: AppText.caption.copyWith(color: p.muted)),
          ],
        ),
      ),
    );
  }
}
