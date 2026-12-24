import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../services/push.dart';
import '../state/app_state.dart';
import '../theme/app_theme.dart';

/// The three phone notice types. Off means the server does not send that type.
class NotificationSettingsScreen extends StatefulWidget {
  const NotificationSettingsScreen({super.key, this.api, this.signedIn});

  final NotificationPrefsApi? api;
  final bool? signedIn;

  @override
  State<NotificationSettingsScreen> createState() =>
      _NotificationSettingsScreenState();
}

class _NotificationSettingsScreenState
    extends State<NotificationSettingsScreen> {
  NotificationPrefs _prefs = const NotificationPrefs();
  bool _loading = true;
  String? _error;

  NotificationPrefsApi _api(BuildContext context) =>
      widget.api ?? context.read<AppState>().notificationPrefs;

  bool _signedIn(BuildContext context) =>
      widget.signedIn ?? context.read<AppState>().account.signedIn;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    if (!_signedIn(context)) {
      setState(() => _loading = false);
      return;
    }
    try {
      final prefs = await _api(context).load();
      if (!mounted) return;
      setState(() {
        _prefs = prefs;
        _loading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = error.toString();
      });
    }
  }

  Future<void> _set(NotificationPrefs next) async {
    final previous = _prefs;
    setState(() => _prefs = next);
    try {
      await _api(context).save(next);
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _prefs = previous;
        _error = error.toString();
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final signedIn = _signedIn(context);
    return Scaffold(
      appBar: AppBar(title: const Text('Notifications')),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : ListView(
              padding: const EdgeInsets.all(LL.s4),
              children: [
                Text(
                  signedIn
                      ? 'The phone stays quiet for a type you turn off.'
                      : 'Sign in to choose what this phone hears about.',
                  style: llText(LL.fsSm, color: LL.textMuted, height: 1.4),
                ),
                const SizedBox(height: LL.s3),
                if (_error != null) ...[
                  Text(_error!, style: llText(LL.fsSm, color: LL.danger)),
                  const SizedBox(height: LL.s3),
                ],
                SwitchListTile(
                  key: const Key('pref-drive-pending'),
                  contentPadding: EdgeInsets.zero,
                  title: const Text('Drives waiting for sign-off'),
                  subtitle: const Text(
                    'When a practice drive needs a signature',
                  ),
                  value: _prefs.drivePending,
                  onChanged: signedIn
                      ? (value) => _set(_prefs.copyWith(drivePending: value))
                      : null,
                ),
                SwitchListTile(
                  key: const Key('pref-drive-result'),
                  contentPadding: EdgeInsets.zero,
                  title: const Text('Sign-offs and rejections'),
                  subtitle: const Text('When a drive is signed or sent back'),
                  value: _prefs.driveResult,
                  onChanged: signedIn
                      ? (value) => _set(_prefs.copyWith(driveResult: value))
                      : null,
                ),
                SwitchListTile(
                  key: const Key('pref-family-invite'),
                  contentPadding: EdgeInsets.zero,
                  title: const Text('Family invites'),
                  subtitle: const Text('When someone invites you to a student'),
                  value: _prefs.familyInvite,
                  onChanged: signedIn
                      ? (value) => _set(_prefs.copyWith(familyInvite: value))
                      : null,
                ),
              ],
            ),
    );
  }
}
