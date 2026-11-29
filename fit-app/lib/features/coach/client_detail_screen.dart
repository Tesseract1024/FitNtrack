import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/api/api_exception.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/common.dart';
import '../auth/session_controller.dart';
import '../client/profile/profile_providers.dart';
import 'clients_screen.dart' show kDefaultPasswordSuffix;
import 'data/coach_models.dart';
import 'data/coach_providers.dart';
import 'widgets/assign_sheet.dart';
import 'widgets/coach_widgets.dart';
import 'widgets/review_sheet.dart';

const _dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

class ClientDetailScreen extends ConsumerWidget {
  const ClientDetailScreen({super.key, required this.clientId});
  final String clientId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final overview = ref.watch(clientOverviewProvider(clientId));
    final name = overview.asData?.value.client.fullName ?? '';

    return Scaffold(
      appBar: AppBar(
        title: Text(name),
        actions: [
          if (overview.asData?.value.client.isActive == true)
            IconButton(
              tooltip: 'Message',
              icon: const Icon(Icons.chat_bubble_outline_rounded),
              onPressed: () => context.push('/coach/chat/$clientId'),
            ),
          if (overview.asData?.value != null) _Menu(o: overview.asData!.value),
        ],
      ),
      body: overview.when(
        loading: () => const Padding(
          padding: EdgeInsets.all(16),
          child: Column(children: [SkeletonBox(height: 120), SizedBox(height: 12), SkeletonBox(height: 52), SizedBox(height: 12), SkeletonBox(height: 200)]),
        ),
        error: (e, _) => ErrorView(error: e, onRetry: () => ref.invalidate(clientOverviewProvider(clientId))),
        data: (o) => DefaultTabController(
          length: 4,
          child: NestedScrollView(
            headerSliverBuilder: (_, __) => [
              SliverToBoxAdapter(child: _Header(o: o)),
              SliverPersistentHeader(
                pinned: true,
                delegate: _TabsDelegate(
                  TabBar(
                    isScrollable: true,
                    tabAlignment: TabAlignment.start,
                    tabs: [
                      const Tab(text: 'Overview'),
                      Tab(text: o.unreviewedCheckins > 0 ? 'Check-ins (${o.unreviewedCheckins})' : 'Check-ins'),
                      const Tab(text: 'Progress'),
                      const Tab(text: 'Notes'),
                    ],
                  ),
                  context.palette.bg,
                ),
              ),
            ],
            body: TabBarView(children: [
              _OverviewTab(o: o),
              _CheckinsTab(clientId: clientId),
              _ProgressTab(o: o),
              _NotesTab(clientId: clientId),
            ]),
          ),
        ),
      ),
    );
  }
}

class _TabsDelegate extends SliverPersistentHeaderDelegate {
  _TabsDelegate(this.tabs, this.bg);
  final TabBar tabs;
  final Color bg;
  @override
  double get minExtent => tabs.preferredSize.height;
  @override
  double get maxExtent => tabs.preferredSize.height;
  @override
  Widget build(BuildContext context, double shrinkOffset, bool overlapsContent) => ColoredBox(color: bg, child: tabs);
  @override
  bool shouldRebuild(covariant _TabsDelegate old) => old.tabs != tabs || old.bg != bg;
}

