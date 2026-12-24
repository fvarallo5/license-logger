import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:license_logger/main.dart';
import 'package:license_logger/models/lesson.dart';
import 'package:license_logger/screens/family/family_shell.dart';
import 'package:license_logger/services/auth_gateway.dart';
import 'package:license_logger/services/family_api.dart';
import 'package:license_logger/state/app_state.dart';
import 'package:license_logger/theme/app_theme.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'auth_linking_test.dart' show FakeAuth, loadForWidget;
import 'helpers.dart';

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  test('hours, cents, and school time match the family page', () {
    expect(hoursText(60), '1');
    expect(hoursText(90), '1.5');
    expect(hoursText(720), '12');
    expect(formatCents(20000), r'$200.00');
    expect(formatCents(45000), r'$450.00');
    expect(formatCents(-50), r'-$0.50');
    expect(rejectReasonIssue('no'), isNotNull);
    expect(rejectReasonIssue('Wrong day'), isNull);
    expect(inviteEmailIssue(''), isNull);
    expect(inviteEmailIssue('not-an-email'), isNotNull);
    expect(
      wallToUtc(
        year: 2026,
        month: 6,
        day: 1,
        hour: 15,
        minute: 0,
        zone: 'America/Chicago',
      ),
      DateTime.utc(2026, 6, 1, 20),
    );
    final progress = parseProgress({
      'rule': {'label': 'Texas'},
      'all_met': false,
      'still_needed': ['10 night hours'],
      'requirements': [
        {
          'label': 'Total',
          'credited_minutes': 720,
          'required_minutes': 3000,
          'pending_minutes': 60,
        },
      ],
      'stages': [
        {
          'label': 'Night',
          'requirements': [
            {
              'label': 'Night',
              'credited_minutes': 120,
              'required_minutes': 600,
            },
          ],
        },
      ],
    });
    expect(progress.ruleLabel, 'Texas');
    expect(progress.stillNeeded, ['10 night hours']);
    expect(progress.waitingOnSignature, isTrue);
    expect(progress.sections, hasLength(2));
    expect(
      owedCents([
        const FamilyInvoice(
          id: 'a',
          txnDate: '2026-09-01',
          status: 'partially_paid',
          totalCents: 45000,
          balanceCents: 20000,
        ),
        const FamilyInvoice(
          id: 'b',
          txnDate: '2026-09-02',
          status: 'void',
          totalCents: 100,
          balanceCents: 100,
        ),
      ]),
      20000,
    );
  });

  testWidgets('a parent sees family home instead of the recorder', (
    tester,
  ) async {
    final family = _sampleFamily();
    final state = await _parentState(family);
    await tester.pumpWidget(LicenseLoggerApp(state: state));
    await tester.pumpAndSettle();
    expect(find.text('Hours'), findsOneWidget);
    expect(find.text('Sign Drives'), findsOneWidget);
    expect(find.text('Quinn Adler'), findsOneWidget);
    expect(find.text('12 of 50 hours'), findsOneWidget);
    expect(find.text('Start drive'), findsNothing);
    expect(find.text('Birthday'), findsNothing);
    state.dispose();
  });

  testWidgets('approve, reject, and invite use the family calls', (
    tester,
  ) async {
    final family = _sampleFamily();
    final state = await _parentState(family);
    await tester.pumpWidget(LicenseLoggerApp(state: state));
    await tester.pumpAndSettle();

    await tester.tap(find.text('Sign Drives'));
    await tester.pumpAndSettle();
    expect(find.textContaining('3:00 PM'), findsOneWidget);
    expect(find.text('Parallel parking'), findsOneWidget);
    expect(find.textContaining('18.0 mi'), findsOneWidget);

    await tester.tap(find.text('Sign'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Sign drive'));
    await tester.pumpAndSettle();
    expect(family.signed, ['drive-1']);
    expect(find.text('Practice drive signed.'), findsOneWidget);
    expect(find.text('Nothing to Sign'), findsOneWidget);

    state.dispose();
  });

  testWidgets('reject sends the drive back with a reason', (tester) async {
    final family = _sampleFamily();
    final state = await _parentState(family);
    await tester.pumpWidget(LicenseLoggerApp(state: state));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Sign Drives'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Reject'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'no');
    await tester.tap(find.text('Reject drive'));
    await tester.pumpAndSettle();
    expect(family.rejected, isEmpty);
    expect(
      find.text('Enter a reason of at least 3 characters.'),
      findsOneWidget,
    );

    await tester.tap(find.text('Reject'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'Wrong day');
    await tester.tap(find.text('Reject drive'));
    await tester.pumpAndSettle();
    expect(family.rejected, [('drive-1', 'Wrong day')]);
    expect(find.textContaining('sent back to Quinn'), findsOneWidget);
    state.dispose();
  });

  testWidgets('an offline sign leaves Sign enabled and shows the message', (
    tester,
  ) async {
    final family = _sampleFamily()..signError = Exception('offline');
    final state = await _parentState(family);
    await tester.pumpWidget(LicenseLoggerApp(state: state));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Sign Drives'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Sign'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Sign drive'));
    await tester.pumpAndSettle();
    expect(find.textContaining('offline'), findsOneWidget);
    expect(_enabled(tester, find.widgetWithText(FilledButton, 'Sign')), isTrue);
    expect(family.signed, isEmpty);
    state.dispose();
  });

  testWidgets('an offline reject leaves Reject enabled and shows the message', (
    tester,
  ) async {
    final family = _sampleFamily()..rejectError = Exception('offline');
    final state = await _parentState(family);
    await tester.pumpWidget(LicenseLoggerApp(state: state));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Sign Drives'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Reject'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'Wrong day');
    await tester.tap(find.text('Reject drive'));
    await tester.pumpAndSettle();
    expect(find.textContaining('offline'), findsOneWidget);
    expect(
      _enabled(tester, find.widgetWithText(OutlinedButton, 'Reject')),
      isTrue,
    );
    expect(family.rejected, isEmpty);
    state.dispose();
  });

  testWidgets('older drives recover when the next page fails offline', (
    tester,
  ) async {
    final family = _sampleFamily()
      ..moreDrives = true
      ..olderError = Exception('offline');
    final state = await _parentState(family);
    await tester.pumpWidget(LicenseLoggerApp(state: state));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Sign Drives'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Show older drives'));
    await tester.pumpAndSettle();
    expect(find.textContaining('offline'), findsOneWidget);
    expect(
      _enabled(
        tester,
        find.widgetWithText(OutlinedButton, 'Show older drives'),
      ),
      isTrue,
    );
    state.dispose();
  });

  testWidgets('an offline lesson request leaves Send request enabled', (
    tester,
  ) async {
    final family = _sampleFamily()..requestError = Exception('offline');
    final state = await _parentState(family);
    await tester.pumpWidget(LicenseLoggerApp(state: state));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Lessons'));
    await tester.pumpAndSettle();
    await _pickFutureLesson(tester);
    await tester.tap(find.text('Send request'));
    await tester.pumpAndSettle();
    expect(find.textContaining('offline'), findsOneWidget);
    expect(
      _enabled(tester, find.widgetWithText(FilledButton, 'Send request')),
      isTrue,
    );
    expect(family.requested, isNull);
    state.dispose();
  });

  testWidgets('an offline invite leaves Send invite enabled and shows it', (
    tester,
  ) async {
    final family = _sampleFamily()..inviteError = Exception('offline');
    final state = await _parentState(family);
    await tester.pumpWidget(LicenseLoggerApp(state: state));
    await tester.pumpAndSettle();
    await tester.tap(find.text('More'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Family Invites'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'aunt@family.example');
    await tester.tap(find.text('Send invite'));
    await tester.pumpAndSettle();
    expect(find.textContaining('offline'), findsOneWidget);
    expect(
      _enabled(tester, find.widgetWithText(FilledButton, 'Send invite')),
      isTrue,
    );
    expect(family.invitedEmail, isNull);
    state.dispose();
  });

  testWidgets(
    'lessons, skills, billing, and an invite are on the family pages',
    (tester) async {
      final family = _sampleFamily();
      final state = await _parentState(family);
      await tester.pumpWidget(LicenseLoggerApp(state: state));
      await tester.pumpAndSettle();

      await tester.tap(find.text('Lessons'));
      await tester.pumpAndSettle();
      expect(find.text('Highway merge'), findsOneWidget);
      expect(find.text('Send request'), findsOneWidget);

      await tester.tap(find.text('More'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Skills'));
      await tester.pumpAndSettle();
      expect(find.text('Parallel parking'), findsOneWidget);
      expect(find.textContaining('3 times'), findsOneWidget);
      expect(find.textContaining('Lane changes'), findsOneWidget);
      await tester.pageBack();
      await tester.pumpAndSettle();

      await tester.tap(find.text('Family Invites'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), 'aunt@family.example');
      await tester.tap(find.text('Send invite'));
      await tester.pumpAndSettle();
      expect(family.invitedEmail, 'aunt@family.example');
      expect(find.text('LL-TEST-01'), findsOneWidget);
      await tester.pageBack();
      await tester.pumpAndSettle();

      await tester.tap(find.text('Billing'));
      await tester.pumpAndSettle();
      expect(find.text(r'$200.00 due'), findsOneWidget);
      expect(find.text('GL-1001'), findsOneWidget);
      expect(find.textContaining('Partially paid'), findsOneWidget);
      await tester.pageBack();
      await tester.pumpAndSettle();

      await tester.tap(find.text('Documents'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Download state log (PDF)'));
      await tester.pumpAndSettle();
      expect(family.exported, FamilyExportKind.stateLog);
      expect(
        find.textContaining('https://example.test/log.pdf'),
        findsOneWidget,
      );
      state.dispose();
    },
  );

  testWidgets('signing off shows the school message', (tester) async {
    final family = _sampleFamily()..canSign = false;
    final state = await _parentState(family, canSign: false);
    await tester.pumpWidget(LicenseLoggerApp(state: state));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Sign Drives'));
    await tester.pumpAndSettle();
    expect(find.text('Signing Is Off for You'), findsOneWidget);
    expect(find.text('Sign'), findsNothing);
    state.dispose();
  });

  testWidgets('a student still records, and can open family for a sibling', (
    tester,
  ) async {
    final auth = FakeAuth()
      ..user = const AuthUser(id: 'maya', email: 'maya@student.example')
      ..students = const [
        PhoneStudent(
          id: 'maya',
          firstName: 'Maya',
          lastName: 'Lopez',
          relation: 'self',
          canSign: false,
          schoolId: 'school-1',
          schoolName: 'Green Light Driving',
        ),
        PhoneStudent(
          id: 'leo',
          firstName: 'Leo',
          lastName: 'Lopez',
          relation: 'parent',
          canSign: true,
          schoolId: 'school-1',
          schoolName: 'Green Light Driving',
        ),
      ];
    final state = AppState(
      store: MemoryStore(settings: sampleStudent()),
      gps: FakeTripTracker(),
      auth: auth,
      family: _sampleFamily(),
    );
    await loadForWidget(state);
    await tester.pumpWidget(LicenseLoggerApp(state: state));
    await tester.pumpAndSettle();
    expect(find.text('Start drive'), findsOneWidget);
    await tester.tap(find.text('Me'));
    await tester.pumpAndSettle();
    expect(find.text('Family'), findsOneWidget);
    await tester.tap(find.text('Family'));
    await tester.pumpAndSettle();
    expect(find.text('Leo Lopez'), findsOneWidget);
    expect(find.text('12 of 50 hours'), findsOneWidget);
    state.dispose();
  });

  testWidgets('family screenshots, light and dark', (tester) async {
    final write = Platform.environment['LL_SCREENSHOTS'] == '1';
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    for (final mode in [ThemeMode.light, ThemeMode.dark]) {
      final shade = mode == ThemeMode.light ? 'light' : 'dark';
      final family = _sampleFamily();
      final state = await _parentState(family);
      await tester.pumpWidget(
        ChangeNotifierProvider<AppState>.value(
          value: state,
          child: MaterialApp(
            theme: AppTheme.light(),
            darkTheme: AppTheme.dark(),
            themeMode: mode,
            builder: (context, child) => RepaintBoundary(
              key: const ValueKey('family-shot'),
              child: child ?? const SizedBox.shrink(),
            ),
            home: const FamilyShell(),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await _shoot(tester, 'family-hours-$shade', write);

      await tester.tap(find.text('Sign Drives'));
      await tester.pumpAndSettle();
      await _shoot(tester, 'family-sign-$shade', write);

      await tester.tap(find.text('Lessons'));
      await tester.pumpAndSettle();
      await _shoot(tester, 'family-lessons-$shade', write);

      await tester.tap(find.text('More'));
      await tester.pumpAndSettle();
      await _shoot(tester, 'family-more-$shade', write);

      await tester.tap(find.text('Skills'));
      await tester.pumpAndSettle();
      await _shoot(tester, 'family-skills-$shade', write);
      await tester.pageBack();
      await tester.pumpAndSettle();

      await tester.tap(find.text('Family Invites'));
      await tester.pumpAndSettle();
      await _shoot(tester, 'family-invites-$shade', write);
      await tester.pageBack();
      await tester.pumpAndSettle();

      await tester.tap(find.text('Billing'));
      await tester.pumpAndSettle();
      await _shoot(tester, 'family-billing-$shade', write);
      await tester.pageBack();
      await tester.pumpAndSettle();

      await tester.tap(find.text('Documents'));
      await tester.pumpAndSettle();
      await _shoot(tester, 'family-documents-$shade', write);

      await tester.pumpWidget(const SizedBox.shrink());
      state.dispose();
    }
  });
}

bool _enabled(WidgetTester tester, Finder finder) {
  return tester.widget<ButtonStyleButton>(finder).onPressed != null;
}

Future<void> _pickFutureLesson(WidgetTester tester) async {
  await tester.ensureVisible(find.text('Choose a day'));
  await tester.tap(find.text('Choose a day'));
  await tester.pumpAndSettle();
  await tester.tap(find.byTooltip('Next month'));
  await tester.pumpAndSettle();
  await tester.tap(find.text('15'));
  await tester.tap(find.text('OK'));
  await tester.pumpAndSettle();

  await tester.ensureVisible(find.text('Choose a time'));
  await tester.tap(find.text('Choose a time'));
  await tester.pumpAndSettle();
  await tester.tap(find.text('OK'));
  await tester.pumpAndSettle();

  await tester.ensureVisible(find.text('Send request'));
}

Future<void> _shoot(WidgetTester tester, String name, bool write) async {
  if (!write) return;
  // matchesGoldenFile already calls runAsync. Nesting another one is denied.
  await expectLater(
    find.byKey(const ValueKey('family-shot')),
    matchesGoldenFile('../screenshots/family/$name.png'),
  );
}

Future<AppState> _parentState(
  SampleFamily family, {
  bool canSign = true,
}) async {
  final auth = FakeAuth()
    ..user = const AuthUser(id: 'pat', email: 'pat@family.example')
    ..students = [
      PhoneStudent(
        id: 'quinn',
        firstName: 'Quinn',
        lastName: 'Adler',
        relation: 'parent',
        canSign: canSign,
        schoolId: 'school-1',
        schoolName: 'Green Light Driving',
        stateCode: 'TX',
      ),
    ];
  final state = AppState(
    store: MemoryStore(settings: const AppSettings(autoDetect: false)),
    gps: FakeTripTracker(),
    auth: auth,
    family: family,
  );
  await loadForWidget(state);
  return state;
}

SampleFamily _sampleFamily() => SampleFamily();

class SampleFamily implements FamilyApi {
  bool canSign = true;
  bool moreDrives = false;
  Object? signError;
  Object? rejectError;
  Object? olderError;
  Object? requestError;
  Object? inviteError;
  final signed = <String>[];
  final rejected = <(String, String)>[];
  String? invitedEmail;
  LessonRequest? requested;
  FamilyExportKind? exported;
  final List<FamilyDrive> _drives = [
    FamilyDrive(
      id: 'drive-1',
      startedAt: DateTime.utc(2026, 11, 2, 21),
      durationMinutes: 60,
      nightMinutes: 0,
      miles: 18,
      supervisorName: 'Pat Morales',
      skills: const ['Parallel parking'],
    ),
  ];

  @override
  Future<FamilyDetail> detail(String studentId) async => const FamilyDetail(
    instructorId: 'instructor-1',
    schoolName: 'Green Light Driving',
    schoolPhone: '(512) 555-0142',
    timeZone: 'America/Chicago',
    defaultMinutes: 60,
  );

  @override
  Future<FamilyProgress> progress(String studentId) async =>
      const FamilyProgress(
        ruleLabel: 'Texas',
        allMet: false,
        stillNeeded: ['10 night hours'],
        sections: [
          ProgressSection(
            rows: [
              HourRow(
                label: 'Total',
                creditedMinutes: 720,
                requiredMinutes: 3000,
                pendingMinutes: 60,
              ),
            ],
          ),
          ProgressSection(
            title: 'Night',
            rows: [
              HourRow(
                label: 'Night',
                creditedMinutes: 120,
                requiredMinutes: 600,
                pendingMinutes: 0,
              ),
            ],
          ),
        ],
      );

  @override
  Future<FamilyDrivePage> pendingDrives(
    String studentId, {
    FamilyDriveCursor? before,
    int limit = 50,
  }) async {
    if (before != null) {
      if (olderError != null) throw olderError!;
      return const FamilyDrivePage(rows: [], hasMore: false);
    }
    return FamilyDrivePage(rows: List.of(_drives), hasMore: moreDrives);
  }

  @override
  Future<void> signDrive(String driveId) async {
    if (signError != null) throw signError!;
    signed.add(driveId);
    _drives.removeWhere((drive) => drive.id == driveId);
  }

  @override
  Future<void> rejectDrive(String driveId, String reason) async {
    final issue = rejectReasonIssue(reason);
    if (issue != null) throw FamilyFailure(issue);
    if (rejectError != null) throw rejectError!;
    rejected.add((driveId, reason.trim()));
    _drives.removeWhere((drive) => drive.id == driveId);
  }

  @override
  Future<List<SkillSeen>> skills(String studentId) async => const [
    SkillSeen(label: 'Parallel parking', times: 3, lastPracticed: null),
    SkillSeen(label: 'Lane changes', times: 0),
  ];

  @override
  Future<List<UpcomingLesson>> upcomingLessons(String studentId) async => [
    UpcomingLesson(
      id: 'lesson-1',
      start: DateTime.utc(2026, 12, 28, 21),
      end: DateTime.utc(2026, 12, 28, 22),
      kind: 'btw',
      status: 'booked',
      meet: 'lot',
      topic: 'Highway merge',
      pickup: 'Green Light lot',
      instructorName: 'Jordan Hale',
      timeZone: 'America/Chicago',
    ),
  ];

  @override
  Future<void> requestLesson(LessonRequest request) async {
    if (requestError != null) throw requestError!;
    requested = request;
  }

  @override
  Future<FamilyInvite> createInvite(String studentId, String email) async {
    if (inviteError != null) throw inviteError!;
    invitedEmail = email.trim();
    return const FamilyInvite(code: 'LL-TEST-01');
  }

  @override
  Future<List<FamilyInvoice>> invoices(String studentId) async => const [
    FamilyInvoice(
      id: 'inv-1',
      docNumber: 'GL-1001',
      txnDate: '2026-09-01',
      status: 'partially_paid',
      totalCents: 45000,
      balanceCents: 20000,
    ),
  ];

  @override
  Future<FamilyExport> exportReport(
    String studentId,
    FamilyExportKind kind,
  ) async {
    exported = kind;
    return const FamilyExport(ok: true, url: 'https://example.test/log.pdf');
  }
}
