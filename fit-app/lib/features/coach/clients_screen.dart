import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/api/api_exception.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/json.dart';
import '../../core/widgets/common.dart';
import '../auth/session_controller.dart';
import '../client/profile/profile_providers.dart';
import 'data/coach_models.dart';
import 'data/coach_providers.dart';
import 'widgets/coach_widgets.dart';

const _filters = [
  ('', 'All'),
  ('ACTIVE', 'Active'),
  ('INVITED', 'No login yet'),
  ('SUSPENDED', 'Suspended'),
  ('DELETED', 'Deleted')
];

class ClientsScreen extends ConsumerStatefulWidget {
  const ClientsScreen({super.key, this.openAdd = false});
  final bool openAdd;
  @override
  ConsumerState<ClientsScreen> createState() => _ClientsScreenState();
}

class _ClientsScreenState extends ConsumerState<ClientsScreen> {
  final _search = TextEditingController();
  Timer? _debounce;
  String _query = '';
  String _status = '';

  @override
  void initState() {
    super.initState();
    if (widget.openAdd) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) showAddClientSheet(context);
      });
    }
  }

  @override
  void didUpdateWidget(covariant ClientsScreen old) {
    super.didUpdateWidget(old);
    // The tab stays alive, so a second "Add a client" link arrives here.
    if (widget.openAdd && !old.openAdd) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) showAddClientSheet(context);
      });
    }
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _search.dispose();
    super.dispose();
  }

  void _onSearch(String v) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 300), () {
      if (mounted) setState(() => _query = v);
    });
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final key = (_status, _query);
    final clients = ref.watch(clientsProvider(key));
    final side = math.max(16.0, (MediaQuery.sizeOf(context).width - 760) / 2);

    return Scaffold(
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => showAddClientSheet(context),
        icon: const Icon(Icons.person_add_alt_1_rounded),
        label: const Text('Add client'),
      ),
      body: SafeArea(
        bottom: false,
        child: RefreshIndicator(
          onRefresh: () async {
            ref.invalidate(clientsProvider(key));
            try {
              await ref.read(clientsProvider(key).future);
            } catch (_) {}
          },
          child: CustomScrollView(
            physics: const AlwaysScrollableScrollPhysics(),
            slivers: [
              SliverPadding(
                padding: EdgeInsets.fromLTRB(side, 16, side, 8),
                sliver: SliverList.list(children: [
                  Text('Clients', style: AppText.display),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _search,
                    onChanged: _onSearch,
                    textInputAction: TextInputAction.search,
                    decoration: InputDecoration(
                      hintText: 'Search name, email or username',
                      prefixIcon: const Icon(Icons.search_rounded),
                      suffixIcon: _search.text.isEmpty
                          ? null
                          : IconButton(
                              tooltip: 'Clear search',
                              icon: const Icon(Icons.close_rounded),
                              onPressed: () {
                                _search.clear();
                                _onSearch('');
                                setState(() {});
                              },
                            ),
                    ),
                  ),
                  const SizedBox(height: 10),
                  SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    child: Row(children: [
                      for (final f in _filters) ...[
                        ChoiceChip(
                          label: Text(f.$2),
                          selected: _status == f.$1,
                          onSelected: (_) {
                            Haptics.tap();
                            setState(() => _status = f.$1);
                          },
                        ),
                        const SizedBox(width: 8),
                      ],
                    ]),
                  ),
                  const SizedBox(height: 8),
                ]),
              ),
              clients.when(
                loading: () => SliverPadding(
                  padding: EdgeInsets.symmetric(horizontal: side),
                  sliver: SliverList.list(children: const [
                    SkeletonBox(height: 68),
                    SizedBox(height: 8),
                    SkeletonBox(height: 68),
                    SizedBox(height: 8),
                    SkeletonBox(height: 68),
                  ]),
                ),
                error: (e, _) => SliverFillRemaining(
                  hasScrollBody: false,
                  child: ErrorView(
                      error: e,
                      onRetry: () => ref.invalidate(clientsProvider(key))),
                ),
                data: (list) => list.isEmpty
                    ? SliverFillRemaining(
                        hasScrollBody: false,
                        child: Center(
                          child: Padding(
                            padding: const EdgeInsets.all(24),
                            child: Text(
                              _query.isNotEmpty || _status.isNotEmpty
                                  ? 'No clients match.'
                                  : 'No clients yet. Tap Add client to add your first.',
                              textAlign: TextAlign.center,
                              style: AppText.body.copyWith(color: p.muted),
                            ),
                          ),
                        ),
                      )
                    : SliverPadding(
                        padding: EdgeInsets.fromLTRB(side, 0, side, 96),
                        sliver: SliverList.separated(
                          itemCount: list.length,
                          separatorBuilder: (_, __) =>
                              const SizedBox(height: 8),
                          itemBuilder: (_, i) => _ClientTile(c: list[i]),
                        ),
                      ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _ClientTile extends StatelessWidget {
  const _ClientTile({required this.c});
  final ClientSummary c;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return AppCard(
      onTap: () => context.push('/coach/clients/${c.id}'),
      padding: const EdgeInsets.fromLTRB(14, 12, 10, 12),
      child: Row(children: [
        Initials(name: c.fullName, size: 42),
        const SizedBox(width: 12),
        Expanded(
          child:
              Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(c.fullName,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: AppText.bodyStrong),
            Text(c.username ?? c.email,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: AppText.caption.copyWith(color: p.muted, fontSize: 13)),
          ]),
        ),
        const SizedBox(width: 8),
        Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
          if (c.isDeleted)
            const StatusChip('Deleted', tone: ChipTone.bad)
          else
            StatusChip(labelForStatus(c.status), tone: toneForStatus(c.status)),
          const SizedBox(height: 4),
          Text(relativeTime(c.lastLoginAt, never: 'Never signed in'),
              style: AppText.caption.copyWith(color: p.muted, fontSize: 12)),
        ]),
      ]),
    );
  }
}

