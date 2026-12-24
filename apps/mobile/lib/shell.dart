import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import 'dart:async';

import 'screens/family/family_shell.dart';
import 'screens/dashboard_screen.dart';
import 'screens/notice_page.dart';
import 'screens/end_of_drive_screen.dart';
import 'screens/lessons_screen.dart';
import 'screens/license/license_hub_screen.dart';
import 'screens/link_school_screen.dart';
import 'screens/profile_screen.dart';
import 'screens/sign_in_screen.dart';
import 'screens/student/me_screen.dart';
import 'state/app_state.dart';
import 'widgets/bottom_bar.dart';

class AppShell extends StatefulWidget {
  const AppShell({super.key});

  @override
  State<AppShell> createState() => _AppShellState();
}

class _AppShellState extends State<AppShell> with WidgetsBindingObserver {
  int _index = 0;
  String? _openingWrapUp;
  AppState? _listened;
  bool _pushHome = false;
  bool _pushBound = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final state = context.read<AppState>();
    if (!identical(_listened, state)) {
      _listened?.removeListener(_onWrapUp);
      _listened = state;
      state.addListener(_onWrapUp);
    }
  }

  @override
  void dispose() {
    _listened?.removeListener(_onWrapUp);
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  void _onWrapUp() {
    final id = _listened?.wrapUpDriveId;
    if (!mounted || id == null || _openingWrapUp == id) return;
    _openingWrapUp = id;
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      if (!mounted || _listened?.wrapUpDriveId != id) return;
      await Navigator.of(context).push(
        MaterialPageRoute<void>(builder: (_) => EndOfDriveScreen(driveId: id)),
      );
      if (!mounted) return;
      context.read<AppState>().clearWrapUp();
      _openingWrapUp = null;
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    final backgrounded = state != AppLifecycleState.resumed;
    context.read<AppState>().setAppBackgrounded(backgrounded);
  }

  void _bindPush(AppState state) {
    final push = state.push;
    if (push == null || _pushBound) return;
    _pushBound = true;
    push.listen((notice) {
      if (!mounted) return;
      openNotice(context, notice);
    });
    unawaited(push.start());
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    if (state.loaded && state.account.signedIn && !state.account.needsLink) {
      _bindPush(state);
      if (!_pushHome) {
        _pushHome = true;
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (!mounted) return;
          unawaited(context.read<AppState>().push?.onHome());
        });
      }
    } else if (!state.account.signedIn) {
      _pushHome = false;
    }
    if (!state.loaded) {
      return const Scaffold(body: Center(child: CircularProgressIndicator()));
    }
    if (state.account.cloudOn && !state.account.signedIn) {
      return const SignInScreen();
    }
    if (state.account.needsLink) {
      return const LinkSchoolScreen();
    }
    if (state.account.familyOnly) {
      return const FamilyShell();
    }
    if (!state.settings.profileReady) {
      return const ProfileScreen();
    }

    Widget tab(Widget root) => SafeArea(bottom: false, child: root);

    return Scaffold(
      body: IndexedStack(
        index: _index,
        children: [
          tab(
            DashboardScreen(
              onOpenProfile: () => setState(() => _index = 3),
              onOpenLogs: () => setState(() => _index = 1),
            ),
          ),
          tab(const LessonsScreen()),
          tab(const LicenseHubScreen()),
          tab(const MeScreen()),
        ],
      ),
      bottomNavigationBar: LLBottomBar(
        index: _index,
        onTap: (i) => setState(() => _index = i),
        items: const [
          (Icons.home_outlined, Icons.home_rounded, 'Home'),
          (Icons.route_outlined, Icons.route_rounded, 'Drives'),
          (
            Icons.workspace_premium_outlined,
            Icons.workspace_premium_rounded,
            'License',
          ),
          (Icons.person_outline_rounded, Icons.person_rounded, 'Me'),
        ],
      ),
    );
  }
}
