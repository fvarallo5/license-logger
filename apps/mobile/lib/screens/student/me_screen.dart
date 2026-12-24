import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../format.dart';
import '../../screens/delete_account_screen.dart';
import '../../screens/family/family_shell.dart';
import '../../screens/hours_screen.dart';
import '../../screens/link_school_screen.dart';
import '../../screens/notification_settings_screen.dart';
import '../../screens/profile_screen.dart';
import '../../screens/settings_sheet.dart';
import '../../screens/supervisors_sheet.dart';
import '../../state/app_state.dart';
import '../../theme/app_theme.dart';
import '../../widgets/ll_widgets.dart';

/// Me: profile, permit, family practice, settings.
class MeScreen extends StatelessWidget {
  const MeScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    final s = app.settings;
    final j = app.jurisdiction;
    final name = s.displayName.isEmpty ? 'Student' : s.displayName;
    final self = app.account.self;
    final schoolName = self?.schoolName;
    final canNameSupervisor =
        app.account.uploadTarget != null &&
        (app.account.uploadTarget!.isSelf || app.account.uploadTarget!.canSign);
    return ListView(
      padding: const EdgeInsets.fromLTRB(LL.s4, 0, LL.s4, LL.s6),
      children: [
        LLTopBar(
          center: Text('Me', style: llText(LL.fsLg, weight: FontWeight.w600)),
          trailing: IconButton(
            tooltip: 'Settings',
            onPressed: () => showSettingsSheet(context),
            icon: const Icon(Icons.settings_outlined),
          ),
        ),
        const SizedBox(height: LL.s2),
        LLCard(
          onTap: () => Navigator.of(context).push(
            MaterialPageRoute(
              builder: (_) => const ProfileScreen(editing: true),
            ),
          ),
          child: Row(
            children: [
              Avatar(app.initials, size: 56),
              const SizedBox(width: LL.s4),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(name, style: llText(LL.fsXl, weight: FontWeight.w600)),
                    const SizedBox(height: 2),
                    Text(
                      s.permitIssued == null
                          ? 'Add the day you got your permit'
                          : 'Permit issued ${fmtDateLong(s.permitIssued!)} · ${j?.stateName ?? s.stateName}',
                      style: llText(LL.fsXs + 1, color: LL.textMuted),
                    ),
                  ],
                ),
              ),
              const Icon(Icons.chevron_right_rounded, color: LL.textMuted),
            ],
          ),
        ),
        const SizedBox(height: LL.s3),
        LLCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Container(
                    width: 44,
                    height: 44,
                    decoration: BoxDecoration(
                      color: LL.successSoft,
                      borderRadius: BorderRadius.circular(LL.rMd),
                    ),
                    child: const Icon(
                      Icons.family_restroom_rounded,
                      color: LL.success,
                    ),
                  ),
                  const SizedBox(width: LL.s3),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          schoolName == null
                              ? 'Practicing with family'
                              : 'Linked to $schoolName',
                          style: llText(LL.fsMd, weight: FontWeight.w600),
                        ),
                        Text(
                          schoolName == null
                              ? 'No driving school linked yet'
                              : 'Signed drives stay with the school',
                          style: llText(LL.fsXs + 1, color: LL.textMuted),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: LL.s3),
              Text(
                schoolName == null
                    ? 'Log drives and track your state’s hours on this phone. Join a school when you have a code. Drives already logged stay with you.'
                    : 'Practice drives you log here upload to $schoolName.',
                style: llText(LL.fsSm, color: LL.textMuted, height: 1.45),
              ),
              if (app.account.signedIn &&
                  self != null &&
                  self.schoolId == null) ...[
                const SizedBox(height: LL.s3),
                Align(
                  alignment: Alignment.centerLeft,
                  child: TextButton(
                    onPressed: () => Navigator.of(context).push(
                      MaterialPageRoute(
                        builder: (_) => const LinkSchoolScreen(joinOnly: true),
                      ),
                    ),
                    child: const Text('Join a school'),
                  ),
                ),
              ],
            ],
          ),
        ),
        const SizedBox(height: LL.s3),
        LLCard(
          padding: const EdgeInsets.symmetric(
            horizontal: LL.s4,
            vertical: LL.s1,
          ),
          child: Column(
            children: [
              _Row(Icons.badge_outlined, 'Account type', trailing: 'Student'),
              _Row(
                Icons.ios_share_rounded,
                'Copy hours report',
                onTap: () => copyHoursReport(context, app),
              ),
              _Row(
                Icons.tune_rounded,
                'GPS and auto-track',
                onTap: () => showSettingsSheet(context),
              ),
              if (app.account.familyStudents.isNotEmpty)
                _Row(
                  Icons.family_restroom_outlined,
                  'Family',
                  onTap: () => Navigator.of(context).push(
                    MaterialPageRoute(
                      builder: (_) => const FamilyShell(root: false),
                    ),
                  ),
                ),
              if (canNameSupervisor)
                _Row(
                  Icons.draw_outlined,
                  'Supervisors',
                  onTap: () =>
                      showSupervisorsSheet(context, app.account.uploadTarget!),
                ),
              _Row(
                Icons.notifications_outlined,
                'Notifications',
                onTap: () => Navigator.of(context).push(
                  MaterialPageRoute(
                    builder: (_) => const NotificationSettingsScreen(),
                  ),
                ),
              ),
              if (app.account.signedIn)
                _Row(
                  Icons.logout_rounded,
                  'Sign out',
                  onTap: () => app.signOutAccount(),
                ),
              _Row(
                Icons.delete_outline_rounded,
                'Delete account',
                onTap: () => Navigator.of(context).push(
                  MaterialPageRoute(
                    builder: (_) => const DeleteAccountScreen(),
                  ),
                ),
                last: true,
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _Row extends StatelessWidget {
  const _Row(
    this.icon,
    this.label, {
    this.trailing,
    this.onTap,
    this.last = false,
  });
  final IconData icon;
  final String label;
  final String? trailing;
  final VoidCallback? onTap;
  final bool last;

  @override
  Widget build(BuildContext context) => InkWell(
    onTap: onTap,
    child: Container(
      height: 52,
      decoration: BoxDecoration(
        border: last
            ? null
            : const Border(bottom: BorderSide(color: LL.border)),
      ),
      child: Row(
        children: [
          Icon(icon, size: 20, color: LL.textMuted),
          const SizedBox(width: LL.s3),
          Expanded(
            child: Text(
              label,
              style: llText(LL.fsSm + 1, weight: FontWeight.w500),
            ),
          ),
          if (trailing != null)
            Text(trailing!, style: llText(LL.fsSm, color: LL.textMuted)),
          if (onTap != null)
            const Icon(Icons.chevron_right_rounded, color: LL.textMuted),
        ],
      ),
    ),
  );
}
