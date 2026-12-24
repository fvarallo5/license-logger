import 'package:intl/intl.dart';
import 'package:timezone/data/latest.dart' as tzdata;
import 'package:timezone/timezone.dart' as tz;

// Family page reads and writes. The same calls the `/family` web page uses,
// plus upcoming lessons. Tests pass a fake. The live app uses Supabase.

class FamilyFailure implements Exception {
  FamilyFailure(this.message);

  final String message;

  @override
  String toString() => message;
}

class FamilyDetail {
  const FamilyDetail({
    this.instructorId,
    this.schoolName,
    this.schoolPhone,
    this.timeZone = 'UTC',
    this.defaultMinutes = 60,
  });

  final String? instructorId;
  final String? schoolName;
  final String? schoolPhone;
  final String timeZone;
  final int defaultMinutes;

  bool get hasSchool => schoolName != null && schoolName!.trim().isNotEmpty;
  bool get hasInstructor =>
      instructorId != null && instructorId!.trim().isNotEmpty;
}

class HourRow {
  const HourRow({
    required this.label,
    required this.creditedMinutes,
    required this.requiredMinutes,
    required this.pendingMinutes,
  });

  final String label;
  final int creditedMinutes;
  final int requiredMinutes;
  final int pendingMinutes;
}

class ProgressSection {
  const ProgressSection({this.title, required this.rows});

  /// Null for the top requirements. A stage name otherwise.
  final String? title;
  final List<HourRow> rows;
}

class FamilyProgress {
  const FamilyProgress({
    required this.ruleLabel,
    required this.allMet,
    required this.stillNeeded,
    required this.sections,
  });

  final String? ruleLabel;
  final bool allMet;
  final List<String> stillNeeded;
  final List<ProgressSection> sections;

  bool get hasRule => ruleLabel != null && ruleLabel!.isNotEmpty;

  bool get waitingOnSignature => sections
      .expand((section) => section.rows)
      .any((row) => row.pendingMinutes > 0);
}

class FamilyDriveCursor {
  const FamilyDriveCursor({required this.startedAt, required this.id});

  final DateTime startedAt;
  final String id;
}

class FamilyDrive {
  const FamilyDrive({
    required this.id,
    required this.startedAt,
    required this.durationMinutes,
    required this.nightMinutes,
    required this.miles,
    required this.skills,
    this.supervisorName,
    this.manual = false,
  });

  final String id;
  final DateTime startedAt;
  final int durationMinutes;
  final int nightMinutes;
  final double miles;
  final String? supervisorName;
  final List<String> skills;
  final bool manual;
}

class FamilyDrivePage {
  const FamilyDrivePage({required this.rows, required this.hasMore});

  final List<FamilyDrive> rows;
  final bool hasMore;
}

class SkillSeen {
  const SkillSeen({
    required this.label,
    required this.times,
    this.lastPracticed,
  });

  final String label;
  final int times;
  final DateTime? lastPracticed;

  bool get seen => times > 0;
}

class UpcomingLesson {
  const UpcomingLesson({
    required this.id,
    required this.start,
    required this.end,
    required this.kind,
    required this.status,
    required this.meet,
    required this.topic,
    required this.pickup,
    required this.instructorName,
    required this.timeZone,
  });

  final String id;
  final DateTime start;
  final DateTime end;
  final String kind;
  final String status;
  final String meet;
  final String topic;
  final String pickup;
  final String instructorName;
  final String timeZone;
}

class FamilyInvoice {
  const FamilyInvoice({
    required this.id,
    required this.txnDate,
    required this.status,
    required this.totalCents,
    required this.balanceCents,
    this.docNumber,
  });

  final String id;
  final String? docNumber;
  final String txnDate;
  final String status;
  final int totalCents;
  final int balanceCents;

  bool get countsTowardDue => status != 'void';
}

class FamilyInvite {
  const FamilyInvite({required this.code, this.expiresAt});

  final String code;
  final String? expiresAt;
}

enum FamilyExportKind { stateLog, hoursReport, csv }

class FamilyExport {
  const FamilyExport({required this.ok, this.url, this.message});

  final bool ok;
  final String? url;
  final String? message;
}

class LessonRequest {
  const LessonRequest({
    required this.schoolId,
    required this.studentId,
    required this.instructorId,
    required this.startAt,
    required this.endAt,
    required this.meet,
    required this.note,
  });

  final String schoolId;
  final String studentId;
  final String instructorId;
  final DateTime startAt;
  final DateTime endAt;
  final String meet;
  final String note;
}

abstract class FamilyApi {
  Future<FamilyDetail> detail(String studentId);

  Future<FamilyProgress> progress(String studentId);

  Future<FamilyDrivePage> pendingDrives(
    String studentId, {
    FamilyDriveCursor? before,
    int limit = 50,
  });

  Future<void> signDrive(String driveId);

  Future<void> rejectDrive(String driveId, String reason);

  Future<List<SkillSeen>> skills(String studentId);

  Future<List<UpcomingLesson>> upcomingLessons(String studentId);

  Future<void> requestLesson(LessonRequest request);

