import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/dates.dart';
import '../../core/utils/json.dart';
import '../../core/widgets/common.dart';
import '../auth/session_controller.dart';
import 'data/coach_providers.dart';
import 'widgets/coach_client_progress_tab.dart';
import 'widgets/coach_widgets.dart';

final coachClientTrackerProvider = FutureProvider.autoDispose
    .family<Map<String, dynamic>, ({String clientId, int days})>(
        (ref, arg) async {
  final res = await ref.watch(apiProvider).get(
    '/admin/dashboard/clients/${arg.clientId}/tracker',
    query: {'days': arg.days},
  );
  return jmap(res.data) ?? const {};
});

String _numFmt(double? v) => v == null
    ? '–'
    : (v == v.roundToDouble() ? v.toStringAsFixed(0) : v.toStringAsFixed(1));

String _intFmt(int n) {
  final s = n.toString();
  final buf = StringBuffer();
  for (var i = 0; i < s.length; i++) {
    if (i > 0 && (s.length - i) % 3 == 0) buf.write(',');
    buf.write(s[i]);
  }
  return buf.toString();
}

String _kgFmt(num v) => _intFmt(v.round());

/// Coach-level Progress screen reachable from the Admin Drawer.
/// Connects to `/admin/dashboard/clients/:id/tracker` for full workout volume,
/// adherence, muscle group sets, top lifts/PRs, and session breakdowns.
class CoachProgressScreen extends ConsumerStatefulWidget {
  const CoachProgressScreen({super.key});

  @override
  ConsumerState<CoachProgressScreen> createState() =>
      _CoachProgressScreenState();
}

class _CoachProgressScreenState extends ConsumerState<CoachProgressScreen> {
  String? _selectedClientId; // null = All clients comparison
  int _days = 30;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final clients = ref.watch(clientsProvider(('', '')));
    final side = math.max(16.0, (MediaQuery.sizeOf(context).width - 760) / 2);

    return Scaffold(
      appBar: AppBar(title: const Text('Client Progress')),
      body: clients.when(
        loading: () => const Padding(
          padding: EdgeInsets.all(16),
          child: Column(children: [
            SkeletonBox(height: 44),
            SizedBox(height: 12),
            SkeletonBox(height: 240),
          ]),
        ),
        error: (e, _) => ErrorView(
          error: e,
          onRetry: () => ref.invalidate(clientsProvider(('', ''))),
        ),
        data: (list) {
          final active = list.where((c) => c.isActive).toList();
          final pool = active.isNotEmpty ? active : list;
          if (pool.isEmpty) {
            return Center(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Text(
                  'No clients yet. Add a client to track their workout progress.',
                  textAlign: TextAlign.center,
                  style: AppText.body.copyWith(color: p.muted),
                ),
              ),
            );
          }

          final selectedId = _selectedClientId != null &&
                  pool.any((c) => c.id == _selectedClientId)
              ? _selectedClientId
              : null;

          return Column(
            children: [
              SizedBox(
                height: 48,
                child: ListView.separated(
                  scrollDirection: Axis.horizontal,
                  padding: EdgeInsets.symmetric(horizontal: side, vertical: 6),
                  itemCount: pool.length + 1,
                  separatorBuilder: (_, __) => const SizedBox(width: 8),
                  itemBuilder: (_, i) {
                    final isAll = i == 0;
                    final c = isAll ? null : pool[i - 1];
                    final selected =
                        isAll ? selectedId == null : c!.id == selectedId;
                    return Material(
                      color: selected ? p.text : p.surface,
                      borderRadius: BorderRadius.circular(20),
                      child: InkWell(
                        borderRadius: BorderRadius.circular(20),
                        onTap: () {
                          Haptics.tap();
                          setState(
                              () => _selectedClientId = isAll ? null : c!.id);
                        },
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 13, vertical: 6),
                          decoration: BoxDecoration(
                            borderRadius: BorderRadius.circular(20),
                            border:
                                Border.all(color: selected ? p.text : p.line),
                          ),
                          child: Center(
                            child: Text(
                              isAll ? 'All clients' : c!.fullName,
                              style: AppText.caption.copyWith(
                                color: selected ? p.surface : p.text,
                                fontWeight: selected
                                    ? FontWeight.w700
                                    : FontWeight.w600,
                              ),
                            ),
                          ),
                        ),
                      ),
                    );
                  },
                ),
              ),
              Expanded(
                child: selectedId == null
                    ? _AllClientsBarComparison(
                        side: side,
                        onSelectClient: (id) =>
                            setState(() => _selectedClientId = id),
                      )
                    : _SingleClientProgressView(
                        clientId: selectedId,
                        days: _days,
                        side: side,
                        onDaysChanged: (d) => setState(() => _days = d),
                      ),
              ),
            ],
          );
        },
      ),
    );
  }
}

