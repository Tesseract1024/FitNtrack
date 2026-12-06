import 'package:fit_n_track/core/api/api_exception.dart';
import 'package:fit_n_track/core/auth/token_models.dart';
import 'package:fit_n_track/core/auth/token_store.dart';
import 'package:fit_n_track/core/auth/token_vault.dart';
import 'package:fit_n_track/features/auth/auth_remote.dart';
import 'package:fit_n_track/features/auth/session_controller.dart';
import 'package:fit_n_track/features/auth/session_models.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

TokenPair pair(String n) => TokenPair(accessToken: 'a$n', refreshToken: 'r$n');

const coach = SessionUser(
    id: 'coach1',
    email: 'c@x.com',
    fullName: 'Coach Kay',
    role: 'ADMIN',
    timezone: 'Asia/Kolkata');
const hunar = SessionUser(
  id: 'cl1',
  email: 'h@x.com',
  fullName: 'Hunar Singh',
  role: 'CLIENT',
  timezone: 'Asia/Kolkata',
  impersonatedBy: ImpersonatorRef(id: 'coach1', fullName: 'Coach Kay'),
);

class FakeRemote implements AuthRemote {
  SessionUser loginUser = coach;
  SessionUser? meUser;
  ApiException? meError;
  ApiException? impersonateError;
  final List<TokenPair> logouts = [];
  int impersonations = 0;

  @override
  Future<LoginResult> login(String identifier, String password) async =>
      LoginResult(pair('main'), loginUser);
  @override
  Future<SessionUser> me() async {
    if (meError != null) throw meError!;
    return meUser!;
  }

  @override
  Future<void> logoutWith(TokenPair tokens) async => logouts.add(tokens);
  @override
  Future<LoginResult> impersonate(String clientId) async {
    if (impersonateError != null) throw impersonateError!;
    impersonations++;
    return LoginResult(pair('imp'), hunar);
  }
}

