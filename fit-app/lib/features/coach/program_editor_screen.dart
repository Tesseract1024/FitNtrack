import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../core/api/api_exception.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/json.dart';
import '../../core/widgets/common.dart';
import '../auth/session_controller.dart';
import 'data/coach_models.dart';
import 'data/coach_providers.dart';
import 'library_screen.dart' show showExerciseSheet;
import 'widgets/coach_widgets.dart';

// Backend limits (program.dto.ts).
const _maxDays = 31, _maxExercisesPerDay = 40, _maxSets = 50;
const _newProgramDraftKey = 'coach_program_draft_new';

int _seq = 0;
int _nextKey() => ++_seq;

/// One exercise on a day. Fields the phone does not edit (RPE, tempo,
/// superset group) are kept as they came from the server, so saving from the
/// app never wipes what was set on the website.
class _Row {
  _Row({
    required this.exerciseId,
    required this.name,
    this.muscle,
    this.thumb,
    this.sets = 3,
    this.reps = '10',
    this.weightKg,
    this.restSeconds,
    this.notes,
    this.rpe,
    this.tempo,
    this.superset,
  }) : key = _nextKey();

  final int key;
  final String exerciseId, name;
  final String? muscle, thumb;
  int sets;
  String reps;
  double? weightKg;
  int? restSeconds;
  String? notes;
  final double? rpe;
  final String? tempo, superset;

  _Row copy() => _Row(
        exerciseId: exerciseId,
        name: name,
        muscle: muscle,
        thumb: thumb,
        sets: sets,
        reps: reps,
        weightKg: weightKg,
        restSeconds: restSeconds,
        notes: notes,
        rpe: rpe,
        tempo: tempo,
        superset: superset,
      );

  Map<String, dynamic> toDraftJson() => {
        'exerciseId': exerciseId,
        'name': name,
        if (muscle != null) 'muscle': muscle,
        if (thumb != null) 'thumb': thumb,
        'sets': sets,
        'reps': reps,
        if (weightKg != null) 'weightKg': weightKg,
        if (restSeconds != null) 'restSeconds': restSeconds,
        if (notes != null) 'notes': notes,
        if (rpe != null) 'rpe': rpe,
        if (tempo != null) 'tempo': tempo,
        if (superset != null) 'superset': superset,
      };

  factory _Row.fromDraftJson(Map<String, dynamic> m) => _Row(
        exerciseId: js(m['exerciseId']) ?? '',
        name: js(m['name']) ?? 'Exercise',
        muscle: js(m['muscle']),
        thumb: js(m['thumb']),
        sets: ji(m['sets']) ?? 3,
        reps: js(m['reps']) ?? '10',
        weightKg: jd(m['weightKg']),
        restSeconds: ji(m['restSeconds']),
        notes: js(m['notes']),
        rpe: jd(m['rpe']),
        tempo: js(m['tempo']),
        superset: js(m['superset']),
      );

  Map<String, Object> toJson() => {
        'exerciseId': exerciseId,
        'targetSets': sets,
        'targetReps': reps.trim(),
        if (weightKg != null) 'targetWeightKg': weightKg!,
        if (rpe != null) 'targetRpe': rpe!,
        if (restSeconds != null) 'restSeconds': restSeconds!,
        if ((tempo ?? '').isNotEmpty) 'tempo': tempo!,
        if ((notes ?? '').trim().isNotEmpty) 'notes': notes!.trim(),
        if ((superset ?? '').isNotEmpty) 'supersetGroup': superset!,
      };

  String get summary {
    final parts = <String>[
      '$sets × ${reps.trim().isEmpty ? '?' : reps.trim()}'
    ];
    if (weightKg != null) parts.add('${_num(weightKg!)} kg');
    if (restSeconds != null) parts.add('${restSeconds}s rest');
    return parts.join('  ·  ');
  }
}

class _Day {
  _Day({this.name = '', this.isRest = false, this.notes, List<_Row>? rows})
      : key = _nextKey(),
        rows = rows ?? [];
  final int key;
  String name;
  bool isRest;
  String? notes;
  final List<_Row> rows;

  _Day copy() => _Day(
      name: '$name (copy)',
      isRest: isRest,
      notes: notes,
      rows: [for (final r in rows) r.copy()]);

  Map<String, dynamic> toDraftJson() => {
        'name': name,
        'isRest': isRest,
        if (notes != null) 'notes': notes,
        'rows': [for (final r in rows) r.toDraftJson()],
      };

