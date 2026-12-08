import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/common.dart';
import '../../auth/session_controller.dart';
import '../steps/steps_controller.dart';
import '../water/water_controller.dart';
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
    final stepsGoal = ref.watch(stepsProvider.select((x) => x.goal));
    final waterGoal = ref.watch(waterProvider.select((x) => x.goal));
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
          padding: EdgeInsets.fromLTRB(side, 12, side, 28),
          children: [
            const ScreenTitle('Profile', subtitle: 'Account, targets & security'),
            const SizedBox(height: 12),
            if (u != null)
              AppCard(
                padding: const EdgeInsets.all(14),
                child: Column(children: [
                  Row(children: [
                    _Initials(name: u.fullName),
                    const SizedBox(width: 14),
                    Expanded(
                      child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(children: [
                              Flexible(
                                child: Text(
                                  u.fullName,
                                  style: AppText.title,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                ),
                              ),
                              const SizedBox(width: 8),
                              Container(
                                padding: const EdgeInsets.symmetric(
                                    horizontal: 7, vertical: 2),
                                decoration: BoxDecoration(
                                  color: p.surfaceHigh,
                                  borderRadius: BorderRadius.circular(10),
                                  border: Border.all(color: p.line),
                                ),
                                child: Text(
                                  u.isClient ? 'Client' : 'Coach',
                                  style: AppText.caption.copyWith(
                                      fontSize: 10.5,
                                      fontWeight: FontWeight.w700,
                                      color: p.muted),
                                ),
                              ),
                            ]),
                            const SizedBox(height: 2),
                            Text(
                              u.email,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: AppText.caption.copyWith(color: p.muted),
                            ),
                            if ((me?.phone ?? '').isNotEmpty) ...[
                              const SizedBox(height: 1),
                              Text(
                                me!.phone!,
                                style: AppText.caption.copyWith(color: p.muted),
                              ),
                            ],
                          ]),
                    ),
                    IconButton(
                      tooltip: 'Edit details',
                      visualDensity: VisualDensity.compact,
                      onPressed: () => showEditDetailsSheet(context),
                      icon: Icon(Icons.edit_outlined, size: 19, color: p.muted),
                    ),
                  ]),
                  const SizedBox(height: 12),
                  Container(
                    padding:
                        const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
                    decoration: BoxDecoration(
                      color: p.surfaceHigh,
                      borderRadius: BorderRadius.circular(AppRadius.control),
                    ),
                    child: Row(children: [
                      _ProfileStat(
                        label: 'Sign-in ID',
                        value: (u.username ?? '').isNotEmpty
                            ? '@${u.username}'
                            : '—',
                      ),
                      Container(width: 1, height: 22, color: p.line),
                      _ProfileStat(
                        label: 'Step goal',
                        value: '${groupThousands(stepsGoal)}/day',
                      ),
                      Container(width: 1, height: 22, color: p.line),
                      _ProfileStat(
                        label: 'Water goal',
                        value: '${formatLiters(waterGoal)} L',
                      ),
                    ]),
                  ),
                ]),
              ),
            if (impersonating) ...[
              const SizedBox(height: 12),
              NoticeBar(
                icon: Icons.visibility_outlined,
                color: p.action,
                text:
                    'You are viewing this account as the coach. Sign-in details and deleting the account '
                    'can only be changed by the client. Use Exit at the top to go back.',
              ),
            ],
            const SizedBox(height: 18),
            const _SectionTitle('Sign-in & security'),
            _Group(children: [
              _Row(
                icon: Icons.badge_outlined,
                title: u == null
                    ? 'Username'
                    : 'Signs in with ${usernameKindLabel(u.usernameType).toLowerCase()}',
                value: u?.username ?? '',
                onTap: impersonating ? null : () => showUsernameSheet(context),
              ),
              _Row(
                icon: Icons.lock_outline_rounded,
                title: 'Password',
                value: u?.usingDefaultPassword == true
                    ? 'Starting password. Tap to change it.'
                    : 'Update your account password',
                valueColor: u?.usingDefaultPassword == true ? p.dueText : null,
                onTap: impersonating ? null : () => showChangePassword(context),
              ),
            ]),
            const SizedBox(height: 16),
            const _SectionTitle('Personal details'),
            _Group(children: [
              _Row(
                icon: Icons.person_outline_rounded,
                title: 'Name and mobile number',
                value: 'Update your profile information',
                onTap: () => showEditDetailsSheet(context),
              ),
            ]),
            const SizedBox(height: 16),
            const _SectionTitle('Preferences'),
            _Group(children: [
              _Row(
                icon: Icons.tune_rounded,
                title: 'Settings & theme',
                value: 'Dark mode, units, rest timer & notifications',
                onTap: () => context.push('/settings'),
              ),
              _Row(
                icon: Icons.health_and_safety_outlined,
                title: 'Health & Fitness Check',
                value: 'View or update your PAR-Q screening',
                onTap: () => context.push('/client/health-check'),
              ),
            ]),
            const SizedBox(height: 18),
            if (!impersonating) ...[
              _Group(children: [
                _Row(
                  icon: Icons.logout_rounded,
                  title: 'Sign out',
                  value: 'End your current session on this device',
                  onTap: () => ref.read(sessionProvider.notifier).signOut(),
                ),
                if (u?.isClient == true)
                  _Row(
                    icon: Icons.delete_outline_rounded,
                    title: 'Delete my account',
                    value: 'Permanently remove your account',
                    iconColor: p.bad,
                    titleColor: p.bad,
                    onTap: () => showDeleteAccountSheet(context),
                  ),
              ]),
            ],
          ],
        ),
      ),
    );
  }
}

