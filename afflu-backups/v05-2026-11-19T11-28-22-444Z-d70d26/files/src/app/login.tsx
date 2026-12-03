import { useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { supabase } from '../lib/supabase';

export default function LoginScreen() {
  const [mode, setMode] = useState<'login' | 'signup'>('signup');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!email.trim() || !password || (mode === 'signup' && !name.trim())) {
      Alert.alert('Missing information', 'Please complete all fields.');
      return;
    }
    if (mode === 'signup' && password.length < 8) {
      Alert.alert('Password too short', 'Use at least 8 characters.');
      return;
    }
    setBusy(true);
    try {
      if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim().toLowerCase(), password,
          options: { data: { role: 'creator', full_name: name.trim() } },
        });
        if (error) throw error;
        if (!data.session) Alert.alert('Check your email', 'Confirm your email using the link sent by Supabase, then return here and log in.');
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
        if (error) throw error;
      }
    } catch (error) {
      Alert.alert('Authentication issue', error instanceof Error ? error.message : 'Please try again.');
    } finally { setBusy(false); }
  };

  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.logo}>afflu.</Text>
          <Text style={styles.kicker}>CREATOR BETA</Text>
          <Text style={styles.heading}>{mode === 'signup' ? 'Join the next wave.' : 'Welcome back.'}</Text>
          <Text style={styles.description}>Get discovered by brands through gifting and measurable performance.</Text>
          {mode === 'signup' && <TextInput style={styles.input} placeholder="Your name" autoCapitalize="words" value={name} onChangeText={setName} />}
          <TextInput style={styles.input} placeholder="Email address" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} value={email} onChangeText={setEmail} />
          <TextInput style={styles.input} placeholder="Password" secureTextEntry autoCapitalize="none" value={password} onChangeText={setPassword} />
          <TouchableOpacity style={styles.button} onPress={submit} disabled={busy}>
            {busy ? <ActivityIndicator color="white"/> : <Text style={styles.buttonText}>{mode === 'signup' ? 'Create creator account' : 'Log in'}</Text>}
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setMode(mode === 'signup' ? 'login' : 'signup')}>
            <Text style={styles.switch}>{mode === 'signup' ? 'Already registered? Log in' : 'New to Afflu? Create an account'}</Text>
          </TouchableOpacity>
          <Text style={styles.note}>Test access only. No real campaign applications or payments are submitted at this stage.</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  flex: {flex:1}, screen: {flex:1,backgroundColor:'#fff'}, content: { flexGrow:1, paddingHorizontal:28,paddingTop:52,paddingBottom:40 },
  logo: {fontSize:45,fontWeight:'900',letterSpacing:-3,color:'#151515'}, kicker:{fontSize:11,letterSpacing:2,color:'#888',marginTop:38,fontWeight:'700'},
  heading:{fontSize:37,fontWeight:'800',lineHeight:43,marginTop:14,color:'#151515'},description:{fontSize:15,lineHeight:24,color:'#777',marginTop:16,marginBottom:34},
  input:{backgroundColor:'#F5F5F5',borderRadius:12,padding:17,fontSize:16,marginBottom:13,color:'#171717'},
  button:{backgroundColor:'#171717',borderRadius:12,padding:18,alignItems:'center',marginTop:9},buttonText:{color:'white',fontWeight:'700',fontSize:15},
  switch:{textAlign:'center',fontWeight:'600',marginTop:25,color:'#222'},note:{fontSize:11,lineHeight:17,color:'#999',marginTop:48,textAlign:'center'}
});