class _AllClientsBarComparison extends ConsumerWidget {
  const _AllClientsBarComparison({
    required this.side,
    required this.onSelectClient,
  });

  final double side;
  final ValueChanged<String> onSelectClient;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = context.palette;
    final overview = ref.watch(overviewProvider);

    return overview.when(
      loading: () => const Padding(
        padding: EdgeInsets.all(16),
        child: SkeletonBox(height: 220),
      ),
      error: (e, _) => ErrorView(
        error: e,
        onRetry: () => ref.invalidate(overviewProvider),
      ),
      data: (o) => RefreshIndicator(
        onRefresh: () async {
          ref.invalidate(overviewProvider);
          await ref.read(overviewProvider.future);
        },
        child: ListView(
          padding: EdgeInsets.fromLTRB(side, 10, side, 28),
          children: [
            const SectionHeader('Weekly workouts by client'),
            AppCard(
              padding: const EdgeInsets.all(14),
              child: o.roster.isEmpty
                  ? Text('No active clients yet.',
                      style: AppText.caption.copyWith(color: p.muted))
                  : Column(children: [
                      for (var i = 0; i < o.roster.length; i++) ...[
                        if (i > 0) const SizedBox(height: 12),
                        Builder(builder: (_) {
                          final r = o.roster[i];
                          final maxGoal = math.max(5, r.workoutsThisWeek);
                          final frac =
                              (r.workoutsThisWeek / maxGoal).clamp(0.0, 1.0);
                          final activeToday = r.loggedToday || r.checkedInToday;
                          return InkWell(
                            borderRadius: BorderRadius.circular(10),
                            onTap: () {
                              Haptics.tap();
                              onSelectClient(r.id);
                            },
                            child: Padding(
                              padding: const EdgeInsets.symmetric(vertical: 4),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(children: [
                                    Initials(name: r.fullName, size: 28),
                                    const SizedBox(width: 10),
                                    Expanded(
                                      child: Text(
                                        r.fullName,
                                        style: AppText.bodyStrong
                                            .copyWith(fontSize: 13.5),
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                      ),
                                    ),
                                    Text(
                                      '${r.workoutsThisWeek} this week',
                                      style: AppText.caption.copyWith(
                                        color: activeToday ? p.good : p.muted,
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                    const SizedBox(width: 4),
                                    Icon(Icons.chevron_right_rounded,
                                        size: 17, color: p.muted),
                                  ]),
                                  const SizedBox(height: 6),
                                  ClipRRect(
                                    borderRadius: BorderRadius.circular(5),
                                    child: Container(
                                      height: 10,
                                      width: double.infinity,
                                      color: p.surfaceHigh,
                                      child: FractionallySizedBox(
                                        alignment: Alignment.centerLeft,
                                        widthFactor:
                                            r.workoutsThisWeek == 0 ? 0.04 : frac,
                                        child: Container(
                                          decoration: BoxDecoration(
                                            color: r.workoutsThisWeek >= 3
                                                ? p.good
                                                : (r.workoutsThisWeek > 0
                                                    ? p.action
                                                    : p.line),
                                            borderRadius:
                                                BorderRadius.circular(5),
                                          ),
                                        ),
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          );
                        }),
                      ],
                    ]),
            ),
            const SizedBox(height: 12),
            Text(
              'Tap any client above to inspect total weight lifted, sets, personal records, muscle volume, and session history.',
              style: AppText.caption.copyWith(color: p.muted),
            ),
          ],
        ),
      ),
    );
  }
}

enum _DetailView { workouts, habits }

class _SingleClientProgressView extends ConsumerStatefulWidget {
  const _SingleClientProgressView({
    required this.clientId,
    required this.days,
    required this.side,
    required this.onDaysChanged,
  });

  final String clientId;
  final int days;
  final double side;
  final ValueChanged<int> onDaysChanged;

  @override
  ConsumerState<_SingleClientProgressView> createState() =>
      _SingleClientProgressViewState();
}

class _SingleClientProgressViewState
    extends ConsumerState<_SingleClientProgressView> {
  _DetailView _view = _DetailView.workouts;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final clientId = widget.clientId;
    final days = widget.days;
    final trackerKey = (clientId: clientId, days: days);

    final tracker = ref.watch(coachClientTrackerProvider(trackerKey));
    final logs = ref.watch(clientDailyLogsProvider(clientId));
    final weight =
        ref.watch(coachClientWeightProvider((clientId: clientId, days: days)));

    return RefreshIndicator(
      onRefresh: () async {
        ref.invalidate(coachClientTrackerProvider(trackerKey));
        ref.invalidate(clientDailyLogsProvider(clientId));
        ref.invalidate(
            coachClientWeightProvider((clientId: clientId, days: days)));
      },
      child: ListView(
        padding: EdgeInsets.fromLTRB(widget.side, 10, widget.side, 32),
        children: [
          // Timeframe + Full profile
          Row(children: [
            for (final d in const [7, 30, 90]) ...[
              if (d != 7) const SizedBox(width: 6),
              _RangePill(
                label: '${d}d',
                selected: days == d,
                onTap: () => widget.onDaysChanged(d),
              ),
            ],
            const Spacer(),
            TextButton.icon(
              onPressed: () => context.push('/coach/clients/$clientId'),
              icon: const Icon(Icons.open_in_new_rounded, size: 15),
              label: const Text('Full profile'),
            ),
          ]),
          const SizedBox(height: 10),

          // View Switcher: Workouts (Volume/PRs/Muscles) vs Body & Habits
          Container(
            padding: const EdgeInsets.all(4),
            decoration: BoxDecoration(
              color: p.surfaceHigh,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: p.line),
            ),
            child: Row(children: [
              Expanded(
                child: _SwitchTab(
                  label: 'Workout analytics',
                  selected: _view == _DetailView.workouts,
                  onTap: () => setState(() => _view = _DetailView.workouts),
                ),
              ),
              Expanded(
                child: _SwitchTab(
                  label: 'Body & habits',
                  selected: _view == _DetailView.habits,
                  onTap: () => setState(() => _view = _DetailView.habits),
                ),
              ),
            ]),
          ),
          const SizedBox(height: 12),

          if (_view == _DetailView.workouts)
            tracker.when(
              loading: () => const Column(children: [
                SkeletonBox(height: 92),
                SizedBox(height: 12),
                SkeletonBox(height: 160),
                SizedBox(height: 12),
                SkeletonBox(height: 160),
              ]),
              error: (e, _) => ErrorView(
                error: e,
                onRetry: () =>
                    ref.invalidate(coachClientTrackerProvider(trackerKey)),
              ),
              data: (data) => _WorkoutTrackerBody(data: data, days: days),
            )
          else ...[
            weight.when(
              loading: () => const SkeletonBox(height: 160),
              error: (e, _) => ErrorView(
                error: e,
                onRetry: () => ref.invalidate(coachClientWeightProvider(
                    (clientId: clientId, days: days))),
              ),
              data: (w) => _BarChartCard(
                title: 'Weight trend (kg)',
                emptyText: 'No weight entries in the last ${days}d.',
                bars: [
                  for (final pt in w.points.take(12))
                    _BarPoint(
                      label: '${pt.date.day}/${pt.date.month}',
                      value: pt.kg,
                      valueLabel: _numFmt(pt.kg),
                      color: p.text,
                    ),
                ],
                subtitle: w.goal != null ? 'Goal ${_numFmt(w.goal)} kg' : null,
              ),
            ),
            const SizedBox(height: 12),
            logs.when(
              loading: () => const SkeletonBox(height: 220),
              error: (e, _) => ErrorView(
                error: e,
                onRetry: () => ref.invalidate(clientDailyLogsProvider(clientId)),
              ),
              data: (list) {
                final cutoff =
                    dateOnly(DateTime.now()).subtract(Duration(days: days));
                final scoped = list
                    .where((l) => !l.date.isBefore(cutoff))
                    .toList()
                    .reversed
                    .toList();
                final recent = scoped.length > 12
                    ? scoped.sublist(scoped.length - 12)
                    : scoped;

                final stepBars = recent
                    .where((l) => l.steps != null && l.steps! > 0)
                    .map((l) => _BarPoint(
                          label: '${l.date.day}/${l.date.month}',
                          value: l.steps!.toDouble(),
                          valueLabel: _intFmt(l.steps!),
                          color: l.steps! >= 6000 ? p.good : p.action,
                        ))
                    .toList();

                final waterBars = recent
                    .where((l) => l.waterLiters != null && l.waterLiters! > 0)
                    .map((l) => _BarPoint(
                          label: '${l.date.day}/${l.date.month}',
                          value: l.waterLiters!,
                          valueLabel: '${_numFmt(l.waterLiters)}L',
                          color: p.water,
                        ))
                    .toList();

                final sleepBars = recent
                    .where((l) => l.sleepHours != null && l.sleepHours! > 0)
                    .map((l) => _BarPoint(
                          label: '${l.date.day}/${l.date.month}',
                          value: l.sleepHours!,
                          valueLabel: '${_numFmt(l.sleepHours)}h',
                          color: p.action,
                        ))
                    .toList();

                return Column(children: [
                  _BarChartCard(
                    title: 'Daily steps',
                    emptyText: 'No step logs in the last ${days}d.',
                    bars: stepBars,
                  ),
                  const SizedBox(height: 12),
                  _BarChartCard(
                    title: 'Hydration (L)',
                    emptyText: 'No water logs in the last ${days}d.',
                    bars: waterBars,
                  ),
                  const SizedBox(height: 12),
                  _BarChartCard(
                    title: 'Sleep (hours)',
                    emptyText: 'No sleep logs in the last ${days}d.',
                    bars: sleepBars,
                  ),
                ]);
              },
            ),
          ],
        ],
      ),
    );
  }
}

class _WorkoutTrackerBody extends StatelessWidget {
  const _WorkoutTrackerBody({required this.data, required this.days});
  final Map<String, dynamic> data;
  final int days;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final metrics = jmap(data['metrics']) ?? const {};
    final prev = jmap(data['previous']) ?? const {};

    final completed = ji(metrics['completed']) ?? 0;
    final extra = ji(metrics['extra']) ?? 0;
    final planned = ji(metrics['planned']) ?? 0;
    final adherence = ji(metrics['adherencePct']);
    final volumeKg = jd(metrics['volumeKg']) ?? 0;
    final prevVolumeKg = jd(prev['volumeKg']) ?? 0;
    final sets = ji(metrics['sets']) ?? 0;
    final minutes = ji(metrics['trainingMinutes']) ?? 0;
    final streak = ji(jmap(data['streak'])?['current']) ?? 0;

    final volDiff = (volumeKg - prevVolumeKg).round();
    final weekly = jlist(data['weekly']);
    final muscleSets = jlist(data['muscleSets']);
    final lifts = jlist(data['lifts']);
    final dayRows = jlist(data['days']);

    // Completed workout sessions from `days` (most recent first)
    final completedSessions = dayRows
        .where((d) => js(jmap(d['session'])?['status']) == 'COMPLETED')
        .toList()
        .reversed
        .toList();

    final weeklyBars = weekly.map((w) {
      final rawDate = js(w['weekStart']) ?? '';
      final dt = rawDate.isEmpty ? null : parseDateOnly(rawDate);
      final vol = jd(w['volumeKg']) ?? 0;
      return _BarPoint(
        label: dt == null ? rawDate : '${dt.day}/${dt.month}',
        value: vol,
        valueLabel: vol >= 1000
            ? '${(vol / 1000).toStringAsFixed(1)}t'
            : '${vol.round()}',
        color: p.action,
      );
    }).toList();

    final sessionBars = completedSessions.take(10).toList().reversed.map((d) {
      final s = jmap(d['session'])!;
      final rawDate = js(d['date']) ?? '';
      final dt = rawDate.isEmpty ? null : parseDateOnly(rawDate);
      final vol = jd(s['volumeKg']) ?? 0;
      return _BarPoint(
        label: dt == null ? '' : '${dt.day}/${dt.month}',
        value: vol,
        valueLabel: vol >= 1000
            ? '${(vol / 1000).toStringAsFixed(1)}t'
            : '${vol.round()}',
        color: p.good,
      );
    }).toList();

    final maxMuscle = muscleSets.isEmpty
        ? 1
        : muscleSets
            .map((m) => ji(m['sets']) ?? 0)
            .reduce(math.max)
            .clamp(1, 9999);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        // 4-Tile Workout KPI Grid
        LayoutBuilder(builder: (context, c) {
          const gap = 8.0;
          final cols = c.maxWidth >= 520 ? 4 : 2;
          final w = (c.maxWidth - gap * (cols - 1)) / cols;
          final tiles = [
            FigureTile(
              label: prevVolumeKg > 0 && volDiff != 0
                  ? 'Total lifted (${volDiff > 0 ? '+' : ''}${_intFmt(volDiff)} kg)'
                  : 'Total weight lifted',
              value: '${_kgFmt(volumeKg)} kg',
              color: volumeKg > 0 ? p.action : null,
            ),
            FigureTile(
              label: adherence != null
                  ? 'Workouts ($adherence% adherence)'
                  : 'Workouts completed',
              value: planned > 0
                  ? '${completed + extra}/$planned'
                  : '${completed + extra}',
              color: (adherence ?? 0) >= 75 ? p.good : null,
            ),
            FigureTile(
              label: 'Sets & time (${minutes}m)',
              value: '$sets sets',
            ),
            FigureTile(
              label: 'Active streak',
              value: plural(streak, 'day'),
              color: streak > 0 ? p.good : null,
            ),
          ];
          return Wrap(
            spacing: gap,
            runSpacing: gap,
            children: [for (final t in tiles) SizedBox(width: w, child: t)],
          );
        }),
        const SizedBox(height: 12),

        // Weekly Weight Lifted Bar Chart
        _BarChartCard(
          title: 'Weekly weight lifted (kg)',
          subtitle: '${days}d window',
          emptyText: 'No completed workouts in the last ${days}d.',
          bars: weeklyBars,
        ),
        const SizedBox(height: 12),

        // Per-Session Weight Lifted Bar Chart
        _BarChartCard(
          title: 'Weight lifted per workout (kg)',
          subtitle: '${completedSessions.length} sessions',
          emptyText: 'No completed sessions yet.',
          bars: sessionBars,
        ),
        const SizedBox(height: 12),

        // Muscle Group Volume Bars
        const SectionHeader('Sets by muscle group'),
        AppCard(
          padding: const EdgeInsets.all(14),
          child: muscleSets.isEmpty
              ? Text('No sets logged in the last ${days}d.',
                  style: AppText.caption.copyWith(color: p.muted))
              : Column(children: [
                  for (var i = 0; i < muscleSets.length; i++) ...[
                    if (i > 0) const SizedBox(height: 10),
                    Builder(builder: (_) {
                      final m = muscleSets[i];
                      final group = (js(m['group']) ?? 'Other').toString();
                      final count = ji(m['sets']) ?? 0;
                      final frac = (count / maxMuscle).clamp(0.05, 1.0);
                      return Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(children: [
                            Expanded(
                              child: Text(
                                group[0].toUpperCase() +
                                    group.substring(1).toLowerCase(),
                                style: AppText.caption.copyWith(
                                  fontWeight: FontWeight.w700,
                                  color: p.text,
                                ),
                              ),
                            ),
                            Text(
                              '$count ${count == 1 ? 'set' : 'sets'}',
                              style: AppText.caption.copyWith(
                                color: p.muted,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ]),
                          const SizedBox(height: 5),
                          ClipRRect(
                            borderRadius: BorderRadius.circular(4),
                            child: Container(
                              height: 8,
                              width: double.infinity,
                              color: p.surfaceHigh,
                              child: FractionallySizedBox(
                                alignment: Alignment.centerLeft,
                                widthFactor: frac,
                                child: Container(color: p.text),
                              ),
                            ),
                          ),
                        ],
                      );
                    }),
                  ],
                ]),
        ),
        const SizedBox(height: 12),

        // Top Lifts & Personal Records
        const SectionHeader('Top lifts & personal records'),
        AppCard(
          padding: EdgeInsets.zero,
          child: lifts.isEmpty
              ? Padding(
                  padding: const EdgeInsets.all(14),
                  child: Text('No weighted sets logged in this period.',
                      style: AppText.caption.copyWith(color: p.muted)),
                )
              : Column(children: [
                  for (var i = 0; i < lifts.length; i++) ...[
                    if (i > 0)
                      Divider(
                          height: 1, indent: 14, endIndent: 14, color: p.line),
                    Builder(builder: (_) {
                      final l = lifts[i];
                      final name = js(l['name']) ?? 'Exercise';
                      final setsCount = ji(l['sets']) ?? 0;
                      final best = jmap(l['best']) ?? const {};
                      final wKg = jd(best['weightKg']) ?? 0;
                      final reps = ji(best['reps']) ?? 0;
                      final e1rm = jd(best['e1rm']) ?? 0;
                      final isPr = l['isPersonalBest'] == true;
                      return Padding(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 14, vertical: 11),
                        child: Row(children: [
                          Expanded(
                            child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(children: [
                                    Flexible(
                                      child: Text(
                                        name,
                                        style: AppText.bodyStrong
                                            .copyWith(fontSize: 13.5),
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                      ),
                                    ),
                                    if (isPr) ...[
                                      const SizedBox(width: 6),
                                      Container(
                                        padding: const EdgeInsets.symmetric(
                                            horizontal: 6, vertical: 1.5),
                                        decoration: BoxDecoration(
                                          color: p.good.withValues(alpha: 0.12),
                                          borderRadius:
                                              BorderRadius.circular(8),
                                        ),
                                        child: Text(
                                          'PR',
                                          style: AppText.caption.copyWith(
                                            color: p.good,
                                            fontSize: 10,
                                            fontWeight: FontWeight.w800,
                                          ),
                                        ),
                                      ),
                                    ],
                                  ]),
                                  const SizedBox(height: 2),
                                  Text(
                                    'Best: ${_numFmt(wKg)} kg × $reps  ·  $setsCount sets',
                                    style: AppText.caption
                                        .copyWith(color: p.muted),
                                  ),
                                ]),
                          ),
                          Column(
                              crossAxisAlignment: CrossAxisAlignment.end,
                              children: [
                                Text(
                                  '${_numFmt(e1rm)} kg',
                                  style: AppText.bodyStrong
                                      .copyWith(fontSize: 13.5),
                                ),
                                Text(
                                  'est. 1RM',
                                  style: AppText.caption.copyWith(
                                      color: p.muted, fontSize: 10.5),
                                ),
                              ]),
                        ]),
                      );
                    }),
                  ],
                ]),
        ),
        const SizedBox(height: 12),

