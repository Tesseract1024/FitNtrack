import 'dart:math' as math;

import 'package:fit_n_track/core/auth/token_models.dart';
import 'package:fit_n_track/core/routing/router.dart';
import 'package:fit_n_track/core/theme/app_colors.dart';
import 'package:fit_n_track/core/utils/dates.dart';
import 'package:fit_n_track/features/auth/session_models.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

double _lum(Color c) {
  double ch(double v) =>
      v <= 0.03928 ? v / 12.92 : math.pow((v + 0.055) / 1.055, 2.4).toDouble();
  return 0.2126 * ch(c.r) + 0.7152 * ch(c.g) + 0.0722 * ch(c.b);
}

double contrast(Color a, Color b) {
  final la = _lum(a), lb = _lum(b);
  final hi = la > lb ? la : lb, lo = la > lb ? lb : la;
  return (hi + 0.05) / (lo + 0.05);
}

void main() {
  group('dates', () {
    test('DATE columns are calendar days, never shifted', () {
      expect(parseDateOnly('2026-11-17T00:00:00.000Z'), DateTime(2026, 11, 17));
      expect(parseDateOnly('2026-11-17'), DateTime(2026, 11, 17));
      expect(formatApiDate(DateTime(2026, 1, 5)), '2026-01-05');
    });
  });

  group('session user', () {
    test('reads the login fields and defaults them safely', () {
      final u = SessionUser.fromJson({
        'id': 'u1',
        'email': 'a@b.c',
        'fullName': 'Anil Kumar',
        'role': 'CLIENT',
        'username': '9876543210',
        'usernameType': 'PHONE',
        'usingDefaultPassword': true,
      });
      expect(u.usernameType, 'PHONE');
      expect(u.usingDefaultPassword, isTrue);
      expect(SessionUser.fromJson(u.toJson()).usernameType, 'PHONE');

      final old = SessionUser.fromJson({'id': 'u2', 'role': 'CLIENT'});
      expect(old.usernameType, 'CUSTOM');
      expect(old.usingDefaultPassword, isFalse);
    });
  });

  group('models', () {
    test('TokenPair from API and storage round trip', () {
      final now = DateTime(2026, 1, 1, 10);
      final p = TokenPair.fromApi({
        'accessToken': 'a',
        'refreshToken': 'r',
        'expiresIn': 900,
        'tokenType': 'Bearer'
      }, now: now);
      expect(p.accessExpiresAt, now.add(const Duration(minutes: 15)));
      final back = TokenPair.fromStored(p.toStored());
      expect(back.accessToken, 'a');
      expect(back.refreshToken, 'r');
    });

    test('SessionUser parses impersonatedBy', () {
      final u = SessionUser.fromJson({
        'id': '1',
        'email': 'a@b.c',
        'username': null,
        'fullName': 'Hunar Singh',
        'role': 'CLIENT',
        'timezone': 'Asia/Kolkata',
        'avatarPath': null,
        'impersonatedBy': {'id': '9', 'fullName': 'Coach'},
      });
      expect(u.firstName, 'Hunar');
      expect(u.impersonatedBy?.fullName, 'Coach');
      expect(SessionUser.fromJson(u.toJson()).impersonatedBy?.id, '9');
    });

    test('LoginResult parses the login envelope data', () {
      final r = LoginResult.fromApi({
        'tokens': {
          'accessToken': 'a',
          'refreshToken': 'r',
          'expiresIn': 900,
          'tokenType': 'Bearer'
        },
        'user': {
          'id': '1',
          'email': 'e',
          'fullName': 'N',
          'role': 'ADMIN',
          'timezone': 'Asia/Kolkata'
        },
      });
      expect(r.user.isAdmin, isTrue);
      expect(r.tokens.refreshToken, 'r');
    });

    test('ImpersonationInfo expiry and persistence', () {
      final t = DateTime(2026, 1, 1, 9);
      final i = ImpersonationInfo(
          clientId: 'c',
          clientName: 'Hunar',
          startedAt: t,
          returnLocation: '/coach/today');
      expect(i.isExpiredAt(t.add(const Duration(minutes: 59))), isFalse);
      expect(i.isExpiredAt(t.add(const Duration(hours: 1))), isTrue);
      expect(ImpersonationInfo.tryParse(i.encode())?.clientName, 'Hunar');
      expect(ImpersonationInfo.tryParse('garbage'), isNull);
    });
  });

  group('route guards', () {
    const coach = SessionUser(
        id: 'a', email: '', fullName: 'C', role: 'ADMIN', timezone: 'x');
    const client = SessionUser(
        id: 'b', email: '', fullName: 'H', role: 'CLIENT', timezone: 'x');

    test('signed out only reaches login', () {
      const s = SessionState.signedOut();
      expect(guardRedirect(s, '/coach/today'), '/login');
      expect(guardRedirect(s, '/client/today'), '/login');
      expect(guardRedirect(s, '/login'), isNull);
    });
    test('booting holds on splash', () {
      const s = SessionState.booting();
      expect(guardRedirect(s, '/login'), '/splash');
      expect(guardRedirect(s, '/splash'), isNull);
    });
    test(
        'roles are fenced; impersonation (effective CLIENT) cannot reach /coach',
        () {
      expect(guardRedirect(const SessionState.signedIn(client), '/coach/today'),
          clientHome);
      expect(guardRedirect(const SessionState.signedIn(coach), '/client/today'),
          coachHome);
      expect(
          guardRedirect(
              const SessionState.signedIn(coach, returnTo: '/coach/clients/1'),
              '/client/today'),
          '/coach/clients/1');
      expect(guardRedirect(const SessionState.signedIn(coach), '/login'),
          coachHome);
      expect(guardRedirect(const SessionState.signedIn(client), '/splash'),
          clientHome);
    });
  });

  group('contrast (WCAG AA 4.5:1 for text)', () {
    test('light', () {
      const p = AppPalette.light;
      expect(contrast(p.text, p.bg), greaterThan(4.5));
      expect(contrast(p.text, p.surface), greaterThan(4.5));
      expect(contrast(p.muted, p.surface), greaterThan(4.5));
      expect(contrast(p.onAction, p.action), greaterThan(4.5));
      expect(contrast(p.good, p.surface), greaterThan(4.5));
      expect(contrast(p.bad, p.surface), greaterThan(4.5));
      expect(contrast(p.dueText, p.surface), greaterThan(4.5));
    });
    test('dark', () {
      const p = AppPalette.dark;
      expect(contrast(p.text, p.bg), greaterThan(4.5));
      expect(contrast(p.text, p.surface), greaterThan(4.5));
      expect(contrast(p.muted, p.surface), greaterThan(4.5));
      expect(contrast(p.onAction, p.action), greaterThan(4.5));
      expect(contrast(p.good, p.surface), greaterThan(4.5));
      expect(contrast(p.bad, p.surface), greaterThan(4.5));
      expect(contrast(p.dueText, p.surface), greaterThan(4.5));
    });
  });
}
