import 'dart:async';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:geolocator/geolocator.dart';

import '../data/hours_calc.dart';
import '../data/log_layouts.dart';
import '../data/state_requirements.dart';
import '../data/state_rules.dart';
import '../models/geo_point.dart';
import '../models/lesson.dart';
import '../services/activity_recognition_service.dart';
import '../services/auth_gateway.dart';
import '../services/autodetect_service.dart';
import '../services/battery_mode.dart';
import '../services/battery_service.dart';
import '../services/drive_id.dart';
import '../services/family_api.dart';
import '../services/drive_signoff.dart';
import '../services/drive_sync.dart';
import '../services/hour_credit.dart';
import '../services/idle_wake_service.dart';
import '../services/lesson_store.dart';
import '../services/night_clock.dart';
import '../services/push.dart';
import '../services/trip_tracker.dart';

enum HoursPeriod { week, month, all }

class AppState extends ChangeNotifier {
  AppState._({
    required this._store,
    required this._sync,
    required this.auth,
    TripTracker? gps,
    ActivityRecognitionService? activity,
    IdleWakeService? idleWake,
    BatteryService? battery,
    AutoDetectService? autoDetect,
    this.family,
    this.push,
    NotificationPrefsApi? notificationPrefs,
  }) : notificationPrefs = notificationPrefs ?? MemoryNotificationPrefs(),
       gps = gps ?? TripTracker(),
       activity = activity ?? ActivityRecognitionService(),
       _idleWake = idleWake ?? IdleWakeService(),
       battery = battery ?? BatteryService() {
    final created =
        autoDetect ??
        AutoDetectService(
          onTripStarted: _handleAutoLessonStarted,
          onTripEnded: () => _handleAutoLessonEnded(),
        );
    this.autoDetect = created;
    this.activity.addListener(_onPowerGateChanged);
    created.addListener(_safeNotify);
    this.gps.onPosition = _onGpsPosition;
    _sessionSub = auth.sessionChanges.listen((user) {
      if (user != null) unawaited(refreshAccount());
    }, onError: (_) {});
    _idleWake.onWake = (reason) {
      if (this.activity.inVehicle) created.wakeFromNative('motion');
      created.wakeFromNative(reason);
      unawaited(_syncAutoDetectMonitoring());
    };
  }

  /// A store passed in is used as-is (tests). The live app opens SQLite and
  /// attaches the upload queue.
  factory AppState({
    LessonStore? store,
    DriveSync? sync,
    AuthGateway? auth,
    TripTracker? gps,
    ActivityRecognitionService? activity,
    IdleWakeService? idleWake,
    BatteryService? battery,
    AutoDetectService? autoDetect,
    FamilyApi? family,
    PushSession? push,
    NotificationPrefsApi? notificationPrefs,
  }) {
    final resolved = store ?? LessonStore.device();
    return AppState._(
      store: resolved,
      sync: store == null ? (sync ?? DriveSync(store: resolved)) : sync,
      auth: auth ?? const LocalAuthGateway(),
      gps: gps,
      activity: activity,
      idleWake: idleWake,
      battery: battery,
      autoDetect: autoDetect,
      family: family,
      push: push,
      notificationPrefs: notificationPrefs,
    );
  }

  final LessonStore _store;
  final DriveSync? _sync;
  final AuthGateway auth;
  final FamilyApi? family;
  final PushSession? push;
  final NotificationPrefsApi notificationPrefs;
  final TripTracker gps;
  final ActivityRecognitionService activity;
  final IdleWakeService _idleWake;
  final BatteryService battery;
  late final AutoDetectService autoDetect;

  AppSettings settings = const AppSettings();
  StateRulesRepo? rules;
  Layouts? layouts;
  List<Lesson> lessons = [];
  Lesson? live;
  Duration liveElapsed = Duration.zero;
  String? error;
  bool loaded = false;
  HoursPeriod period = HoursPeriod.all;
  bool appInForeground = true;
  String? lastAutoDetectMessage;
  DriveKind nextKind = DriveKind.practice;
  PhoneAccount account = const PhoneAccount(cloudOn: false);
  String? accountError;
  String? _uploadedFor;
  String? wrapUpDriveId;
  List<DriveSkill> skillChoices = List.of(builtinSkills);
  List<SupervisorPerson> supervisorChoices = const [];

