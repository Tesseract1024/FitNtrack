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
    final photos = ref.watch(progressPhotosProvider);
    final canWrite = !ref.watch(sessionProvider).isImpersonating;

    return SafeArea(
      bottom: false,
      child: RefreshIndicator(
        onRefresh: () async {
          ref.invalidate(weightTrendProvider);
          ref.invalidate(measurementsProvider);
          ref.invalidate(dailyLogsProvider);
          ref.invalidate(myPainReportsProvider);
          ref.invalidate(progressPhotosProvider);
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
            const SizedBox(height: 20),
            ClientPainReportsSection(canWrite: canWrite),
            const SizedBox(height: 20),
            Text('Progress photos', style: AppText.subtitle),
            const SizedBox(height: 8),
            photos.when(
              loading: () => const SkeletonBox(height: 120),
              error: (e, _) => ErrorView(error: e, onRetry: () => ref.invalidate(progressPhotosProvider)),
              data: (list) => list.isEmpty
                  ? Text('No progress photos yet. Upload photos from the web app.', style: AppText.body.copyWith(color: p.muted))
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
                              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                                Expanded(
                                  child: ClipRRect(
                                    borderRadius: BorderRadius.circular(8),
                                    child: Image.network(
                                      ph.url,
                                      fit: BoxFit.cover,
                                      errorBuilder: (_, __, ___) => Center(child: Icon(Icons.broken_image_outlined, color: p.muted)),
                                    ),
                                  ),
                                ),
                                const SizedBox(height: 6),
                                Row(children: [
                                  Expanded(
                                    child: Text('${ph.pose.toLowerCase()} · ${_fmt(ph.takenAt)}',
                                        maxLines: 1, overflow: TextOverflow.ellipsis, style: AppText.caption.copyWith(color: p.muted)),
                                  ),
                                  if (canWrite)
                                    IconButton(
                                      visualDensity: VisualDensity.compact,
                                      padding: EdgeInsets.zero,
                                      constraints: const BoxConstraints(minWidth: 28, minHeight: 28),
                                      tooltip: 'Delete photo',
                                      icon: Icon(Icons.delete_outline_rounded, size: 18, color: p.bad),
                                      onPressed: () async {
                                        final ok = await showDialog<bool>(
                                          context: ctx,
                                          builder: (d) => AlertDialog(
                                            title: const Text('Delete photo?'),
                                            content: const Text('This removes the progress photo permanently.'),
                                            actions: [
                                              TextButton(onPressed: () => Navigator.of(d).pop(false), child: const Text('Cancel')),
                                              FilledButton(onPressed: () => Navigator.of(d).pop(true), child: const Text('Delete')),
                                            ],
                                          ),
                                        );
                                        if (ok != true) return;
                                        try {
                                          await ref.read(apiProvider).delete('/me/photos/${ph.id}');
                                          ref.invalidate(progressPhotosProvider);
                                        } catch (e) {
                                          if (ctx.mounted) {
                                            ScaffoldMessenger.of(ctx).showSnackBar(SnackBar(content: Text(ApiException.wrap(e).message)));
                                          }
                                        }
                                      },
                                    ),
                                ]),
                              ]),
                            ),
                          );
                        },
                      ),
                    ),
            ),
          ],
        ),
      ),
    );
  }
}