// ------------------------------------------------------------- add client --

Future<void> showAddClientSheet(BuildContext context) =>
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => const _AddClientSheet(),
    );

/// Password the backend gives new clients: username + this.
const kDefaultPasswordSuffix = '#713';

String _suggestUsername(String fullName) {
  final first = fullName.trim().split(RegExp(r'\s+')).first.toLowerCase();
  final clean = first.replaceAll(RegExp(r'[^a-z0-9._-]'), '');
  return clean.length > 30 ? clean.substring(0, 30) : clean;
}

class _AddClientSheet extends ConsumerStatefulWidget {
  const _AddClientSheet();
  @override
  ConsumerState<_AddClientSheet> createState() => _AddClientState();
}

class _AddClientState extends ConsumerState<_AddClientSheet> {
  final _name = TextEditingController(),
      _email = TextEditingController(),
      _username = TextEditingController(),
      _phone = TextEditingController(),
      _goal = TextEditingController(),
      _weight = TextEditingController();
  bool _usernameTouched = false, _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _name.addListener(() {
      if (!_usernameTouched) _username.text = _suggestUsername(_name.text);
      setState(() {});
    });
    _username.addListener(() => setState(() {}));
    _email.addListener(() => setState(() {}));
  }

  @override
  void dispose() {
    for (final c in [_name, _email, _username, _phone, _goal, _weight]) {
      c.dispose();
    }
    super.dispose();
  }

  String get _u => _username.text.trim().toLowerCase();

  Future<void> _save() async {
    final name = _name.text.trim(),
        email = _email.text.trim(),
        phone = _phone.text.trim();
    if (name.isEmpty || email.isEmpty) {
      setState(() => _error = 'Enter a name and an email.');
      return;
    }
    if (!RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(email)) {
      setState(() => _error = 'Enter a valid email address.');
      return;
    }
    final problem = usernameProblem(_u);
    if (problem != null) {
      setState(() => _error = problem);
      return;
    }
    if (phone.isNotEmpty && !phonePattern.hasMatch(phone)) {
      setState(() =>
          _error = 'Enter a valid mobile number, for example +91 98765 43210.');
      return;
    }
    final weight = double.tryParse(_weight.text.trim().replaceAll(',', '.'));
    final profile = <String, Object>{
      if (_goal.text.trim().isNotEmpty) 'goal': _goal.text.trim(),
      if (weight != null) 'startingWeightKg': weight,
    };
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final r = await ref.read(apiProvider).post('/admin/clients', body: {
        'fullName': name,
        'email': email,
        'username': _u,
        if (phone.isNotEmpty) 'phone': phone,
        if (profile.isNotEmpty) 'profile': profile,
      });
      final data = r.map;
      final login = LoginDetails.fromJson(jmap(data['login']) ?? const {});
      final restored = data['restored'] == true;
      ref.invalidate(clientsProvider);
      ref.invalidate(overviewProvider);
      if (!mounted) return;
      Haptics.success();
      final nav = Navigator.of(context);
      final outer = nav.context;
      nav.pop();
      if (!outer.mounted) return;
      await showLoginDetails(
        outer,
        name: name,
        login: login,
        intro: restored
            ? '$name had deleted their account or was removed earlier. Their account and all their history are back, with a new login.'
            : '$name can sign in to the app now. Share these details with them.',
      );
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
    final problem = _u.isEmpty ? null : usernameProblem(_u);
    return Padding(
      padding: EdgeInsets.fromLTRB(
          16, 0, 16, MediaQuery.of(context).viewInsets.bottom + 24),
      child: SingleChildScrollView(
        child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text('Add a client', style: AppText.title),
              const SizedBox(height: 16),
              TextField(
                controller: _name,
                enabled: !_busy,
                autofocus: true,
                textCapitalization: TextCapitalization.words,
                textInputAction: TextInputAction.next,
                decoration: const InputDecoration(labelText: 'Full name'),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _email,
                enabled: !_busy,
                keyboardType: TextInputType.emailAddress,
                autocorrect: false,
                textInputAction: TextInputAction.next,
                decoration: const InputDecoration(
                  labelText: 'Email',
                  helperText:
                      'To bring back a client who deleted their account, use their old email.',
                  helperMaxLines: 2,
                ),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _username,
                enabled: !_busy,
                autocorrect: false,
                enableSuggestions: false,
                onChanged: (_) => _usernameTouched = true,
                inputFormatters: [
                  FilteringTextInputFormatter.deny(RegExp(r'\s')),
                  LengthLimitingTextInputFormatter(30),
                  TextInputFormatter.withFunction(
                      (_, v) => v.copyWith(text: v.text.toLowerCase())),
                ],
                decoration: InputDecoration(
                  labelText: 'Username',
                  errorText: problem,
                  helperText: _u.isEmpty
                      ? 'They sign in with this.'
                      : 'Starting password: $_u$kDefaultPasswordSuffix',
                ),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _phone,
                enabled: !_busy,
                keyboardType: TextInputType.phone,
                decoration: const InputDecoration(
                    labelText: 'Mobile number (optional)',
                    hintText: '+91 98765 43210'),
              ),
              const SizedBox(height: 12),
              Row(children: [
                Expanded(
                  child: TextField(
                    controller: _weight,
                    enabled: !_busy,
                    keyboardType:
                        const TextInputType.numberWithOptions(decimal: true),
                    decoration: const InputDecoration(
                        labelText: 'Starting kg (optional)'),
                  ),
                ),
                const SizedBox(width: 12),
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
              ]),
              if (_error != null) ...[
                const SizedBox(height: 12),
                Text(_error!, style: AppText.body.copyWith(color: p.bad)),
              ],
              const SizedBox(height: 16),
              FilledButton(
                onPressed: _busy ||
                        _name.text.trim().isEmpty ||
                        _email.text.trim().isEmpty ||
                        _u.isEmpty ||
                        problem != null
                    ? null
                    : _save,
                child: _busy
                    ? const SizedBox(
                        width: 22,
                        height: 22,
                        child: CircularProgressIndicator(strokeWidth: 2.5))
                    : const Text('Add client'),
              ),
            ]),
      ),
    );
  }
}

// ignore: unused_element
const _keep = AppColors.ink;
