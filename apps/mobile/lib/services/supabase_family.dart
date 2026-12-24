import 'package:supabase_flutter/supabase_flutter.dart';

import 'cloud_sync.dart';
import 'family_api.dart';

/// Family calls against the signed-in Supabase session.
class SupabaseFamilyApi implements FamilyApi {
  SupabaseFamilyApi({CloudSync? cloud}) : _cloud = cloud ?? CloudSync.instance;

  final CloudSync _cloud;

  SupabaseClient get _client {
    final client = _cloud.client;
    if (client == null) {
      throw FamilyFailure('Sign in to see the family page.');
    }
    return client;
  }

  @override
  Future<FamilyDetail> detail(String studentId) async {
    try {
      final raw = await _client
          .from('students')
          .select(
            'instructor_id, schools(name, phone, timezone, default_lesson_minutes)',
          )
          .eq('id', studentId)
          .maybeSingle();
      if (raw == null) return const FamilyDetail();
      return parseDetail(familyMap(raw));
    } on PostgrestException catch (error) {
      throw FamilyFailure(error.message);
    }
  }

  @override
  Future<FamilyProgress> progress(String studentId) async {
    final raw = await _rpc('student_rule_progress', {
      'p_student_id': studentId,
    });
    return parseProgress(raw);
  }

  @override
  Future<FamilyDrivePage> pendingDrives(
    String studentId, {
    FamilyDriveCursor? before,
    int limit = 50,
  }) {
    return _guard(() async {
      final raw = await _client.rpc(
        'family_pending_drives',
        params: {
          'p_student_id': studentId,
          'p_before_started_at': before?.startedAt.toUtc().toIso8601String(),
          'p_before_id': before?.id,
          'p_limit': limit,
        },
      );
      final rows = familyRows(raw).map(parseDrive).toList();
      return FamilyDrivePage(rows: rows, hasMore: rows.length >= limit);
    });
  }

  @override
  Future<void> signDrive(String driveId) async {
    await _rpc('sign_drive', {
      'p_drive_id': driveId,
      'p_method': 'family_account',
      'p_supervisor_id': null,
      'p_initials': null,
      'p_device': {'client': 'family_app'},
    });
  }

  @override
  Future<void> rejectDrive(String driveId, String reason) {
    final issue = rejectReasonIssue(reason);
    if (issue != null) return Future.error(FamilyFailure(issue));
    return _guard(() async {
      await _client.rpc(
        'reject_drive',
        params: {'p_drive_id': driveId, 'p_reason': reason.trim()},
      );
    });
  }

  @override
  Future<List<SkillSeen>> skills(String studentId) {
    return _guard(() async {
      final raw = await _client.rpc(
        'student_skill_progress',
        params: {'p_student_id': studentId},
      );
      return familyRows(raw).map(parseSkill).toList();
    });
  }

  @override
  Future<List<UpcomingLesson>> upcomingLessons(String studentId) {
    return _guard(() async {
      final raw = await _client.rpc(
        'my_upcoming_lessons',
        params: {'p_student_id': studentId},
      );
      return familyRows(raw).map(parseLesson).toList();
    });
  }

  @override
  Future<void> requestLesson(LessonRequest request) {
    return _guard(() async {
      await _client.rpc(
        'request_slot',
        params: {
          'p_school_id': request.schoolId,
          'p_student_id': request.studentId,
          'p_instructor_id': request.instructorId,
          'p_start': request.startAt.toUtc().toIso8601String(),
          'p_end': request.endAt.toUtc().toIso8601String(),
          'p_meet': request.meet,
          'p_note': request.note,
        },
      );
    });
  }

  @override
  Future<FamilyInvite> createInvite(String studentId, String email) async {
    final issue = inviteEmailIssue(email);
    if (issue != null) throw FamilyFailure(issue);
    final raw = await _rpc('create_family_invite', {
      'p_student_id': studentId,
      'p_relationship': 'parent',
      'p_max_uses': 2,
      'p_email': email.trim().isEmpty ? null : email.trim(),
    });
    final invite = parseInvite(raw);
    if (invite.code.isEmpty) {
      throw FamilyFailure('The invite did not come back. Try again.');
    }
    return invite;
  }

  @override
  Future<List<FamilyInvoice>> invoices(String studentId) {
    return _guard(() async {
      final raw = await _client
          .from('invoices')
          .select(
            'id, doc_number, txn_date, status, total_cents, balance_cents',
          )
          .eq('student_id', studentId)
          .order('txn_date', ascending: false)
          .limit(100);
      return familyRows(raw).map(parseInvoice).toList();
    });
  }

  @override
  Future<FamilyExport> exportReport(
    String studentId,
    FamilyExportKind kind,
  ) async {
    final body = switch (kind) {
      FamilyExportKind.stateLog => {
        'student_id': studentId,
        'format': 'pdf',
        'layout': 'state',
      },
      FamilyExportKind.hoursReport => {
        'student_id': studentId,
        'format': 'pdf',
        'layout': 'report',
      },
      FamilyExportKind.csv => {
        'student_id': studentId,
        'format': 'csv',
        'layout': 'report',
      },
    };
    try {
      final result = await _client.functions.invoke(
        'export-report',
        body: body,
      );
      final data = result.data;
      final url = data is Map ? data['url']?.toString() : null;
      if (url != null && url.isNotEmpty) {
        return FamilyExport(ok: true, url: url);
      }
      return const FamilyExport(
        ok: false,
        message: 'The report did not include a download link.',
      );
    } on FunctionException catch (error) {
      final missing =
          error.status == 404 ||
          error.reasonPhrase?.contains('not found') == true;
      if (missing) {
        return const FamilyExport(
          ok: false,
          message:
              'Downloads open when the report service is on. Ask the school if this stays unavailable.',
        );
      }
      final details = error.details;
      if (details is Map && details['error'] is String) {
        return FamilyExport(ok: false, message: details['error'] as String);
      }
      return FamilyExport(
        ok: false,
        message: error.reasonPhrase ?? 'The report could not be prepared.',
      );
    } catch (error) {
      return FamilyExport(ok: false, message: error.toString());
    }
  }

  Future<T> _guard<T>(Future<T> Function() body) async {
    try {
      return await body();
    } on PostgrestException catch (error) {
      throw FamilyFailure(error.message);
    }
  }

  Future<Map<String, dynamic>> _rpc(
    String name,
    Map<String, dynamic> params,
  ) async {
    try {
      final raw = await _client.rpc(name, params: params);
      return familyMap(raw);
    } on PostgrestException catch (error) {
      throw FamilyFailure(error.message);
    }
  }
}