        // Completed Sessions Breakdown
        const SectionHeader('Completed workout sessions'),
        AppCard(
          padding: EdgeInsets.zero,
          child: completedSessions.isEmpty
              ? Padding(
                  padding: const EdgeInsets.all(14),
                  child: Text('No completed workouts in this period.',
                      style: AppText.caption.copyWith(color: p.muted)),
                )
              : Column(children: [
                  for (var i = 0;
                      i < completedSessions.take(10).length;
                      i++) ...[
                    if (i > 0)
                      Divider(
                          height: 1, indent: 14, endIndent: 14, color: p.line),
                    Builder(builder: (_) {
                      final d = completedSessions[i];
                      final s = jmap(d['session'])!;
                      final rawDate = js(d['date']) ?? '';
                      final dt =
                          rawDate.isEmpty ? null : parseDateOnly(rawDate);
                      final title = js(s['title']) ?? 'Workout';
                      final sSets = ji(s['sets']) ?? 0;
                      final sVol = jd(s['volumeKg']) ?? 0;
                      final durSec = ji(s['durationSec']);
                      final mins =
                          durSec == null ? null : (durSec / 60).round();
                      return Padding(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 14, vertical: 11),
                        child: Row(children: [
                          IconTile(
                            icon: Icons.fitness_center_rounded,
                            color: p.good,
                            size: 32,
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(title,
                                      style: AppText.bodyStrong
                                          .copyWith(fontSize: 13.5)),
                                  Text(
                                    [
                                      if (dt != null) shortDate(dt),
                                      '$sSets sets',
                                      if (mins != null && mins > 0) '${mins}m',
                                    ].join(' · '),
                                    style: AppText.caption
                                        .copyWith(color: p.muted),
                                  ),
                                ]),
                          ),
                          Text(
                            '${_kgFmt(sVol)} kg',
                            style: AppText.bodyStrong.copyWith(
                              fontSize: 13.5,
                              color: p.action,
                            ),
                          ),
                        ]),
                      );
                    }),
                  ],
                ]),
        ),
      ],
    );
  }
}

