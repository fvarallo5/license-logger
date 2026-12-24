import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../services/auth_gateway.dart';
import '../state/app_state.dart';

/// Join a school, start independent, or redeem a family invite.
class LinkSchoolScreen extends StatefulWidget {
  const LinkSchoolScreen({
    super.key,
    this.joinOnly = false,
    this.inviteOnly = false,
  });

  /// Already practising alone. Only the school-code path is shown.
  final bool joinOnly;

  /// A family-invite notification. Only the invite-code field is shown.
  final bool inviteOnly;

  @override
  State<LinkSchoolScreen> createState() => _LinkSchoolScreenState();
}

class _LinkSchoolScreenState extends State<LinkSchoolScreen> {
  final _school = TextEditingController();
  final _family = TextEditingController();
  final _first = TextEditingController();
  final _last = TextEditingController();
  String? _message;
  bool _busy = false;

  @override
  void dispose() {
    _school.dispose();
    _family.dispose();
    _first.dispose();
    _last.dispose();
    super.dispose();
  }

  Future<void> _finish(Future<LinkOutcome> Function() call) async {
    setState(() {
      _busy = true;
      _message = null;
    });
    final outcome = await call();
    if (!mounted) return;
    if (outcome.needsConfirm) {
      final bring = await showDialog<bool>(
        context: context,
        builder: (context) => AlertDialog(
          title: const Text('Bring your drive history?'),
          content: Text(
            'Bring your drive history to ${outcome.schoolName}? Drives you already logged stay on your profile.',
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context, false),
              child: const Text('Not now'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(context, true),
              child: const Text('Bring my drives'),
            ),
          ],
        ),
      );
      if (bring == true && outcome.studentId != null && mounted) {
        final joined = await context.read<AppState>().confirmJoinSchool(
          _school.text,
          outcome.studentId!,
        );
        if (!mounted) return;
        setState(() {
          _busy = false;
          _message = joined.isOk ? null : joined.message;
        });
        return;
      }
    }
    setState(() {
      _busy = false;
      _message = outcome.isOk ? null : outcome.message;
    });
  }

  Future<void> _startOwn() async {
    final app = context.read<AppState>();
    if (app.settings.firstName.trim().isEmpty) {
      final first = _first.text.trim();
      if (first.isEmpty) {
        setState(() => _message = 'Enter your first name.');
        return;
      }
      await app.updateSettings(
        app.settings.copyWith(
          firstName: first,
          lastName: _last.text.trim(),
          stateName: app.settings.stateName.trim().isEmpty
              ? 'Texas'
              : app.settings.stateName,
        ),
      );
    }
    if (!mounted) return;
    await _finish(context.read<AppState>().startIndependent);
  }

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    if (widget.inviteOnly) {
      return Scaffold(
        appBar: AppBar(title: const Text('Family Invite')),
        body: ListView(
          padding: const EdgeInsets.fromLTRB(24, 24, 24, 24),
          children: [
            TextField(
              controller: _family,
              decoration: const InputDecoration(
                labelText: 'Family code',
                hintText: 'Code from the invite email',
              ),
            ),
            const SizedBox(height: 12),
            FilledButton(
              onPressed: _busy
                  ? null
                  : () => _finish(() => app.redeemFamilyCode(_family.text)),
              child: const Text('Link family'),
            ),
            if (_message != null) ...[
              const SizedBox(height: 16),
              Text(
                _message!,
                style: TextStyle(color: Theme.of(context).colorScheme.error),
              ),
            ],
          ],
        ),
      );
    }
    return Scaffold(
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(24, 32, 24, 24),
          children: [
            Text(
              widget.joinOnly ? 'Join a school' : 'How are you practising?',
              style: Theme.of(context).textTheme.headlineSmall,
            ),
            const SizedBox(height: 8),
            Text(
              widget.joinOnly
                  ? 'Enter the 6-character code from your driving school. Drives already on this phone stay with you.'
                  : 'Join with a school code, start on your own, or enter a family invite.',
              style: Theme.of(context).textTheme.bodyMedium,
            ),
            const SizedBox(height: 24),
            TextField(
              controller: _school,
              textCapitalization: TextCapitalization.characters,
              decoration: const InputDecoration(
                labelText: 'School code',
                hintText: '6 characters',
              ),
            ),
            const SizedBox(height: 12),
            FilledButton(
              onPressed: _busy
                  ? null
                  : () => _finish(() => app.claimSchool(_school.text)),
              child: const Text('Join school'),
            ),
            if (!widget.joinOnly) ...[
              const SizedBox(height: 24),
              if (app.settings.firstName.trim().isEmpty) ...[
                TextField(
                  controller: _first,
                  textCapitalization: TextCapitalization.words,
                  decoration: const InputDecoration(labelText: 'First name'),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: _last,
                  textCapitalization: TextCapitalization.words,
                  decoration: const InputDecoration(labelText: 'Last name'),
                ),
                const SizedBox(height: 8),
              ],
              OutlinedButton(
                onPressed: _busy ? null : _startOwn,
                child: const Text('Start on your own'),
              ),
              const SizedBox(height: 24),
              TextField(
                controller: _family,
                decoration: const InputDecoration(labelText: 'Family code'),
              ),
              const SizedBox(height: 12),
              FilledButton(
                onPressed: _busy
                    ? null
                    : () => _finish(() => app.redeemFamilyCode(_family.text)),
                child: const Text('Link family'),
              ),
            ],
            if (_message != null) ...[
              const SizedBox(height: 16),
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
