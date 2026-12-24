import 'dart:convert';

import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';
import 'package:sqflite/sqflite.dart';

import '../models/geo_point.dart';
import '../models/lesson.dart';
import 'drive_id.dart';
import 'drive_payload.dart';

const _legacyImportedKey = 'legacy_imported';
const legacyUploadMetaKey = 'legacy_upload';
const studentIdMetaKey = 'student_id';
const pullSinceMetaKey = 'pull_since';
const pullAfterIdMetaKey = 'pull_after_id';

/// Outbox chunk numbers that sort after route chunks (those start at 0).
const skillsOutboxChunk = 100000;
const signOutboxChunk = 100001;

class StoredDrive {
  const StoredDrive({
    required this.lesson,
    required this.source,
    required this.syncState,
    required this.legacy,
    required this.fullRoute,
    required this.tz,
    this.contentHash,
    this.serverStatus,
    this.serverMinutes,
    this.serverNightMinutes,
    this.signerName,
    this.reason,
  });

  final Lesson lesson;
  final String source;
  final String syncState;
  final bool legacy;
  final List<GeoPoint> fullRoute;
  final String? tz;
  final String? contentHash;
  final String? serverStatus;
  final int? serverMinutes;
  final int? serverNightMinutes;
  final String? signerName;
  final String? reason;
}

class OutboxItem {
  const OutboxItem({
    required this.id,
    required this.driveId,
    required this.op,
    required this.chunkNo,
    required this.payload,
    required this.state,
    required this.attempts,
    required this.nextAttemptAt,
  });

  final int id;
  final String driveId;
  final String op;
  final int chunkNo;
  final String payload;
  final String state;
  final int attempts;
  final int nextAttemptAt;
}

class DriveDatabase {
  DriveDatabase._(this._db);

  final Database _db;

  static Future<DriveDatabase> openDefault() async {
    final dir = await getApplicationDocumentsDirectory();
    return openFile(p.join(dir.path, 'license_logger.sqlite'));
  }

  static Future<DriveDatabase> openFile(String path) async {
    final db = await openDatabase(
      path,
      version: 2,
      onCreate: (db, version) async {
        await db.execute('''
          create table drives (
            id text primary key,
            student_id text,
            payload text not null,
            source text not null,
            sync_state text not null,
            legacy integer not null default 0,
            server_status text,
            server_minutes integer,
            server_night_minutes integer,
            signer_name text,
            signoff_method text,
            reason text,
            content_hash text,
            full_route text,
            tz text,
            updated_at integer not null
          )
        ''');
        await db.execute('''
          create table outbox (
            id integer primary key autoincrement,
            drive_id text not null,
            op text not null,
            chunk_no integer not null,
            payload text not null,
            state text not null,
            attempts integer not null default 0,
            next_attempt_at integer not null default 0,
            last_error text,
            unique (drive_id, op, chunk_no)
          )
        ''');
        await db.execute('''
          create table sync_meta (
            key text primary key,
            value text
          )
        ''');
        await db.execute('create index drives_sync_idx on drives (sync_state)');
        await db.execute(
          'create index outbox_due_idx on outbox (state, next_attempt_at)',
        );
      },
      onUpgrade: (db, oldVersion, newVersion) async {
        if (oldVersion < 2) {
          await db.execute('alter table drives add column signoff_method text');
        }
      },
    );
    return DriveDatabase._(db);
  }

  Future<void> close() => _db.close();

  Future<String?> meta(String key) async {
    final rows = await _db.query(
      'sync_meta',
      columns: ['value'],
      where: 'key = ?',
      whereArgs: [key],
      limit: 1,
    );
    if (rows.isEmpty) return null;
    return rows.first['value'] as String?;
  }

  Future<void> setMeta(String key, String? value) async {
    if (value == null) {
      await _db.delete('sync_meta', where: 'key = ?', whereArgs: [key]);
      return;
    }
    await _db.insert('sync_meta', {
      'key': key,
      'value': value,
    }, conflictAlgorithm: ConflictAlgorithm.replace);
  }

  Future<bool> get legacyImported async =>
      (await meta(_legacyImportedKey)) == '1';

  Future<void> markLegacyImported() => setMeta(_legacyImportedKey, '1');

