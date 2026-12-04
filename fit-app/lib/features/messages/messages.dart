import 'dart:async';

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

/// Private coach <-> client chat. The server decides the conversation from the
/// signed-in account, so a client can only ever talk to the coach.
const kMaxMessageChars = 2000;

class ChatMessage {
  const ChatMessage(
      {required this.id,
      required this.body,
      required this.at,
      required this.fromCoach,
      required this.senderName,
      this.readAt});
  final String id, body, senderName;
  final DateTime at;
  final bool fromCoach;
  final DateTime? readAt;

  factory ChatMessage.fromJson(Map<String, dynamic> j) => ChatMessage(
        id: js(j['id']) ?? '',
        body: js(j['body']) ?? '',
        at: DateTime.tryParse(js(j['createdAt']) ?? '')?.toLocal() ??
            DateTime.now(),
        fromCoach: jb(j['fromCoach']),
        senderName: js(jmap(j['sender'])?['fullName']) ?? '',
        readAt: DateTime.tryParse(js(j['readAt']) ?? '')?.toLocal(),
      );
}

class Conversation {
  const Conversation(
      {required this.clientId,
      required this.name,
      required this.status,
      this.lastBody,
      this.lastAt,
      this.lastFromCoach = false,
      this.unread = 0});
  final String clientId, name, status;
  final String? lastBody;
  final DateTime? lastAt;
  final bool lastFromCoach;
  final int unread;
  bool get isActive => status == 'ACTIVE';

  factory Conversation.fromJson(Map<String, dynamic> j) {
    final c = jmap(j['client']) ?? const {};
    final last = jmap(j['lastMessage']);
    return Conversation(
      clientId: js(c['id']) ?? '',
      name: js(c['fullName']) ?? '',
      status: js(c['status']) ?? '',
      lastBody: js(last?['body']),
      lastAt: DateTime.tryParse(js(last?['createdAt']) ?? '')?.toLocal(),
      lastFromCoach: jb(last?['fromCoach']),
      unread: ji(j['unread']) ?? 0,
    );
  }
}

/// Unread messages from the coach (client side).
final clientUnreadMessagesProvider =
    FutureProvider.autoDispose<int>((ref) async {
  ref.watch(sessionProvider.select((s) => s.user?.id));
  final r = await ref.watch(apiProvider).get('/me/messages/unread-count');
  return ji(r.map['count']) ?? 0;
});

/// Unread messages from all clients (coach side).
final coachUnreadMessagesProvider =
    FutureProvider.autoDispose<int>((ref) async {
  ref.watch(sessionProvider.select((s) => s.user?.id));
  final r = await ref.watch(apiProvider).get('/admin/messages/unread-count');
  return ji(r.map['count']) ?? 0;
});

final conversationsProvider =
    FutureProvider.autoDispose<List<Conversation>>((ref) async {
  ref.watch(sessionProvider.select((s) => s.user?.id));
  final r = await ref.watch(apiProvider).get('/admin/messages');
  return r.list
      .whereType<Map>()
      .map((e) => Conversation.fromJson(Map<String, dynamic>.from(e)))
      .toList();
});

/// Calls [onTick] every [every] while on screen.
class PeriodicRefresh extends StatefulWidget {
  const PeriodicRefresh(
      {super.key,
      required this.every,
      required this.onTick,
      required this.child});
  final Duration every;
  final VoidCallback onTick;
  final Widget child;
  @override
  State<PeriodicRefresh> createState() => _PeriodicRefreshState();
}

class _PeriodicRefreshState extends State<PeriodicRefresh> {
  Timer? _t;
  @override
  void initState() {
    super.initState();
    _t = Timer.periodic(widget.every, (_) {
      if (mounted) widget.onTick();
    });
  }

  @override
  void dispose() {
    _t?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => widget.child;
}

// ---------------------------------------------------------------- formatting

const _months = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec'
];
const _days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

bool _sameDay(DateTime a, DateTime b) =>
    a.year == b.year && a.month == b.month && a.day == b.day;

