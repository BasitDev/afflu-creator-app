import { useEffect, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView,
  StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

type Props = { client: SupabaseClient };

function authMessage(error: unknown): string {
  const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
  if (code === 'invalid_credentials') return 'The email or password is incorrect. Please try again.';
  if (code === 'email_not_confirmed') return 'Please confirm your email, then return here to log in.';
  if (code === 'user_already_exists' || code === 'email_exists') return 'An account already exists for this email. Please log in.';
  if (code === 'weak_password') return 'Choose a stronger password with at least 8 characters.';
  if (code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit') return 'Too many attempts. Please wait a little and try again.';
  if (code === 'email_address_not_authorized') return 'This email is not enabled for the private beta yet. Please contact Afflu.';
  if (code === 'signup_disabled') return 'New registrations are not open yet. Please contact Afflu.';
  return 'We could not complete this request. Check your connection and try again.';
}

export default function AffluAuthScreen({ client }: Props) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const mounted = useRef(false);
  const submitting = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  async function submit() {
    if (submitting.current) return;
    const normalizedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setError('Please enter a valid email address.'); return;
    }
    if (!password || (mode === 'signup' && (!name.trim() || password.length < 8))) {
      setError(mode === 'signup' ? 'Enter your name and a password with at least 8 characters.' : 'Please enter your password.'); return;
    }
    submitting.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (mode === 'signup') {
        const result = await client.auth.signUp({
          email: normalizedEmail, password,
          options: { data: { role: 'creator', full_name: name.trim() } },
        });
        if (!mounted.current) return;
        if (result.error) { setError(authMessage(result.error)); return; }
        setPassword('');
        if (!result.data.session) {
          setMode('login');
          setNotice('Check your email for a confirmation link. After confirming, return here and log in. If you already have an account, log in with your existing password.');
        }
      } else {
        const result = await client.auth.signInWithPassword({ email: normalizedEmail, password });
        if (!mounted.current) return;
        if (result.error) setError(authMessage(result.error));
        else setPassword('');
      }
    } catch {
      if (mounted.current) setError('We could not connect. Please check your connection and try again.');
    } finally {
      submitting.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  function changeMode() {
    if (submitting.current) return;
    setMode((value) => value === 'login' ? 'signup' : 'login');
    setPassword('');
    setError(null);
    setNotice(null);
  }

  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.logo}>afflu.</Text>
          <Text style={styles.kicker}>{mode === 'signup' ? 'CREATOR BETA' : 'AFFLU BETA'}</Text>
          <Text style={styles.heading}>{mode === 'signup' ? 'Join the next wave.' : 'Welcome back.'}</Text>
          <Text style={styles.description}>{mode === 'signup' ? 'Discover brands, receive gifts and earn from the content you create.' : 'Sign in to your creator or brand workspace.'}</Text>
          {notice && <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text>}
          {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          {mode === 'signup' && (
            <TextInput accessibilityLabel="Your name" style={styles.input} placeholder="Your name"
              placeholderTextColor="#8A8A8A" autoCapitalize="words" value={name} onChangeText={setName}
              editable={!busy} textContentType="name" />
          )}
          <TextInput accessibilityLabel="Email address" style={styles.input} placeholder="Email address"
            placeholderTextColor="#8A8A8A" keyboardType="email-address" autoCapitalize="none" autoCorrect={false}
            value={email} onChangeText={setEmail} editable={!busy} textContentType="emailAddress" />
          <View style={styles.passwordRow}>
            <TextInput accessibilityLabel="Password" style={styles.passwordInput} placeholder="Password"
              placeholderTextColor="#8A8A8A" secureTextEntry={!showPassword} autoCapitalize="none" autoCorrect={false}
              value={password} onChangeText={setPassword} editable={!busy}
              textContentType={mode === 'signup' ? 'newPassword' : 'password'}
              returnKeyType="done" onSubmitEditing={() => void submit()} />
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
              onPress={() => setShowPassword((value) => !value)} style={styles.showButton}>
              <Text style={styles.showText}>{showPassword ? 'Hide' : 'Show'}</Text>
            </TouchableOpacity>
          </View>
          <TouchableOpacity accessibilityRole="button" style={[styles.button, busy && styles.disabled]}
            onPress={() => void submit()} disabled={busy}>
            {busy ? <ActivityIndicator color="#FFF" /> : <Text style={styles.buttonText}>{mode === 'signup' ? 'Create creator account' : 'Log in'}</Text>}
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" onPress={changeMode} disabled={busy} style={styles.switchButton}>
            <Text style={styles.switchText}>{mode === 'signup' ? 'Already registered? Log in' : 'New to Afflu? Create an account'}</Text>
          </TouchableOpacity>
          <Text style={styles.note}>Private Afflu beta · v0.6</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: '#FFF' },
  content: { flexGrow: 1, paddingHorizontal: 28, paddingTop: 45, paddingBottom: 36 },
  logo: { fontSize: 45, fontWeight: '900', letterSpacing: -3, color: '#151515' },
  kicker: { fontSize: 11, letterSpacing: 2, color: '#777', marginTop: 37, fontWeight: '700' },
  heading: { fontSize: 37, fontWeight: '800', lineHeight: 43, marginTop: 14, color: '#151515', letterSpacing: -1 },
  description: { fontSize: 15, lineHeight: 24, color: '#707070', marginTop: 16, marginBottom: 30 },
  input: { backgroundColor: '#F5F5F5', borderRadius: 12, padding: 17, fontSize: 16, marginBottom: 13, color: '#171717' },
  passwordRow: { backgroundColor: '#F5F5F5', borderRadius: 12, flexDirection: 'row', alignItems: 'center', marginBottom: 13 },
  passwordInput: { flex: 1, padding: 17, fontSize: 16, color: '#171717' },
  showButton: { padding: 16 },
  showText: { fontSize: 12, fontWeight: '700', color: '#505050' },
  button: { backgroundColor: '#171717', borderRadius: 12, padding: 18, minHeight: 55, alignItems: 'center', justifyContent: 'center', marginTop: 9 },
  disabled: { opacity: 0.6 },
  buttonText: { color: '#FFF', fontWeight: '700', fontSize: 15 },
  switchButton: { paddingVertical: 20, marginTop: 5 },
  switchText: { textAlign: 'center', fontWeight: '600', color: '#222' },
  note: { fontSize: 11, color: '#888', marginTop: 30, textAlign: 'center' },
  error: { color: '#9E271B', backgroundColor: '#FFF0EC', padding: 14, borderRadius: 10, lineHeight: 21, marginBottom: 17 },
  notice: { color: '#27583B', backgroundColor: '#EEF7EF', padding: 14, borderRadius: 10, lineHeight: 21, marginBottom: 17 },
});
