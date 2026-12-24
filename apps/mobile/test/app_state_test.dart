import 'package:flutter_test/flutter_test.dart';
import 'package:license_logger/models/lesson.dart';
import 'package:license_logger/services/auth_gateway.dart';
import 'package:license_logger/services/drive_signoff.dart';
import 'package:license_logger/state/app_state.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'helpers.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  AppState fresh({AppSettings? settings}) {
    return AppState(
      store: MemoryStore(settings: settings ?? sampleStudent()),
      gps: FakeTripTracker(),
    );
  }

  test('start and end a lesson', () async {
    final state = fresh();
    addTearDown(state.dispose);
    await state.load();

    await state.startLesson(meet: 'School lot');
    expect(state.live, isNotNull);
    expect(state.live!.meet, 'School lot');
    expect(state.live!.status, LessonStatus.inLesson);

    await state.endLesson();
    expect(state.live, isNull);
    expect(state.lessons, hasLength(1));
    expect(state.lessons.first.status, LessonStatus.done);
    expect(state.error, isNull);
  });

  test('a trip with enough miles saves', () async {
    final gps = FakeTripTracker()..seedMiles(16);
    final state = AppState(store: MemoryStore(), gps: gps);
    addTearDown(state.dispose);
    await state.load();
    await state.startLesson();
    await state.endLesson();
    expect(state.lessons, hasLength(1));
    expect(state.lessons.first.status, LessonStatus.done);
    expect(state.error, isNull);
  });

  test('a drive with no miles still saves and credits the clock', () async {
    final state = fresh();
    addTearDown(state.dispose);
    await state.load();
    final saved = await state.logManual(
      start: DateTime(2026, 3, 1, 16),
      end: DateTime(2026, 3, 1, 17),
      miles: 0,
    );
    expect(saved, isTrue);
    expect(state.lessons, hasLength(1));
    expect(state.lessons.first.hours, closeTo(1, 0.001));
    expect(state.lessons.first.miles, 0);
    expect(state.error, isNull);
  });

  test('manual log splits night hours after 6pm', () async {
    final state = fresh();
    addTearDown(state.dispose);
    await state.load();
    await state.logManual(
      start: DateTime(2026, 3, 1, 17),
      end: DateTime(2026, 3, 1, 19),
      miles: 40,
    );
    expect(state.lessons.single.hours, 2);
    expect(state.lessons.single.nightHours, 1);
    expect(state.lessons.single.isPending, isTrue);
    expect(state.totalHours, 0);
    expect(state.pendingHours, 2);
    expect(state.totalNightHours, 0);
  });

  test('period pills filter the list, not lifetime hours', () async {
    final state = fresh();
    addTearDown(state.dispose);
    await state.load();
    await state.logManual(
      start: DateTime(2020, 1, 1, 10),
      end: DateTime(2020, 1, 1, 12),
      miles: 40,
    );
    await state.logManual(
      start: DateTime.now().subtract(const Duration(minutes: 90)),
      end: DateTime.now().subtract(const Duration(minutes: 30)),
      miles: 20,
    );
    expect(state.totalHours, 0);
    expect(state.pendingHours, closeTo(3, 0.02));
    state.setPeriod(HoursPeriod.week);
    expect(state.periodLessons, hasLength(1));
    state.setPeriod(HoursPeriod.all);
    expect(state.periodLessons, hasLength(2));
  });

  test(
    'initials sign the drive and the family path cannot sign again',
    () async {
      final state = fresh();
      addTearDown(state.dispose);
      await state.load();
      await state.logManual(
        start: DateTime(2026, 3, 1, 16),
        end: DateTime(2026, 3, 1, 17),
      );
      final id = state.lessons.single.id;
      expect(state.totalHours, 0);

      final signed = await state.submitSignoff(
        driveId: id,
        skillIds: const ['8c5af339-51aa-5b6f-b23d-eb6193ce0aba'],
        skillLabels: const ['Lane changes'],
        path: SignoffPath.initials,
        supervisorName: 'Pat Morales',
        initials: 'pm',
      );
      expect(signed.status, 'signed');
      expect(signed.method, 'on_device');
      expect(state.lessons.single.signerName, 'Pat Morales');
      expect(state.lessons.single.skillLabels, ['Lane changes']);
      expect(state.lessons.single.isPending, isFalse);
      expect(state.totalHours, closeTo(1, 0.001));
      expect(state.pendingHours, 0);

      final again = await state.submitSignoff(
        driveId: id,
        skillIds: const ['a162a69e-0307-5426-8bac-48c7952eb248'],
        skillLabels: const ['Backing up'],
        path: SignoffPath.familyApprove,
        supervisorName: 'Someone else',
        initials: 'ZZ',
      );
      expect(again.status, 'already_signed');
      expect(state.lessons.single.signoffMethod, 'on_device');
      expect(state.lessons.single.skillLabels, ['Lane changes']);
      await state.deleteLesson(id);
      expect(state.lessons, hasLength(1));
    },
  );

  test('a family signature locks the drive before initials', () async {
    final state = fresh();
    addTearDown(state.dispose);
    await state.load();
    await state.logManual(
      start: DateTime(2026, 3, 2, 10),
      end: DateTime(2026, 3, 2, 11),
    );
    final id = state.lessons.single.id;
    final waiting = await state.submitSignoff(
      driveId: id,
      skillIds: const ['6f3e5b19-8527-5cb4-87e4-101f74440f69'],
      skillLabels: const ['Night driving'],
      path: SignoffPath.familySend,
    );
    expect(waiting.status, 'pending');
    expect(state.lessons.single.familyRequested, isTrue);
    expect(state.totalHours, 0);
    expect(state.lessons.single.skillLabels, ['Night driving']);

    state.account = const PhoneAccount(
      cloudOn: false,
      user: AuthUser(id: 'parent'),
      students: [
        PhoneStudent(
          id: 'student',
          firstName: 'Ava',
          lastName: 'Lopez',
          relation: 'parent',
          canSign: true,
        ),
      ],
    );
    final signed = await state.submitSignoff(
      driveId: id,
      skillIds: const ['6f3e5b19-8527-5cb4-87e4-101f74440f69'],
      skillLabels: const ['Night driving'],
      path: SignoffPath.familyApprove,
    );
    expect(signed.status, 'signed');
    expect(signed.method, 'family_account');
    expect(state.totalHours, closeTo(1, 0.001));

    final initials = await state.submitSignoff(
      driveId: id,
      skillIds: const [],
      skillLabels: const [],
      path: SignoffPath.initials,
      supervisorName: 'Pat Morales',
      initials: 'PM',
    );
    expect(initials.status, 'already_signed');
    expect(state.lessons.single.signoffMethod, 'family_account');
    expect(state.lessons.single.signerName, 'Family member');
  });

  test('auto-track starts idle monitoring', () async {
    final state = fresh(settings: const AppSettings(autoDetect: true));
    addTearDown(state.dispose);
    await state.load();
    expect(state.autoDetect.isMonitoring, isTrue);
    await state.autoDetect.stopMonitoring();
  });

  test('vehicle gate sleeps idle GPS until in-vehicle', () async {
    final state = fresh(settings: const AppSettings(autoDetect: true));
    addTearDown(state.dispose);
    await state.load();
    expect(state.autoDetect.isMonitoring, isTrue);

    state.activity.gateEnabled = true;
    state.activity.available = true;
    state.activity.inVehicle = false;
    await state.updateSettings(state.settings);
    expect(state.autoDetect.isMonitoring, isFalse);
    expect(state.isWaitingOnPowerGate, isTrue);

    state.activity.inVehicle = true;
    await state.updateSettings(state.settings);
    expect(state.autoDetect.isMonitoring, isTrue);

    state.activity.inVehicle = false;
    state.activity.available = false;
    await state.updateSettings(state.settings);
    expect(state.autoDetect.isMonitoring, isTrue);
    await state.autoDetect.stopMonitoring();
  });
}