String _time(DateTime t) {
  final h = t.hour % 12 == 0 ? 12 : t.hour % 12;
  return '$h:${t.minute.toString().padLeft(2, '0')} ${t.hour < 12 ? 'am' : 'pm'}';
}

String _dayLabel(DateTime t) {
  final now = DateTime.now();
  if (_sameDay(t, now)) return 'Today';
  if (_sameDay(t, now.subtract(const Duration(days: 1)))) return 'Yesterday';
  final base = '${_days[t.weekday - 1]}, ${t.day} ${_months[t.month - 1]}';
  return t.year == now.year ? base : '$base ${t.year}';
}

String _listWhen(DateTime? t) {
  if (t == null) return '';
  final now = DateTime.now();
  if (_sameDay(t, now)) return _time(t);
  if (_sameDay(t, now.subtract(const Duration(days: 1)))) return 'Yesterday';
  if (now.difference(t).inDays < 7) return _days[t.weekday - 1];
  return '${t.day} ${_months[t.month - 1]}';
}

int _chars(String s) => s.runes.length;

// ---------------------------------------------------------------- chat view

/// One conversation. [base] is `/me/messages` for the client or
/// `/admin/messages/<clientId>` for the coach; `<base>/read` marks it read.
class ChatView extends ConsumerStatefulWidget {
  const ChatView({
    super.key,
    required this.base,
    required this.mineIsCoach,
    required this.canSend,
    required this.markRead,
    this.disabledNote,
    this.emptyText = 'No messages yet. Say hello 👋',
    this.onRead,
  });

  final String base;
  final bool mineIsCoach, canSend, markRead;
  final String? disabledNote;
  final String emptyText;
  final VoidCallback? onRead;

  @override
  ConsumerState<ChatView> createState() => _ChatViewState();
}

