/// Sign-in, school linking, supervisors, and account deletion for the phone.
///
/// [LocalAuthGateway] is the default. The live app passes a Supabase gateway
/// only when cloud sync is compiled on. Tests pass a fake.
library;

class AuthUser {
  const AuthUser({required this.id, this.email});

  final String id;
  final String? email;
}

class PhoneStudent {
  const PhoneStudent({
    required this.id,
    required this.firstName,
    required this.lastName,
    required this.relation,
    required this.canSign,
    this.schoolId,
    this.schoolName,
    this.stateCode,
  });

  final String id;
  final String firstName;
  final String lastName;
  final String relation;
  final bool canSign;
  final String? schoolId;
  final String? schoolName;
  final String? stateCode;

  bool get isSelf => relation == 'self';

  String get displayName {
    final name = '$firstName $lastName'.trim();
    return name.isEmpty ? 'Student' : name;
  }
}

class PhoneAccount {
  const PhoneAccount({
    required this.cloudOn,
    this.user,
    this.accountType,
    this.students = const [],
  });

  final bool cloudOn;
  final AuthUser? user;
  final String? accountType;
  final List<PhoneStudent> students;

  bool get signedIn => user != null;

  /// A new account still needs a school, an independent profile, or a family link.
  /// Staff with no student row use the desk and are not held on this screen.
  bool get needsLink =>
      cloudOn && signedIn && students.isEmpty && accountType != 'staff';

  PhoneStudent? get self {
    for (final student in students) {
      if (student.isSelf) return student;
    }
    return null;
  }

  /// Self profile wins. One family student is used. Several are not guessed.
  PhoneStudent? get uploadTarget {
    final mine = self;
    if (mine != null) return mine;
    if (students.length == 1) return students.single;
    return null;
  }

  /// Parents linked to someone else's student. The recorder stays for [self].
  List<PhoneStudent> get familyStudents =>
      students.where((student) => !student.isSelf).toList();

  /// A signed-in parent with no student profile of their own.
  bool get familyOnly =>
      cloudOn && signedIn && self == null && familyStudents.isNotEmpty;
}

class SupervisorPerson {
  const SupervisorPerson({
    required this.id,
    required this.name,
    required this.relationship,
    required this.meetsRequirements,
    required this.canSign,
    required this.signedCount,
  });

  final String id;
  final String name;
  final String relationship;
  final bool meetsRequirements;
  final bool canSign;
  final int signedCount;
}

class DeletionPreview {
  const DeletionPreview({
    required this.status,
    this.reason,
    this.kept = const [],
    this.deleted = const [],
  });

  final String status;
  final String? reason;
  final List<String> kept;
  final List<String> deleted;

  bool get refused => status == 'refused';
}

class LinkOutcome {
  const LinkOutcome._(
    this.status, {
    this.message,
    this.schoolName,
    this.studentId,
  });

  const LinkOutcome.ok() : this._('ok');

  const LinkOutcome.confirm({required String schoolName, String? studentId})
    : this._('confirm', schoolName: schoolName, studentId: studentId);

  const LinkOutcome.error(String message) : this._('error', message: message);

  final String status;
  final String? message;
  final String? schoolName;
  final String? studentId;

  bool get isOk => status == 'ok';
  bool get needsConfirm => status == 'confirm';
}

/// At least 10 characters, with a letter and a number.
String? passwordIssue(String password) {
  if (password.length < 10) return 'Use at least 10 characters.';
  final letter = RegExp(r'[A-Za-z]').hasMatch(password);
  final digit = RegExp(r'\d').hasMatch(password);
  if (!letter || !digit) return 'Use a letter and a number.';
  return null;
}

/// School codes are 6 letters or digits. Dashes and spaces are ignored.
String normalizeSchoolCode(String raw) {
  return raw.replaceAll(RegExp(r'[^A-Za-z0-9]'), '').toUpperCase();
}

