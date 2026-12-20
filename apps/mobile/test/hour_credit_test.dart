import 'package:flutter_test/flutter_test.dart';
import 'package:license_logger/services/hour_credit.dart';

void main() {
  test('credited seconds are the clock, including a short or parked trip', () {
    expect(HourCredit.creditedSeconds(durationSeconds: 3600), 3600);
    expect(HourCredit.creditedSeconds(durationSeconds: 1800), 1800);
    expect(HourCredit.creditedSeconds(durationSeconds: 0), 0);
    expect(HourCredit.hours(durationSeconds: 1800), 0.5);
  });

  test('night seconds stay inside the clock and are not scaled by miles', () {
    expect(
      HourCredit.creditedNightSeconds(
        durationSeconds: 7200,
        nightSeconds: 3600,
      ),
      3600,
    );
    expect(
      HourCredit.creditedNightSeconds(
        durationSeconds: 1800,
        nightSeconds: 4000,
      ),
      1800,
    );
  });
}
