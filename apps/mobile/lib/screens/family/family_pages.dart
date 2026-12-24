import 'package:flutter/material.dart';

import '../../format.dart';
import '../../services/auth_gateway.dart';
import '../../services/family_api.dart';
import '../../theme/app_theme.dart';

class FamilyCard extends StatelessWidget {
  const FamilyCard({super.key, required this.child, this.title, this.trailing});

  final Widget child;
  final String? title;
  final String? trailing;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Material(
      color: scheme.surfaceContainerLowest,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(LL.rLg),
        side: BorderSide(color: scheme.outline),
      ),
      child: Padding(
        padding: const EdgeInsets.all(LL.s4),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (title != null) ...[
              Row(
                children: [
                  Expanded(
                    child: Text(
                      title!,
                      style: Theme.of(context).textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                  if (trailing != null)
                    Text(
                      trailing!,
                      style: Theme.of(context).textTheme.labelMedium?.copyWith(
                        color: scheme.onSurfaceVariant,
                      ),
                    ),
                ],
              ),
              const SizedBox(height: LL.s3),
            ],
            child,
          ],
        ),
      ),
    );
  }
}

class FamilyNote extends StatelessWidget {
  const FamilyNote(this.text, {super.key, this.warn = false});

  final String text;
  final bool warn;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final color = warn ? AppColors.warning : scheme.primary;
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(LL.s3),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(LL.rMd),
      ),
      child: Text(text, style: TextStyle(color: scheme.onSurface, height: 1.4)),
    );
  }
}

class FamilyEmpty extends StatelessWidget {
  const FamilyEmpty({super.key, required this.title, required this.body});

  final String title;
  final String body;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return FamilyCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            title,
            style: Theme.of(
              context,
            ).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: LL.s2),
          Text(
            body,
            style: TextStyle(color: scheme.onSurfaceVariant, height: 1.4),
          ),
        ],
      ),
    );
  }
}

class FamilyHoursPage extends StatelessWidget {
  const FamilyHoursPage({
    super.key,
    required this.name,
    required this.progress,
    required this.canSign,
    required this.onSign,
  });

  final String name;
  final FamilyProgress? progress;
  final bool canSign;
  final VoidCallback onSign;

  @override
  Widget build(BuildContext context) {
    final data = progress;
    return ListView(
      padding: const EdgeInsets.fromLTRB(LL.s4, LL.s2, LL.s4, LL.s6),
      children: [
        Text(
          'How close $name is, by the state\'s own rules',
          style: TextStyle(
            color: Theme.of(context).colorScheme.onSurfaceVariant,
          ),
        ),
        const SizedBox(height: LL.s3),
        if (data == null)
          const FamilyEmpty(title: 'Hours', body: 'Hours could not be loaded.')
        else if (!data.hasRule)
          const FamilyEmpty(
            title: 'No State Rules Yet',
            body:
                'The school picks the state rules for your teen. Ask them if this stays empty.',
          )
        else ...[
          if (data.allMet)
            FamilyNote('$name has every hour the state asks for.')
          else if (data.stillNeeded.isNotEmpty)
            FamilyNote(
              'Still needed: ${data.stillNeeded.join(' · ')}',
              warn: true,
            ),
          if (data.waitingOnSignature && canSign) ...[
            const SizedBox(height: LL.s3),
            const FamilyNote(
              'Some practice drives still need your signature before they count.',
            ),
            Align(
              alignment: Alignment.centerLeft,
              child: TextButton(
                onPressed: onSign,
                child: const Text('Sign practice drives'),
              ),
            ),
          ],
          const SizedBox(height: LL.s3),
          FamilyCard(
            title: 'Practice Hours',
            trailing: data.ruleLabel,
            child: Column(
              children: [
                for (final section in data.sections) ...[
                  if (section.title != null && section.title!.isNotEmpty) ...[
                    const SizedBox(height: LL.s3),
                    Align(
                      alignment: Alignment.centerLeft,
                      child: Text(
                        section.title!,
                        style: const TextStyle(fontWeight: FontWeight.w700),
                      ),
                    ),
                    const SizedBox(height: LL.s2),
                  ],
                  for (final row in section.rows) _HourRow(row: row),
                ],
              ],
            ),
          ),
        ],
      ],
    );
  }
}