  /// One-time copy. Rows stay local and are not queued. M03 uploads old drives.
  Future<void> importLegacyLessons(List<Lesson> lessons) async {
    final now = DateTime.now().millisecondsSinceEpoch;
    await _db.transaction((txn) async {
      for (final lesson in lessons) {
        final source = (lesson.autoStarted || lesson.autoEnded)
            ? 'auto_detected'
            : 'gps';
        await txn.insert('drives', {
          'id': lesson.id,
          'student_id': null,
          'payload': jsonEncode(lesson.toJson()),
          'source': source,
          'sync_state': 'local',
          'legacy': 1,
          'content_hash': null,
          'full_route': jsonEncode(
            lesson.route.map((point) => point.toJson()).toList(),
          ),
          'tz': null,
          'updated_at': now,
        }, conflictAlgorithm: ConflictAlgorithm.ignore);
      }
      await txn.insert('sync_meta', {
        'key': _legacyImportedKey,
        'value': '1',
      }, conflictAlgorithm: ConflictAlgorithm.replace);
    });
  }

  Future<List<Lesson>> loadLessons() async {
    final rows = await _db.query('drives');
    final lessons = rows.map(_lessonFromRow).toList()
      ..sort((a, b) => b.start.compareTo(a.start));
    return lessons;
  }

  /// Remove one drive and its outbox rows.
  Future<void> deleteDrive(String id) async {
    await _db.transaction((txn) async {
      await txn.delete('outbox', where: 'drive_id = ?', whereArgs: [id]);
      await txn.delete('drives', where: 'id = ?', whereArgs: [id]);
    });
  }

  Future<StoredDrive?> stored(String id) async {
    final rows = await _db.query(
      'drives',
      where: 'id = ?',
      whereArgs: [id],
      limit: 1,
    );
    if (rows.isEmpty) return null;
    return _storedFromRow(rows.first);
  }

  Future<List<OutboxItem>> pendingOutbox({
    required bool force,
    required int nowMs,
  }) async {
    final rows = await _db.query(
      'outbox',
      where: force
          ? "state = 'queued'"
          : "state = 'queued' and next_attempt_at <= ?",
      whereArgs: force ? null : [nowMs],
      orderBy: "drive_id, case op when 'save' then 0 else 1 end, chunk_no",
    );
    return rows.map(_outboxFromRow).toList();
  }

  Future<bool> saveDone(String driveId) async {
    final rows = await _db.query(
      'outbox',
      columns: ['state'],
      where: "drive_id = ? and op = 'save'",
      whereArgs: [driveId],
      limit: 1,
    );
    if (rows.isEmpty) return true;
    return rows.first['state'] == 'done';
  }

  /// Turn on the one-time upload of drives copied from SharedPreferences.
  ///
  /// Import itself does not queue them. Calling this sets the flag, gives a
  /// non-UUID id a stable UUID, and queues each finished practice drive once.
  Future<void> queueLegacyDrives({String timeZone = 'UTC'}) async {
    await setMeta(legacyUploadMetaKey, '1');
    final rows = await _db.query('drives');
    if (rows.isEmpty) return;
    final lessons = <Lesson>[];
    final manual = <String>{};
    final routes = <String, List<GeoPoint>>{};
    for (final row in rows) {
      final lesson = _lessonFromRow(row);
      lessons.add(lesson);
      if (row['source'] == 'manual') manual.add(lesson.id);
      final route = _routeFrom(row);
      if (route != null) routes[lesson.id] = route;
    }
    await replaceLessons(
      lessons: lessons,
      manualIds: manual,
      fullRoutes: routes,
      timeZone: timeZone,
      appVersion: kPhoneAppVersion,
    );
  }

  /// Delete every drive on this phone and keep the legacy-import marker so
  /// the old SharedPreferences list cannot come back.
  Future<void> wipeForAccountDeletion() async {
    await _db.delete('outbox');
    await _db.delete('drives');
    await setMeta(legacyUploadMetaKey, null);
    await setMeta(studentIdMetaKey, null);
    await setMeta(pullSinceMetaKey, null);
    await setMeta(pullAfterIdMetaKey, null);
    await setMeta(_legacyImportedKey, '1');
  }

