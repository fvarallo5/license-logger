import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../format.dart';
import '../models/lesson.dart';
import '../services/drive_signoff.dart';
import '../state/app_state.dart';
import '../theme/app_theme.dart';
import 'supervisors_sheet.dart';

class EndOfDriveScreen extends StatefulWidget {
  const EndOfDriveScreen({super.key, required this.driveId});

  final String driveId;

  @override
  State<EndOfDriveScreen> createState() => _EndOfDriveScreenState();
}

class _EndOfDriveScreenState extends State<EndOfDriveScreen> {
  final _name = TextEditingController();
  final _initials = TextEditingController();
  final Set<String> _skills = {};
  String? _supervisorId;
  String? _message;
  bool _busy = false;
  bool _loaded = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  @override
  void dispose() {
    _name.dispose();
    _initials.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    final state = context.read<AppState>();
    await state.loadSignoffOptions();
    if (!mounted) return;
    final lesson = _lesson(state);
    setState(() {
      _skills
        ..clear()
        ..addAll(lesson?.skillIds ?? const []);
      final people = state.supervisorChoices.where((person) => person.canSign);
      if (people.length == 1) _supervisorId = people.first.id;
      _loaded = true;
    });
  }

  Lesson? _lesson(AppState state) {
    for (final lesson in state.lessons) {
      if (lesson.id == widget.driveId) return lesson;
    }
    return null;
  }