  Timer? _tick;
  Timer? _syncTimer;
  StreamSubscription<AuthUser?>? _sessionSub;
  bool _stopInFlight = false;

  NightClock get clock => NightClock.fromSettings(settings);

  double get liveMiles => gps.currentMiles;

  int get liveCreditedSeconds =>
      HourCredit.creditedSeconds(durationSeconds: liveElapsed.inSeconds);

  double get liveCreditedHours => liveCreditedSeconds / 3600;

  String get headerStatus {
    if (live != null) return 'Driving';
    if (!settings.autoDetect) return 'Ready';
    if (isWaitingOnPowerGate) return 'Waiting';
    if (autoDetect.isMonitoring) return 'Watching';
    return 'Ready';
  }

  List<GeoPoint> get liveRoute => gps.currentRoute;

  void setNextKind(DriveKind kind) {
    nextKind = kind;
    notifyListeners();
  }

  bool _countsWhenDone(Lesson lesson) =>
      lesson.kind == DriveKind.instruction || lesson.isSigned;

  /// Signed practice plus instruction. A finished drive with no signature
  /// stays out until sign_drive locks it.
  double get totalHours =>
      lessons
          .where((l) => l.status == LessonStatus.done && _countsWhenDone(l))
          .fold(0.0, (s, l) => s + l.hours) +
      (live == null ? 0 : liveCreditedHours);

  double get totalNightHours =>
      lessons
          .where((l) => l.status == LessonStatus.done && _countsWhenDone(l))
          .fold(0.0, (s, l) => s + l.nightHours) +
      (live == null ? 0 : liveCreditedNightSeconds / 3600);

  double get pendingHours =>
      lessons.where((l) => l.isPending).fold(0.0, (s, l) => s + l.hours);

  bool get canApproveAsFamily {
    final target = account.uploadTarget;
    return target != null && !target.isSelf && target.canSign;
  }

  String get initials {
    final f = settings.firstName.trim();
    final l = settings.lastName.trim();
    final a = f.isEmpty ? 'S' : f[0];
    final b = l.isEmpty ? '' : l[0];
    return '$a$b'.toUpperCase();
  }

  Jurisdiction? get jurisdiction => rules?.byNameOrAbbr(settings.stateName);

  StateRuleSet? get ruleSet {
    final j = jurisdiction;
    if (j == null) return null;
    return j.ruleFor(settings.permitIssued);
  }

  List<DriveLog> get driveLogs {
    final out = <DriveLog>[];
    for (final lesson in lessons) {
      final isLive = live != null && lesson.id == live!.id;
      if (lesson.status != LessonStatus.done && !isLive) continue;
      final secs = isLive ? liveCreditedSeconds : lesson.creditedSeconds;
      final night = isLive
          ? liveCreditedNightSeconds
          : lesson.creditedNightSeconds;
      out.add(
        DriveLog(
          id: lesson.id,
          date: lesson.start,
          startsAt: lesson.start,
          minutes: (secs / 60).round(),
          nightMinutes: (night / 60).round(),
          miles: isLive ? liveMiles : lesson.miles,
          isLesson: lesson.kind == DriveKind.instruction,
          signed: isLive || _countsWhenDone(lesson),
        ),
      );
    }
    return out;
  }

  HoursSummary? get hoursSummary {
    final rule = ruleSet;
    if (rule == null) return null;
    return computeHours(driveLogs, rule);
  }

  int get liveCreditedNightSeconds {
    if (live == null) return 0;
    return HourCredit.creditedNightSeconds(
      durationSeconds: liveElapsed.inSeconds,
      nightSeconds: _liveNightSeconds,
    );
  }

  int get _liveNightSeconds {
    if (live == null) return 0;
    return clock.split(live!.start, live!.start.add(liveElapsed)).nightSeconds;
  }