class _SwitchTab extends StatelessWidget {
  const _SwitchTab({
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
      color: selected ? p.surface : Colors.transparent,
      borderRadius: BorderRadius.circular(9),
      child: InkWell(
        borderRadius: BorderRadius.circular(9),
        onTap: () {
          Haptics.tap();
          onTap();
        },
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 8),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(9),
            border: selected ? Border.all(color: p.line) : null,
          ),
          child: Center(
            child: Text(
              label,
              style: AppText.caption.copyWith(
                color: selected ? p.text : p.muted,
                fontWeight: selected ? FontWeight.w700 : FontWeight.w600,
                fontSize: 12.5,
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _BarPoint {
  const _BarPoint({
    required this.label,
    required this.value,
    required this.valueLabel,
    required this.color,
  });

  final String label;
  final double value;
  final String valueLabel;
  final Color color;
}

class _BarChartCard extends StatelessWidget {
  const _BarChartCard({
    required this.title,
    required this.emptyText,
    required this.bars,
    this.subtitle,
  });

  final String title;
  final String emptyText;
  final List<_BarPoint> bars;
  final String? subtitle;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final maxVal = bars.isEmpty
        ? 1.0
        : bars.map((b) => b.value).reduce(math.max).clamp(1.0, double.infinity);

    return AppCard(
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(children: [
            Expanded(child: Text(title, style: AppText.bodyStrong)),
            if (subtitle != null)
              Text(subtitle!,
                  style: AppText.caption.copyWith(color: p.muted)),
          ]),
          const SizedBox(height: 12),
          if (bars.isEmpty)
            Text(emptyText, style: AppText.caption.copyWith(color: p.muted))
          else
            SizedBox(
              height: 124,
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  for (final b in bars)
                    Expanded(
                      child: Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 3),
                        child: Column(
                          mainAxisAlignment: MainAxisAlignment.end,
                          children: [
                            FittedBox(
                              fit: BoxFit.scaleDown,
                              child: Text(
                                b.valueLabel,
                                style: AppText.caption.copyWith(
                                  fontSize: 9.5,
                                  color: p.muted,
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                            ),
                            const SizedBox(height: 4),
                            Expanded(
                              child: Align(
                                alignment: Alignment.bottomCenter,
                                child: FractionallySizedBox(
                                  heightFactor:
                                      (b.value / maxVal).clamp(0.10, 1.0),
                                  child: Container(
                                    width: double.infinity,
                                    constraints:
                                        const BoxConstraints(maxWidth: 26),
                                    decoration: BoxDecoration(
                                      color: b.color,
                                      borderRadius: const BorderRadius.vertical(
                                        top: Radius.circular(5),
                                      ),
                                    ),
                                  ),
                                ),
                              ),
                            ),
                            const SizedBox(height: 5),
                            FittedBox(
                              fit: BoxFit.scaleDown,
                              child: Text(
                                b.label,
                                style: AppText.caption.copyWith(
                                  fontSize: 9.5,
                                  color: p.muted,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}

class _RangePill extends StatelessWidget {
  const _RangePill({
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
      borderRadius: BorderRadius.circular(18),
      child: InkWell(
        borderRadius: BorderRadius.circular(18),
        onTap: () {
          Haptics.tap();
          onTap();
        },
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 5),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(18),
            border: Border.all(color: selected ? p.text : p.line),
          ),
          child: Text(
            label,
            style: AppText.caption.copyWith(
              color: selected ? p.surface : p.text,
              fontWeight: selected ? FontWeight.w700 : FontWeight.w600,
              fontSize: 12,
            ),
          ),
        ),
      ),
    );
  }
}
