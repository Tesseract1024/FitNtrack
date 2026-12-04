import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../core/api/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/common.dart';
import '../../auth/session_controller.dart';
import '../data/coach_models.dart';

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

String shortDate(DateTime d) => '${d.day} ${_months[d.month - 1]}';

String relativeTime(DateTime? t, {String never = 'Never'}) {
  if (t == null) return never;
  final diff = DateTime.now().difference(t);
  if (diff.inMinutes < 1) return 'Just now';
  if (diff.inMinutes < 60) return '${diff.inMinutes} min ago';
  if (diff.inHours < 24) return '${diff.inHours} h ago';
  if (diff.inDays == 1) return 'Yesterday';
  if (diff.inDays < 7) return '${diff.inDays} days ago';
  return shortDate(t);
}

String plural(int n, String one, [String? many]) =>
    '$n ${n == 1 ? one : (many ?? '${one}s')}';

/// The one-tap switch into a client's real app experience.
Future<void> viewAsClient(BuildContext context, WidgetRef ref,
    {required String id, required String name}) async {
  final messenger = ScaffoldMessenger.of(context);
  final where = GoRouterState.of(context).uri.toString();
  Haptics.tap();
  try {
    await ref
        .read(sessionProvider.notifier)
        .enterClientView(clientId: id, clientName: name, returnLocation: where);
  } catch (e) {
    messenger
        .showSnackBar(SnackBar(content: Text(ApiException.wrap(e).message)));
  }
}

class Initials extends StatelessWidget {
  const Initials({super.key, required this.name, this.size = 40});
  final String name;
  final double size;
  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final parts =
        name.trim().split(RegExp(r'\s+')).where((x) => x.isNotEmpty).toList();
    final letters = parts.isEmpty
        ? '?'
        : (parts.first[0] + (parts.length > 1 ? parts.last[0] : ''))
            .toUpperCase();
    return Container(
      width: size,
      height: size,
      alignment: Alignment.center,
      decoration: BoxDecoration(
          color: p.action.withValues(alpha: 0.12), shape: BoxShape.circle),
      child: Text(letters,
          style:
              AppText.label.copyWith(color: p.action, fontSize: size * 0.36)),
    );
  }
}

enum ChipTone { good, due, bad, info, neutral }

class StatusChip extends StatelessWidget {
  const StatusChip(this.text, {super.key, this.tone = ChipTone.neutral});
  final String text;
  final ChipTone tone;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final c = switch (tone) {
      ChipTone.good => p.good,
      ChipTone.due => p.dueText,
      ChipTone.bad => p.bad,
      ChipTone.info => p.action,
      ChipTone.neutral => p.muted,
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
          color: c.withValues(alpha: 0.12),
          borderRadius: BorderRadius.circular(20)),
      child: Text(text,
          style: AppText.caption
              .copyWith(color: c, fontSize: 12, fontWeight: FontWeight.w700)),
    );
  }
}

ChipTone toneForStatus(String status) => switch (status) {
      'ACTIVE' => ChipTone.good,
      'INVITED' => ChipTone.due,
      _ => ChipTone.bad,
    };

String labelForStatus(String status) => switch (status) {
      'ACTIVE' => 'Active',
      'INVITED' => 'No login yet',
      _ => 'Suspended',
    };

/// A big number with a small label, used in the dashboard figures row.
class FigureTile extends StatelessWidget {
  const FigureTile(
      {super.key,
      required this.label,
      required this.value,
      this.color,
      this.onTap});
  final String label, value;
  final Color? color;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return AppCard(
      onTap: onTap,
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 14),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        FittedBox(
          fit: BoxFit.scaleDown,
          alignment: Alignment.centerLeft,
          child: Text(value,
              style: AppText.numberSmall
                  .copyWith(color: color ?? p.text, fontSize: 30)),
        ),
        const SizedBox(height: 4),
        Text(label,
            maxLines: 2,
            style: AppText.caption.copyWith(color: p.muted, fontSize: 13)),
      ]),
    );
  }
}

/// Shows a username + password to pass on, with Copy and WhatsApp.
Future<void> showLoginDetails(BuildContext context,
    {required String name,
    required LoginDetails login,
    required String intro}) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    builder: (ctx) =>
        _LoginDetailsSheet(name: name, login: login, intro: intro),
  );
}

class _LoginDetailsSheet extends StatelessWidget {
  const _LoginDetailsSheet(
      {required this.name, required this.login, required this.intro});
  final String name, intro;
  final LoginDetails login;

  String get _message {
    final first = name.trim().split(RegExp(r'\s+')).first;
    return 'Hi $first, here is your Fit N Track login.\n'
        'Username: ${login.username}\n'
        'Password: ${login.password}\n'
        'You can change your username and password from your profile in the app.';
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    Widget row(String label, String value) => Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
          child: Row(children: [
            Text(label, style: AppText.label.copyWith(color: p.muted)),
            const SizedBox(width: 12),
            Expanded(
              child: SelectableText(value,
                  textAlign: TextAlign.right, style: AppText.subtitle),
            ),
          ]),
        );

    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
        child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text('Login details', style: AppText.title),
              const SizedBox(height: 6),
              Text(intro,
                  style: AppText.body.copyWith(color: p.muted, fontSize: 15)),
              const SizedBox(height: 16),
              AppCard(
                padding: EdgeInsets.zero,
                child: Column(children: [
                  row('Username', login.username),
                  Divider(height: 1, color: p.line),
                  row('Password', login.password),
                ]),
              ),
              const SizedBox(height: 16),
              FilledButton.icon(
                onPressed: () async {
                  await Clipboard.setData(ClipboardData(text: _message));
                  if (!context.mounted) return;
                  Haptics.tap();
                  ScaffoldMessenger.of(context).showSnackBar(
                      const SnackBar(content: Text('Login details copied')));
                },
                icon: const Icon(Icons.copy_rounded),
                label: const Text('Copy login details'),
              ),
              const SizedBox(height: 8),
              OutlinedButton.icon(
                onPressed: () async {
                  final uri = Uri.parse(
                      'https://wa.me/?text=${Uri.encodeComponent(_message)}');
                  final ok =
                      await launchUrl(uri, mode: LaunchMode.externalApplication)
                          .catchError((_) => false);
                  if (!ok && context.mounted) {
                    ScaffoldMessenger.of(context).showSnackBar(const SnackBar(
                        content: Text(
                            "Couldn't open WhatsApp. Copy the details instead.")));
                  }
                },
                icon: const Icon(Icons.chat_rounded),
                label: const Text('Send on WhatsApp'),
              ),
            ]),
      ),
    );
  }
}

/// Plain confirm dialog; returns true when confirmed.
Future<bool> confirm(
  BuildContext context, {
  required String title,
  required String body,
  required String action,
  bool danger = false,
}) async {
  final p = context.palette;
  final r = await showDialog<bool>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: Text(title, style: AppText.subtitle),
      content: Text(body, style: AppText.body),
      actions: [
        TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('Cancel')),
        FilledButton(
          style: danger
              ? FilledButton.styleFrom(
                  backgroundColor: p.bad, foregroundColor: onColor(p.bad))
              : null,
          onPressed: () => Navigator.of(ctx).pop(true),
          child: Text(action),
        ),
      ],
    ),
  );
  return r == true;
}

// ignore: unused_element
const _keep = AppColors.ink;
