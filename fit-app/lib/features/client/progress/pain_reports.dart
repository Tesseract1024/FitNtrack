import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/api/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/utils/json.dart';
import '../../../core/widgets/common.dart';
import '../../auth/session_controller.dart';
import '../../coach/widgets/coach_widgets.dart' show ChipTone, StatusChip;

class PainReportItem {
  const PainReportItem({
    required this.id,
    required this.bodyArea,
    required this.severity,
    required this.timing,
    required this.status,
    this.notes,
    this.coachResponse,
    this.reportedDate,
    this.exerciseName,
  });

  final String id;
  final String bodyArea;
  final int severity;
  final String timing;
  final String status;
  final String? notes;
  final String? coachResponse;
  final DateTime? reportedDate;
  final String? exerciseName;

  bool get isActive => status == 'ACTIVE';

  factory PainReportItem.fromJson(Map<String, dynamic> j) => PainReportItem(
        id: js(j['id']) ?? '',
        bodyArea: js(j['bodyArea']) ?? '',
        severity: ji(j['severity']) ?? 1,
        timing: js(j['timing']) ?? 'DURING_WORKOUT',
        status: js(j['status']) ?? 'ACTIVE',
        notes: js(j['notes']),
        coachResponse: js(j['coachResponse']),
        reportedDate: j['reportedDate'] is String
            ? DateTime.tryParse(j['reportedDate'] as String)
            : null,
        exerciseName: js(jmap(j['exercise'])?['name']),
      );
}

final myPainReportsProvider =
    FutureProvider.autoDispose<List<PainReportItem>>((ref) async {
  ref.watch(sessionProvider.select((s) => s.user?.id));
  final r = await ref
      .watch(apiProvider)
      .get('/me/pain-reports', query: {'pageSize': 30});
  return jlist(r.data).map(PainReportItem.fromJson).toList();
});

String _timingLabel(String t) => switch (t) {
      'DURING_WORKOUT' => 'During workout',
      'AFTER_WORKOUT' => 'After workout',
      'GENERAL' => 'General / daily',
      _ => t,
    };

Future<void> showPainReportSheet(
  BuildContext context, {
  String? sessionId,
  String? exerciseId,
  String? exerciseName,
}) =>
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => _PainReportSheet(
        sessionId: sessionId,
        exerciseId: exerciseId,
        exerciseName: exerciseName,
      ),
    );

class _PainReportSheet extends ConsumerStatefulWidget {
  const _PainReportSheet({this.sessionId, this.exerciseId, this.exerciseName});
  final String? sessionId;
  final String? exerciseId;
  final String? exerciseName;

  @override
  ConsumerState<_PainReportSheet> createState() => _PainReportSheetState();
}

class _PainReportSheetState extends ConsumerState<_PainReportSheet> {
  final _area = TextEditingController();
  final _notes = TextEditingController();
  int _severity = 5;
  String _timing = 'DURING_WORKOUT';
  bool _saving = false;
  String? _error;

  @override
  void dispose() {
    _area.dispose();
    _notes.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final area = _area.text.trim();
    if (area.isEmpty) {
      setState(() => _error = 'Enter the body area or joint.');
      return;
    }
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      await ref.read(apiProvider).post('/me/pain-reports', body: {
        if (widget.sessionId != null) 'sessionId': widget.sessionId,
        if (widget.exerciseId != null) 'exerciseId': widget.exerciseId,
        'bodyArea': area,
        'severity': _severity,
        'timing': _timing,
        if (_notes.text.trim().isNotEmpty) 'notes': _notes.text.trim(),
      });
      ref.invalidate(myPainReportsProvider);
      if (mounted) {
        Navigator.of(context).pop();
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Discomfort reported to your coach')),
        );
      }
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
    return Padding(
      padding: EdgeInsets.fromLTRB(
          16, 0, 16, MediaQuery.viewInsetsOf(context).bottom + 20),
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('Report discomfort', style: AppText.title),
            if (widget.exerciseName != null) ...[
              const SizedBox(height: 4),
              Text('Exercise: ${widget.exerciseName}',
                  style: AppText.caption.copyWith(color: p.muted)),
            ],
            const SizedBox(height: 14),
            TextField(
              controller: _area,
              autofocus: true,
              textCapitalization: TextCapitalization.sentences,
              decoration: const InputDecoration(
                labelText: 'Body area',
                hintText: 'e.g. Left shoulder, lower back',
              ),
            ),
            const SizedBox(height: 14),
            Text('Severity: $_severity / 10', style: AppText.bodyStrong),
            Slider(
              value: _severity.toDouble(),
              min: 1,
              max: 10,
              divisions: 9,
              label: '$_severity',
              onChanged: (v) => setState(() => _severity = v.round()),
            ),
            const SizedBox(height: 8),
            Text('When did it happen?', style: AppText.bodyStrong),
            const SizedBox(height: 6),
            Wrap(
              spacing: 8,
              runSpacing: 6,
              children: [
                for (final t in ['DURING_WORKOUT', 'AFTER_WORKOUT', 'GENERAL'])
                  ChoiceChip(
                    label: Text(_timingLabel(t)),
                    selected: _timing == t,
                    onSelected: (_) => setState(() => _timing = t),
                  ),
              ],
            ),
            const SizedBox(height: 14),
            TextField(
              controller: _notes,
              maxLines: 3,
              textCapitalization: TextCapitalization.sentences,
              decoration: const InputDecoration(
                labelText: 'Notes (optional)',
                hintText: 'What movement triggered it?',
              ),
            ),
            if (_error != null) ...[
              const SizedBox(height: 10),
              Text(_error!, style: AppText.caption.copyWith(color: p.bad)),
            ],
            const SizedBox(height: 16),
            FilledButton(
              onPressed: _saving ? null : _submit,
              child: Text(_saving ? 'Sending…' : 'Send report'),
            ),
          ],
        ),
      ),
    );
  }
}

