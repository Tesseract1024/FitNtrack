import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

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
                      Text('Fit N Track', style: AppText.subtitle.copyWith(fontSize: 19)),
                    ]),
                    const SizedBox(height: 44),
                    Text('Welcome back', style: AppText.display.copyWith(fontSize: 34)),
                    const SizedBox(height: 8),
                    Text('Sign in to see your workouts, log your day and talk to your coach.',
                        style: AppText.body.copyWith(color: p.muted)),
                    const SizedBox(height: 32),
                    if (notice != null) ...[
                      _Banner(text: notice, color: p.dueText),
                      const SizedBox(height: 16),
                    ],
                    TextField(
                      controller: _id,
                      enabled: !_busy,
                      autofillHints: const [AutofillHints.username, AutofillHints.email],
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
                          icon: Icon(_hide ? Icons.visibility_outlined : Icons.visibility_off_outlined),
                          onPressed: () => setState(() => _hide = !_hide),
                        ),
                      ),
                    ),
                    if (_error != null) ...[
                      const SizedBox(height: 12),
                      _Banner(text: _error!, color: p.bad),
                    ],
                    const SizedBox(height: 24),
                    FilledButton(
                      onPressed: _busy ? null : _submit,
                      child: _busy
                          ? SizedBox(
                              width: 22,
                              height: 22,
                              child: CircularProgressIndicator(strokeWidth: 2.5, color: p.muted),
                            )
                          : const Text('Sign in'),
                    ),
                    const SizedBox(height: 28),
                    Text(
                      'New here? Your coach gives you your username and password. '
                      'You can change both in Profile after signing in.',
                      textAlign: TextAlign.center,
                      style: AppText.caption.copyWith(color: p.muted, fontSize: 14),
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
      child: Text(text, style: AppText.body.copyWith(color: context.palette.text, fontSize: 15)),
    );
  }
}

// Silence unused-import lint if AppColors ends up unused in future edits.
// ignore: unused_element
const _keep = AppColors.ink;