  factory _Day.fromDraftJson(Map<String, dynamic> m) => _Day(
        name: js(m['name']) ?? '',
        isRest: jb(m['isRest']),
        notes: js(m['notes']),
        rows: [
          for (final r in jlist(m['rows']))
            if (js(r['exerciseId'])?.isNotEmpty ?? false) _Row.fromDraftJson(r),
        ],
      );
}

String _num(double v) =>
    v == v.roundToDouble() ? v.toStringAsFixed(0) : v.toStringAsFixed(1);

/// Create a program template, or edit a template or one client's plan.
class ProgramEditorScreen extends ConsumerStatefulWidget {
  const ProgramEditorScreen({super.key, this.programId});
  final String? programId;

  @override
  ConsumerState<ProgramEditorScreen> createState() => _ProgramEditorState();
}

class _ProgramEditorState extends ConsumerState<ProgramEditorScreen> {
  final _name = TextEditingController(),
      _goal = TextEditingController(),
      _weeks = TextEditingController(),
      _desc = TextEditingController();
  final List<_Day> _days = [];
  ProgramDetail? _loaded;
  bool _ready = false, _dirty = false, _busy = false;
  bool _hasDraft = false, _restoringDraft = false;
  Timer? _draftTimer;
  String? _error;

  bool get _isNew => widget.programId == null;

  @override
  void initState() {
    super.initState();
    if (_isNew) {
      _days.add(_Day(name: 'Day 1'));
      _ready = true;
      _restoreDraft();
    }
    for (final c in [_name, _goal, _weeks, _desc]) {
      c.addListener(_touch);
    }
  }

  @override
  void dispose() {
    _draftTimer?.cancel();
    if (_isNew && _dirty) {
      _saveDraftNow();
    }
    for (final c in [_name, _goal, _weeks, _desc]) {
      c.dispose();
    }
    super.dispose();
  }

  void _touch() {
    if (_restoringDraft) return;
    if (!_dirty && _ready) setState(() => _dirty = true);
    _scheduleDraftSave();
  }

  void _change(VoidCallback fn) {
    setState(() {
      fn();
      _dirty = true;
      _error = null;
    });
    _scheduleDraftSave();
  }

  bool _hasDraftContent() {
    if (_name.text.trim().isNotEmpty ||
        _goal.text.trim().isNotEmpty ||
        _weeks.text.trim().isNotEmpty ||
        _desc.text.trim().isNotEmpty) {
      return true;
    }
    if (_days.length != 1) return true;
    final d = _days.first;
    return d.name.trim() != 'Day 1' ||
        d.isRest ||
        (d.notes ?? '').trim().isNotEmpty ||
        d.rows.isNotEmpty;
  }

  void _scheduleDraftSave() {
    if (!_isNew || !_ready || _restoringDraft) return;
    _draftTimer?.cancel();
    _draftTimer = Timer(const Duration(milliseconds: 250), _saveDraftNow);
  }

  Future<void> _saveDraftNow() async {
    if (!_isNew) return;
    try {
      final prefs = await SharedPreferences.getInstance();
      if (_hasDraftContent()) {
        final payload = {
          'name': _name.text,
          'goal': _goal.text,
          'weeks': _weeks.text,
          'desc': _desc.text,
          'days': [for (final d in _days) d.toDraftJson()],
        };
        await prefs.setString(_newProgramDraftKey, jsonEncode(payload));
        if (mounted && !_hasDraft) setState(() => _hasDraft = true);
      } else {
        await prefs.remove(_newProgramDraftKey);
        if (mounted && _hasDraft) setState(() => _hasDraft = false);
      }
    } catch (_) {}
  }

  Future<void> _restoreDraft() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(_newProgramDraftKey);
      if (raw == null || raw.isEmpty || !mounted || _dirty) return;
      final decoded = jsonDecode(raw);
      if (decoded is! Map<String, dynamic>) return;
      final daysList = jlist(decoded['days']);
      if (daysList.isEmpty) return;

      _restoringDraft = true;
      _name.text = js(decoded['name']) ?? '';
      _goal.text = js(decoded['goal']) ?? '';
      _weeks.text = js(decoded['weeks']) ?? '';
      _desc.text = js(decoded['desc']) ?? '';
      _days
        ..clear()
        ..addAll([for (final d in daysList) _Day.fromDraftJson(d)]);
      if (_days.isEmpty) _days.add(_Day(name: 'Day 1'));
      _restoringDraft = false;