class _ChatViewState extends ConsumerState<ChatView>
    with WidgetsBindingObserver {
  final _text = TextEditingController();
  final _focus = FocusNode();
  final List<ChatMessage> _messages = []; // oldest first
  bool _loading = true,
      _sending = false,
      _loadingOlder = false,
      _hasMore = false,
      _emoji = false,
      _busy = false;
  Object? _error;
  Timer? _poll;
  final Set<String> _readRequested = {};

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _text.addListener(() => setState(() {}));
    _focus.addListener(() {
      if (_focus.hasFocus && _emoji) setState(() => _emoji = false);
    });
    _load(initial: true);
    _poll = Timer.periodic(const Duration(seconds: 5), (_) => _load());
  }

  @override
  void didUpdateWidget(covariant ChatView old) {
    super.didUpdateWidget(old);
    if (old.base != widget.base) {
      _messages.clear();
      _readRequested.clear();
      _loading = true;
      _load(initial: true);
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _load();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _poll?.cancel();
    _text.dispose();
    _focus.dispose();
    super.dispose();
  }

  void _merge(Iterable<ChatMessage> incoming) {
    final byId = {for (final m in _messages) m.id: m};
    for (final m in incoming) {
      byId[m.id] = m; // newer copy wins (read receipts change)
    }
    _messages
      ..clear()
      ..addAll(byId.values.toList()..sort((a, b) => a.at.compareTo(b.at)));
  }

  Future<void> _load({bool initial = false}) async {
    if (_busy) return;
    _busy = true;
    try {
      final r = await ref.read(apiProvider).get(widget.base);
      if (!mounted) return;
      final page = jlist(r.map['messages']).map(ChatMessage.fromJson);
      setState(() {
        _merge(page);
        if (initial) _hasMore = jb(r.map['hasMore']);
        _loading = false;
        _error = null;
      });
      _maybeMarkRead();
    } catch (e) {
      if (!mounted) return;
      // Polling failures stay quiet once something is on screen.
      if (_messages.isEmpty) {
        setState(() {
          _loading = false;
          _error = e;
        });
      }
    } finally {
      _busy = false;
    }
  }

  Future<void> _loadOlder() async {
    if (_messages.isEmpty || _loadingOlder) return;
    setState(() => _loadingOlder = true);
    try {
      final r = await ref.read(apiProvider).get(widget.base,
          query: {'before': _messages.first.at.toUtc().toIso8601String()});
      if (!mounted) return;
      setState(() {
        _merge(jlist(r.map['messages']).map(ChatMessage.fromJson));
        _hasMore = jb(r.map['hasMore']);
      });
    } catch (e) {
      if (mounted) _snack(ApiException.wrap(e).message);
    } finally {
      if (mounted) setState(() => _loadingOlder = false);
    }
  }

  Future<void> _maybeMarkRead() async {
    if (!widget.markRead) return;
    final unread = _messages
        .where((m) =>
            m.fromCoach != widget.mineIsCoach &&
            m.readAt == null &&
            !_readRequested.contains(m.id))
        .toList();
    if (unread.isEmpty) return;
    _readRequested.addAll(unread.map((m) => m.id));
    try {
      await ref.read(apiProvider).post('${widget.base}/read');
      widget.onRead?.call();
    } catch (_) {
      _readRequested.removeAll(unread.map((m) => m.id));
    }
  }

  Future<void> _send() async {
    final body = _text.text.trim();
    if (body.isEmpty || _sending) return;
    if (_chars(body) > kMaxMessageChars) {
      _snack('Messages can be up to $kMaxMessageChars characters.');
      return;
    }
    Haptics.tap();
    setState(() => _sending = true);
    try {
      final r =
          await ref.read(apiProvider).post(widget.base, body: {'body': body});
      if (!mounted) return;
      setState(() {
        _merge([ChatMessage.fromJson(r.map)]);
        _text.clear();
      });
      widget.onRead?.call();
    } catch (e) {
      if (mounted) _snack(ApiException.wrap(e).message);
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  void _snack(String m) => ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(m)));

  void _insertEmoji(String e) {
    final v = _text.value;
    final sel = v.selection.isValid
        ? v.selection
        : TextSelection.collapsed(offset: v.text.length);
    final next = v.text.replaceRange(sel.start, sel.end, e);
    _text.value = TextEditingValue(
        text: next,
        selection: TextSelection.collapsed(offset: sel.start + e.length));
    Haptics.tap();
  }

  void _toggleEmoji() {
    Haptics.tap();
    if (_emoji) {
      setState(() => _emoji = false);
      _focus.requestFocus();
    } else {
      _focus.unfocus();
      SystemChannels.textInput.invokeMethod('TextInput.hide');
      setState(() => _emoji = true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    if (_loading) return const Center(child: CircularProgressIndicator());
    if (_error != null && _messages.isEmpty) {
      return ErrorView(
          error: _error!,
          onRetry: () {
            setState(() {
              _loading = true;
              _error = null;
            });
            _load(initial: true);
          });
    }

    String? newestMine;
    for (final m in _messages) {
      if (m.fromCoach == widget.mineIsCoach) newestMine = m.id;
    }
    final reversed = _messages.reversed.toList();

    return PopScope(
      canPop: !_emoji,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop && _emoji) setState(() => _emoji = false);
      },
      child: Column(children: [
        Expanded(
          child: _messages.isEmpty
              ? Center(
                  child: Padding(
                    padding: const EdgeInsets.all(32),
                    child: Text(widget.emptyText,
                        textAlign: TextAlign.center,
                        style: AppText.body.copyWith(color: p.muted)),
                  ),
                )
              : GestureDetector(
                  behavior: HitTestBehavior.translucent,
                  onTap: () {
                    _focus.unfocus();
                    if (_emoji) setState(() => _emoji = false);
                  },
                  child: ListView.builder(
                    reverse: true,
                    keyboardDismissBehavior:
                        ScrollViewKeyboardDismissBehavior.onDrag,
                    padding: const EdgeInsets.fromLTRB(12, 12, 12, 8),
                    itemCount: reversed.length + (_hasMore ? 1 : 0),
                    itemBuilder: (context, i) {
                      if (i == reversed.length) {
                        return Padding(
                          padding: const EdgeInsets.symmetric(vertical: 8),
                          child: Center(
                            child: TextButton(
                              onPressed: _loadingOlder ? null : _loadOlder,
                              child: Text(_loadingOlder
                                  ? 'Loading…'
                                  : 'Load earlier messages'),
                            ),
                          ),
                        );
                      }
                      final m = reversed[i];
                      final older =
                          i + 1 < reversed.length ? reversed[i + 1] : null;
                      final newer = i > 0 ? reversed[i - 1] : null;
                      final newDay = older == null || !_sameDay(older.at, m.at);
                      final groupedWithNewer = newer != null &&
                          newer.fromCoach == m.fromCoach &&
                          _sameDay(newer.at, m.at) &&
                          newer.at.difference(m.at).inMinutes < 3;
                      return Column(children: [
                        if (newDay) _DaySeparator(label: _dayLabel(m.at)),
                        _Bubble(
                          m: m,
                          mine: m.fromCoach == widget.mineIsCoach,
                          showMeta: !groupedWithNewer,
                          showRead: m.id == newestMine,
                        ),
                      ]);
                    },
                  ),
                ),
        ),
        if (!widget.canSend)
          _DisabledBar(
              text: widget.disabledNote ?? 'You can’t send messages here.')
        else
          _Composer(
            controller: _text,
            focus: _focus,
            sending: _sending,
            emojiOpen: _emoji,
            onToggleEmoji: _toggleEmoji,
            onSend: _send,
          ),
        if (widget.canSend && _emoji) _EmojiPanel(onPick: _insertEmoji),
      ]),
    );
  }
}