  Future<FamilyInvite> createInvite(String studentId, String email);

  Future<List<FamilyInvoice>> invoices(String studentId);

  Future<FamilyExport> exportReport(String studentId, FamilyExportKind kind);
}

/// Minutes as hours with at most one decimal ("12", "12.5").
String hoursText(int minutes) {
  final tenths = (minutes * 10 / 60).round();
  final whole = tenths ~/ 10;
  final fraction = tenths % 10;
  if (fraction == 0) return '$whole';
  return '$whole.$fraction';
}

/// `$1,234.50`. Whole cents only.
String formatCents(int cents) {
  final sign = cents < 0 ? '-' : '';
  final abs = cents.abs();
  final dollars = abs ~/ 100;
  final rem = (abs % 100).toString().padLeft(2, '0');
  return '$sign\$${_group(dollars)}.$rem';
}

String _group(int value) {
  final raw = '$value';
  final out = StringBuffer();
  for (var i = 0; i < raw.length; i++) {
    if (i > 0 && (raw.length - i) % 3 == 0) out.write(',');
    out.write(raw[i]);
  }
  return out.toString();
}

int owedCents(Iterable<FamilyInvoice> rows) {
  var total = 0;
  for (final row in rows) {
    if (!row.countsTowardDue) continue;
    total += row.balanceCents;
  }
  return total;
}

String? rejectReasonIssue(String raw) {
  if (raw.trim().length < 3) {
    return 'Enter a reason of at least 3 characters.';
  }
  return null;
}

String? inviteEmailIssue(String raw) {
  final email = raw.trim();
  if (email.isEmpty) return null;
  if (!email.contains('@') || email.startsWith('@') || email.endsWith('@')) {
    return 'Enter an email address, or leave it blank.';
  }
  return null;
}

String milesText(double miles) => miles.toStringAsFixed(1);

String lessonKindLabel(String kind) {
  return switch (kind) {
    'btw' => 'Behind the wheel',
    'observation' => 'Observation',
    _ => kind.replaceAll('_', ' '),
  };
}

String lessonStatusLabel(String status) {
  return switch (status) {
    'booked' => 'Booked',
    'confirmed' => 'Confirmed',
    'in_lesson' => 'In lesson',
    'taught' => 'Taught',
    'cancelled' => 'Cancelled',
    'canceled' => 'Cancelled',
    'no_show' => 'No show',
    _ => status.replaceAll('_', ' '),
  };
}

String meetLabel(String meet) {
  return switch (meet) {
    'lot' => 'At the lot',
    'pickup' => 'Pickup',
    _ => meet.replaceAll('_', ' '),
  };
}

String invoiceStatusLabel(String status) {
  return switch (status) {
    'open' => 'Open',
    'partially_paid' => 'Partially paid',
    'paid' => 'Paid',
    'void' => 'Void',
    'draft' => 'Draft',
    _ => status.replaceAll('_', ' '),
  };
}

bool _zonesReady = false;

void ensureTimeZones() {
  if (_zonesReady) return;
  tzdata.initializeTimeZones();
  _zonesReady = true;
}

/// Wall-clock time in [zone] as UTC.
DateTime wallToUtc({
  required int year,
  required int month,
  required int day,
  required int hour,
  required int minute,
  required String zone,
}) {
  ensureTimeZones();
  final loc = tz.getLocation(zone);
  return tz.TZDateTime(loc, year, month, day, hour, minute).toUtc();
}

String formatSchoolTime(DateTime instant, String zone) {
  try {
    ensureTimeZones();
    final local = tz.TZDateTime.from(instant.toUtc(), tz.getLocation(zone));
    return DateFormat('EEE, MMM d, y · h:mm a').format(local);
  } catch (_) {
    return '${DateFormat('EEE, MMM d, y · h:mm a').format(instant.toUtc())} UTC';
  }
}

String formatSchoolRange(DateTime start, DateTime end, String zone) {
  return '${formatSchoolTime(start, zone)} – ${DateFormat('h:mm a').format(_inZone(end, zone))}';
}

DateTime _inZone(DateTime instant, String zone) {
  try {
    ensureTimeZones();
    return tz.TZDateTime.from(instant.toUtc(), tz.getLocation(zone));
  } catch (_) {
    return instant.toUtc();
  }
}

FamilyProgress parseProgress(Map<String, dynamic> raw) {
  final rule = raw['rule'];
  String? label;
  if (rule is Map && rule['label'] != null) {
    label = rule['label'].toString();
  }
  final needed = <String>[];
  final still = raw['still_needed'];
  if (still is List) {
    for (final item in still) {
      final text = item.toString().trim();
      if (text.isNotEmpty) needed.add(text);
    }
  }
  final sections = <ProgressSection>[
    ProgressSection(rows: _rows(raw['requirements'])),
  ];
  final stages = raw['stages'];
  if (stages is List) {
    for (final stage in stages) {
      if (stage is! Map) continue;
      sections.add(
        ProgressSection(
          title: stage['label']?.toString() ?? '',
          rows: _rows(stage['requirements']),
        ),
      );
    }
  }
  return FamilyProgress(
    ruleLabel: label,
    allMet: raw['all_met'] == true,
    stillNeeded: needed,
    sections: sections.where((section) => section.rows.isNotEmpty).toList(),
  );
}

