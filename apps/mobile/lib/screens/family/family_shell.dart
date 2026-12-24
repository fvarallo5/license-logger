import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../screens/delete_account_screen.dart';
import '../../screens/notification_settings_screen.dart';
import '../../services/auth_gateway.dart';
import '../../services/family_api.dart';
import '../../state/app_state.dart';
import '../../theme/app_theme.dart';
import 'family_pages.dart';

/// Parent home. Same sections as the `/family` web page, plus skills and invites.
class FamilyShell extends StatefulWidget {
  const FamilyShell({
    super.key,
    this.root = true,
    this.initialTab = 0,
    this.studentId,
    this.focusDriveId,
  });

  /// False when a student who is also a parent opened this over the recorder.
  final bool root;

  /// 0 hours, 1 sign-off, 2 lessons, 3 more.
  final int initialTab;

  /// Family student a notification named. The first linked teen is used otherwise.
  final String? studentId;

  /// Practice drive a sign-off notification named. The sign list opens on it.
  final String? focusDriveId;

  @override
  State<FamilyShell> createState() => _FamilyShellState();
}

class _FamilyShellState extends State<FamilyShell> {
  int _tab = 0;
  bool _loading = true;
  bool _busy = false;
  String? _error;
  String? _notice;
  String? _studentId;
  FamilyDetail _detail = const FamilyDetail();
  FamilyProgress? _progress;
  List<FamilyDrive> _drives = const [];
  bool _moreDrives = false;
  List<SkillSeen> _skills = const [];
  List<UpcomingLesson> _lessons = const [];
  List<FamilyInvoice> _invoices = const [];
  bool _focusMissing = false;
  final _focusKey = GlobalKey();

