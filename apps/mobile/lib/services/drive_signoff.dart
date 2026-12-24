import '../models/lesson.dart';

/// Built-in catalog ids. Same uuid v5 values as `skill_catalog` on the server
/// (`licenselogger-skill:` plus the label).
const builtinSkills = <DriveSkill>[
  DriveSkill(
    id: '5a61dcba-f679-51a5-8732-75784ca76b9e',
    label: 'Parallel parking',
  ),
  DriveSkill(
    id: '458bc44a-7576-5d38-90c0-652618097aaa',
    label: 'Angle parking',
  ),
  DriveSkill(
    id: '6d20fc71-bd89-500b-b4a5-53f968791592',
    label: 'Perpendicular parking',
  ),
  DriveSkill(id: 'a162a69e-0307-5426-8bac-48c7952eb248', label: 'Backing up'),
  DriveSkill(
    id: 'eb8b23c8-e8a8-5529-8d89-52dfed483566',
    label: 'Three-point turn',
  ),
  DriveSkill(id: '8c5af339-51aa-5b6f-b23d-eb6193ce0aba', label: 'Lane changes'),
  DriveSkill(
    id: 'd9100e15-e234-5452-9eca-6031bcac6dfd',
    label: 'Highway merging',
  ),
  DriveSkill(
    id: 'aa6e43c9-a94b-5d4c-b258-0e4a0b1e3bdc',
    label: 'Intersections and right of way',
  ),
  DriveSkill(id: 'b4db3fe9-c8d4-5f01-bbf1-f0b02b6cb07c', label: 'Roundabouts'),
  DriveSkill(
    id: '6e6f0084-b6ef-5d9b-8278-045bac4b1730',
    label: 'Residential streets',
  ),
  DriveSkill(id: '0944be24-40d5-56df-896b-5d56dd9a61b0', label: 'School zones'),
  DriveSkill(
    id: '0c756651-ad22-527d-b61c-611b2774bf51',
    label: 'Railroad crossings',
  ),
  DriveSkill(
    id: '6f3e5b19-8527-5cb4-87e4-101f74440f69',
    label: 'Night driving',
  ),
  DriveSkill(
    id: 'ca3d3d70-c54f-5d13-9964-2c2d54124a8d',
    label: 'Rain or bad weather',
  ),
];

class DriveSkill {
  const DriveSkill({required this.id, required this.label});

  final String id;
  final String label;
}

enum SignoffPath { initials, familySend, familyApprove }

class SignoffResult {
  const SignoffResult({
    required this.status,
    this.message,
    this.method,
    this.signerName,
  });

  /// `signed`, `pending`, `already_signed`, `queued`, or `error`.
  final String status;
  final String? message;
  final String? method;
  final String? signerName;

  bool get signed => status == 'signed' || status == 'already_signed';

  factory SignoffResult.already(Lesson lesson) {
    return SignoffResult(
      status: 'already_signed',
      method: lesson.signoffMethod,
      signerName: lesson.signerName,
      message: 'This drive is already signed.',
    );
  }
}

/// 1 to 4 letters. The server stores them in upper case.
String? validateInitials(String raw) {
  if (!RegExp(r'^[A-Za-z]{1,4}$').hasMatch(raw.trim())) {
    return 'Supervisor initials are required';
  }
  return null;
}

String signoffHow(String? method) {
  return switch (method) {
    'on_device' => 'initials on this phone',
    'family_account' => 'family account',
    'instructor' => 'school instructor',
    _ => '',
  };
}

String driveStatusLabel(Lesson lesson) {
  if (lesson.isOpen) return 'Driving';
  if (lesson.isSigned) return 'Signed';
  if (lesson.serverStatus == 'rejected') return 'Sent back';
  if (lesson.serverStatus == 'voided') return 'Voided';
  return 'Pending';
}

/// Who signed, and which of the two paths locked the drive.
String signedByLine(Lesson lesson) {
  if (!lesson.isSigned) {
    if (lesson.familyRequested) return 'Pending · sent to your family';
    return 'Pending';
  }
  final who = (lesson.signerName == null || lesson.signerName!.trim().isEmpty)
      ? 'Signed'
      : 'Signed by ${lesson.signerName!.trim()}';
  final how = signoffHow(lesson.signoffMethod);
  if (how.isEmpty) return who;
  return '$who · $how';
}
