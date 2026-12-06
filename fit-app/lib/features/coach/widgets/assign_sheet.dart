import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/api/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/utils/dates.dart';
import '../../../core/widgets/common.dart';
import '../../auth/session_controller.dart';
import '../data/coach_models.dart';
import '../data/coach_providers.dart';
import 'coach_widgets.dart';

/// Assign a program template to a client. Pass the client (from a client page)
/// or the program (from the library); the sheet asks for the other.
Future<bool?> showAssignSheet(
  BuildContext context, {
  String? clientId,
  String? clientName,
  String? programId,
  String? programName,
}) =>
    showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => _AssignSheet(
          clientId: clientId,
          clientName: clientName,
          programId: programId,
          programName: programName),
    );

const _dayLetters = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

class _AssignSheet extends ConsumerStatefulWidget {
  const _AssignSheet(
      {this.clientId, this.clientName, this.programId, this.programName});
  final String? clientId, clientName, programId, programName;
  @override
  ConsumerState<_AssignSheet> createState() => _AssignState();
}

class _AssignState extends ConsumerState<_AssignSheet> {
  String? _clientId, _clientName, _programId, _programName;
  DateTime _start = dateOnly(DateTime.now());
  final Set<int> _days = {1, 3, 5};
  final _notes = TextEditingController();
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _clientId = widget.clientId;
    _clientName = widget.clientName;
    _programId = widget.programId;
    _programName = widget.programName;
  }

  @override
  void dispose() {
    _notes.dispose();
    super.dispose();
  }

  Future<void> _pickDate() async {
    final now = dateOnly(DateTime.now());
    final d = await showDatePicker(
      context: context,
      initialDate: _start,
      firstDate: now.subtract(const Duration(days: 30)),
      lastDate: now.add(const Duration(days: 365)),
    );
    if (d != null) setState(() => _start = dateOnly(d));
  }

  Future<void> _assign() async {
    if (_clientId == null || _programId == null) return;
    if (_days.isEmpty) {
      setState(() => _error = 'Pick at least one training day.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref
          .read(apiProvider)
          .post('/admin/programs/$_programId/assign', body: {
        'clientId': _clientId,
        'startDate': formatApiDate(_start),
        'trainingWeekdays': (_days.toList()..sort()),
        if (_notes.text.trim().isNotEmpty) 'notes': _notes.text.trim(),
        'replaceActive': true,
      });
      ref.invalidate(clientOverviewProvider(_clientId!));
      ref.invalidate(overviewProvider);
      ref.invalidate(programsProvider);
      if (!mounted) return;
      Haptics.success();
      final m = ScaffoldMessenger.of(context);
      Navigator.of(context).pop(true);
      m.showSnackBar(
          SnackBar(content: Text('$_programName assigned to $_clientName')));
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
          16, 0, 16, MediaQuery.of(context).viewInsets.bottom + 24),
      child: SingleChildScrollView(
        child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text('Assign a program', style: AppText.title),
              const SizedBox(height: 4),
              Text(
                  'The client gets their own copy. Their current program, if any, is marked completed.',
                  style:
                      AppText.caption.copyWith(color: p.muted, fontSize: 14)),
              const SizedBox(height: 16),
              if (widget.clientId == null) ...[
                Text('Client', style: AppText.label),
                const SizedBox(height: 8),
                _ClientPicker(
                    selected: _clientId,
                    onPick: (c) => setState(() {
                          _clientId = c.id;
                          _clientName = c.fullName;
                        })),
                const SizedBox(height: 16),
              ] else ...[
                _Fixed(label: 'Client', value: _clientName ?? ''),
                const SizedBox(height: 12),
              ],
              if (widget.programId == null) ...[
                Text('Program', style: AppText.label),
                const SizedBox(height: 8),
                _ProgramPicker(
                    selected: _programId,
                    onPick: (pr) => setState(() {
                          _programId = pr.id;
                          _programName = pr.name;
                        })),
                const SizedBox(height: 16),
              ] else ...[
                _Fixed(label: 'Program', value: _programName ?? ''),
                const SizedBox(height: 12),
              ],
              Text('Starts', style: AppText.label),
              const SizedBox(height: 8),
              OutlinedButton.icon(
                onPressed: _busy ? null : _pickDate,
                icon: const Icon(Icons.event_rounded),
                label: Text(_start == dateOnly(DateTime.now())
                    ? 'Today, ${shortDate(_start)}'
                    : shortDate(_start)),
              ),
              const SizedBox(height: 16),
              Text('Training days', style: AppText.label),
              const SizedBox(height: 8),
              Wrap(spacing: 6, runSpacing: 6, children: [
                for (var d = 1; d <= 7; d++)
                  FilterChip(
                    label: Text(_dayLetters[d - 1]),
                    selected: _days.contains(d),
                    onSelected: _busy
                        ? null
                        : (on) => setState(() {
                              on ? _days.add(d) : _days.remove(d);
                            }),
                  ),
              ]),
              const SizedBox(height: 6),
              Text('Program days run in order on these weekdays.',
                  style:
                      AppText.caption.copyWith(color: p.muted, fontSize: 13)),
              const SizedBox(height: 16),
              TextField(
                controller: _notes,
                enabled: !_busy,
                maxLines: 2,
                textCapitalization: TextCapitalization.sentences,
                decoration: const InputDecoration(
                    labelText: 'Note for the client (optional)'),
              ),
              if (_error != null) ...[
                const SizedBox(height: 12),
                Text(_error!, style: AppText.body.copyWith(color: p.bad)),
              ],
              const SizedBox(height: 16),
              FilledButton(
                onPressed: _busy ||
                        _clientId == null ||
                        _programId == null ||
                        _days.isEmpty
                    ? null
                    : _assign,
                child: _busy
                    ? const SizedBox(
                        width: 22,
                        height: 22,
                        child: CircularProgressIndicator(strokeWidth: 2.5))
                    : const Text('Assign program'),
              ),
            ]),
      ),
    );
  }
}