  Future<void> _submit(SignoffPath path) async {
    final state = context.read<AppState>();
    final lesson = _lesson(state);
    if (lesson == null || lesson.isSigned || _busy) return;
    setState(() {
      _busy = true;
      _message = null;
    });
    final choices = state.skillChoices;
    final labels = [
      for (final skill in choices)
        if (_skills.contains(skill.id)) skill.label,
    ];
    final result = await state.submitSignoff(
      driveId: lesson.id,
      skillIds: _skills.toList(),
      skillLabels: labels,
      path: path,
      supervisorId: _supervisorId,
      supervisorName: _name.text,
      initials: _initials.text,
    );
    if (!mounted) return;
    setState(() {
      _busy = false;
      _message = result.status == 'signed' || result.status == 'pending'
          ? null
          : result.message;
    });
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final lesson = _lesson(state);
    final scheme = Theme.of(context).colorScheme;
    return Scaffold(
      appBar: AppBar(title: const Text('End of Drive')),
      body: lesson == null
          ? const Center(child: Text('Drive not found'))
          : ListView(
              padding: const EdgeInsets.fromLTRB(20, 8, 20, 32),
              children: [
                Text(
                  formatLessonWhen(lesson.start, lesson.end),
                  style: Theme.of(context).textTheme.titleMedium,
                ),
                const SizedBox(height: 4),
                Text(
                  '${formatHours(lesson.hours)} · ${formatMiles(lesson.miles)}',
                  style: Theme.of(context).textTheme.bodyMedium,
                ),
                const SizedBox(height: 12),
                Align(
                  alignment: Alignment.centerLeft,
                  child: _StatusPill(lesson: lesson),
                ),
                const SizedBox(height: 8),
                Text(
                  signedByLine(lesson),
                  style: Theme.of(context).textTheme.bodyLarge,
                ),
                if (lesson.isPending)
                  Padding(
                    padding: const EdgeInsets.only(top: 6),
                    child: Text(
                      'Pending drives are not in the signed total.',
                      style: Theme.of(context).textTheme.bodySmall?.copyWith(
                        color: scheme.onSurfaceVariant,
                      ),
                    ),
                  ),
                const SizedBox(height: 20),
                Text(
                  'Skills Trained',
                  style: Theme.of(context).textTheme.titleMedium,
                ),
                const SizedBox(height: 8),
                if (!_loaded)
                  const Padding(
                    padding: EdgeInsets.symmetric(vertical: 12),
                    child: LinearProgressIndicator(),
                  )
                else
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      for (final skill in state.skillChoices)
                        FilterChip(
                          label: Text(skill.label),
                          selected:
                              _skills.contains(skill.id) ||
                              lesson.skillLabels.contains(skill.label),
                          onSelected: lesson.isSigned
                              ? null
                              : (selected) {
                                  setState(() {
                                    if (selected) {
                                      _skills.add(skill.id);
                                    } else {
                                      _skills.remove(skill.id);
                                    }
                                  });
                                },
                        ),
                    ],
                  ),
                if (lesson.isSigned) ...[
                  if (lesson.skillLabels.isNotEmpty) const SizedBox(height: 8),
                  Text(
                    'Signed drives cannot be edited.',
                    style: Theme.of(context).textTheme.bodySmall?.copyWith(
                      color: scheme.onSurfaceVariant,
                    ),
                  ),
                ] else ...[
                  const SizedBox(height: 24),
                  Text(
                    'Sign This Drive',
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                  const SizedBox(height: 8),
                  Text(
                    'Hand the phone to the supervisor, or send it to your family. The first signature locks the drive.',
                    style: Theme.of(context).textTheme.bodySmall?.copyWith(
                      color: scheme.onSurfaceVariant,
                    ),
                  ),
                  const SizedBox(height: 12),
                  if (state.supervisorChoices.any((person) => person.canSign))
                    DropdownButtonFormField<String>(
                      initialValue: _supervisorId,
                      decoration: const InputDecoration(
                        labelText: 'Supervisor',
                      ),
                      items: [
                        for (final person in state.supervisorChoices)
                          if (person.canSign)
                            DropdownMenuItem(
                              value: person.id,
                              child: Text(person.name),
                            ),
                      ],
                      onChanged: _busy
                          ? null
                          : (value) => setState(() => _supervisorId = value),
                    )
                  else ...[
                    TextField(
                      controller: _name,
                      textCapitalization: TextCapitalization.words,
                      decoration: const InputDecoration(
                        labelText: 'Supervisor name',
                      ),
                    ),
                    if (state.account.uploadTarget != null)
                      Align(
                        alignment: Alignment.centerLeft,
                        child: TextButton(
                          onPressed: () => showSupervisorsSheet(
                            context,
                            state.account.uploadTarget!,
                          ),
                          child: const Text('Add a supervisor'),
                        ),
                      ),
                  ],
                  const SizedBox(height: 8),
                  TextField(
                    controller: _initials,
                    textCapitalization: TextCapitalization.characters,
                    maxLength: 4,
                    decoration: const InputDecoration(
                      labelText: 'Initials',
                      counterText: '',
                    ),
                  ),
                  if (_message != null) ...[
                    const SizedBox(height: 8),
                    Text(_message!, style: TextStyle(color: scheme.error)),
                  ],
                  const SizedBox(height: 16),
                  FilledButton(
                    onPressed: _busy
                        ? null
                        : () => _submit(SignoffPath.initials),
                    child: const Text('Sign with initials'),
                  ),
                  const SizedBox(height: 8),
                  OutlinedButton(
                    onPressed: _busy
                        ? null
                        : () => _submit(
                            state.canApproveAsFamily
                                ? SignoffPath.familyApprove
                                : SignoffPath.familySend,
                          ),
                    child: Text(
                      state.canApproveAsFamily
                          ? 'Approve this drive'
                          : 'Send to family',
                    ),
                  ),
                ],
              ],
            ),
    );
  }
}

class _StatusPill extends StatelessWidget {
  const _StatusPill({required this.lesson});

  final Lesson lesson;

  @override
  Widget build(BuildContext context) {
    final pending = lesson.isPending;
    final color = lesson.isSigned
        ? AppColors.success
        : pending
        ? AppColors.warning
        : AppColors.textMuted;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(20),
      ),
      child: Text(
        driveStatusLabel(lesson),
        style: TextStyle(color: color, fontWeight: FontWeight.w700),
      ),
    );
  }
}