class _HourRow extends StatelessWidget {
  const _HourRow({required this.row});

  final HourRow row;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final need = row.requiredMinutes <= 0
        ? 0.0
        : (row.creditedMinutes / row.requiredMinutes).clamp(0.0, 1.0);
    return Padding(
      padding: const EdgeInsets.only(bottom: LL.s3),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  row.label,
                  style: const TextStyle(fontWeight: FontWeight.w600),
                ),
              ),
              Text(
                '${hoursText(row.creditedMinutes)} of ${hoursText(row.requiredMinutes)} hours',
                style: TextStyle(color: scheme.onSurfaceVariant),
              ),
            ],
          ),
          const SizedBox(height: LL.s2),
          ClipRRect(
            borderRadius: BorderRadius.circular(99),
            child: LinearProgressIndicator(value: need, minHeight: 8),
          ),
          if (row.pendingMinutes > 0) ...[
            const SizedBox(height: LL.s1),
            Text(
              '${hoursText(row.pendingMinutes)} more hours are waiting for a signature',
              style: TextStyle(color: scheme.onSurfaceVariant, fontSize: 13),
            ),
          ],
        ],
      ),
    );
  }
}

class FamilySignPage extends StatelessWidget {
  const FamilySignPage({
    super.key,
    required this.name,
    required this.zone,
    required this.canSign,
    required this.drives,
    required this.hasMore,
    required this.busy,
    required this.onSign,
    required this.onReject,
    required this.onMore,
    this.focusDriveId,
    this.focusKey,
    this.focusMissing = false,
  });

  final String name;
  final String zone;
  final bool canSign;
  final List<FamilyDrive> drives;
  final bool hasMore;
  final bool busy;
  final Future<String?> Function(FamilyDrive drive) onSign;
  final Future<String?> Function(FamilyDrive drive, String reason) onReject;
  final VoidCallback? onMore;

  /// Drive a notification named. The card is keyed so the list can scroll to it.
  final String? focusDriveId;
  final GlobalKey? focusKey;

  /// The named drive was not in the pending list.
  final bool focusMissing;

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.fromLTRB(LL.s4, LL.s2, LL.s4, LL.s6),
      children: [
        Text(
          'Practice drives $name logged. Sign the ones you rode along on.',
          style: TextStyle(
            color: Theme.of(context).colorScheme.onSurfaceVariant,
          ),
        ),
        const SizedBox(height: LL.s3),
        if (focusMissing)
          const Padding(
            padding: EdgeInsets.only(bottom: LL.s3),
            child: FamilyNote(
              'That drive is no longer waiting for a signature.',
            ),
          ),
        if (!canSign)
          const FamilyEmpty(
            title: 'Signing Is Off for You',
            body:
                'The school hasn\'t turned on signing for your account. Ask them to switch it on.',
          )
        else if (drives.isEmpty)
          const FamilyEmpty(
            title: 'Nothing to Sign',
            body: 'No practice drives are waiting for you.',
          )
        else ...[
          for (final drive in drives)
            KeyedSubtree(
              key: ValueKey('sign-drive-${drive.id}'),
              child: Padding(
                key: drive.id == focusDriveId ? focusKey : null,
                padding: const EdgeInsets.only(bottom: LL.s3),
                child: _DriveCard(
                  drive: drive,
                  zone: zone,
                  busy: busy,
                  onSign: () => _confirmSign(context, drive),
                  onReject: () => _confirmReject(context, drive),
                ),
              ),
            ),
          if (hasMore)
            OutlinedButton(
              onPressed: busy ? null : onMore,
              child: const Text('Show older drives'),
            ),
        ],
      ],
    );
  }

  Future<void> _confirmSign(BuildContext context, FamilyDrive drive) async {
    final when = _when(drive);
    final ok = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Sign This Practice Drive?'),
        content: Text(
          '$when. Once you sign, the drive is locked and counts toward $name\'s hours.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Sign drive'),
          ),
        ],
      ),
    );
    if (ok != true || !context.mounted) return;
    final error = await onSign(drive);
    if (error != null && context.mounted) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(error)));
    }
  }

  Future<void> _confirmReject(BuildContext context, FamilyDrive drive) async {
    final error = await showDialog<String>(
      context: context,
      builder: (context) => const _RejectDialog(),
    );
    if (error == null || !context.mounted) return;
    final issue = rejectReasonIssue(error);
    if (issue != null) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(issue)));
      return;
    }
    final failed = await onReject(drive, error);
    if (failed != null && context.mounted) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(failed)));
    }
  }

  String _when(FamilyDrive drive) {
    return '${formatSchoolTime(drive.startedAt, zone)} · ${drive.durationMinutes} min';
  }
}

