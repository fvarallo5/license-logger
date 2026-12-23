import 'package:flutter_test/flutter_test.dart';
import 'package:license_logger/services/drive_id.dart';
import 'package:license_logger/state/app_state.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'helpers.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('a new drive id is a uuid', () {
    final id = newDriveId();
    expect(
      id,
      matches(
        RegExp(
          r'^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$',
        ),
      ),
    );
    expect(newDriveId(), isNot(id));
  });

  test('time zone abbreviations map to IANA names', () {
    expect(ianaTimeZone('CDT'), 'America/Chicago');
    expect(ianaTimeZone('PST'), 'America/Los_Angeles');
    expect(ianaTimeZone('America/Chicago'), 'America/Chicago');
    expect(ianaTimeZone('NotAZone'), 'UTC');
  });

  test('starting a drive assigns a uuid', () async {
    SharedPreferences.setMockInitialValues({});
    final state = AppState(store: MemoryStore(), gps: FakeTripTracker());
    addTearDown(state.dispose);
    await state.load();
    await state.startLesson();
    expect(
      state.live!.id,
      matches(RegExp(r'^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-')),
    );
  });
}
