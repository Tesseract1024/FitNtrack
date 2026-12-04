import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/api/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/common.dart';
import '../../auth/session_controller.dart';
import 'profile_providers.dart';

Future<void> showEditDetailsSheet(BuildContext context) =>
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => const _EditDetailsSheet(),
    );

/// Name and mobile number (PATCH /me/profile).
class _EditDetailsSheet extends ConsumerStatefulWidget {
  const _EditDetailsSheet();
  @override
  ConsumerState<_EditDetailsSheet> createState() => _State();
}

class _State extends ConsumerState<_EditDetailsSheet> {
  final _name = TextEditingController(), _phone = TextEditingController();
  MyProfile? _loaded;
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _name.dispose();
    _phone.dispose();
    super.dispose();
  }

  void _init(MyProfile me) {
    if (_loaded != null) return;
    _loaded = me;
    _name.text = me.fullName;
    _phone.text = me.phone ?? '';
  }

  Future<void> _save() async {
    final me = _loaded!;
    final name = _name.text.trim();
    final phone = _phone.text.trim();
    if (name.isEmpty) {
      setState(() => _error = 'Enter your name.');
      return;
    }
    if (phone.isNotEmpty && !phonePattern.hasMatch(phone)) {
      setState(() =>
          _error = 'Enter a valid mobile number, for example +91 98765 43210.');
      return;
    }
    final body = <String, Object?>{
      if (name != me.fullName) 'fullName': name,
      if (phone != (me.phone ?? '')) 'phone': phone.isEmpty ? null : phone,
    };
    if (body.isEmpty) {
      Navigator.of(context).pop();
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref.read(apiProvider).patch('/me/profile', body: body);
      // If they sign in with their mobile number, the username follows it.
      await ref.read(sessionProvider.notifier).refreshUser();
      ref.invalidate(myProfileProvider);
      if (!mounted) return;
      Haptics.success();
      final m = ScaffoldMessenger.of(context);
      Navigator.of(context).pop();
      m.showSnackBar(const SnackBar(content: Text('Details saved')));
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
    final profile = ref.watch(myProfileProvider);
    return Padding(
      padding: EdgeInsets.fromLTRB(
          16, 0, 16, MediaQuery.of(context).viewInsets.bottom + 24),
      child: profile.when(
        loading: () => const SizedBox(
            height: 200, child: Center(child: CircularProgressIndicator())),
        error: (e, _) => SizedBox(
            height: 240,
            child: ErrorView(
                error: e, onRetry: () => ref.invalidate(myProfileProvider))),
        data: (me) {
          _init(me);
          return Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text('Your details', style: AppText.title),
                const SizedBox(height: 16),
                TextField(
                  controller: _name,
                  enabled: !_busy,
                  textCapitalization: TextCapitalization.words,
                  decoration: const InputDecoration(labelText: 'Full name'),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: _phone,
                  enabled: !_busy,
                  keyboardType: TextInputType.phone,
                  decoration: InputDecoration(
                    labelText: 'Mobile number',
                    hintText: '+91 98765 43210',
                    helperText: me.usernameType == 'PHONE'
                        ? 'You sign in with this number. Changing it changes your username too.'
                        : null,
                    helperMaxLines: 2,
                  ),
                ),
                const SizedBox(height: 4),
                Text('Email: ${me.email}. Ask your coach to change it.',
                    style:
                        AppText.caption.copyWith(color: p.muted, fontSize: 13)),
                if (_error != null) ...[
                  const SizedBox(height: 10),
                  Text(_error!, style: AppText.body.copyWith(color: p.bad)),
                ],
                const SizedBox(height: 16),
                FilledButton(
                  onPressed: _busy ? null : _save,
                  child: _busy
                      ? const SizedBox(
                          width: 22,
                          height: 22,
                          child: CircularProgressIndicator(strokeWidth: 2.5))
                      : const Text('Save'),
                ),
              ]);
        },
      ),
    );
  }
}

// ignore: unused_element
const _keep = AppColors.ink;