class _RejectDialog extends StatefulWidget {
  const _RejectDialog();

  @override
  State<_RejectDialog> createState() => _RejectDialogState();
}

class _RejectDialogState extends State<_RejectDialog> {
  final _reason = TextEditingController();

  @override
  void dispose() {
    _reason.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Send this drive back?'),
      content: TextField(
        controller: _reason,
        decoration: const InputDecoration(
          labelText: 'Reason',
          hintText: 'What should they fix?',
        ),
        maxLength: 280,
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: () => Navigator.pop(context, _reason.text),
          child: const Text('Reject drive'),
        ),
      ],
    );
  }
}

class _DriveCard extends StatelessWidget {
  const _DriveCard({
    required this.drive,
    required this.zone,
    required this.busy,
    required this.onSign,
    required this.onReject,
  });

  final FamilyDrive drive;
  final String zone;
  final bool busy;
  final VoidCallback onSign;
  final VoidCallback onReject;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final when = formatSchoolTime(drive.startedAt, zone);
    final bits = <String>[
      '${drive.durationMinutes} min',
      if (drive.nightMinutes > 0) '${drive.nightMinutes} min at night',
      '${milesText(drive.miles)} mi',
    ];
    return FamilyCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(when, style: const TextStyle(fontWeight: FontWeight.w700)),
          const SizedBox(height: 4),
          Text(
            bits.join(' · '),
            style: TextStyle(color: scheme.onSurfaceVariant),
          ),
          if (drive.manual)
            Text(
              'Entered by hand',
              style: TextStyle(color: scheme.onSurfaceVariant),
            ),
          if (drive.supervisorName != null)
            Text(
              'Driving with ${drive.supervisorName}',
              style: TextStyle(color: scheme.onSurfaceVariant),
            ),
          if (drive.skills.isNotEmpty) ...[
            const SizedBox(height: LL.s2),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: [
                for (final skill in drive.skills)
                  Chip(
                    label: Text(skill),
                    visualDensity: VisualDensity.compact,
                  ),
              ],
            ),
          ],
          const SizedBox(height: LL.s3),
          Row(
            children: [
              OutlinedButton(
                onPressed: busy ? null : onReject,
                child: const Text('Reject'),
              ),
              const SizedBox(width: LL.s2),
              FilledButton(
                onPressed: busy ? null : onSign,
                child: const Text('Sign'),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class FamilyLessonsPage extends StatefulWidget {
  const FamilyLessonsPage({
    super.key,
    required this.student,
    required this.detail,
    required this.lessons,
    required this.onRequest,
  });

  final PhoneStudent student;
  final FamilyDetail detail;
  final List<UpcomingLesson> lessons;
  final Future<String?> Function(LessonRequest request) onRequest;

  @override
  State<FamilyLessonsPage> createState() => _FamilyLessonsPageState();
}

class _FamilyLessonsPageState extends State<FamilyLessonsPage> {
  DateTime? _day;
  TimeOfDay? _time;
  late int _minutes;
  String _meet = 'lot';
  final _note = TextEditingController();
  bool _busy = false;
  String? _sent;
  String? _error;

  @override
  void initState() {
    super.initState();
    _minutes = widget.detail.defaultMinutes;
  }

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final name = widget.student.firstName;
    final school = widget.detail.schoolName ?? widget.student.schoolName;
    final scheme = Theme.of(context).colorScheme;
    return ListView(
      padding: const EdgeInsets.fromLTRB(LL.s4, LL.s2, LL.s4, LL.s6),
      children: [
        Text(
          'Ask the school for a lesson time for $name',
          style: TextStyle(color: scheme.onSurfaceVariant),
        ),
        const SizedBox(height: LL.s3),
        if (widget.student.schoolId == null || school == null)
          FamilyEmpty(
            title: 'Not with a School Yet',
            body: '$name isn\'t enrolled with a driving school yet.',
          )
        else ...[
          FamilyCard(
            title: 'Upcoming Lessons',
            child: widget.lessons.isEmpty
                ? Text(
                    widget.detail.schoolPhone == null
                        ? '$school confirms lesson times with you directly.'
                        : '$school confirms lesson times with you directly. Call ${widget.detail.schoolPhone} to check a time.',
                    style: TextStyle(
                      color: scheme.onSurfaceVariant,
                      height: 1.4,
                    ),
                  )
                : Column(
                    children: [
                      for (final lesson in widget.lessons)
                        _LessonTile(lesson: lesson),
                    ],
                  ),
          ),
          const SizedBox(height: LL.s3),
          FamilyCard(
            title: 'Request a Lesson',
            child: !widget.detail.hasInstructor
                ? const Text(
                    'The school hasn\'t assigned an instructor yet, so lesson requests are off for now.',
                  )
                : _form(context),
          ),
        ],
      ],
    );
  }

  Widget _form(BuildContext context) {
    final lengths = <int>{60, 90, 120, _minutes}.toList()..sort();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'The school accepts the request or suggests another time. Times are in the school\'s time zone: ${widget.detail.timeZone}.',
          style: TextStyle(
            color: Theme.of(context).colorScheme.onSurfaceVariant,
            height: 1.4,
          ),
        ),
        if (_sent != null) ...[
          const SizedBox(height: LL.s3),
          FamilyNote(_sent!),
        ],
        if (_error != null) ...[
          const SizedBox(height: LL.s3),
          FamilyNote(_error!, warn: true),
        ],
        const SizedBox(height: LL.s3),
        ListTile(
          contentPadding: EdgeInsets.zero,
          title: const Text('Day'),
          subtitle: Text(_day == null ? 'Choose a day' : fmtDateLong(_day!)),
          onTap: _pickDay,
        ),
        ListTile(
          contentPadding: EdgeInsets.zero,
          title: const Text('Start time'),
          subtitle: Text(
            _time == null ? 'Choose a time' : _time!.format(context),
          ),
          onTap: _pickTime,
        ),
        DropdownButtonFormField<int>(
          initialValue: _minutes,
          decoration: const InputDecoration(labelText: 'Length'),
          items: [
            for (final minutes in lengths)
              DropdownMenuItem(value: minutes, child: Text('$minutes minutes')),
          ],
          onChanged: (value) {
            if (value != null) setState(() => _minutes = value);
          },
        ),
        const SizedBox(height: LL.s3),
        DropdownButtonFormField<String>(
          initialValue: _meet,
          decoration: const InputDecoration(labelText: 'Where to meet'),
          items: const [
            DropdownMenuItem(value: 'lot', child: Text('At the lot')),
            DropdownMenuItem(value: 'pickup', child: Text('Pickup')),
          ],
          onChanged: (value) {
            if (value != null) setState(() => _meet = value);
          },
        ),
        const SizedBox(height: LL.s3),
        TextField(
          controller: _note,
          maxLength: 500,
          decoration: const InputDecoration(
            labelText: 'Note for the school (optional)',
          ),
        ),
        const SizedBox(height: LL.s2),
        FilledButton(
          onPressed: _busy || _day == null || _time == null ? null : _send,
          child: Text(_busy ? 'Sending…' : 'Send request'),
        ),
      ],
    );
  }

  Future<void> _pickDay() async {
    final now = DateTime.now();
    final picked = await showDatePicker(
      context: context,
      firstDate: now,
      lastDate: now.add(const Duration(days: 120)),
      initialDate: _day ?? now,
    );
    if (picked != null) setState(() => _day = picked);
  }

  Future<void> _pickTime() async {
    final picked = await showTimePicker(
      context: context,
      initialTime: _time ?? const TimeOfDay(hour: 15, minute: 0),
    );
    if (picked != null) setState(() => _time = picked);
  }

  Future<void> _send() async {
    final day = _day;
    final time = _time;
    final schoolId = widget.student.schoolId;
    final instructor = widget.detail.instructorId;
    if (day == null || time == null || schoolId == null || instructor == null) {
      return;
    }
    final start = wallToUtc(
      year: day.year,
      month: day.month,
      day: day.day,
      hour: time.hour,
      minute: time.minute,
      zone: widget.detail.timeZone,
    );
    if (!start.isAfter(DateTime.now().toUtc())) {
      setState(() => _error = 'Pick a time that hasn\'t passed yet.');
      return;
    }
    final end = start.add(Duration(minutes: _minutes));
    setState(() {
      _busy = true;
      _error = null;
      _sent = null;
    });
    String? failed;
    try {
      failed = await widget.onRequest(
        LessonRequest(
          schoolId: schoolId,
          studentId: widget.student.id,
          instructorId: instructor,
          startAt: start,
          endAt: end,
          meet: _meet,
          note: _note.text.trim(),
        ),
      );
    } catch (error) {
      failed = error.toString();
    }
    if (!mounted) return;
    setState(() {
      _busy = false;
      if (failed == null) {
        _sent =
            'Request sent for ${formatSchoolRange(start, end, widget.detail.timeZone)}. The school will accept it or suggest another time.';
        _note.clear();
      } else {
        _error = failed;
      }
    });
  }
}

