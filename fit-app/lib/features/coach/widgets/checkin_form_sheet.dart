import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/api/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/utils/json.dart';
import '../../../core/widgets/common.dart';
import '../../auth/session_controller.dart';
import '../data/coach_providers.dart';

final coachTemplatesProvider = FutureProvider.autoDispose
    .family<List<Map<String, dynamic>>, bool>((ref, includeInactive) async {
  final res = await ref.watch(apiProvider).get(
        '/admin/checkins/templates',
        query: includeInactive ? {'includeInactive': 'true'} : null,
      );
  return jlist(res.data);
});

final coachAllSubmissionsProvider =
    FutureProvider.autoDispose<List<Map<String, dynamic>>>((ref) async {
  final res = await ref.watch(apiProvider).get(
        '/admin/checkins/submissions',
        query: {'pageSize': 40},
      );
  final map = jmap(res.data);
  if (map != null && map['items'] != null) {
    return jlist(map['items']);
  }
  return jlist(res.data);
});

Future<bool?> showCheckinFormEditor(
  BuildContext context, {
  Map<String, dynamic>? existing,
}) =>
    Navigator.of(context).push<bool>(
      MaterialPageRoute(
        fullscreenDialog: true,
        builder: (_) => _CheckinFormEditorScreen(existing: existing),
      ),
    );

Future<void> showAssignTemplateSheet(
  BuildContext context, {
  required String templateId,
  required String templateName,
}) =>
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => _AssignTemplateSheet(
        templateId: templateId,
        templateName: templateName,
      ),
    );

class _QuestionDraft {
  _QuestionDraft({
    this.id,
    String label = '',
    this.type = 'SCALE',
    String unit = '',
    String optionsText = '',
    this.isRequired = true,
  })  : labelCtrl = TextEditingController(text: label),
        unitCtrl = TextEditingController(text: unit),
        optionsCtrl = TextEditingController(text: optionsText);

  final String? id;
  final TextEditingController labelCtrl;
  final TextEditingController unitCtrl;
  final TextEditingController optionsCtrl;
  String type;
  bool isRequired;

  void dispose() {
    labelCtrl.dispose();
    unitCtrl.dispose();
    optionsCtrl.dispose();
  }
}

class _CheckinFormEditorScreen extends ConsumerStatefulWidget {
  const _CheckinFormEditorScreen({this.existing});
  final Map<String, dynamic>? existing;

  @override
  ConsumerState<_CheckinFormEditorScreen> createState() =>
      _CheckinFormEditorScreenState();
}

