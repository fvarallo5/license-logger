import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';

import 'firebase_options.dart';
import 'push.dart';

/// FCM when [firebaseOptions] is set. Otherwise a quiet stand-in so launch
/// still works before the Firebase project exists.
Future<DevicePush> createDevicePush() async {
  final options = firebaseOptions;
  if (options == null) return const UnavailableDevicePush();
  try {
    await Firebase.initializeApp(options: options);
    return FcmDevicePush(FirebaseMessaging.instance);
  } catch (error) {
    debugPrint('Push: Firebase did not start ($error)');
    return const UnavailableDevicePush();
  }
}

class UnavailableDevicePush implements DevicePush {
  const UnavailableDevicePush();

  @override
  bool get configured => false;

  @override
  String get platform =>
      defaultTargetPlatform == TargetPlatform.iOS ? 'ios' : 'android';

  @override
  Future<bool> requestPermission() async => false;

  @override
  Future<bool> allowed() async => false;

  @override
  Future<String?> token() async => null;

  @override
  Stream<PhoneNotice> get opened => const Stream.empty();

  @override
  Future<PhoneNotice?> initialNotice() async => null;
}

class FcmDevicePush implements DevicePush {
  FcmDevicePush(this._messaging);

  final FirebaseMessaging _messaging;

  @override
  bool get configured => true;

  @override
  String get platform =>
      defaultTargetPlatform == TargetPlatform.iOS ? 'ios' : 'android';

  @override
  Future<bool> requestPermission() async {
    final settings = await _messaging.requestPermission(
      alert: true,
      badge: true,
      sound: true,
    );
    return _allowed(settings.authorizationStatus);
  }

  @override
  Future<bool> allowed() async {
    final settings = await _messaging.getNotificationSettings();
    return _allowed(settings.authorizationStatus);
  }

  bool _allowed(AuthorizationStatus status) =>
      status == AuthorizationStatus.authorized ||
      status == AuthorizationStatus.provisional;

  @override
  Future<String?> token() {
    // HTTP v1 sends to this registration token. register() returns an
    // installation id, which is a different address, and it stays off
    // until the app opts in.
    // ignore: deprecated_member_use
    return _messaging.getToken();
  }

  @override
  Stream<PhoneNotice> get opened => FirebaseMessaging.onMessageOpenedApp
      .map((message) => PhoneNotice.fromData(message.data))
      .where((notice) => notice != null)
      .cast<PhoneNotice>();

  @override
  Future<PhoneNotice?> initialNotice() async {
    final message = await _messaging.getInitialMessage();
    if (message == null) return null;
    return PhoneNotice.fromData(message.data);
  }
}