class _Header extends ConsumerWidget {
  const _Header({required this.o});
  final ClientOverview o;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = context.palette;
    final c = o.client;
    final kind = switch (c.usernameType) { 'EMAIL' => ' (email)', 'PHONE' => ' (mobile)', _ => '' };
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 4, 16, 12),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        AppCard(
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Initials(name: c.fullName, size: 52),
            const SizedBox(width: 14),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Wrap(spacing: 6, runSpacing: 4, children: [
                  StatusChip(labelForStatus(c.status), tone: toneForStatus(c.status)),
                  if (c.usingDefaultPassword) const StatusChip('Starting password', tone: ChipTone.due),
                ]),
                const SizedBox(height: 6),
                if (c.username != null)
                  Text.rich(TextSpan(children: [
                    TextSpan(text: 'Signs in as ', style: AppText.body.copyWith(color: p.muted, fontSize: 15)),
                    TextSpan(text: c.username, style: AppText.bodyStrong.copyWith(fontSize: 15)),
                    TextSpan(text: kind, style: AppText.body.copyWith(color: p.muted, fontSize: 15)),
                  ])),
                Text(c.email, maxLines: 1, overflow: TextOverflow.ellipsis, style: AppText.body.copyWith(color: p.muted, fontSize: 15)),
                if ((c.phone ?? '').isNotEmpty) Text(c.phone!, style: AppText.body.copyWith(color: p.muted, fontSize: 15)),
              ]),
            ),
          ]),
        ),
        const SizedBox(height: 12),
        if (c.isActive)
          FilledButton.icon(
            onPressed: () => viewAsClient(context, ref, id: c.id, name: c.fullName),
            icon: const Icon(Icons.visibility_rounded),
            label: Text('View as ${c.fullName.split(' ').first}'),
          )
        else if (c.hasNoLogin)
          FilledButton.icon(
            onPressed: () => _setUpLogin(context, ref, c),
            icon: const Icon(Icons.key_rounded),
            label: const Text('Set up login'),
          )
        else
          FilledButton.icon(
            onPressed: () => _setStatus(context, ref, c, 'reactivate'),
            icon: const Icon(Icons.play_arrow_rounded),
            label: const Text('Reactivate'),
          ),
      ]),
    );
  }
}

// ---------------------------------------------------------------- actions --

class _Menu extends ConsumerWidget {
  const _Menu({required this.o});
  final ClientOverview o;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = o.client;
    return PopupMenuButton<String>(
      tooltip: 'More actions',
      onSelected: (v) {
        switch (v) {
          case 'reset':
            _resetPassword(context, ref, c);
          case 'setup':
            _setUpLogin(context, ref, c);
          case 'suspend':
            _setStatus(context, ref, c, 'suspend');
          case 'reactivate':
            _setStatus(context, ref, c, 'reactivate');
          case 'assign':
            showAssignSheet(context, clientId: c.id, clientName: c.fullName);
          case 'remove':
            _remove(context, ref, c);
        }
      },
      itemBuilder: (_) => [
        if (c.isActive) const PopupMenuItem(value: 'assign', child: Text('Assign a program')),
        if (c.hasNoLogin)
          const PopupMenuItem(value: 'setup', child: Text('Set up login'))
        else
          const PopupMenuItem(value: 'reset', child: Text('Reset password')),
        if (c.isActive) const PopupMenuItem(value: 'suspend', child: Text('Suspend')),
        if (c.isSuspended) const PopupMenuItem(value: 'reactivate', child: Text('Reactivate')),
        const PopupMenuItem(value: 'remove', child: Text('Remove client')),
      ],
    );
  }
}

Future<void> _resetPassword(BuildContext context, WidgetRef ref, ClientSummary c) async {
  final ok = await confirm(
    context,
    title: 'Reset password?',
    body: '${c.fullName} is signed out on every device and the password goes back to '
        '${c.username ?? 'username'}$kDefaultPasswordSuffix',
    action: 'Reset password',
  );
  if (!ok || !context.mounted) return;
  final messenger = ScaffoldMessenger.of(context);
  try {
    final r = await ref.read(apiProvider).post('/admin/clients/${c.id}/reset-password', body: <String, Object>{});
    invalidateClient(ref, c.id);
    if (!context.mounted) return;
    await showLoginDetails(context,
        name: c.fullName,
        login: LoginDetails.fromJson(r.map),
        intro: 'The password is back to the starting one. Share the details again.');
  } catch (e) {
    messenger.showSnackBar(SnackBar(content: Text(ApiException.wrap(e).message)));
  }
}

Future<void> _setUpLogin(BuildContext context, WidgetRef ref, ClientSummary c) async {
  final login = await showModalBottomSheet<LoginDetails>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    builder: (_) => _SetUpLoginSheet(client: c),
  );
  if (login == null || !context.mounted) return;
  invalidateClient(ref, c.id);
  await showLoginDetails(context, name: c.fullName, login: login, intro: '${c.fullName} can sign in to the app now. Share these details with them.');
}