class _DaySeparator extends StatelessWidget {
  const _DaySeparator({required this.label});
  final String label;
  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 12),
      child: Center(
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
          decoration: BoxDecoration(
              color: p.surfaceHigh, borderRadius: BorderRadius.circular(20)),
          child: Text(label,
              style: AppText.caption
                  .copyWith(color: p.muted, fontWeight: FontWeight.w600)),
        ),
      ),
    );
  }
}

class _Bubble extends StatelessWidget {
  const _Bubble(
      {required this.m,
      required this.mine,
      required this.showMeta,
      required this.showRead});
  final ChatMessage m;
  final bool mine, showMeta, showRead;

  bool get _onlyEmoji {
    final t = m.body.trim();
    if (t.isEmpty || t.runes.length > 6) return false;
    return !RegExp(r'[A-Za-z0-9ऀ-ॿ]').hasMatch(t);
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final big = _onlyEmoji;
    const r = Radius.circular(18);
    const tail = Radius.circular(6);
    final bg = big ? Colors.transparent : (mine ? p.action : p.surface);
    final fg = mine ? p.onAction : p.text;

    return Padding(
      padding: EdgeInsets.only(bottom: showMeta ? 8 : 2),
      child: Row(
        mainAxisAlignment:
            mine ? MainAxisAlignment.end : MainAxisAlignment.start,
        children: [
          Flexible(
            child: ConstrainedBox(
              constraints: BoxConstraints(
                  maxWidth: MediaQuery.sizeOf(context).width * 0.78),
              child: Column(
                crossAxisAlignment:
                    mine ? CrossAxisAlignment.end : CrossAxisAlignment.start,
                children: [
                  GestureDetector(
                    onLongPress: () {
                      Clipboard.setData(ClipboardData(text: m.body));
                      Haptics.tap();
                      ScaffoldMessenger.of(context)
                        ..hideCurrentSnackBar()
                        ..showSnackBar(
                            const SnackBar(content: Text('Message copied')));
                    },
                    child: Container(
                      padding: big
                          ? EdgeInsets.zero
                          : const EdgeInsets.symmetric(
                              horizontal: 14, vertical: 9),
                      decoration: BoxDecoration(
                        color: bg,
                        borderRadius: BorderRadius.only(
                          topLeft: r,
                          topRight: r,
                          bottomLeft: mine || !showMeta ? r : tail,
                          bottomRight: !mine || !showMeta ? r : tail,
                        ),
                        border: big || mine ? null : Border.all(color: p.line),
                      ),
                      child: Text(
                        m.body,
                        style: big
                            ? const TextStyle(fontSize: 40, height: 1.15)
                            : AppText.body.copyWith(color: fg, height: 1.35),
                      ),
                    ),
                  ),
                  if (showMeta)
                    Padding(
                      padding: const EdgeInsets.fromLTRB(4, 3, 4, 0),
                      child: Row(mainAxisSize: MainAxisSize.min, children: [
                        Text(_time(m.at),
                            style: AppText.caption
                                .copyWith(color: p.muted, fontSize: 11.5)),
                        if (mine && showRead) ...[
                          const SizedBox(width: 4),
                          Icon(
                              m.readAt != null
                                  ? Icons.done_all_rounded
                                  : Icons.done_rounded,
                              size: 14,
                              color: m.readAt != null ? p.action : p.muted),
                          const SizedBox(width: 2),
                          Text(m.readAt != null ? 'Seen' : 'Sent',
                              style: AppText.caption
                                  .copyWith(color: p.muted, fontSize: 11.5)),
                        ],
                      ]),
                    ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _Composer extends StatelessWidget {
  const _Composer({
    required this.controller,
    required this.focus,
    required this.sending,
    required this.emojiOpen,
    required this.onToggleEmoji,
    required this.onSend,
  });
  final TextEditingController controller;
  final FocusNode focus;
  final bool sending, emojiOpen;
  final VoidCallback onToggleEmoji, onSend;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final count = _chars(controller.text);
    final over = count > kMaxMessageChars;
    final canSend = controller.text.trim().isNotEmpty && !sending && !over;

    return Material(
      color: p.surface,
      child: SafeArea(
        top: false,
        bottom: !emojiOpen,
        child: Container(
          decoration:
              BoxDecoration(border: Border(top: BorderSide(color: p.line))),
          padding: const EdgeInsets.fromLTRB(6, 8, 8, 8),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            if (count > kMaxMessageChars - 200)
              Padding(
                padding: const EdgeInsets.only(bottom: 4, right: 8),
                child: Align(
                  alignment: Alignment.centerRight,
                  child: Text('${kMaxMessageChars - count} left',
                      style: AppText.caption
                          .copyWith(color: over ? p.bad : p.muted)),
                ),
              ),
            Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
              IconButton(
                tooltip: emojiOpen ? 'Show keyboard' : 'Emoji',
                onPressed: onToggleEmoji,
                icon: Icon(
                    emojiOpen
                        ? Icons.keyboard_rounded
                        : Icons.emoji_emotions_outlined,
                    color: p.muted,
                    size: 26),
              ),
              Expanded(
                child: TextField(
                  controller: controller,
                  focusNode: focus,
                  minLines: 1,
                  maxLines: 5,
                  keyboardType: TextInputType.multiline,
                  textCapitalization: TextCapitalization.sentences,
                  style: AppText.body,
                  decoration: InputDecoration(
                    hintText: 'Message',
                    isDense: true,
                    filled: true,
                    fillColor: p.bg,
                    contentPadding: const EdgeInsets.symmetric(
                        horizontal: 16, vertical: 11),
                    border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(22),
                        borderSide: BorderSide(color: p.line)),
                    enabledBorder: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(22),
                        borderSide: BorderSide(color: p.line)),
                    focusedBorder: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(22),
                        borderSide: BorderSide(color: p.action, width: 1.5)),
                  ),
                ),
              ),
              const SizedBox(width: 6),
              Semantics(
                button: true,
                label: 'Send message',
                excludeSemantics: true,
                child: IconButton.filled(
                  onPressed: canSend ? onSend : null,
                  style: IconButton.styleFrom(minimumSize: const Size(46, 46)),
                  icon: sending
                      ? SizedBox(
                          width: 20,
                          height: 20,
                          child: CircularProgressIndicator(
                              strokeWidth: 2.4, color: p.onAction))
                      : const Icon(Icons.send_rounded),
                ),
              ),
            ]),
          ]),
        ),
      ),
    );
  }
}

class _DisabledBar extends StatelessWidget {
  const _DisabledBar({required this.text});
  final String text;
  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Material(
      color: p.surfaceHigh,
      child: SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
          child: Row(children: [
            Icon(Icons.info_outline_rounded, color: p.muted, size: 20),
            const SizedBox(width: 10),
            Expanded(
                child: Text(text,
                    style: AppText.caption
                        .copyWith(color: p.muted, fontSize: 14))),
          ]),
        ),
      ),
    );
  }
}

