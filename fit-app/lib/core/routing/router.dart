import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../features/auth/login_screen.dart';
import '../../features/auth/session_controller.dart';
import '../../features/auth/session_models.dart';
import '../../features/client/calendar/calendar_screen.dart';
import '../../features/client/checkin/checkin_models.dart';
import '../../features/client/checkin/checkin_screen.dart';
import '../../features/client/client_shell.dart';
import '../../features/client/health_check/health_check_screen.dart';
import '../../features/client/models/client_models.dart';
import '../../features/client/profile/profile_screen.dart';
import '../../features/client/progress/progress_screen.dart';
import '../../features/client/steps/steps_screen.dart';
import '../../features/client/today/today_screen.dart';
import '../../features/client/workouts/exercise_detail_screen.dart';
import '../../features/client/workouts/workout_complete_screen.dart';
import '../../features/client/workouts/workout_controller.dart';
import '../../features/client/workouts/workout_player_screen.dart';
import '../../features/client/workouts/workouts_screen.dart';
import '../../features/coach/client_detail_screen.dart';
import '../../features/coach/clients_screen.dart';
import '../../features/coach/coach_checkins_screen.dart';
import '../../features/coach/coach_progress_screen.dart';
import '../../features/coach/coach_shell.dart';
import '../../features/coach/coach_today_screen.dart';
import '../../features/coach/library_screen.dart';
import '../../features/coach/program_editor_screen.dart';
import '../../features/coach/widgets/coach_calendar_tab.dart';
import '../../features/settings/settings_screen.dart';
import '../../features/messages/messages.dart';
import '../../features/notifications/notifications.dart';
import '../widgets/plate.dart';

const clientHome = '/client/today';
const clientHealthCheck = '/client/health-check';
const coachHome = '/coach/today';

/// Pure routing rule, kept separate so it can be unit-tested.
String? guardRedirect(SessionState s, String loc) {
  final isPublic = loc == '/login';
  switch (s.phase) {
    case SessionPhase.booting:
      return loc == '/splash' ? null : '/splash';
    case SessionPhase.signedOut:
      return isPublic ? null : '/login';
    case SessionPhase.signedIn:
      final user = s.user!;
      if (user.isClient && !s.isImpersonating && !s.screeningCleared) {
        return loc == clientHealthCheck ? null : clientHealthCheck;
      }
      if (loc == clientHealthCheck) {
        return user.isAdmin ? coachHome : clientHome;
      }
      if (loc == '/splash' || isPublic)
        return user.isAdmin ? coachHome : clientHome;
      // Role guards. While impersonating, the effective user is the CLIENT, so
      // /coach/** is unreachable by construction.
      if (user.isClient && loc.startsWith('/coach')) return clientHome;
      if (user.isAdmin && loc.startsWith('/client'))
        return s.returnTo ?? coachHome;
      return null;
  }
}

final _rootKey = GlobalKey<NavigatorState>();