List<HourRow> _rows(dynamic raw) {
  if (raw is! List) return const [];
  final rows = <HourRow>[];
  for (final item in raw) {
    if (item is! Map) continue;
    final label = (item['label'] ?? item['key'] ?? '').toString();
    rows.add(
      HourRow(
        label: label,
        creditedMinutes: _int(item['credited_minutes']),
        requiredMinutes: _int(item['required_minutes']),
        pendingMinutes: _int(item['pending_minutes']),
      ),
    );
  }
  return rows;
}

FamilyDrive parseDrive(Map<String, dynamic> raw) {
  final started = DateTime.parse(raw['started_at'].toString()).toUtc();
  return FamilyDrive(
    id: raw['drive_id'].toString(),
    startedAt: started,
    durationMinutes: _int(raw['duration_minutes']),
    nightMinutes: _int(raw['night_minutes']),
    miles: _double(raw['distance_miles']),
    supervisorName: _blank(raw['supervisor_name']),
    skills: _strings(raw['skill_labels']),
    manual: raw['manual'] == true,
  );
}

SkillSeen parseSkill(Map<String, dynamic> raw) {
  return SkillSeen(
    label: raw['label']?.toString() ?? '',
    times: _int(raw['times_practiced']),
    lastPracticed: _date(raw['last_practiced']),
  );
}

UpcomingLesson parseLesson(Map<String, dynamic> raw) {
  return UpcomingLesson(
    id: raw['lesson_id'].toString(),
    start: DateTime.parse(raw['start_at'].toString()).toUtc(),
    end: DateTime.parse(raw['end_at'].toString()).toUtc(),
    kind: raw['kind']?.toString() ?? '',
    status: raw['status']?.toString() ?? '',
    meet: raw['meet']?.toString() ?? '',
    topic: raw['topic']?.toString() ?? '',
    pickup: raw['pickup']?.toString() ?? '',
    instructorName: raw['instructor_name']?.toString() ?? '',
    timeZone: raw['timezone']?.toString().trim().isNotEmpty == true
        ? raw['timezone'].toString()
        : 'UTC',
  );
}

FamilyInvoice parseInvoice(Map<String, dynamic> raw) {
  return FamilyInvoice(
    id: raw['id'].toString(),
    docNumber: _blank(raw['doc_number']),
    txnDate: raw['txn_date']?.toString() ?? '',
    status: raw['status']?.toString() ?? '',
    totalCents: _int(raw['total_cents']),
    balanceCents: _int(raw['balance_cents']),
  );
}

FamilyInvite parseInvite(Map<String, dynamic> raw) {
  return FamilyInvite(
    code: raw['code']?.toString() ?? '',
    expiresAt: _blank(raw['expires_at']),
  );
}

FamilyDetail parseDetail(Map<String, dynamic> raw, {String? schoolName}) {
  final school = raw['schools'];
  Map<String, dynamic>? row;
  if (school is Map) {
    row = Map<String, dynamic>.from(school);
  } else if (school is List && school.isNotEmpty && school.first is Map) {
    row = Map<String, dynamic>.from(school.first as Map);
  }
  final minutes = _int(row?['default_lesson_minutes']);
  return FamilyDetail(
    instructorId: _blank(raw['instructor_id']),
    schoolName: _blank(row?['name']) ?? schoolName,
    schoolPhone: _blank(row?['phone']),
    timeZone: _blank(row?['timezone']) ?? 'UTC',
    defaultMinutes: minutes > 0 ? minutes : 60,
  );
}

int _int(dynamic value) {
  if (value is int) return value;
  if (value is num) return value.round();
  return int.tryParse('${value ?? ''}') ?? 0;
}

double _double(dynamic value) {
  if (value is num) return value.toDouble();
  return double.tryParse('${value ?? ''}') ?? 0;
}

String? _blank(dynamic value) {
  final text = value?.toString().trim() ?? '';
  if (text.isEmpty || text == 'null') return null;
  return text;
}

List<String> _strings(dynamic value) {
  if (value is! List) return const [];
  return value
      .map((item) => item.toString().trim())
      .where((item) => item.isNotEmpty)
      .toList();
}

DateTime? _date(dynamic value) {
  final text = value?.toString() ?? '';
  if (text.length < 10) return null;
  final parts = text.substring(0, 10).split('-');
  if (parts.length != 3) return null;
  final year = int.tryParse(parts[0]);
  final month = int.tryParse(parts[1]);
  final day = int.tryParse(parts[2]);
  if (year == null || month == null || day == null) return null;
  return DateTime(year, month, day);
}

Map<String, dynamic> familyMap(dynamic raw) {
  if (raw is Map<String, dynamic>) return raw;
  if (raw is Map) return Map<String, dynamic>.from(raw);
  return {};
}

List<Map<String, dynamic>> familyRows(dynamic raw) {
  if (raw is! List) return const [];
  return raw.map(familyMap).toList();
}
