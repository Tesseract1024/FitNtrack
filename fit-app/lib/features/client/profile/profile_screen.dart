import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/common.dart';
import '../../auth/session_controller.dart';
import 'change_password_sheet.dart';
import 'delete_account_sheet.dart';
import 'edit_details_sheet.dart';
import 'profile_providers.dart';
import 'username_sheet.dart';

class ProfileScreen extends ConsumerWidget {
  const ProfileScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final s = ref.watch(sessionProvider);
    final u = s.user;
    final p = context.palette;
    final me = ref.watch(myProfileProvider).asData?.value;
    final side = math.max(16.0, (MediaQuery.sizeOf(context).width - 640) / 2);
    final impersonating = s.isImpersonating;

    return SafeArea(
      child: RefreshIndicator(
        onRefresh: () async {
          ref.invalidate(myProfileProvider);
          await ref.read(sessionProvider.notifier).refreshUser();
        },
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: EdgeInsets.fromLTRB(side, 16, side, 32),
          children: [
            const ScreenTitle('Profile'),
            const SizedBox(height: 16),
            if (u != null)
              AppCard(
                padding: const EdgeInsets.all(20),
                child: Row(children: [
                  _Initials(name: u.fullName),
                  const SizedBox(width: 16),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(u.fullName, style: AppText.title, maxLines: 1, overflow: TextOverflow.ellipsis),
                      const SizedBox(height: 2),
                      Text(u.email, maxLines: 1, overflow: TextOverflow.ellipsis, style: AppText.body.copyWith(color: p.muted, fontSize: 15)),
                      if ((me?.phone ?? '').isNotEmpty)
                        Text(me!.phone!, style: AppText.body.copyWith(color: p.muted, fontSize: 15)),
                    ]),
                  ),
                ]),
              ),
            if (impersonating) ...[
              const SizedBox(height: 12),
              NoticeBar(
                icon: Icons.visibility_outlined,
                color: p.action,
                text: 'You are viewing this account as the coach. Sign-in details and deleting the account '
                    'can only be changed by the client. Use Exit at the top to go back.',
              ),
            ],
            const SizedBox(height: 24),
            const _SectionTitle('Sign-in'),
            _Group(children: [
              _Row(
                icon: Icons.badge_outlined,
                title: u == null ? 'Username' : 'Signs in with ${usernameKindLabel(u.usernameType).toLowerCase()}',
                value: u?.username ?? '',
                onTap: impersonating ? null : () => showUsernameSheet(context),
              ),
              _Row(
                icon: Icons.lock_outline_rounded,
                title: 'Password',
                value: u?.usingDefaultPassword == true ? 'Starting password. Tap to change it.' : 'Change your password',
                valueColor: u?.usingDefaultPassword == true ? p.dueText : null,
                onTap: impersonating ? null : () => showChangePassword(context),
              ),
            ]),
            const SizedBox(height: 24),
            const _SectionTitle('Details'),
            _Group(children: [
              _Row(
                icon: Icons.person_outline_rounded,
                title: 'Name and mobile number',
                value: 'Edit your details',
                onTap: () => showEditDetailsSheet(context),
              ),
            ]),
            const SizedBox(height: 24),
            if (!impersonating) ...[
              OutlinedButton.icon(
                onPressed: () => ref.read(sessionProvider.notifier).signOut(),
                icon: const Icon(Icons.logout_rounded),
                label: const Text('Sign out'),
              ),
              if (u?.isClient == true) ...[
                const SizedBox(height: 28),
                Center(
                  child: TextButton(
                    onPressed: () => showDeleteAccountSheet(context),
                    style: TextButton.styleFrom(foregroundColor: p.bad),
                    child: const Text('Delete my account'),
                  ),
                ),
              ],
            ],
          ],
        ),
      ),
    );
  }
}

class _Initials extends StatelessWidget {
  const _Initials({required this.name});
  final String name;
  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final parts = name.trim().split(RegExp(r'\s+')).where((x) => x.isNotEmpty).toList();
    final letters = parts.isEmpty ? '?' : (parts.first[0] + (parts.length > 1 ? parts.last[0] : '')).toUpperCase();
    return Container(
      width: 64,
      height: 64,
      alignment: Alignment.center,
      decoration: BoxDecoration(color: p.action, shape: BoxShape.circle),
      child: Text(letters, style: AppText.title.copyWith(color: p.onAction, fontSize: 22)),
    );
  }
}

class _SectionTitle extends StatelessWidget {
  const _SectionTitle(this.text);
  final String text;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(left: 6, bottom: 8),
        child: Text(text, style: AppText.label.copyWith(color: context.palette.muted, fontSize: 13.5)),
      );
}

class _Group extends StatelessWidget {
  const _Group({required this.children});
  final List<Widget> children;
  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return AppCard(
      padding: EdgeInsets.zero,
      child: Column(children: [
        for (var i = 0; i < children.length; i++) ...[
          if (i > 0) Divider(height: 1, indent: 66, color: p.line),
          children[i],
        ],
      ]),
    );
  }
}

class _Row extends StatelessWidget {
  const _Row({required this.icon, required this.title, required this.value, required this.onTap, this.valueColor});
  final IconData icon;
  final String title, value;
  final VoidCallback? onTap;
  final Color? valueColor;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(14),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(14, 12, 12, 12),
        child: Row(children: [
          IconTile(icon: icon, color: onTap == null ? p.muted : p.action, size: 38),
          const SizedBox(width: 14),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(title, style: AppText.bodyStrong.copyWith(color: onTap == null ? p.muted : p.text)),
              if (value.isNotEmpty)
                Text(value,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: AppText.caption.copyWith(color: valueColor ?? p.muted, fontSize: 14)),
            ]),
          ),
          if (onTap != null) Icon(Icons.chevron_right_rounded, color: p.muted),
        ]),
      ),
    );
  }
}

// ignore: unused_element
const _keep = AppColors.ink;