Future<void> _setStatus(BuildContext context, WidgetRef ref, ClientSummary c, String action) async {
  final suspend = action == 'suspend';
  if (suspend) {
    final ok = await confirm(
      context,
      title: 'Suspend ${c.fullName}?',
      body: 'They are signed out and cannot use the app until you reactivate them. Their history is kept.',
      action: 'Suspend',
      danger: true,
    );
    if (!ok || !context.mounted) return;
  }
  final messenger = ScaffoldMessenger.of(context);
  try {
    await ref.read(apiProvider).post('/admin/clients/${c.id}/$action');
    invalidateClient(ref, c.id);
    messenger.showSnackBar(SnackBar(content: Text(suspend ? '${c.fullName} suspended' : '${c.fullName} reactivated')));
  } catch (e) {
    messenger.showSnackBar(SnackBar(content: Text(ApiException.wrap(e).message)));
  }
}

Future<void> _remove(BuildContext context, WidgetRef ref, ClientSummary c) async {
  final ok = await confirm(
    context,
    title: 'Remove ${c.fullName}?',
    body: 'They can no longer sign in and disappear from your lists. Their history is kept: add them again '
        'with the same email to bring everything back.',
    action: 'Remove',
    danger: true,
  );
  if (!ok || !context.mounted) return;
  final messenger = ScaffoldMessenger.of(context);
  final router = GoRouter.of(context);
  try {
    await ref.read(apiProvider).delete('/admin/clients/${c.id}');
    ref.invalidate(clientsProvider);
    ref.invalidate(overviewProvider);
    messenger.showSnackBar(SnackBar(content: Text('${c.fullName} removed')));
    router.pop();
  } catch (e) {
    messenger.showSnackBar(SnackBar(content: Text(ApiException.wrap(e).message)));
  }
}

class _SetUpLoginSheet extends ConsumerStatefulWidget {
  const _SetUpLoginSheet({required this.client});
  final ClientSummary client;
  @override
  ConsumerState<_SetUpLoginSheet> createState() => _SetUpLoginState();
}

class _SetUpLoginState extends ConsumerState<_SetUpLoginSheet> {
  late final _u = TextEditingController(
    text: widget.client.fullName.trim().split(RegExp(r'\s+')).first.toLowerCase().replaceAll(RegExp(r'[^a-z0-9._-]'), ''),
  );
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _u.addListener(() => setState(() {}));
  }

  @override
  void dispose() {
    _u.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final r = await ref.read(apiProvider).post('/admin/clients/${widget.client.id}/reset-password', body: {'username': _u.text.trim()});
      if (!mounted) return;
      Haptics.success();
      Navigator.of(context).pop(LoginDetails.fromJson(r.map));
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
    final u = _u.text.trim();
    final problem = u.isEmpty ? null : usernameProblem(u);
    return Padding(
      padding: EdgeInsets.fromLTRB(16, 0, 16, MediaQuery.of(context).viewInsets.bottom + 24),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text('Set up login', style: AppText.title),
        const SizedBox(height: 4),
        Text('${widget.client.fullName} was added with the old invitation link and has no login yet.',
            style: AppText.body.copyWith(color: p.muted, fontSize: 15)),
        const SizedBox(height: 16),
        TextField(
          controller: _u,
          enabled: !_busy,
          autofocus: true,
          autocorrect: false,
          inputFormatters: [
            FilteringTextInputFormatter.deny(RegExp(r'\s')),
            LengthLimitingTextInputFormatter(30),
            TextInputFormatter.withFunction((_, v) => v.copyWith(text: v.text.toLowerCase())),
          ],
          decoration: InputDecoration(
            labelText: 'Username',
            errorText: problem ?? _error,
            helperText: u.isEmpty ? null : 'Starting password: $u$kDefaultPasswordSuffix',
          ),
        ),
        const SizedBox(height: 16),
        FilledButton(
          onPressed: _busy || u.isEmpty || problem != null ? null : _save,
          child: _busy
              ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.5))
              : const Text('Create login'),
        ),
      ]),
    );
  }
}

// ------------------------------------------------------------------- tabs --

