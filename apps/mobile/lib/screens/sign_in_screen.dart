import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../services/auth_gateway.dart';
import '../state/app_state.dart';

class SignInScreen extends StatefulWidget {
  const SignInScreen({super.key});

  @override
  State<SignInScreen> createState() => _SignInScreenState();
}

class _SignInScreenState extends State<SignInScreen> {
  final _email = TextEditingController();
  final _password = TextEditingController();
  String? _message;
  bool _busy = false;

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _run(Future<String?> Function() call) async {
    setState(() {
      _busy = true;
      _message = null;
    });
    final error = await call();
    if (!mounted) return;
    // Android Apple can return before currentUser exists. The session event
    // calls refreshAccount once the user is actually signed in.
    if (error == null && context.read<AppState>().auth.currentUser != null) {
      await context.read<AppState>().refreshAccount();
    }
    if (!mounted) return;
    setState(() {
      _busy = false;
      _message = error;
    });
  }

  Future<void> _submit(bool create) async {
    final email = _email.text.trim();
    if (!email.contains('@')) {
      setState(() => _message = 'Enter an email address.');
      return;
    }
    final issue = passwordIssue(_password.text);
    if (issue != null) {
      setState(() => _message = issue);
      return;
    }
    final auth = context.read<AppState>().auth;
    await _run(
      () => create
          ? auth.signUpWithPassword(email, _password.text)
          : auth.signInWithPassword(email, _password.text),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(24, 32, 24, 24),
          children: [
            Text('Sign in', style: Theme.of(context).textTheme.headlineSmall),
            const SizedBox(height: 8),
            Text(
              'Use the same account on this phone and on the family page.',
              style: Theme.of(context).textTheme.bodyMedium,
            ),
            const SizedBox(height: 24),
            TextField(
              controller: _email,
              keyboardType: TextInputType.emailAddress,
              autocorrect: false,
              decoration: const InputDecoration(labelText: 'Email'),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _password,
              obscureText: true,
              decoration: const InputDecoration(labelText: 'Password'),
            ),
            const SizedBox(height: 16),
            FilledButton(
              onPressed: _busy ? null : () => _submit(false),
              child: const Text('Sign in'),
            ),
            const SizedBox(height: 8),
            OutlinedButton(
              onPressed: _busy ? null : () => _submit(true),
              child: const Text('Create account'),
            ),
            const SizedBox(height: 16),
            OutlinedButton(
              onPressed: _busy
                  ? null
                  : () => _run(
                      () => context.read<AppState>().auth.signInWithApple(),
                    ),
              child: const Text('Sign in with Apple'),
            ),
            const SizedBox(height: 8),
            OutlinedButton(
              onPressed: _busy
                  ? null
                  : () => _run(
                      () => context.read<AppState>().auth.signInWithGoogle(),
                    ),
              child: const Text('Sign in with Google'),
            ),
            if (_message != null) ...[
              const SizedBox(height: 16),
              Text(
                _message!,
                style: TextStyle(color: Theme.of(context).colorScheme.error),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