const _emojiGroups = <(String, IconData, List<String>)>[
  (
    'Smileys',
    Icons.emoji_emotions_outlined,
    [
      '😀',
      '😄',
      '😁',
      '😊',
      '🙂',
      '😉',
      '😍',
      '🥳',
      '😎',
      '🤩',
      '😅',
      '😂',
      '🤔',
      '😮',
      '😴',
      '😓',
      '😢',
      '😤',
      '🙏',
      '🤗',
      '😇',
      '🥲',
      '😬',
      '🙃'
    ]
  ),
  (
    'Training',
    Icons.fitness_center_rounded,
    [
      '💪',
      '🏋️',
      '🏃',
      '🚴',
      '🧘',
      '🤸',
      '🥇',
      '🏆',
      '🔥',
      '⚡',
      '💯',
      '✅',
      '🎯',
      '📈',
      '⏱️',
      '🩹',
      '🏊',
      '⛹️',
      '🚶',
      '🧗'
    ]
  ),
  (
    'Hands',
    Icons.back_hand_outlined,
    ['👍', '👏', '🙌', '👌', '✌️', '🤝', '👋', '🤞', '👊', '✋', '🫶', '👎']
  ),
  (
    'Other',
    Icons.favorite_border_rounded,
    ['❤️', '💙', '💚', '⭐', '🌟', '🎉', '💧', '🎵', '💤', '😌', '☀️', '🌙']
  ),
];

