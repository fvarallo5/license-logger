import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:license_logger/screens/notice_page.dart';
import 'package:license_logger/screens/notification_settings_screen.dart';
import 'package:license_logger/services/push.dart';

void main() {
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
    await tester.pumpWidget(
      MaterialApp(
        home: Builder(
          builder: (context) => Column(
            children: [
              TextButton(
                onPressed: () => openNotice(
                  context,
                  const PhoneNotice(kind: 'drive_pending', driveId: 'drive-1'),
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
    );

    Future<void> open(String label, String title, String record) async {
      await tester.tap(find.text(label));
      await tester.pumpAndSettle();
      expect(find.text(title), findsWidgets);
      expect(find.text(record), findsOneWidget);
      await tester.pageBack();
      await tester.pumpAndSettle();
    }

    await open('pending', 'Drive to Sign', 'drive-1');
    await open('signed', 'Drive Signed', 'drive-2');
    await open('rejected', 'Drive Sent Back', 'drive-3');
    await open('invite', 'Family Invite', 'invite-1');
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
