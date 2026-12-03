import { useEffect, useState } from 'react';
import { ActivityIndicator } from 'react-native';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import LoginScreen from './login';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

type Gift = {
  id: string;
  brand: string;
  product: string;
  category: string;
  value: string;
  cpa: string;
  emoji: string;
  color: string;
  brief: string;
  requirements: string;
};

type Tab = 'discover' | 'activations' | 'earnings' | 'profile';

const STORAGE_KEY = 'afflu_beta_applications_v1';

const gifts: Gift[] = [
  {
    id: 'gift-001', brand: 'Glow Studio', product: 'Hydrating Serum',
    category: 'Beauty', value: '€48', cpa: '15%', emoji: '🧴',
    color: '#F1E3DC',
    brief: 'Create authentic content showcasing your skincare routine and how you use the product.',
    requirements: 'Instagram Reel or TikTok. Include your Afflu tracking link.',
  },
  {
    id: 'gift-002', brand: 'Atelier Muse', product: 'Everyday Bag',
    category: 'Fashion', value: '€120', cpa: '12%', emoji: '👜',
    color: '#EAE3DB',
    brief: 'Style the bag in an everyday outfit and share your personal experience.',
    requirements: 'Instagram or TikTok content with your Afflu tracking link.',
  },
  {
    id: 'gift-003', brand: 'Sunday Ritual', product: 'Body Essentials',
    category: 'Beauty', value: '€65', cpa: '18%', emoji: '🧼',
    color: '#E8EEDC',
    brief: 'Share your self-care routine featuring the gifted products.',
    requirements: 'At least one social content with your Afflu tracking link.',
  },
  {
    id: 'gift-004', brand: 'Casa Forme', product: 'Ceramic Collection',
    category: 'Lifestyle', value: '€85', cpa: '10%', emoji: '🏺',
    color: '#E8E7F0',
    brief: 'Show how you incorporate the collection into your home.',
    requirements: 'Instagram or TikTok content with your Afflu tracking link.',
  },
];

const categories = ['All', 'Beauty', 'Fashion', 'Lifestyle'];

