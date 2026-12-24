import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:license_logger/models/geo_point.dart';
import 'package:license_logger/models/lesson.dart';
import 'package:license_logger/services/drive_database.dart';
import 'package:license_logger/services/drive_id.dart';
import 'package:license_logger/services/drive_signoff.dart';
import 'package:license_logger/services/drive_sync.dart';
import 'package:license_logger/services/lesson_store.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';

const _student = '20000000-0000-4000-8000-000000000001';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUpAll(() {
    sqfliteFfiInit();
    databaseFactory = databaseFactoryFfi;
  });

  late Directory dir;

  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    dir = await Directory.systemTemp.createTemp('ll-m02-');
  });

  tearDown(() async {
    if (dir.existsSync()) await dir.delete(recursive: true);
  });

  test('legacy drives are copied once and not queued', () async {
    final old = Lesson(
      id: '1710000000000000',
      start: DateTime.utc(2026, 1, 2, 15),
      end: DateTime.utc(2026, 1, 2, 16),
      durationSeconds: 3600,
      miles: 8,
      meet: 'Home',
      status: LessonStatus.done,
    );
    SharedPreferences.setMockInitialValues({
      LessonStore.lessonsKey: jsonEncode([old.toJson()]),
    });
    final harness = await _open(dir);
    final loaded = await harness.store.loadLessons();
    expect(loaded, hasLength(1));
    expect(loaded.single.id, old.id);

    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getString(LessonStore.lessonsKey), isNotNull);
    expect(
      prefs.getString(LessonStore.legacyLessonsKey),
      prefs.getString(LessonStore.lessonsKey),
    );
    final row = await harness.db.stored(old.id);
    expect(row!.legacy, isTrue);
    expect(row.syncState, 'local');
    expect(await harness.db.pendingOutbox(force: true, nowMs: 0), isEmpty);

    await harness.store.saveLessons(loaded);
    expect(await harness.db.pendingOutbox(force: true, nowMs: 0), isEmpty);
    expect(await harness.store.loadLessons(), hasLength(1));
    await harness.db.close();
  });

  test('a drive with no student stays queued', () async {
    final harness = await _open(dir);
    await harness.store.saveLessons([_done()]);
    await harness.sync.flush(force: true);
    expect(harness.transport.saveCalls, 0);
    final pending = await harness.db.pendingOutbox(force: true, nowMs: 0);
    expect(pending, hasLength(1));
    expect(pending.single.attempts, 0);
    await harness.db.close();
  });

  test(
    'offline upload retries once signal returns and does not duplicate',
    () async {
      final harness = await _open(dir);
      final lesson = _done(miles: 0.2);
      await harness.store.saveLessons([lesson]);
      await harness.sync.bindStudent(_student);
      harness.transport.failNetwork = true;

      await harness.sync.flush(force: true);
      expect(harness.transport.drives, isEmpty);
      expect(harness.transport.saveCalls, 1);
      final waiting = await harness.db.pendingOutbox(force: true, nowMs: 0);
      expect(waiting.single.attempts, 1);
      expect(
        waiting.single.nextAttemptAt,
        greaterThan(harness.clock.millisecondsSinceEpoch),
      );

      await harness.sync.flush();
      expect(harness.transport.saveCalls, 1, reason: 'backoff holds the retry');

      harness.transport.failNetwork = false;
      await harness.sync.flush(force: true);
      expect(harness.transport.drives, hasLength(1));
      expect(harness.transport.saveCalls, 2);
      expect((await harness.db.stored(lesson.id))!.syncState, 'uploaded');

      await harness.sync.flush(force: true);
      expect(harness.transport.saveCalls, 2);

      await harness.db.requeueSave(lesson.id);
      await harness.sync.flush(force: true);
      expect(harness.transport.drives, hasLength(1));
      expect(harness.transport.saveCalls, 3);

      await harness.store.saveLessons([lesson]);
      expect(
        await harness.db.pendingOutbox(force: true, nowMs: 0),
        isEmpty,
        reason: 'the same drive body is not queued again',
      );
      await harness.db.close();
    },
  );

  test('a refused drive stops retrying', () async {
    final harness = await _open(dir);
    final lesson = _done();
    await harness.store.saveLessons([lesson]);
    await harness.sync.bindStudent(_student);
    harness.transport.failCode = '22023';

    await harness.sync.flush(force: true);
    expect((await harness.db.stored(lesson.id))!.syncState, 'error');
    await harness.sync.flush(force: true);
    expect(harness.transport.saveCalls, 1);
    await harness.db.close();
  });

  test('instruction drives stay on the phone', () async {
    final harness = await _open(dir);
    await harness.store.saveLessons([
      _done().copyWith(kind: DriveKind.instruction),
    ]);
    expect(await harness.db.pendingOutbox(force: true, nowMs: 0), isEmpty);
    final row = await harness.db.stored(
      (await harness.store.loadLessons()).single.id,
    );
    expect(row!.syncState, 'held');
    await harness.db.close();
  });

  test('route points upload in chunks of 500 after the drive row', () async {
    final harness = await _open(dir);
    final lesson = _done();
    final points = List<GeoPoint>.generate(
      600,
      (i) => GeoPoint(38 + i * 0.0001, -122 - i * 0.0001),
    );
    await harness.store.saveLessons([lesson], fullRoutes: {lesson.id: points});
    final queued = await harness.db.pendingOutbox(force: true, nowMs: 0);
    expect(queued.map((item) => item.op).toList(), ['save', 'chunk', 'chunk']);
    await harness.sync.bindStudent(_student);
    await harness.sync.flush(force: true);
    expect(harness.transport.chunks, hasLength(2));
    expect(harness.transport.chunks[0]['point_count'], 500);
    expect(harness.transport.chunks[1]['point_count'], 100);
    expect(harness.transport.chunks[0]['chunk_no'], 0);
    expect((await harness.db.stored(lesson.id))!.syncState, 'uploaded');
    await harness.db.close();
  });

  test(
    'pull brings a signed drive and a drive that exists only on the web',
    () async {
      final harness = await _open(dir);
      final lesson = _done(meet: 'School lot');
      await harness.store.saveLessons([lesson], manualIds: {lesson.id});
      await harness.sync.bindStudent(_student);
      await harness.sync.flush(force: true);

      final serverOnly = newDriveId();
      harness.transport.page = [
        {
          'id': lesson.id,
          'student_id': _student,
          'status': 'signed',
          'kind': 'practice',
          'source': 'manual',
          'started_at': lesson.start.toUtc().toIso8601String(),
          'ended_at': lesson.end!.toUtc().toIso8601String(),
          'tz': 'America/Chicago',
          'duration_minutes': 30,
          'night_minutes': 0,
          'distance_miles': 1.2,
          'start_label': 'School lot',
          'end_label': '',
          'notes': '',
          'signer_name': 'Ana Lopez',
          'signoff_method': 'family_account',
          'skill_labels': ['Lane changes'],
          'reason': null,
          'updated_at': '2026-06-15T21:00:00.000Z',
        },
        {
          'id': serverOnly,
          'student_id': _student,
          'status': 'rejected',
          'kind': 'practice',
          'source': 'gps',
          'started_at': '2026-06-16T18:00:00.000Z',
          'ended_at': '2026-06-16T19:00:00.000Z',
          'tz': 'America/Chicago',
          'duration_minutes': 60,
          'night_minutes': 0,
          'distance_miles': 4,
          'start_label': 'Home',
          'end_label': 'School',
          'notes': '',
          'signer_name': null,
          'reason': 'Wrong day',
          'updated_at': '2026-06-16T19:05:00.000Z',
        },
      ];

      await harness.sync.pull();
      final signed = await harness.db.stored(lesson.id);
      expect(signed!.serverStatus, 'signed');
      expect(signed.signerName, 'Ana Lopez');
      expect(signed.lesson.signoffMethod, 'family_account');
      expect(signed.lesson.skillLabels, ['Lane changes']);
      expect(signed.source, 'manual');
      final remote = await harness.db.stored(serverOnly);
      expect(remote!.serverStatus, 'rejected');
      expect(remote.reason, 'Wrong day');
      final lessons = await harness.store.loadLessons();
      expect(
        lessons.map((row) => row.id),
        containsAll([lesson.id, serverOnly]),
      );
      expect(
        lessons.firstWhere((row) => row.id == lesson.id).serverStatus,
        'signed',
      );
      expect(
        lessons.firstWhere((row) => row.id == serverOnly).serverReason,
        'Wrong day',
      );
      await harness.db.close();
    },
  );

  test(
    'a save of the pre-pull list keeps a server drive past the cursor',
    () async {
      final harness = await _open(dir);
      final local = _done();
      await harness.store.saveLessons([local]);
      await harness.sync.bindStudent(_student);
      final serverOnly = newDriveId();
      harness.transport.page = [
        {
          'id': serverOnly,
          'student_id': _student,
          'status': 'pending',
          'kind': 'practice',
          'source': 'gps',
          'started_at': '2026-06-16T18:00:00.000Z',
          'ended_at': '2026-06-16T19:00:00.000Z',
          'tz': 'America/Chicago',
          'duration_minutes': 60,
          'night_minutes': 0,
          'distance_miles': 4,
          'start_label': 'Home',
          'end_label': 'School',
          'notes': '',
          'signer_name': null,
          'reason': null,
          'updated_at': '2026-06-16T19:05:00.000Z',
        },
      ];

      await harness.sync.pull();
      expect(await harness.db.meta(pullSinceMetaKey), isNotNull);
      expect(await harness.db.meta(pullAfterIdMetaKey), serverOnly);

      await harness.store.saveLessons([local]);
      final lessons = await harness.store.loadLessons();
      expect(lessons.map((row) => row.id), contains(serverOnly));
      expect(lessons.map((row) => row.id), contains(local.id));
      await harness.db.close();
    },
  );

  test('deleting a drive removes that drive only', () async {
    final harness = await _open(dir);
    final first = _done(meet: 'Home');
    final second = _done(meet: 'School lot');
    await harness.store.saveLessons([first, second]);
    await harness.store.deleteLesson(first.id);
    final lessons = await harness.store.loadLessons();
    expect(lessons.map((row) => row.id), contains(second.id));
    expect(lessons.map((row) => row.id), isNot(contains(first.id)));
    final pending = await harness.db.pendingOutbox(force: true, nowMs: 0);
    expect(pending.where((item) => item.driveId == first.id), isEmpty);
    await harness.db.close();
  });

  test('old local drives upload once after the account is linked', () async {
    final old = Lesson(
      id: '1710000000000000',
      start: DateTime.utc(2026, 1, 2, 15),
      end: DateTime.utc(2026, 1, 2, 16),
      durationSeconds: 3600,
      miles: 8,
      meet: 'Home',
      status: LessonStatus.done,
    );
    SharedPreferences.setMockInitialValues({
      LessonStore.lessonsKey: jsonEncode([old.toJson()]),
    });
    final harness = await _open(dir);
    await harness.store.loadLessons();
    expect(await harness.db.pendingOutbox(force: true, nowMs: 0), isEmpty);

    await harness.sync.bindStudent(_student);
    await harness.db.queueLegacyDrives(timeZone: 'America/Chicago');
    final queued = await harness.db.pendingOutbox(force: true, nowMs: 0);
    expect(queued, hasLength(1));
    final driveId = queued.single.driveId;
    expect(driveId, isNot(old.id));
    final payload = jsonDecode(queued.single.payload) as Map<String, dynamic>;
    expect(payload['id'], driveId);

    await harness.sync.flush(force: true);
    expect(harness.transport.drives, hasLength(1));
    expect(harness.transport.drives.keys.single, driveId);
    expect(harness.transport.drives[driveId]!['student_id'], _student);

    await harness.db.queueLegacyDrives(timeZone: 'America/Chicago');
    await harness.sync.flush(force: true);
    expect(harness.transport.saveCalls, 1);
    expect(harness.transport.drives, hasLength(1));
    await harness.db.close();
  });

  test(
    'skills upload before the signature, and a second signature is refused',
    () async {
      final harness = await _open(dir);
      final lesson = _done();
      await harness.store.saveLessons([lesson]);
      await harness.sync.bindStudent(_student);
      await harness.sync.flush(force: true);

      const skill = '8c5af339-51aa-5b6f-b23d-eb6193ce0aba';
      await harness.sync.queueSignoff(
        driveId: lesson.id,
        skillIds: const [skill],
        sign: {
          'drive_id': lesson.id,
          'method': 'on_device',
          'supervisor_id': '40000000-0000-4000-8000-000000000001',
          'initials': 'AL',
          'signer_name': 'Ana Lopez',
        },
      );
      await harness.sync.flush(force: true);
      expect(harness.transport.events, ['skills', 'sign']);
      expect(harness.transport.skillCalls.single['skill_ids'], [skill]);
      final signed = await harness.db.stored(lesson.id);
      expect(signed!.serverStatus, 'signed');
      expect(signed.lesson.signoffMethod, 'on_device');
      expect(signed.signerName, 'Ana Lopez');

      await harness.sync.queueSignoff(
        driveId: lesson.id,
        skillIds: const [skill],
        sign: {
          'drive_id': lesson.id,
          'method': 'family_account',
          'supervisor_id': null,
          'initials': null,
          'signer_name': 'Family member',
        },
      );
      await harness.sync.flush(force: true);
      expect(harness.transport.signCalls, hasLength(2));
      expect(harness.transport.signCalls.last['method'], 'family_account');
      final kept = await harness.db.stored(lesson.id);
      expect(kept!.serverStatus, 'signed');
      expect(kept.lesson.signoffMethod, 'on_device');
      expect(kept.signerName, 'Ana Lopez');
      await harness.db.close();
    },
  );

  test(
    'a queued sign-off stays queued when the same drive is saved again',
    () async {
      final harness = await _open(dir);
      final lesson = _done();
      final points = const [GeoPoint(38, -122), GeoPoint(38.01, -122.01)];
      await harness.store.saveLessons(
        [lesson],
        fullRoutes: {lesson.id: points},
      );
      expect((await harness.db.stored(lesson.id))!.syncState, 'queued');

      const skill = '8c5af339-51aa-5b6f-b23d-eb6193ce0aba';
      await harness.sync.queueSignoff(
        driveId: lesson.id,
        skillIds: const [skill],
        sign: {
          'drive_id': lesson.id,
          'method': 'on_device',
          'supervisor_id': '40000000-0000-4000-8000-000000000001',
          'initials': 'AL',
          'signer_name': 'Ana Lopez',
        },
      );

      await harness.store.saveLessons(
        [lesson],
        fullRoutes: {lesson.id: points},
      );
      expect((await harness.db.stored(lesson.id))!.syncState, 'queued');

      final pending = await harness.db.pendingOutbox(force: true, nowMs: 0);
      final mine = pending.where((item) => item.driveId == lesson.id);
      expect(mine.map((item) => item.op), containsAll(['skills', 'sign']));
      final skills = mine.firstWhere((item) => item.op == 'skills');
      final sign = mine.firstWhere((item) => item.op == 'sign');
      expect(skills.state, 'queued');
      expect(sign.state, 'queued');
      expect(skills.chunkNo, skillsOutboxChunk);
      expect(sign.chunkNo, signOutboxChunk);
      expect(jsonDecode(skills.payload)['skill_ids'], [skill]);
      expect(jsonDecode(sign.payload)['method'], 'on_device');
      expect(
        mine.where((item) => item.op == 'chunk'),
        isNotEmpty,
        reason: 'two route points still queue a route chunk',
      );
      await harness.db.close();
    },
  );
}