  bool get _activityAllowsWatch {
    if (!activity.gateEnabled) return true;
    // Simulator / devices without a motion coprocessor: GPS-only.
    if (!activity.available) return true;
    if (activity.allowsAutoDetectWatch) return true;
    if (activity.isConfidentOnFoot) return false;
    if (!appInForeground) return true;
    return false;
  }

  bool get powerGatesAllowWatch => _activityAllowsWatch;

  bool get isWaitingOnPowerGate =>
      settings.autoDetect && live == null && !powerGatesAllowWatch;

  String? get powerGateWaitLabel {
    if (!isWaitingOnPowerGate) return null;
    return activity.statusLabel;
  }

  bool get _isWalkingForAutoEnd {
    if (!activity.hasPermission) return false;
    return activity.activity == 'walking' ||
        activity.activity == 'on_foot' ||
        activity.activity == 'running';
  }

  String get autoTrackCaption {
    if (!settings.autoDetect) return '';
    if (live != null) {
      return autoDetect.phase == AutoDetectPhase.confirmingStop
          ? 'Parked — ending drive…'
          : 'Stopped ~2 minutes ends an auto drive.';
    }
    if (isWaitingOnPowerGate) {
      return powerGateWaitLabel ?? 'Waiting for a vehicle…';
    }
    if (lastAutoDetectMessage != null && lastAutoDetectMessage!.isNotEmpty) {
      return lastAutoDetectMessage!;
    }
    return autoDetect.statusLabel;
  }

  List<Lesson> get periodLessons {
    final now = DateTime.now();
    final start = switch (period) {
      HoursPeriod.week => now.subtract(Duration(days: now.weekday - 1)),
      HoursPeriod.month => DateTime(now.year, now.month, 1),
      HoursPeriod.all => DateTime(2000),
    };
    final from = DateTime(start.year, start.month, start.day);
    return lessons
        .where((l) => !l.start.isBefore(from) && l.status == LessonStatus.done)
        .toList();
  }

  Future<void> load() async {
    try {
      rules ??= await StateRulesRepo.load();
    } catch (_) {
      // Asset missing in a test host; hours UI falls back to hourGoal.
    }
    try {
      layouts ??= await Layouts.load();
    } catch (_) {
      // Asset missing in a test host; Generate log stays unavailable.
    }
    try {
      settings = await _store.loadSettings();
      lessons = await _store.loadLessons();
      await battery.load();
      await activity.load();
      activity.setExitHold(battery.mode.vehicleGateExitHold);
      live = lessons.where((l) => l.isOpen).firstOrNull;
      if (live != null) {
        liveElapsed = DateTime.now().difference(live!.start);
        await gps.restoreSession(batteryMode: battery.mode);
        autoDetect.pauseForActiveTrip();
        _beginClock();
        gps.onPosition = _onGpsPosition;
      }
      await _syncAutoDetectMonitoring();
    } catch (_) {
      error = 'Could not load lessons.';
    }
    _startSyncTimer();
    await refreshAccount();
    loaded = true;
    notifyListeners();
  }

  /// Read the signed-in account and upload this phone's old drives once.
  Future<void> refreshAccount() async {
    if (!auth.cloudOn) {
      account = const PhoneAccount(cloudOn: false);
      return;
    }
    final user = auth.currentUser;
    if (user == null) {
      account = const PhoneAccount(cloudOn: true);
      notifyListeners();
      return;
    }
    try {
      final type = await auth.accountType();
      final students = await auth.myStudents();
      account = PhoneAccount(
        cloudOn: true,
        user: user,
        accountType: type,
        students: students,
      );
      accountError = null;
      final target = account.uploadTarget;
      if (target != null) await uploadLocalDrives(target.id);
    } catch (_) {
      accountError = 'Could not load the account.';
    }
    notifyListeners();
  }

