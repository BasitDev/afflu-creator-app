import { useEffect, useRef, useState } from 'react';
import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { ActivityIndicator, AppState, Platform, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { supabase } from '../lib/supabase';
import { fetchAccount, readableError, type CreatorAccount } from '../lib/afflu-data';
import AffluAuthScreen from '../screens/AffluAuthScreen';
import CreatorWorkspace from '../screens/CreatorWorkspace';
import BrandWorkspace from '../screens/BrandWorkspace';

type ScreenProps = { title: string; message?: string; loading?: boolean; action?: string; onAction?: () => void; secondaryAction?: string; onSecondaryAction?: () => void };

function StatusScreen({ title, message, loading, action, onAction, secondaryAction, onSecondaryAction }: ScreenProps) {
  return (
    <SafeAreaView style={styles.screen}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.statusContent}>
        <Text style={styles.logo}>afflu.</Text>
        {loading && <ActivityIndicator size="large" color="#191919" style={styles.spinner} />}
        <Text style={styles.title}>{title}</Text>
        {message && <Text style={styles.body}>{message}</Text>}
        {action && onAction && <TouchableOpacity accessibilityRole="button" style={styles.button} onPress={onAction}><Text style={styles.buttonText}>{action}</Text></TouchableOpacity>}
        {secondaryAction && onSecondaryAction && <TouchableOpacity accessibilityRole="button" style={styles.secondary} onPress={onSecondaryAction}><Text style={styles.secondaryText}>{secondaryAction}</Text></TouchableOpacity>}
      </View>
    </SafeAreaView>
  );
}

type AccountGateProps = { client: SupabaseClient; session: Session; onSignOut: () => void; signOutError: string | null };

function AccountGate({ client, session, onSignOut, signOutError }: AccountGateProps) {
  const [account, setAccount] = useState<CreatorAccount | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setAccount(null);
    setError(null);
    void fetchAccount(client, session.user.id, controller.signal).then((next) => {
      if (active) setAccount(next);
    }).catch((failure) => {
      if (active && !controller.signal.aborted) setError(readableError(failure, 'Your profile could not be loaded. Please try again.'));
    });
    return () => { active = false; controller.abort(); };
  }, [attempt, client, session.user.id]);

  if (error) return <StatusScreen title="Let’s reconnect." message={signOutError ?? error} action="Try again" onAction={() => setAttempt((value) => value + 1)} secondaryAction="Log out" onSecondaryAction={onSignOut} />;
  if (!account) return <StatusScreen title="Opening your account…" loading />;
  if (account.role === 'brand') {
    return <BrandWorkspace key={session.user.id} client={client} userId={session.user.id} email={session.user.email ?? ''} onSignOut={onSignOut} signOutError={signOutError} />;
  }
  if (!account.creatorId || account.role !== 'creator') {
    return <StatusScreen title="Unsupported account" message="This beta supports creator and brand accounts only." action="Log out" onAction={onSignOut} />;
  }
  return <CreatorWorkspace key={session.user.id} client={client} account={account} email={session.user.email ?? ''} onSignOut={onSignOut} signOutError={signOutError} />;
}

export default function HomeScreen() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const mounted = useRef(false);
  const signOutLock = useRef(false);
  const currentUserId = useRef<string | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (!supabase) return;
    const client = supabase;
    let active = true;
    let authEventSeen = false;
    setReady(false);
    setAuthError(null);
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      authEventSeen = true;
      currentUserId.current = nextSession?.user.id ?? null;
      setSession(nextSession);
      setReady(true);
      setAuthError(null);
      setSignOutError(null);
    });
    void client.auth.getSession().then(({ data, error }) => {
      if (!active || authEventSeen) return;
      if (error) {
        setAuthError('We could not restore your session. Please try again.');
      } else {
        currentUserId.current = data.session?.user.id ?? null;
        setSession(data.session);
      }
      setReady(true);
    }).catch(() => {
      if (active && !authEventSeen) {
        setAuthError('We could not restore your session. Please try again.');
        setReady(true);
      }
    });

    const handleState = (state: string) => {
      if (state === 'active') void client.auth.startAutoRefresh();
      else void client.auth.stopAutoRefresh();
    };
    if (Platform.OS !== 'web') handleState(AppState.currentState);
    const appStateSubscription = Platform.OS !== 'web' ? AppState.addEventListener('change', handleState) : null;
    return () => {
      active = false;
      subscription.unsubscribe();
      appStateSubscription?.remove();
      if (Platform.OS !== 'web') void client.auth.stopAutoRefresh();
    };
  }, [attempt]);

  async function signOut() {
    if (!supabase || signOutLock.current) return;
    const ownerId = currentUserId.current;
    signOutLock.current = true;
    setSignOutError(null);
    // Unmount the user data subtree immediately while signing out.
    setSigningOut(true);
    try {
      const { error } = await supabase.auth.signOut({ scope: 'local' });
      if (!mounted.current || (currentUserId.current !== ownerId && currentUserId.current !== null)) return;
      if (error) setSignOutError('We could not log out. Please check your connection and try again.');
      else {
        currentUserId.current = null;
        setSession(null);
      }
    } catch {
      if (mounted.current && (currentUserId.current === ownerId || currentUserId.current === null)) {
        setSignOutError('We could not log out. Please check your connection and try again.');
      }
    } finally {
      signOutLock.current = false;
      if (mounted.current) setSigningOut(false);
    }
  }

  if (!supabase) return <StatusScreen title="Afflu setup is incomplete." message="Finish the connection setup on your Mac, then restart Expo to open Afflu." />;
  if (signingOut) return <StatusScreen title="Logging out…" loading />;
  if (authError) return <StatusScreen title="Let’s reconnect." message={authError} action="Try again" onAction={() => setAttempt((value) => value + 1)} />;
  if (!ready) return <StatusScreen title="Welcome to Afflu." loading />;
  if (!session) return <AffluAuthScreen client={supabase} />;
  return <AccountGate key={session.user.id} client={supabase} session={session} onSignOut={() => void signOut()} signOutError={signOutError} />;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FFF' },
  statusContent: { flex: 1, justifyContent: 'center', padding: 28 },
  logo: { fontSize: 43, fontWeight: '900', letterSpacing: -2.5, color: '#171717', marginBottom: 30 },
  spinner: { alignSelf: 'flex-start', marginBottom: 24 },
  title: { fontSize: 30, fontWeight: '800', letterSpacing: -1, color: '#191919', marginBottom: 14 },
  body: { color: '#666', fontSize: 15, lineHeight: 23, marginBottom: 20 },
  button: { backgroundColor: '#191919', padding: 17, borderRadius: 12, alignItems: 'center', marginTop: 8 },
  buttonText: { color: '#FFF', fontWeight: '700', fontSize: 14 },
  secondary: { padding: 17, alignItems: 'center' },
  secondaryText: { fontWeight: '700', color: '#444' },
});
