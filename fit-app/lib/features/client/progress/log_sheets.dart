import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/api/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/utils/dates.dart';
import '../../../core/widgets/common.dart';
import '../../auth/session_controller.dart';
import 'progress_models.dart';
import 'progress_providers.dart';

Future<void> showDailyLogSheet(BuildContext context, {bool weekly = false}) =>
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => _DailyLogSheet(weekly: weekly),
    );

Future<void> showMeasurementSheet(BuildContext context) =>
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => const _MeasurementSheet(),
    );

class _Num extends StatelessWidget {
  const _Num(this.c, this.label, {this.int = false});
  final TextEditingController c;
  final String label;
  final bool int;
  @override
  Widget build(BuildContext context) => TextField(
        controller: c,
        keyboardType: TextInputType.numberWithOptions(decimal: !int),
        decoration: InputDecoration(labelText: label),
      );
}

double? _d(TextEditingController c) =>
    double.tryParse(c.text.trim().replaceAll(',', '.'));

class _DailyLogSheet extends ConsumerStatefulWidget {
  const _DailyLogSheet({this.weekly = false});
  final bool weekly;
  @override
  ConsumerState<_DailyLogSheet> createState() => _DailyLogState();
}

class _DailyLogState extends ConsumerState<_DailyLogSheet> {
  final _weight = TextEditingController(),
      _steps = TextEditingController(),
      _sleep = TextEditingController();
  int? _energy, _mood, _soreness;
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    // Pre-fill with weekly log or today's entry if there is one.
    final weeklyLog = ref.read(weeklyLogProvider).asData?.value.log;
    final logs =
        ref.read(dailyLogsProvider).asData?.value ?? const <DailyLog>[];
    final today = dateOnly(DateTime.now());
    final t = widget.weekly
        ? (weeklyLog ?? logs.where((l) => l.date == today).firstOrNull)
        : logs.where((l) => l.date == today).firstOrNull;
    if (t != null) {
      if (t.weightKg != null) _weight.text = '${t.weightKg}';
      if (t.steps != null) _steps.text = '${t.steps}';
      if (t.sleepHours != null) _sleep.text = '${t.sleepHours}';
      _energy = t.energy;
      _mood = t.mood;
      _soreness = t.soreness;
    }
  }

  @override
  void dispose() {
    _weight.dispose();
    _steps.dispose();
    _sleep.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final body = <String, Object>{
      if (_d(_weight) != null) 'weightKg': _d(_weight)!,
      if (int.tryParse(_steps.text.trim()) != null)
        'steps': int.parse(_steps.text.trim()),
      if (_d(_sleep) != null) 'sleepHours': _d(_sleep)!,
      if (_energy != null) 'energyLevel': _energy!,
      if (_mood != null) 'moodLevel': _mood!,
      if (_soreness != null) 'sorenessLevel': _soreness!,
    };
    if (body.isEmpty) {
      setState(() => _error = 'Add at least one value.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref
          .read(apiProvider)
          .put(widget.weekly ? '/me/weekly-log' : '/me/daily-logs', body: body);
      ref.invalidate(weeklyLogProvider);
      ref.invalidate(dailyLogsProvider);
      ref.invalidate(weightTrendProvider);
      if (!mounted) return;
      Haptics.success();
      Navigator.of(context).pop();
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = ApiException.wrap(e).message;
      });
    }
  }

  Widget _level(String label, int? value, ValueChanged<int> on) =>
      Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(label, style: AppText.label),
        const SizedBox(height: 6),
        Wrap(spacing: 6, children: [
          for (var i = 1; i <= 5; i++)
            ChoiceChip(
                label: Text('$i'),
                selected: value == i,
                onSelected: (_) => setState(() => on(i))),
        ]),
        const SizedBox(height: 12),
      ]);

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Padding(
      padding: EdgeInsets.fromLTRB(
          16, 0, 16, MediaQuery.of(context).viewInsets.bottom + 16),
      child: SingleChildScrollView(
        child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(widget.weekly ? 'Weekly log' : 'Today\'s log',
                  style: AppText.title),
              const SizedBox(height: 16),
              _Num(_weight, 'Weight (kg)'),
              const SizedBox(height: 12),
              Row(children: [
                Expanded(child: _Num(_steps, 'Steps', int: true)),
                const SizedBox(width: 12),
                Expanded(child: _Num(_sleep, 'Sleep (hours)')),
              ]),
              const SizedBox(height: 16),
              _level('Energy (1 low, 5 high)', _energy, (v) => _energy = v),
              _level('Mood (1 low, 5 high)', _mood, (v) => _mood = v),
              _level('Soreness (1 none, 5 very sore)', _soreness,
                  (v) => _soreness = v),
              if (_error != null)
                Text(_error!, style: AppText.body.copyWith(color: p.bad)),
              const SizedBox(height: 8),
              SizedBox(
                  width: double.infinity,
                  child: FilledButton(
                      onPressed: _busy ? null : _save,
                      child: const Text('Save'))),
            ]),
      ),
    );
  }
}

class _MeasurementSheet extends ConsumerStatefulWidget {
  const _MeasurementSheet();
  @override
  ConsumerState<_MeasurementSheet> createState() => _MeasurementState();
}

class _MeasurementState extends ConsumerState<_MeasurementSheet> {
  final _c = {
    for (final k in Measurement.fields.keys) k: TextEditingController()
  };
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    for (final c in _c.values) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _save() async {
    final body = <String, Object>{
      'measuredAt': formatApiDate(dateOnly(DateTime.now()))
    };
    for (final e in _c.entries) {
      final t = e.value.text.trim();
      if (t.isEmpty) continue;
      final v = double.tryParse(t.replaceAll(',', '.'));
      if (v == null) {
        setState(() =>
            _error = 'Check "${Measurement.fields[e.key]}": enter a number.');
        return;
      }
      body[e.key] = v;
    }
    if (body.length == 1) {
      setState(() => _error = 'Add at least one measurement.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref.read(apiProvider).post('/me/measurements', body: body);
      ref.invalidate(measurementsProvider);
      ref.invalidate(weightTrendProvider);
      if (!mounted) return;
      Haptics.success();
      Navigator.of(context).pop();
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
    return Padding(
      padding: EdgeInsets.fromLTRB(
          16, 0, 16, MediaQuery.of(context).viewInsets.bottom + 16),
      child: SingleChildScrollView(
        child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Add measurements', style: AppText.title),
              const SizedBox(height: 4),
              Text('Fill in only what you measured. Saved for today.',
                  style: AppText.caption.copyWith(color: p.muted)),
              const SizedBox(height: 16),
              for (final k in Measurement.fields.keys) ...[
                _Num(_c[k]!, Measurement.fields[k]!),
                const SizedBox(height: 12)
              ],
              if (_error != null)
                Text(_error!, style: AppText.body.copyWith(color: p.bad)),
              const SizedBox(height: 8),
              SizedBox(
                  width: double.infinity,
                  child: FilledButton(
                      onPressed: _busy ? null : _save,
                      child: const Text('Save'))),
            ]),
      ),
    );
  }
}