  /// Replace the on-phone drive list and queue finished practice drives.
  ///
  /// A drive already uploaded with the same body is left done. Legacy rows
  /// stay local until [queueLegacyDrives] sets the upload flag. A drive
  /// already tagged to a different student is not moved.
  Future<void> replaceLessons({
    required List<Lesson> lessons,
    required Set<String> manualIds,
    required Map<String, List<GeoPoint>> fullRoutes,
    required String timeZone,
    required String appVersion,
  }) async {
    final studentId = await meta(studentIdMetaKey);
    final uploadLegacy = (await meta(legacyUploadMetaKey)) == '1';
    final now = DateTime.now().millisecondsSinceEpoch;
    await _db.transaction((txn) async {
      final existingRows = await txn.query('drives');
      final existing = {
        for (final row in existingRows) row['id'] as String: row,
      };
      // Ids missing from this list stay. A pull can store a drive after the
      // caller built the list, and the cursor will not return that drive.
      // Removing one drive is deleteDrive.

      for (final original in lessons) {
        final prev = existing[original.id];
        final legacy = (prev?['legacy'] as int? ?? 0) == 1;
        final previousSource = prev?['source'] as String?;
        final source = manualIds.contains(original.id)
            ? 'manual'
            : previousSource == 'manual'
            ? 'manual'
            : (original.autoStarted || original.autoEnded)
            ? 'auto_detected'
            : 'gps';
        final full =
            fullRoutes[original.id] ?? _routeFrom(prev) ?? original.route;
        final tz = (prev?['tz'] as String?) ?? timeZone;
        final finished =
            original.status == LessonStatus.done && original.end != null;
        final practice = original.kind == DriveKind.practice;
        final previousStudent = prev?['student_id'] as String?;
        final foreign =
            previousStudent != null &&
            previousStudent.isNotEmpty &&
            studentId != null &&
            previousStudent != studentId;
        final promote =
            legacy && uploadLegacy && finished && practice && !foreign;
        var lesson = original;
        if (promote && !isDriveUuid(original.id)) {
          lesson = original.copyWith(id: newDriveId());
        }
        final body = saveDriveBody(
          lesson: lesson,
          source: source,
          tz: tz,
          fullRoute: full,
          appVersion: appVersion,
        );
        final hash = driveContentHash(body);
        final previousHash = prev?['content_hash'] as String?;
        final previousState = prev?['sync_state'] as String? ?? 'local';
        final serverLocked = prev?['server_status'] == 'signed';
        final unchangedUpload =
            lesson.id == original.id &&
            previousState == 'uploaded' &&
            previousHash == hash;
        final enqueue =
            !serverLocked &&
            !foreign &&
            finished &&
            practice &&
            !unchangedUpload &&
            (!legacy || promote);
        final syncState = serverLocked
            ? previousState
            : !enqueue && (legacy && !promote)
            ? 'local'
            : !finished
            ? 'local'
            : !practice
            ? 'held'
            : unchangedUpload
            ? 'uploaded'
            : enqueue
            ? 'queued'
            : previousState;

        if (lesson.id != original.id) {
          await txn.delete(
            'outbox',
            where: 'drive_id = ?',
            whereArgs: [original.id],
          );
          await txn.delete('drives', where: 'id = ?', whereArgs: [original.id]);
        }

        await txn.insert('drives', {
          'id': lesson.id,
          'student_id': foreign
              ? previousStudent
              : (studentId ?? previousStudent),
          'payload': jsonEncode(lesson.toJson()),
          'source': source,
          'sync_state': syncState,
          'legacy': (legacy && !promote) ? 1 : 0,
          'server_status': prev?['server_status'],
          'server_minutes': prev?['server_minutes'],
          'server_night_minutes': prev?['server_night_minutes'],
          'signer_name': prev?['signer_name'],
          'signoff_method': prev?['signoff_method'],
          'reason': prev?['reason'],
          'content_hash': enqueue || unchangedUpload ? hash : previousHash,
          'full_route': jsonEncode(
            full.map((point) => point.toJson()).toList(),
          ),
          'tz': tz,
          'updated_at': now,
        }, conflictAlgorithm: ConflictAlgorithm.replace);

        if (!enqueue) continue;
        await _upsertOutbox(txn, lesson.id, 'save', -1, jsonEncode(body));
        final chunks = routeChunks(
          points: full,
          start: lesson.start,
          end: lesson.end!,
        );
        final keepChunks = <int>{-1};
        for (final chunk in chunks) {
          keepChunks.add(chunk.chunkNo);
          await _upsertOutbox(
            txn,
            lesson.id,
            'chunk',
            chunk.chunkNo,
            jsonEncode(chunk.toJson(lesson.id)),
          );
        }
        if (keepChunks.length == 1) {
          await txn.delete(
            'outbox',
            where: "drive_id = ? and op = 'chunk'",
            whereArgs: [lesson.id],
          );
        } else {
          final marks = List.filled(keepChunks.length, '?').join(', ');
          // Skills (100000) and sign (100001) share this table. Drop only
          // route chunks that are no longer in the path.
          await txn.delete(
            'outbox',
            where: "drive_id = ? and op = 'chunk' and chunk_no not in ($marks)",
            whereArgs: [lesson.id, ...keepChunks],
          );
        }
        final pending = Sqflite.firstIntValue(
          await txn.rawQuery(
            "select count(*) from outbox where drive_id = ? and state = 'queued'",
            [lesson.id],
          ),
        );
        if ((pending ?? 0) == 0) {
          await txn.update(
            'drives',
            {'sync_state': 'uploaded'},
            where: 'id = ?',
            whereArgs: [lesson.id],
          );
        }
      }
    });
  }

