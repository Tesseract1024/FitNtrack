import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/api/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/common.dart';
import '../../auth/session_controller.dart';
import '../data/coach_models.dart';
import '../data/coach_providers.dart';
import 'coach_widgets.dart';

Future<void> showReviewSheet(BuildContext context, String submissionId) =>
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => FractionallySizedBox(
          heightFactor: 0.9, child: _ReviewSheet(id: submissionId)),
    );

String _answerText(SubmissionAnswer a) {
  switch (a.type) {
    case 'NUMBER':
    case 'SCALE':
      if (a.number == null) return '';
      final n = a.number!;
      final v =
          n == n.roundToDouble() ? n.toStringAsFixed(0) : n.toStringAsFixed(1);
      return a.type == 'SCALE'
          ? '$v / 5'
          : (a.unit == null ? v : '$v ${a.unit}');
    case 'BOOLEAN':
      return a.boolValue == null ? '' : (a.boolValue! ? 'Yes' : 'No');
    default:
      return a.text ?? '';
  }
}

class _ReviewSheet extends ConsumerStatefulWidget {
  const _ReviewSheet({required this.id});
  final String id;
  @override
  ConsumerState<_ReviewSheet> createState() => _ReviewState();
}

class _ReviewState extends ConsumerState<_ReviewSheet> {
  final _reply = TextEditingController();
  bool _filled = false, _busy = false;
  String? _error;

  @override
  void dispose() {
    _reply.dispose();
    super.dispose();
  }

  Future<void> _send(Submission s) async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final reply = _reply.text.trim();
      await ref
          .read(apiProvider)
          .post('/admin/checkins/submissions/${s.id}/review', body: {
        if (reply.isNotEmpty) 'coachReply': reply,
      });
      ref.invalidate(reviewQueueProvider);
      ref.invalidate(overviewProvider);
      ref.invalidate(clientSubmissionsProvider(s.clientId));
      ref.invalidate(submissionProvider(s.id));
      ref.invalidate(clientOverviewProvider(s.clientId));
      if (!mounted) return;
      Haptics.success();
      final m = ScaffoldMessenger.of(context);
      Navigator.of(context).pop();
      m.showSnackBar(SnackBar(
          content: Text(s.reviewed ? 'Reply updated' : 'Marked as reviewed')));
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
    final sub = ref.watch(submissionProvider(widget.id));
    return sub.when(
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (e, _) => ErrorView(
          error: e,
          onRetry: () => ref.invalidate(submissionProvider(widget.id))),
      data: (s) {
        if (!_filled) {
          _filled = true;
          _reply.text = s.coachReply ?? '';
        }
        return ListView(
          padding: EdgeInsets.fromLTRB(
              16, 0, 16, MediaQuery.of(context).viewInsets.bottom + 24),
          children: [
            Text(s.clientName, style: AppText.title),
            Text(
              '${s.templateName}${s.forDate == null ? '' : ', ${shortDate(s.forDate!)}'}',
              style: AppText.body.copyWith(color: p.muted),
            ),
            const SizedBox(height: 4),
            Align(
              alignment: Alignment.centerLeft,
              child: s.reviewed
                  ? const StatusChip('Reviewed', tone: ChipTone.good)
                  : const StatusChip('Waiting for review', tone: ChipTone.due),
            ),
            const SizedBox(height: 16),
            AppCard(
              padding: EdgeInsets.zero,
              child: Column(children: [
                for (var i = 0; i < s.answers.length; i++) ...[
                  if (i > 0) Divider(height: 1, color: p.line),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
                    child: s.answers[i].type == 'PHOTO'
                        ? Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                                Text(s.answers[i].label,
                                    style: AppText.caption.copyWith(
                                        color: p.muted, fontSize: 14)),
                                const SizedBox(height: 8),
                                _Photo(
                                    url: s.answers[i].path == null
                                        ? null
                                        : s.photoUrls[s.answers[i].path]),
                              ])
                        : Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                                Expanded(
                                    child: Text(s.answers[i].label,
                                        style: AppText.caption.copyWith(
                                            color: p.muted, fontSize: 14))),
                                const SizedBox(width: 12),
                                Flexible(
                                  child: Text(
                                    _answerText(s.answers[i]).isEmpty
                                        ? 'No answer'
                                        : _answerText(s.answers[i]),
                                    textAlign: TextAlign.right,
                                    style: _answerText(s.answers[i]).isEmpty
                                        ? AppText.body.copyWith(color: p.muted)
                                        : AppText.bodyStrong,
                                  ),
                                ),
                              ]),
                  ),
                ],
              ]),
            ),
            if ((s.clientNotes ?? '').isNotEmpty) ...[
              const SizedBox(height: 16),
              Text('Their note', style: AppText.label),
              const SizedBox(height: 6),
              AppCard(child: Text(s.clientNotes!, style: AppText.body)),
            ],
            const SizedBox(height: 16),
            TextField(
              controller: _reply,
              enabled: !_busy,
              minLines: 2,
              maxLines: 5,
              textCapitalization: TextCapitalization.sentences,
              decoration: const InputDecoration(
                  labelText: 'Reply to the client (optional)'),
            ),
            if (_error != null) ...[
              const SizedBox(height: 10),
              Text(_error!, style: AppText.body.copyWith(color: p.bad)),
            ],
            const SizedBox(height: 14),
            FilledButton(
              onPressed: _busy ? null : () => _send(s),
              child: _busy
                  ? const SizedBox(
                      width: 22,
                      height: 22,
                      child: CircularProgressIndicator(strokeWidth: 2.5))
                  : Text(s.reviewed ? 'Update reply' : 'Mark as reviewed'),
            ),
          ],
        );
      },
    );
  }
}

class _Photo extends StatelessWidget {
  const _Photo({required this.url});
  final String? url;
  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    if (url == null)
      return Text('No photo', style: AppText.body.copyWith(color: p.muted));
    return ClipRRect(
      borderRadius: BorderRadius.circular(10),
      child: AspectRatio(
        aspectRatio: 3 / 4,
        child: Image.network(
          url!,
          fit: BoxFit.cover,
          loadingBuilder: (_, child, progress) =>
              progress == null ? child : ColoredBox(color: p.surfaceHigh),
          errorBuilder: (_, __, ___) => ColoredBox(
            color: p.surfaceHigh,
            child: Center(
                child: Text("Couldn't load the photo",
                    style: AppText.caption.copyWith(color: p.muted))),
          ),
        ),
      ),
    );
  }
}

// ignore: unused_element
const _keep = AppColors.ink;
