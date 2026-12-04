import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/utils/dates.dart';
import '../../../core/utils/json.dart';
import '../../../core/widgets/demo_video.dart';
import '../../../core/widgets/common.dart';
import '../../../core/widgets/exercise_file.dart';
import '../../auth/session_controller.dart';
import '../data/client_logic.dart';
import '../models/client_models.dart';
import '../progress/progress_models.dart';
import '../progress/weight_chart.dart';

final exerciseDetailProvider = FutureProvider.autoDispose
    .family<Map<String, dynamic>, String>((ref, id) async {
  final r = await ref.watch(apiProvider).get('/me/exercises/$id');
  return r.map;
});

final exerciseHistoryProvider = FutureProvider.autoDispose
    .family<Map<String, dynamic>, String>((ref, id) async {
  final r = await ref.watch(apiProvider).get('/me/exercises/$id/history');
  return r.map;
});

/// Demo video, how-to and the client's own history for one exercise.
class ExerciseDetailScreen extends ConsumerWidget {
  const ExerciseDetailScreen(
      {super.key, required this.exerciseId, this.preview});
  final String exerciseId;
  final ExerciseRef? preview;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = context.palette;
    final detail = ref.watch(exerciseDetailProvider(exerciseId));
    final history = ref.watch(exerciseHistoryProvider(exerciseId));
    final width = MediaQuery.of(context).size.width;
    final d = detail.asData?.value;
    final name = js(d?['name']) ?? preview?.name ?? 'Exercise';
    final thumb = js(d?['thumbnailUrl']) ?? preview?.thumbnailUrl;
    final demo = js(d?['videoUrl']) ?? preview?.demoUrl;
    final demoId = js(d?['youtubeVideoId']) ?? preview?.youtubeVideoId;
    final file = jmap(d?['attachment']);
    final fileName = js(file?['name']) ?? preview?.attachmentName;
    final fileMime = js(file?['mimeType']) ?? preview?.attachmentMime;

    return Scaffold(
      appBar: AppBar(),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 32),
        children: [
          Center(
            child: GestureDetector(
              onTap: demo == null
                  ? null
                  : () => playDemo(context,
                      title: name, videoId: demoId, url: demo),
              child: ExerciseThumb(
                url: thumb,
                size: (width - 32).clamp(200.0, 420.0),
                heroTag: 'ex-$exerciseId',
                showPlay: demo != null,
              ),
            ),
          ),
          const SizedBox(height: 16),
          Text(name, style: AppText.title),
          const SizedBox(height: 8),
          Wrap(spacing: 8, runSpacing: 4, children: [
            if ((js(d?['muscleGroup']) ?? preview?.muscleGroup) != null)
              Chip(
                  label: Text(
                      _pretty(js(d?['muscleGroup']) ?? preview!.muscleGroup!))),
            if ((js(d?['equipment']) ?? preview?.equipment) != null)
              Chip(label: Text(js(d?['equipment']) ?? preview!.equipment!)),
          ]),
          if (demo != null) ...[
            const SizedBox(height: 12),
            FilledButton.icon(
              onPressed: () =>
                  playDemo(context, title: name, videoId: demoId, url: demo),
              icon: const Icon(Icons.play_arrow_rounded),
              label: const Text('Watch demo'),
            ),
          ],
          if (fileName != null) ...[
            const SizedBox(height: 12),
            ExerciseFileCard(
                exerciseId: exerciseId,
                name: fileName,
                mimeType: fileMime,
                exerciseName: name),
          ],
          const SizedBox(height: 20),
          detail.when(
            loading: () => const Column(children: [
              SkeletonBox(height: 16),
              SizedBox(height: 8),
              SkeletonBox(height: 16)
            ]),
            error: (e, _) => ErrorView(
                error: e,
                onRetry: () =>
                    ref.invalidate(exerciseDetailProvider(exerciseId))),
            data: (m) =>
                Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              if (js(m['description']) != null) ...[
                Text(js(m['description'])!, style: AppText.body),
                const SizedBox(height: 12)
              ],
              if (js(m['instructions']) != null) ...[
                Text('How to', style: AppText.subtitle),
                const SizedBox(height: 6),
                Text(js(m['instructions'])!, style: AppText.body),
              ],
            ]),
          ),
          const SizedBox(height: 24),
          Text('Your history', style: AppText.subtitle),
          const SizedBox(height: 8),
          history.when(
            loading: () => const SkeletonBox(height: 60),
            error: (e, _) => Text('History is not available right now.',
                style: AppText.body.copyWith(color: p.muted)),
            data: (h) {
              final best = jmap(h['best']);
              final sessions = jlist(h['sessions']);
              if (best == null && sessions.isEmpty) {
                return Text(
                    'No sets logged yet. Your numbers will show up here.',
                    style: AppText.body.copyWith(color: p.muted));
              }
              final e1rmPoints = <WeightPoint>[];
              for (final s in sessions.reversed) {
                final dt = DateTime.tryParse(js(s['date']) ?? '');
                if (dt == null) continue;
                var top = 0.0;
                for (final x in jlist(s['sets'])) {
                  final w = jd(x['weightKg']) ?? 0;
                  final r = ji(x['reps']) ?? 0;
                  if (w <= 0 || r <= 0) continue;
                  final est = r == 1 ? w : w * (1 + r / 30.0);
                  if (est > top) top = est;
                }
                if (top > 0) e1rmPoints.add(WeightPoint(dt, top));
              }
              return Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    if (best != null)
                      AppCard(
                        child: Row(children: [
                          Icon(Icons.emoji_events_rounded, color: p.celebrate),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Text(
                              'Best set: ${formatKg(jd(best['weightKg']))} kg × ${ji(best['reps'])}\nEstimated 1RM ${formatKg(jd(best['estimated1Rm']))} kg',
                              style: AppText.body,
                            ),
                          ),
                        ]),
                      ),
                    if (e1rmPoints.length >= 2) ...[
                      const SizedBox(height: 12),
                      AppCard(
                        child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text('Estimated 1RM progression (kg)',
                                  style:
                                      AppText.caption.copyWith(color: p.muted)),
                              const SizedBox(height: 8),
                              WeightChart(points: e1rmPoints, height: 140),
                            ]),
                      ),
                    ],
                    const SizedBox(height: 8),
                    for (final s in sessions.take(6))
                      Padding(
                        padding: const EdgeInsets.symmetric(vertical: 4),
                        child: Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              SizedBox(
                                  width: 86,
                                  child: Text(_shortDate(js(s['date'])),
                                      style: AppText.caption
                                          .copyWith(color: p.muted))),
                              Expanded(
                                child: Text(
                                  jlist(s['sets'])
                                      .map((x) =>
                                          '${formatKg(jd(x['weightKg']))}×${ji(x['reps']) ?? '-'}')
                                      .join('   '),
                                  style: AppText.body,
                                ),
                              ),
                            ]),
                      ),
                  ]);
            },
          ),
        ],
      ),
    );
  }

  static String _pretty(String s) =>
      s.isEmpty ? s : s[0] + s.substring(1).toLowerCase().replaceAll('_', ' ');

  static String _shortDate(String? iso) {
    if (iso == null) return '';
    final d = parseDateOnly(iso);
    const m = [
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
    return '${d.day} ${m[d.month - 1]}';
  }
}