  /// Bind [studentId] and queue legacy drives through the outbox.
  /// A second call for the same student does not queue them again.
  Future<void> uploadLocalDrives(String studentId) async {
    await _sync?.bindStudent(studentId);
    if (_uploadedFor != studentId) {
      await _store.queueLegacyUploads();
      _uploadedFor = studentId;
    }
    await _sync?.flush(force: true);
    try {
      lessons = await _store.loadLessons();
      live = lessons.where((lesson) => lesson.isOpen).firstOrNull;
    } catch (_) {
      error = 'Could not load lessons.';
    }
  }

  Future<LinkOutcome> claimSchool(String rawCode) async {
    final issue = schoolCodeIssue(rawCode);
    if (issue != null) return LinkOutcome.error(issue);
    try {
      final code = normalizeSchoolCode(rawCode);
      final result = await auth.claimStudent(code);
      final status = result['status']?.toString();
      if (status == 'ok') {
        await refreshAccount();
        return const LinkOutcome.ok();
      }
      if (status == 'has_independent_profile') {
        return LinkOutcome.confirm(
          schoolName: result['school_name']?.toString() ?? 'that school',
          studentId: result['student_id']?.toString(),
        );
      }
      if (status == 'rate_limited') {
        return const LinkOutcome.error(
          'Too many tries. Wait an hour and try again.',
        );
      }
      return const LinkOutcome.error('That school code was not found.');
    } catch (error) {
      return LinkOutcome.error(error.toString());
    }
  }

  Future<LinkOutcome> confirmJoinSchool(
    String rawCode,
    String studentId,
  ) async {
    final issue = schoolCodeIssue(rawCode);
    if (issue != null) return LinkOutcome.error(issue);
    try {
      final result = await auth.joinSchool(
        studentId,
        normalizeSchoolCode(rawCode),
      );
      final status = result['status']?.toString();
      if (status == 'ok' || status == 'already_linked') {
        await refreshAccount();
        return const LinkOutcome.ok();
      }
      if (status == 'needs_school_link') {
        return const LinkOutcome.error(
          'The school already has drives on that roster entry. Ask the desk to link your code.',
        );
      }
      if (status == 'rate_limited') {
        return const LinkOutcome.error(
          'Too many tries. Wait an hour and try again.',
        );
      }
      return const LinkOutcome.error('That school code was not found.');
    } catch (error) {
      return LinkOutcome.error(error.toString());
    }
  }

  Future<LinkOutcome> startIndependent() async {
    final first = settings.firstName.trim();
    final last = settings.lastName.trim();
    if (first.isEmpty) {
      return const LinkOutcome.error('Add your name on the profile first.');
    }
    final stateCode = StateRequirement.byName(settings.stateName)?.abbr ?? 'TX';
    try {
      final result = await auth.createIndependent(
        firstName: first,
        lastName: last,
        stateCode: stateCode,
        birthday: settings.birthday,
      );
      final status = result['status']?.toString();
      if (status == 'ok' || status == 'exists') {
        await refreshAccount();
        return const LinkOutcome.ok();
      }
      return const LinkOutcome.error(
        'Could not start the independent profile.',
      );
    } catch (error) {
      return LinkOutcome.error(error.toString());
    }
  }

  Future<LinkOutcome> redeemFamilyCode(String code) async {
    final trimmed = code.trim();
    if (trimmed.isEmpty) {
      return const LinkOutcome.error('Enter the family code.');
    }
    try {
      final result = await auth.redeemFamily(trimmed);
      final status = result['status']?.toString();
      if (status == 'ok') {
        await refreshAccount();
        return const LinkOutcome.ok();
      }
      if (status == 'rate_limited') {
        return const LinkOutcome.error(
          'Too many tries. Wait an hour and try again.',
        );
      }
      return const LinkOutcome.error('That family code was not found.');
    } catch (error) {
      return LinkOutcome.error(error.toString());
    }
  }

  Future<void> signOutAccount() async {
    await push?.onSignedOut();
    await auth.signOut();
    _uploadedFor = null;
    account = PhoneAccount(cloudOn: auth.cloudOn);
    notifyListeners();
  }