      if (!mounted) return;
      setState(() {
        _hasDraft = true;
        _dirty = true;
      });
    } catch (_) {
      _restoringDraft = false;
    }
  }

  Future<void> _clearDraft() async {
    _draftTimer?.cancel();
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.remove(_newProgramDraftKey);
    } catch (_) {}
  }

  Future<void> _discardDraft() async {
    final ok = await confirm(
      context,
      title: 'Discard draft?',
      body: 'Clear your saved draft and start with a blank program?',
      action: 'Discard',
      danger: true,
    );
    if (!ok || !mounted) return;
    await _clearDraft();
    if (!mounted) return;
    _restoringDraft = true;
    _name.clear();
    _goal.clear();
    _weeks.clear();
    _desc.clear();
    _days
      ..clear()
      ..add(_Day(name: 'Day 1'));
    _restoringDraft = false;
    setState(() {
      _dirty = false;
      _hasDraft = false;
      _error = null;
    });
  }

  void _load(ProgramDetail d) {
    if (_ready) return;
    _loaded = d;
    final j = d.raw;
    _name.text = js(j['name']) ?? '';
    _goal.text = js(j['goal']) ?? '';
    _weeks.text = ji(j['durationWeeks'])?.toString() ?? '';
    _desc.text = js(j['description']) ?? '';
    final days = [...jlist(j['days'])]..sort(
        (a, b) => (ji(a['dayNumber']) ?? 0).compareTo(ji(b['dayNumber']) ?? 0));
    for (final day in days) {
      final ex = [...jlist(day['exercises'])]..sort((a, b) =>
          (ji(a['sortOrder']) ?? 0).compareTo(ji(b['sortOrder']) ?? 0));
      _days.add(_Day(
        name: js(day['name']) ?? '',
        isRest: jb(day['isRestDay']),
        notes: js(day['notes']),
        rows: [
          for (final e in ex)
            _Row(
              exerciseId:
                  js(e['exerciseId']) ?? js(jmap(e['exercise'])?['id']) ?? '',
              name: js(jmap(e['exercise'])?['name']) ?? 'Exercise',
              muscle: js(jmap(e['exercise'])?['muscleGroup']),
              thumb: js(jmap(e['exercise'])?['thumbnailUrl']),
              sets: ji(e['targetSets']) ?? 3,
              reps: js(e['targetReps']) ?? '',
              weightKg: jd(e['targetWeightKg']),
              restSeconds: ji(e['restSeconds']),
              notes: js(e['notes']),
              rpe: jd(e['targetRpe']),
              tempo: js(e['tempo']),
              superset: js(e['supersetGroup']),
            ),
        ],
      ));
    }
    if (_days.isEmpty) _days.add(_Day(name: 'Day 1'));
    _ready = true;
  }

  List<String> get _problems {
    final p = <String>[];
    if (_name.text.trim().isEmpty) p.add('Give the program a name.');
    final w = _weeks.text.trim();
    if (w.isNotEmpty &&
        (int.tryParse(w) == null || int.parse(w) < 1 || int.parse(w) > 104))
      p.add('Weeks must be between 1 and 104.');
    if (_days.isEmpty) p.add('Add at least one day.');
    for (var i = 0; i < _days.length; i++) {
      final d = _days[i];
      if (d.name.trim().isEmpty) p.add('Day ${i + 1} needs a name.');
      if (!d.isRest) {
        for (final r in d.rows) {
          if (r.reps.trim().isEmpty || r.sets < 1)
            p.add('${r.name} on day ${i + 1} needs sets and reps.');
        }
      }
    }
    return p;
  }

  List<Map<String, Object>> _payloadDays() => [
        for (var i = 0; i < _days.length; i++)
          {
            'dayNumber': i + 1,
            'name': _days[i].name.trim(),
            'isRestDay': _days[i].isRest,
            if ((_days[i].notes ?? '').trim().isNotEmpty)
              'notes': _days[i].notes!.trim(),
            'exercises': _days[i].isRest
                ? <Map<String, Object>>[]
                : [for (final r in _days[i].rows) r.toJson()],
          },
      ];

  Future<void> _save() async {
    final problems = _problems;
    if (problems.isNotEmpty) {
      setState(() => _error = problems.first);
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    final api = ref.read(apiProvider);
    final name = _name.text.trim(),
        goal = _goal.text.trim(),
        desc = _desc.text.trim();
    final weeks = int.tryParse(_weeks.text.trim());
    try {
      String id;
      int? version;
      if (_isNew) {
        final r = await api.post('/admin/programs', body: {
          'name': name,
          if (desc.isNotEmpty) 'description': desc,
          if (goal.isNotEmpty) 'goal': goal,
          if (weeks != null) 'durationWeeks': weeks,
          'days': _payloadDays(),
        });
        id = js(r.map['id']) ?? '';
      } else {
        id = widget.programId!;
        final j = _loaded!.raw;
        final metaChanged = name != (js(j['name']) ?? '') ||
            desc != (js(j['description']) ?? '') ||
            goal != (js(j['goal']) ?? '') ||
            weeks != ji(j['durationWeeks']);
        if (metaChanged) {
          await api.patch('/admin/programs/$id', body: {
            'name': name,
            'description': desc,
            'goal': goal,
            if (weeks != null) 'durationWeeks': weeks,
          });
        }
        final r = await api
            .put('/admin/programs/$id/days', body: {'days': _payloadDays()});
        version = ji(r.map['version']);
      }

      ref.invalidate(programsProvider);
      ref.invalidate(programDetailProvider);
      ref.invalidate(clientOverviewProvider);
      ref.invalidate(overviewProvider);
      if (!mounted) return;
      Haptics.success();
      setState(() {
        _busy = false;
        _dirty = false;
      });

      final messenger = ScaffoldMessenger.of(context);
      final router = GoRouter.of(context);
      // Let the screen rebuild as "saved" first, so leaving does not ask to discard.
      await WidgetsBinding.instance.endOfFrame;
      if (!mounted) return;
      if (_isNew) {
        await _clearDraft();
        if (!mounted) return;
        messenger.showSnackBar(SnackBar(content: Text('$name created')));
        router.pushReplacement('/coach/library/programs/$id');
        return;
      }
      final loaded = _loaded!;
      if (!loaded.isTemplate) {
        messenger.showSnackBar(SnackBar(
            content: Text(
                'Plan saved. ${loaded.clientName ?? 'The client'} sees it now.')));
        router.pop();
        return;
      }
      messenger.showSnackBar(SnackBar(
          content: Text(version == null
              ? 'Program saved'
              : 'Saved as version $version')));
      if (loaded.summary.assigned > 0)
        await _offerPush(id, loaded.summary.assigned);
      if (mounted) router.pop();
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = ApiException.wrap(e).message;
      });
    }
  }

  /// Clients train on their own copies; this sends the new version to them.
  Future<void> _offerPush(String id, int clients) async {
    final ok = await confirm(
      context,
      title: 'Update clients on this program?',
      body:
          '${plural(clients, 'client')} ${clients == 1 ? 'has' : 'have'} their own copy, which does not change until you update it. '
          'Plans you changed for one client are left as they are.',
      action: 'Update plans',
    );
    if (!ok || !mounted) return;
    final messenger = ScaffoldMessenger.of(context);
    try {
      final r = await ref
          .read(apiProvider)
          .post('/admin/programs/$id/push', body: <String, Object>{});
      final updated = jlist(r.map['updated']).length;
      final blocked = jlist(r.map['blocked']).length;
      ref.invalidate(clientOverviewProvider);
      messenger.showSnackBar(SnackBar(
        content: Text([
          'Updated ${plural(updated, 'plan')}',
          if (blocked > 0)
            '${plural(blocked, 'tailored plan')} left unchanged (update on the website)',
        ].join('. ')),
      ));
    } catch (e) {
      messenger
          .showSnackBar(SnackBar(content: Text(ApiException.wrap(e).message)));
    }
  }

  // ------------------------------------------------------------------ edits --

  Future<void> _addExercise(_Day day) async {
    if (day.rows.length >= _maxExercisesPerDay) {
      setState(() =>
          _error = 'A day can have at most $_maxExercisesPerDay exercises.');
      return;
    }
    final picked = await showModalBottomSheet<ExerciseItem>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => const FractionallySizedBox(
          heightFactor: 0.85, child: _ExercisePicker()),
    );
    if (picked == null || !mounted) return;
    final row = _Row(
        exerciseId: picked.id,
        name: picked.name,
        muscle: picked.muscleGroup,
        thumb: picked.thumbnailUrl);
    _change(() => day.rows.add(row));
    await _editRow(row);
  }

  Future<void> _editRow(_Row row) async {
    final changed = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => _TargetsSheet(row: row),
    );
    if (changed == true) _change(() {});
  }

  void _moveDay(int i, int by) => _change(() {
        final d = _days.removeAt(i);
        _days.insert(i + by, d);
      });

  void _moveRow(_Day day, int i, int by) => _change(() {
        final r = day.rows.removeAt(i);
        day.rows.insert(i + by, r);
      });

  Future<void> _removeDay(int i) async {
    final d = _days[i];
    if (d.rows.isNotEmpty) {
      final ok = await confirm(context,
          title: 'Remove day ${i + 1}?',
          body: 'Its ${plural(d.rows.length, 'exercise')} will be removed too.',
          action: 'Remove',
          danger: true);
      if (!ok) return;
    }
    _change(() => _days.removeAt(i));
  }

  Future<bool> _confirmDiscard() => confirm(context,
      title: 'Discard changes?',
      body: 'Your changes to this program are not saved.',
      action: 'Discard',
      danger: true);

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    if (!_isNew && !_ready) {
      final detail = ref.watch(programDetailProvider(widget.programId!));
      return Scaffold(
        appBar: AppBar(title: const Text('Edit program')),
        body: detail.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (e, _) => ErrorView(
              error: e,
              onRetry: () =>
                  ref.invalidate(programDetailProvider(widget.programId!))),
          data: (d) {
            WidgetsBinding.instance.addPostFrameCallback((_) {
              if (mounted && !_ready) setState(() => _load(d));
            });
            return const Center(child: CircularProgressIndicator());
          },
        ),
      );
    }

    final plan = _loaded != null && !_loaded!.isTemplate;

    return PopScope(
      canPop: _isNew || !_dirty || _busy,
      onPopInvokedWithResult: (didPop, _) async {
        if (didPop) {
          if (_isNew) _saveDraftNow();
          return;
        }
        final navigator = Navigator.of(context);
        if (await _confirmDiscard() && mounted) {
          setState(() => _dirty = false);
          await WidgetsBinding.instance.endOfFrame;
          navigator.pop();
        }
      },
      child: Scaffold(
        appBar: AppBar(
          title: Text(_isNew
              ? 'New program'
              : (plan ? 'Edit plan' : 'Edit program')),
          actions: [
            if (_isNew && _hasDraft)
              TextButton(
                onPressed: _busy ? null : _discardDraft,
                child: const Text('Discard draft'),
              ),
          ],
        ),
        bottomNavigationBar: SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
            child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (_error != null)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: Text(_error!,
                          style: AppText.body
                              .copyWith(color: p.bad, fontSize: 15)),
                    ),
                  FilledButton(
                    onPressed: _busy || (!_isNew && !_dirty) ? null : _save,
                    child: _busy
                        ? const SizedBox(
                            width: 22,
                            height: 22,
                            child: CircularProgressIndicator(strokeWidth: 2.5))
                        : Text(_isNew ? 'Create program' : 'Save changes'),
                  ),
                ]),
          ),
        ),
        body: ListView(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
          children: [
            if (_isNew && _hasDraft) ...[
              NoticeBar(
                icon: Icons.save_outlined,
                color: p.action,
                text: 'Draft saved locally. You can leave and come back anytime.',
              ),
              const SizedBox(height: 12),
            ],
            if (plan) ...[
              NoticeBar(
                icon: Icons.person_outline_rounded,
                color: p.action,
                text:
                    "This is ${_loaded!.clientName ?? 'one client'}'s own plan. Changes apply only to them.",
              ),
              const SizedBox(height: 12),
            ] else if (!_isNew && (_loaded?.summary.assigned ?? 0) > 0) ...[
              NoticeBar(
                icon: Icons.info_outline_rounded,
                color: p.action,
                text:
                    'Clients on this program keep their own copies. After saving you can choose to update them.',
              ),
              const SizedBox(height: 12),
            ],
            TextField(
              controller: _name,
              enabled: !_busy,
              textCapitalization: TextCapitalization.words,
              decoration: const InputDecoration(labelText: 'Program name'),
            ),
            const SizedBox(height: 12),
            Row(children: [
              Expanded(
                flex: 2,
                child: TextField(
                  controller: _goal,
                  enabled: !_busy,
                  textCapitalization: TextCapitalization.sentences,
                  decoration:
                      const InputDecoration(labelText: 'Goal (optional)'),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: TextField(
                  controller: _weeks,
                  enabled: !_busy,
                  keyboardType: TextInputType.number,
                  inputFormatters: [
                    FilteringTextInputFormatter.digitsOnly,
                    LengthLimitingTextInputFormatter(3)
                  ],
                  decoration: const InputDecoration(labelText: 'Weeks'),
                ),
              ),
            ]),
            const SizedBox(height: 12),
            TextField(
              controller: _desc,
              enabled: !_busy,
              minLines: 1,
              maxLines: 4,
              textCapitalization: TextCapitalization.sentences,
              decoration:
                  const InputDecoration(labelText: 'Description (optional)'),
            ),
            const SizedBox(height: 20),
            Text('Days run in order on the client\'s training weekdays.',
                style: AppText.caption.copyWith(color: p.muted, fontSize: 13)),
            const SizedBox(height: 8),
            for (var i = 0; i < _days.length; i++) ...[
              _dayCard(i),
              const SizedBox(height: 12),
            ],
            OutlinedButton.icon(
              onPressed: _busy || _days.length >= _maxDays
                  ? null
                  : () => _change(
                      () => _days.add(_Day(name: 'Day ${_days.length + 1}'))),
              icon: const Icon(Icons.add_rounded),
              label: const Text('Add a day'),
            ),
          ],
        ),
      ),
    );
  }

  Widget _dayCard(int i) {
    final p = context.palette;
    final d = _days[i];
    return AppCard(
      padding: EdgeInsets.zero,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 10, 4, 6),
          child: Row(children: [
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
              decoration: BoxDecoration(
                  color: p.action.withValues(alpha: 0.10),
                  borderRadius: BorderRadius.circular(8)),
              child: Text('Day ${i + 1}',
                  style: AppText.label.copyWith(color: p.action, fontSize: 13)),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: TextFormField(
                key: ValueKey('day-name-${d.key}'),
                initialValue: d.name,
                enabled: !_busy,
                textCapitalization: TextCapitalization.words,
                style: AppText.bodyStrong,
                decoration: const InputDecoration(
                  hintText: 'Name, e.g. Upper body',
                  isDense: true,
                  filled: false,
                  border: InputBorder.none,
                  enabledBorder: InputBorder.none,
                  focusedBorder: UnderlineInputBorder(),
                  contentPadding: EdgeInsets.symmetric(vertical: 8),
                ),
                onChanged: (v) {
                  d.name = v;
                  _touch();
                },
              ),
            ),
            PopupMenuButton<String>(
              tooltip: 'Day options',
              enabled: !_busy,
              onSelected: (v) {
                switch (v) {
                  case 'rest':
                    _change(() => d.isRest = !d.isRest);
                  case 'up':
                    _moveDay(i, -1);
                  case 'down':
                    _moveDay(i, 1);
                  case 'copy':
                    if (_days.length < _maxDays)
                      _change(() => _days.insert(i + 1, d.copy()));
                  case 'remove':
                    _removeDay(i);
                }
              },
              itemBuilder: (_) => [
                CheckedPopupMenuItem(
                    value: 'rest',
                    checked: d.isRest,
                    child: const Text('Rest day')),
                if (i > 0)
                  const PopupMenuItem(value: 'up', child: Text('Move up')),
                if (i < _days.length - 1)
                  const PopupMenuItem(value: 'down', child: Text('Move down')),
                if (_days.length < _maxDays)
                  const PopupMenuItem(value: 'copy', child: Text('Duplicate')),
                if (_days.length > 1)
                  const PopupMenuItem(
                      value: 'remove', child: Text('Remove day')),
              ],
            ),
          ]),
        ),
        if (d.isRest)
          Padding(
            padding: const EdgeInsets.fromLTRB(14, 0, 14, 14),
            child: Row(children: [
              Icon(Icons.self_improvement_rounded, color: p.good, size: 20),
              const SizedBox(width: 8),
              Text('Rest day', style: AppText.body.copyWith(color: p.muted)),
            ]),
          )
        else ...[
          for (var r = 0; r < d.rows.length; r++) ...[
            Divider(height: 1, color: p.line),
            InkWell(
              onTap: _busy ? null : () => _editRow(d.rows[r]),
              child: Padding(
                padding: const EdgeInsets.fromLTRB(12, 8, 4, 8),
                child: Row(children: [
                  ExerciseThumb(url: d.rows[r].thumb, size: 40),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(d.rows[r].name,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: AppText.bodyStrong.copyWith(fontSize: 15)),
                          Text(d.rows[r].summary,
                              style: AppText.caption
                                  .copyWith(color: p.muted, fontSize: 13)),
                        ]),
                  ),
                  PopupMenuButton<String>(
                    tooltip: 'Exercise options',
                    enabled: !_busy,
                    onSelected: (v) {
                      switch (v) {
                        case 'edit':
                          _editRow(d.rows[r]);
                        case 'up':
                          _moveRow(d, r, -1);
                        case 'down':
                          _moveRow(d, r, 1);
                        case 'remove':
                          _change(() => d.rows.removeAt(r));
                      }
                    },
                    itemBuilder: (_) => [
                      const PopupMenuItem(
                          value: 'edit', child: Text('Sets, reps and rest')),
                      if (r > 0)
                        const PopupMenuItem(
                            value: 'up', child: Text('Move up')),
                      if (r < d.rows.length - 1)
                        const PopupMenuItem(
                            value: 'down', child: Text('Move down')),
                      const PopupMenuItem(
                          value: 'remove', child: Text('Remove')),
                    ],
                  ),
                ]),
              ),
            ),
          ],
          Divider(height: 1, color: p.line),
          TextButton.icon(
            onPressed: _busy ? null : () => _addExercise(d),
            icon: const Icon(Icons.add_rounded),
            label: const Text('Add an exercise'),
          ),
        ],
      ]),
    );
  }
}