class _OverviewTab extends StatelessWidget {
  const _OverviewTab({required this.o});
  final ClientOverview o;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    String kg(double? v) => v == null ? '–' : (v == v.roundToDouble() ? v.toStringAsFixed(0) : v.toStringAsFixed(1));
    final adherence = o.adherencePct;
    return ListView(padding: const EdgeInsets.fromLTRB(16, 12, 16, 32), children: [
      LayoutBuilder(builder: (context, c) {
        const gap = 10.0;
        final cols = c.maxWidth >= 560 ? 4 : 2;
        final w = (c.maxWidth - gap * (cols - 1)) / cols;
        final tiles = [
          FigureTile(
            label: 'Workouts, last 30 days',
            value: adherence == null ? 'No plan' : '${o.workoutsCompleted}/${o.workoutsScheduled}',
            color: adherence == null ? null : (adherence >= 75 ? p.good : adherence >= 40 ? p.dueText : p.bad),
          ),
          FigureTile(label: 'Check-in compliance', value: '${o.checkinCompliancePct}%'),
          FigureTile(label: 'Current streak', value: plural(o.streakDays, 'day')),
          FigureTile(label: 'Weight now', value: o.currentKg == null ? 'Not logged' : '${kg(o.currentKg)} kg'),
        ];
        return Wrap(spacing: gap, runSpacing: gap, children: [for (final t in tiles) SizedBox(width: w, child: t)]);
      }),
      const SizedBox(height: 16),
      const SectionHeader('Program'),
      AppCard(
        child: o.programName == null
            ? Row(children: [
                Expanded(child: Text('No program yet.', style: AppText.body.copyWith(color: p.muted))),
                if (o.client.isActive)
                  FilledButton(
                    onPressed: () => showAssignSheet(context, clientId: o.client.id, clientName: o.client.fullName),
                    child: const Text('Assign'),
                  ),
              ])
            : Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(o.programName!, style: AppText.subtitle),
                const SizedBox(height: 4),
                Text(
                  [
                    if (o.programStart != null) 'Started ${shortDate(o.programStart!)}',
                    if (o.trainingWeekdays.isNotEmpty) o.trainingWeekdays.map((d) => _dayNames[d - 1]).join(', '),
                  ].join('  ·  '),
                  style: AppText.body.copyWith(color: p.muted, fontSize: 15),
                ),
                const SizedBox(height: 10),
                Wrap(spacing: 8, runSpacing: 8, children: [
                  if (o.programId != null)
                    FilledButton.tonalIcon(
                      onPressed: () => context.push('/coach/library/programs/${o.programId}/edit'),
                      icon: const Icon(Icons.edit_outlined),
                      label: const Text('Edit plan'),
                    ),
                  OutlinedButton(
                    onPressed: () => showAssignSheet(context, clientId: o.client.id, clientName: o.client.fullName),
                    child: const Text('Change program'),
                  ),
                ]),
              ]),
      ),
      const SizedBox(height: 16),
      const SectionHeader('Recent sessions'),
      if (o.recentSessions.isEmpty)
        Text('No finished sessions yet.', style: AppText.body.copyWith(color: p.muted))
      else
        AppCard(
          padding: EdgeInsets.zero,
          child: Column(children: [
            for (var i = 0; i < o.recentSessions.length; i++) ...[
              if (i > 0) Divider(height: 1, color: p.line),
              Padding(
                padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
                child: Row(children: [
                  Icon(
                    o.recentSessions[i].status == 'COMPLETED' ? Icons.check_circle_rounded : Icons.remove_circle_outline_rounded,
                    color: o.recentSessions[i].status == 'COMPLETED' ? p.good : p.muted,
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(o.recentSessions[i].title, style: AppText.bodyStrong),
                      Text(
                        [
                          if (o.recentSessions[i].date != null) shortDate(o.recentSessions[i].date!),
                          if (o.recentSessions[i].status == 'SKIPPED') 'Skipped' else plural(o.recentSessions[i].sets, 'set'),
                          if (o.recentSessions[i].durationSec != null) '${(o.recentSessions[i].durationSec! / 60).round()} min',
                        ].join('  ·  '),
                        style: AppText.caption.copyWith(color: p.muted, fontSize: 13),
                      ),
                    ]),
                  ),
                ]),
              ),
            ],
          ]),
        ),
    ]);
  }
}