class _Fixed extends StatelessWidget {
  const _Fixed({required this.label, required this.value});
  final String label, value;
  @override
  Widget build(BuildContext context) => Row(children: [
        SizedBox(
            width: 80,
            child: Text(label,
                style: AppText.label.copyWith(color: context.palette.muted))),
        Expanded(child: Text(value, style: AppText.bodyStrong)),
      ]);
}

class _ProgramPicker extends ConsumerWidget {
  const _ProgramPicker({required this.selected, required this.onPick});
  final String? selected;
  final ValueChanged<ProgramSummary> onPick;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = context.palette;
    return ref.watch(programsProvider('')).when(
          loading: () => const SkeletonBox(height: 56),
          error: (e, _) => Text(ApiException.wrap(e).message,
              style: AppText.body.copyWith(color: p.bad)),
          data: (list) => list.isEmpty
              ? Text(
                  'No program templates yet. Build one on the website first.',
                  style: AppText.body.copyWith(color: p.muted))
              : Column(children: [
                  for (final pr in list)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 6),
                      child: _Pick(
                        title: pr.name,
                        subtitle:
                            '${plural(pr.days, 'day')}${pr.goal == null ? '' : '  ·  ${pr.goal}'}',
                        selected: selected == pr.id,
                        onTap: () => onPick(pr),
                      ),
                    ),
                ]),
        );
  }
}

class _ClientPicker extends ConsumerWidget {
  const _ClientPicker({required this.selected, required this.onPick});
  final String? selected;
  final ValueChanged<ClientSummary> onPick;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = context.palette;
    return ref.watch(clientsProvider(('ACTIVE', ''))).when(
          loading: () => const SkeletonBox(height: 56),
          error: (e, _) => Text(ApiException.wrap(e).message,
              style: AppText.body.copyWith(color: p.bad)),
          data: (list) => list.isEmpty
              ? Text('No active clients yet.',
                  style: AppText.body.copyWith(color: p.muted))
              : Column(children: [
                  for (final c in list)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 6),
                      child: _Pick(
                          title: c.fullName,
                          subtitle: c.username ?? c.email,
                          selected: selected == c.id,
                          onTap: () => onPick(c)),
                    ),
                ]),
        );
  }
}

class _Pick extends StatelessWidget {
  const _Pick(
      {required this.title,
      required this.subtitle,
      required this.selected,
      required this.onTap});
  final String title, subtitle;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Material(
      color: selected ? p.action.withValues(alpha: 0.08) : p.surface,
      borderRadius: BorderRadius.circular(12),
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.fromLTRB(14, 10, 10, 10),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(12),
            border: Border.all(
                color: selected ? p.action : p.line, width: selected ? 2 : 1),
          ),
          child: Row(children: [
            Expanded(
              child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(title, style: AppText.bodyStrong),
                    Text(subtitle,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: AppText.caption
                            .copyWith(color: p.muted, fontSize: 13)),
                  ]),
            ),
            Icon(
                selected
                    ? Icons.radio_button_checked_rounded
                    : Icons.radio_button_off_rounded,
                color: selected ? p.action : p.muted),
          ]),
        ),
      ),
    );
  }
}

// ignore: unused_element
const _keep = AppColors.ink;
