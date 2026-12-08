import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/dates.dart';
import '../../core/utils/json.dart';
import '../../core/widgets/common.dart';
import '../auth/session_controller.dart';
import 'data/coach_providers.dart';
import 'widgets/checkin_form_sheet.dart';
import 'widgets/coach_widgets.dart';
import 'widgets/review_sheet.dart';

enum _CheckinsTab { review, all, forms }

/// Coach Check-ins tab: review queue, submission history, and check-in form builder.
class CoachCheckinsScreen extends ConsumerStatefulWidget {
  const CoachCheckinsScreen({super.key});

  @override
  ConsumerState<CoachCheckinsScreen> createState() =>
      _CoachCheckinsScreenState();
}

class _CoachCheckinsScreenState extends ConsumerState<CoachCheckinsScreen> {
  _CheckinsTab _tab = _CheckinsTab.review;
  bool _showInactive = false;

  Future<void> _openNewForm() async {
    final saved = await showCheckinFormEditor(context);
    if (saved == true && mounted) {
      setState(() => _tab = _CheckinsTab.forms);
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final queue = ref.watch(reviewQueueProvider);
    final side = math.max(16.0, (MediaQuery.sizeOf(context).width - 760) / 2);
    final queueCount = queue.asData?.value.length ?? 0;

    return SafeArea(
      bottom: false,
      child: RefreshIndicator(
        onRefresh: () async {
          ref.invalidate(reviewQueueProvider);
          ref.invalidate(coachAllSubmissionsProvider);
          ref.invalidate(coachTemplatesProvider);
          ref.invalidate(overviewProvider);
          try {
            await ref.read(reviewQueueProvider.future);
          } catch (_) {}
        },
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: EdgeInsets.fromLTRB(side, 12, side, 28),
          children: [
            Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
              Expanded(
                child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('Check-ins', style: AppText.display),
                      const SizedBox(height: 2),
                      Text(
                        'Review client replies and manage check-in forms.',
                        style: AppText.caption.copyWith(color: p.muted),
                      ),
                    ]),
              ),
              const SizedBox(width: 10),
              FilledButton.icon(
                onPressed: _openNewForm,
                style: FilledButton.styleFrom(
                  minimumSize: const Size(0, 38),
                  padding: const EdgeInsets.symmetric(horizontal: 14),
                ),
                icon: const Icon(Icons.add_rounded, size: 18),
                label: const Text('New form'),
              ),
            ]),
            const SizedBox(height: 14),
            SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(children: [
                _TabPill(
                  label: queueCount > 0 ? 'To review ($queueCount)' : 'To review',
                  selected: _tab == _CheckinsTab.review,
                  onTap: () => setState(() => _tab = _CheckinsTab.review),
                ),
                const SizedBox(width: 6),
                _TabPill(
                  label: 'All check-ins',
                  selected: _tab == _CheckinsTab.all,
                  onTap: () => setState(() => _tab = _CheckinsTab.all),
                ),
                const SizedBox(width: 6),
                _TabPill(
                  label: 'Forms',
                  selected: _tab == _CheckinsTab.forms,
                  onTap: () => setState(() => _tab = _CheckinsTab.forms),
                ),
              ]),
            ),
            const SizedBox(height: 14),
            if (_tab == _CheckinsTab.review) _ReviewQueueBody(queue: queue),
            if (_tab == _CheckinsTab.all) const _AllSubmissionsBody(),
            if (_tab == _CheckinsTab.forms)
              _FormsBody(
                showInactive: _showInactive,
                onToggleInactive: (v) => setState(() => _showInactive = v),
                onCreateNew: _openNewForm,
              ),
          ],
        ),
      ),
    );
  }
}