// ------------------------------------------------------- targets editor --

class _TargetsSheet extends StatefulWidget {
  const _TargetsSheet({required this.row});
  final _Row row;
  @override
  State<_TargetsSheet> createState() => _TargetsState();
}

class _TargetsState extends State<_TargetsSheet> {
  late int _sets = widget.row.sets;
  late final _reps = TextEditingController(text: widget.row.reps);
  late final _kg = TextEditingController(
      text: widget.row.weightKg == null ? '' : _num(widget.row.weightKg!));
  late final _notes = TextEditingController(text: widget.row.notes ?? '');
  late int? _rest = widget.row.restSeconds;
  String? _error;

  static const _restOptions = <int?>[null, 30, 60, 90, 120, 180];

  @override
  void dispose() {
    _reps.dispose();
    _kg.dispose();
    _notes.dispose();
    super.dispose();
  }

  void _apply() {
    final reps = _reps.text.trim();
    if (reps.isEmpty) {
      setState(() => _error = 'Enter the reps, for example 10 or 8-12.');
      return;
    }
    final kgText = _kg.text.trim().replaceAll(',', '.');
    final kg = kgText.isEmpty ? null : double.tryParse(kgText);
    if (kgText.isNotEmpty && (kg == null || kg < 0 || kg > 1000)) {
      setState(() => _error = 'Weight must be a number from 0 to 1000 kg.');
      return;
    }
    final r = widget.row;
    r.sets = _sets;
    r.reps = reps;
    r.weightKg = kg;
    r.restSeconds = _rest;
    r.notes = _notes.text.trim().isEmpty ? null : _notes.text.trim();
    Navigator.of(context).pop(true);
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final r = widget.row;
    final kept = [
      if (r.rpe != null) 'RPE ${_num(r.rpe!)}',
      if ((r.tempo ?? '').isNotEmpty) 'tempo ${r.tempo}',
      if ((r.superset ?? '').isNotEmpty) 'superset ${r.superset}'
    ];
    return Padding(
      padding: EdgeInsets.fromLTRB(
          16, 0, 16, MediaQuery.of(context).viewInsets.bottom + 24),
      child: SingleChildScrollView(
        child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(r.name, style: AppText.title),
              const SizedBox(height: 16),
              Row(children: [
                Expanded(child: Text('Sets', style: AppText.label)),
                IconButton.outlined(
                  tooltip: 'One set fewer',
                  onPressed: _sets > 1 ? () => setState(() => _sets--) : null,
                  icon: const Icon(Icons.remove_rounded),
                ),
                SizedBox(
                    width: 48,
                    child: Text('$_sets',
                        textAlign: TextAlign.center,
                        style: AppText.numberSmall)),
                IconButton.outlined(
                  tooltip: 'One set more',
                  onPressed:
                      _sets < _maxSets ? () => setState(() => _sets++) : null,
                  icon: const Icon(Icons.add_rounded),
                ),
              ]),
              const SizedBox(height: 12),
              Row(children: [
                Expanded(
                  child: TextField(
                    controller: _reps,
                    inputFormatters: [LengthLimitingTextInputFormatter(30)],
                    decoration: const InputDecoration(
                        labelText: 'Reps', hintText: '10 or 8-12'),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: TextField(
                    controller: _kg,
                    keyboardType:
                        const TextInputType.numberWithOptions(decimal: true),
                    decoration: const InputDecoration(
                        labelText: 'Weight kg (optional)'),
                  ),
                ),
              ]),
              const SizedBox(height: 16),
              Text('Rest between sets', style: AppText.label),
              const SizedBox(height: 8),
              Wrap(spacing: 6, runSpacing: 6, children: [
                for (final o in _restOptions)
                  ChoiceChip(
                    label: Text(o == null
                        ? 'None'
                        : (o < 60
                            ? '${o}s'
                            : (o % 60 == 0
                                ? '${o ~/ 60} min'
                                : '${o ~/ 60}:${(o % 60).toString().padLeft(2, '0')}'))),
                    selected: _rest == o,
                    onSelected: (_) => setState(() => _rest = o),
                  ),
                if (_rest != null && !_restOptions.contains(_rest))
                  ChoiceChip(
                      label: Text('${_rest}s'),
                      selected: true,
                      onSelected: (_) {}),
              ]),
              const SizedBox(height: 16),
              TextField(
                controller: _notes,
                minLines: 1,
                maxLines: 3,
                textCapitalization: TextCapitalization.sentences,
                decoration: const InputDecoration(
                    labelText: 'Note for the client (optional)'),
              ),
              if (kept.isNotEmpty) ...[
                const SizedBox(height: 8),
                Text('Also kept from the website: ${kept.join(', ')}',
                    style:
                        AppText.caption.copyWith(color: p.muted, fontSize: 13)),
              ],
              if (_error != null) ...[
                const SizedBox(height: 10),
                Text(_error!, style: AppText.body.copyWith(color: p.bad)),
              ],
              const SizedBox(height: 16),
              FilledButton(onPressed: _apply, child: const Text('Done')),
            ]),
      ),
    );
  }
}