String? schoolCodeIssue(String raw) {
  final code = normalizeSchoolCode(raw);
  if (code.length != 6) return 'Enter the 6-character school code.';
  return null;
}

abstract class AuthGateway {
  bool get cloudOn;

  AuthUser? get currentUser;

  /// A sign-in session arrived. Android Sign in with Apple opens the browser
  /// and the session shows up here, after that launch has already returned.
  Stream<AuthUser?> get sessionChanges;

  Future<String?> signInWithPassword(String email, String password);

  Future<String?> signUpWithPassword(String email, String password);

  Future<String?> signInWithApple();

  Future<String?> signInWithGoogle();

  Future<void> signOut();

  Future<String?> accountType();

  Future<List<PhoneStudent>> myStudents();

  Future<Map<String, dynamic>> claimStudent(String code);

  Future<Map<String, dynamic>> createIndependent({
    required String firstName,
    required String lastName,
    required String stateCode,
    DateTime? birthday,
  });

  Future<Map<String, dynamic>> joinSchool(String studentId, String code);

  Future<Map<String, dynamic>> redeemFamily(String code);

  Future<List<SupervisorPerson>> mySupervisors(String studentId);

  Future<String?> saveSupervisor({
    required String studentId,
    String? id,
    required String name,
    required String relationship,
    required bool meetsRequirements,
  });

  Future<String?> deactivateSupervisor(String id);

  Future<DeletionPreview> requestDeletion();

  /// Calls the delete-account function. Null means the server accepted it.
  Future<String?> deleteAccount();
}

class LocalAuthGateway implements AuthGateway {
  const LocalAuthGateway();

  @override
  bool get cloudOn => false;

  @override
  AuthUser? get currentUser => null;

  @override
  Stream<AuthUser?> get sessionChanges => const Stream.empty();

  @override
  Future<String?> signInWithPassword(String email, String password) async =>
      'Cloud sync is off';

  @override
  Future<String?> signUpWithPassword(String email, String password) async =>
      'Cloud sync is off';

  @override
  Future<String?> signInWithApple() async => 'Cloud sync is off';

  @override
  Future<String?> signInWithGoogle() async => 'Cloud sync is off';

  @override
  Future<void> signOut() async {}

  @override
  Future<String?> accountType() async => null;

  @override
  Future<List<PhoneStudent>> myStudents() async => const [];

  @override
  Future<Map<String, dynamic>> claimStudent(String code) async => const {
    'status': 'invalid',
  };

  @override
  Future<Map<String, dynamic>> createIndependent({
    required String firstName,
    required String lastName,
    required String stateCode,
    DateTime? birthday,
  }) async => const {'status': 'invalid'};

  @override
  Future<Map<String, dynamic>> joinSchool(
    String studentId,
    String code,
  ) async => const {'status': 'invalid'};

  @override
  Future<Map<String, dynamic>> redeemFamily(String code) async => const {
    'status': 'invalid',
  };

  @override
  Future<List<SupervisorPerson>> mySupervisors(String studentId) async =>
      const [];

  @override
  Future<String?> saveSupervisor({
    required String studentId,
    String? id,
    required String name,
    required String relationship,
    required bool meetsRequirements,
  }) async => 'Cloud sync is off';

  @override
  Future<String?> deactivateSupervisor(String id) async => 'Cloud sync is off';

  @override
  Future<DeletionPreview> requestDeletion() async =>
      const DeletionPreview(status: 'refused', reason: 'Sign in first.');

  @override
  Future<String?> deleteAccount() async =>
      'Sign in to delete the account. Drives on this phone stay here.';
}

Map<String, dynamic> asRpcMap(dynamic raw) {
  if (raw is Map<String, dynamic>) return raw;
  if (raw is Map) return Map<String, dynamic>.from(raw);
  return {};
}

List<String> rpcLines(dynamic raw) {
  if (raw is! List) return const [];
  return raw.map((line) => line.toString()).toList();
}