class _EmojiPanel extends StatefulWidget {
  const _EmojiPanel({required this.onPick});
  final ValueChanged<String> onPick;
  @override
  State<_EmojiPanel> createState() => _EmojiPanelState();
}

class _EmojiPanelState extends State<_EmojiPanel> {
  int _tab = 0;
  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final emojis = _emojiGroups[_tab].$3;
    return Material(
      color: p.surface,
      child: SafeArea(
        top: false,
        child: SizedBox(
          height: 260,
          child: Column(children: [
            Row(children: [
              for (var i = 0; i < _emojiGroups.length; i++)
                Expanded(
                  child: InkWell(
                    onTap: () => setState(() => _tab = i),
                    child: Container(
                      height: 44,
                      decoration: BoxDecoration(
                        border: Border(
                            bottom: BorderSide(
                                color: i == _tab ? p.action : p.line,
                                width: i == _tab ? 2 : 1)),
                      ),
                      child: Icon(_emojiGroups[i].$2,
                          color: i == _tab ? p.action : p.muted,
                          semanticLabel: _emojiGroups[i].$1),
                    ),
                  ),
                ),
            ]),
            Expanded(
              child: GridView.builder(
                padding: const EdgeInsets.all(8),
                gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
                    maxCrossAxisExtent: 52, mainAxisExtent: 50),
                itemCount: emojis.length,
                itemBuilder: (_, i) => InkWell(
                  borderRadius: BorderRadius.circular(10),
                  onTap: () => widget.onPick(emojis[i]),
                  child: Center(
                      child: Text(emojis[i],
                          style: const TextStyle(fontSize: 28))),
                ),
              ),
            ),
          ]),
        ),
      ),
    );
  }
}

// ---------------------------------------------------------------- top bar

