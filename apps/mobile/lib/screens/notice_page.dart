import 'package:flutter/material.dart';

import '../services/push.dart';
import 'end_of_drive_screen.dart';
import 'family/family_shell.dart';
import 'link_school_screen.dart';

/// Opens the drive or invite named by a notification tap.
///
/// A drive waiting for sign-off opens on the family sign-off list. A signed
/// or rejected drive opens for the student. A family invite opens code entry.
/// The record id picks the screen. It is not shown as the screen content.
void openNotice(BuildContext context, PhoneNotice notice) {
  final Widget? page = switch (notice.kind) {
    'drive_pending' => FamilyShell(
      root: false,
      initialTab: 1,
      studentId: notice.studentId,
      focusDriveId: notice.driveId,
    ),
    'drive_signed' ||
    'drive_rejected' => EndOfDriveScreen(driveId: notice.driveId ?? ''),
    'family_invite' => const LinkSchoolScreen(inviteOnly: true),
    _ => null,
  };
  if (page == null) return;
  Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => page));
}
