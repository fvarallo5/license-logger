import 'package:firebase_core/firebase_core.dart';

/// The Firebase project is added at push time. Until then there is no app
/// config in the repo, and the phone does not register a device token.
FirebaseOptions? get firebaseOptions => null;
