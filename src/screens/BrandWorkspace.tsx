import FulfillmentPanel from './FulfillmentPanel';
import BrandCampaignManager, { type CampaignInfo } from './BrandCampaignManager';
import ApplicantProfile from './ApplicantProfile';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  ActivityIndicator, Alert, AppState, RefreshControl, ScrollView, StatusBar,
  StyleSheet, Text, TouchableOpacity, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

type BrandRow = { id: string; name: string };
type CampaignRow = CampaignInfo;
type ApplicationRow = { id: string; campaign_id: string; creator_id: string; status: 'pending'|'accepted'|'rejected'; applied_at: string; reviewed_at: string | null };
type Props = { client: SupabaseClient; userId: string; email: string; onSignOut: () => void; signOutError: string | null };

function dateText(value: string | null): string {
  if (!value) return 'Not available';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? 'Not available' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export default function BrandWorkspace({ client, userId, email, onSignOut, signOutError }: Props) {
  const [brands, setBrands] = useState<BrandRow[]>([]);
  const [campaigns, setCampaigns] = useState<CampaignRow[]>([]);
  const [applications, setApplications] = useState<ApplicationRow[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const mounted = useRef(false);
  const revision = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const updating = useRef(false);

  const refresh = useCallback(async () => {
    if (!mounted.current) return;
    const ticket = ++revision.current;
    controller.current?.abort();
    const signal = new AbortController();
    controller.current = signal;
    setRefreshing(true);
    try {
      const brandResponse = await client.from('brands').select('id,name').eq('owner_id', userId).abortSignal(signal.signal);
      if (brandResponse.error) throw brandResponse.error;
      const ownBrands = (brandResponse.data ?? []) as BrandRow[];
      const brandIds = ownBrands.map((b) => b.id);
      let ownCampaigns: CampaignRow[] = [];
      let ownApplications: ApplicationRow[] = [];
      if (brandIds.length) {
        const campaignResponse = await client.from('campaigns')
          .select('id,brand_id,title,product_name,status,description,product_value,gift_quantity,cpa_type,cpa_value,brief,requirements').in('brand_id', brandIds)
          .order('created_at', { ascending: false }).abortSignal(signal.signal);
        if (campaignResponse.error) throw campaignResponse.error;
        ownCampaigns = (campaignResponse.data ?? []) as CampaignRow[];
        const campaignIds = ownCampaigns.map((c) => c.id);
        if (campaignIds.length) {
          const applicationResponse = await client.from('applications')
            .select('id,campaign_id,creator_id,status,applied_at,reviewed_at')
            .in('campaign_id', campaignIds).order('applied_at', { ascending: false })
            .abortSignal(signal.signal);
          if (applicationResponse.error) throw applicationResponse.error;
          ownApplications = (applicationResponse.data ?? []) as ApplicationRow[];
        }
      }
      if (!mounted.current || signal.signal.aborted || ticket !== revision.current) return;
      setBrands(ownBrands);
      setCampaigns(ownCampaigns);
      setApplications(ownApplications);
      setLoaded(true);
      setError(null);
    } catch (failure) {
      if (mounted.current && ticket === revision.current && !signal.signal.aborted)
        setError('Could not load your brand applications. Check your connection and press Refresh.');
    } finally {
      if (mounted.current && ticket === revision.current) setRefreshing(false);
    }
  }, [client, userId]);

  useEffect(() => {
    mounted.current = true;
    void refresh();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active' && mounted.current && !updating.current) void refresh();
    });
    return () => {
      mounted.current = false;
      ++revision.current;
      controller.current?.abort();
      subscription.remove();
    };
  }, [refresh]);

  const review = async (item: ApplicationRow, decision: 'accepted' | 'rejected') => {
    if (updating.current || item.status !== 'pending') return;
    updating.current = true;
    setProcessingId(item.id);
    setError(null);
    setNotice(null);
    try {
      const result = await client.rpc('review_brand_application', {
        p_application_id: item.id, p_decision: decision,
      });
      if (result.error) throw result.error;
      const changed = Array.isArray(result.data) ? result.data[0] : null;
      if (!changed || changed.application_id !== item.id || changed.new_status !== decision)
        throw new Error('Unexpected review response');
      if (!mounted.current) return;
      setApplications((prev) => prev.map((app) => app.id === item.id
        ? { ...app, status: decision, reviewed_at: changed.decision_at }
        : app));
      setNotice(decision === 'accepted' ? 'Application accepted.' : 'Application rejected.');
      void refresh();
    } catch {
      if (mounted.current) {
        setError('Could not confirm this decision. Refresh before retrying. It may already have been reviewed.');
      }
    } finally {
      updating.current = false;
      if (mounted.current) setProcessingId(null);
    }
  };

  function confirmReview(item: ApplicationRow, decision: 'accepted' | 'rejected') {
    Alert.alert(
      decision === 'accepted' ? 'Accept application?' : 'Reject application?',
      'This decision will be saved to Supabase and cannot be changed in this beta.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: decision === 'accepted' ? 'Accept' : 'Reject', style: decision === 'rejected' ? 'destructive' : 'default', onPress: () => { void review(item, decision); } },
      ],
    );
  }

  const names = new Map(campaigns.map((c) => [c.id, c]));
  const pending = applications.filter((a) => a.status === 'pending');
  const decided = applications.filter((a) => a.status !== 'pending');

  const card = (app: ApplicationRow) => {
    const campaign = names.get(app.campaign_id);
    return <View key={app.id} style={styles.card}>
      <Text style={styles.label}>{campaign?.product_name ?? 'Campaign'}</Text>
      <Text style={styles.titleSmall}>{campaign?.title ?? 'Gift application'}</Text>
      <Text style={styles.meta}>Application ref: {app.id.slice(0, 8).toUpperCase()}</Text>
      <Text style={styles.meta}>Applied: {dateText(app.applied_at)}</Text>
      <ApplicantProfile key={app.creator_id} client={client} creatorId={app.creator_id} />
      <View style={[styles.chip, app.status === 'accepted' && styles.approvedChip, app.status === 'rejected' && styles.rejectedChip]}>
        <Text style={styles.chipText}>{app.status === 'pending' ? 'Pending review' : app.status === 'accepted' ? 'Accepted' : 'Rejected'}</Text>
      </View>
      {app.status === 'accepted' ? <FulfillmentPanel client={client} applicationId={app.id} role="brand" /> : null}
      {app.status === 'pending' ? <View style={styles.actions}>
        <TouchableOpacity accessibilityRole="button" disabled={processingId !== null}
          style={[styles.acceptButton, processingId !== null && styles.disabled]}
          onPress={() => confirmReview(app, 'accepted')}>
          {processingId === app.id ? <ActivityIndicator color="#FFF" /> : <Text style={styles.acceptText}>Accept</Text>}
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" disabled={processingId !== null}
          style={[styles.rejectButton, processingId !== null && styles.disabled]}
          onPress={() => confirmReview(app, 'rejected')}>
          <Text style={styles.rejectText}>Reject</Text>
        </TouchableOpacity>
      </View> : <Text style={styles.meta}>Reviewed: {dateText(app.reviewed_at)}</Text>}
    </View>;
  };

  return <SafeAreaView style={styles.screen} edges={['top','left','right']}>
    <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
    <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}>
      <View style={styles.header}>
        <View><Text style={styles.logo}>afflu.</Text><Text style={styles.kicker}>BRAND BETA · V0.8</Text></View>
        <TouchableOpacity accessibilityRole="button" onPress={onSignOut}><Text style={styles.logout}>LOG OUT</Text></TouchableOpacity>
      </View>
      <Text style={styles.eyebrow}>BRAND WORKSPACE</Text>
      <Text style={styles.title}>Your applications.</Text>
      <Text style={styles.subtitle}>Review creators applying to your gift campaigns.</Text>
      <Text style={styles.meta}>Signed in: {email}</Text>
      {error ? <View style={styles.error}><Text style={styles.errorText}>{error}</Text></View> : null}
      {signOutError ? <Text style={styles.errorText}>{signOutError}</Text> : null}
      {notice ? <View style={styles.success}><Text style={styles.successText}>{notice}</Text></View> : null}
      <TouchableOpacity accessibilityRole="button" style={styles.refresh} onPress={() => void refresh()} disabled={refreshing}>
        <Text style={styles.refreshText}>Refresh applications</Text>
      </TouchableOpacity>
      {!loaded && refreshing ? <ActivityIndicator style={{ marginTop: 28 }} /> : null}
      {loaded && !brands.length ? <Text style={styles.placeholder}>No brand is linked to this account.</Text> : null}
      {brands.map((brand) => <View style={styles.brandBox} key={brand.id}>
        <Text style={styles.brandName}>{brand.name}</Text>
        <Text style={styles.meta}>{campaigns.filter((campaign) => campaign.brand_id === brand.id).length} campaigns</Text>
      </View>)}
      <BrandCampaignManager client={client} brands={brands} campaigns={campaigns} onChange={refresh} />
      <Text style={styles.section}>Pending review · {pending.length}</Text>
      {loaded && pending.length === 0 ? <Text style={styles.placeholder}>No applications awaiting review.</Text> : null}
      {pending.map(card)}
      <Text style={styles.section}>Reviewed · {decided.length}</Text>
      {loaded && decided.length === 0 ? <Text style={styles.placeholder}>Decisions will appear here.</Text> : null}
      {decided.map(card)}
      <Text style={styles.footer}>Private Afflu Beta. All changes are saved to Supabase.</Text>
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FFF' },
  content: { paddingHorizontal: 24, paddingBottom: 70 },
  header: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginTop: 18, marginBottom: 65 },
  logo: { fontSize: 42, letterSpacing: -3, fontWeight: '900', color: '#171717' },
  kicker: { fontSize: 10, letterSpacing: 2.3, fontWeight: '800', color: '#888' },
  logout: { color: '#555', fontWeight: '800', fontSize: 12, marginTop: 18 },
  eyebrow: { color: '#888', fontWeight: '800', letterSpacing: 3, fontSize: 12 },
  title: { marginTop: 20, fontSize: 39, lineHeight: 46, fontWeight: '900', letterSpacing: -1.4, color: '#191919' },
  titleSmall: { fontSize: 19, fontWeight: '800', color: '#171717', marginTop: 5 },
  subtitle: { marginTop: 15, marginBottom: 20, color: '#777', fontSize: 16, lineHeight: 25 },
  section: { marginTop: 32, marginBottom: 12, fontSize: 21, fontWeight: '900', color: '#171717' },
  brandBox: { padding: 18, borderRadius: 16, backgroundColor: '#F3F3F3', marginTop: 20 },
  brandName: { fontWeight: '800', color: '#171717', fontSize: 18 },
  meta: { color: '#888', fontSize: 12, marginTop: 9 },
  card: { borderColor: '#E5E5E5', borderWidth: 1, borderRadius: 20, padding: 18, marginVertical: 9 },
  label: { color: '#999', fontSize: 12, fontWeight: '700' },
  chip: { backgroundColor: '#FFF0D1', alignSelf: 'flex-start', paddingVertical: 10, paddingHorizontal: 13, borderRadius: 10, marginTop: 18 },
  approvedChip: { backgroundColor: '#E8F4ED' }, rejectedChip: { backgroundColor: '#F6EAEA' },
  chipText: { fontWeight: '800', color: '#6F511D', fontSize: 12 },
  actions: { flexDirection: 'row', marginTop: 20, gap: 12 },
  acceptButton: { flex: 1, backgroundColor: '#171717', borderRadius: 12, alignItems: 'center', paddingVertical: 17 },
  acceptText: { color: '#FFF', fontWeight: '800' },
  rejectButton: { flex: 1, borderColor: '#171717', borderWidth: 1, borderRadius: 12, alignItems: 'center', paddingVertical: 17 },
  rejectText: { color: '#171717', fontWeight: '800' },
  disabled: { opacity: 0.5 },
  error: { backgroundColor: '#FAE8E7', padding: 14, borderRadius: 12, marginTop: 12 },
  errorText: { color: '#AD3434', fontSize: 14 },
  success: { backgroundColor: '#E8F4EC', padding: 14, borderRadius: 12, marginTop: 12 },
  successText: { color: '#286B42', fontSize: 14 },
  placeholder: { color: '#999', fontSize: 14, marginTop: 8, lineHeight: 21 },
  refresh: { alignSelf: 'flex-start', marginTop: 14 }, refreshText: { color: '#555', fontWeight: '700', textDecorationLine: 'underline' },
  footer: { marginTop: 60, color: '#AAA', fontSize: 12, textAlign: 'center' },
});
