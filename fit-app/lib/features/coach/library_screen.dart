import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/api/api_exception.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/demo_video.dart';
import '../../core/widgets/common.dart';
import '../auth/session_controller.dart';
import 'data/coach_models.dart';
import 'data/coach_providers.dart';
import 'widgets/assign_sheet.dart';
import 'widgets/coach_widgets.dart';

/// Program templates and the exercise library.
class LibraryScreen extends StatelessWidget {
  const LibraryScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return DefaultTabController(
      length: 2,
      child: SafeArea(
        bottom: false,
        child:
            Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 4),
            child: Text('Library', style: AppText.display),
          ),
          const TabBar(
            isScrollable: true,
            tabAlignment: TabAlignment.start,
            tabs: [Tab(text: 'Programs'), Tab(text: 'Exercises')],
          ),
          const Expanded(
              child: TabBarView(children: [_Programs(), _Exercises()])),
        ]),
      ),
    );
  }
}

class _Programs extends ConsumerWidget {
  const _Programs();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = context.palette;
    final programs = ref.watch(programsProvider(''));
    final side = math.max(16.0, (MediaQuery.sizeOf(context).width - 760) / 2);
    return Scaffold(
      backgroundColor: Colors.transparent,
      floatingActionButton: FloatingActionButton.extended(
        heroTag: 'new-program',
        onPressed: () => context.push('/coach/library/programs/new'),
        icon: const Icon(Icons.add_rounded),
        label: const Text('New program'),
      ),
      body: RefreshIndicator(
        onRefresh: () async {
          ref.invalidate(programsProvider);
          try {
            await ref.read(programsProvider('').future);
          } catch (_) {}
        },
        child: programs.when(
          loading: () => ListView(
              padding: const EdgeInsets.all(16),
              children: const [
                SkeletonBox(height: 72),
                SizedBox(height: 8),
                SkeletonBox(height: 72)
              ]),
          error: (e, _) => ErrorView(
              error: e, onRetry: () => ref.invalidate(programsProvider)),
          data: (list) => ListView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: EdgeInsets.fromLTRB(side, 12, side, 96),
            children: [
              if (list.isEmpty)
                Padding(
                  padding: const EdgeInsets.only(top: 24),
                  child: Text(
                      'No programs yet. Tap New program to build your first.',
                      textAlign: TextAlign.center,
                      style: AppText.body.copyWith(color: p.muted)),
                ),
              for (final pr in list)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: AppCard(
                    onTap: () =>
                        context.push('/coach/library/programs/${pr.id}'),
                    child: Row(children: [
                      Expanded(
                        child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(pr.name, style: AppText.bodyStrong),
                              Text(
                                [
                                  plural(pr.days, 'day'),
                                  if (pr.durationWeeks != null)
                                    plural(pr.durationWeeks!, 'week'),
                                  'on ${plural(pr.assigned, 'client')}',
                                ].join('  ·  '),
                                style: AppText.caption
                                    .copyWith(color: p.muted, fontSize: 13),
                              ),
                            ]),
                      ),
                      Icon(Icons.chevron_right_rounded, color: p.muted),
                    ]),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class ProgramDetailScreen extends ConsumerWidget {
  const ProgramDetailScreen({super.key, required this.programId});
  final String programId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = context.palette;
    final detail = ref.watch(programDetailProvider(programId));
    return Scaffold(
      appBar: AppBar(
        title: Text(detail.asData?.value.summary.name ?? 'Program'),
        actions: [
          if (detail.asData?.value != null)
            IconButton(
              tooltip: 'Edit program',
              icon: const Icon(Icons.edit_outlined),
              onPressed: () =>
                  context.push('/coach/library/programs/$programId/edit'),
            ),
        ],
      ),
      bottomNavigationBar: detail.asData?.value == null
          ? null
          : SafeArea(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
                child: FilledButton.icon(
                  onPressed: () => showAssignSheet(context,
                      programId: programId,
                      programName: detail.asData!.value.summary.name),
                  icon: const Icon(Icons.person_add_alt_rounded),
                  label: const Text('Assign to a client'),
                ),
              ),
            ),
      body: detail.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => ErrorView(
            error: e,
            onRetry: () => ref.invalidate(programDetailProvider(programId))),
        data: (d) => ListView(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
            children: [
              if (d.summary.goal != null)
                Text(d.summary.goal!,
                    style: AppText.body.copyWith(color: p.muted)),
              if ((d.description ?? '').isNotEmpty) ...[
                const SizedBox(height: 6),
                Text(d.description!, style: AppText.body),
              ],
              const SizedBox(height: 12),
              for (final day in d.days)
                Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: AppCard(
                    padding: EdgeInsets.zero,
                    child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Padding(
                            padding: const EdgeInsets.fromLTRB(14, 12, 14, 10),
                            child: Row(children: [
                              Expanded(
                                  child: Text(
                                      'Day ${day.dayNumber}: ${day.name}',
                                      style: AppText.bodyStrong)),
                              if (day.isRestDay)
                                const StatusChip('Rest', tone: ChipTone.good)
                              else
                                Text(plural(day.exercises.length, 'exercise'),
                                    style: AppText.caption.copyWith(
                                        color: p.muted, fontSize: 13)),
                            ]),
                          ),
                          for (final ex in day.exercises) ...[
                            Divider(height: 1, color: p.line),
                            Padding(
                              padding:
                                  const EdgeInsets.fromLTRB(14, 10, 14, 10),
                              child: Row(children: [
                                ExerciseThumb(url: ex.thumbnailUrl, size: 40),
                                const SizedBox(width: 12),
                                Expanded(
                                    child: Text(ex.name,
                                        style: AppText.body
                                            .copyWith(fontSize: 15))),
                                Text(
                                  '${ex.sets} × ${ex.reps}${ex.weightKg == null ? '' : ' @ ${ex.weightKg} kg'}',
                                  style: AppText.label.copyWith(fontSize: 13),
                                ),
                              ]),
                            ),
                          ],
                        ]),
                  ),
                ),
            ]),
      ),
    );
  }
}