class _LessonTile extends StatelessWidget {
  const _LessonTile({required this.lesson});

  final UpcomingLesson lesson;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final title = lesson.topic.trim().isEmpty
        ? lessonKindLabel(lesson.kind)
        : lesson.topic;
    return Padding(
      padding: const EdgeInsets.only(bottom: LL.s3),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(title, style: const TextStyle(fontWeight: FontWeight.w700)),
          Text(
            formatSchoolRange(lesson.start, lesson.end, lesson.timeZone),
            style: TextStyle(color: scheme.onSurfaceVariant),
          ),
          Text(
            '${lessonKindLabel(lesson.kind)} · ${lessonStatusLabel(lesson.status)} · ${meetLabel(lesson.meet)}',
            style: TextStyle(color: scheme.onSurfaceVariant),
          ),
          if (lesson.instructorName.isNotEmpty)
            Text(
              'With ${lesson.instructorName}',
              style: TextStyle(color: scheme.onSurfaceVariant),
            ),
          if (lesson.pickup.isNotEmpty)
            Text(
              lesson.pickup,
              style: TextStyle(color: scheme.onSurfaceVariant),
            ),
        ],
      ),
    );
  }
}

class FamilyMorePage extends StatelessWidget {
  const FamilyMorePage({
    super.key,
    required this.onSkills,
    required this.onInvites,
    required this.onNotifications,
    required this.onBilling,
    required this.onDocuments,
    required this.onSignOut,
    required this.onDelete,
  });

