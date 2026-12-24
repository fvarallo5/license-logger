import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:license_logger/models/lesson.dart';
import 'package:license_logger/screens/notice_page.dart';
import 'package:license_logger/screens/notification_settings_screen.dart';
import 'package:license_logger/services/auth_gateway.dart';
import 'package:license_logger/services/family_api.dart';
import 'package:license_logger/services/push.dart';
import 'package:license_logger/state/app_state.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'auth_linking_test.dart' show FakeAuth, loadForWidget;
import 'helpers.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });
  test('a notice keeps the drive or invite id', () {
    final drive = PhoneNotice.fromData({
      'kind': 'drive_pending',
      'drive_id': 'drive-1',
      'student_id': 'student-1',
      'invite_id': '',
      'route': 'drive',
    });
    final invite = PhoneNotice.fromData({
      'kind': 'family_invite',
      'invite_id': 'invite-1',
      'route': 'invite',
    });
    expect(drive?.driveId, 'drive-1');
    expect(drive?.isInvite, isFalse);
    expect(invite?.inviteId, 'invite-1');
    expect(invite?.isInvite, isTrue);
    expect(PhoneNotice.fromData({'kind': 'other'}), isNull);
  });

  test('sign-in registers the token and sign-out removes it', () async {
    final devices = FakeDevices(deviceToken: 'tok-12345678');
    final api = FakeTokens();
    final session = PushSession(
      devices: devices,
      tokens: api,
      asked: MemoryAsk(),
    );
    await session.onHome();
    expect(api.registered, [('ios', 'tok-12345678')]);
    await session.onSignedOut();
    expect(api.removed, [('ios', 'tok-12345678')]);
  });

  test('a denied permission does not register a token', () async {
    final api = FakeTokens();
    final asked = MemoryAsk();
    final session = PushSession(
      devices: FakeDevices(allow: false),
      tokens: api,
      asked: asked,
    );
    await session.onHome();
    expect(api.registered, isEmpty);
    expect(asked.asked, isTrue);
  });

  test('without Firebase the permission is left for later', () async {
    final asked = MemoryAsk();
    final session = PushSession(
      devices: FakeDevices(configured: false),
      tokens: FakeTokens(),
      asked: asked,
    );
    await session.onHome();
    expect(asked.asked, isFalse);
  });

  test('a cold start hands the tap to the listener', () async {
    final devices = FakeDevices()
      ..initial = const PhoneNotice(kind: 'drive_signed', driveId: 'drive-9');
    final session = PushSession(
      devices: devices,
      tokens: FakeTokens(),
      asked: MemoryAsk(),
    );
    final opened = <PhoneNotice>[];
    session.listen(opened.add);
    await session.start();
    expect(opened.single.kind, 'drive_signed');
    expect(opened.single.driveId, 'drive-9');
  });

  testWidgets('tapping a notice opens the right screen', (tester) async {
    final state = await _noticeState(
      family: _NoticeFamily([
        [_drive('drive-1', 'Parallel parking')],
      ]),
      lessons: [
        Lesson(
          id: 'drive-2',
          start: DateTime(2026, 4, 2, 16),
          end: DateTime(2026, 4, 2, 17),
          durationSeconds: 3600,
          miles: 12,
          serverStatus: 'signed',
          signerName: 'Pat',
          signoffMethod: 'family_account',
        ),
        Lesson(
          id: 'drive-3',
          start: DateTime(2026, 4, 3, 16),
          end: DateTime(2026, 4, 3, 17),
          durationSeconds: 3600,
          miles: 8,
          serverStatus: 'rejected',
        ),
      ],
    );
    addTearDown(state.dispose);
    await _pumpNotices(tester, state);

    await tester.tap(find.text('pending'));
    await tester.pumpAndSettle();
    expect(find.byKey(const ValueKey('sign-drive-drive-1')), findsOneWidget);
    expect(find.text('Parallel parking'), findsOneWidget);
    expect(find.text('Sign'), findsWidgets);
    expect(find.text('Sign Drives'), findsOneWidget);
    expect(find.text('drive-1'), findsNothing);
    await tester.pageBack();
    await tester.pumpAndSettle();

    await tester.tap(find.text('signed'));
    await tester.pumpAndSettle();
    expect(find.text('End of Drive'), findsOneWidget);
    expect(find.text('Signed by Pat · family account'), findsOneWidget);
    expect(find.text('drive-2'), findsNothing);
    expect(find.text('Sent back'), findsNothing);
    await tester.pageBack();
    await tester.pumpAndSettle();

    await tester.tap(find.text('rejected'));
    await tester.pumpAndSettle();
    expect(find.text('End of Drive'), findsOneWidget);
    expect(find.text('Sent back'), findsOneWidget);
    expect(find.text('drive-3'), findsNothing);
    expect(find.text('Signed by Pat · family account'), findsNothing);
    await tester.pageBack();
    await tester.pumpAndSettle();

    await tester.tap(find.text('invite'));
    await tester.pumpAndSettle();
    expect(find.text('Family Invite'), findsOneWidget);
    expect(find.text('Family code'), findsOneWidget);
    expect(find.text('Link family'), findsOneWidget);
    expect(find.text('School code'), findsNothing);
    expect(find.text('invite-1'), findsNothing);
  });

  testWidgets('a pending drive on a later page still opens', (tester) async {
    final state = await _noticeState(
      family: _NoticeFamily([
        [_drive('drive-other', 'Lane changes')],
        [_drive('drive-later', 'Highway merge')],
      ]),
    );
    addTearDown(state.dispose);
    await _pumpNotices(tester, state, pendingDriveId: 'drive-later');

    await tester.tap(find.text('pending'));
    await tester.pumpAndSettle();
    expect(
      find.byKey(const ValueKey('sign-drive-drive-later')),
      findsOneWidget,
    );
    expect(find.text('Highway merge'), findsOneWidget);
    expect(find.text('drive-later'), findsNothing);
  });

  testWidgets('turning a type off saves it', (tester) async {
    final api = MemoryNotificationPrefs();
    await tester.pumpWidget(
      MaterialApp(home: NotificationSettingsScreen(api: api, signedIn: true)),
    );
    await tester.pump();
    await tester.pump();
    expect(api.current.drivePending, isTrue);
    await tester.tap(find.byKey(const Key('pref-drive-pending')));
    await tester.pump();
    expect(api.current.drivePending, isFalse);
    expect(api.current.driveResult, isTrue);
    await tester.tap(find.byKey(const Key('pref-drive-result')));
    await tester.pump();
    expect(api.current.driveResult, isFalse);
    await tester.tap(find.byKey(const Key('pref-family-invite')));
    await tester.pump();
    expect(api.current.familyInvite, isFalse);
  });
}

