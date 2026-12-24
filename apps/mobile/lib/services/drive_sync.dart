import 'dart:convert';

import 'package:supabase_flutter/supabase_flutter.dart';

import 'cloud_sync.dart';
import 'drive_database.dart';
import 'drive_signoff.dart';
import 'lesson_store.dart';

/// A save or chunk the server refused for good. The phone stops retrying it.
const _terminalCodes = {'42501', '22023', 'P0002'};

class DriveSyncException implements Exception {
  DriveSyncException(this.code, this.message, {this.network = false});

  final String? code;
  final String message;
  final bool network;

  @override
  String toString() => message;
}

class SaveDriveResult {
  const SaveDriveResult({required this.status, required this.body});

  final String status;
  final Map<String, dynamic> body;

  bool get locked => status == 'locked';
}

abstract class DriveTransport {
  bool get isReady;

  Future<SaveDriveResult> saveDrive(Map<String, dynamic> payload);

  Future<void> uploadChunk(Map<String, dynamic> payload);

  Future<List<Map<String, dynamic>>> drivesSince({
    required String studentId,
    required String? since,
    required String? afterId,
    int limit = 200,
  });

  Future<void> setDriveSkills(String driveId, List<String> skillIds);

  Future<void> signDrive(Map<String, dynamic> payload);

  Future<List<DriveSkill>> skillProgress(String studentId);
}

class CloudDriveTransport implements DriveTransport {
  @override
  bool get isReady => CloudSync.instance.isReady;

  SupabaseClient get _client {
    final client = CloudSync.instance.client;
    if (client == null) {
      throw DriveSyncException(null, 'Cloud sync is off', network: true);
    }
    return client;
  }

  @override
  Future<SaveDriveResult> saveDrive(Map<String, dynamic> payload) async {
    try {
      final raw = await _client.rpc('save_drive', params: {'p': payload});
      if (raw is! Map) {
        throw DriveSyncException(
          null,
          'save_drive returned no row',
          network: true,
        );
      }
      final body = Map<String, dynamic>.from(raw);
      return SaveDriveResult(
        status: body['status']?.toString() ?? 'saved',
        body: body,
      );
    } on PostgrestException catch (error) {
      throw DriveSyncException(error.code, error.message);
    } on DriveSyncException {
      rethrow;
    } catch (error) {
      throw DriveSyncException(null, error.toString(), network: true);
    }
  }

  @override
  Future<void> uploadChunk(Map<String, dynamic> payload) async {
    try {
      await _client.from('drive_route_chunks').insert({
        'drive_id': payload['drive_id'],
        'chunk_no': payload['chunk_no'],
        'polyline': payload['polyline'],
        'point_count': payload['point_count'],
        'first_at': payload['first_at'],
        'last_at': payload['last_at'],
      });
    } on PostgrestException catch (error) {
      // The chunk table rejects updates. A second insert of the same chunk is success.
      if (error.code == '23505') return;
      throw DriveSyncException(error.code, error.message);
    } on DriveSyncException {
      rethrow;
    } catch (error) {
      throw DriveSyncException(null, error.toString(), network: true);
    }
  }

  @override
  Future<List<Map<String, dynamic>>> drivesSince({
    required String studentId,
    required String? since,
    required String? afterId,
    int limit = 200,
  }) async {
    try {
      final raw = await _client.rpc(
        'my_drives_since',
        params: {
          'p_student_id': studentId,
          'p_since': since,
          'p_limit': limit,
          'p_after_id': afterId,
        },
      );
      if (raw is! List) return const [];
      return raw
          .whereType<Map>()
          .map((row) => Map<String, dynamic>.from(row))
          .toList();
    } on PostgrestException catch (error) {
      throw DriveSyncException(error.code, error.message);
    } on DriveSyncException {
      rethrow;
    } catch (error) {
      throw DriveSyncException(null, error.toString(), network: true);
    }
  }