class _TabPill extends StatelessWidget {
  const _TabPill({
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
        onTap: () {
          Haptics.tap();
          onTap();
        },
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

class _ReviewQueueBody extends ConsumerWidget {
  const _ReviewQueueBody({required this.queue});
  final AsyncValue<List<dynamic>> queue;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = context.palette;
    return queue.when(
      loading: () => const Column(children: [
        SkeletonBox(height: 72),
        SizedBox(height: 8),
        SkeletonBox(height: 72),
      ]),
      error: (e, _) => SizedBox(
        height: 220,
        child: ErrorView(
          error: e,
          onRetry: () => ref.invalidate(reviewQueueProvider),
        ),
      ),
      data: (list) => list.isEmpty
          ? AppCard(
              child: Row(children: [
                Icon(Icons.check_circle_rounded, color: p.good),
                const SizedBox(width: 12),
                Expanded(
                  child: Text(
                    'All caught up. New check-ins appear here.',
                    style: AppText.body,
                  ),
                ),
              ]),
            )
          : Column(children: [
              for (final s in list)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: AppCard(
                    onTap: () => showReviewSheet(context, s.id),
                    child: Row(children: [
                      Initials(name: s.clientName, size: 40),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(s.clientName, style: AppText.bodyStrong),
                              Text(
                                '${s.templateName}${s.forDate == null ? '' : ', ${shortDate(s.forDate!)}'}',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: AppText.caption.copyWith(color: p.muted),
                              ),
                            ]),
                      ),
                      Text(
                        relativeTime(s.submittedAt, never: ''),
                        style: AppText.caption
                            .copyWith(color: p.muted, fontSize: 11.5),
                      ),
                      const SizedBox(width: 4),
                      Icon(Icons.chevron_right_rounded, color: p.muted),
                    ]),
                  ),
                ),
            ]),
    );
  }
}

class _AllSubmissionsBody extends ConsumerWidget {
  const _AllSubmissionsBody();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = context.palette;
    final q = ref.watch(coachAllSubmissionsProvider);
    return q.when(
      loading: () => const Column(children: [
        SkeletonBox(height: 72),
        SizedBox(height: 8),
        SkeletonBox(height: 72),
      ]),
      error: (e, _) => ErrorView(
        error: e,
        onRetry: () => ref.invalidate(coachAllSubmissionsProvider),
      ),
      data: (list) => list.isEmpty
          ? AppCard(
              child: Text(
                'No check-in submissions yet. Clients submit check-ins from their app.',
                style: AppText.body.copyWith(color: p.muted),
              ),
            )
          : Column(children: [
              for (final s in list) ...[
                Builder(builder: (_) {
                  final id = js(s['id']) ?? '';
                  final client = jmap(s['client']);
                  final template = jmap(s['template']);
                  final clientName = js(client?['fullName']) ?? 'Client';
                  final templateName = js(template?['name']) ?? 'Check-in';
                  final reviewed = s['reviewedAt'] != null;
                  final forDateRaw = js(s['forDate']);
                  final forDate =
                      forDateRaw == null ? null : parseDateOnly(forDateRaw);
                  return Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: AppCard(
                      onTap: id.isEmpty ? null : () => showReviewSheet(context, id),
                      child: Row(children: [
                        Initials(name: clientName, size: 38),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(clientName, style: AppText.bodyStrong),
                                Text(
                                  '$templateName${forDate == null ? '' : ' · ${shortDate(forDate)}'}',
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style:
                                      AppText.caption.copyWith(color: p.muted),
                                ),
                              ]),
                        ),
                        Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 8, vertical: 3),
                          decoration: BoxDecoration(
                            color: (reviewed ? p.good : p.dueText)
                                .withValues(alpha: 0.12),
                            borderRadius: BorderRadius.circular(12),
                          ),
                          child: Text(
                            reviewed ? 'Reviewed' : 'Needs review',
                            style: AppText.caption.copyWith(
                              color: reviewed ? p.good : p.dueText,
                              fontWeight: FontWeight.w700,
                              fontSize: 11,
                            ),
                          ),
                        ),
                      ]),
                    ),
                  );
                }),
              ],
            ]),
    );
  }
}

class _FormsBody extends ConsumerWidget {
  const _FormsBody({
    required this.showInactive,
    required this.onToggleInactive,
    required this.onCreateNew,
  });

