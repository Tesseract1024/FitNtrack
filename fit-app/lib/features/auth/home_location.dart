import 'session_models.dart';

/// Where "home" is for whoever is effectively signed in.
String homeLocation(SessionState s) {
  final u = s.user;
  if (u == null) return '/login';
  return u.isAdmin && !s.isImpersonating ? '/coach/today' : '/client/today';
}
