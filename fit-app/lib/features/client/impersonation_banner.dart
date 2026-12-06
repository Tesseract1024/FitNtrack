import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/theme/app_colors.dart';
import '../../core/theme/app_theme.dart';
import '../auth/session_controller.dart';

/// Wraps the whole app. While the coach is viewing as a client, a light bar
/// sits at the top of every screen: clearly there, but in the app's own colours
/// (white in light mode, the dark surface in dark mode), never a heavy block.
class ImpersonationOverlay extends ConsumerWidget {
  const ImpersonationOverlay({super.key, required this.child});
  final Widget child;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final info = ref.watch(sessionProvider.select((s) => s.impersonation));
    if (info == null) return child;

    final p = context.palette;
    final dark = p.brightness == Brightness.dark;

    return AnnotatedRegion<SystemUiOverlayStyle>(
      // Status bar icons that match the bar behind them.
      value: (dark ? SystemUiOverlayStyle.light : SystemUiOverlayStyle.dark)
          .copyWith(statusBarColor: Colors.transparent),
      child: Column(
        children: [
          Material(
            color: p.surface,
            child: DecoratedBox(
              decoration: BoxDecoration(
                  border: Border(bottom: BorderSide(color: p.line))),
              child: SafeArea(
                bottom: false,
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(16, 8, 10, 8),
                  child: Row(
                    children: [
                      Container(
                        width: 34,
                        height: 34,
                        decoration: BoxDecoration(
                            color: p.action.withValues(alpha: 0.12),
                            shape: BoxShape.circle),
                        child: Icon(Icons.visibility_rounded,
                            size: 18, color: p.action),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Semantics(
                          label:
                              'You are viewing the app as ${info.clientName}',
                          excludeSemantics: true,
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Text(
                                'Viewing as ${info.clientName}',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: AppText.bodyStrong
                                    .copyWith(fontSize: 15, height: 1.2),
                              ),
                              Text('Coach view',
                                  style: AppText.caption.copyWith(
                                      color: p.muted,
                                      fontSize: 12,
                                      height: 1.2)),
                            ],
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      TextButton.icon(
                        onPressed: () =>
                            ref.read(sessionProvider.notifier).exitClientView(),
                        icon: const Icon(Icons.logout_rounded, size: 18),
                        label: const Text('Exit'),
                        style: TextButton.styleFrom(
                          foregroundColor: p.action,
                          backgroundColor: p.action.withValues(alpha: 0.10),
                          minimumSize: const Size(84, 44),
                          padding: const EdgeInsets.symmetric(horizontal: 14),
                          shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(22)),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
          Expanded(
            // The bar already covers the status bar; stop screens padding for it twice.
            child: MediaQuery.removePadding(
                context: context, removeTop: true, child: child),
          ),
        ],
      ),
    );
  }
}

// ignore: unused_element
const _keep = AppColors.ink;
