import 'package:flutter/material.dart';
import 'services/auth_gateway.dart';
import 'services/cloud_sync.dart';
import 'services/fcm_device_push.dart';
import 'services/push.dart';
import 'services/supabase_push.dart';
import 'package:provider/provider.dart';

import 'services/supabase_auth.dart';
import 'services/supabase_family.dart';
import 'shell.dart';
import 'state/app_state.dart';
import 'theme/app_theme.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await CloudSync.instance.init();
  final PushSession? push = CloudSync.enabled
      ? PushSession(
          devices: await createDevicePush(),
          tokens: SupabaseDeviceTokens(),
          asked: SharedPushAsk(),
        )
      : null;
  final NotificationPrefsApi prefs = CloudSync.enabled
      ? SupabaseNotificationPrefs()
      : MemoryNotificationPrefs();
  runApp(LicenseLoggerApp(push: push, prefs: prefs));
}

class LicenseLoggerApp extends StatelessWidget {
  const LicenseLoggerApp({super.key, this.state, this.push, this.prefs});

  /// Tests pass a preloaded [AppState]. The live app creates one on launch.
  final AppState? state;
  final PushSession? push;
  final NotificationPrefsApi? prefs;

  AuthGateway get _auth =>
      CloudSync.enabled ? SupabaseAuthGateway() : const LocalAuthGateway();

  @override
  Widget build(BuildContext context) {
    final app = MaterialApp(
      title: 'LicenseLogger',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.light(),
      darkTheme: AppTheme.dark(),
      home: const AppShell(),
    );
    if (state != null) {
      return ChangeNotifierProvider<AppState>.value(value: state!, child: app);
    }
    return ChangeNotifierProvider(
      create: (_) => AppState(
        auth: _auth,
        family: CloudSync.enabled ? SupabaseFamilyApi() : null,
        push: push,
        notificationPrefs: prefs,
      )..load(),
      child: app,
    );
  }
}