// --------------------------------------------------------- exercise picker --

class _ExercisePicker extends ConsumerStatefulWidget {
  const _ExercisePicker();
  @override
  ConsumerState<_ExercisePicker> createState() => _PickerState();
}

class _PickerState extends ConsumerState<_ExercisePicker> {
  String _q = '';

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final list = ref.watch(exercisesProvider(_q));
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 0),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Expanded(child: Text('Add an exercise', style: AppText.title)),
          TextButton.icon(
            onPressed: () async {
              await showExerciseSheet(context);
              ref.invalidate(exercisesProvider);
            },
            icon: const Icon(Icons.add_rounded),
            label: const Text('New'),
          ),
        ]),
        const SizedBox(height: 8),
        TextField(
          autofocus: false,
          onChanged: (v) => setState(() => _q = v),
          decoration: const InputDecoration(
              hintText: 'Search your library',
              prefixIcon: Icon(Icons.search_rounded)),
        ),
        const SizedBox(height: 8),
        Expanded(
          child: list.when(
            loading: () => const Center(child: CircularProgressIndicator()),
            error: (e, _) => ErrorView(
                error: e, onRetry: () => ref.invalidate(exercisesProvider)),
            data: (items) => items.isEmpty
                ? Center(
                    child: Text(
                        _q.isEmpty
                            ? 'Your library is empty. Tap New to add one.'
                            : 'No exercises match.',
                        textAlign: TextAlign.center,
                        style: AppText.body.copyWith(color: p.muted)),
                  )
                : ListView.separated(
                    padding: const EdgeInsets.only(bottom: 24),
                    itemCount: items.length,
                    separatorBuilder: (_, __) =>
                        Divider(height: 1, color: p.line),
                    itemBuilder: (_, i) => ListTile(
                      contentPadding: const EdgeInsets.symmetric(horizontal: 4),
                      leading: ExerciseThumb(
                          url: items[i].thumbnailUrl,
                          size: 44,
                          showPlay: items[i].videoUrl != null),
                      title: Text(items[i].name, style: AppText.bodyStrong),
                      subtitle: Text(
                        [
                          muscleLabel(items[i].muscleGroup),
                          if ((items[i].equipment ?? '').isNotEmpty)
                            items[i].equipment!
                        ].join('  ·  '),
                        style: AppText.caption
                            .copyWith(color: p.muted, fontSize: 13),
                      ),
                      trailing: Icon(Icons.add_circle_outline_rounded,
                          color: p.action),
                      onTap: () => Navigator.of(context).pop(items[i]),
                    ),
                  ),
          ),
        ),
      ]),
    );
  }
}

// ignore: unused_element
const _keep = AppColors.ink;