final routerProvider = Provider<GoRouter>((ref) {
  final refresh = ValueNotifier<int>(0);
  ref.listen<SessionState>(sessionProvider, (_, __) => refresh.value++);
  ref.onDispose(refresh.dispose);

  return GoRouter(
    navigatorKey: _rootKey,
    initialLocation: '/splash',
    refreshListenable: refresh,
    redirect: (context, state) =>
        guardRedirect(ref.read(sessionProvider), state.matchedLocation),
    routes: [
      GoRoute(path: '/splash', builder: (_, __) => const _Splash()),
      GoRoute(path: '/login', builder: (_, __) => const LoginScreen()),
      GoRoute(
        path: clientHealthCheck,
        parentNavigatorKey: _rootKey,
        builder: (_, __) => const HealthCheckScreen(),
      ),
      // Shared by coach and client (each sees only their own).
      GoRoute(
          path: '/notifications',
          parentNavigatorKey: _rootKey,
          builder: (_, __) => const NotificationsScreen()),
      StatefulShellRoute.indexedStack(
        builder: (_, __, shell) => ClientShell(shell: shell),
        branches: [
          StatefulShellBranch(routes: [
            GoRoute(path: clientHome, builder: (_, __) => const TodayScreen())
          ]),
          StatefulShellBranch(routes: [
            GoRoute(
                path: '/client/workouts',
                builder: (_, __) => const WorkoutsScreen())
          ]),
          StatefulShellBranch(routes: [
            GoRoute(
                path: '/client/calendar',
                builder: (_, __) => const CalendarScreen())
          ]),
          StatefulShellBranch(routes: [
            GoRoute(
                path: '/client/progress',
                builder: (_, __) => const ProgressScreen())
          ]),
          StatefulShellBranch(routes: [
            GoRoute(
                path: '/client/profile',
                builder: (_, __) => const ProfileScreen())
          ]),
        ],
      ),
      GoRoute(
        path: '/client/checkin',
        redirect: (_, st) => st.extra is DueCheckin ? null : clientHome,
        builder: (_, st) => CheckinScreen(due: st.extra as DueCheckin),
      ),
      GoRoute(
        path: '/client/workout',
        builder: (_, st) => WorkoutPlayerScreen(
          initialToday: st.extra is TodayData ? st.extra as TodayData : null,
        ),
      ),
      GoRoute(path: '/client/steps', builder: (_, __) => const StepsScreen()),
      // Chat with the coach: opened from the icon beside the bell on Home.
      GoRoute(
          path: '/client/messages',
          builder: (_, __) => const ClientMessagesScreen()),
      GoRoute(
        path: '/client/workout-complete',
        builder: (_, st) => WorkoutCompleteScreen(
            summary:
                st.extra is FinishSummary ? st.extra as FinishSummary : null),
      ),
      GoRoute(
        path: '/client/exercise/:id',
        builder: (_, st) => ExerciseDetailScreen(
          exerciseId: st.pathParameters['id']!,
          preview: st.extra is ExerciseRef ? st.extra as ExerciseRef : null,
        ),
      ),
      // Coach: one client's chat, above the tabs (reachable from Messages and a client's page).
      GoRoute(
        path: '/coach/chat/:id',
        parentNavigatorKey: _rootKey,
        builder: (_, st) => CoachChatScreen(clientId: st.pathParameters['id']!),
      ),
      GoRoute(
        path: '/coach/messages',
        parentNavigatorKey: _rootKey,
        builder: (_, __) => const CoachMessagesScreen(),
      ),
      GoRoute(
        path: '/coach/progress',
        parentNavigatorKey: _rootKey,
        builder: (_, __) => const CoachProgressScreen(),
      ),
      GoRoute(
        path: '/settings',
        parentNavigatorKey: _rootKey,
        builder: (_, __) => const SettingsScreen(),
      ),
      // Coach. Detail pages sit under their tab's route so Back always returns
      // to the list, even after leaving "View as client".
      StatefulShellRoute.indexedStack(
        builder: (_, __, shell) => CoachShell(shell: shell),
        branches: [
          StatefulShellBranch(routes: [
            GoRoute(
                path: coachHome, builder: (_, __) => const CoachTodayScreen())
          ]),
          StatefulShellBranch(routes: [
            GoRoute(
              path: '/coach/clients',
              builder: (_, st) =>
                  ClientsScreen(openAdd: st.uri.queryParameters['add'] == '1'),
              routes: [
                GoRoute(
                  path: ':id',
                  parentNavigatorKey: _rootKey,
                  builder: (_, st) =>
                      ClientDetailScreen(clientId: st.pathParameters['id']!),
                ),
              ],
            ),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(
                path: '/coach/calendar',
                builder: (_, __) => const CoachCalendarScreen())
          ]),
          StatefulShellBranch(routes: [
            GoRoute(
                path: '/coach/checkins',
                builder: (_, __) => const CoachCheckinsScreen())
          ]),
          StatefulShellBranch(routes: [
            GoRoute(
              path: '/coach/library',
              builder: (_, __) => const LibraryScreen(),
              routes: [
                // 'new' must come before ':id'.
                GoRoute(
                  path: 'programs/new',
                  parentNavigatorKey: _rootKey,
                  builder: (_, __) => const ProgramEditorScreen(),
                ),
                GoRoute(
                  path: 'programs/:id',
                  parentNavigatorKey: _rootKey,
                  builder: (_, st) =>
                      ProgramDetailScreen(programId: st.pathParameters['id']!),
                  routes: [
                    GoRoute(
                      path: 'edit',
                      parentNavigatorKey: _rootKey,
                      builder: (_, st) => ProgramEditorScreen(
                          programId: st.pathParameters['id']!),
                    ),
                  ],
                ),
              ],
            ),
          ]),
        ],
      ),
    ],
  );
});

class _Splash extends StatelessWidget {
  const _Splash();
  @override
  Widget build(BuildContext context) =>
      const Scaffold(body: Center(child: PlateLogo(size: 72)));
}
