import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/common.dart';
import '../auth/session_controller.dart';
import 'settings_provider.dart';

class SettingsScreen extends ConsumerWidget {
  const SettingsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = context.palette;
    final s = ref.watch(settingsProvider);
    final ctl = ref.read(settingsProvider.notifier);
    final isCoach = ref.watch(sessionProvider.select((x) => x.user?.isAdmin == true));

    return Scaffold(
      appBar: AppBar(title: const Text('Settings')),
      body: RefreshIndicator(
        onRefresh: ctl.load,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
          children: [
            const SectionHeader('Appearance'),
            AppCard(
              padding: const EdgeInsets.all(14),
              child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('App theme', style: AppText.bodyStrong),
                    const SizedBox(height: 2),
                    Text(
                      'Switch between crisp daylight, obsidian dark, or match your phone.',
                      style: AppText.caption.copyWith(color: p.muted),
                    ),
                    const SizedBox(height: 12),
                    Row(children: [
                      _ThemeChip(
                        icon: Icons.light_mode_outlined,
                        label: 'Light',
                        selected: s.theme == 'light',
                        onTap: () {
                          Haptics.tap();
                          ctl.updatePatch({'theme': 'light'});
                        },
                      ),
                      const SizedBox(width: 8),
                      _ThemeChip(
                        icon: Icons.dark_mode_outlined,
                        label: 'Dark',
                        selected: s.theme == 'dark',
                        onTap: () {
                          Haptics.tap();
                          ctl.updatePatch({'theme': 'dark'});
                        },
                      ),
                      const SizedBox(width: 8),
                      _ThemeChip(
                        icon: Icons.phone_android_rounded,
                        label: 'System',
                        selected: s.theme == 'system',
                        onTap: () {
                          Haptics.tap();
                          ctl.updatePatch({'theme': 'system'});
                        },
                      ),
                    ]),
                  ]),
            ),
            const SizedBox(height: 16),
            const SectionHeader('Training & units'),
            AppCard(
              padding: const EdgeInsets.all(14),
              child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Measurement units', style: AppText.bodyStrong),
                    const SizedBox(height: 10),
                    Row(children: [
                      _ThemeChip(
                        icon: Icons.straighten_rounded,
                        label: 'Metric (kg / cm)',
                        selected: s.units == 'metric',
                        onTap: () {
                          Haptics.tap();
                          ctl.updatePatch({'units': 'metric'});
                        },
                      ),
                      const SizedBox(width: 8),
                      _ThemeChip(
                        icon: Icons.scale_outlined,
                        label: 'Imperial (lb / in)',
                        selected: s.units == 'imperial',
                        onTap: () {
                          Haptics.tap();
                          ctl.updatePatch({'units': 'imperial'});
                        },
                      ),
                    ]),
                    if (!isCoach) ...[
                      Padding(
                        padding: const EdgeInsets.symmetric(vertical: 12),
                        child: Divider(height: 1, color: p.line),
                      ),
                      Text('Default rest timer', style: AppText.bodyStrong),
                      const SizedBox(height: 8),
                      Wrap(spacing: 8, runSpacing: 8, children: [
                        for (final sec in const [60, 90, 120, 180])
                          ChoiceChip(
                            label: Text('${sec}s'),
                            selected: s.defaultRestSeconds == sec,
                            onSelected: (_) {
                              Haptics.tap();
                              ctl.updatePatch({'defaultRestSeconds': sec});
                            },
                          ),
                      ]),
                    ],
                  ]),
            ),
            const SizedBox(height: 16),
            const SectionHeader('Notifications'),
            AppCard(
              padding: EdgeInsets.zero,
              child: Column(children: [
                _ToggleRow(
                  title: 'Workout updates',
                  subtitle: 'Reminders and session completions',
                  value: s.notifyWorkouts,
                  onChanged: (v) => ctl.updatePatch({'notifyWorkouts': v}),
                ),
                Divider(height: 1, indent: 16, endIndent: 16, color: p.line),
                _ToggleRow(
                  title: 'Check-in reminders',
                  subtitle: 'Weekly or monthly check-in due alerts',
                  value: s.notifyCheckins,
                  onChanged: (v) => ctl.updatePatch({'notifyCheckins': v}),
                ),
                Divider(height: 1, indent: 16, endIndent: 16, color: p.line),
                _ToggleRow(
                  title: 'Direct messages',
                  subtitle: 'New replies from your coach or clients',
                  value: s.notifyMessages,
                  onChanged: (v) => ctl.updatePatch({'notifyMessages': v}),
                ),
                if (isCoach) ...[
                  Divider(height: 1, indent: 16, endIndent: 16, color: p.line),
                  _ToggleRow(
                    title: 'Health screening alerts',
                    subtitle: 'Notify when a client submits PAR-Q answers',
                    value: s.notifyHealthAlerts,
                    onChanged: (v) => ctl.updatePatch({'notifyHealthAlerts': v}),
                  ),
                ],
                Divider(height: 1, indent: 16, endIndent: 16, color: p.line),
                _ToggleRow(
                  title: 'Auto-save drafts',
                  subtitle: 'Keep in-progress check-ins & forms safe',
                  value: s.autoSaveDrafts,
                  onChanged: (v) => ctl.updatePatch({'autoSaveDrafts': v}),
                ),
              ]),
            ),
          ],
        ),
      ),
    );
  }
}

class _ThemeChip extends StatelessWidget {
  const _ThemeChip({
    required this.icon,
    required this.label,
    required this.selected,
    required this.onTap,
  });

  final IconData icon;
  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Expanded(
      child: Material(
        color: selected ? p.text : p.surfaceHigh,
        borderRadius: BorderRadius.circular(AppRadius.control),
        child: InkWell(
          borderRadius: BorderRadius.circular(AppRadius.control),
          onTap: onTap,
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 10),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(AppRadius.control),
              border: Border.all(color: selected ? p.text : p.line),
            ),
            child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
              Icon(icon,
                  size: 16, color: selected ? p.surface : p.text),
              const SizedBox(width: 6),
              Flexible(
                child: Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: AppText.caption.copyWith(
                    color: selected ? p.surface : p.text,
                    fontWeight: selected ? FontWeight.w700 : FontWeight.w600,
                  ),
                ),
              ),
            ]),
          ),
        ),
      ),
    );
  }
}

class _ToggleRow extends StatelessWidget {
  const _ToggleRow({
    required this.title,
    required this.subtitle,
    required this.value,
    required this.onChanged,
  });

  final String title, subtitle;
  final bool value;
  final ValueChanged<bool> onChanged;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return SwitchListTile.adaptive(
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 2),
      title: Text(title, style: AppText.bodyStrong.copyWith(fontSize: 14)),
      subtitle: Text(subtitle,
          style: AppText.caption.copyWith(color: p.muted, fontSize: 12)),
      value: value,
      activeTrackColor: p.action,
      onChanged: (v) {
        Haptics.tap();
        onChanged(v);
      },
    );
  }
}