class _CheckinsTab extends ConsumerWidget {
  const _CheckinsTab({required this.clientId});
  final String clientId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = context.palette;
    return ref.watch(clientSubmissionsProvider(clientId)).when(
          loading: () => const Padding(padding: EdgeInsets.all(16), child: SkeletonBox(height: 160)),
          error: (e, _) => ErrorView(error: e, onRetry: () => ref.invalidate(clientSubmissionsProvider(clientId))),
          data: (list) => list.isEmpty
              ? Center(child: Text('No check-ins yet.', style: AppText.body.copyWith(color: p.muted)))
              : ListView.separated(
                  padding: const EdgeInsets.fromLTRB(16, 12, 16, 32),
                  itemCount: list.length,
                  separatorBuilder: (_, __) => const SizedBox(height: 8),
                  itemBuilder: (_, i) {
                    final s = list[i];
                    return AppCard(
                      onTap: () => showReviewSheet(context, s.id),
                      child: Row(children: [
                        Expanded(
                          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            Text(s.templateName, style: AppText.bodyStrong),
                            Text(s.forDate == null ? '' : shortDate(s.forDate!), style: AppText.caption.copyWith(color: p.muted, fontSize: 13)),
                          ]),
                        ),
                        s.reviewed ? const StatusChip('Reviewed', tone: ChipTone.good) : const StatusChip('To review', tone: ChipTone.due),
                        const SizedBox(width: 4),
                        Icon(Icons.chevron_right_rounded, color: p.muted),
                      ]),
                    );
                  },
                ),
        );
  }
}

class _ProgressTab extends ConsumerWidget {
  const _ProgressTab({required this.o});
  final ClientOverview o;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = context.palette;
    String n(double? v) => v == null ? '–' : (v == v.roundToDouble() ? v.toStringAsFixed(0) : v.toStringAsFixed(1));
    final logs = ref.watch(clientDailyLogsProvider(o.client.id));
    return ListView(padding: const EdgeInsets.fromLTRB(16, 12, 16, 32), children: [
      AppCard(
        child: Row(mainAxisAlignment: MainAxisAlignment.spaceAround, children: [
          _Mini(label: 'Start', value: o.startingKg == null ? '–' : '${n(o.startingKg)} kg'),
          _Mini(label: 'Now', value: o.currentKg == null ? '–' : '${n(o.currentKg)} kg'),
          _Mini(label: 'Goal', value: o.goalKg == null ? '–' : '${n(o.goalKg)} kg'),
          _Mini(
            label: 'Change',
            value: o.changeKg == null ? '–' : '${o.changeKg! > 0 ? '+' : ''}${n(o.changeKg)} kg',
          ),
        ]),
      ),
      const SizedBox(height: 16),
      const SectionHeader('Daily logs, last 30 days'),
      logs.when(
        loading: () => const SkeletonBox(height: 160),
        error: (e, _) => SizedBox(height: 180, child: ErrorView(error: e, onRetry: () => ref.invalidate(clientDailyLogsProvider(o.client.id)))),
        data: (list) => list.isEmpty
            ? Text('No daily logs yet.', style: AppText.body.copyWith(color: p.muted))
            : AppCard(
                padding: EdgeInsets.zero,
                child: Column(children: [
                  for (var i = 0; i < list.length; i++) ...[
                    if (i > 0) Divider(height: 1, color: p.line),
                    Padding(
                      padding: const EdgeInsets.fromLTRB(14, 10, 14, 10),
                      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        SizedBox(width: 64, child: Text(shortDate(list[i].date), style: AppText.bodyStrong.copyWith(fontSize: 15))),
                        Expanded(
                          child: Wrap(spacing: 10, runSpacing: 4, children: [
                            if (list[i].weightKg != null) _Tag('${n(list[i].weightKg)} kg'),
                            if (list[i].steps != null) _Tag('${list[i].steps} steps'),
                            if (list[i].sleepHours != null) _Tag('${n(list[i].sleepHours)} h sleep'),
                            if (list[i].waterLiters != null && list[i].waterLiters! > 0)
                              _Tag('${n(list[i].waterLiters)} L water', color: p.water),
                            if (list[i].energy != null) _Tag('Energy ${list[i].energy}/5'),
                            if (list[i].mood != null) _Tag('Mood ${list[i].mood}/5'),
                          ]),
                        ),
                      ]),
                    ),
                  ],
                ]),
              ),
      ),
    ]);
  }
}

