import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:crypto/crypto.dart';
import 'package:flutter/foundation.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:sign_in_with_apple/sign_in_with_apple.dart';
import 'package:supabase_flutter/supabase_flutter.dart' hide AuthUser;

import 'auth_gateway.dart';
import 'cloud_sync.dart';

/// Email, Apple, and Google against the local or hosted Supabase project.
/// Apple and Google providers are switched on in Supabase at push time.
class SupabaseAuthGateway implements AuthGateway {
  SupabaseAuthGateway({CloudSync? cloud})
    : _cloud = cloud ?? CloudSync.instance;

  final CloudSync _cloud;

  SupabaseClient? get _client => _cloud.client;

  @override
  bool get cloudOn => CloudSync.enabled && _client != null;

  @override
  AuthUser? get currentUser {
    final user = _client?.auth.currentUser;
    if (user == null) return null;
    return AuthUser(id: user.id, email: user.email);
  }

  @override
  Stream<AuthUser?> get sessionChanges {
    final client = _client;
    if (client == null) return const Stream.empty();
    return client.auth.onAuthStateChange
        .where(
          (state) =>
              state.event == AuthChangeEvent.signedIn &&
              state.session?.user != null,
        )
        .map((state) {
          final user = state.session!.user;
          return AuthUser(id: user.id, email: user.email);
        });
  }

  @override
  Future<String?> signInWithPassword(String email, String password) {
    return _auth(() async {
      final client = _needClient();
      await client.auth.signInWithPassword(
        email: email.trim(),
        password: password,
      );
    });
  }

  @override
  Future<String?> signUpWithPassword(String email, String password) {
    return _auth(() async {
      final client = _needClient();
      final result = await client.auth.signUp(
        email: email.trim(),
        password: password,
      );
      if (result.session == null) {
        throw const AuthException('Check your email to confirm, then sign in.');
      }
    });
  }

  @override
  Future<String?> signInWithApple() {
    return _auth(() async {
      // Android cannot use the Apple plugin's web redirect. Supabase's
      // /auth/v1/callback does not return the identity token to the app.
      // The app scheme is the redirect already allowed in config.toml.
      if (appleSignInUsesAppRedirect(android: !kIsWeb && Platform.isAndroid)) {
        final client = _needClient();
        final opened = await client.auth.signInWithOAuth(
          OAuthProvider.apple,
          redirectTo: appleAndroidRedirect,
        );
        // signInWithOAuth returns when the browser opens. The session
        // arrives later on onAuthStateChange.
        await waitForAppleSession(
          opened: opened,
          sessionReady: client.auth.currentSession != null,
          sessionArrived: client.auth.onAuthStateChange.map(
            (state) => state.session != null,
          ),
        );
        return;
      }
      final rawNonce = _nonce();
      final hashed = sha256.convert(utf8.encode(rawNonce)).toString();
      final credential = await SignInWithApple.getAppleIDCredential(
        scopes: const [
          AppleIDAuthorizationScopes.email,
          AppleIDAuthorizationScopes.fullName,
        ],
        nonce: hashed,
      );
      final token = credential.identityToken;
      if (token == null || token.isEmpty) {
        throw const AuthException('Apple did not return a sign-in token.');
      }
      await _needClient().auth.signInWithIdToken(
        provider: OAuthProvider.apple,
        idToken: token,
        nonce: rawNonce,
      );
    });
  }

  @override
  Future<String?> signInWithGoogle() {
    return _auth(() async {
      if (CloudSync.googleWebClientId.isEmpty ||
          (!kIsWeb && Platform.isIOS && CloudSync.googleIosClientId.isEmpty)) {
        throw const AuthException(
          'Google sign-in is turned on when the app is published.',
        );
      }
      final google = GoogleSignIn(
        clientId: CloudSync.googleIosClientId.isEmpty
            ? null
            : CloudSync.googleIosClientId,
        serverClientId: CloudSync.googleWebClientId,
      );
      final account = await google.signIn();
      if (account == null) {
        throw const AuthException('Google sign-in was cancelled.');
      }
      final auth = await account.authentication;
      final idToken = auth.idToken;
      if (idToken == null || idToken.isEmpty) {
        throw const AuthException('Google did not return a sign-in token.');
      }
      await _needClient().auth.signInWithIdToken(
        provider: OAuthProvider.google,
        idToken: idToken,
        accessToken: auth.accessToken,
      );
    });
  }

  @override
  Future<void> signOut() async {
    await _client?.auth.signOut();
  }

  @override
  Future<String?> accountType() async {
    final raw = await _rpc('my_account_context');
    final type = raw['account_type'];
    return type is String ? type : null;
  }

  @override
  Future<List<PhoneStudent>> myStudents() async {
    final client = _needClient();
    final raw = await client.rpc('my_students');
    if (raw is! List) return const [];
    return raw.map((row) {
      final map = asRpcMap(row);
      return PhoneStudent(
        id: map['student_id'].toString(),
        firstName: map['first_name']?.toString() ?? '',
        lastName: map['last_name']?.toString() ?? '',
        relation: map['relation']?.toString() ?? '',
        canSign: map['can_sign'] == true,
        schoolId: map['school_id']?.toString(),
        schoolName: map['school_name']?.toString(),
        stateCode: map['state_code']?.toString(),
      );
    }).toList();
  }

