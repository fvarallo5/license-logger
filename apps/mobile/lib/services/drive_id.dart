import 'dart:math';

final _driveUuid = RegExp(
  r'^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$',
);

/// True when [id] is a UUID the server will accept.
bool isDriveUuid(String id) => _driveUuid.hasMatch(id);

/// Client id for a drive. Generated when the drive starts so a retry uses the same id.
String newDriveId() {
  final bytes = List<int>.generate(16, (_) => Random.secure().nextInt(256));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  final hex = bytes.map((b) => b.toRadixString(16).padLeft(2, '0')).join();
  return '${hex.substring(0, 8)}-${hex.substring(8, 12)}-'
      '${hex.substring(12, 16)}-${hex.substring(16, 20)}-${hex.substring(20)}';
}

/// IANA name for a [DateTime.timeZoneName] value.
///
/// Abbreviations are ambiguous (CST is both Chicago and China). The phone
/// stores the name it picked on the drive so a later lookup cannot change it.
String ianaTimeZone(String timeZoneName) {
  final name = timeZoneName.trim();
  if (name.contains('/')) return name;
  const known = {
    'CST': 'America/Chicago',
    'CDT': 'America/Chicago',
    'EST': 'America/New_York',
    'EDT': 'America/New_York',
    'MST': 'America/Denver',
    'MDT': 'America/Denver',
    'PST': 'America/Los_Angeles',
    'PDT': 'America/Los_Angeles',
    'AKST': 'America/Anchorage',
    'AKDT': 'America/Anchorage',
    'HST': 'Pacific/Honolulu',
    'UTC': 'UTC',
    'GMT': 'UTC',
  };
  return known[name] ?? 'UTC';
}

String deviceTimeZone() => ianaTimeZone(DateTime.now().timeZoneName);