  @override
  Future<void> setDriveSkills(String driveId, List<String> skillIds) async {
    try {
      await _client.rpc(
        'set_drive_skills',
        params: {'p_drive_id': driveId, 'p_skill_ids': skillIds},
      );
    } on PostgrestException catch (error) {
      throw DriveSyncException(error.code, error.message);
    } on DriveSyncException {
      rethrow;
    } catch (error) {
      throw DriveSyncException(null, error.toString(), network: true);
    }
  }

  @override
  Future<void> signDrive(Map<String, dynamic> payload) async {
    try {
      await _client.rpc(
        'sign_drive',
        params: {
          'p_drive_id': payload['drive_id'],
          'p_method': payload['method'],
          'p_supervisor_id': payload['supervisor_id'],
          'p_initials': payload['initials'],
          'p_device': {'platform': 'phone'},
        },
      );
    } on PostgrestException catch (error) {
      throw DriveSyncException(error.code, error.message);
    } on DriveSyncException {
      rethrow;
    } catch (error) {
      throw DriveSyncException(null, error.toString(), network: true);
    }
  }

  @override
  Future<List<DriveSkill>> skillProgress(String studentId) async {
    try {
      final raw = await _client.rpc(
        'student_skill_progress',
        params: {'p_student_id': studentId},
      );
      if (raw is! List) return const [];
      return raw
          .whereType<Map>()
          .map((row) {
            final map = Map<String, dynamic>.from(row);
            return DriveSkill(
              id: map['skill_id'].toString(),
              label: map['label']?.toString() ?? '',
            );
          })
          .where((skill) => skill.label.isNotEmpty)
          .toList();
    } on PostgrestException catch (error) {
      throw DriveSyncException(error.code, error.message);
    } on DriveSyncException {
      rethrow;
    } catch (error) {
      throw DriveSyncException(null, error.toString(), network: true);
    }
  }
}

/// Uploads the outbox, then can pull drives changed on the web.
class DriveSync {
  DriveSync({
    required this.store,
    DriveTransport? transport,
    DateTime Function()? now,
  }) : _transport = transport ?? CloudDriveTransport(),
       now = now ?? DateTime.now;

  final LessonStore store;
  final DriveTransport _transport;
  DateTime Function() now;

  Future<void> bindStudent(String studentId) async {
    final db = await store.database;
    if (db == null) return;
    await db.setMeta(studentIdMetaKey, studentId);
  }

