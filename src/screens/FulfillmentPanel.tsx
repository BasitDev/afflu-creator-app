import { useCallback, useEffect, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  ActivityIndicator, Alert, AppState, Linking, StyleSheet, Text,
  TextInput, TouchableOpacity, View,
} from 'react-native';

type Stage = 'shipped' | 'received' | 'content_submitted';
type Row = { application_id: string; stage: Stage; content_url: string | null; updated_at: string };
type Props = { client: SupabaseClient; applicationId: string; role: 'brand' | 'creator'; refreshKey?: number };

const stageNames: Record<Stage, string> = {
  shipped: 'Gift shipped', received: 'Gift received', content_submitted: 'Content submitted',
};

export default function FulfillmentPanel({ client, applicationId, role, refreshKey = 0 }: Props) {
  const [progress, setProgress] = useState<Row | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);
  const sequence = useRef(0);
  const locked = useRef(false);

  const load = useCallback(async () => {
    const ticket = ++sequence.current;
    setLoading(true);
    try {
      const { data, error: requestError } = await client.from('fulfillment_progress')
        .select('application_id,stage,content_url,updated_at')
        .eq('application_id', applicationId).maybeSingle();
      if (requestError) throw requestError;
      if (!alive.current || ticket !== sequence.current) return;
      setProgress(data as Row | null);
      setError(null);
    } catch {
      if (alive.current && ticket === sequence.current)
        setError('Activation could not be loaded. Tap Refresh to try again.');
    } finally {
      if (alive.current && ticket === sequence.current) setLoading(false);
    }
  }, [applicationId, client]);

  useEffect(() => {
    alive.current = true;
    void load();
    const listener = AppState.addEventListener('change', state => {
      if (state === 'active' && !locked.current) void load();
    });
    return () => { alive.current = false; ++sequence.current; listener.remove(); };
  }, [load, refreshKey]);

  async function act(action: Stage) {
    if (locked.current || loading || error) return;
    locked.current = true;
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      const { data, error: requestError } = await client.rpc('advance_gift_activation', {
        p_application_id: applicationId, p_action: action,
        p_content_url: action === 'content_submitted' ? url.trim() : null,
      });
      if (requestError) throw requestError;
      const updated = Array.isArray(data) ? data[0] : null;
      if (!updated || updated.new_stage !== action) throw new Error('Invalid response');
      if (!alive.current) return;
      setMessage(action === 'shipped' ? 'Shipment recorded.' : action === 'received' ? 'Delivery confirmed.' : 'Content link saved.');
      setUrl('');
      await load();
    } catch {
      if (alive.current) setError('The update was not confirmed. Refresh before retrying.');
    } finally { locked.current = false; if (alive.current) setBusy(false); }
  }

  function confirm(action: Stage) {
    const label = action === 'shipped' ? 'Mark shipped' : action === 'received' ? 'Confirm delivery' : 'Submit content';
    Alert.alert(label + '?', 'This action will be saved to your account and cannot be undone in this beta.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Confirm', onPress: () => { void act(action); } },
    ]);
  }

  const canSubmit = /^https:\/\/(www\.)?(instagram\.com\/(reel|p)\/|tiktok\.com\/@.+\/video\/)/i.test(url.trim()) && url.trim().length <= 500;
  return <View style={styles.panel}>
    <Text style={styles.heading}>ACTIVATION MANAGEMENT · V0.7</Text>
    <Text style={styles.stage}>{loading ? 'Loading…' : error ? 'Status unavailable' : progress ? stageNames[progress.stage] : 'Awaiting shipment'}</Text>
    <Text style={styles.hint}>{!progress
      ? 'The brand confirms when the gift has been shipped.'
      : progress.stage === 'shipped'
        ? 'The creator confirms when the product has arrived.'
        : progress.stage === 'received'
          ? 'The creator can now submit the published content link.'
          : 'The content link has been saved. Performance tracking is not yet active.'}</Text>
    {error && <Text style={styles.error}>{error}</Text>}
    {message && <Text style={styles.success}>{message}</Text>}
    <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={() => void load()}><Text style={styles.refresh}>Refresh activation</Text></TouchableOpacity>
    {!loading && !error && role === 'brand' && !progress && <TouchableOpacity accessibilityRole="button"
      style={[styles.button, busy && styles.disabled]} disabled={busy}
      onPress={() => confirm('shipped')}>
      {busy ? <ActivityIndicator color="#FFF" /> : <Text style={styles.buttonText}>Mark gift as shipped</Text>}
    </TouchableOpacity>}
    {!loading && !error && role === 'creator' && progress?.stage === 'shipped' && <TouchableOpacity accessibilityRole="button"
      style={[styles.button, busy && styles.disabled]} disabled={busy}
      onPress={() => confirm('received')}>
      {busy ? <ActivityIndicator color="#FFF" /> : <Text style={styles.buttonText}>Confirm gift received</Text>}
    </TouchableOpacity>}
    {!loading && !error && role === 'creator' && progress?.stage === 'received' && <>
      <TextInput style={styles.input} accessibilityLabel="Published content URL" placeholder="Instagram Reel or TikTok video URL"
        placeholderTextColor="#888" autoCapitalize="none" autoCorrect={false} keyboardType="url" value={url} onChangeText={setUrl} maxLength={500} />
      <TouchableOpacity accessibilityRole="button" style={[styles.button, (!canSubmit || busy) && styles.disabled]}
        disabled={!canSubmit || busy} onPress={() => confirm('content_submitted')}>
        {busy ? <ActivityIndicator color="#FFF" /> : <Text style={styles.buttonText}>Submit content link</Text>}
      </TouchableOpacity>
    </>}
    {progress?.content_url && <TouchableOpacity accessibilityRole="link" onPress={() => {
      void Linking.openURL(progress.content_url!).catch(() => setError('Unable to open the content link.'));
    }}><Text style={styles.refresh}>View published content</Text></TouchableOpacity>}
  </View>;
}

const styles = StyleSheet.create({
  panel: { marginTop: 18, borderTopWidth: 1, borderTopColor: '#E6E6E6', paddingTop: 15 },
  heading: { fontSize: 10, fontWeight: '800', letterSpacing: 1.3, color: '#888' },
  stage: { fontSize: 17, fontWeight: '800', color: '#191919', marginTop: 10 },
  hint: { fontSize: 12, color: '#777', lineHeight: 20, marginTop: 8 },
  refresh: { fontSize: 12, fontWeight: '700', color: '#444', textDecorationLine: 'underline', paddingVertical: 11 },
  button: { marginTop: 10, backgroundColor: '#191919', borderRadius: 12, padding: 14, alignItems: 'center', minHeight: 48 },
  buttonText: { color: '#FFF', fontSize: 13, fontWeight: '800' },
  disabled: { opacity: 0.45 },
  input: { backgroundColor: '#F4F4F4', borderRadius: 10, padding: 13, marginTop: 13, color: '#191919', fontSize: 13 },
  error: { color: '#9B3434', fontSize: 12, marginTop: 8, lineHeight: 18 },
  success: { color: '#2B6E46', fontSize: 12, marginTop: 8 },
});
