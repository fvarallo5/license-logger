/// Phone notices, device tokens, and the three notification switches.
library;

/// What a tap should open. [kind] is the outbox kind.
class PhoneNotice {
  const PhoneNotice({
    required this.kind,
    this.driveId,
    this.studentId,
    this.inviteId,
  });

  final String kind;
  final String? driveId;
  final String? studentId;
  final String? inviteId;

  static const kinds = {
    'drive_pending',
    'drive_signed',
    'drive_rejected',
    'family_invite',
  };

  bool get isInvite => kind == 'family_invite';

  String? get recordId => isInvite ? inviteId : driveId;

  static PhoneNotice? fromData(Map<String, dynamic> data) {
    final kind = data['kind']?.toString() ?? '';
    if (!kinds.contains(kind)) return null;
    String? field(String key) {
      final value = data[key]?.toString() ?? '';
      return value.isEmpty ? null : value;
    }

    return PhoneNotice(
      kind: kind,
      driveId: field('drive_id'),
      studentId: field('student_id'),
      inviteId: field('invite_id'),
    );
  }
}

/// The OS push plugin. Tests pass a fake. The live app uses FCM when a
/// Firebase app config exists.
abstract class DevicePush {
  /// False until the Firebase project is in the app. Asking is skipped then
  /// so a later config still gets one prompt.
  bool get configured;

  /// `ios` or `android`.
  String get platform;

  Future<bool> requestPermission();

  Future<bool> allowed();

  Future<String?> token();

  Stream<PhoneNotice> get opened;

  Future<PhoneNotice?> initialNotice();
}

abstract class DeviceTokenApi {
  Future<void> register(String platform, String token);

  Future<void> unregister(String platform, String token);
}

class NotificationPrefs {
  const NotificationPrefs({
    this.drivePending = true,
    this.driveResult = true,
    this.familyInvite = true,
  });

  final bool drivePending;
  final bool driveResult;
  final bool familyInvite;

  NotificationPrefs copyWith({
    bool? drivePending,
    bool? driveResult,
    bool? familyInvite,
  }) {
    return NotificationPrefs(
      drivePending: drivePending ?? this.drivePending,
      driveResult: driveResult ?? this.driveResult,
      familyInvite: familyInvite ?? this.familyInvite,
    );
  }

  Map<String, dynamic> toJson() => {
    'drive_pending': drivePending,
    'drive_result': driveResult,
    'family_invite': familyInvite,
  };

  static NotificationPrefs fromJson(Map<String, dynamic> json) {
    bool on(String key) => json[key] != false;
    return NotificationPrefs(
      drivePending: on('drive_pending'),
      driveResult: on('drive_result'),
      familyInvite: on('family_invite'),
    );
  }
}

abstract class NotificationPrefsApi {
  Future<NotificationPrefs> load();

  Future<void> save(NotificationPrefs prefs);
}

class MemoryNotificationPrefs implements NotificationPrefsApi {
  NotificationPrefs current = const NotificationPrefs();

  @override
  Future<NotificationPrefs> load() async => current;

  @override
  Future<void> save(NotificationPrefs prefs) async {
    current = prefs;
  }
}

abstract class PushAskMemory {
  Future<bool> wasAsked();

  Future<void> markAsked();
}

/// Asks once, after the signed-in home is on screen, then keeps the token
/// in step with the session.
class PushSession {
  PushSession({
    required this.devices,
    required this.tokens,
    required this.asked,
  });

  final DevicePush devices;
  final DeviceTokenApi tokens;
  final PushAskMemory asked;

  final List<PhoneNotice> pending = [];
  void Function(PhoneNotice)? _onNotice;
  String? _token;
  String? _platform;
  bool _homeStarted = false;
  bool _listening = false;

  /// Attach the screen that opens a tap. Notices that arrived first are
  /// delivered immediately.
  void listen(void Function(PhoneNotice) onNotice) {
    _onNotice = onNotice;
    final queued = List<PhoneNotice>.of(pending);
    pending.clear();
    for (final notice in queued) {
      onNotice(notice);
    }
  }

  Future<void> start() async {
    if (_listening) return;
    _listening = true;
    final first = await devices.initialNotice();
    if (first != null) _emit(first);
    devices.opened.listen(_emit);
  }

  void _emit(PhoneNotice notice) {
    final listener = _onNotice;
    if (listener == null) {
      pending.add(notice);
    } else {
      listener(notice);
    }
  }

  /// Call when a signed-in home is visible, not on the sign-in screen.
  Future<void> onHome() async {
    if (_homeStarted) return;
    _homeStarted = true;
    if (!devices.configured) return;
    final already = await asked.wasAsked();
    if (!already) {
      final granted = await devices.requestPermission();
      await asked.markAsked();
      if (!granted) return;
    } else if (!await devices.allowed()) {
      return;
    }
    final token = await devices.token();
    if (token == null || token.length < 8) return;
    await tokens.register(devices.platform, token);
    _token = token;
    _platform = devices.platform;
  }

  Future<void> onSignedOut() async {
    final token = _token;
    final platform = _platform;
    _token = null;
    _platform = null;
    _homeStarted = false;
    if (token != null && platform != null) {
      await tokens.unregister(platform, token);
    }
  }
}