class _Mini extends StatelessWidget {
  const _Mini({required this.label, required this.value});
  final String label, value;
  @override
  Widget build(BuildContext context) => Column(children: [
        Text(value, style: AppText.bodyStrong),
        Text(label, style: AppText.caption.copyWith(color: context.palette.muted, fontSize: 12)),
      ]);
}

class _Tag extends StatelessWidget {
  const _Tag(this.text, {this.color});
  final String text;
  final Color? color;
  @override
  Widget build(BuildContext context) =>
      Text(text, style: AppText.caption.copyWith(fontSize: 14, color: color ?? context.palette.text));
}

class _NotesTab extends ConsumerStatefulWidget {
  const _NotesTab({required this.clientId});
  final String clientId;
  @override
  ConsumerState<_NotesTab> createState() => _NotesState();
}

class _NotesState extends ConsumerState<_NotesTab> {
  final _body = TextEditingController();
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _body.addListener(() => setState(() {}));
  }

  @override
  void dispose() {
    _body.dispose();
    super.dispose();
  }

  void _done() {
    ref.invalidate(clientNotesProvider(widget.clientId));
    ref.invalidate(clientOverviewProvider(widget.clientId));
  }

  Future<void> _run(Future<void> Function() action, {String? ok}) async {
    final messenger = ScaffoldMessenger.of(context);
    setState(() => _busy = true);
    try {
      await action();
      _done();
      if (ok != null) messenger.showSnackBar(SnackBar(content: Text(ok)));
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text(ApiException.wrap(e).message)));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final api = ref.read(apiProvider);
    final id = widget.clientId;
    final notes = ref.watch(clientNotesProvider(id));
    return ListView(padding: const EdgeInsets.fromLTRB(16, 12, 16, 32), children: [
      Text('Private. Only you can see these.', style: AppText.caption.copyWith(color: p.muted, fontSize: 13)),
      const SizedBox(height: 8),
      TextField(
        controller: _body,
        enabled: !_busy,
        minLines: 2,
        maxLines: 6,
        textCapitalization: TextCapitalization.sentences,
        decoration: const InputDecoration(labelText: 'Add a note'),
      ),
      const SizedBox(height: 8),
      Align(
        alignment: Alignment.centerRight,
        child: FilledButton(
          onPressed: _busy || _body.text.trim().isEmpty
              ? null
              : () => _run(() async {
                    await api.post('/admin/clients/$id/notes', body: {'body': _body.text.trim()});
                    _body.clear();
                  }, ok: 'Note saved'),
          child: const Text('Save note'),
        ),
      ),
      const SizedBox(height: 12),
      notes.when(
        loading: () => const SkeletonBox(height: 120),
        error: (e, _) => SizedBox(height: 180, child: ErrorView(error: e, onRetry: () => ref.invalidate(clientNotesProvider(id)))),
        data: (list) => Column(children: [
          for (final n in list)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: AppCard(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(n.body, style: AppText.body),
                  const SizedBox(height: 6),
                  Row(children: [
                    if (n.isPinned) ...[Icon(Icons.push_pin_rounded, size: 16, color: p.action), const SizedBox(width: 4)],
                    Expanded(
                      child: Text(relativeTime(n.createdAt, never: ''), style: AppText.caption.copyWith(color: p.muted, fontSize: 12)),
                    ),
                    TextButton(
                      onPressed: _busy
                          ? null
                          // The backend needs the body with every update.
                          : () => _run(() => api.patch('/admin/clients/$id/notes/${n.id}', body: {'body': n.body, 'isPinned': !n.isPinned})),
                      child: Text(n.isPinned ? 'Unpin' : 'Pin'),
                    ),
                    TextButton(
                      style: TextButton.styleFrom(foregroundColor: p.bad),
                      onPressed: _busy
                          ? null
                          : () async {
                              final ok = await confirm(context, title: 'Delete this note?', body: 'This cannot be undone.', action: 'Delete', danger: true);
                              if (ok) await _run(() => api.delete('/admin/clients/$id/notes/${n.id}'), ok: 'Note deleted');
                            },
                      child: const Text('Delete'),
                    ),
                  ]),
                ]),
              ),
            ),
        ]),
      ),
    ]);
  }
}

// ignore: unused_element
const _keep = AppColors.ink;