  final bool showInactive;
  final ValueChanged<bool> onToggleInactive;
  final VoidCallback onCreateNew;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = context.palette;
    final q = ref.watch(coachTemplatesProvider(showInactive));

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(mainAxisAlignment: MainAxisAlignment.end, children: [
          FilterChip(
            label: const Text('Show inactive'),
            selected: showInactive,
            onSelected: onToggleInactive,
          ),
        ]),
        const SizedBox(height: 8),
        q.when(
          loading: () => const Column(children: [
            SkeletonBox(height: 84),
            SizedBox(height: 8),
            SkeletonBox(height: 84),
          ]),
          error: (e, _) => ErrorView(
            error: e,
            onRetry: () => ref.invalidate(coachTemplatesProvider(showInactive)),
          ),
          data: (list) => list.isEmpty
              ? AppCard(
                  padding: const EdgeInsets.all(20),
                  child: Column(children: [
                    IconTile(
                        icon: Icons.fact_check_outlined,
                        color: p.text,
                        size: 40),
                    const SizedBox(height: 10),
                    Text('No check-in forms yet', style: AppText.bodyStrong),
                    const SizedBox(height: 4),
                    Text(
                      'Create a weekly or monthly form for your clients to fill out.',
                      textAlign: TextAlign.center,
                      style: AppText.caption.copyWith(color: p.muted),
                    ),
                    const SizedBox(height: 14),
                    FilledButton.icon(
                      onPressed: onCreateNew,
                      icon: const Icon(Icons.add_rounded, size: 18),
                      label: const Text('Create a form'),
                    ),
                  ]),
                )
              : Column(children: [
                  for (final t in list)
                    Builder(builder: (_) {
                      final id = js(t['id']) ?? '';
                      final name = js(t['name']) ?? 'Form';
                      final freq =
                          js(t['frequency']) == 'WEEKLY' ? 'Weekly' : 'Monthly';
                      final isDefault = t['isDefault'] == true;
                      final isActive = t['isActive'] != false;
                      final qCount = jlist(t['questions']).length;
                      final countMap = jmap(t['_count']);
                      final assignments = ji(countMap?['assignments']) ?? 0;
                      final submissions = ji(countMap?['submissions']) ?? 0;

                      return Padding(
                        padding: const EdgeInsets.only(bottom: 10),
                        child: AppCard(
                          onTap: () => showCheckinFormEditor(context, existing: t),
                          padding: const EdgeInsets.all(14),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(children: [
                                Expanded(
                                  child: Text(name,
                                      style: AppText.bodyStrong
                                          .copyWith(fontSize: 15)),
                                ),
                                Container(
                                  padding: const EdgeInsets.symmetric(
                                      horizontal: 8, vertical: 3),
                                  decoration: BoxDecoration(
                                    color: p.surfaceHigh,
                                    borderRadius: BorderRadius.circular(10),
                                    border: Border.all(color: p.line),
                                  ),
                                  child: Text(
                                    freq,
                                    style: AppText.caption.copyWith(
                                      fontSize: 11,
                                      fontWeight: FontWeight.w700,
                                    ),
                                  ),
                                ),
                                if (!isActive) ...[
                                  const SizedBox(width: 6),
                                  Container(
                                    padding: const EdgeInsets.symmetric(
                                        horizontal: 8, vertical: 3),
                                    decoration: BoxDecoration(
                                      color: p.bad.withValues(alpha: 0.1),
                                      borderRadius: BorderRadius.circular(10),
                                    ),
                                    child: Text(
                                      'Inactive',
                                      style: AppText.caption.copyWith(
                                        fontSize: 11,
                                        color: p.bad,
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                  ),
                                ],
                              ]),
                              const SizedBox(height: 6),
                              Text(
                                '$qCount ${qCount == 1 ? 'question' : 'questions'} · '
                                '${isDefault ? 'Every client' : '$assignments ${assignments == 1 ? 'client' : 'clients'}'} · '
                                '$submissions ${submissions == 1 ? 'reply' : 'replies'}',
                                style:
                                    AppText.caption.copyWith(color: p.muted),
                              ),
                              const SizedBox(height: 10),
                              Row(children: [
                                OutlinedButton.icon(
                                  onPressed: () => showCheckinFormEditor(
                                      context,
                                      existing: t),
                                  style: OutlinedButton.styleFrom(
                                    minimumSize: const Size(0, 34),
                                    padding: const EdgeInsets.symmetric(
                                        horizontal: 12),
                                  ),
                                  icon: const Icon(Icons.edit_outlined, size: 15),
                                  label: const Text('Edit'),
                                ),
                                const SizedBox(width: 8),
                                if (!isDefault && isActive)
                                  OutlinedButton.icon(
                                    onPressed: () => showAssignTemplateSheet(
                                      context,
                                      templateId: id,
                                      templateName: name,
                                    ),
                                    style: OutlinedButton.styleFrom(
                                      minimumSize: const Size(0, 34),
                                      padding: const EdgeInsets.symmetric(
                                          horizontal: 12),
                                    ),
                                    icon: const Icon(Icons.person_add_outlined,
                                        size: 15),
                                    label: const Text('Assign'),
                                  ),
                                if (!isActive)
                                  TextButton(
                                    onPressed: () async {
                                      await ref.read(apiProvider).patch(
                                        '/admin/checkins/templates/$id',
                                        body: {'isActive': true},
                                      );
                                      ref.invalidate(coachTemplatesProvider);
                                    },
                                    child: const Text('Reactivate'),
                                  ),
                              ]),
                            ],
                          ),
                        ),
                      );
                    }),
                ]),
        ),
      ],
    );
  }
}

// ignore: unused_element
const _keep = AppColors.ink;
