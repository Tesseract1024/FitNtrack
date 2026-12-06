import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/api/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/common.dart';
import '../../auth/session_controller.dart';
import 'edit_details_sheet.dart';
import 'profile_providers.dart';

Future<void> showUsernameSheet(BuildContext context) =>
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => const _UsernameSheet(),
    );

/// Choose ONE thing to sign in with: email, mobile number or a custom name.
/// The custom field only accepts typing when "Custom" is selected.
class _UsernameSheet extends ConsumerStatefulWidget {
  const _UsernameSheet();
  @override
  ConsumerState<_UsernameSheet> createState() => _UsernameSheetState();
}

class _UsernameSheetState extends ConsumerState<_UsernameSheet> {
  final _custom = TextEditingController();
  String? _type; // CUSTOM | EMAIL | PHONE, set from the profile once loaded
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _custom.addListener(() => setState(() {}));
  }

  @override
  void dispose() {
    _custom.dispose();
    super.dispose();
  }

  void _init(MyProfile me) {
    if (_type != null) return;
    _type = me.usernameType;
    if (me.usernameType == 'CUSTOM') _custom.text = me.username ?? '';
  }

  bool _changed(MyProfile me) {
    if (_type != me.usernameType) return true;
    return _type == 'CUSTOM' && _custom.text.trim() != (me.username ?? '');
  }

  Future<void> _save(MyProfile me) async {
    final type = _type!;
    final name = _custom.text.trim().toLowerCase();
    if (type == 'CUSTOM') {
      final problem = usernameProblem(name);
      if (problem != null) {
        setState(() => _error = problem);
        return;
      }
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref.read(apiProvider).patch('/auth/username', body: {
        'type': type,
        if (type == 'CUSTOM')
          'username': name, // never sent with EMAIL or PHONE
      });
      await ref.read(sessionProvider.notifier).refreshUser();
      ref.invalidate(myProfileProvider);
      if (!mounted) return;
      Haptics.success();
      final now = ref.read(sessionProvider).user?.username ?? name;
      final m = ScaffoldMessenger.of(context);
      Navigator.of(context).pop();
      m.showSnackBar(SnackBar(content: Text('You now sign in with $now')));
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
            height: 220, child: Center(child: CircularProgressIndicator())),
        error: (e, _) => SizedBox(
            height: 240,
            child: ErrorView(
                error: e, onRetry: () => ref.invalidate(myProfileProvider))),
        data: (me) {
          _init(me);
          final customProblem = _type == 'CUSTOM' && _custom.text.isNotEmpty
              ? usernameProblem(_custom.text.trim())
              : null;
          return SingleChildScrollView(
            child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text('Sign in with', style: AppText.title),
                  const SizedBox(height: 4),
                  Text('Choose one. Your password stays the same.',
                      style: AppText.caption
                          .copyWith(color: p.muted, fontSize: 14)),
                  const SizedBox(height: 16),
                  _Option(
                    title: 'Email',
                    value: me.email,
                    icon: Icons.alternate_email_rounded,
                    selected: _type == 'EMAIL',
                    onTap: _busy ? null : () => setState(() => _type = 'EMAIL'),
                  ),
                  const SizedBox(height: 10),
                  _Option(
                    title: 'Mobile number',
                    value: me.hasPhone
                        ? me.phone!
                        : 'Add your mobile number first',
                    icon: Icons.phone_iphone_rounded,
                    selected: _type == 'PHONE',
                    onTap: _busy || !me.hasPhone
                        ? null
                        : () => setState(() => _type = 'PHONE'),
                    trailing: me.hasPhone
                        ? null
                        : TextButton(
                            onPressed: () => showEditDetailsSheet(context),
                            child: const Text('Add')),
                  ),
                  const SizedBox(height: 10),
                  _Option(
                    title: 'Custom username',
                    value: 'A name you choose',
                    icon: Icons.badge_outlined,
                    selected: _type == 'CUSTOM',
                    onTap:
                        _busy ? null : () => setState(() => _type = 'CUSTOM'),
                  ),
                  AnimatedSize(
                    duration: const Duration(milliseconds: 200),
                    alignment: Alignment.topCenter,
                    child: _type == 'CUSTOM'
                        ? Padding(
                            padding: const EdgeInsets.only(top: 12),
                            child: TextField(
                              controller: _custom,
                              enabled: !_busy,
                              autofocus: me.usernameType != 'CUSTOM',
                              autocorrect: false,
                              enableSuggestions: false,
                              textCapitalization: TextCapitalization.none,
                              inputFormatters: [
                                FilteringTextInputFormatter.deny(RegExp(r'\s')),
                                LengthLimitingTextInputFormatter(30),
                                _LowerCase(),
                              ],
                              decoration: InputDecoration(
                                labelText: 'Custom username',
                                helperText:
                                    '3 to 30 characters: letters, numbers, dot, underscore, hyphen',
                                errorText: customProblem,
                              ),
                            ),
                          )
                        // Disabled, as asked: no typing a name when email or mobile is chosen.
                        : const SizedBox(width: double.infinity),
                  ),
                  if (_error != null) ...[
                    const SizedBox(height: 12),
                    Text(_error!, style: AppText.body.copyWith(color: p.bad)),
                  ],
                  const SizedBox(height: 16),
                  FilledButton(
                    onPressed: _busy ||
                            _type == null ||
                            !_changed(me) ||
                            customProblem != null
                        ? null
                        : () => _save(me),
                    child: _busy
                        ? const SizedBox(
                            width: 22,
                            height: 22,
                            child: CircularProgressIndicator(strokeWidth: 2.5))
                        : const Text('Save'),
                  ),
                ]),
          );
        },
      ),
    );
  }
}

class _Option extends StatelessWidget {
  const _Option({
    required this.title,
    required this.value,
    required this.icon,
    required this.selected,
    required this.onTap,
    this.trailing,
  });
  final String title, value;
  final IconData icon;
  final bool selected;
  final VoidCallback? onTap;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final disabled = onTap == null && !selected;
    return Semantics(
      inMutuallyExclusiveGroup: true,
      checked: selected,
      button: true,
      label: '$title, $value',
      child: Material(
        color: selected ? p.action.withValues(alpha: 0.08) : p.surface,
        borderRadius: BorderRadius.circular(14),
        child: InkWell(
          borderRadius: BorderRadius.circular(14),
          onTap: onTap,
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 160),
            padding: const EdgeInsets.fromLTRB(14, 12, 10, 12),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(14),
              border: Border.all(
                  color: selected ? p.action : p.line, width: selected ? 2 : 1),
            ),
            child: Row(children: [
              Icon(icon,
                  color: disabled ? p.muted : (selected ? p.action : p.text)),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(title,
                          style: AppText.bodyStrong
                              .copyWith(color: disabled ? p.muted : p.text)),
                      Text(value,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: AppText.caption
                              .copyWith(color: p.muted, fontSize: 14)),
                    ]),
              ),
              if (trailing != null) trailing!,
              Icon(
                selected
                    ? Icons.radio_button_checked_rounded
                    : Icons.radio_button_off_rounded,
                color: selected ? p.action : p.muted,
              ),
            ]),
          ),
        ),
      ),
    );
  }
}

class _LowerCase extends TextInputFormatter {
  @override
  TextEditingValue formatEditUpdate(
          TextEditingValue oldValue, TextEditingValue newValue) =>
      newValue.copyWith(text: newValue.text.toLowerCase());
}

// ignore: unused_element
const _keep = AppColors.ink;