/// Chat icon with the unread count, shown beside the bell on the client's Home.
class MessagesButton extends ConsumerWidget {
  const MessagesButton({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = context.palette;
    final unread = ref.watch(clientUnreadMessagesProvider).asData?.value ?? 0;
    return Semantics(
      button: true,
      label: unread == 0 ? 'Messages' : 'Messages, $unread unread',
      excludeSemantics: true,
      child: IconButton(
        tooltip: 'Messages',
        onPressed: () {
          Haptics.tap();
          context.push('/client/messages');
        },
        icon: Badge(
          isLabelVisible: unread > 0,
          backgroundColor: p.action,
          label: Text(unread > 99 ? '99+' : '$unread'),
          child: Icon(
              unread > 0
                  ? Icons.chat_bubble_rounded
                  : Icons.chat_bubble_outline_rounded,
              color: p.text,
              size: 24),
        ),
      ),
    );
  }
}

// ---------------------------------------------------------------- screens

/// Client tab: the single conversation with the coach.
class ClientMessagesScreen extends ConsumerWidget {
  const ClientMessagesScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = context.palette;
    final session = ref.watch(sessionProvider);
    final viewing = session.impersonation;
    return Scaffold(
      appBar: AppBar(
        titleSpacing: 16,
        title: Row(children: [
          CircleAvatar(
              radius: 18,
              backgroundColor: p.action.withValues(alpha: 0.12),
              child: Icon(Icons.sports_rounded, color: p.action, size: 20)),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('Your coach', style: AppText.subtitle),
                  Text('Private between you and your coach',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: AppText.caption.copyWith(color: p.muted)),
                ]),
          ),
        ]),
      ),
      body: ChatView(
        base: '/me/messages',
        mineIsCoach: false,
        // A coach viewing as the client only looks: no sending, no read marks.
        canSend: viewing == null,
        markRead: viewing == null,
        disabledNote: viewing == null
            ? null
            : 'You’re viewing ${viewing.clientName}’s messages. Reply from your own Messages tab.',
        emptyText: 'Ask your coach anything about your training. Say hello 👋',
        onRead: () => ref.invalidate(clientUnreadMessagesProvider),
      ),
    );
  }
}

/// Coach tab: every client, newest conversation first.
class CoachMessagesScreen extends ConsumerStatefulWidget {
  const CoachMessagesScreen({super.key});
  @override
  ConsumerState<CoachMessagesScreen> createState() =>
      _CoachMessagesScreenState();
}

class _CoachMessagesScreenState extends ConsumerState<CoachMessagesScreen> {
  String _q = '';

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final list = ref.watch(conversationsProvider);
    return PeriodicRefresh(
      every: const Duration(seconds: 10),
      onTick: () => ref.invalidate(conversationsProvider),
      child: Scaffold(
        appBar: AppBar(title: const Text('Messages')),
        body: list.when(
          skipLoadingOnRefresh: true,
          skipLoadingOnReload: true,
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (e, _) => ErrorView(
              error: e, onRetry: () => ref.invalidate(conversationsProvider)),
          data: (all) {
            final q = _q.trim().toLowerCase();
            final items = q.isEmpty
                ? all
                : all.where((c) => c.name.toLowerCase().contains(q)).toList();
            return RefreshIndicator(
              onRefresh: () async {
                ref.invalidate(conversationsProvider);
                ref.invalidate(coachUnreadMessagesProvider);
                await ref.read(conversationsProvider.future);
              },
              child: ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                children: [
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 4, 16, 8),
                    child: TextField(
                      onChanged: (v) => setState(() => _q = v),
                      textInputAction: TextInputAction.search,
                      decoration: const InputDecoration(
                          hintText: 'Search clients',
                          prefixIcon: Icon(Icons.search_rounded),
                          isDense: true),
                    ),
                  ),
                  if (items.isEmpty)
                    Padding(
                      padding: const EdgeInsets.all(32),
                      child: Text(
                        all.isEmpty
                            ? 'Add a client first, then you can message them here.'
                            : 'No clients match “$_q”.',
                        textAlign: TextAlign.center,
                        style: AppText.body.copyWith(color: p.muted),
                      ),
                    )
                  else
                    for (final c in items) _ConversationTile(c: c),
                  const SizedBox(height: 24),
                ],
              ),
            );
          },
        ),
      ),
    );
  }
}