class _Exercises extends ConsumerStatefulWidget {
  const _Exercises();
  @override
  ConsumerState<_Exercises> createState() => _ExercisesState();
}

class _ExercisesState extends ConsumerState<_Exercises> {
  final _search = TextEditingController();
  Timer? _debounce;
  String _q = '';

  @override
  void dispose() {
    _debounce?.cancel();
    _search.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final list = ref.watch(exercisesProvider(_q));
    final side = math.max(16.0, (MediaQuery.sizeOf(context).width - 760) / 2);
    return Scaffold(
      backgroundColor: Colors.transparent,
      floatingActionButton: FloatingActionButton.extended(
        heroTag: 'add-exercise',
        onPressed: () => showExerciseSheet(context),
        icon: const Icon(Icons.add_rounded),
        label: const Text('Add exercise'),
      ),
      body: RefreshIndicator(
        onRefresh: () async {
          ref.invalidate(exercisesProvider);
          try {
            await ref.read(exercisesProvider(_q).future);
          } catch (_) {}
        },
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: EdgeInsets.fromLTRB(side, 12, side, 96),
          children: [
            TextField(
              controller: _search,
              onChanged: (v) {
                _debounce?.cancel();
                _debounce = Timer(const Duration(milliseconds: 300), () {
                  if (mounted) setState(() => _q = v);
                });
              },
              decoration: const InputDecoration(
                  hintText: 'Search exercises',
                  prefixIcon: Icon(Icons.search_rounded)),
            ),
            const SizedBox(height: 12),
            list.when(
              loading: () => const Column(children: [
                SkeletonBox(height: 64),
                SizedBox(height: 8),
                SkeletonBox(height: 64)
              ]),
              error: (e, _) => SizedBox(
                  height: 240,
                  child: ErrorView(
                      error: e,
                      onRetry: () => ref.invalidate(exercisesProvider))),
              data: (items) => items.isEmpty
                  ? Padding(
                      padding: const EdgeInsets.only(top: 24),
                      child: Text(
                          _q.isEmpty
                              ? 'Your library is empty. Add the movements you program most.'
                              : 'No exercises match.',
                          textAlign: TextAlign.center,
                          style: AppText.body.copyWith(color: p.muted)),
                    )
                  : Column(children: [
                      for (final ex in items)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 8),
                          child: AppCard(
                            onTap: () =>
                                showExerciseSheet(context, exercise: ex),
                            padding: const EdgeInsets.all(10),
                            child: Row(children: [
                              ExerciseThumb(
                                  url: ex.thumbnailUrl,
                                  size: 48,
                                  showPlay: ex.videoUrl != null),
                              const SizedBox(width: 12),
                              Expanded(
                                child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(ex.name, style: AppText.bodyStrong),
                                      Text(
                                        [
                                          muscleLabel(ex.muscleGroup),
                                          if ((ex.equipment ?? '').isNotEmpty)
                                            ex.equipment!
                                        ].join('  ·  '),
                                        style: AppText.caption.copyWith(
                                            color: p.muted, fontSize: 13),
                                      ),
                                    ]),
                              ),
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

// -------------------------------------------------------- exercise editor --

Future<void> showExerciseSheet(BuildContext context,
        {ExerciseItem? exercise}) =>
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => _ExerciseSheet(exercise: exercise),
    );

class _ExerciseSheet extends ConsumerStatefulWidget {
  const _ExerciseSheet({this.exercise});
  final ExerciseItem? exercise;
  @override
  ConsumerState<_ExerciseSheet> createState() => _ExerciseState();
}

class _ExerciseState extends ConsumerState<_ExerciseSheet> {
  late final _name = TextEditingController(text: widget.exercise?.name ?? '');
  late final _equipment =
      TextEditingController(text: widget.exercise?.equipment ?? '');
  late final _video =
      TextEditingController(text: widget.exercise?.videoUrl ?? '');
  late final _description =
      TextEditingController(text: widget.exercise?.description ?? '');
  late String _muscle = widget.exercise?.muscleGroup ?? 'CHEST';
  bool _busy = false;
  bool _playingPreview = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _name.addListener(() => setState(() {}));
  }

  @override
  void dispose() {
    for (final c in [_name, _equipment, _video, _description]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _save() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    // Same as the website: empty optional fields are left out.
    final body = <String, Object>{
      'name': _name.text.trim(),
      'muscleGroup': _muscle,
      if (_equipment.text.trim().isNotEmpty)
        'equipment': _equipment.text.trim(),
      if (_video.text.trim().isNotEmpty) 'videoUrl': _video.text.trim(),
      if (_description.text.trim().isNotEmpty)
        'description': _description.text.trim(),
    };
    try {
      final api = ref.read(apiProvider);
      if (widget.exercise == null) {
        await api.post('/admin/exercises', body: body);
      } else {
        await api.patch('/admin/exercises/${widget.exercise!.id}', body: body);
      }
      ref.invalidate(exercisesProvider);
      if (!mounted) return;
      Haptics.success();
      final m = ScaffoldMessenger.of(context);
      Navigator.of(context).pop();
      m.showSnackBar(SnackBar(
          content: Text(
              widget.exercise == null ? 'Exercise added' : 'Exercise saved')));
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = ApiException.wrap(e).message;
      });
    }
  }

  Future<void> _archive() async {
    final ex = widget.exercise!;
    final ok = await confirm(
      context,
      title: 'Archive ${ex.name}?',
      body:
          'It disappears from the library and the program picker. Programs that use it keep it.',
      action: 'Archive',
      danger: true,
    );
    if (!ok || !mounted) return;
    setState(() => _busy = true);
    try {
      await ref.read(apiProvider).delete('/admin/exercises/${ex.id}');
      ref.invalidate(exercisesProvider);
      if (!mounted) return;
      final m = ScaffoldMessenger.of(context);
      Navigator.of(context).pop();
      m.showSnackBar(SnackBar(content: Text('${ex.name} archived')));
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
    final editing = widget.exercise != null;
    return Padding(
      padding: EdgeInsets.fromLTRB(
          16, 0, 16, MediaQuery.of(context).viewInsets.bottom + 24),
      child: SingleChildScrollView(
        child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(editing ? 'Edit exercise' : 'Add an exercise',
                  style: AppText.title),
              const SizedBox(height: 16),
              TextField(
                controller: _name,
                enabled: !_busy,
                textCapitalization: TextCapitalization.words,
                decoration: const InputDecoration(labelText: 'Name'),
              ),
              const SizedBox(height: 12),
              DropdownButtonFormField<String>(
                // ignore: deprecated_member_use
                value: _muscle,
                decoration: const InputDecoration(labelText: 'Muscle group'),
                items: [
                  for (final m in muscleGroups)
                    DropdownMenuItem(value: m, child: Text(muscleLabel(m)))
                ],
                onChanged: _busy
                    ? null
                    : (v) => setState(() => _muscle = v ?? _muscle),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _equipment,
                enabled: !_busy,
                textCapitalization: TextCapitalization.sentences,
                decoration: const InputDecoration(
                    labelText: 'Equipment (optional)',
                    hintText: 'Barbell, dumbbells, cable...'),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _video,
                enabled: !_busy,
                keyboardType: TextInputType.url,
                autocorrect: false,
                decoration: const InputDecoration(
                    labelText: 'YouTube link (optional)',
                    helperText: 'Clients see the demo inside their workout.'),
              ),
              ValueListenableBuilder<TextEditingValue>(
                valueListenable: _video,
                builder: (_, val, __) {
                  final raw = val.text.trim();
                  if (raw.isEmpty) return const SizedBox.shrink();
                  final ytId = youtubeId(url: raw);
                  if (ytId == null) {
                    return Padding(
                      padding: const EdgeInsets.only(top: 8),
                      child: Text(
                        'Enter a valid YouTube, Shorts, or youtu.be link to preview.',
                        style: AppText.caption.copyWith(color: p.dueText),
                      ),
                    );
                  }
                  final thumbUrl = 'https://img.youtube.com/vi/$ytId/hqdefault.jpg';
                  return Padding(
                    padding: const EdgeInsets.only(top: 10),
                    child: ClipRRect(
                      borderRadius: BorderRadius.circular(AppRadius.control),
                      child: AspectRatio(
                        aspectRatio: 16 / 9,
                        child: _playingPreview
                            ? InlineDemoPlayer(videoId: ytId)
                            : InkWell(
                                onTap: () =>
                                    setState(() => _playingPreview = true),
                                child: Stack(
                                  fit: StackFit.expand,
                                  children: [
                                    Image.network(
                                      thumbUrl,
                                      fit: BoxFit.cover,
                                      errorBuilder: (_, __, ___) => Container(
                                        color: p.surfaceHigh,
                                        child: Icon(Icons.ondemand_video_rounded,
                                            size: 40, color: p.muted),
                                      ),
                                    ),
                                    Container(
                                      color: Colors.black.withValues(alpha: 0.25),
                                    ),
                                    Center(
                                      child: Container(
                                        width: 52,
                                        height: 52,
                                        decoration: BoxDecoration(
                                          color: Colors.black
                                              .withValues(alpha: 0.72),
                                          shape: BoxShape.circle,
                                          border: Border.all(
                                              color: Colors.white
                                                  .withValues(alpha: 0.8),
                                              width: 1.5),
                                        ),
                                        child: const Icon(
                                          Icons.play_arrow_rounded,
                                          color: Colors.white,
                                          size: 30,
                                        ),
                                      ),
                                    ),
                                    Positioned(
                                      left: 10,
                                      bottom: 10,
                                      child: Container(
                                        padding: const EdgeInsets.symmetric(
                                            horizontal: 8, vertical: 4),
                                        decoration: BoxDecoration(
                                          color: Colors.black
                                              .withValues(alpha: 0.7),
                                          borderRadius:
                                              BorderRadius.circular(8),
                                        ),
                                        child: Text(
                                          'Tap to play inline',
                                          style: AppText.caption.copyWith(
                                            color: Colors.white,
                                            fontSize: 11,
                                            fontWeight: FontWeight.w600,
                                          ),
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                      ),
                    ),
                  );
                },
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _description,
                enabled: !_busy,
                minLines: 2,
                maxLines: 4,
                textCapitalization: TextCapitalization.sentences,
                decoration: const InputDecoration(
                    labelText: 'Coaching cues (optional)'),
              ),
              if (_error != null) ...[
                const SizedBox(height: 12),
                Text(_error!, style: AppText.body.copyWith(color: p.bad)),
              ],
              const SizedBox(height: 16),
              FilledButton(
                onPressed: _busy || _name.text.trim().isEmpty ? null : _save,
                child: _busy
                    ? const SizedBox(
                        width: 22,
                        height: 22,
                        child: CircularProgressIndicator(strokeWidth: 2.5))
                    : Text(editing ? 'Save' : 'Add exercise'),
              ),
              if (editing) ...[
                const SizedBox(height: 8),
                TextButton(
                  style: TextButton.styleFrom(foregroundColor: p.bad),
                  onPressed: _busy ? null : _archive,
                  child: const Text('Archive exercise'),
                ),
              ],
            ]),
      ),
    );
  }
}

// ignore: unused_element
const _keep = AppColors.ink;
