import FulfillmentPanel from './FulfillmentPanel';
import CreatorProfileEditor from './CreatorProfileEditor';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  ActivityIndicator, AppState, Image, RefreshControl, ScrollView, StatusBar,
  StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  applicationLabel, campaignIsOpen, commission, euro, fetchSnapshot,
  mergeApplication, readableError, sendApplication,
  type Campaign, type CreatorAccount, type CreatorApplication, type CreatorSnapshot,
} from '../lib/afflu-data';

type Tab = 'discover' | 'activations' | 'earnings' | 'profile';
type Props = {
  client: SupabaseClient;
  account: CreatorAccount;
  email: string;
  onSignOut: () => void;
  signOutError: string | null;
};

const emptySnapshot: CreatorSnapshot = { campaigns: [], applications: [] };

function displayDate(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value.length === 10 ? `${value}T12:00:00Z` : value);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function GiftArtwork({ campaign, large = false }: { campaign: Campaign; large?: boolean }) {
  const [failed, setFailed] = useState(false);
  const imageUrl = campaign.imageUrl;
  useEffect(() => { setFailed(false); }, [imageUrl]);
  const hasImage = !failed && imageUrl !== null && /^https?:\/\//.test(imageUrl);
  return (
    <View style={[styles.productImage, large && styles.largeImage]}>
      {hasImage
        ? <Image source={{ uri: imageUrl }} style={styles.image} resizeMode="cover" onError={() => setFailed(true)} accessibilityLabel={campaign.productName} />
        : <Text style={large ? styles.largeGiftIcon : styles.giftIcon}>🎁</Text>}
      <View style={styles.giftBadge}><Text style={styles.badgeText}>GIFT + CPA</Text></View>
    </View>
  );
}

function PrimaryButton({ label, onPress, disabled = false, loading = false }: {
  label: string; onPress: () => void; disabled?: boolean; loading?: boolean;
}) {
  return <TouchableOpacity accessibilityRole="button" disabled={disabled || loading} onPress={onPress}
    style={[styles.button, (disabled || loading) && styles.disabledButton]}>
    {loading ? <ActivityIndicator color="#FFF" /> : <Text style={styles.buttonText}>{label}</Text>}
  </TouchableOpacity>;
}

function StatusBadge({ application }: { application: CreatorApplication }) {
  const accepted = application.status === 'accepted';
  const rejected = application.status === 'rejected';
  return <View style={[styles.statusBadge, accepted && styles.acceptedBadge, rejected && styles.rejectedBadge]}>
    <Text style={[styles.statusText, accepted && styles.acceptedText, rejected && styles.rejectedText]}>{applicationLabel(application.status)}</Text>
  </View>;
}