  @override
  Future<Map<String, dynamic>> claimStudent(String code) {
    return _rpc('claim_student_profile', {'p_join_code': code});
  }

  @override
  Future<Map<String, dynamic>> createIndependent({
    required String firstName,
    required String lastName,
    required String stateCode,
    DateTime? birthday,
  }) {
    return _rpc('create_independent_student', {
      'p_first_name': firstName,
      'p_last_name': lastName,
      'p_birthday': birthday?.toIso8601String().substring(0, 10),
      'p_state_code': stateCode,
      'p_for': 'self',
    });
  }

  @override
  Future<Map<String, dynamic>> joinSchool(String studentId, String code) {
    return _rpc('join_school_with_code', {
      'p_student_id': studentId,
      'p_join_code': code,
    });
  }

  @override
  Future<Map<String, dynamic>> redeemFamily(String code) {
    return _rpc('redeem_family_invite', {'p_code': code});
  }

  @override
  Future<List<SupervisorPerson>> mySupervisors(String studentId) async {
    final client = _needClient();
    final raw = await client.rpc(
      'my_supervisors',
      params: {'p_student_id': studentId},
    );
    if (raw is! List) return const [];
    return raw.map((row) {
      final map = asRpcMap(row);
      return SupervisorPerson(
        id: map['id'].toString(),
        name: map['name']?.toString() ?? '',
        relationship: map['relationship']?.toString() ?? '',
        meetsRequirements: map['meets_requirements'] == true,
        canSign: map['can_sign'] == true,
        signedCount: int.tryParse('${map['signed_count']}') ?? 0,
      );
    }).toList();
  }

  @override
  Future<String?> saveSupervisor({
    required String studentId,
    String? id,
    required String name,
    required String relationship,
    required bool meetsRequirements,
  }) {
    return _auth(() async {
      await _rpc('save_supervisor', {
        'p_student_id': studentId,
        'p_id': id,
        'p_name': name,
        'p_relationship': relationship,
        'p_meets_requirements': meetsRequirements,
      });
    });
  }

  @override
  Future<String?> deactivateSupervisor(String id) {
    return _auth(() async {
      await _rpc('deactivate_supervisor', {'p_id': id});
    });
  }

  @override
  Future<DeletionPreview> requestDeletion() async {
    final raw = await _rpc('request_account_deletion');
    return DeletionPreview(
      status: raw['status']?.toString() ?? 'ok',
      reason: raw['reason']?.toString(),
      kept: rpcLines(raw['kept']),
      deleted: rpcLines(raw['deleted']),
    );
  }

  @override
  Future<String?> deleteAccount() async {
    try {
      final client = _needClient();
      await client.functions.invoke('delete-account');
      return null;
    } on FunctionException catch (error) {
      final details = error.details;
      if (details is Map && details['error'] is String) {
        return details['error'] as String;
      }
      return error.reasonPhrase ?? 'Could not delete the account.';
    } catch (error) {
      return error.toString();
    }
  }

  SupabaseClient _needClient() {
    final client = _client;
    if (client == null) throw const AuthException('Cloud sync is off');
    return client;
  }

  Future<Map<String, dynamic>> _rpc(
    String name, [
    Map<String, dynamic>? params,
  ]) async {
    final client = _needClient();
    final raw = await client.rpc(name, params: params);
    return asRpcMap(raw);
  }

  Future<String?> _auth(Future<void> Function() body) async {
    try {
      await body();
      return null;
    } on AuthException catch (error) {
      return error.message;
    } on SignInWithAppleAuthorizationException catch (error) {
      if (error.code == AuthorizationErrorCode.canceled) {
        return 'Apple sign-in was cancelled.';
      }
      return error.message;
    } on PostgrestException catch (error) {
      return error.message;
    } catch (error) {
      return error.toString();
    }
  }
}

/// Android Sign in with Apple returns to the app. Not `/auth/v1/callback`.
const appleAndroidRedirect = 'com.ultraforge.licenselogger://login-callback';

/// Finish Android Apple only once a session exists.
///
/// [opened] is the browser launch. [sessionReady] is a session that is already
/// on the client. Otherwise this waits until [sessionArrived] says one exists.
Future<void> waitForAppleSession({
  required bool opened,
  required bool sessionReady,
  required Stream<bool> sessionArrived,
}) async {
  if (!opened) {
    throw const AuthException('Apple sign-in could not open.');
  }
  if (sessionReady) return;
  await sessionArrived.firstWhere((ready) => ready);
}

/// Android uses [appleAndroidRedirect]. Other platforms use the identity token.
bool appleSignInUsesAppRedirect({required bool android}) => android;

String _nonce([int length = 32]) {
  const chars =
      '0123456789ABCDEFGHIJKLMNOPQRSTUVXYZabcdefghijklmnopqrstuvwxyz-._';
  final random = Random.secure();
  return List.generate(
    length,
    (_) => chars[random.nextInt(chars.length)],
  ).join();
}
