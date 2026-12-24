import 'package:shared_preferences/shared_preferences.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import 'cloud_sync.dart';
import 'push.dart';

/// Registers and removes this phone, and saves the three switches.
class SupabaseDeviceTokens implements DeviceTokenApi {
  SupabaseDeviceTokens({CloudSync? cloud})
    : _cloud = cloud ?? CloudSync.instance;

  final CloudSync _cloud;

  SupabaseClient? get _client => _cloud.client;

  @override
  Future<void> register(String platform, String token) async {
    final client = _client;
    if (client == null) return;
    await client.rpc(
      'register_device_token',
      params: {'p_platform': platform, 'p_token': token},
    );
  }

  @override
  Future<void> unregister(String platform, String token) async {
    final client = _client;
    if (client == null) return;
    await client.rpc(
      'unregister_device_token',
      params: {'p_platform': platform, 'p_token': token},
    );
  }
}

class SupabaseNotificationPrefs implements NotificationPrefsApi {
  SupabaseNotificationPrefs({CloudSync? cloud})
    : _cloud = cloud ?? CloudSync.instance;

  final CloudSync _cloud;

  @override
  Future<NotificationPrefs> load() async {
    final client = _cloud.client;
    if (client == null) return const NotificationPrefs();
    final raw = await client.rpc('my_notification_preferences');
    if (raw is Map) {
      return NotificationPrefs.fromJson(Map<String, dynamic>.from(raw));
    }
    return const NotificationPrefs();
  }

  @override
  Future<void> save(NotificationPrefs prefs) async {
    final client = _cloud.client;
    if (client == null) return;
    await client.rpc(
      'set_notification_preferences',
      params: {'p_settings': prefs.toJson()},
    );
  }
}

class SharedPushAsk implements PushAskMemory {
  static const key = 'll.push.asked';

  @override
  Future<bool> wasAsked() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getBool(key) ?? false;
  }

  @override
  Future<void> markAsked() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(key, true);
  }
}
