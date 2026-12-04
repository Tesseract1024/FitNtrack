import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/api/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/utils/json.dart';
import '../../../core/widgets/common.dart';
import '../../auth/session_controller.dart';

Future<void> showChangePassword(BuildContext context) =>
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => const _ChangePasswordSheet(),
    );

class _ChangePasswordSheet extends ConsumerStatefulWidget {
  const _ChangePasswordSheet();
  @override
  ConsumerState<_ChangePasswordSheet> createState() => _State();
}

class _State extends ConsumerState<_ChangePasswordSheet> {
  final _cur = TextEditingController(),
      _new = TextEditingController(),
      _again = TextEditingController();
  bool _hideCur = true, _hideNew = true;
  bool _busy = false, _suggesting = false, _suggested = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _cur.addListener(() => setState(() {}));
    _new.addListener(() => setState(() {}));
    _again.addListener(() => setState(() {}));
  }

  @override
  void dispose() {
    _cur.dispose();
    _new.dispose();
    _again.dispose();
    super.dispose();
  }

  bool get _long => _new.text.length >= 8;
  bool get _upper => RegExp('[A-Z]').hasMatch(_new.text);
  bool get _lower => RegExp('[a-z]').hasMatch(_new.text);
  bool get _digit => RegExp(r'\d').hasMatch(_new.text);
  bool get _strong => _long && _upper && _lower && _digit;
  bool get _matches => _new.text.isNotEmpty && _new.text == _again.text;

  /// Optional: asks the server for a strong random password and fills it in.
  Future<void> _suggest() async {
    setState(() {
      _suggesting = true;
      _error = null;
    });
    try {
      final r = await ref.read(apiProvider).get('/auth/password/suggestion');
      final pw = js(r.map['password']) ?? '';
      if (!mounted || pw.isEmpty) return;
      _new.text = pw;
      _again.text = pw;
      setState(() {
        _hideNew = false; // show it so they can note it down
        _suggested = true;
      });
      Haptics.tap();
    } catch (e) {
      if (mounted) setState(() => _error = ApiException.wrap(e).message);
    } finally {
      if (mounted) setState(() => _suggesting = false);
    }
  }

  Future<void> _copy() async {
    await Clipboard.setData(ClipboardData(text: _new.text));
    if (!mounted) return;
    ScaffoldMessenger.of(context)
        .showSnackBar(const SnackBar(content: Text('Password copied')));
  }

  Future<void> _save() async {
    if (_cur.text.isEmpty) {
      setState(() => _error = 'Enter your current password.');
      return;
    }
    if (!_strong) {
      setState(
          () => _error = 'The new password does not meet all the rules yet.');
      return;
    }
    if (!_matches) {
      setState(() => _error = 'The new passwords do not match.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    final session = ref.read(sessionProvider.notifier);
    final user = ref.read(sessionProvider).user;
    final newPassword = _new.text;
    try {
      await ref.read(apiProvider).post('/auth/password/change', body: {
        'currentPassword': _cur.text,
        'newPassword': newPassword,
      });
      // Changing the password ends every session, this one included. Sign in
      // again quietly with the new password so the app keeps working.
      if (user != null) {
        try {
          await session.login(
              user.email.isNotEmpty ? user.email : (user.username ?? ''),
              newPassword);
        } catch (_) {
          // Rare (offline right after saving): the next request asks them to sign in.
        }
      }
      if (!mounted) return;
      Haptics.success();
      final m = ScaffoldMessenger.of(context);
      Navigator.of(context).pop();
      m.showSnackBar(const SnackBar(
          content: Text('Password changed. Other devices were signed out.')));
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = ApiException.wrap(e).message;
      });
    }
  }

  Widget _rule(String text, bool ok) {
    final p = context.palette;
    return Padding(
      padding: const EdgeInsets.only(bottom: 4),
      child: Row(children: [
        AnimatedSwitcher(
          duration: const Duration(milliseconds: 160),
          child: Icon(
            ok
                ? Icons.check_circle_rounded
                : Icons.radio_button_unchecked_rounded,
            key: ValueKey(ok),
            size: 18,
            color: ok ? p.good : p.muted,
          ),
        ),
        const SizedBox(width: 8),
        Text(text,
            style: AppText.caption
                .copyWith(fontSize: 14, color: ok ? p.text : p.muted)),
      ]),
    );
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
              Text('Change password', style: AppText.title),
              const SizedBox(height: 16),
              TextField(
                controller: _cur,
                obscureText: _hideCur,
                autofillHints: const [AutofillHints.password],
                decoration: InputDecoration(
                  labelText: 'Current password',
                  suffixIcon: IconButton(
                    tooltip: _hideCur ? 'Show password' : 'Hide password',
                    icon: Icon(_hideCur
                        ? Icons.visibility_outlined
                        : Icons.visibility_off_outlined),
                    onPressed: () => setState(() => _hideCur = !_hideCur),
                  ),
                ),
              ),
              const SizedBox(height: 16),
              Row(children: [
                Expanded(child: Text('New password', style: AppText.label)),
                TextButton.icon(
                  onPressed: _suggesting || _busy ? null : _suggest,
                  icon: _suggesting
                      ? const SizedBox(
                          width: 16,
                          height: 16,
                          child: CircularProgressIndicator(strokeWidth: 2))
                      : const Icon(Icons.auto_awesome_rounded, size: 18),
                  label: const Text('Suggest one'),
                ),
              ]),
              TextField(
                controller: _new,
                obscureText: _hideNew,
                autofillHints: const [AutofillHints.newPassword],
                decoration: InputDecoration(
                  labelText: 'New password',
                  suffixIcon: Row(mainAxisSize: MainAxisSize.min, children: [
                    if (_suggested && _new.text.isNotEmpty)
                      IconButton(
                          tooltip: 'Copy password',
                          icon: const Icon(Icons.copy_rounded),
                          onPressed: _copy),
                    IconButton(
                      tooltip: _hideNew ? 'Show password' : 'Hide password',
                      icon: Icon(_hideNew
                          ? Icons.visibility_outlined
                          : Icons.visibility_off_outlined),
                      onPressed: () => setState(() => _hideNew = !_hideNew),
                    ),
                  ]),
                ),
              ),
              if (_suggested) ...[
                const SizedBox(height: 6),
                Text(
                    'Suggested password. Copy it or note it down before saving. You can also type your own.',
                    style:
                        AppText.caption.copyWith(color: p.muted, fontSize: 13)),
              ],
              const SizedBox(height: 10),
              _rule('At least 8 characters', _long),
              _rule('An upper-case letter', _upper),
              _rule('A lower-case letter', _lower),
              _rule('A number', _digit),
              const SizedBox(height: 10),
              TextField(
                controller: _again,
                obscureText: _hideNew,
                decoration: InputDecoration(
                  labelText: 'Repeat new password',
                  errorText: _again.text.isNotEmpty && !_matches
                      ? 'Does not match'
                      : null,
                ),
              ),
              if (_error != null) ...[
                const SizedBox(height: 10),
                Text(_error!, style: AppText.body.copyWith(color: p.bad)),
              ],
              const SizedBox(height: 16),
              FilledButton(
                onPressed: _busy || !_strong || !_matches || _cur.text.isEmpty
                    ? null
                    : _save,
                child: _busy
                    ? const SizedBox(
                        width: 22,
                        height: 22,
                        child: CircularProgressIndicator(strokeWidth: 2.5))
                    : const Text('Save password'),
              ),
            ]),
      ),
    );
  }
}

// ignore: unused_element
const _keep = AppColors.ink;