export default function CreatorWorkspace({ client, account, email, onSignOut, signOutError }: Props) {
  const creatorId = account.creatorId!;
  const [tab, setTab] = useState<Tab>('discover');
  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [snapshot, setSnapshot] = useState<CreatorSnapshot>(emptySnapshot);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [applyId, setApplyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const mounted = useRef(false);
  const refreshVersion = useRef(0);
  const refreshController = useRef<AbortController | null>(null);
  const requests = useRef(new Set<AbortController>());
  const applyLock = useRef(false);

  const refresh = useCallback(async () => {
    if (!mounted.current) return;
    const version = ++refreshVersion.current;
    refreshController.current?.abort();
    const controller = new AbortController();
    refreshController.current = controller;
    requests.current.add(controller);
    setRefreshing(true);
    try {
      const next = await fetchSnapshot(client, creatorId, controller.signal);
      if (!mounted.current || version !== refreshVersion.current || controller.signal.aborted) return;
      setSnapshot(next);
      setHasLoaded(true);
      setError(null);
    } catch (failure) {
      if (mounted.current && version === refreshVersion.current && !controller.signal.aborted) {
        setError(readableError(failure, 'We could not refresh your gifts and applications. Please try again.'));
      }
    } finally {
      requests.current.delete(controller);
      if (mounted.current && version === refreshVersion.current) setRefreshing(false);
    }
  }, [client, creatorId]);

  useEffect(() => {
    mounted.current = true;
    void refresh();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active' && mounted.current) void refresh();
    });
    return () => {
      mounted.current = false;
      ++refreshVersion.current;
      subscription.remove();
      requests.current.forEach((controller) => controller.abort());
      requests.current.clear();
    };
  }, [refresh]);

  function navigate(next: Tab) {
    setSelectedCampaignId(null);
    setNotice(null);
    setTab(next);
    if (next === 'activations') void refresh();
  }

  async function apply(campaign: Campaign) {
    if (applyLock.current || !hasLoaded || !campaignIsOpen(campaign)) return;
    if (snapshot.applications.some((item) => item.campaignId === campaign.id)) return;
    applyLock.current = true;
    setApplyId(campaign.id);
    setError(null);
    setNotice(null);
    const controller = new AbortController();
    requests.current.add(controller);
    try {
      const saved = await sendApplication(client, creatorId, campaign.id, controller.signal);
      if (!mounted.current || controller.signal.aborted) return;
      // A refresh started before this insert must not overwrite the saved row.
      ++refreshVersion.current;
      refreshController.current?.abort();
      setSnapshot((current) => ({ ...current, applications: mergeApplication(current.applications, saved, creatorId) }));
      setSelectedCampaignId(null);
      setTab('activations');
      setNotice('Your application is saved to your account.');
      void refresh();
    } catch (failure) {
      if (mounted.current && !controller.signal.aborted) {
        setError(readableError(failure, 'We could not confirm your application. Refresh Activations before trying again.'));
      }
    } finally {
      requests.current.delete(controller);
      applyLock.current = false;
      if (mounted.current) setApplyId(null);
    }
  }

  const filteredCampaigns = snapshot.campaigns.filter((campaign) =>
    `${campaign.brandName} ${campaign.productName} ${campaign.title}`.toLowerCase().includes(search.trim().toLowerCase()),
  );
  const selectedCampaign = selectedCampaignId === null ? null
    : snapshot.campaigns.find((campaign) => campaign.id === selectedCampaignId)
      ?? snapshot.applications.find((application) => application.campaignId === selectedCampaignId)?.campaign
      ?? null;

  function renderDiscover() {
    return <>
      <Text style={styles.eyebrow}>THE GIFT MARKETPLACE</Text>
      <Text style={styles.heroTitle}>Discover your{'\n'}next gift.</Text>
      <Text style={styles.subtitle}>Discover brands, receive gifts and earn from the content you create.</Text>
      <TextInput accessibilityLabel="Search brands or products" style={styles.search}
        placeholder="Search brands or products" placeholderTextColor="#888"
        value={search} onChangeText={setSearch} autoCorrect={false} />
      <View style={styles.sectionHeading}>
        <View><Text style={styles.sectionTitle}>Available gifts</Text><Text style={styles.muted}>{filteredCampaigns.length} {filteredCampaigns.length === 1 ? 'opportunity' : 'opportunities'}</Text></View>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Refresh gifts" onPress={() => void refresh()} disabled={refreshing} style={styles.refreshButton}>
          <Text style={styles.refreshText}>{refreshing ? 'Refreshing…' : 'Refresh'}</Text>
        </TouchableOpacity>
      </View>
      <View style={styles.grid}>
        {filteredCampaigns.map((campaign) => {
          const application = snapshot.applications.find((item) => item.campaignId === campaign.id);
          return <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${campaign.productName} by ${campaign.brandName}`}
            key={campaign.id} style={styles.card} onPress={() => setSelectedCampaignId(campaign.id)}>
            <GiftArtwork campaign={campaign} />
            <Text style={styles.brand}>{campaign.brandName}</Text>
            <Text style={styles.product}>{campaign.productName}</Text>
            <Text style={styles.muted}>{campaign.productValue === null ? 'Gift value not specified' : `Gift value ${euro(campaign.productValue)}`}</Text>
            <Text style={styles.commission}>+ {commission(campaign)}</Text>
            <Text style={styles.cardLink}>{application ? 'View application →' : 'View gift →'}</Text>
          </TouchableOpacity>;
        })}
      </View>
      {filteredCampaigns.length === 0 && <View style={styles.emptyCard}>
        <Text style={styles.emptyIcon}>🎁</Text>
        <Text style={styles.sectionTitle}>{search.trim() ? 'No matching gifts.' : 'More gifts are on their way.'}</Text>
        <Text style={styles.body}>{search.trim() ? 'Try another brand or product name.' : 'Check back soon for new opportunities.'}</Text>
      </View>}
    </>;
  }

  function renderDetail(campaign: Campaign) {
    const application = snapshot.applications.find((item) => item.campaignId === campaign.id);
    const open = campaignIsOpen(campaign);
    const sending = applyId === campaign.id;
    const label = application
      ? application.status === 'pending' ? 'Application sent ✓' : application.status === 'accepted' ? 'Application accepted' : 'Application not selected'
      : open ? 'Apply for this gift' : 'Applications closed';
    return <>
      <TouchableOpacity accessibilityRole="button" onPress={() => setSelectedCampaignId(null)} style={styles.backButton}>
        <Text style={styles.backText}>← {tab === 'activations' ? 'Back to activations' : 'Back to gifts'}</Text>
      </TouchableOpacity>
      <GiftArtwork campaign={campaign} large />
      <Text style={styles.eyebrow}>GIFT + CPA</Text>
      <Text style={styles.detailTitle}>{campaign.productName}</Text>
      <Text style={styles.brandLarge}>by {campaign.brandName}</Text>
      {campaign.title !== campaign.productName && <Text style={styles.campaignTitle}>{campaign.title}</Text>}
      {campaign.description && <Text style={styles.description}>{campaign.description}</Text>}
      <View style={styles.infoBox}>
        <View style={styles.infoColumn}><Text style={styles.muted}>GIFT VALUE</Text><Text style={styles.infoValue}>{euro(campaign.productValue)}</Text></View>
        <View style={styles.infoColumn}><Text style={styles.muted}>COMMISSION</Text><Text style={styles.infoValue}>{commission(campaign)}</Text></View>
      </View>
      {campaign.brief && <><Text style={styles.sectionTitle}>The brief</Text><Text style={styles.body}>{campaign.brief}</Text></>}
      {campaign.requirements && <><Text style={styles.sectionTitle}>Requirements</Text><Text style={styles.body}>{campaign.requirements}</Text></>}
      {campaign.applicationDeadline && <Text style={styles.deadline}>Apply by {displayDate(campaign.applicationDeadline)} (UTC)</Text>}
      {campaign.publicationDeadline && <Text style={styles.deadline}>Content deadline: {displayDate(campaign.publicationDeadline)}</Text>}
      {application && <StatusBadge application={application} />}
      <Text style={styles.noticeText}>The brand reviews each application. Applying does not guarantee selection or product delivery.</Text>
      <PrimaryButton label={label} loading={sending} disabled={Boolean(application) || !open || applyId !== null}
        onPress={() => void apply(campaign)} />
    </>;
  }

  function renderActivations() {
    return <>
      <Text style={styles.eyebrow}>YOUR COLLABORATIONS</Text>
      <Text style={styles.heroTitle}>My Activations.</Text>
      <Text style={styles.subtitle}>Your applications and the latest decisions from brands.</Text>
      <View style={styles.activeSection}>
        <View><Text style={styles.activeSectionText}>Gifting</Text><Text style={styles.muted}>{snapshot.applications.length} {snapshot.applications.length === 1 ? 'application' : 'applications'}</Text></View>
        <TouchableOpacity accessibilityRole="button" onPress={() => void refresh()} disabled={refreshing} style={styles.refreshButton}>
          <Text style={styles.refreshText}>{refreshing ? 'Refreshing…' : 'Refresh'}</Text>
        </TouchableOpacity>
      </View>
      {snapshot.applications.length === 0 ? <View style={styles.emptyCard}>
        <Text style={styles.emptyIcon}>🎁</Text>
        <Text style={styles.sectionTitle}>No applications yet</Text>
        <Text style={styles.body}>Find a gift you love and send your first application.</Text>
        <PrimaryButton label="Discover gifts" onPress={() => navigate('discover')} />
      </View> : snapshot.applications.map((application) => <View key={application.id} style={styles.activationCard}>
        <TouchableOpacity accessibilityRole="button" disabled={!application.campaign}
          onPress={() => setSelectedCampaignId(application.campaignId)} style={styles.activationRow}>
          <View style={styles.thumbnail}><Text style={styles.thumbnailIcon}>🎁</Text></View>
          <View style={styles.activationInfo}>
            <Text style={styles.brand}>{application.campaign?.brandName ?? 'Brand'}</Text>
            <Text style={styles.product}>{application.campaign?.productName ?? 'Campaign unavailable'}</Text>
            {application.campaign && <Text style={styles.muted}>Gift + {commission(application.campaign)}</Text>}
          </View>
        </TouchableOpacity>
        <StatusBadge application={application} />
        <Text style={styles.activationNote}>{application.status === 'pending'
          ? 'Your application is waiting for the brand’s review.'
          : application.status === 'accepted' ? 'The brand has accepted your application.' : 'The brand has not selected your application this time.'}</Text>
        {application.status === 'accepted' ? <FulfillmentPanel client={client} applicationId={application.id} role="creator" /> : null}
        <Text style={styles.applicationDate}>Applied {displayDate(application.appliedAt) ?? 'date unavailable'}</Text>
        {application.campaign && <TouchableOpacity accessibilityRole="button" onPress={() => setSelectedCampaignId(application.campaignId)} style={styles.detailsButton}>
          <Text style={styles.cardLink}>View gift →</Text>
        </TouchableOpacity>}
      </View>)}
    </>;
  }

  function renderProfile() {
    return <>
      <Text style={styles.eyebrow}>YOUR CREATOR ACCOUNT</Text>
      <Text style={styles.heroTitle}>My Profile.</Text>
      <View style={styles.profileCard}>
        <Text style={styles.profileName}>{account.fullName ?? 'Creator'}</Text>
        <Text selectable style={styles.profileEmail}>{email}</Text>
        <Text style={styles.profileRole}>CREATOR</Text>
      </View>
      <Text style={styles.sectionTitle}>Social accounts</Text>
      <View style={styles.profileRow}><Text style={styles.profileLabel}>Instagram</Text><Text style={styles.profileValue}>{account.instagram ?? 'Not added yet'}</Text></View>
      <View style={styles.profileRow}><Text style={styles.profileLabel}>TikTok</Text><Text style={styles.profileValue}>{account.tiktok ?? 'Not added yet'}</Text></View>
      <CreatorProfileEditor client={client} userId={account.userId} creatorId={creatorId} />
      <PrimaryButton label="Log out" onPress={onSignOut} />
      <Text style={styles.version}>Afflu Creator v0.8</Text>
    </>;
  }

  function renderEarnings() {
    return <>
      <Text style={styles.eyebrow}>YOUR PERFORMANCE</Text>
      <Text style={styles.heroTitle}>My Earnings.</Text>
      <View style={styles.emptyCard}>
        <Text style={styles.emptyIcon}>📊</Text>
        <Text style={styles.sectionTitle}>Coming next</Text>
        <Text style={styles.body}>Your clicks, sales and commissions will appear here when performance tracking is available.</Text>
      </View>
    </>;
  }

  function renderContent() {
    if (!hasLoaded) return <View style={styles.loadingCard}>
      {refreshing ? <><ActivityIndicator color="#191919" /><Text style={styles.loadingText}>Loading your gifts and applications…</Text></>
        : <><Text style={styles.sectionTitle}>Let’s reconnect.</Text><Text style={styles.body}>Your account data could not be loaded.</Text><PrimaryButton label="Try again" onPress={() => void refresh()} /></>}
    </View>;
    if (selectedCampaignId && !selectedCampaign) return <View style={styles.emptyCard}>
      <Text style={styles.sectionTitle}>This gift is unavailable.</Text>
      <Text style={styles.body}>Refresh to see the latest available campaigns.</Text>
      <PrimaryButton label="Back" onPress={() => setSelectedCampaignId(null)} />
    </View>;
    if (selectedCampaign) return renderDetail(selectedCampaign);
    if (tab === 'activations') return renderActivations();
    if (tab === 'earnings') return renderEarnings();
    if (tab === 'profile') return renderProfile();
    return renderDiscover();
  }

  return <SafeAreaView style={styles.screen}>
    <StatusBar barStyle="dark-content" />
    <View style={styles.header}>
      <View><Text style={styles.logo}>afflu.</Text><Text style={styles.beta}>CREATOR BETA · V0.8</Text></View>
      <TouchableOpacity accessibilityRole="button" onPress={onSignOut} style={styles.logoutButton}><Text style={styles.logoutText}>LOG OUT</Text></TouchableOpacity>
    </View>
    <ScrollView style={styles.main} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={refreshing && hasLoaded} onRefresh={() => void refresh()} tintColor="#191919" />}>
      {(error || signOutError) && <View style={styles.errorBox}>
        <Text accessibilityRole="alert" style={styles.errorText}>{signOutError ?? error}</Text>
        {hasLoaded && <Text style={styles.errorHint}>Showing the last data loaded for this account.</Text>}
      </View>}
      {notice && <Text accessibilityLiveRegion="polite" style={styles.successText}>{notice}</Text>}
      {renderContent()}
    </ScrollView>
    <View style={styles.navigation}>
      {([
        ['discover', '◇', 'Discover'], ['activations', '▣', 'Activations'],
        ['earnings', '◫', 'Earnings'], ['profile', '○', 'Profile'],
      ] as const).map(([key, icon, label]) => <TouchableOpacity accessibilityRole="tab" accessibilityState={{ selected: tab === key }}
        key={key} onPress={() => navigate(key)} style={styles.navItem}>
        <Text style={[styles.navIcon, tab === key && styles.navSelected]}>{icon}</Text>
        <Text style={[styles.navLabel, tab === key && styles.navSelected]}>{label}</Text>
      </TouchableOpacity>)}
    </View>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FFF' },
  header: { paddingHorizontal: 24, paddingTop: 10, paddingBottom: 15, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  logo: { fontSize: 33, fontWeight: '900', letterSpacing: -2, color: '#151515' },
  beta: { fontSize: 8, fontWeight: '700', letterSpacing: 1.3, color: '#777', marginTop: 2 },
  logoutButton: { paddingVertical: 13, paddingLeft: 20 },
  logoutText: { fontSize: 10, fontWeight: '700', letterSpacing: 1.1, color: '#555' },
  main: { flex: 1 },
  content: { paddingHorizontal: 24, paddingTop: 18, paddingBottom: 35 },
  eyebrow: { fontSize: 11, letterSpacing: 2, fontWeight: '700', color: '#777', marginBottom: 14 },
  heroTitle: { fontSize: 38, lineHeight: 44, fontWeight: '800', letterSpacing: -1.5, color: '#191919' },
  subtitle: { color: '#707070', fontSize: 14, lineHeight: 22, marginTop: 15, marginBottom: 24 },
  search: { backgroundColor: '#F5F5F5', borderRadius: 13, paddingHorizontal: 16, paddingVertical: 16, fontSize: 14, color: '#191919' },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 27 },
  sectionTitle: { color: '#191919', fontSize: 21, fontWeight: '800', marginBottom: 10, letterSpacing: -0.5 },
  muted: { color: '#777', fontSize: 12, lineHeight: 19 },
  refreshButton: { paddingVertical: 12, paddingLeft: 15 },
  refreshText: { color: '#444', fontSize: 12, fontWeight: '700' },
  grid: { marginTop: 18, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  card: { width: '47%', marginBottom: 30 },
  productImage: { height: 167, borderRadius: 14, justifyContent: 'center', alignItems: 'center', marginBottom: 13, backgroundColor: '#F1E8DF', overflow: 'hidden' },
  largeImage: { height: 285, marginBottom: 28 },
  image: { width: '100%', height: '100%' },
  giftIcon: { fontSize: 58 },
  largeGiftIcon: { fontSize: 90 },
  giftBadge: { position: 'absolute', top: 12, left: 12, backgroundColor: '#FFF', paddingHorizontal: 9, paddingVertical: 6, borderRadius: 5 },
  badgeText: { fontSize: 9, fontWeight: '800', letterSpacing: 1, color: '#191919' },
  brand: { color: '#777', fontSize: 12, fontWeight: '600', marginBottom: 4 },
  product: { color: '#191919', fontSize: 16, fontWeight: '800', marginBottom: 5 },
  commission: { fontSize: 14, fontWeight: '800', marginTop: 7, color: '#191919' },
  cardLink: { marginTop: 12, fontSize: 13, fontWeight: '700', textDecorationLine: 'underline', color: '#191919' },
  backButton: { marginBottom: 20, paddingVertical: 7 },
  backText: { fontSize: 14, fontWeight: '600', color: '#191919' },
  detailTitle: { fontSize: 34, fontWeight: '800', letterSpacing: -1, color: '#191919' },
  brandLarge: { fontSize: 17, color: '#707070', marginTop: 6, marginBottom: 20 },
  campaignTitle: { fontSize: 15, lineHeight: 23, fontWeight: '700', color: '#333', marginBottom: 12 },
  description: { fontSize: 14, lineHeight: 22, color: '#666', marginBottom: 23 },
  infoBox: { flexDirection: 'row', backgroundColor: '#F6F6F6', padding: 19, borderRadius: 14, marginBottom: 29, gap: 10 },
  infoColumn: { flex: 1, gap: 7 },
  infoValue: { fontSize: 20, fontWeight: '800', color: '#191919' },
  body: { color: '#666', fontSize: 14, lineHeight: 23, marginBottom: 24 },
  deadline: { color: '#666', fontSize: 12, lineHeight: 20, marginBottom: 8 },
  noticeText: { color: '#777', fontSize: 12, lineHeight: 19, marginTop: 21, marginBottom: 15 },
  button: { backgroundColor: '#191919', borderRadius: 12, padding: 17, minHeight: 53, justifyContent: 'center', alignItems: 'center', marginTop: 7, marginBottom: 18 },
  disabledButton: { backgroundColor: '#767676' },
  buttonText: { color: '#FFF', fontSize: 14, fontWeight: '700' },
  activeSection: { marginVertical: 12, paddingBottom: 15, borderBottomWidth: 1, borderBottomColor: '#EEE', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  activeSectionText: { fontSize: 17, fontWeight: '800', color: '#191919', marginBottom: 6 },
  activationCard: { padding: 17, borderRadius: 16, borderColor: '#E8E8E8', borderWidth: 1, marginTop: 16 },
  activationRow: { flexDirection: 'row', gap: 14, alignItems: 'center' },
  thumbnail: { height: 78, width: 78, borderRadius: 12, justifyContent: 'center', alignItems: 'center', backgroundColor: '#F1E8DF' },
  thumbnailIcon: { fontSize: 37 },
  activationInfo: { flex: 1 },
  statusBadge: { backgroundColor: '#FFF3DD', alignSelf: 'flex-start', borderRadius: 7, paddingHorizontal: 11, paddingVertical: 8, marginTop: 17 },
  statusText: { color: '#805312', fontSize: 11, fontWeight: '700' },
  acceptedBadge: { backgroundColor: '#E8F4EA' },
  acceptedText: { color: '#286138' },
  rejectedBadge: { backgroundColor: '#F3EEEE' },
  rejectedText: { color: '#795554' },
  activationNote: { color: '#737373', fontSize: 12, lineHeight: 20, marginTop: 12 },
  applicationDate: { color: '#777', fontSize: 11, marginTop: 8 },
  detailsButton: { alignSelf: 'flex-start', paddingBottom: 5 },
  emptyCard: { marginTop: 25, borderRadius: 18, padding: 23, backgroundColor: '#F7F7F7' },
  emptyIcon: { fontSize: 42, marginBottom: 17 },
  loadingCard: { paddingVertical: 65 },
  loadingText: { color: '#777', textAlign: 'center', marginTop: 18, fontSize: 14, lineHeight: 22 },
  profileCard: { backgroundColor: '#F7F7F7', padding: 23, borderRadius: 17, marginTop: 25, marginBottom: 28 },
  profileName: { color: '#191919', fontSize: 23, fontWeight: '800', marginBottom: 9 },
  profileEmail: { color: '#666', fontSize: 14, lineHeight: 22 },
  profileRole: { color: '#777', fontSize: 10, fontWeight: '700', letterSpacing: 1.5, marginTop: 17 },
  profileRow: { flexDirection: 'row', paddingVertical: 14, gap: 16, borderBottomColor: '#EEE', borderBottomWidth: 1 },
  profileLabel: { fontWeight: '600', color: '#333', width: 85 },
  profileValue: { flex: 1, color: '#777', textAlign: 'right' },
  profileNote: { color: '#777', fontSize: 12, lineHeight: 21, marginTop: 20, marginBottom: 26 },
  version: { color: '#888', fontSize: 11, textAlign: 'center', marginTop: 12 },
  navigation: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: '#EEE', paddingTop: 12, paddingBottom: 7, backgroundColor: '#FFF' },
  navItem: { flex: 1, alignItems: 'center', gap: 5, paddingBottom: 3 },
  navIcon: { color: '#888', fontSize: 24 },
  navLabel: { color: '#777', fontSize: 10, fontWeight: '600' },
  navSelected: { color: '#171717', fontWeight: '800' },
  errorBox: { backgroundColor: '#FFF0EC', borderRadius: 10, padding: 13, marginBottom: 20 },
  errorText: { color: '#9E271B', fontSize: 13, lineHeight: 21 },
  errorHint: { color: '#855C53', fontSize: 11, lineHeight: 18, marginTop: 6 },
  successText: { color: '#2E6341', backgroundColor: '#EDF7EF', borderRadius: 10, padding: 13, marginBottom: 20, fontSize: 13, lineHeight: 21 },
});