void main() {
  late MemoryTokenStore store;
  late FakeRemote remote;
  late DateTime now;
  late ProviderContainer container;

  SessionController ctl() => container.read(sessionProvider.notifier);
  SessionState st() => container.read(sessionProvider);
  TokenVault vault() => container.read(vaultProvider);

  ProviderContainer make() => ProviderContainer(overrides: [
        tokenStoreProvider.overrideWithValue(store),
        authRemoteProvider.overrideWithValue(remote),
        clockProvider.overrideWithValue(() => now),
      ]);

  setUp(() {
    store = MemoryTokenStore();
    remote = FakeRemote();
    now = DateTime(2026, 11, 20, 9);
    container = make();
    addTearDown(() => container.dispose());
  });

  Future<void> signInCoach() async {
    await ctl().login('coach', 'Passw0rd');
    expect(st().user?.isAdmin, isTrue);
  }

  Future<void> flush() => Future<void>.delayed(Duration.zero);

  test('login stores the pair and signs in', () async {
    await signInCoach();
    expect(st().phase, SessionPhase.signedIn);
    expect(vault().get(Slot.main)?.refreshToken, 'rmain');
    expect(vault().get(Slot.imp), isNull);
  });

  test('enter client view: real impersonation session, coach tokens untouched',
      () async {
    await signInCoach();
    await ctl().enterClientView(
        clientId: 'cl1',
        clientName: 'Hunar Singh',
        returnLocation: '/coach/clients/cl1');

    expect(remote.impersonations, 1);
    expect(st().isImpersonating, isTrue);
    expect(st().user?.id, 'cl1');
    expect(st().user?.isClient, isTrue);
    expect(st().coach?.id, 'coach1');
    expect(vault().activeSlot, Slot.imp);
    expect(vault().active?.refreshToken, 'rimp');
    expect(vault().get(Slot.main)?.refreshToken, 'rmain'); // untouched
  });

  test(
      'exit: back to coach, previous screen restored, only the client session is revoked',
      () async {
    await signInCoach();
    await ctl().enterClientView(
        clientId: 'cl1',
        clientName: 'Hunar Singh',
        returnLocation: '/coach/clients/cl1');
    await ctl().exitClientView();
    await flush();

    expect(st().isImpersonating, isFalse);
    expect(st().user?.id, 'coach1');
    expect(st().returnTo, '/coach/clients/cl1');
    expect(vault().get(Slot.imp), isNull);
    expect(vault().activeSlot, Slot.main);
    expect(vault().get(Slot.main)?.refreshToken, 'rmain');
    expect(remote.logouts.map((t) => t.refreshToken),
        ['rimp']); // never the coach's token
  });

  test('a failed switch leaves the coach where they were', () async {
    await signInCoach();
    remote.impersonateError = const ApiException(
        message: 'Only active clients can be viewed.', statusCode: 400);
    await expectLater(
      ctl().enterClientView(
          clientId: 'x', clientName: 'X', returnLocation: '/coach/today'),
      throwsA(isA<ApiException>()),
    );
    expect(st().isImpersonating, isFalse);
    expect(vault().get(Slot.imp), isNull);
  });

  test('a client can never start impersonating', () async {
    remote.loginUser = hunar;
    await ctl().login('h', 'Passw0rd');
    await ctl()
        .enterClientView(clientId: 'z', clientName: 'Z', returnLocation: '/');
    expect(remote.impersonations, 0);
    expect(st().isImpersonating, isFalse);
  });

  test(
      'client-view refresh failure returns the coach to their own account (not signed out)',
      () async {
    await signInCoach();
    await ctl().enterClientView(
        clientId: 'cl1',
        clientName: 'Hunar Singh',
        returnLocation: '/coach/today');
    await vault().clear(Slot.imp); // what the refresher does before reporting
    await ctl().handleRefreshFailed(Slot.imp);

    expect(st().phase, SessionPhase.signedIn);
    expect(st().user?.id, 'coach1');
    expect(st().notice, isNotNull);
    expect(vault().get(Slot.main), isNotNull);
  });

  test('coach refresh failure signs out cleanly and wipes everything',
      () async {
    await signInCoach();
    await vault().clear(Slot.main);
    await ctl().handleRefreshFailed(Slot.main);
    expect(st().phase, SessionPhase.signedOut);
    expect(st().notice, contains('sign in again'));
    expect(vault().active, isNull);
  });

  test('1 hour cap: an expired client view ends and the coach is restored',
      () async {
    await signInCoach();
    await ctl().enterClientView(
        clientId: 'cl1',
        clientName: 'Hunar Singh',
        returnLocation: '/coach/today');
    now = now.add(const Duration(minutes: 59));
    await ctl().checkImpersonationExpiry();
    expect(st().isImpersonating, isTrue);

    now = now.add(const Duration(minutes: 2));
    await ctl().checkImpersonationExpiry();
    expect(st().isImpersonating, isFalse);
    expect(st().user?.id, 'coach1');
    expect(st().notice, contains('1 hour'));
  });

  test('cold start with a stale client view drops it and lands on the coach',
      () async {
    await signInCoach();
    await ctl().enterClientView(
        clientId: 'cl1',
        clientName: 'Hunar Singh',
        returnLocation: '/coach/today');

    // App is killed; two hours pass; app restarts.
    now = now.add(const Duration(hours: 2));
    remote.meUser = coach;
    container.dispose();
    container = make();
    await ctl().bootstrap();

    expect(st().phase, SessionPhase.signedIn);
    expect(st().isImpersonating, isFalse);
    expect(st().user?.id, 'coach1');
    expect(vault().get(Slot.imp), isNull);
  });

  test('cold start inside the hour restores the client view', () async {
    await signInCoach();
    await ctl().enterClientView(
        clientId: 'cl1',
        clientName: 'Hunar Singh',
        returnLocation: '/coach/today');
    now = now.add(const Duration(minutes: 10));
    remote.meUser = hunar;
    container.dispose();
    container = make();
    await ctl().bootstrap();

    expect(st().isImpersonating, isTrue);
    expect(st().user?.id, 'cl1');
    expect(st().coach?.id, 'coach1');
  });

  test(
      'cold start where the client session was rejected (401) never traps the coach',
      () async {
    await signInCoach();
    await ctl().enterClientView(
        clientId: 'cl1',
        clientName: 'Hunar Singh',
        returnLocation: '/coach/today');
    remote.meError = const ApiException(message: 'no', statusCode: 401);
    container.dispose();
    container = make();
    await ctl().bootstrap();
    // main verification also gets 401 in this fake, so the coach is signed out cleanly
    expect(st().isImpersonating, isFalse);
    expect(vault().get(Slot.imp), isNull);
  });

  test('offline cold start trusts the cached user instead of signing out',
      () async {
    await signInCoach();
    remote.meError = const ApiException(message: 'offline'); // statusCode null
    container.dispose();
    container = make();
    await ctl().bootstrap();
    expect(st().phase, SessionPhase.signedIn);
    expect(st().user?.id, 'coach1');
  });

  test(
      'sign out while impersonating revokes both sessions explicitly, never "everywhere"',
      () async {
    await signInCoach();
    await ctl().enterClientView(
        clientId: 'cl1',
        clientName: 'Hunar Singh',
        returnLocation: '/coach/today');
    await ctl().signOut();
    await flush();

    expect(st().phase, SessionPhase.signedOut);
    expect(vault().active, isNull);
    expect(
        remote.logouts.map((t) => t.refreshToken).toSet(), {'rimp', 'rmain'});
  });

  test(
      'refreshUser picks up a new username and the cleared default-password flag',
      () async {
    remote.loginUser = const SessionUser(
      id: 'cl9',
      email: 'a@x.com',
      fullName: 'Anil',
      role: 'CLIENT',
      timezone: 'Asia/Kolkata',
      username: 'anil',
      usingDefaultPassword: true,
    );
    await ctl().login('anil', 'anil#713');
    expect(st().user?.usingDefaultPassword, isTrue);

    remote.meUser = const SessionUser(
      id: 'cl9',
      email: 'a@x.com',
      fullName: 'Anil',
      role: 'CLIENT',
      timezone: 'Asia/Kolkata',
      username: '9876543210',
      usernameType: 'PHONE',
      usingDefaultPassword: false,
    );
    await ctl().refreshUser();
    expect(st().user?.username, '9876543210');
    expect(st().user?.usernameType, 'PHONE');
    expect(st().user?.usingDefaultPassword, isFalse);
    expect(st().phase, SessionPhase.signedIn);
  });

  test(
      'accountDeleted clears every token and signs out with a message, without calling logout',
      () async {
    await ctl().login('anil', 'pw');
    await ctl().accountDeleted();
    await flush();

    expect(st().phase, SessionPhase.signedOut);
    expect(st().notice, 'Your account has been deleted.');
    expect(vault().active, isNull);
    expect(remote.logouts, isEmpty);
  });
}