Future<AppState> _noticeState({
  required FamilyApi family,
  List<Lesson> lessons = const [],
}) async {
  final auth = FakeAuth()
    ..user = const AuthUser(id: 'pat', email: 'pat@family.example')
    ..students = const [
      PhoneStudent(
        id: 'quinn',
        firstName: 'Quinn',
        lastName: 'Adler',
        relation: 'parent',
        canSign: true,
        schoolId: 'school-1',
        schoolName: 'Green Light Driving',
      ),
    ];
  final state = AppState(
    store: MemoryStore(lessons: lessons),
    gps: FakeTripTracker(),
    auth: auth,
    family: family,
  );
  await loadForWidget(state);
  return state;
}

Future<void> _pumpNotices(
  WidgetTester tester,
  AppState state, {
  String pendingDriveId = 'drive-1',
}) async {
  await tester.pumpWidget(
    ChangeNotifierProvider<AppState>.value(
      value: state,
      child: MaterialApp(
        home: Builder(
          builder: (context) => Column(
            children: [
              TextButton(
                onPressed: () => openNotice(
                  context,
                  PhoneNotice(
                    kind: 'drive_pending',
                    driveId: pendingDriveId,
                    studentId: 'quinn',
                  ),
                ),
                child: const Text('pending'),
              ),
              TextButton(
                onPressed: () => openNotice(
                  context,
                  const PhoneNotice(kind: 'drive_signed', driveId: 'drive-2'),
                ),
                child: const Text('signed'),
              ),
              TextButton(
                onPressed: () => openNotice(
                  context,
                  const PhoneNotice(kind: 'drive_rejected', driveId: 'drive-3'),
                ),
                child: const Text('rejected'),
              ),
              TextButton(
                onPressed: () => openNotice(
                  context,
                  const PhoneNotice(
                    kind: 'family_invite',
                    inviteId: 'invite-1',
                  ),
                ),
                child: const Text('invite'),
              ),
            ],
          ),
        ),
      ),
    ),
  );
}

