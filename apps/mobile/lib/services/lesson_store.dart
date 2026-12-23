import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

import '../models/geo_point.dart';
import '../models/lesson.dart';
import 'drive_database.dart';
import 'drive_id.dart';
import 'drive_payload.dart';

/// Settings stay in SharedPreferences. Drives live in SQLite once a database
/// is attached. [LessonStore.memory] keeps both in the subclass (tests).
class LessonStore {
  LessonStore.memory() : database = null;

  LessonStore.database(this.database);

  factory LessonStore.device() {
    return LessonStore.database(DriveDatabase.openDefault());
  }

  final Future<DriveDatabase>? database;

  /// Captured onto each new drive so a time-zone flicker does not re-upload it.
  String Function() timeZone = deviceTimeZone;

  static const lessonsKey = 'll.lessons';
  static const legacyLessonsKey = 'll.lessons.legacy';
  static const _settingsKey = 'll.settings';

  Future<List<Lesson>> loadLessons() async {
    final db = await database;
    if (db == null) return [];
    await _importLegacyOnce(db);
    return db.loadLessons();
  }

  Future<void> saveLessons(
    List<Lesson> lessons, {
    Set<String> manualIds = const {},
    Map<String, List<GeoPoint>> fullRoutes = const {},
  }) async {
    final db = await database;
    if (db == null) return;
    await db.replaceLessons(
      lessons: lessons,
      manualIds: manualIds,
      fullRoutes: fullRoutes,
      timeZone: timeZone(),
      appVersion: kPhoneAppVersion,
    );
  }

  /// Queue finished drives that were copied from the old SharedPreferences list.
  Future<void> queueLegacyUploads() async {
    final db = await database;
    if (db == null) return;
    await db.queueLegacyDrives(timeZone: timeZone());
  }

  /// Account deletion clears the phone copy. The import marker stays set.
  Future<void> wipeLocalDrives() async {
    final db = await database;
    if (db != null) await db.wipeForAccountDeletion();
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(lessonsKey);
    await prefs.remove(legacyLessonsKey);
  }

  /// Remove one drive. A full-list save must not do this: a pull may have
  /// stored a drive the list does not know about yet.
  Future<void> deleteLesson(String id) async {
    final db = await database;
    if (db == null) return;
    await db.deleteDrive(id);
  }

  Future<AppSettings> loadSettings() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_settingsKey);
    if (raw == null || raw.isEmpty) return const AppSettings();
    return AppSettings.fromJson(
      Map<String, dynamic>.from(jsonDecode(raw) as Map),
    );
  }

  Future<void> saveSettings(AppSettings settings) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_settingsKey, jsonEncode(settings.toJson()));
  }

  /// Copy `ll.lessons` into SQLite once and leave the original key in place.
  /// A second copy under `ll.lessons.legacy` is what M04 can still read.
  Future<void> _importLegacyOnce(DriveDatabase db) async {
    if (await db.legacyImported) return;
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(lessonsKey);
    if (raw != null && prefs.getString(legacyLessonsKey) == null) {
      await prefs.setString(legacyLessonsKey, raw);
    }
    final lessons = <Lesson>[];
    if (raw != null && raw.isNotEmpty) {
      final list = jsonDecode(raw) as List<dynamic>;
      for (final entry in list) {
        lessons.add(Lesson.fromJson(Map<String, dynamic>.from(entry as Map)));
      }
    }
    await db.importLegacyLessons(lessons);
  }
}