  /// Server deletion, then the phone copy. Null means it finished.
  /// Without a session, local drives are left in place.
  Future<String?> deleteAccount() async {
    if (!auth.cloudOn || auth.currentUser == null) {
      return 'Sign in to delete the account. Drives on this phone stay here.';
    }
    final failure = await auth.deleteAccount();
    if (failure != null) return failure;
    await push?.onSignedOut();
    await auth.signOut();
    await _store.wipeLocalDrives();
    lessons = [];
    live = null;
    _uploadedFor = null;
    account = PhoneAccount(cloudOn: auth.cloudOn);
    notifyListeners();
    return null;
  }

  /// Upload anything waiting, then pull drives and sign-off changes.
  Future<void> refreshDrives() async {
    try {
      await _sync?.flush(force: true);
      await _sync?.pull();
    } catch (_) {
      // The outbox keeps the drive. The next resume or pull tries again.
    }
    try {
      lessons = await _store.loadLessons();
      live = lessons.where((l) => l.isOpen).firstOrNull;
    } catch (_) {
      error = 'Could not load lessons.';
    }
    notifyListeners();
  }

  Future<void> updateSettings(AppSettings next) async {
    settings = next;
    await _store.saveSettings(next);
    await _syncAutoDetectMonitoring();
    notifyListeners();
  }

  Future<void> toggleChecklist(String id) async {
    final s = settings;
    final next = switch (id) {
      'driverEd' => s.copyWith(driverEdDone: !s.driverEdDone),
      'written' => s.copyWith(writtenTestDone: !s.writtenTestDone),
      'docs' => s.copyWith(documentsReady: !s.documentsReady),
      _ => s,
    };
    if (identical(next, s)) return;
    await updateSettings(next);
  }

  Future<void> setBatteryMode(BatteryMode mode) async {
    await battery.setMode(mode);
    activity.setExitHold(mode.vehicleGateExitHold);
    await autoDetect.applyMode(mode);
    if (gps.isTracking) await gps.applyBatteryMode(mode);
    notifyListeners();
  }

  Future<void> setVehicleGate(bool enabled) async {
    await activity.setGateEnabled(enabled);
    await _syncAutoDetectMonitoring();
    notifyListeners();
  }

  Future<void> requestMotionPermission() async {
    await activity.requestSystemPrompt();
    if (settings.autoDetect) {
      await activity.start();
      await _syncAutoDetectMonitoring();
    }
    notifyListeners();
  }

  Future<void> startLesson({bool auto = false, String meet = ''}) async {
    if (live != null) return;
    error = null;
    final perm = auto
        ? await gps.requestBackgroundPermission()
        : await gps.requestForegroundPermission();
    if (perm != null) {
      error = perm;
      notifyListeners();
      if (auto) {
        autoDetect.cancelPendingStart(detail: perm);
        return;
      }
    }
    final lesson = Lesson(
      id: newDriveId(),
      start: DateTime.now(),
      status: LessonStatus.inLesson,
      autoStarted: auto,
      meet: meet,
      kind: nextKind,
    );
    live = lesson;
    liveElapsed = Duration.zero;
    lessons = [lesson, ...lessons];
    await _store.saveLessons(lessons);
    await autoDetect.stopMonitoring();
    autoDetect.pauseForActiveTrip();
    await gps.start(
      background: true,
      autoStarted: auto,
      batteryMode: battery.mode,
    );
    gps.onPosition = _onGpsPosition;
    _beginClock();
    lastAutoDetectMessage = auto ? 'Auto drive in progress' : null;
    notifyListeners();
  }