FamilyDrive _drive(String id, String skill) {
  return FamilyDrive(
    id: id,
    startedAt: DateTime.utc(2026, 11, 2, 21),
    durationMinutes: 60,
    nightMinutes: 0,
    miles: 18,
    skills: [skill],
  );
}

class _NoticeFamily implements FamilyApi {
  _NoticeFamily(this.pages);

  final List<List<FamilyDrive>> pages;

  @override
  Future<FamilyDetail> detail(String studentId) async => const FamilyDetail(
    schoolName: 'Green Light Driving',
    timeZone: 'America/Chicago',
  );

  @override
  Future<FamilyProgress> progress(String studentId) async =>
      const FamilyProgress(
        ruleLabel: null,
        allMet: true,
        stillNeeded: [],
        sections: [],
      );

  @override
  Future<FamilyDrivePage> pendingDrives(
    String studentId, {
    FamilyDriveCursor? before,
    int limit = 50,
  }) async {
    if (before == null) {
      return FamilyDrivePage(rows: pages.first, hasMore: pages.length > 1);
    }
    return FamilyDrivePage(
      rows: pages.length > 1 ? pages[1] : const [],
      hasMore: false,
    );
  }

  @override
  Future<void> signDrive(String driveId) async {}

  @override
  Future<void> rejectDrive(String driveId, String reason) async {}

  @override
  Future<List<SkillSeen>> skills(String studentId) async => const [];

  @override
  Future<List<UpcomingLesson>> upcomingLessons(String studentId) async =>
      const [];

  @override
  Future<void> requestLesson(LessonRequest request) async {}

  @override
  Future<FamilyInvite> createInvite(String studentId, String email) async =>
      const FamilyInvite(code: 'LL-TEST');

  @override
  Future<List<FamilyInvoice>> invoices(String studentId) async => const [];

  @override
  Future<FamilyExport> exportReport(
    String studentId,
    FamilyExportKind kind,
  ) async => const FamilyExport(ok: true);
}

class FakeDevices implements DevicePush {
  FakeDevices({
    this.allow = true,
    this.configured = true,
    this.deviceToken = 'tok-12345678',
  });

  final bool allow;
  @override
  final bool configured;
  final String? deviceToken;
  PhoneNotice? initial;
  final _opened = StreamController<PhoneNotice>.broadcast();

  @override
  String get platform => 'ios';

  @override
  Future<bool> requestPermission() async => allow;

  @override
  Future<bool> allowed() async => allow;

  @override
  Future<String?> token() async => deviceToken;

  @override
  Stream<PhoneNotice> get opened => _opened.stream;

  @override
  Future<PhoneNotice?> initialNotice() async => initial;
}

class FakeTokens implements DeviceTokenApi {
  final registered = <(String, String)>[];
  final removed = <(String, String)>[];

  @override
  Future<void> register(String platform, String token) async {
    registered.add((platform, token));
  }

  @override
  Future<void> unregister(String platform, String token) async {
    removed.add((platform, token));
  }
}

class MemoryAsk implements PushAskMemory {
  bool asked = false;

  @override
  Future<bool> wasAsked() async => asked;

  @override
  Future<void> markAsked() async {
    asked = true;
  }
}