class _Harness {
  _Harness({
    required this.db,
    required this.store,
    required this.sync,
    required this.transport,
    required this.clock,
  });

  final DriveDatabase db;
  final LessonStore store;
  final DriveSync sync;
  final FakeDriveTransport transport;
  final DateTime clock;
}

Future<_Harness> _open(Directory dir) async {
  final db = await DriveDatabase.openFile('${dir.path}/drives.sqlite');
  final store = LessonStore.database(Future.value(db))
    ..timeZone = () => 'America/Chicago';
  final transport = FakeDriveTransport();
  final clock = DateTime.utc(2026, 6, 15, 12);
  final sync = DriveSync(store: store, transport: transport, now: () => clock);
  return _Harness(
    db: db,
    store: store,
    sync: sync,
    transport: transport,
    clock: clock,
  );
}

Lesson _done({double miles = 1.2, String meet = 'School lot', String? id}) {
  final start = DateTime.utc(2026, 6, 15, 20);
  return Lesson(
    id: id ?? newDriveId(),
    start: start,
    end: start.add(const Duration(minutes: 30)),
    durationSeconds: 30 * 60,
    miles: miles,
    meet: meet,
    status: LessonStatus.done,
  );
}

class FakeDriveTransport implements DriveTransport {
  bool failNetwork = false;
  String? failCode;
  int saveCalls = 0;
  final Map<String, Map<String, dynamic>> drives = {};
  final List<Map<String, dynamic>> chunks = [];
  final List<Map<String, dynamic>> skillCalls = [];
  final List<Map<String, dynamic>> signCalls = [];
  final List<String> events = [];
  List<Map<String, dynamic>> page = [];