  /// Send queued saves and chunks. [force] ignores the backoff timer.
  ///
  /// No student id, or cloud not ready, leaves the queue alone.
  /// The first network error stops the pass so one outage does not burn every drive.
  Future<void> flush({bool force = false}) async {
    if (!_transport.isReady) return;
    final db = await store.database;
    if (db == null) return;
    final studentId = await db.meta(studentIdMetaKey);
    if (studentId == null || studentId.isEmpty) return;

    final items = await db.pendingOutbox(
      force: force,
      nowMs: now().millisecondsSinceEpoch,
    );
    for (final item in items) {
      if (item.op != 'save' && !await db.saveDone(item.driveId)) continue;
      try {
        if (item.op == 'save') {
          final payload = Map<String, dynamic>.from(
            jsonDecode(item.payload) as Map,
          );
          payload['student_id'] = studentId;
          final result = await _transport.saveDrive(payload);
          await db.markOutboxDone(item.id);
          if (result.locked) await db.dropChunks(item.driveId);
          await db.noteServerResult(
            driveId: item.driveId,
            serverStatus:
                result.body['drive_status']?.toString() ?? result.status,
            serverMinutes: _asInt(result.body['duration_minutes']),
            serverNightMinutes: _asInt(result.body['night_minutes']),
            signerName: result.body['signer_name']?.toString(),
            reason: result.body['reason']?.toString(),
            uploaded: true,
          );
        } else if (item.op == 'skills') {
          final payload = Map<String, dynamic>.from(
            jsonDecode(item.payload) as Map,
          );
          final ids = _stringList(payload['skill_ids']);
          await _transport.setDriveSkills(item.driveId, ids);
          await db.markOutboxDone(item.id);
          await db.refreshUploadState(item.driveId);
        } else if (item.op == 'sign') {
          final payload = Map<String, dynamic>.from(
            jsonDecode(item.payload) as Map,
          );
          await _transport.signDrive(payload);
          await db.markOutboxDone(item.id);
          final stored = await db.stored(item.driveId);
          await db.noteServerResult(
            driveId: item.driveId,
            serverStatus: 'signed',
            serverMinutes: stored?.serverMinutes,
            serverNightMinutes: stored?.serverNightMinutes,
            signerName:
                payload['signer_name']?.toString() ?? stored?.signerName,
            reason: stored?.reason,
            uploaded: true,
            signoffMethod: payload['method']?.toString(),
          );
        } else {
          final payload = Map<String, dynamic>.from(
            jsonDecode(item.payload) as Map,
          );
          await _transport.uploadChunk(payload);
          await db.markOutboxDone(item.id);
          await db.refreshUploadState(item.driveId);
        }
      } on DriveSyncException catch (error) {
        if (item.op == 'sign' && error.code == '22023') {
          await db.markOutboxStopped(item.id, error.message);
          continue;
        }
        if (item.op == 'skills' &&
            error.code == '42501' &&
            error.message.contains('signed and locked')) {
          await db.markOutboxDone(item.id);
          continue;
        }
        if (item.op == 'skills' && _terminalCodes.contains(error.code)) {
          await db.markOutboxStopped(item.id, error.message);
          await db.stopQueuedOp(item.driveId, 'sign', error.message);
          continue;
        }
        if (_terminalCodes.contains(error.code)) {
          await db.stopDrive(item.driveId, '${error.code}: ${error.message}');
          continue;
        }
        final attempts = item.attempts + 1;
        await db.scheduleOutboxRetry(
          id: item.id,
          attempts: attempts,
          nextAttemptAt: now().millisecondsSinceEpoch + _backoffMs(attempts),
          error: error.message,
        );
        return;
      }
    }
  }

  /// Queue skills, then an optional signature, after the drive save.
  Future<void> queueSignoff({
    required String driveId,
    required List<String> skillIds,
    Map<String, dynamic>? sign,
  }) async {
    final db = await store.database;
    if (db == null) return;
    await db.enqueueOp(
      driveId,
      'skills',
      skillsOutboxChunk,
      jsonEncode({'drive_id': driveId, 'skill_ids': skillIds}),
    );
    if (sign == null) return;
    await db.enqueueOp(driveId, 'sign', signOutboxChunk, jsonEncode(sign));
  }

  Future<List<DriveSkill>> skillProgress(String studentId) {
    return _transport.skillProgress(studentId);
  }

  /// Pull drives and sign-off changes newer than the last cursor.
  Future<void> pull() async {
    if (!_transport.isReady) return;
    final db = await store.database;
    if (db == null) return;
    final studentId = await db.meta(studentIdMetaKey);
    if (studentId == null || studentId.isEmpty) return;

    var since = await db.meta(pullSinceMetaKey);
    var afterId = await db.meta(pullAfterIdMetaKey);
    try {
      while (true) {
        final page = await _transport.drivesSince(
          studentId: studentId,
          since: since,
          afterId: afterId,
        );
        if (page.isEmpty) break;
        for (final row in page) {
          await db.mergeRemote(row);
        }
        final last = page.last;
        since = last['updated_at']?.toString();
        afterId = last['id']?.toString();
        if (page.length < 200) break;
      }
    } on DriveSyncException {
      return;
    }
    if (since != null && since.isNotEmpty) {
      await db.setMeta(pullSinceMetaKey, since);
    }
    if (afterId != null && afterId.isNotEmpty) {
      await db.setMeta(pullAfterIdMetaKey, afterId);
    }
  }
}

int _backoffMs(int attempts) {
  const steps = <int>[
    30 * 1000,
    2 * 60 * 1000,
    10 * 60 * 1000,
    60 * 60 * 1000,
    6 * 60 * 60 * 1000,
  ];
  final index = attempts <= 1 ? 0 : attempts - 1;
  if (index >= steps.length) return steps.last;
  return steps[index];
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