  final VoidCallback onSkills;
  final VoidCallback onInvites;
  final VoidCallback onNotifications;
  final VoidCallback onBilling;
  final VoidCallback onDocuments;
  final VoidCallback onSignOut;
  final VoidCallback onDelete;

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.fromLTRB(LL.s4, LL.s2, LL.s4, LL.s6),
      children: [
        FamilyCard(
          child: Column(
            children: [
              _MoreRow(Icons.checklist_rounded, 'Skills', onSkills),
              _MoreRow(Icons.mail_outline_rounded, 'Family Invites', onInvites),
              _MoreRow(
                Icons.notifications_outlined,
                'Notifications',
                onNotifications,
              ),
              _MoreRow(Icons.receipt_long_outlined, 'Billing', onBilling),
              _MoreRow(Icons.description_outlined, 'Documents', onDocuments),
              _MoreRow(Icons.logout_rounded, 'Sign out', onSignOut),
              _MoreRow(
                Icons.delete_outline_rounded,
                'Delete account',
                onDelete,
                last: true,
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _MoreRow extends StatelessWidget {
  const _MoreRow(this.icon, this.label, this.onTap, {this.last = false});

  final IconData icon;
  final String label;
  final VoidCallback onTap;
  final bool last;

  @override
  Widget build(BuildContext context) {
    return ListTile(
      contentPadding: EdgeInsets.zero,
      leading: Icon(icon),
      title: Text(label),
      trailing: const Icon(Icons.chevron_right_rounded),
      onTap: onTap,
      shape: last
          ? null
          : Border(
              bottom: BorderSide(color: Theme.of(context).colorScheme.outline),
            ),
    );
  }
}

class FamilySkillsPage extends StatelessWidget {
  const FamilySkillsPage({super.key, required this.name, required this.skills});

  final String name;
  final List<SkillSeen> skills;

  @override
  Widget build(BuildContext context) {
    final seen = skills.where((skill) => skill.seen).toList();
    final waiting = skills.where((skill) => !skill.seen).toList();
    final scheme = Theme.of(context).colorScheme;
    return ListView(
      padding: const EdgeInsets.fromLTRB(LL.s4, LL.s4, LL.s4, LL.s6),
      children: [
        Text(
          'Skills $name has practiced. The same list shows on the family page.',
          style: TextStyle(color: scheme.onSurfaceVariant, height: 1.4),
        ),
        const SizedBox(height: LL.s3),
        if (seen.isEmpty)
          const FamilyEmpty(
            title: 'No Skills Yet',
            body: 'Skills show up here after a drive is tagged with them.',
          )
        else
          FamilyCard(
            title: 'Seen',
            child: Column(
              children: [
                for (final skill in seen)
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    title: Text(skill.label),
                    subtitle: Text(
                      skill.lastPracticed == null
                          ? '${skill.times} times'
                          : '${skill.times} times · last ${fmtDateLong(skill.lastPracticed!)}',
                    ),
                  ),
              ],
            ),
          ),
        if (waiting.isNotEmpty) ...[
          const SizedBox(height: LL.s3),
          FamilyCard(
            title: 'Not Seen Yet',
            child: Text(
              waiting.map((skill) => skill.label).join(' · '),
              style: TextStyle(color: scheme.onSurfaceVariant, height: 1.4),
            ),
          ),
        ],
      ],
    );
  }
}

class FamilyInvitePage extends StatefulWidget {
  const FamilyInvitePage({
    super.key,
    required this.name,
    required this.onInvite,
  });

  final String name;
  final Future<String?> Function(String email) onInvite;

  @override
  State<FamilyInvitePage> createState() => _FamilyInvitePageState();
}

class _FamilyInvitePageState extends State<FamilyInvitePage> {
  final _email = TextEditingController();
  bool _busy = false;
  String? _code;
  String? _error;

  @override
  void dispose() {
    _email.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.all(LL.s4),
      children: [
        Text(
          'Send a code so another parent can open ${widget.name}\'s hours. The code is shown once.',
          style: TextStyle(
            color: Theme.of(context).colorScheme.onSurfaceVariant,
            height: 1.4,
          ),
        ),
        const SizedBox(height: LL.s3),
        TextField(
          controller: _email,
          keyboardType: TextInputType.emailAddress,
          decoration: const InputDecoration(labelText: 'Email (optional)'),
        ),
        const SizedBox(height: LL.s3),
        FilledButton(
          onPressed: _busy ? null : _send,
          child: Text(_busy ? 'Sending…' : 'Send invite'),
        ),
        if (_error != null) ...[
          const SizedBox(height: LL.s3),
          FamilyNote(_error!, warn: true),
        ],
        if (_code != null) ...[
          const SizedBox(height: LL.s3),
          FamilyNote('Share this code. It is shown only once.'),
          const SizedBox(height: LL.s2),
          SelectableText(
            _code!,
            style: const TextStyle(
              fontFamily: LL.mono,
              fontSize: 22,
              fontWeight: FontWeight.w700,
            ),
          ),
        ],
      ],
    );
  }

  Future<void> _send() async {
    final issue = inviteEmailIssue(_email.text);
    if (issue != null) {
      setState(() => _error = issue);
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    String? result;
    try {
      result = await widget.onInvite(_email.text);
    } catch (error) {
      result = error.toString();
    }
    if (!mounted) return;
    setState(() {
      _busy = false;
      if (result != null && result.startsWith('LL-')) {
        _code = result;
        _email.clear();
      } else {
        _error = result ?? 'The invite did not come back. Try again.';
      }
    });
  }
}

class FamilyBillingPage extends StatelessWidget {
  const FamilyBillingPage({
    super.key,
    required this.name,
    required this.invoices,
  });

  final String name;
  final List<FamilyInvoice> invoices;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return ListView(
      padding: const EdgeInsets.all(LL.s4),
      children: [
        Text(
          'Invoices and payments for $name. This page is read-only. To pay or ask about a bill, contact the school.',
          style: TextStyle(color: scheme.onSurfaceVariant, height: 1.4),
        ),
        const SizedBox(height: LL.s3),
        if (invoices.isEmpty)
          FamilyEmpty(
            title: 'No Invoices',
            body: 'The school hasn\'t sent an invoice for $name.',
          )
        else
          FamilyCard(
            title: 'Invoices',
            trailing: '${formatCents(owedCents(invoices))} due',
            child: Column(
              children: [
                for (final row in invoices)
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    title: Text(row.docNumber ?? 'No number'),
                    subtitle: Text(
                      '${_invoiceDate(row.txnDate)} · ${invoiceStatusLabel(row.status)}',
                    ),
                    trailing: Text(
                      formatCents(row.balanceCents),
                      style: const TextStyle(fontFeatures: LL.tnum),
                    ),
                  ),
              ],
            ),
          ),
      ],
    );
  }
}

String _invoiceDate(String raw) {
  if (raw.length < 10) return raw;
  final parts = raw.substring(0, 10).split('-');
  if (parts.length != 3) return raw;
  final year = int.tryParse(parts[0]);
  final month = int.tryParse(parts[1]);
  final day = int.tryParse(parts[2]);
  if (year == null || month == null || day == null) return raw;
  return fmtDateLong(DateTime(year, month, day));
}

class FamilyDocumentsPage extends StatefulWidget {
  const FamilyDocumentsPage({
    super.key,
    required this.name,
    required this.onExport,
  });

  final String name;
  final Future<FamilyExport> Function(FamilyExportKind kind) onExport;

  @override
  State<FamilyDocumentsPage> createState() => _FamilyDocumentsPageState();
}

class _FamilyDocumentsPageState extends State<FamilyDocumentsPage> {
  FamilyExportKind? _busy;
  String? _notice;
  bool _warn = false;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return ListView(
      padding: const EdgeInsets.all(LL.s4),
      children: [
        Text(
          'Download ${widget.name}\'s driving log',
          style: TextStyle(color: scheme.onSurfaceVariant),
        ),
        const SizedBox(height: LL.s3),
        if (_notice != null) ...[
          FamilyNote(_notice!, warn: _warn),
          const SizedBox(height: LL.s3),
        ],
        _Doc(
          title: 'State Driving Log',
          hint: 'The state\'s log form, filled in with every signed drive.',
          button: 'Download state log (PDF)',
          busy: _busy == FamilyExportKind.stateLog,
          enabled: _busy == null,
          onTap: () => _run(FamilyExportKind.stateLog),
        ),
        const SizedBox(height: LL.s3),
        _Doc(
          title: 'Hours Report',
          hint: 'Every drive with its date, time, hours and who signed it.',
          button: 'Download hours report (PDF)',
          busy: _busy == FamilyExportKind.hoursReport,
          enabled: _busy == null,
          onTap: () => _run(FamilyExportKind.hoursReport),
        ),
        const SizedBox(height: LL.s3),
        _Doc(
          title: 'Hours Spreadsheet',
          hint: 'The same drives as a CSV file for a spreadsheet.',
          button: 'Download hours (CSV)',
          busy: _busy == FamilyExportKind.csv,
          enabled: _busy == null,
          onTap: () => _run(FamilyExportKind.csv),
        ),
      ],
    );
  }

  Future<void> _run(FamilyExportKind kind) async {
    setState(() => _busy = kind);
    final result = await widget.onExport(kind);
    if (!mounted) return;
    setState(() {
      _busy = null;
      _warn = !result.ok;
      _notice = result.ok
          ? 'Report ready: ${result.url}'
          : (result.message ?? 'The report could not be prepared.');
    });
  }
}

class _Doc extends StatelessWidget {
  const _Doc({
    required this.title,
    required this.hint,
    required this.button,
    required this.busy,
    required this.enabled,
    required this.onTap,
  });

  final String title;
  final String hint;
  final String button;
  final bool busy;
  final bool enabled;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return FamilyCard(
      title: title,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(hint, style: const TextStyle(height: 1.4)),
          const SizedBox(height: LL.s3),
          FilledButton(
            onPressed: enabled ? onTap : null,
            child: Text(busy ? 'Preparing…' : button),
          ),
        ],
      ),
    );
  }
}
