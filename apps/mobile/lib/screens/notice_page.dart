import 'package:flutter/material.dart';

import '../services/push.dart';
import '../theme/app_theme.dart';

/// Opens the drive or invite named by a notification tap.
void openNotice(BuildContext context, PhoneNotice notice) {
  Navigator.of(
    context,
  ).push(MaterialPageRoute<void>(builder: (_) => NoticePage(notice: notice)));
}

class NoticePage extends StatelessWidget {
  const NoticePage({super.key, required this.notice});

  final PhoneNotice notice;

  @override
  Widget build(BuildContext context) {
    final title = switch (notice.kind) {
      'drive_pending' => 'Drive to Sign',
      'drive_signed' => 'Drive Signed',
      'drive_rejected' => 'Drive Sent Back',
      'family_invite' => 'Family Invite',
      _ => 'Notification',
    };
    final record = notice.recordId ?? '';
    final body = switch (notice.kind) {
      'drive_pending' =>
        'This practice drive is waiting for a signature. Open it from the family sign list.',
      'drive_signed' => 'This drive was signed. It now counts toward the log.',
      'drive_rejected' =>
        'This drive was sent back. Fix it on the phone, then ask for a signature again.',
      'family_invite' =>
        'You have a family invite. Enter the code from the email to open the student.',
      _ => 'This notice is not one the phone can open.',
    };
    return Scaffold(
      appBar: AppBar(title: Text(title)),
      body: ListView(
        key: Key('notice-${notice.kind}-$record'),
        padding: const EdgeInsets.all(LL.s4),
        children: [
          Text(title, style: llText(LL.fsLg, weight: FontWeight.w600)),
          const SizedBox(height: LL.s3),
          Text(body, style: llText(LL.fsSm, height: 1.45)),
          if (record.isNotEmpty) ...[
            const SizedBox(height: LL.s3),
            Text(record, key: Key('notice-record-$record')),
          ],
        ],
      ),
    );
  }
}