  Future<void> _upsertOutbox(
    Transaction txn,
    String driveId,
    String op,
    int chunkNo,
    String payload,
  ) async {
    await txn.rawInsert(
      '''
      insert into outbox (drive_id, op, chunk_no, payload, state, attempts, next_attempt_at, last_error)
      values (?, ?, ?, ?, 'queued', 0, 0, null)
      on conflict(drive_id, op, chunk_no) do update set
        payload = excluded.payload,
        state = case
          when outbox.payload = excluded.payload then outbox.state
          else 'queued'
        end,
        attempts = case
          when outbox.payload = excluded.payload then outbox.attempts
          else 0
        end,
        next_attempt_at = case
          when outbox.payload = excluded.payload then outbox.next_attempt_at
          else 0
        end,
        last_error = case
          when outbox.payload = excluded.payload then outbox.last_error
          else null
        end
      ''',
      [driveId, op, chunkNo, payload],
    );
  }

  Future<void> markOutboxDone(int id) async {
    await _db.update(
      'outbox',
      {'state': 'done', 'last_error': null},
      where: 'id = ?',
      whereArgs: [id],
    );
  }

  Future<void> stopQueuedOp(String driveId, String op, String error) async {
    await _db.update(
      'outbox',
      {'state': 'stopped', 'last_error': error},
      where: "drive_id = ? and op = ? and state = 'queued'",
      whereArgs: [driveId, op],
    );
  }

  Future<void> markOutboxStopped(int id, String error) async {
    await _db.update(
      'outbox',
      {'state': 'stopped', 'last_error': error},
      where: 'id = ?',
      whereArgs: [id],
    );
  }

  Future<void> scheduleOutboxRetry({
    required int id,
    required int attempts,
    required int nextAttemptAt,
    required String error,
  }) async {
    await _db.update(
      'outbox',
      {
        'state': 'queued',
        'attempts': attempts,
        'next_attempt_at': nextAttemptAt,
        'last_error': error,
      },
      where: 'id = ?',
      whereArgs: [id],
    );
  }

  Future<void> dropChunks(String driveId) async {
    await _db.delete(
      'outbox',
      where: "drive_id = ? and op = 'chunk'",
      whereArgs: [driveId],
    );
  }

  Future<void> stopDrive(String driveId, String error) async {
    await _db.update(
      'outbox',
      {'state': 'stopped', 'last_error': error},
      where: "drive_id = ? and state = 'queued'",
      whereArgs: [driveId],
    );
    await _db.update(
      'drives',
      {
        'sync_state': 'error',
        'updated_at': DateTime.now().millisecondsSinceEpoch,
      },
      where: 'id = ?',
      whereArgs: [driveId],
    );
  }

  Future<void> enqueueOp(
    String driveId,
    String op,
    int chunkNo,
    String payload,
  ) async {
    await _db.transaction((txn) async {
      await _upsertOutbox(txn, driveId, op, chunkNo, payload);
      await txn.update(
        'drives',
        {
          'sync_state': 'queued',
          'updated_at': DateTime.now().millisecondsSinceEpoch,
        },
        where: 'id = ?',
        whereArgs: [driveId],
      );
    });
  }

