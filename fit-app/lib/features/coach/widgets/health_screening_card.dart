import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/api/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/utils/json.dart';
import '../../../core/widgets/common.dart';
import '../../auth/session_controller.dart';

final coachClientScreeningsProvider = FutureProvider.autoDispose
    .family<Map<String, dynamic>?, String>((ref, clientId) async {
  final res =
      await ref.watch(apiProvider).get('/admin/clients/$clientId/health-screenings');
  return jmap(res.data);
});

class CoachHealthScreeningCard extends ConsumerWidget {
  const CoachHealthScreeningCard({super.key, required this.clientId});
  final String clientId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = context.palette;
    final q = ref.watch(coachClientScreeningsProvider(clientId));

    return q.when(
      loading: () => const SkeletonBox(height: 86),
      error: (_, __) => const SizedBox.shrink(),
      data: (data) {
        if (data == null) return const SizedBox.shrink();
        final latest = jmap(data['latestSubmission']);
        final status = js(latest?['status']) ?? js(data['status']) ?? 'REQUIRED';
        final submissionId = js(latest?['id']);
        final flagged = jlist(latest?['flaggedQuestions']).length;
        final notes = js(latest?['coachReviewNotes']) ?? '';

        final (label, color) = switch (status) {
          'CLEARED' => ('Cleared', p.good),
          'AWAITING_MEDICAL_CLEARANCE' => ('Medical clearance', p.dueText),
          'NEEDS_FOLLOW_UP' => ('Needs follow-up', p.dueText),
          'DECLINED' => ('Declined', p.bad),
          _ => ('Pending', p.muted),
        };

        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const SectionHeader('Health screening'),
            AppCard(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(children: [
                    IconTile(
                      icon: Icons.health_and_safety_outlined,
                      color: color,
                      size: 34,
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(children: [
                              Text('PAR-Q Screening', style: AppText.bodyStrong),
                              const SizedBox(width: 8),
                              Container(
                                padding: const EdgeInsets.symmetric(
                                    horizontal: 8, vertical: 2),
                                decoration: BoxDecoration(
                                  color: color.withValues(alpha: 0.12),
                                  borderRadius: BorderRadius.circular(12),
                                ),
                                child: Text(
                                  label,
                                  style: AppText.caption.copyWith(
                                    color: color,
                                    fontWeight: FontWeight.w700,
                                    fontSize: 11,
                                  ),
                                ),
                              ),
                            ]),
                            const SizedBox(height: 2),
                            Text(
                              latest == null
                                  ? 'Client has not submitted the screening yet.'
                                  : flagged > 0
                                      ? '$flagged flagged ${flagged == 1 ? 'item' : 'items'} reported'
                                      : 'No risk flags reported',
                              style: AppText.caption.copyWith(color: p.muted),
                            ),
                          ]),
                    ),
                    if (submissionId != null)
                      TextButton(
                        onPressed: () => _openReview(
                          context,
                          ref,
                          submissionId: submissionId,
                          currentStatus: status,
                          currentNotes: notes,
                        ),
                        child: const Text('Review'),
                      ),
                  ]),
                  if (notes.isNotEmpty) ...[
                    const SizedBox(height: 10),
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: p.surfaceHigh,
                        borderRadius: BorderRadius.circular(AppRadius.small),
                      ),
                      child: Text(
                        notes,
                        style: AppText.caption.copyWith(color: p.text),
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ],
        );
      },
    );
  }

  Future<void> _openReview(
    BuildContext context,
    WidgetRef ref, {
    required String submissionId,
    required String currentStatus,
    required String currentNotes,
  }) async {
    final saved = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => _ReviewScreeningSheet(
        submissionId: submissionId,
        initialStatus: currentStatus,
        initialNotes: currentNotes,
      ),
    );
    if (saved == true) {
      ref.invalidate(coachClientScreeningsProvider(clientId));
    }
  }
}

class _ReviewScreeningSheet extends ConsumerStatefulWidget {
  const _ReviewScreeningSheet({
    required this.submissionId,
    required this.initialStatus,
    required this.initialNotes,
  });

  final String submissionId;
  final String initialStatus;
  final String initialNotes;

  @override
  ConsumerState<_ReviewScreeningSheet> createState() =>
      _ReviewScreeningSheetState();
}

class _ReviewScreeningSheetState extends ConsumerState<_ReviewScreeningSheet> {
  static const _options = [
    ('CLEARED', 'Cleared to train'),
    ('NEEDS_FOLLOW_UP', 'Needs follow-up'),
    ('AWAITING_MEDICAL_CLEARANCE', 'Awaiting medical clearance'),
    ('DECLINED', 'Declined'),
  ];

  late String _status = _options.any((o) => o.$1 == widget.initialStatus)
      ? widget.initialStatus
      : 'CLEARED';
  late final TextEditingController _notes =
      TextEditingController(text: widget.initialNotes);
  bool _saving = false;
  String? _error;

  @override
  void dispose() {
    _notes.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      await ref.read(apiProvider).post(
        '/admin/health-screenings/${widget.submissionId}/review',
        body: {
          'status': _status,
          if (_notes.text.trim().isNotEmpty)
            'coachReviewNotes': _notes.text.trim(),
          if (_status == 'CLEARED') 'medicalClearanceReceived': true,
        },
      );
      if (mounted) Navigator.of(context).pop(true);
    } catch (e) {
      if (mounted) {
        setState(() {
          _saving = false;
          _error = ApiException.wrap(e).message;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return SafeArea(
      child: Padding(
        padding: EdgeInsets.fromLTRB(
            16, 0, 16, MediaQuery.viewInsetsOf(context).bottom + 16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('Review health screening', style: AppText.title),
            const SizedBox(height: 12),
            Wrap(spacing: 8, runSpacing: 8, children: [
              for (final opt in _options)
                ChoiceChip(
                  label: Text(opt.$2),
                  selected: _status == opt.$1,
                  onSelected: (_) => setState(() => _status = opt.$1),
                ),
            ]),
            const SizedBox(height: 14),
            TextField(
              controller: _notes,
              maxLines: 3,
              decoration: const InputDecoration(
                labelText: 'Private coach notes (optional)',
                hintText: 'Any clearance or training modifications...',
              ),
            ),
            if (_error != null) ...[
              const SizedBox(height: 8),
              Text(_error!, style: AppText.caption.copyWith(color: p.bad)),
            ],
            const SizedBox(height: 14),
            FilledButton(
              onPressed: _saving ? null : _save,
              child: Text(_saving ? 'Saving...' : 'Save review'),
            ),
          ],
        ),
      ),
    );
  }
}