  Future<void> endLesson({bool auto = false}) async {
    if (live == null || _stopInFlight) {
      if (live == null) autoDetect.resumeAfterTrip();
      return;
    }
    _stopInFlight = true;
    final open = live!;
    final end = DateTime.now();
    final split = clock.split(open.start, end);
    var miles = gps.currentMiles;
    var fullRoute = List<GeoPoint>.from(open.route);
    var route = List<GeoPoint>.from(open.route);
    try {
      final result = await gps.stop();
      if (result.miles > 0) miles = result.miles;
      if (result.route.isNotEmpty) {
        fullRoute = List<GeoPoint>.from(result.route);
        route = GeoPoint.sparsify(result.route, maxPoints: 40);
      }
    } catch (_) {}
    final durationSeconds = end.difference(open.start).inSeconds;
    live = null;
    liveElapsed = Duration.zero;
    _tick?.cancel();
    final done = open.copyWith(
      end: end,
      durationSeconds: durationSeconds,
      nightSeconds: split.nightSeconds,
      miles: miles,
      status: LessonStatus.done,
      autoEnded: auto,
      route: route,
    );
    lessons = lessons.map((l) => l.id == done.id ? done : l).toList();
    await _store.saveLessons(lessons, fullRoutes: {done.id: fullRoute});
    if (done.kind == DriveKind.practice) wrapUpDriveId = done.id;
    unawaited(_sync?.flush());
    autoDetect.resumeAfterTrip();
    error = null;
    if (auto) {
      lastAutoDetectMessage = 'Auto-saved ${miles.toStringAsFixed(1)} mi';
    }
    _stopInFlight = false;
    await _syncAutoDetectMonitoring();
    notifyListeners();
  }

  Future<bool> logManual({
    required DateTime start,
    required DateTime end,
    double miles = 0,
    String meet = '',
    String notes = '',
    DriveKind kind = DriveKind.practice,
  }) async {
    final split = clock.split(start, end);
    final lesson = Lesson(
      id: newDriveId(),
      start: start,
      end: end,
      durationSeconds: end.difference(start).inSeconds,
      nightSeconds: split.nightSeconds,
      miles: miles,
      meet: meet,
      notes: notes,
      status: LessonStatus.done,
      kind: kind,
    );
    lessons = [lesson, ...lessons]..sort((a, b) => b.start.compareTo(a.start));
    await _store.saveLessons(lessons, manualIds: {lesson.id});
    if (lesson.kind == DriveKind.practice) wrapUpDriveId = lesson.id;
    unawaited(_sync?.flush());
    error = null;
    notifyListeners();
    return true;
  }

  void clearWrapUp() {
    if (wrapUpDriveId == null) return;
    wrapUpDriveId = null;
    notifyListeners();
  }

  Future<void> loadSignoffOptions() async {
    skillChoices = List.of(builtinSkills);
    final student = account.uploadTarget ?? account.self;
    if (student == null) {
      supervisorChoices = const [];
      notifyListeners();
      return;
    }
    try {
      final remote = await _sync?.skillProgress(student.id);
      if (remote != null && remote.isNotEmpty) skillChoices = remote;
      supervisorChoices = await auth.mySupervisors(student.id);
    } catch (_) {
      supervisorChoices = const [];
    }
    notifyListeners();
  }

