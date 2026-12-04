import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/common.dart';
import 'data/coach_providers.dart';
import 'widgets/coach_widgets.dart';
import 'widgets/review_sheet.dart';

/// Check-ins waiting for the coach, oldest problems first.
class CoachCheckinsScreen extends ConsumerWidget {
  const CoachCheckinsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = context.palette;
    final queue = ref.watch(reviewQueueProvider);
    final side = math.max(16.0, (MediaQuery.sizeOf(context).width - 760) / 2);

    return SafeArea(
      bottom: false,
      child: RefreshIndicator(
        onRefresh: () async {
          ref.invalidate(reviewQueueProvider);
          ref.invalidate(overviewProvider);
          try {
            await ref.read(reviewQueueProvider.future);
          } catch (_) {}
        },
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: EdgeInsets.fromLTRB(side, 16, side, 24),
          children: [
            Text('Check-ins', style: AppText.display),
            const SizedBox(height: 4),
            Text('Waiting for your review. Tap one to read it and reply.',
                style: AppText.body.copyWith(color: p.muted)),
            const SizedBox(height: 16),
            queue.when(
              loading: () => const Column(children: [
                SkeletonBox(height: 72),
                SizedBox(height: 8),
                SkeletonBox(height: 72)
              ]),
              error: (e, _) => SizedBox(
                  height: 260,
                  child: ErrorView(
                      error: e,
                      onRetry: () => ref.invalidate(reviewQueueProvider))),
              data: (list) => list.isEmpty
                  ? AppCard(
                      child: Row(children: [
                        Icon(Icons.check_circle_rounded, color: p.good),
                        const SizedBox(width: 12),
                        Expanded(
                            child: Text(
                                'All caught up. New check-ins appear here.',
                                style: AppText.body)),
                      ]),
                    )
                  : Column(children: [
                      for (final s in list)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 8),
                          child: AppCard(
                            onTap: () => showReviewSheet(context, s.id),
                            child: Row(children: [
                              Initials(name: s.clientName, size: 42),
                              const SizedBox(width: 12),
                              Expanded(
                                child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(s.clientName,
                                          style: AppText.bodyStrong),
                                      Text(
                                        '${s.templateName}${s.forDate == null ? '' : ', ${shortDate(s.forDate!)}'}',
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: AppText.caption.copyWith(
                                            color: p.muted, fontSize: 13),
                                      ),
                                    ]),
                              ),
                              Text(relativeTime(s.submittedAt, never: ''),
                                  style: AppText.caption
                                      .copyWith(color: p.muted, fontSize: 12)),
                              const SizedBox(width: 4),
                              Icon(Icons.chevron_right_rounded, color: p.muted),
                            ]),
                          ),
                        ),
                    ]),
            ),
          ],
        ),
      ),
    );
  }
}

// ignore: unused_element
const _keep = AppColors.ink;
