import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../services/auth_gateway.dart';
import '../state/app_state.dart';

class DeleteAccountScreen extends StatefulWidget {
  const DeleteAccountScreen({super.key});

  @override
  State<DeleteAccountScreen> createState() => _DeleteAccountScreenState();
}

class _DeleteAccountScreenState extends State<DeleteAccountScreen> {
  DeletionPreview? _preview;
  String? _message;
  bool _loading = true;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final app = context.read<AppState>();
    if (!app.account.signedIn) {
      setState(() {
        _loading = false;
        _message =
            'Sign in to delete the account. Drives on this phone stay here.';
      });
      return;
    }
    try {
      final preview = await app.auth.requestDeletion();
      if (!mounted) return;
      setState(() {
        _preview = preview;
        _loading = false;
        _message = preview.refused ? preview.reason : null;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _message = error.toString();
      });
    }
  }

  Future<void> _confirm() async {
    final yes = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Delete this account?'),
        content: const Text(
          'This cannot be undone. The school keeps the signed drives it is owed. Everything else on the account is deleted, including drives on this phone.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Delete account'),
          ),
        ],
      ),
    );
    if (yes != true || !mounted) return;
    setState(() => _busy = true);
    final error = await context.read<AppState>().deleteAccount();
    if (!mounted) return;
    if (error == null) {
      Navigator.of(context).popUntil((route) => route.isFirst);
      return;
    }
    setState(() {
      _busy = false;
      _message = error;
    });
  }

  @override
  Widget build(BuildContext context) {
    final preview = _preview;
    return Scaffold(
      appBar: AppBar(title: const Text('Delete account')),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : ListView(
              padding: const EdgeInsets.all(24),
              children: [
                if (preview != null && !preview.refused) ...[
                  Text('Kept', style: Theme.of(context).textTheme.titleMedium),
                  const SizedBox(height: 8),
                  if (preview.kept.isEmpty)
                    const Text(
                      'Nothing from this account stays on a school record.',
                    )
                  else
                    for (final line in preview.kept) Text('• $line'),
                  const SizedBox(height: 16),
                  Text(
                    'Deleted',
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                  const SizedBox(height: 8),
                  for (final line in preview.deleted) Text('• $line'),
                  const SizedBox(height: 24),
                  FilledButton(
                    onPressed: _busy ? null : _confirm,
                    child: const Text('Delete account'),
                  ),
                ],
                if (_message != null) ...[
                  const SizedBox(height: 16),
                  Text(_message!),
                ],
              ],
            ),
    );
  }
}
