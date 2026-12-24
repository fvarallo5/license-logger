import 'dart:async';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:license_logger/data/log_layouts.dart';
import 'package:license_logger/data/state_rules.dart';
import 'package:license_logger/main.dart';
import 'package:license_logger/models/lesson.dart';
import 'package:license_logger/screens/hours_screen.dart';
import 'package:license_logger/screens/settings_sheet.dart';
import 'package:license_logger/services/auth_gateway.dart';
import 'package:license_logger/services/supabase_auth.dart';
import 'package:license_logger/services/drive_id.dart';
import 'package:license_logger/state/app_state.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'helpers.dart';

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  test('Android Apple waits until a session exists', () async {
    final opened = waitForAppleSession(
      opened: true,
      sessionReady: false,
      sessionArrived: Stream.fromIterable([false, true]),
    );
    await opened;
    await waitForAppleSession(
      opened: true,
      sessionReady: true,
      sessionArrived: const Stream.empty(),
    );
    await expectLater(
      waitForAppleSession(
        opened: false,
        sessionReady: false,
        sessionArrived: const Stream.empty(),
      ),
      throwsA(
        isA<Exception>().having(
          (error) => error.toString(),
          'message',
          contains('could not open'),
        ),
      ),
    );
  });

  test('Android Sign in with Apple returns to the app scheme', () {
    expect(appleSignInUsesAppRedirect(android: true), isTrue);
    expect(appleSignInUsesAppRedirect(android: false), isFalse);
    expect(
      appleAndroidRedirect,
      'com.ultraforge.licenselogger://login-callback',
    );
    expect(appleAndroidRedirect.contains('/auth/v1/callback'), isFalse);
  });

  test('password and school code rules', () {
    expect(passwordIssue('short1'), 'Use at least 10 characters.');
    expect(passwordIssue('longpassword'), 'Use a letter and a number.');
    expect(passwordIssue('LicenseLog1'), isNull);
    expect(schoolCodeIssue('riley'), 'Enter the 6-character school code.');
    expect(schoolCodeIssue('riley-4'), isNull);
    expect(normalizeSchoolCode('riley-4'), 'RILEY4');
  });

  testWidgets('email, Apple, and Google each call sign-in', (tester) async {
    final auth = FakeAuth();
    final state = AppState(
      store: MemoryStore(settings: sampleStudent()),
      gps: FakeTripTracker(),
      auth: auth,
    );
    await loadForWidget(state);
    await tester.pumpWidget(LicenseLoggerApp(state: state));
    expect(find.text('Sign in with Apple'), findsOneWidget);
    expect(find.text('Sign in with Google'), findsOneWidget);

    await tester.enterText(
      find.widgetWithText(TextField, 'Email'),
      'ava@example.com',
    );
    await tester.enterText(
      find.widgetWithText(TextField, 'Password'),
      'LicenseLog1',
    );
    await tester.tap(find.widgetWithText(FilledButton, 'Sign in'));
    await tester.pump();
    await tester.tap(find.text('Sign in with Apple'));
    await tester.pump();
    await tester.tap(find.text('Sign in with Google'));
    await tester.pump();

    expect(auth.calls, ['email', 'apple', 'google']);
    expect(find.text('Sign in with Apple'), findsOneWidget);
    state.dispose();
  });

  testWidgets(
    'Apple launch returns before a user exists, then the session leaves Sign in',
    (tester) async {
      final auth = FakeAuth()..appleLaunchesBeforeSession = true;
      final state = AppState(
        store: MemoryStore(settings: sampleStudent()),
        gps: FakeTripTracker(),
        auth: auth,
      );
      await loadForWidget(state);
      await tester.pumpWidget(LicenseLoggerApp(state: state));
      expect(find.text('Sign in with Apple'), findsOneWidget);

      await tester.tap(find.text('Sign in with Apple'));
      await tester.pump();
      expect(auth.user, isNull);
      expect(find.text('Sign in with Apple'), findsOneWidget);

      auth.students = [
        const PhoneStudent(
          id: 'student-1',
          firstName: 'Ava',
          lastName: 'Lopez',
          relation: 'self',
          canSign: false,
          schoolId: 'school-1',
          schoolName: 'Green Light',
        ),
      ];
      auth.arrive(const AuthUser(id: 'user-1', email: 'ava@example.com'));
      await tester.pump();
      await tester.pump();
      expect(find.text('Sign in with Apple'), findsNothing);
      expect(find.text('Home'), findsOneWidget);
      state.dispose();
    },
  );

  testWidgets(
    'starting independent leaves the link screen and keeps the student',
    (tester) async {
      final auth = FakeAuth()..user = const AuthUser(id: 'user-1');
      final state = AppState(
        store: MemoryStore(settings: const AppSettings(autoDetect: false)),
        gps: FakeTripTracker(),
        auth: auth,
      );
      await loadForWidget(state);
      await tester.pumpWidget(LicenseLoggerApp(state: state));
      expect(find.text('Start on your own'), findsOneWidget);
      await tester.enterText(
        find.widgetWithText(TextField, 'First name'),
        'Ava',
      );
      await tester.enterText(
        find.widgetWithText(TextField, 'Last name'),
        'Lopez',
      );
      await tester.tap(find.text('Start on your own'));
      await tester.pumpAndSettle();
      expect(find.text('Who is driving?'), findsOneWidget);
      expect(auth.students.single.id, 'student-1');
      expect(auth.students.single.isSelf, isTrue);
      state.dispose();
    },
  );

  testWidgets('linking later asks to bring the drive history', (tester) async {
    final auth = FakeAuth()
      ..user = const AuthUser(id: 'user-1')
      ..students = [
        const PhoneStudent(
          id: 'student-1',
          firstName: 'Ava',
          lastName: 'Lopez',
          relation: 'self',
          canSign: false,
        ),
      ]
      ..claimResult = {
        'status': 'has_independent_profile',
        'student_id': 'student-1',
        'school_name': 'Green Light',
      };
    final state = AppState(
      store: MemoryStore(settings: sampleStudent()),
      gps: FakeTripTracker(),
      auth: auth,
    );
    await loadForWidget(state);
    await tester.pumpWidget(LicenseLoggerApp(state: state));
    await tester.tap(find.text('Me'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Join a school'));
    await tester.pumpAndSettle();
    await tester.enterText(
      find.widgetWithText(TextField, 'School code'),
      'riley-4',
    );
    await tester.tap(find.text('Join school'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Green Light'), findsOneWidget);
    await tester.tap(find.text('Bring my drives'));
    await tester.pumpAndSettle();
    expect(auth.joinedCode, 'RILEY4');
    expect(auth.students.single.schoolName, 'Green Light');
    state.dispose();
  });

  testWidgets(
    'Delete account calls the deletion path and clears phone drives',
    (tester) async {
      final lesson = Lesson(
        id: newDriveId(),
        start: DateTime.utc(2026, 6, 1, 15),
        end: DateTime.utc(2026, 6, 1, 16),
        durationSeconds: 3600,
        miles: 4,
        status: LessonStatus.done,
      );
      final auth = FakeAuth()
        ..user = const AuthUser(id: 'user-1')
        ..students = [
          const PhoneStudent(
            id: 'student-1',
            firstName: 'Ava',
            lastName: 'Lopez',
            relation: 'self',
            canSign: false,
            schoolId: 'school-1',
            schoolName: 'Green Light',
          ),
        ];
      final state = AppState(
        store: MemoryStore(settings: sampleStudent(), lessons: [lesson]),
        gps: FakeTripTracker(),
        auth: auth,
      );
      await loadForWidget(state);
      await tester.pumpWidget(LicenseLoggerApp(state: state));
      await tester.tap(find.text('Me'));
      await tester.pumpAndSettle();
      await tester.scrollUntilVisible(find.text('Delete account'), 200);
      await tester.drag(find.byType(ListView), const Offset(0, -160));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Delete account'));
      await tester.pumpAndSettle();
      expect(find.textContaining('The school keeps Ava'), findsOneWidget);
      await tester.tap(find.widgetWithText(FilledButton, 'Delete account'));
      await tester.pumpAndSettle();
      await tester.tap(
        find.widgetWithText(FilledButton, 'Delete account').last,
      );
      await tester.pumpAndSettle();
      expect(auth.deletes, 1);
      expect(state.lessons, isEmpty);
      expect(find.text('Sign in'), findsWidgets);
      state.dispose();
    },
  );

  testWidgets('the instructor toggle is gone and hours stay permit hours', (
    tester,
  ) async {
    final state = AppState(
      store: MemoryStore(
        settings: sampleStudent().copyWith(seat: LessonSeat.instructor),
      ),
      gps: FakeTripTracker(),
    );
    await loadForWidget(state);
    await tester.pumpWidget(LicenseLoggerApp(state: state));
    await tester.tap(find.byTooltip('Settings'));
    await tester.pumpAndSettle();
    expect(
      find.descendant(
        of: find.byType(SettingsSheet),
        matching: find.text('Instructor'),
      ),
      findsNothing,
    );
    expect(
      find.descendant(
        of: find.byType(SettingsSheet),
        matching: find.text('Permit driver'),
      ),
      findsNothing,
    );
    await tester.pumpWidget(
      ChangeNotifierProvider<AppState>.value(
        value: state,
        child: const MaterialApp(home: HoursScreen()),
      ),
    );
    expect(find.text('Permit hours'), findsOneWidget);
    expect(find.text('Taught hours'), findsNothing);
    state.dispose();
  });
}

/// Widget tests run in fake time. Reading the asset bundle there never
/// finishes, so the rules and layouts are loaded from disk first.
Future<void> loadForWidget(AppState state) async {
  state.rules = StateRulesRepo.fromJsonString(
    File('assets/data/state_rules.json').readAsStringSync(),
  );
  state.layouts = Layouts.fromJsonString(
    File('assets/data/log_layouts.json').readAsStringSync(),
  );
  await state.load();
}

class FakeAuth implements AuthGateway {
  AuthUser? user;
  final List<String> calls = [];
  List<PhoneStudent> students = [];
  Map<String, dynamic> claimResult = const {'status': 'invalid'};
  String? joinedCode;
  int deletes = 0;
  bool appleLaunchesBeforeSession = false;
  final _sessions = StreamController<AuthUser?>.broadcast();

  @override
  bool get cloudOn => true;

  @override
  AuthUser? get currentUser => user;

  @override
  Stream<AuthUser?> get sessionChanges => _sessions.stream;

  /// The browser has come back and a session now exists.
  void arrive(AuthUser next) {
    user = next;
    _sessions.add(next);
  }

  @override
  Future<String?> signInWithPassword(String email, String password) async {
    calls.add('email');
    return 'Signed-in check only';
  }

  @override
  Future<String?> signUpWithPassword(String email, String password) async =>
      null;

  @override
  Future<String?> signInWithApple() async {
    calls.add('apple');
    if (appleLaunchesBeforeSession) return null;
    return 'Apple check only';
  }

  @override
  Future<String?> signInWithGoogle() async {
    calls.add('google');
    return 'Google check only';
  }

  @override
  Future<void> signOut() async {
    user = null;
  }

  @override
  Future<String?> accountType() async {
    if (students.isEmpty) return 'new';
    if (students.any((student) => !student.isSelf)) return 'family';
    return 'student';
  }

  @override
  Future<List<PhoneStudent>> myStudents() async => List.of(students);

  @override
  Future<Map<String, dynamic>> claimStudent(String code) async => claimResult;

  @override
  Future<Map<String, dynamic>> createIndependent({
    required String firstName,
    required String lastName,
    required String stateCode,
    DateTime? birthday,
  }) async {
    students = [
      PhoneStudent(
        id: 'student-1',
        firstName: firstName,
        lastName: lastName,
        relation: 'self',
        canSign: false,
        stateCode: stateCode,
      ),
    ];
    return const {'status': 'ok', 'student_id': 'student-1'};
  }

  @override
  Future<Map<String, dynamic>> joinSchool(String studentId, String code) async {
    joinedCode = code;
    students = [
      for (final student in students)
        if (student.id == studentId)
          PhoneStudent(
            id: student.id,
            firstName: student.firstName,
            lastName: student.lastName,
            relation: student.relation,
            canSign: student.canSign,
            schoolId: 'school-1',
            schoolName: 'Green Light',
            stateCode: student.stateCode,
          )
        else
          student,
    ];
    return {'status': 'ok', 'student_id': studentId};
  }

  @override
  Future<Map<String, dynamic>> redeemFamily(String code) async => const {
    'status': 'ok',
  };

  @override
  Future<List<SupervisorPerson>> mySupervisors(String studentId) async =>
      const [];

  @override
  Future<String?> saveSupervisor({
    required String studentId,
    String? id,
    required String name,
    required String relationship,
    required bool meetsRequirements,
  }) async => null;

  @override
  Future<String?> deactivateSupervisor(String id) async => null;

  @override
  Future<DeletionPreview> requestDeletion() async => const DeletionPreview(
    status: 'ok',
    kept: ['The school keeps Ava Lopez on its roster.'],
    deleted: ['The sign-in.'],
  );

  @override
  Future<String?> deleteAccount() async {
    deletes += 1;
    user = null;
    students = [];
    return null;
  }
}
