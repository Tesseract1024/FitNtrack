import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/api/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/common.dart';
import 'checkin_models.dart';
import 'checkin_providers.dart';

/// Card on the Today tab: what is due, or a quiet "done" state.
class CheckinCard extends ConsumerWidget {
  const CheckinCard({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = context.palette;
    final due = ref.watch(dueCheckinsProvider);
    return due.maybeWhen(
      data: (list) {
        if (list.isEmpty) return const SizedBox.shrink();
        return Column(children: [
          for (final d in list)
            Padding(
              padding: const EdgeInsets.only(top: 12),
              child: AppCard(
                onTap: () => context.push('/client/checkin', extra: d),
                child: Row(children: [
                  IconTile(
                      icon: d.done
                          ? Icons.task_alt_rounded
                          : Icons.edit_note_rounded,
                      color: d.done ? p.good : p.dueText,
                      size: 44),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(d.name, style: AppText.bodyStrong),
                          const SizedBox(height: 2),
                          Text(
                            d.done
                                ? 'Submitted. Tap to update.'
                                : d.isWeekly
                                    ? 'Weekly check-in · Due this week'
                                    : 'Monthly check-in · Due this month',
                            style: AppText.caption.copyWith(
                                color: d.done ? p.muted : p.dueText,
                                fontSize: 13.5),
                          ),
                        ]),
                  ),
                  Icon(Icons.chevron_right_rounded, color: p.muted),
                ]),
              ),
            ),
        ]);
      },
      orElse: () => const SizedBox.shrink(),
    );
  }
}

class CheckinScreen extends ConsumerStatefulWidget {
  const CheckinScreen({super.key, required this.due});
  final DueCheckin due;
  @override
  ConsumerState<CheckinScreen> createState() => _CheckinScreenState();
}

class _CheckinScreenState extends ConsumerState<CheckinScreen> {
  final Map<String, Object> _values = {};
  final Map<String, TextEditingController> _text = {};

  /// Lets the question widgets record an answer without calling setState on another class.
  void _answer(String questionId, Object value) =>
      setState(() => _values[questionId] = value);
  final _notes = TextEditingController();
  bool _saving = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    final prev = widget.due.submission;
    if (prev != null) {
      _notes.text = prev.clientNotes ?? '';
      for (final a in prev.answers) {
        final v = a.number ?? a.boolean ?? a.text;
        if (v != null) _values[a.questionId] = v;
      }
    }
    for (final q in widget.due.questions) {
      if (q.type == QuestionType.number || q.type == QuestionType.text) {
        final v = _values[q.id];
        _text[q.id] = TextEditingController(
            text: v == null
                ? ''
                : (v is double && v == v.roundToDouble()
                    ? v.toInt().toString()
                    : '$v'));
      }
    }
  }

  @override
  void dispose() {
    for (final c in _text.values) {
      c.dispose();
    }
    _notes.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    FocusScope.of(context).unfocus();
    // Pull typed values in.
    for (final q in widget.due.questions) {
      final c = _text[q.id];
      if (c == null) continue;
      final t = c.text.trim();
      if (t.isEmpty) {
        _values.remove(q.id);
      } else if (q.type == QuestionType.number) {
        final n = double.tryParse(t.replaceAll(',', '.'));
        if (n == null) {
          setState(() => _error = 'Enter a number for "${q.label}".');
          return;
        }
        _values[q.id] = n;
      } else {
        _values[q.id] = t;
      }
    }
    final missing = widget.due.questions
        .where((q) => q.isRequired && _values[q.id] == null)
        .toList();
    if (missing.isNotEmpty) {
      setState(() => _error = 'Please answer: ${missing.first.label}');
      return;
    }
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      await submitCheckin(ref,
          due: widget.due, values: _values, notes: _notes.text);
      if (!mounted) return;
      Haptics.success();
      context.pop();
      ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Check-in sent to your coach.')));
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _saving = false;
        _error = ApiException.wrap(e).message;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final d = widget.due;
    return Scaffold(
      appBar: AppBar(title: Text(d.name)),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
        children: [
          if (d.description != null && d.description!.isNotEmpty) ...[
            Text(d.description!, style: AppText.body.copyWith(color: p.muted)),
            const SizedBox(height: 16),
          ],
          if (d.submission?.coachReply != null) ...[
            AppCard(
              child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Coach reply',
                        style: AppText.label.copyWith(color: p.muted)),
                    const SizedBox(height: 4),
                    Text(d.submission!.coachReply!, style: AppText.body),
                  ]),
            ),
            const SizedBox(height: 16),
          ],
          for (final q in d.questions) ...[
            _QuestionField(q: q, state: this),
            const SizedBox(height: 20)
          ],
          Text('Notes for your coach (optional)', style: AppText.label),
          const SizedBox(height: 8),
          TextField(
              controller: _notes,
              maxLines: 3,
              maxLength: 2000,
              textCapitalization: TextCapitalization.sentences),
          if (_error != null) ...[
            const SizedBox(height: 8),
            Text(_error!, style: AppText.body.copyWith(color: p.bad)),
          ],
          const SizedBox(height: 16),
          FilledButton(
            onPressed: _saving ? null : _submit,
            child: _saving
                ? const SizedBox(
                    height: 22,
                    width: 22,
                    child: CircularProgressIndicator(strokeWidth: 2.5))
                : Text(d.done ? 'Update check-in' : 'Send check-in'),
          ),
        ],
      ),
    );
  }
}

class _QuestionField extends StatelessWidget {
  const _QuestionField({required this.q, required this.state});
  final CheckinQuestion q;
  final _CheckinScreenState state;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final label = q.isRequired ? q.label : '${q.label} (optional)';
    Widget input;
    switch (q.type) {
      case QuestionType.number:
        input = TextField(
          controller: state._text[q.id],
          keyboardType: const TextInputType.numberWithOptions(decimal: true),
          decoration: InputDecoration(suffixText: q.unit),
        );
      case QuestionType.text:
        input = TextField(
            controller: state._text[q.id],
            maxLines: 3,
            textCapitalization: TextCapitalization.sentences);
      case QuestionType.scale:
        input = Wrap(spacing: 6, runSpacing: 6, children: [
          for (var i = 1; i <= 5; i++)
            ChoiceChip(
              label: Text('$i'),
              selected: state._values[q.id] == i.toDouble(),
              onSelected: (_) {
                Haptics.tap();
                state._answer(q.id, i.toDouble());
              },
            ),
        ]);
      case QuestionType.boolean:
        input = Row(children: [
          for (final v in [true, false])
            Padding(
              padding: const EdgeInsets.only(right: 8),
              child: ChoiceChip(
                label: Text(v ? 'Yes' : 'No'),
                selected: state._values[q.id] == v,
                onSelected: (_) {
                  Haptics.tap();
                  state._answer(q.id, v);
                },
              ),
            ),
        ]);
      case QuestionType.singleChoice:
        input = Wrap(spacing: 8, runSpacing: 8, children: [
          for (final o in q.options)
            ChoiceChip(
              label: Text(o),
              selected: state._values[q.id] == o,
              onSelected: (_) {
                Haptics.tap();
                state._answer(q.id, o);
              },
            ),
        ]);
      case QuestionType.photo:
        input = const SizedBox.shrink();
    }
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text(label, style: AppText.bodyStrong),
      if (q.helpText != null && q.helpText!.isNotEmpty)
        Text(q.helpText!, style: AppText.caption.copyWith(color: p.muted)),
      const SizedBox(height: 8),
      input,
    ]);
  }
}