  @override
  void initState() {
    super.initState();
    final students = context.read<AppState>().account.familyStudents;
    final requested = widget.studentId;
    _studentId = students.any((row) => row.id == requested)
        ? requested
        : (students.isEmpty ? null : students.first.id);
    final tab = widget.initialTab;
    _tab = tab < 0 ? 0 : (tab > 3 ? 3 : tab);
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  PhoneStudent? get _student {
    final id = _studentId;
    if (id == null) return null;
    for (final student in context.read<AppState>().account.familyStudents) {
      if (student.id == id) return student;
    }
    return null;
  }

  Future<void> _load({bool keepDrives = false}) async {
    final api = context.read<AppState>().family;
    final student = _student;
    if (api == null || student == null) {
      setState(() {
        _loading = false;
        _error = api == null ? 'Sign in to see the family page.' : null;
      });
      return;
    }
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final detail = await api.detail(student.id);
      final results = await Future.wait([
        api.progress(student.id),
        api.pendingDrives(student.id),
        api.skills(student.id),
        api.upcomingLessons(student.id),
        api.invoices(student.id),
      ]);
      if (!mounted) return;
      final page = results[1] as FamilyDrivePage;
      var rows = page.rows;
      var more = page.hasMore;
      final focus = widget.focusDriveId;
      if (!keepDrives && focus != null) {
        var guard = 0;
        while (more &&
            rows.isNotEmpty &&
            !rows.any((row) => row.id == focus) &&
            guard < 20) {
          guard += 1;
          final last = rows.last;
          final next = await api.pendingDrives(
            student.id,
            before: FamilyDriveCursor(startedAt: last.startedAt, id: last.id),
          );
          if (next.rows.isEmpty) {
            more = false;
            break;
          }
          rows = [...rows, ...next.rows];
          more = next.hasMore;
        }
      }
      if (!mounted) return;
      final missing =
          !keepDrives && focus != null && !rows.any((row) => row.id == focus);
      setState(() {
        _detail = detail.schoolName == null && student.schoolName != null
            ? FamilyDetail(
                instructorId: detail.instructorId,
                schoolName: student.schoolName,
                schoolPhone: detail.schoolPhone,
                timeZone: detail.timeZone,
                defaultMinutes: detail.defaultMinutes,
              )
            : detail;
        _progress = results[0] as FamilyProgress;
        if (!keepDrives) {
          _drives = rows;
          _moreDrives = more;
          _focusMissing = missing;
        }
        _skills = results[2] as List<SkillSeen>;
        _lessons = results[3] as List<UpcomingLesson>;
        _invoices = results[4] as List<FamilyInvoice>;
        _loading = false;
      });
      if (!keepDrives && focus != null && !missing) {
        WidgetsBinding.instance.addPostFrameCallback((_) {
          final node = _focusKey.currentContext;
          if (node == null || !node.mounted) return;
          unawaited(Scrollable.ensureVisible(node, alignment: 0.05));
        });
      }
    } on FamilyFailure catch (error) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = error.message;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = error.toString();
      });
    }
  }

  Future<void> _more() async {
    final api = context.read<AppState>().family;
    final student = _student;
    final last = _drives.isEmpty ? null : _drives.last;
    if (api == null || student == null || last == null || _busy) return;
    setState(() => _busy = true);
    try {
      final page = await api.pendingDrives(
        student.id,
        before: FamilyDriveCursor(startedAt: last.startedAt, id: last.id),
      );
      if (!mounted) return;
      setState(() {
        _drives = [..._drives, ...page.rows];
        _moreDrives = page.hasMore;
        _busy = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _notice = error.toString();
      });
    }
  }

  Future<String?> _sign(FamilyDrive drive) async {
    final api = context.read<AppState>().family;
    if (api == null) return 'Sign in to see the family page.';
    setState(() => _busy = true);
    try {
      await api.signDrive(drive.id);
      if (!mounted) return null;
      setState(() {
        _drives = _drives.where((row) => row.id != drive.id).toList();
        _busy = false;
        _notice = 'Practice drive signed.';
      });
      return null;
    } catch (error) {
      if (mounted) setState(() => _busy = false);
      return error.toString();
    }
  }

  Future<String?> _reject(FamilyDrive drive, String reason) async {
    final api = context.read<AppState>().family;
    if (api == null) return 'Sign in to see the family page.';
    setState(() => _busy = true);
    try {
      await api.rejectDrive(drive.id, reason);
      if (!mounted) return null;
      final name = _student?.firstName ?? 'them';
      setState(() {
        _drives = _drives.where((row) => row.id != drive.id).toList();
        _busy = false;
        _notice = 'Practice drive sent back to $name to fix.';
      });
      return null;
    } catch (error) {
      if (mounted) setState(() => _busy = false);
      return error.toString();
    }
  }

  Future<String?> _request(LessonRequest request) async {
    final api = context.read<AppState>().family;
    if (api == null) return 'Sign in to see the family page.';
    try {
      await api.requestLesson(request);
      return null;
    } catch (error) {
      return error.toString();
    }
  }

  Future<String?> _invite(String email) async {
    final api = context.read<AppState>().family;
    final student = _student;
    if (api == null || student == null) {
      return 'Sign in to see the family page.';
    }
    try {
      final invite = await api.createInvite(student.id, email);
      return invite.code;
    } catch (error) {
      return error.toString();
    }
  }

  Future<FamilyExport> _export(FamilyExportKind kind) async {
    final api = context.read<AppState>().family;
    final student = _student;
    if (api == null || student == null) {
      return const FamilyExport(
        ok: false,
        message: 'Sign in to see the family page.',
      );
    }
    return api.exportReport(student.id, kind);
  }

  void _open(Widget page) {
    Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => page));
  }

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    final students = app.account.familyStudents;
    final student = _student;
    final scheme = Theme.of(context).colorScheme;
    final zone = _lessons.isNotEmpty
        ? _lessons.first.timeZone
        : _detail.timeZone;

    final body = students.isEmpty
        ? const Padding(
            padding: EdgeInsets.all(LL.s4),
            child: FamilyEmpty(
              title: 'No Teen Linked Yet',
              body:
                  'Ask the driving school for a family invite code, then sign in again.',
            ),
          )
        : _loading
        ? const Center(child: CircularProgressIndicator())
        : _error != null
        ? Padding(
            padding: const EdgeInsets.all(LL.s4),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Text(_error!, textAlign: TextAlign.center),
                const SizedBox(height: LL.s3),
                FilledButton(onPressed: _load, child: const Text('Try again')),
              ],
            ),
          )
        : IndexedStack(
            index: _tab,
            children: [
              FamilyHoursPage(
                name: student?.firstName ?? 'your teen',
                progress: _progress,
                canSign: student?.canSign ?? false,
                onSign: () => setState(() => _tab = 1),
              ),
              FamilySignPage(
                name: student?.firstName ?? 'your teen',
                zone: zone,
                canSign: student?.canSign ?? false,
                drives: _drives,
                hasMore: _moreDrives,
                busy: _busy,
                onSign: _sign,
                onReject: _reject,
                onMore: _moreDrives ? _more : null,
                focusDriveId: widget.focusDriveId,
                focusKey: _focusKey,
                focusMissing: _focusMissing,
              ),
              if (student == null)
                const SizedBox.shrink()
              else
                FamilyLessonsPage(
                  key: ValueKey(student.id),
                  student: student,
                  detail: _detail,
                  lessons: _lessons,
                  onRequest: _request,
                ),
              FamilyMorePage(
                onSkills: () => _open(
                  _sub(
                    'Skills',
                    FamilySkillsPage(
                      name: student?.firstName ?? 'your teen',
                      skills: _skills,
                    ),
                  ),
                ),
                onNotifications: () =>
                    _open(const NotificationSettingsScreen()),
                onInvites: () => _open(
                  _sub(
                    'Family Invites',
                    FamilyInvitePage(
                      name: student?.firstName ?? 'your teen',
                      onInvite: _invite,
                    ),
                  ),
                ),
                onBilling: () => _open(
                  _sub(
                    'Billing',
                    FamilyBillingPage(
                      name: student?.firstName ?? 'your teen',
                      invoices: _invoices,
                    ),
                  ),
                ),
                onDocuments: () => _open(
                  _sub(
                    'Documents',
                    FamilyDocumentsPage(
                      name: student?.firstName ?? 'your teen',
                      onExport: _export,
                    ),
                  ),
                ),
                onSignOut: () => app.signOutAccount(),
                onDelete: () => _open(const DeleteAccountScreen()),
              ),
            ],
          );

    return Theme(
      data: Theme.of(context).copyWith(
        navigationBarTheme: NavigationBarThemeData(
          backgroundColor: scheme.surfaceContainerLowest,
          indicatorColor: scheme.primary.withValues(alpha: 0.18),
          labelTextStyle: WidgetStateProperty.resolveWith((states) {
            final selected = states.contains(WidgetState.selected);
            return TextStyle(
              fontSize: 12,
              fontWeight: selected ? FontWeight.w600 : FontWeight.w500,
              color: selected ? scheme.primary : scheme.onSurfaceVariant,
            );
          }),
          iconTheme: WidgetStateProperty.resolveWith((states) {
            final selected = states.contains(WidgetState.selected);
            return IconThemeData(
              color: selected ? scheme.primary : scheme.onSurfaceVariant,
              size: 22,
            );
          }),
        ),
      ),
      child: Scaffold(
        backgroundColor: scheme.surface,
        body: SafeArea(
          bottom: false,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              _bar(context, students, student),
              if (_notice != null)
                Padding(
                  padding: const EdgeInsets.fromLTRB(LL.s4, 0, LL.s4, LL.s2),
                  child: FamilyNote(_notice!),
                ),
              Expanded(child: body),
            ],
          ),
        ),
        bottomNavigationBar: NavigationBar(
          selectedIndex: _tab,
          onDestinationSelected: (index) => setState(() => _tab = index),
          destinations: const [
            NavigationDestination(
              icon: Icon(Icons.schedule_outlined),
              selectedIcon: Icon(Icons.schedule),
              label: 'Hours',
            ),
            NavigationDestination(
              icon: Icon(Icons.draw_outlined),
              selectedIcon: Icon(Icons.draw),
              label: 'Sign Drives',
            ),
            NavigationDestination(
              icon: Icon(Icons.calendar_month_outlined),
              selectedIcon: Icon(Icons.calendar_month),
              label: 'Lessons',
            ),
            NavigationDestination(
              icon: Icon(Icons.more_horiz),
              selectedIcon: Icon(Icons.more_horiz),
              label: 'More',
            ),
          ],
        ),
      ),
    );
  }

  Widget _bar(
    BuildContext context,
    List<PhoneStudent> students,
    PhoneStudent? student,
  ) {
    final scheme = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.fromLTRB(4, 4, LL.s3, 4),
      child: Row(
        children: [
          if (!widget.root)
            IconButton(
              tooltip: 'Back',
              onPressed: () => Navigator.of(context).maybePop(),
              icon: const Icon(Icons.arrow_back),
            )
          else
            const SizedBox(width: 12),
          Expanded(
            child: students.length > 1
                ? DropdownButton<String>(
                    isExpanded: true,
                    value: student?.id,
                    underline: const SizedBox.shrink(),
                    items: [
                      for (final row in students)
                        DropdownMenuItem(
                          value: row.id,
                          child: Text(row.displayName),
                        ),
                    ],
                    onChanged: (id) {
                      if (id == null || id == _studentId) return;
                      setState(() => _studentId = id);
                      _load();
                    },
                  )
                : Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        student?.displayName ?? 'Family',
                        style: const TextStyle(
                          fontWeight: FontWeight.w700,
                          fontSize: 18,
                        ),
                      ),
                      if ((student?.schoolName ?? _detail.schoolName) != null)
                        Text(
                          student?.schoolName ?? _detail.schoolName!,
                          style: TextStyle(color: scheme.onSurfaceVariant),
                        ),
                    ],
                  ),
          ),
        ],
      ),
    );
  }

  Widget _sub(String title, Widget child) {
    return Scaffold(
      appBar: AppBar(title: Text(title)),
      body: child,
    );
  }
}