export default function HomeScreen() {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  useEffect(() => {
    let active = true;
    void supabase.auth.getSession().then(({data}) => {
      if (active) { setSession(data.session); setAuthReady(true); }
    }).catch(() => { if (active) setAuthReady(true); });
    const {data: {subscription}} = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (active) { setSession(nextSession); setAuthReady(true); }
    });
    return () => {active = false; subscription.unsubscribe();};
  }, []);
  const [tab, setTab] = useState<Tab>('discover');
  const [selectedGift, setSelectedGift] = useState<Gift | null>(null);
  const [applications, setApplications] = useState<string[]>([]);
  const [applicationsLoaded, setApplicationsLoaded] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const saved = await AsyncStorage.getItem(STORAGE_KEY);
        if (saved && active) {
          const parsed: unknown = JSON.parse(saved);
          if (!Array.isArray(parsed) || !parsed.every((item) => typeof item === 'string')) {
            throw new Error('Invalid saved application data');
          }
          setApplications([...new Set(parsed)]);
        }
      } catch (error) {
        console.error('Unable to load applications:', error);
        if (active) setStorageError(true);
      } finally {
        if (active) setApplicationsLoaded(true);
      }
    };
    void load();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!applicationsLoaded || storageError) return;
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(applications)).catch((error) => {
      console.error('Unable to save applications:', error);
      setStorageError(true);
    });
  }, [applications, applicationsLoaded, storageError]);

  const hasApplied = (id: string) => applications.includes(id);
  const apply = (gift: Gift) => {
    if (!applicationsLoaded || storageError || hasApplied(gift.id)) return;
    setApplications((current) => current.includes(gift.id) ? current : [...current, gift.id]);
    setSelectedGift(null);
    setTab('activations');
  };
  const navigate = (next: Tab) => { setSelectedGift(null); setTab(next); };

  const visibleGifts = gifts.filter((gift) =>
    (category === 'All' || gift.category === category) &&
    `${gift.brand} ${gift.product}`.toLowerCase().includes(search.toLowerCase())
  );
  const appliedGifts = gifts.filter((gift) => applications.includes(gift.id));

  const primaryButton = (label: string, onPress: () => void, disabled = false) => (
    <TouchableOpacity onPress={onPress} disabled={disabled}
      style={[styles.button, disabled && styles.disabledButton]}>
      <Text style={styles.buttonText}>{label}</Text>
    </TouchableOpacity>
  );

  const productImage = (gift: Gift, large = false) => (
    <View style={[styles.productImage, { backgroundColor: gift.color }, large && styles.largeImage]}>
      <Text style={{ fontSize: large ? 90 : 58 }}>{gift.emoji}</Text>
      <View style={styles.giftBadge}><Text style={styles.badgeText}>GIFT + CPA</Text></View>
    </View>
  );

  const renderDiscover = () => (
    <>
      <Text style={styles.eyebrow}>THE GIFT MARKETPLACE</Text>
      <Text style={styles.heroTitle}>Discover your{'\n'}next gift.</Text>
      <Text style={styles.subtitle}>Discover brands, receive gifts and earn from the content you create.</Text>
      <TextInput style={styles.search} placeholder="Search brands or products"
        placeholderTextColor="#999" value={search} onChangeText={setSearch} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filters}>
        {categories.map((item) => (
          <TouchableOpacity key={item} onPress={() => setCategory(item)}
            style={[styles.filter, category === item && styles.activeFilter]}>
            <Text style={[styles.filterText, category === item && styles.activeFilterText]}>{item}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
      <Text style={styles.sectionTitle}>Available gifts</Text>
      <Text style={styles.muted}>{visibleGifts.length} opportunities</Text>
      <View style={styles.grid}>
        {visibleGifts.map((gift) => (
          <TouchableOpacity key={gift.id} style={styles.card} onPress={() => setSelectedGift(gift)}>
            {productImage(gift)}
            <Text style={styles.brand}>{gift.brand}</Text>
            <Text style={styles.product}>{gift.product}</Text>
            <Text style={styles.muted}>Gift value {gift.value}</Text>
            <Text style={styles.commission}>+ {gift.cpa} CPA</Text>
            <Text style={styles.cardLink}>{hasApplied(gift.id) ? 'Applied ✓' : 'View gift →'}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {visibleGifts.length === 0 && <Text style={styles.empty}>No matching gifts found.</Text>}
    </>
  );

  const renderGiftDetail = (gift: Gift) => (
    <>
      <TouchableOpacity onPress={() => setSelectedGift(null)} style={styles.backButton}>
        <Text style={styles.backText}>← Back to gifts</Text>
      </TouchableOpacity>
      {productImage(gift, true)}
      <Text style={styles.eyebrow}>{gift.category.toUpperCase()}</Text>
      <Text style={styles.detailTitle}>{gift.product}</Text>
      <Text style={styles.brandLarge}>by {gift.brand}</Text>
      <View style={styles.infoBox}>
        <View style={styles.infoColumn}>
          <Text style={styles.muted}>GIFT VALUE</Text><Text style={styles.infoValue}>{gift.value}</Text>
        </View>
        <View style={styles.infoColumn}>
          <Text style={styles.muted}>COMMISSION</Text><Text style={styles.infoValue}>{gift.cpa} CPA</Text>
        </View>
      </View>
      <Text style={styles.sectionTitle}>The brief</Text>
      <Text style={styles.body}>{gift.brief}</Text>
      <Text style={styles.sectionTitle}>Requirements</Text>
      <Text style={styles.body}>{gift.requirements}</Text>
      <Text style={styles.notice}>Your application will be reviewed by the brand. Applying does not guarantee that you will receive the product.</Text>
      {storageError && <Text style={styles.errorText}>Local storage is unavailable. Applications are disabled until this is resolved.</Text>}
      {primaryButton(
        !applicationsLoaded ? 'Loading applications...' : hasApplied(gift.id) ? 'Application sent ✓' : 'Apply for this gift',
        () => apply(gift),
        !applicationsLoaded || storageError || hasApplied(gift.id)
      )}
    </>
  );

  const renderActivations = () => (
    <>
      <Text style={styles.eyebrow}>YOUR COLLABORATIONS</Text>
      <Text style={styles.heroTitle}>My Activations.</Text>
      <Text style={styles.subtitle}>Track your gift applications and upcoming collaborations.</Text>
      <View style={styles.activeSection}>
        <Text style={styles.activeSectionText}>Gifting</Text>
        <Text style={styles.muted}>Paid collaborations coming soon</Text>
      </View>
      {!applicationsLoaded ? (
        <Text style={styles.muted}>Loading applications...</Text>
      ) : appliedGifts.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyIcon}>🎁</Text>
          <Text style={styles.sectionTitle}>No applications yet</Text>
          <Text style={styles.body}>Explore available gifts and apply to a brand you love.</Text>
          {primaryButton('Discover gifts', () => navigate('discover'))}
        </View>
      ) : appliedGifts.map((gift) => (
        <View key={gift.id} style={styles.activationCard}>
          <View style={styles.activationRow}>
            <View style={[styles.thumbnail, { backgroundColor: gift.color }]}>
              <Text style={{ fontSize: 37 }}>{gift.emoji}</Text>
            </View>
            <View style={styles.activationInfo}>
              <Text style={styles.brand}>{gift.brand}</Text>
              <Text style={styles.product}>{gift.product}</Text>
              <Text style={styles.muted}>Gift + {gift.cpa} CPA</Text>
            </View>
          </View>
          <View style={styles.pendingBadge}>
            <Text style={styles.pendingText}>● Pending brand approval</Text>
          </View>
          <Text style={styles.activationNote}>Your application has been submitted. The brand will review your profile.</Text>
        </View>
      ))}
    </>
  );

  const renderPlaceholder = () => (
    <>
      <Text style={styles.eyebrow}>AFFLU CREATOR</Text>
      <Text style={styles.heroTitle}>{tab === 'earnings' ? 'My Earnings.' : 'My Profile.'}</Text>
      <View style={styles.emptyCard}>
        <Text style={styles.emptyIcon}>{tab === 'earnings' ? '📊' : '👤'}</Text>
        <Text style={styles.sectionTitle}>Coming next</Text>
        <Text style={styles.body}>{tab === 'earnings'
          ? 'Your clicks, sales and commissions will appear here.'
          : 'Your social accounts, shipping details and creator rates will appear here.'}</Text>
      </View>
    </>
  );

  if (!authReady) return <SafeAreaView style={{flex:1,justifyContent:'center'}}><ActivityIndicator /></SafeAreaView>;
  if (!session) return <LoginScreen />;

  return (
    <SafeAreaView style={styles.screen}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.header}>
        <Text style={styles.logo}>afflu.</Text><TouchableOpacity onPress={() => void supabase.auth.signOut()}><Text style={styles.beta}>LOG OUT</Text></TouchableOpacity>
      </View>
      <ScrollView style={styles.main} contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {storageError && <Text style={styles.errorText}>Unable to access local application storage.</Text>}
        {selectedGift ? renderGiftDetail(selectedGift)
          : tab === 'discover' ? renderDiscover()
          : tab === 'activations' ? renderActivations() : renderPlaceholder()}
      </ScrollView>
      <View style={styles.navigation}>
        {([
          ['discover', '◇', 'Discover'],
          ['activations', '▣', 'Activations'],
          ['earnings', '◫', 'Earnings'],
          ['profile', '○', 'Profile'],
        ] as const).map(([key, icon, label]) => (
          <TouchableOpacity key={key} onPress={() => navigate(key)} style={styles.navItem}>
            <Text style={[styles.navIcon, tab === key && styles.navSelected]}>{icon}</Text>
            <Text style={[styles.navLabel, tab === key && styles.navSelected]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FFF' },
  header: { paddingHorizontal: 24, paddingTop: 12, paddingBottom: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  logo: { fontSize: 33, fontWeight: '900', letterSpacing: -2, color: '#151515' },
  beta: { fontSize: 10, fontWeight: '700', letterSpacing: 1.5, color: '#999' },
  main: { flex: 1 },
  content: { paddingHorizontal: 24, paddingTop: 18, paddingBottom: 35 },
  eyebrow: { fontSize: 11, letterSpacing: 2, fontWeight: '700', color: '#999', marginBottom: 14 },
  heroTitle: { fontSize: 38, lineHeight: 44, fontWeight: '800', letterSpacing: -1.5, color: '#191919' },
  subtitle: { color: '#777', fontSize: 14, lineHeight: 22, marginTop: 15, marginBottom: 24 },
  search: { backgroundColor: '#F5F5F5', borderRadius: 13, paddingHorizontal: 16, paddingVertical: 16, fontSize: 14 },
  filters: { marginTop: 20, marginBottom: 25 },
  filter: { borderWidth: 1, borderColor: '#E5E5E5', paddingHorizontal: 19, paddingVertical: 11, borderRadius: 30, marginRight: 8 },
  activeFilter: { backgroundColor: '#191919', borderColor: '#191919' },
  filterText: { color: '#666', fontWeight: '600' },
  activeFilterText: { color: '#FFF' },
  sectionTitle: { color: '#191919', fontSize: 21, fontWeight: '800', marginBottom: 10, letterSpacing: -0.5 },
  muted: { color: '#999', fontSize: 12, lineHeight: 19 },
  grid: { marginTop: 18, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  card: { width: '47%', marginBottom: 30 },
  productImage: { height: 167, borderRadius: 14, justifyContent: 'center', alignItems: 'center', marginBottom: 13 },
  largeImage: { height: 285, marginBottom: 28 },
  giftBadge: { position: 'absolute', top: 12, left: 12, backgroundColor: 'white', paddingHorizontal: 9, paddingVertical: 6, borderRadius: 5 },
  badgeText: { fontSize: 9, fontWeight: '800', letterSpacing: 1 },
  brand: { color: '#999', fontSize: 12, fontWeight: '600', marginBottom: 4 },
  product: { color: '#191919', fontSize: 16, fontWeight: '800', marginBottom: 5 },
  commission: { fontSize: 14, fontWeight: '800', marginTop: 7, color: '#191919' },
  cardLink: { marginTop: 12, fontSize: 13, fontWeight: '700', textDecorationLine: 'underline' },
  backButton: { marginBottom: 20 },
  backText: { fontSize: 14, fontWeight: '600' },
  detailTitle: { fontSize: 34, fontWeight: '800', letterSpacing: -1, color: '#191919' },
  brandLarge: { fontSize: 17, color: '#888', marginTop: 6, marginBottom: 24 },
  infoBox: { flexDirection: 'row', backgroundColor: '#F6F6F6', padding: 20, borderRadius: 14, marginBottom: 29 },
  infoColumn: { flex: 1, gap: 7 },
  infoValue: { fontSize: 22, fontWeight: '800', color: '#191919' },
  body: { color: '#666', fontSize: 14, lineHeight: 23, marginBottom: 24 },
  notice: { color: '#888', fontSize: 12, lineHeight: 19, marginVertical: 15 },
  button: { backgroundColor: '#191919', borderRadius: 12, padding: 17, alignItems: 'center', marginTop: 7, marginBottom: 18 },
  disabledButton: { backgroundColor: '#777' },
  buttonText: { color: '#FFF', fontSize: 14, fontWeight: '700' },
  activeSection: { marginVertical: 16, paddingBottom: 15, borderBottomWidth: 1, borderBottomColor: '#EEE', gap: 7 },
  activeSectionText: { fontSize: 17, fontWeight: '800', color: '#191919' },
  activationCard: { padding: 17, borderRadius: 16, borderColor: '#E8E8E8', borderWidth: 1, marginTop: 16 },
  activationRow: { flexDirection: 'row', gap: 14, alignItems: 'center' },
  thumbnail: { height: 78, width: 78, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  activationInfo: { flex: 1 },
  pendingBadge: { backgroundColor: '#FFF3DD', alignSelf: 'flex-start', borderRadius: 7, paddingHorizontal: 11, paddingVertical: 8, marginTop: 17 },
  pendingText: { color: '#956319', fontSize: 11, fontWeight: '700' },
  activationNote: { color: '#888', fontSize: 12, lineHeight: 20, marginTop: 12 },
  emptyCard: { marginTop: 40, borderRadius: 18, padding: 23, backgroundColor: '#F7F7F7' },
  emptyIcon: { fontSize: 42, marginBottom: 17 },
  empty: { color: '#888', textAlign: 'center', marginTop: 30 },
  navigation: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: '#EEEEEE', paddingTop: 12, paddingBottom: 7, backgroundColor: '#FFF' },
  navItem: { flex: 1, alignItems: 'center', gap: 5 },
  navIcon: { color: '#AAA', fontSize: 24 },
  navLabel: { color: '#AAA', fontSize: 10, fontWeight: '600' },
  navSelected: { color: '#171717', fontWeight: '800' },
  errorText: { color: '#B42318', fontSize: 12, marginBottom: 12 },
});
