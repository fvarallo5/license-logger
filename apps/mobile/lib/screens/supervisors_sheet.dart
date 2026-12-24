import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../services/auth_gateway.dart';
import '../state/app_state.dart';

Future<void> showSupervisorsSheet(BuildContext context, PhoneStudent student) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    builder: (_) => SupervisorsSheet(student: student),
  );
}

class SupervisorsSheet extends StatefulWidget {
  const SupervisorsSheet({super.key, required this.student});

  final PhoneStudent student;

  @override
  State<SupervisorsSheet> createState() => _SupervisorsSheetState();
}

class _SupervisorsSheetState extends State<SupervisorsSheet> {
  final _name = TextEditingController();
  String _relationship = 'parent';
  bool _meets = false;
  List<SupervisorPerson> _rows = const [];
  String? _message;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _reload();
  }

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  Future<void> _reload() async {
    try {
      final rows = await context.read<AppState>().auth.mySupervisors(
        widget.student.id,
      );
      if (!mounted) return;
      setState(() {
        _rows = rows;
        _loading = false;
        _message = null;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _message = error.toString();
      });
    }
  }

  Future<void> _add() async {
    final name = _name.text.trim();
    if (name.isEmpty) {
      setState(() => _message = 'Enter the supervisor’s name.');
      return;
    }
    final error = await context.read<AppState>().auth.saveSupervisor(
      studentId: widget.student.id,
      name: name,
      relationship: _relationship,
      meetsRequirements: _meets,
    );
    if (!mounted) return;
    if (error != null) {
      setState(() => _message = error);
      return;
    }
    _name.clear();
    await _reload();
  }

  Future<void> _deactivate(SupervisorPerson person) async {
    final error = await context.read<AppState>().auth.deactivateSupervisor(
      person.id,
    );
    if (!mounted) return;
    if (error != null) {
      setState(() => _message = error);
      return;
    }
    await _reload();
  }

  @override
  Widget build(BuildContext context) {
    final pad = MediaQuery.viewInsetsOf(context).bottom;
    return Padding(
      padding: EdgeInsets.fromLTRB(20, 0, 20, pad + 24),
      child: SingleChildScrollView(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('Supervisors', style: Theme.of(context).textTheme.titleLarge),
            const SizedBox(height: 4),
            Text(
              'Name the adult who will initial ${widget.student.displayName}’s drives.',
              style: Theme.of(context).textTheme.bodySmall,
            ),
            const SizedBox(height: 12),
            if (_loading)
              const Center(child: CircularProgressIndicator())
            else
              for (final person in _rows)
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  title: Text(person.name),
                  subtitle: Text(
                    '${person.relationship} · ${person.signedCount} signed',
                  ),
                  trailing: TextButton(
                    onPressed: () => _deactivate(person),
                    child: const Text('Deactivate'),
                  ),
                ),
            const SizedBox(height: 8),
            TextField(
              controller: _name,
              decoration: const InputDecoration(labelText: 'Name'),
            ),
            const SizedBox(height: 8),
            DropdownButtonFormField<String>(
              initialValue: _relationship,
              decoration: const InputDecoration(labelText: 'Relationship'),
              items: const [
                DropdownMenuItem(value: 'parent', child: Text('Parent')),
                DropdownMenuItem(value: 'guardian', child: Text('Guardian')),
                DropdownMenuItem(value: 'other', child: Text('Other')),
              ],
              onChanged: (value) {
                if (value != null) setState(() => _relationship = value);
              },
            ),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('Meets the state requirements'),
              value: _meets,
              onChanged: (value) => setState(() => _meets = value),
            ),
            FilledButton(onPressed: _add, child: const Text('Add supervisor')),
            if (_message != null) ...[
              const SizedBox(height: 8),
              Text(
                _message!,
                style: TextStyle(color: Theme.of(context).colorScheme.error),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