  /// Save the skills, then sign once or leave the drive for the family.
  /// A drive that is already signed is left as it is.
  Future<SignoffResult> submitSignoff({
    required String driveId,
    required List<String> skillIds,
    required List<String> skillLabels,
    required SignoffPath path,
    String? supervisorId,
    String? supervisorName,
    String? initials,
  }) async {
    final index = lessons.indexWhere((lesson) => lesson.id == driveId);
    if (index < 0) {
      return const SignoffResult(status: 'error', message: 'Drive not found');
    }
    final current = lessons[index];
    if (current.isSigned) return SignoffResult.already(current);
    if (current.kind != DriveKind.practice) {
      return const SignoffResult(
        status: 'error',
        message: 'School lessons are signed by the instructor',
      );
    }

    var next = current.copyWith(
      skillIds: skillIds,
      skillLabels: skillLabels,
      familyRequested: path == SignoffPath.familySend,
    );
    if (path == SignoffPath.initials) {
      final initialsError = validateInitials(initials ?? '');
      if (initialsError != null) {
        return SignoffResult(status: 'error', message: initialsError);
      }
      final named = supervisorChoices.where(
        (person) => person.id == supervisorId,
      );
      final picked = named.isEmpty ? null : named.first;
      final name = (picked?.name ?? supervisorName ?? '').trim();
      if (supervisorChoices.isNotEmpty && picked == null) {
        return const SignoffResult(
          status: 'error',
          message: 'Pick a supervisor who can sign',
        );
      }
      if (name.isEmpty) {
        return const SignoffResult(
          status: 'error',
          message: 'Supervisor name is required',
        );
      }
      if (_sync == null) {
        next = next.copyWith(
          serverStatus: 'signed',
          signoffMethod: 'on_device',
          signerName: name,
        );
      }
      supervisorName = name;
      supervisorId = picked?.id ?? supervisorId;
      initials = initials!.trim().toUpperCase();
    } else if (path == SignoffPath.familyApprove) {
      if (!canApproveAsFamily) {
        _replaceLesson(index, next);
        await _store.saveLessons(lessons);
        return const SignoffResult(
          status: 'error',
          message: 'Only a linked family member can sign',
        );
      }
      if (_sync == null) {
        next = next.copyWith(
          serverStatus: 'signed',
          signoffMethod: 'family_account',
          signerName: 'Family member',
          familyRequested: false,
        );
      }
    }

    _replaceLesson(index, next);
    await _store.saveLessons(lessons);

    if (_sync == null || next.isSigned) {
      notifyListeners();
      if (next.isSigned) {
        return SignoffResult(
          status: 'signed',
          method: next.signoffMethod,
          signerName: next.signerName,
        );
      }
      return const SignoffResult(status: 'pending');
    }

    final sign = path == SignoffPath.familySend
        ? null
        : {
            'drive_id': driveId,
            'method': path == SignoffPath.initials
                ? 'on_device'
                : 'family_account',
            'supervisor_id': path == SignoffPath.initials ? supervisorId : null,
            'initials': path == SignoffPath.initials ? initials : null,
            'signer_name': path == SignoffPath.initials
                ? supervisorName
                : 'Family member',
          };
    await _sync.queueSignoff(driveId: driveId, skillIds: skillIds, sign: sign);
    await _sync.flush(force: true);
    if (path != SignoffPath.familySend) {
      await _sync.pull();
    }
    lessons = await _store.loadLessons();
    notifyListeners();
    final saved = lessons.cast<Lesson?>().firstWhere(
      (lesson) => lesson?.id == driveId,
      orElse: () => null,
    );
    if (saved == null) {
      return const SignoffResult(status: 'error', message: 'Drive not found');
    }
    if (saved.isSigned) {
      return SignoffResult(
        status: 'signed',
        method: saved.signoffMethod,
        signerName: saved.signerName,
      );
    }
    if (path == SignoffPath.familySend) {
      return const SignoffResult(status: 'pending');
    }
    final signError = await _syncStoreError(driveId);
    if (signError != null) {
      return SignoffResult(status: 'error', message: signError);
    }
    return const SignoffResult(
      status: 'queued',
      message: 'Pending. The sign-off sends when you are back online.',
    );
  }

  void _replaceLesson(int index, Lesson lesson) {
    lessons = [
      for (var i = 0; i < lessons.length; i++)
        if (i == index) lesson else lessons[i],
    ];
  }

  Future<String?> _syncStoreError(String driveId) async {
    final db = await _store.database;
    if (db == null) return null;
    return db.outboxError(driveId, 'sign');
  }

  Future<void> deleteLesson(String id) async {
    final existing = lessons.where((lesson) => lesson.id == id).firstOrNull;
    if (existing != null && existing.isSigned) return;
    if (live?.id == id) {
      live = null;
      _tick?.cancel();
      await gps.stop();
      autoDetect.resumeAfterTrip();
    }
    lessons = lessons.where((l) => l.id != id).toList();
    await _store.deleteLesson(id);
    notifyListeners();
  }

  void setPeriod(HoursPeriod next) {
    period = next;
    notifyListeners();
  }

