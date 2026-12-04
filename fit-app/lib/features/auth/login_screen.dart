import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_client.dart';
import '../../core/api/api_exception.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/plate.dart';
import 'session_controller.dart';

class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});
  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  final _id = TextEditingController();
  final _pw = TextEditingController();
  bool _busy = false;
  bool _hide = true;
  String? _error;

  @override
  void dispose() {
    _id.dispose();
    _pw.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_busy) return;
    if (_id.text.trim().isEmpty || _pw.text.isEmpty) {
      setState(() => _error = 'Enter your username and password.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref.read(sessionProvider.notifier).login(_id.text, _pw.text);
      // Router redirects once the session changes.
    } catch (e, st) {
      debugPrint('[auth] failed: $e\n$st');
      if (mounted) setState(() => _error = ApiException.wrap(e).message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _openForgotPassword() {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      showDragHandle: true,
      builder: (_) => _ForgotPasswordSheet(api: ref.read(apiProvider)),
    );
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final notice = ref.watch(sessionProvider.select((s) => s.notice));

    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: AutofillGroup(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(children: [
                      const PlateLogo(size: 34),
                      const SizedBox(width: 10),
                      Text('Fit N Track',
                          style: AppText.subtitle.copyWith(fontSize: 19)),
                    ]),
                    const SizedBox(height: 44),
                    Text('Welcome back',
                        style: AppText.display.copyWith(fontSize: 34)),
                    const SizedBox(height: 8),
                    Text(
                        'Sign in to see your workouts, log your day and talk to your coach.',
                        style: AppText.body.copyWith(color: p.muted)),
                    const SizedBox(height: 32),
                    if (notice != null) ...[
                      _Banner(text: notice, color: p.dueText),
                      const SizedBox(height: 16),
                    ],
                    TextField(
                      controller: _id,
                      enabled: !_busy,
                      autofillHints: const [
                        AutofillHints.username,
                        AutofillHints.email
                      ],
                      keyboardType: TextInputType.emailAddress,
                      textInputAction: TextInputAction.next,
                      autocorrect: false,
                      decoration: const InputDecoration(
                        labelText: 'Username, email or mobile number',
                        prefixIcon: Icon(Icons.person_outline_rounded),
                      ),
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: _pw,
                      enabled: !_busy,
                      obscureText: _hide,
                      autofillHints: const [AutofillHints.password],
                      textInputAction: TextInputAction.done,
                      onSubmitted: (_) => _submit(),
                      decoration: InputDecoration(
                        labelText: 'Password',
                        prefixIcon: const Icon(Icons.lock_outline_rounded),
                        suffixIcon: IconButton(
                          tooltip: _hide ? 'Show password' : 'Hide password',
                          icon: Icon(_hide
                              ? Icons.visibility_outlined
                              : Icons.visibility_off_outlined),
                          onPressed: () => setState(() => _hide = !_hide),
                        ),
                      ),
                    ),
                    if (_error != null) ...[
                      const SizedBox(height: 12),
                      _Banner(text: _error!, color: p.bad),
                    ],
                    const SizedBox(height: 8),
                    Align(
                      alignment: Alignment.centerRight,
                      child: TextButton(
                        onPressed: _busy ? null : _openForgotPassword,
                        child: const Text('Forgot password?'),
                      ),
                    ),
                    const SizedBox(height: 12),
                    FilledButton(
                      onPressed: _busy ? null : _submit,
                      child: _busy
                          ? SizedBox(
                              width: 22,
                              height: 22,
                              child: CircularProgressIndicator(
                                  strokeWidth: 2.5, color: p.muted),
                            )
                          : const Text('Sign in'),
                    ),
                    const SizedBox(height: 28),
                    Text(
                      'New here? Your coach gives you your username and password. '
                      'You can change both in Profile after signing in.',
                      textAlign: TextAlign.center,
                      style: AppText.caption
                          .copyWith(color: p.muted, fontSize: 14),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _Banner extends StatelessWidget {
  const _Banner({required this.text, required this.color});
  final String text;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.09),
        borderRadius: BorderRadius.circular(14),
      ),
      child: Text(text,
          style:
              AppText.body.copyWith(color: context.palette.text, fontSize: 15)),
    );
  }
}

class _ForgotPasswordSheet extends StatefulWidget {
  const _ForgotPasswordSheet({required this.api});
  final Api api;

  @override
  State<_ForgotPasswordSheet> createState() => _ForgotPasswordSheetState();
}

class _ForgotPasswordSheetState extends State<_ForgotPasswordSheet> {
  final _email = TextEditingController();
  final _token = TextEditingController();
  final _pw = TextEditingController();
  final _confirm = TextEditingController();
  bool _resetMode = false;
  bool _busy = false;
  bool _hidePw = true;
  bool _sent = false;
  String? _error;

  @override
  void dispose() {
    _email.dispose();
    _token.dispose();
    _pw.dispose();
    _confirm.dispose();
    super.dispose();
  }

  Future<void> _sendResetLink() async {
    final email = _email.text.trim().toLowerCase();
    if (email.isEmpty || !email.contains('@')) {
      setState(() => _error = 'Enter a valid email address.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await widget.api.request(
        'POST',
        '/auth/password/forgot',
        body: {'email': email},
        auth: false,
      );
      if (mounted) setState(() => _sent = true);
    } catch (e) {
      if (mounted) setState(() => _error = ApiException.wrap(e).message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _resetPassword() async {
    final token = _token.text.trim();
    final pw = _pw.text;
    if (token.isEmpty) {
      setState(() => _error = 'Paste the reset token from your email.');
      return;
    }
    if (pw.length < 8) {
      setState(() => _error = 'Password must be at least 8 characters.');
      return;
    }
    if (pw != _confirm.text) {
      setState(() => _error = 'Passwords do not match.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await widget.api.request(
        'POST',
        '/auth/password/reset',
        body: {'token': token, 'newPassword': pw},
        auth: false,
      );
      if (!mounted) return;
      Navigator.of(context).pop();
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Password reset. You can now sign in.')),
      );
    } catch (e) {
      if (mounted) setState(() => _error = ApiException.wrap(e).message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final bottom = MediaQuery.of(context).viewInsets.bottom;

    return Padding(
      padding: EdgeInsets.fromLTRB(24, 8, 24, 24 + bottom),
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              _resetMode ? 'Enter reset token' : 'Forgot password',
              style: AppText.subtitle.copyWith(fontSize: 20),
            ),
            const SizedBox(height: 6),
            Text(
              _resetMode
                  ? 'Paste the reset token from your email and choose a new password.'
                  : 'Enter your account email and we will send you a password reset link.',
              style: AppText.body.copyWith(color: p.muted, fontSize: 14),
            ),
            const SizedBox(height: 16),
            if (!_resetMode) ...[
              if (_sent) ...[
                _Banner(
                  text: 'If that email exists, a reset link has been sent.',
                  color: p.good,
                ),
                const SizedBox(height: 14),
                FilledButton(
                  onPressed: () => setState(() {
                    _error = null;
                    _resetMode = true;
                  }),
                  child: const Text('I have a reset token'),
                ),
              ] else ...[
                TextField(
                  controller: _email,
                  enabled: !_busy,
                  keyboardType: TextInputType.emailAddress,
                  autocorrect: false,
                  decoration: const InputDecoration(
                    labelText: 'Email',
                    prefixIcon: Icon(Icons.email_outlined),
                  ),
                ),
                if (_error != null) ...[
                  const SizedBox(height: 12),
                  _Banner(text: _error!, color: p.bad),
                ],
                const SizedBox(height: 16),
                FilledButton(
                  onPressed: _busy ? null : _sendResetLink,
                  child: _busy
                      ? SizedBox(
                          width: 20,
                          height: 20,
                          child: CircularProgressIndicator(
                              strokeWidth: 2.5, color: p.muted),
                        )
                      : const Text('Send reset link'),
                ),
                const SizedBox(height: 8),
                TextButton(
                  onPressed: _busy
                      ? null
                      : () => setState(() {
                            _error = null;
                            _resetMode = true;
                          }),
                  child: const Text('Already have a reset token?'),
                ),
              ],
            ] else ...[
              TextField(
                controller: _token,
                enabled: !_busy,
                autocorrect: false,
                decoration: const InputDecoration(
                  labelText: 'Reset token',
                  prefixIcon: Icon(Icons.key_outlined),
                ),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _pw,
                enabled: !_busy,
                obscureText: _hidePw,
                decoration: InputDecoration(
                  labelText: 'New password',
                  prefixIcon: const Icon(Icons.lock_outline_rounded),
                  suffixIcon: IconButton(
                    tooltip: _hidePw ? 'Show password' : 'Hide password',
                    icon: Icon(_hidePw
                        ? Icons.visibility_outlined
                        : Icons.visibility_off_outlined),
                    onPressed: () => setState(() => _hidePw = !_hidePw),
                  ),
                ),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _confirm,
                enabled: !_busy,
                obscureText: _hidePw,
                decoration: const InputDecoration(
                  labelText: 'Confirm new password',
                  prefixIcon: Icon(Icons.lock_outline_rounded),
                ),
              ),
              if (_error != null) ...[
                const SizedBox(height: 12),
                _Banner(text: _error!, color: p.bad),
              ],
              const SizedBox(height: 16),
              FilledButton(
                onPressed: _busy ? null : _resetPassword,
                child: _busy
                    ? SizedBox(
                        width: 20,
                        height: 20,
                        child: CircularProgressIndicator(
                            strokeWidth: 2.5, color: p.muted),
                      )
                    : const Text('Reset password'),
              ),
              const SizedBox(height: 8),
              TextButton(
                onPressed: _busy
                    ? null
                    : () => setState(() {
                          _error = null;
                          _resetMode = false;
                        }),
                child: const Text('Back to send reset link'),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

// Silence unused-import lint if AppColors ends up unused in future edits.
// ignore: unused_element
const _keep = AppColors.ink;