class ClientPainReportsSection extends ConsumerWidget {
  const ClientPainReportsSection({super.key, required this.canWrite});
  final bool canWrite;

  Future<void> _resolve(
      BuildContext context, WidgetRef ref, PainReportItem item) async {
    final messenger = ScaffoldMessenger.of(context);
    try {
      await ref.read(apiProvider).post('/me/pain-reports/${item.id}/resolve',
          body: <String, Object>{});
      ref.invalidate(myPainReportsProvider);
      messenger
          .showSnackBar(const SnackBar(content: Text('Marked as resolved')));
    } catch (e) {
      messenger
          .showSnackBar(SnackBar(content: Text(ApiException.wrap(e).message)));
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = context.palette;
    final reports = ref.watch(myPainReportsProvider);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Expanded(child: Text('Pain & discomfort', style: AppText.subtitle)),
            if (canWrite)
              TextButton.icon(
                onPressed: () => showPainReportSheet(context),
                icon: const Icon(Icons.add_rounded, size: 18),
                label: const Text('Report'),
              ),
          ],
        ),
        const SizedBox(height: 8),
        reports.when(
          loading: () => const SkeletonBox(height: 80),
          error: (e, _) => ErrorView(
              error: e, onRetry: () => ref.invalidate(myPainReportsProvider)),
          data: (list) => list.isEmpty
              ? Text('No pain or discomfort reports.',
                  style: AppText.body.copyWith(color: p.muted))
              : Column(
                  children: [
                    for (final item in list.take(6))
                      Padding(
                        padding: const EdgeInsets.only(bottom: 8),
                        child: AppCard(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  Expanded(
                                      child: Text(item.bodyArea,
                                          style: AppText.bodyStrong)),
                                  StatusChip(
                                    item.isActive
                                        ? 'Active · ${item.severity}/10'
                                        : 'Resolved',
                                    tone: item.isActive
                                        ? ChipTone.bad
                                        : ChipTone.good,
                                  ),
                                ],
                              ),
                              const SizedBox(height: 4),
                              Text(
                                [
                                  _timingLabel(item.timing),
                                  if (item.exerciseName != null)
                                    item.exerciseName!,
                                ].join('  ·  '),
                                style: AppText.caption.copyWith(color: p.muted),
                              ),
                              if ((item.notes ?? '').isNotEmpty) ...[
                                const SizedBox(height: 6),
                                Text(item.notes!,
                                    style: AppText.body.copyWith(fontSize: 14)),
                              ],
                              if ((item.coachResponse ?? '').isNotEmpty) ...[
                                const SizedBox(height: 8),
                                Container(
                                  width: double.infinity,
                                  padding: const EdgeInsets.all(10),
                                  decoration: BoxDecoration(
                                    color: p.surfaceHigh,
                                    borderRadius: BorderRadius.circular(10),
                                  ),
                                  child: Text(
                                    'Coach: ${item.coachResponse!}',
                                    style:
                                        AppText.caption.copyWith(color: p.text),
                                  ),
                                ),
                              ],
                              if (item.isActive && canWrite) ...[
                                const SizedBox(height: 8),
                                Align(
                                  alignment: Alignment.centerRight,
                                  child: TextButton(
                                    onPressed: () =>
                                        _resolve(context, ref, item),
                                    child: const Text('Mark resolved'),
                                  ),
                                ),
                              ],
                            ],
                          ),
                        ),
                      ),
                  ],
                ),
        ),
      ],
    );
  }
}