  @override
  bool get isReady => true;

  @override
  Future<SaveDriveResult> saveDrive(Map<String, dynamic> payload) async {
    saveCalls += 1;
    if (failNetwork) {
      throw DriveSyncException('network', 'offline', network: true);
    }
    if (failCode != null) {
      throw DriveSyncException(failCode, 'refused');
    }
    final id = payload['id'] as String;
    final existing = drives[id];
    if (existing != null && existing['locked'] == true) {
      return SaveDriveResult(status: 'locked', body: existing);
    }
    drives[id] = {
      ...payload,
      'status': 'saved',
      'drive_status': 'pending',
      'duration_minutes': 30,
      'night_minutes': 0,
    };
    return SaveDriveResult(status: 'saved', body: drives[id]!);
  }

  @override
  Future<void> uploadChunk(Map<String, dynamic> payload) async {
    final key = '${payload['drive_id']}:${payload['chunk_no']}';
    final already = chunks.any(
      (chunk) => '${chunk['drive_id']}:${chunk['chunk_no']}' == key,
    );
    if (already) return;
    chunks.add(payload);
  }

  @override
  Future<List<Map<String, dynamic>>> drivesSince({
    required String studentId,
    required String? since,
    required String? afterId,
    int limit = 200,
  }) async {
    return page;
  }

  @override
  Future<void> setDriveSkills(String driveId, List<String> skillIds) async {
    events.add('skills');
    skillCalls.add({'drive_id': driveId, 'skill_ids': skillIds});
    final existing = drives[driveId];
    if (existing != null && existing['drive_status'] == 'signed') {
      throw DriveSyncException('42501', 'This drive is signed and locked');
    }
  }

  @override
  Future<void> signDrive(Map<String, dynamic> payload) async {
    events.add('sign');
    signCalls.add(payload);
    final id = payload['drive_id'] as String;
    final existing = drives[id];
    if (existing != null && existing['drive_status'] == 'signed') {
      throw DriveSyncException(
        '22023',
        'Only finished, unsigned drives can be signed (status is signed)',
      );
    }
    drives[id] = {...?existing, 'drive_status': 'signed', 'locked': true};
  }

  @override
  Future<List<DriveSkill>> skillProgress(String studentId) async => const [];
}