  Future<String?> outboxError(String driveId, String op) async {
    final rows = await _db.query(
      'outbox',
      columns: ['last_error', 'state'],
      where: 'drive_id = ? and op = ?',
      whereArgs: [driveId, op],
      limit: 1,
    );
    if (rows.isEmpty) return null;
    if (rows.first['state'] == 'queued') return null;
    return rows.first['last_error'] as String?;
  }

  Future<void> noteServerResult({
    required String driveId,
    required String? serverStatus,
    required int? serverMinutes,
    required int? serverNightMinutes,
    required String? signerName,
    required String? reason,
    required bool uploaded,
    String? signoffMethod,
  }) async {
    final pending = Sqflite.firstIntValue(
      await _db.rawQuery(
        "select count(*) from outbox where drive_id = ? and state = 'queued'",
        [driveId],
      ),
    );
    final syncState = uploaded
        ? (pending == 0 ? 'uploaded' : 'queued')
        : 'queued';
    await _db.update(
      'drives',
      {
        'sync_state': syncState,
        'server_status': serverStatus,
        'server_minutes': serverMinutes,
        'server_night_minutes': serverNightMinutes,
        'signer_name': signerName,
        'reason': reason,
        'signoff_method': ?signoffMethod,
        'updated_at': DateTime.now().millisecondsSinceEpoch,
      },
      where: 'id = ?',
      whereArgs: [driveId],
    );
  }

  /// Apply one row from `my_drives_since`. Queued local edits keep their body.
  Future<void> mergeRemote(Map<String, dynamic> row) async {
    final id = row['id']?.toString();
    if (id == null || id.isEmpty) return;
    final existing = await stored(id);
    final status = row['status']?.toString();
    final minutes = _asInt(row['duration_minutes']);
    final night = _asInt(row['night_minutes']);
    final signer = row['signer_name']?.toString();
    final reason = row['reason']?.toString();
    final method = row['signoff_method']?.toString();
    final labels = row.containsKey('skill_labels')
        ? _stringList(row['skill_labels'])
        : null;
    final now = DateTime.now().millisecondsSinceEpoch;
    if (existing != null) {
      final queued =
          existing.syncState == 'queued' || existing.syncState == 'uploading';
      final next = existing.lesson.copyWith(
        serverStatus: status,
        serverMinutes: minutes,
        serverNightMinutes: night,
        signerName: signer,
        serverReason: reason,
        signoffMethod: method,
        skillLabels: labels,
      );
      await _db.update(
        'drives',
        {
          'payload': jsonEncode(next.toJson()),
          'server_status': status,
          'server_minutes': minutes,
          'server_night_minutes': night,
          'signer_name': signer,
          'signoff_method': method ?? existing.lesson.signoffMethod,
          'reason': reason,
          'updated_at': now,
          if (!queued) 'sync_state': existing.legacy ? 'local' : 'uploaded',
        },
        where: 'id = ?',
        whereArgs: [id],
      );
      return;
    }

    final lesson = _lessonFromRemote(row);
    final source = row['source']?.toString() ?? 'gps';
    final tz = row['tz']?.toString() ?? 'UTC';
    final body = saveDriveBody(
      lesson: lesson,
      source: source,
      tz: tz,
      fullRoute: lesson.route,
    );
    await _db.insert('drives', {
      'id': id,
      'student_id': row['student_id']?.toString(),
      'payload': jsonEncode(lesson.toJson()),
      'source': source,
      'sync_state': 'uploaded',
      'legacy': 0,
      'server_status': status,
      'server_minutes': minutes,
      'server_night_minutes': night,
      'signer_name': signer,
      'signoff_method': method,
      'reason': reason,
      'content_hash': driveContentHash(body),
      'full_route': '[]',
      'tz': tz,
      'updated_at': now,
    });
  }

  Future<void> refreshUploadState(String driveId) async {
    final pending = Sqflite.firstIntValue(
      await _db.rawQuery(
        "select count(*) from outbox where drive_id = ? and state = 'queued'",
        [driveId],
      ),
    );
    if ((pending ?? 1) != 0) return;
    await _db.update(
      'drives',
      {
        'sync_state': 'uploaded',
        'updated_at': DateTime.now().millisecondsSinceEpoch,
      },
      where: "id = ? and sync_state != 'error'",
      whereArgs: [driveId],
    );
  }