class _Initials extends StatelessWidget {
  const _Initials({required this.name, this.radius = 22});
  final String name;
  final double radius;
  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final parts =
        name.trim().split(RegExp(r'\s+')).where((s) => s.isNotEmpty).toList();
    final ini = parts.isEmpty
        ? '?'
        : (parts.first[0] + (parts.length > 1 ? parts.last[0] : ''))
            .toUpperCase();
    return CircleAvatar(
      radius: radius,
      backgroundColor: p.action.withValues(alpha: 0.12),
      child: Text(ini,
          style:
              AppText.label.copyWith(color: p.action, fontSize: radius * 0.68)),
    );
  }
}

class _ConversationTile extends StatelessWidget {
  const _ConversationTile({required this.c});
  final Conversation c;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final unread = c.unread > 0;
    final preview = c.lastBody == null
        ? 'No messages yet'
        : '${c.lastFromCoach ? 'You: ' : ''}${c.lastBody!.replaceAll('\n', ' ')}';
    return InkWell(
      onTap: () {
        Haptics.tap();
        context.push('/coach/chat/${c.clientId}');
      },
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
        decoration:
            BoxDecoration(border: Border(bottom: BorderSide(color: p.line))),
        child: Row(children: [
          _Initials(name: c.name),
          const SizedBox(width: 12),
          Expanded(
            child:
                Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Expanded(
                  child: Text(c.name,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: unread
                          ? AppText.bodyStrong
                          : AppText.body.copyWith(fontWeight: FontWeight.w600)),
                ),
                Text(_listWhen(c.lastAt),
                    style: AppText.caption
                        .copyWith(color: unread ? p.action : p.muted)),
              ]),
              const SizedBox(height: 2),
              Row(children: [
                Expanded(
                  child: Text(
                    preview,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: AppText.caption.copyWith(
                        fontSize: 14,
                        color: unread ? p.text : p.muted,
                        fontStyle:
                            c.lastBody == null ? FontStyle.italic : null),
                  ),
                ),
                if (unread)
                  Container(
                    margin: const EdgeInsets.only(left: 8),
                    padding:
                        const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                    decoration: BoxDecoration(
                        color: p.action,
                        borderRadius: BorderRadius.circular(10)),
                    child: Text(c.unread > 99 ? '99+' : '${c.unread}',
                        style: AppText.caption.copyWith(
                            color: p.onAction,
                            fontWeight: FontWeight.w700,
                            fontSize: 12)),
                  ),
              ]),
            ]),
          ),
        ]),
      ),
    );
  }
}

/// Coach: one client's conversation.
class CoachChatScreen extends ConsumerWidget {
  const CoachChatScreen({super.key, required this.clientId});
  final String clientId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final conv = ref.watch(conversationsProvider).asData?.value;
    final c = conv?.where((x) => x.clientId == clientId).firstOrNull;
    final name = c?.name ?? '';
    final known = conv != null;
    final canSend =
        c?.isActive ?? !known; // until the list loads, let the server decide

    return Scaffold(
      appBar: AppBar(
        titleSpacing: 0,
        title: Row(children: [
          if (name.isNotEmpty) ...[
            _Initials(name: name, radius: 18),
            const SizedBox(width: 10)
          ],
          Expanded(
              child: Text(name,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: AppText.subtitle)),
        ]),
        actions: [
          IconButton(
            tooltip: 'Client page',
            icon: const Icon(Icons.person_outline_rounded),
            onPressed: () => context.push('/coach/clients/$clientId'),
          ),
        ],
      ),
      body: ChatView(
        base: '/admin/messages/$clientId',
        mineIsCoach: true,
        canSend: canSend,
        markRead: true,
        disabledNote:
            '${name.isEmpty ? 'This client' : name} can’t receive messages until their account is active.',
        onRead: () {
          ref.invalidate(coachUnreadMessagesProvider);
          ref.invalidate(conversationsProvider);
        },
      ),
    );
  }
}
