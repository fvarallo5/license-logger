import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:license_logger/data/log_layouts.dart';
import 'package:license_logger/data/state_rules.dart';
import 'package:license_logger/screens/end_of_drive_screen.dart';
import 'package:license_logger/services/drive_signoff.dart';
import 'package:license_logger/state/app_state.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'helpers.dart';

/// Pump past the post-frame load. pumpAndSettle never returns while the
/// loading indicator is on screen.
Future<void> _showScreen(WidgetTester tester) async {
  await tester.pump();
  await tester.pump();
  await tester.pump();
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  Future<AppState> openPending() async {
    final state = AppState(store: MemoryStore(), gps: FakeTripTracker());
    // Load assets before the widget binding's fake async starts waiting on
    // the bundle channel. A widget test that awaits rootBundle first never
    // reaches its first pump.
    state.rules = StateRulesRepo.fromJsonString(
      File('assets/data/state_rules.json').readAsStringSync(),
    );
    state.layouts = Layouts.fromJsonString(
      File('assets/data/log_layouts.json').readAsStringSync(),
    );
    await state.load();
    await state.logManual(
      start: DateTime(2026, 4, 2, 16),
      end: DateTime(2026, 4, 2, 17),
      miles: 3,
    );
    return state;
  }

  testWidgets('initials sign the drive and the family path is closed', (
    tester,
  ) async {
    final state = await openPending();
    addTearDown(state.dispose);
    expect(state.totalHours, 0);
    expect(state.pendingHours, closeTo(1, 0.001));

    tester.view.physicalSize = const Size(800, 2400);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(
      ChangeNotifierProvider<AppState>.value(
        value: state,
        child: MaterialApp(
          home: EndOfDriveScreen(driveId: state.lessons.single.id),
        ),
      ),
    );
    await _showScreen(tester);

    expect(find.text('Pending'), findsWidgets);
    expect(find.text('Sign with initials'), findsOneWidget);
    expect(find.text('Send to family'), findsOneWidget);

    await tester.tap(find.text('Lane changes'));
    await tester.pump();
    await tester.enterText(find.byType(TextField).at(0), 'Pat Morales');
    await tester.enterText(find.byType(TextField).at(1), 'pm');
    await tester.tap(find.text('Sign with initials'));
    await _showScreen(tester);

    expect(
      find.text('Signed by Pat Morales · initials on this phone'),
      findsOneWidget,
    );
    expect(find.text('Sign with initials'), findsNothing);
    expect(find.text('Send to family'), findsNothing);
    expect(find.text('Signed drives cannot be edited.'), findsOneWidget);
    expect(state.totalHours, closeTo(1, 0.001));
    expect(state.pendingHours, 0);
    expect(state.lessons.single.skillLabels, ['Lane changes']);

    final again = await state.submitSignoff(
      driveId: state.lessons.single.id,
      skillIds: const [],
      skillLabels: const [],
      path: SignoffPath.familySend,
    );
    expect(again.status, 'already_signed');
    expect(state.lessons.single.signoffMethod, 'on_device');
  });

  testWidgets('sending to family stays pending until that account signs', (
    tester,
  ) async {
    final state = await openPending();
    addTearDown(state.dispose);
    tester.view.physicalSize = const Size(800, 2400);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(
      ChangeNotifierProvider<AppState>.value(
        value: state,
        child: MaterialApp(
          home: EndOfDriveScreen(driveId: state.lessons.single.id),
        ),
      ),
    );
    await _showScreen(tester);

    await tester.tap(find.text('Send to family'));
    await _showScreen(tester);

    expect(find.text('Pending · sent to your family'), findsOneWidget);
    expect(state.lessons.single.isPending, isTrue);
    expect(state.totalHours, 0);
    expect(find.text('Sign with initials'), findsOneWidget);
  });
}
