import 'dart:convert';

import '../models/geo_point.dart';
import '../models/lesson.dart';
import 'polyline.dart';

/// Matches `apps/mobile/pubspec.yaml`. Sent as `app_version` on save_drive.
const kPhoneAppVersion = '1.0.0+1';

/// Points per `drive_route_chunks` row. The table allows up to 2000.
const kRouteChunkSize = 500;

double roundMiles(double miles) {
  final rounded = (miles * 10).round() / 10.0;
  if (rounded < 0) return 0;
  if (rounded >= 2000) return 1999.9;
  return rounded;
}

String clipText(String value, int max) {
  if (value.length <= max) return value;
  return value.substring(0, max);
}

/// Body stored in the outbox. `student_id` is added at flush time.
Map<String, dynamic> saveDriveBody({
  required Lesson lesson,
  required String source,
  required String tz,
  required List<GeoPoint> fullRoute,
  String appVersion = kPhoneAppVersion,
}) {
  final line = encodePolyline(lesson.route);
  return {
    'id': lesson.id,
    'started_at': lesson.start.toUtc().toIso8601String(),
    'ended_at': lesson.end?.toUtc().toIso8601String(),
    'tz': tz,
    'source': source,
    'kind': 'practice',
    'distance_miles': roundMiles(lesson.miles),
    'route_polyline': line.isEmpty ? null : line,
    'route_point_count': fullRoute.length,
    'start_label': clipText(lesson.meet, 120),
    'end_label': clipText(lesson.endLabel, 120),
    'notes': clipText(lesson.notes, 2000),
    'app_version': clipText(appVersion, 80),
  };
}

String driveContentHash(Map<String, dynamic> body) => jsonEncode(body);

class RouteChunkDraft {
  const RouteChunkDraft({
    required this.chunkNo,
    required this.polyline,
    required this.pointCount,
    required this.firstAt,
    required this.lastAt,
  });

  final int chunkNo;
  final String polyline;
  final int pointCount;
  final DateTime firstAt;
  final DateTime lastAt;

  Map<String, dynamic> toJson(String driveId) => {
    'drive_id': driveId,
    'chunk_no': chunkNo,
    'polyline': polyline,
    'point_count': pointCount,
    'first_at': firstAt.toUtc().toIso8601String(),
    'last_at': lastAt.toUtc().toIso8601String(),
  };
}

/// Split a drive's full GPS path into chunks of [kRouteChunkSize].
/// Times are spread evenly from [start] to [end]; points have no clock of their own.
List<RouteChunkDraft> routeChunks({
  required List<GeoPoint> points,
  required DateTime start,
  required DateTime end,
}) {
  if (points.isEmpty) return const [];
  final drafts = <RouteChunkDraft>[];
  for (var offset = 0; offset < points.length; offset += kRouteChunkSize) {
    final endIndex = offset + kRouteChunkSize < points.length
        ? offset + kRouteChunkSize
        : points.length;
    final slice = points.sublist(offset, endIndex);
    final line = encodePolyline(slice);
    if (line.isEmpty) continue;
    final lastPoint = endIndex - 1;
    drafts.add(
      RouteChunkDraft(
        chunkNo: offset ~/ kRouteChunkSize,
        polyline: line,
        pointCount: slice.length,
        firstAt: _pointTime(offset, points.length, start, end),
        lastAt: _pointTime(lastPoint, points.length, start, end),
      ),
    );
  }
  return drafts;
}

DateTime _pointTime(int index, int total, DateTime start, DateTime end) {
  final a = start.toUtc();
  final b = end.toUtc();
  if (total <= 1 || !b.isAfter(a)) return a;
  final span = b.millisecondsSinceEpoch - a.millisecondsSinceEpoch;
  final ms = a.millisecondsSinceEpoch + (span * index / (total - 1)).round();
  final at = DateTime.fromMillisecondsSinceEpoch(ms, isUtc: true);
  if (at.isBefore(a)) return a;
  return at;
}