  /// Put a finished save back on the queue. Used to prove a replay is idempotent.
  Future<void> requeueSave(String driveId) async {
    await _db.update(
      'outbox',
      {'state': 'queued', 'next_attempt_at': 0},
      where: "drive_id = ? and op = 'save'",
      whereArgs: [driveId],
    );
    await _db.update(
      'drives',
      {'sync_state': 'queued'},
      where: 'id = ?',
      whereArgs: [driveId],
    );
  }

  Lesson _lessonFromRow(Map<String, Object?> row) {
    final lesson = Lesson.fromJson(
      Map<String, dynamic>.from(jsonDecode(row['payload'] as String) as Map),
    );
    return lesson.copyWith(
      serverStatus: row['server_status'] as String? ?? lesson.serverStatus,
      serverMinutes: row['server_minutes'] as int? ?? lesson.serverMinutes,
      serverNightMinutes:
          row['server_night_minutes'] as int? ?? lesson.serverNightMinutes,
      signerName: row['signer_name'] as String? ?? lesson.signerName,
      signoffMethod: row['signoff_method'] as String? ?? lesson.signoffMethod,
      serverReason: row['reason'] as String? ?? lesson.serverReason,
    );
  }

  StoredDrive _storedFromRow(Map<String, Object?> row) {
    final lesson = _lessonFromRow(row);
    return StoredDrive(
      lesson: lesson,
      source: row['source'] as String? ?? 'gps',
      syncState: row['sync_state'] as String? ?? 'local',
      legacy: (row['legacy'] as int? ?? 0) == 1,
      fullRoute: _routeFrom(row) ?? const [],
      tz: row['tz'] as String?,
      contentHash: row['content_hash'] as String?,
      serverStatus: row['server_status'] as String?,
      serverMinutes: row['server_minutes'] as int?,
      serverNightMinutes: row['server_night_minutes'] as int?,
      signerName: row['signer_name'] as String?,
      reason: row['reason'] as String?,
    );
  }

  List<GeoPoint>? _routeFrom(Map<String, Object?>? row) {
    final raw = row?['full_route'] as String?;
    if (raw == null || raw.isEmpty) return null;
    final list = jsonDecode(raw) as List<dynamic>;
    return list.map(GeoPoint.fromJson).toList(growable: false);
  }
}

Lesson _lessonFromRemote(Map<String, dynamic> row) {
  final started = DateTime.parse(row['started_at'].toString()).toLocal();
  final endedRaw = row['ended_at']?.toString();
  final ended = endedRaw == null || endedRaw.isEmpty
      ? null
      : DateTime.parse(endedRaw).toLocal();
  final status = row['status']?.toString();
  final kind = row['kind']?.toString() == 'instruction'
      ? DriveKind.instruction
      : DriveKind.practice;
  return Lesson(
    id: row['id'].toString(),
    start: started,
    end: ended,
    durationSeconds: (_asInt(row['duration_minutes']) ?? 0) * 60,
    nightSeconds: (_asInt(row['night_minutes']) ?? 0) * 60,
    miles: (row['distance_miles'] as num?)?.toDouble() ?? 0,
    meet: row['start_label']?.toString() ?? '',
    endLabel: row['end_label']?.toString() ?? '',
    notes: row['notes']?.toString() ?? '',
    skillLabels: _stringList(row['skill_labels']),
    signoffMethod: row['signoff_method']?.toString(),
    status: status == 'in_progress' ? LessonStatus.inLesson : LessonStatus.done,
    kind: kind,
    serverStatus: status,
    serverMinutes: _asInt(row['duration_minutes']),
    serverNightMinutes: _asInt(row['night_minutes']),
    signerName: row['signer_name']?.toString(),
    serverReason: row['reason']?.toString(),
  );
}

int? _asInt(Object? value) {
  if (value == null) return null;
  if (value is int) return value;
  if (value is num) return value.toInt();
  return int.tryParse(value.toString());
}

List<String> _stringList(Object? raw) {
  if (raw is List) {
    return raw.map((item) => item.toString()).toList(growable: false);
  }
  return const [];
}

OutboxItem _outboxFromRow(Map<String, Object?> row) {
  return OutboxItem(
    id: row['id'] as int,
    driveId: row['drive_id'] as String,
    op: row['op'] as String,
    chunkNo: row['chunk_no'] as int,
    payload: row['payload'] as String,
    state: row['state'] as String,
    attempts: row['attempts'] as int? ?? 0,
    nextAttemptAt: row['next_attempt_at'] as int? ?? 0,
  );
}
