/// Credited time is the clock from start to end.
///
/// Miles are recorded with the drive and do not change the hours.
/// A short or parked trip still counts.
class HourCredit {
  static int creditedSeconds({required int durationSeconds}) {
    if (durationSeconds <= 0) return 0;
    return durationSeconds;
  }

  static int creditedNightSeconds({
    required int durationSeconds,
    required int nightSeconds,
  }) {
    final credited = creditedSeconds(durationSeconds: durationSeconds);
    if (credited <= 0) return 0;
    return nightSeconds.clamp(0, credited);
  }

  static double hours({required int durationSeconds}) =>
      creditedSeconds(durationSeconds: durationSeconds) / 3600;
}
