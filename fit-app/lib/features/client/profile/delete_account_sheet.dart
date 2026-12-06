import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/api/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/common.dart';
import '../../auth/session_controller.dart';

Future<void> showDeleteAccountSheet(BuildContext context) =>
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => const _DeleteAccountSheet(),
    );

/// "Delete my account": closes the account like the coach's Remove. Nothing is
/// erased, so the coach can bring it back with its history.
class _DeleteAccountSheet extends ConsumerStatefulWidget {
  const _DeleteAccountSheet();
  @override
  ConsumerState<_DeleteAccountSheet> createState() => _State();
}

class _State extends ConsumerState<_DeleteAccountSheet> {
  final _confirm = TextEditingController();
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _confirm.addListener(() => setState(() {}));
  }

  @override
  void dispose() {
    _confirm.dispose();
    super.dispose();
  }

  Future<void> _delete() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref.read(apiProvider).post('/me/account/delete',
          body: {'confirmation': _confirm.text.trim()});
      if (!mounted) return;
      final session =
          ref.read(sessionProvider.notifier); // read before the sheet closes
      Haptics.heavy();
      Navigator.of(context).pop();
      await session
          .accountDeleted(); // the router then shows sign-in with a message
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
    Widget point(IconData icon, String text) => Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Icon(icon, size: 20, color: p.muted),
            const SizedBox(width: 10),
            Expanded(
                child: Text(text, style: AppText.body.copyWith(fontSize: 15))),
          ]),
        );

    return Padding(
      padding: EdgeInsets.fromLTRB(
          16, 0, 16, MediaQuery.of(context).viewInsets.bottom + 24),
      child: SingleChildScrollView(
        child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text('Delete my account', style: AppText.title),
              const SizedBox(height: 14),
              point(Icons.logout_rounded,
                  'Your account will be closed and you will be signed out on every device.'),
              point(Icons.history_rounded,
                  'Your coach keeps your training history.'),
              point(Icons.restore_rounded,
                  'If you change your mind, ask your coach. They can restore your account with your history.'),
              const SizedBox(height: 8),
              TextField(
                controller: _confirm,
                enabled: !_busy,
                textCapitalization: TextCapitalization.characters,
                autocorrect: false,
                decoration: InputDecoration(
                  labelText: 'Type DELETE to confirm',
                  hintText: 'DELETE',
                  errorText: _error,
                  errorMaxLines: 3,
                ),
              ),
              const SizedBox(height: 16),
              FilledButton(
                style: FilledButton.styleFrom(
                    backgroundColor: p.bad, foregroundColor: onColor(p.bad)),
                onPressed:
                    _busy || _confirm.text.trim() != 'DELETE' ? null : _delete,
                child: _busy
                    ? const SizedBox(
                        width: 22,
                        height: 22,
                        child: CircularProgressIndicator(strokeWidth: 2.5))
                    : const Text('Delete my account'),
              ),
              const SizedBox(height: 8),
              OutlinedButton(
                  onPressed: _busy ? null : () => Navigator.of(context).pop(),
                  child: const Text('Keep my account')),
            ]),
      ),
    );
  }
}

// ignore: unused_element
const _keep = AppColors.ink;