class _CheckinFormEditorScreenState
    extends ConsumerState<_CheckinFormEditorScreen> {
  static const _types = [
    ('SCALE', '1–10 Scale'),
    ('NUMBER', 'Number'),
    ('TEXT', 'Text'),
    ('YES_NO', 'Yes / No'),
    ('SINGLE_CHOICE', 'Multiple Choice'),
    ('PHOTO', 'Photo'),
  ];

  static const _weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

  late final TextEditingController _name =
      TextEditingController(text: js(widget.existing?['name']) ?? '');
  late final TextEditingController _desc =
      TextEditingController(text: js(widget.existing?['description']) ?? '');

  late String _frequency =
      js(widget.existing?['frequency']) == 'WEEKLY' ? 'WEEKLY' : 'MONTHLY';
  late int _dueWeekday = ji(widget.existing?['dueWeekday']) ?? 7;
  late int _dueDayOfMonth = ji(widget.existing?['dueDayOfMonth']) ?? 1;
  late bool _isDefault = widget.existing?['isDefault'] == true;
  late bool _isActive = widget.existing?['isActive'] != false;

  late final List<_QuestionDraft> _questions;
  bool _saving = false;
  String? _error;

  bool get _isEdit => widget.existing != null;

  @override
  void initState() {
    super.initState();
    final rawQs = jlist(widget.existing?['questions']);
    if (rawQs.isNotEmpty) {
      _questions = rawQs.map((q) {
        final opts = (q['options'] is List)
            ? (q['options'] as List).map((e) => e.toString()).join(', ')
            : '';
        return _QuestionDraft(
          id: js(q['id']),
          label: js(q['label']) ?? '',
          type: js(q['type']) ?? 'TEXT',
          unit: js(q['unit']) ?? '',
          optionsText: opts,
          isRequired: q['isRequired'] != false,
        );
      }).toList();
    } else {
      _questions = [
        _QuestionDraft(label: 'How was your energy this week?', type: 'SCALE'),
        _QuestionDraft(label: 'Average body weight', type: 'NUMBER', unit: 'kg'),
        _QuestionDraft(label: 'Anything you want your coach to know?', type: 'TEXT', isRequired: false),
      ];
    }
  }

  @override
  void dispose() {
    _name.dispose();
    _desc.dispose();
    for (final q in _questions) {
      q.dispose();
    }
    super.dispose();
  }

  Future<void> _save() async {
    final name = _name.text.trim();
    if (name.isEmpty) {
      setState(() => _error = 'Please enter a form name.');
      return;
    }
    final validQs = <Map<String, dynamic>>[];
    for (final q in _questions) {
      final label = q.labelCtrl.text.trim();
      if (label.isEmpty) {
        setState(() => _error = 'Every question needs a label.');
        return;
      }
      final opts = q.type == 'SINGLE_CHOICE'
          ? q.optionsCtrl.text
              .split(',')
              .map((s) => s.trim())
              .where((s) => s.isNotEmpty)
              .toList()
          : null;
      if (q.type == 'SINGLE_CHOICE' && (opts == null || opts.length < 2)) {
        setState(() => _error =
            'Multiple choice questions need at least 2 comma-separated options.');
        return;
      }
      validQs.add({
        if (q.id != null) 'id': q.id,
        'label': label,
        'type': q.type,
        'isRequired': q.isRequired,
        if (q.type == 'NUMBER' && q.unitCtrl.text.trim().isNotEmpty)
          'unit': q.unitCtrl.text.trim(),
        if (opts != null) 'options': opts,
      });
    }
    if (validQs.isEmpty) {
      setState(() => _error = 'Add at least one question.');
      return;
    }

    setState(() {
      _saving = true;
      _error = null;
    });

    final body = <String, dynamic>{
      'name': name,
      if (_desc.text.trim().isNotEmpty) 'description': _desc.text.trim(),
      'frequency': _frequency,
      if (_frequency == 'WEEKLY') 'dueWeekday': _dueWeekday,
      if (_frequency == 'MONTHLY') 'dueDayOfMonth': _dueDayOfMonth,
      'isDefault': _isDefault,
      if (_isEdit) 'isActive': _isActive,
      'questions': validQs,
    };

    try {
      final api = ref.read(apiProvider);
      if (_isEdit) {
        await api.patch('/admin/checkins/templates/${widget.existing!['id']}',
            body: body);
      } else {
        await api.post('/admin/checkins/templates', body: body);
      }
      ref.invalidate(coachTemplatesProvider);
      if (!mounted) return;
      Haptics.success();
      Navigator.of(context).pop(true);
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
    return Scaffold(
      appBar: AppBar(
        title: Text(_isEdit ? 'Edit check-in form' : 'New check-in form'),
        actions: [
          Padding(
            padding: const EdgeInsets.only(right: 12),
            child: FilledButton(
              onPressed: _saving ? null : _save,
              style: FilledButton.styleFrom(
                minimumSize: const Size(0, 36),
                padding: const EdgeInsets.symmetric(horizontal: 14),
              ),
              child: Text(_saving ? 'Saving...' : 'Save'),
            ),
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 40),
        children: [
          if (_error != null) ...[
            NoticeBar(
              icon: Icons.error_outline_rounded,
              color: p.bad,
              text: _error!,
            ),
            const SizedBox(height: 12),
          ],
          AppCard(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                TextField(
                  controller: _name,
                  decoration: const InputDecoration(
                    labelText: 'Form name',
                    hintText: 'e.g. Weekly Progress Check-in',
                  ),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: _desc,
                  maxLines: 2,
                  decoration: const InputDecoration(
                    labelText: 'Description (optional)',
                    hintText: 'Short instructions shown to clients',
                  ),
                ),
                const SizedBox(height: 14),
                Text('Frequency', style: AppText.label),
                const SizedBox(height: 8),
                Row(children: [
                  Expanded(
                    child: ChoiceChip(
                      label: const Center(child: Text('Weekly')),
                      selected: _frequency == 'WEEKLY',
                      onSelected: (_) => setState(() => _frequency = 'WEEKLY'),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: ChoiceChip(
                      label: const Center(child: Text('Monthly')),
                      selected: _frequency == 'MONTHLY',
                      onSelected: (_) => setState(() => _frequency = 'MONTHLY'),
                    ),
                  ),
                ]),
                const SizedBox(height: 12),
                if (_frequency == 'WEEKLY') ...[
                  Text('Due day of week', style: AppText.caption.copyWith(color: p.muted)),
                  const SizedBox(height: 6),
                  Wrap(spacing: 6, runSpacing: 6, children: [
                    for (var i = 0; i < 7; i++)
                      ChoiceChip(
                        label: Text(_weekdays[i]),
                        selected: _dueWeekday == i + 1,
                        onSelected: (_) => setState(() => _dueWeekday = i + 1),
                      ),
                  ]),
                ] else ...[
                  Row(children: [
                    Expanded(
                      child: Text('Due day of month',
                          style: AppText.bodyStrong.copyWith(fontSize: 14)),
                    ),
                    DropdownButton<int>(
                      value: _dueDayOfMonth,
                      items: [
                        for (var d = 1; d <= 31; d++)
                          DropdownMenuItem(value: d, child: Text('Day $d')),
                      ],
                      onChanged: (v) {
                        if (v != null) setState(() => _dueDayOfMonth = v);
                      },
                    ),
                  ]),
                ],
                const Divider(height: 20),
                SwitchListTile.adaptive(
                  contentPadding: EdgeInsets.zero,
                  title: Text('Assign to every active client',
                      style: AppText.bodyStrong.copyWith(fontSize: 14)),
                  subtitle: Text(
                    'Automatically includes all current and new active clients',
                    style: AppText.caption.copyWith(color: p.muted, fontSize: 12),
                  ),
                  value: _isDefault,
                  activeTrackColor: p.action,
                  onChanged: (v) => setState(() => _isDefault = v),
                ),
                if (_isEdit)
                  SwitchListTile.adaptive(
                    contentPadding: EdgeInsets.zero,
                    title: Text('Active form',
                        style: AppText.bodyStrong.copyWith(fontSize: 14)),
                    value: _isActive,
                    activeTrackColor: p.good,
                    onChanged: (v) => setState(() => _isActive = v),
                  ),
              ],
            ),
          ),
          const SizedBox(height: 16),
          SectionHeader(
            'Questions (${_questions.length})',
            action: TextButton.icon(
              onPressed: () {
                Haptics.tap();
                setState(() => _questions.add(_QuestionDraft()));
              },
              icon: const Icon(Icons.add_rounded, size: 18),
              label: const Text('Add question'),
            ),
          ),
          for (var i = 0; i < _questions.length; i++) ...[
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: AppCard(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(children: [
                      Text('Question ${i + 1}',
                          style: AppText.caption.copyWith(
                              color: p.muted, fontWeight: FontWeight.w700)),
                      const Spacer(),
                      if (_questions.length > 1)
                        IconButton(
                          tooltip: 'Remove question',
                          visualDensity: VisualDensity.compact,
                          onPressed: () {
                            setState(() {
                              final removed = _questions.removeAt(i);
                              removed.dispose();
                            });
                          },
                          icon: Icon(Icons.delete_outline_rounded,
                              size: 19, color: p.bad),
                        ),
                    ]),
                    const SizedBox(height: 6),
                    TextField(
                      controller: _questions[i].labelCtrl,
                      decoration: const InputDecoration(
                        labelText: 'Question prompt',
                        hintText: 'e.g. How many hours did you sleep?',
                      ),
                    ),
                    const SizedBox(height: 10),
                    Row(children: [
                      Expanded(
                        child: DropdownButtonFormField<String>(
                          value: _questions[i].type,
                          decoration:
                              const InputDecoration(labelText: 'Answer type'),
                          items: [
                            for (final t in _types)
                              DropdownMenuItem(value: t.$1, child: Text(t.$2)),
                          ],
                          onChanged: (v) {
                            if (v != null) {
                              setState(() => _questions[i].type = v);
                            }
                          },
                        ),
                      ),
                      const SizedBox(width: 10),
                      FilterChip(
                        label: const Text('Required'),
                        selected: _questions[i].isRequired,
                        onSelected: (v) =>
                            setState(() => _questions[i].isRequired = v),
                      ),
                    ]),
                    if (_questions[i].type == 'NUMBER') ...[
                      const SizedBox(height: 10),
                      TextField(
                        controller: _questions[i].unitCtrl,
                        decoration: const InputDecoration(
                          labelText: 'Unit (optional)',
                          hintText: 'e.g. kg, hrs, steps',
                        ),
                      ),
                    ],
                    if (_questions[i].type == 'SINGLE_CHOICE') ...[
                      const SizedBox(height: 10),
                      TextField(
                        controller: _questions[i].optionsCtrl,
                        decoration: const InputDecoration(
                          labelText: 'Options (comma separated)',
                          hintText: 'e.g. Great, Good, Tired, Exhausted',
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class _AssignTemplateSheet extends ConsumerStatefulWidget {
  const _AssignTemplateSheet({
    required this.templateId,
    required this.templateName,
  });

  final String templateId;
  final String templateName;

  @override
  ConsumerState<_AssignTemplateSheet> createState() =>
      _AssignTemplateSheetState();
}

class _AssignTemplateSheetState extends ConsumerState<_AssignTemplateSheet> {
  final Set<String> _selected = {};
  bool _saving = false;
  String? _error;

  Future<void> _assign() async {
    if (_selected.isEmpty) return;
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      await ref.read(apiProvider).post(
        '/admin/checkins/templates/${widget.templateId}/assignments',
        body: {'clientIds': _selected.toList()},
      );
      ref.invalidate(coachTemplatesProvider);
      if (!mounted) return;
      Haptics.success();
      Navigator.of(context).pop();
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
              'Assigned "${widget.templateName}" to ${_selected.length} ${_selected.length == 1 ? 'client' : 'clients'}'),
        ),
      );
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
    final clients = ref.watch(clientsProvider(('', '')));
    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('Assign "${widget.templateName}"', style: AppText.title),
            const SizedBox(height: 4),
            Text('Select active clients who should answer this check-in form.',
                style: AppText.caption.copyWith(color: p.muted)),
            const SizedBox(height: 12),
            ConstrainedBox(
              constraints: const BoxConstraints(maxHeight: 300),
              child: clients.when(
                loading: () => const SkeletonBox(height: 120),
                error: (e, _) => ErrorView(
                  error: e,
                  onRetry: () => ref.invalidate(clientsProvider(('', ''))),
                ),
                data: (list) {
                  final active = list.where((c) => c.isActive).toList();
                  if (active.isEmpty) {
                    return Text('No active clients yet.',
                        style: AppText.body.copyWith(color: p.muted));
                  }
                  return ListView.builder(
                    shrinkWrap: true,
                    itemCount: active.length,
                    itemBuilder: (_, i) {
                      final c = active[i];
                      final checked = _selected.contains(c.id);
                      return CheckboxListTile(
                        dense: true,
                        value: checked,
                        title: Text(c.fullName, style: AppText.bodyStrong),
                        subtitle: Text(c.email,
                            style: AppText.caption.copyWith(color: p.muted)),
                        onChanged: (v) {
                          setState(() {
                            if (v == true) {
                              _selected.add(c.id);
                            } else {
                              _selected.remove(c.id);
                            }
                          });
                        },
                      );
                    },
                  );
                },
              ),
            ),
            if (_error != null) ...[
              const SizedBox(height: 8),
              Text(_error!, style: AppText.caption.copyWith(color: p.bad)),
            ],
            const SizedBox(height: 12),
            FilledButton(
              onPressed: _selected.isEmpty || _saving ? null : _assign,
              child: Text(_saving
                  ? 'Assigning...'
                  : 'Assign (${_selected.length})'),
            ),
          ],
        ),
      ),
    );
  }
}