  void setAppBackgrounded(bool backgrounded) {
    appInForeground = !backgrounded;
    autoDetect.setAppBackgrounded(backgrounded);
    unawaited(_syncAutoDetectMonitoring());
    if (!backgrounded) unawaited(refreshDrives());
  }

  void _startSyncTimer() {
    if (_sync == null || _syncTimer != null) return;
    _syncTimer = Timer.periodic(const Duration(seconds: 30), (_) {
      unawaited(_sync.flush());
    });
  }

  void _safeNotify() {
    notifyListeners();
  }

  void _onPowerGateChanged() {
    if (activity.inVehicle) autoDetect.wakeFromNative('motion');
    unawaited(_syncAutoDetectMonitoring());
  }

  void _onGpsPosition(Position position) {
    if (live == null || !gps.isTracking) return;
    if (!gps.isAutoStarted || !settings.autoDetect) return;
    if (!autoDetect.isTripActive) autoDetect.pauseForActiveTrip();
    autoDetect.evaluateActiveTrip(
      position,
      tripMiles: gps.currentMiles,
      walking: _isWalkingForAutoEnd,
    );
    gps.setParkSampling(autoDetect.wantsParkSampling);
    notifyListeners();
  }

  void _beginClock() {
    _tick?.cancel();
    _tick = Timer.periodic(const Duration(seconds: 1), (_) {
      if (live == null) return;
      liveElapsed = DateTime.now().difference(live!.start);
      if (gps.isAutoStarted && settings.autoDetect) {
        autoDetect.tickParkWatchdog(
          tripMiles: gps.currentMiles,
          walking: _isWalkingForAutoEnd,
        );
        gps.setParkSampling(autoDetect.wantsParkSampling);
      }
      notifyListeners();
    });
  }

  Future<void> _handleAutoLessonStarted() async {
    if (live != null || gps.isTracking || _stopInFlight) {
      autoDetect.cancelPendingStart(detail: 'Lesson already active');
      return;
    }
    lastAutoDetectMessage = 'Drive confirmed — starting lesson';
    notifyListeners();
    await startLesson(auto: true);
    if (live == null) {
      lastAutoDetectMessage = error ?? 'Could not start auto lesson GPS';
      autoDetect.resumeAfterTrip();
      await _syncAutoDetectMonitoring();
      notifyListeners();
    }
  }

  Future<void> _handleAutoLessonEnded({bool force = false}) async {
    if (live == null || _stopInFlight) {
      if (live == null) {
        autoDetect.resumeAfterTrip();
      } else {
        autoDetect.releaseEndLatch();
      }
      return;
    }
    if (!force && !gps.isAutoStarted) {
      autoDetect.releaseEndLatch();
      return;
    }
    await endLesson(auto: true);
  }

  Future<void> _syncAutoDetectMonitoring() async {
    final shouldWatch =
        settings.autoDetect && live == null && powerGatesAllowWatch;
    if (shouldWatch) {
      if (appInForeground) {
        final permError = await gps.requestBackgroundPermission();
        if (permError != null) {
          error = permError;
          notifyListeners();
          return;
        }
      }
      final wakeOk = await _idleWake.start();
      autoDetect.setNativeIdleWakeEnabled(wakeOk);
      if (!kIsWeb && Platform.isIOS) unawaited(activity.start());
      if (!autoDetect.isMonitoring) {
        await autoDetect.startMonitoring(mode: battery.mode);
      }
    } else {
      unawaited(_idleWake.stop());
      autoDetect.setNativeIdleWakeEnabled(false);
      if (live == null && !autoDetect.holdWatchDespiteGate) {
        await autoDetect.stopMonitoring();
      }
    }
    notifyListeners();
  }

  @override
  void dispose() {
    unawaited(_sessionSub?.cancel());
    activity.removeListener(_onPowerGateChanged);
    autoDetect.removeListener(_safeNotify);
    _tick?.cancel();
    _syncTimer?.cancel();
    gps.dispose();
    autoDetect.dispose();
    activity.dispose();
    unawaited(_idleWake.stop());
    super.dispose();
  }
}