class _ProfileStat extends StatelessWidget {
  const _ProfileStat({required this.label, required this.value});
  final String label, value;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Expanded(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 6),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(label, style: AppText.caption.copyWith(color: p.muted, fontSize: 10.5)),
          const SizedBox(height: 1),
          Text(
            value,
            style: AppText.label.copyWith(fontWeight: FontWeight.w700, fontSize: 12.5),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
        ]),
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
    final parts =
        name.trim().split(RegExp(r'\s+')).where((x) => x.isNotEmpty).toList();
    final letters = parts.isEmpty
        ? '?'
        : (parts.first[0] + (parts.length > 1 ? parts.last[0] : ''))
            .toUpperCase();
    return Container(
      width: 52,
      height: 52,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: p.text,
        shape: BoxShape.circle,
      ),
      child: Text(letters,
          style: AppText.title.copyWith(color: p.surface, fontSize: 18)),
    );
  }
}

class _SectionTitle extends StatelessWidget {
  const _SectionTitle(this.text);
  final String text;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(left: 4, bottom: 7),
        child: Text(text,
            style: AppText.caption.copyWith(
                color: context.palette.muted,
                fontWeight: FontWeight.w700,
                fontSize: 12)),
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
          if (i > 0) Divider(height: 1, indent: 58, endIndent: 14, color: p.line),
          children[i],
        ],
      ]),
    );
  }
}

class _Row extends StatelessWidget {
  const _Row({
    required this.icon,
    required this.title,
    required this.value,
    required this.onTap,
    this.valueColor,
    this.iconColor,
    this.titleColor,
  });
  final IconData icon;
  final String title, value;
  final VoidCallback? onTap;
  final Color? valueColor, iconColor, titleColor;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return InkWell(
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(14, 11, 12, 11),
        child: Row(children: [
          IconTile(
            icon: icon,
            color: onTap == null ? p.muted : (iconColor ?? p.text),
            size: 32,
          ),
          const SizedBox(width: 12),
          Expanded(
            child:
                Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(title,
                  style: AppText.bodyStrong.copyWith(
                      fontSize: 14,
                      color: onTap == null ? p.muted : (titleColor ?? p.text))),
              if (value.isNotEmpty)
                Text(value,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: AppText.caption
                        .copyWith(color: valueColor ?? p.muted, fontSize: 12)),
            ]),
          ),
          if (onTap != null)
            Icon(Icons.chevron_right_rounded, size: 18, color: p.muted),
        ]),
      ),
    );
  }
}
