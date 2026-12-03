import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ActivityIndicator, Alert, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

type Brand = { id: string; name: string };
export type CampaignInfo = { id: string; brand_id: string; title: string; product_name: string; status: string; description?: string | null; product_value?: number | null; gift_quantity?: number; cpa_type?: string; cpa_value?: number; brief?: string | null; requirements?: string | null };
type Props = { client: SupabaseClient; brands: Brand[]; campaigns: CampaignInfo[]; onChange: () => Promise<void> };
const blank = { title: '', product_name: '', description: '', product_value: '', gift_quantity: '1', cpa_type: 'percentage', cpa_value: '15', brief: '', requirements: '' };

export default function BrandCampaignManager({ client, brands, campaigns, onChange }: Props) {
  const [editing, setEditing] = useState<string | null>(null);
  const [brandId, setBrandId] = useState('');
  const [form, setForm] = useState(blank);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  useEffect(() => { if (brands.length === 1) setBrandId(brands[0].id); }, [brands]);
  const setField = (name: keyof typeof blank, value: string) => setForm(prev => ({ ...prev, [name]: value }));
  function edit(item: CampaignInfo) {
    setEditing(item.id); setBrandId(item.brand_id); setNotice(''); setError('');
    setForm({ title: item.title, product_name: item.product_name, description: item.description ?? '',
      product_value: item.product_value == null ? '' : String(item.product_value),
      gift_quantity: String(item.gift_quantity ?? 1), cpa_type: item.cpa_type ?? 'percentage',
      cpa_value: String(item.cpa_value ?? 0), brief: item.brief ?? '', requirements: item.requirements ?? '' });
  }
  async function operation(action: 'create'|'edit_draft'|'publish'|'close', campaignId?: string) {
    if (busy) return;
    let fields: Record<string, unknown> = {};
    if (action === 'create' || action === 'edit_draft') {
      const quantity = Number(form.gift_quantity), cpa = Number(form.cpa_value), value = form.product_value.trim() ? Number(form.product_value) : null;
      if (!form.title.trim() || !form.product_name.trim() || !Number.isInteger(quantity) || quantity <= 0 || !Number.isFinite(cpa) || cpa < 0 ||
          (form.cpa_type === 'percentage' && cpa > 100) || (value !== null && (!Number.isFinite(value) || value < 0))) {
        setError('Enter title, product, a positive gift quantity and a valid CPA. Percentage CPA must be 0-100.'); return;
      }
      fields = { title: form.title.trim(), product_name: form.product_name.trim(), description: form.description.trim() || null,
        product_value: value, gift_quantity: quantity, cpa_type: form.cpa_type, cpa_value: cpa,
        brief: form.brief.trim() || null, requirements: form.requirements.trim() || null };
    }
    setBusy(true); setError(''); setNotice('');
    try {
      const { error: rpcError } = await client.rpc('manage_brand_campaign', {
        p_action: action, p_brand_id: action === 'create' ? brandId : null,
        p_campaign_id: campaignId ?? (action === 'edit_draft' ? editing : null), p_fields: fields,
      });
      if (rpcError) throw rpcError;
      await onChange();
      setEditing(null); setForm(blank);
      setNotice(action === 'create' ? 'Draft created.' : action === 'edit_draft' ? 'Draft updated.' : action === 'publish' ? 'Campaign published.' : 'Campaign closed.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Campaign operation failed.'); }
    finally { setBusy(false); }
  }
  function confirm(action: 'publish'|'close', item: CampaignInfo) {
    Alert.alert(action === 'publish' ? 'Publish campaign?' : 'Close campaign?',
      action === 'publish' ? 'Creators will be able to see and apply to this campaign.' : 'Creators will no longer be able to apply.',
      [{ text: 'Cancel', style: 'cancel' }, { text: action === 'publish' ? 'Publish' : 'Close', onPress: () => { void operation(action, item.id); } }]);
  }
  const drafts = campaigns.filter(c => c.status === 'draft');
  return <View style={s.root}>
    <Text style={s.heading}>Campaign management · v0.8</Text>
    <Text style={s.body}>Create a draft, review it, then publish it to Discover.</Text>
    {!!notice && <Text style={s.good}>{notice}</Text>}
    {!!error && <Text style={s.bad}>{error}</Text>}
    <Text style={s.subheading}>Your campaigns · {campaigns.length}</Text>
    {campaigns.map(item => <View key={item.id} style={s.campaign}>
      <Text style={s.campaignTitle}>{item.title}</Text>
      <Text style={s.body}>{item.product_name} · {item.status.toUpperCase()}</Text>
      <View style={s.row}>
        {item.status === 'draft' && <><TouchableOpacity onPress={() => edit(item)} style={s.small}><Text style={s.action}>Edit draft</Text></TouchableOpacity>
          <TouchableOpacity disabled={busy} onPress={() => confirm('publish', item)} style={s.small}><Text style={s.action}>Publish</Text></TouchableOpacity></>}
        {item.status === 'published' && <TouchableOpacity disabled={busy} onPress={() => confirm('close', item)} style={s.small}><Text style={s.action}>Close</Text></TouchableOpacity>}
      </View>
    </View>)}
    <Text style={s.subheading}>{editing ? 'Edit draft' : 'New campaign draft'}</Text>
    {brands.length > 1 && !editing && <View style={s.row}>{brands.map(b => <TouchableOpacity key={b.id} onPress={() => setBrandId(b.id)} style={[s.small, brandId===b.id && s.selected]}><Text>{b.name}</Text></TouchableOpacity>)}</View>}
    {(['title','product_name','description','product_value','gift_quantity','cpa_value','brief','requirements'] as (keyof typeof blank)[]).map(key => <View key={key} style={s.inputWrap}>
      <Text style={s.inputLabel}>{({ title:'Campaign title',product_name:'Product name',description:'Description',product_value:'Gift value (€)',gift_quantity:'Gift quantity',cpa_value:'CPA value',brief:'Creator brief',requirements:'Creator requirements' } as Record<string,string>)[key]}</Text>
      <TextInput value={form[key]} onChangeText={v => setField(key,v)} style={s.input} placeholder={key}
        keyboardType={['product_value','gift_quantity','cpa_value'].includes(key) ? 'decimal-pad' : 'default'} multiline={key === 'brief' || key === 'requirements'} />
    </View>)}
    <View style={s.row}><TouchableOpacity style={[s.small,form.cpa_type==='percentage' && s.selected]} onPress={()=>setField('cpa_type','percentage')}><Text>CPA %</Text></TouchableOpacity>
      <TouchableOpacity style={[s.small,form.cpa_type==='fixed' && s.selected]} onPress={()=>setField('cpa_type','fixed')}><Text>Fixed CPA €</Text></TouchableOpacity></View>
    <TouchableOpacity disabled={busy || (!editing && !brandId)} onPress={() => void operation(editing ? 'edit_draft' : 'create')} style={[s.primary,busy && s.disabled]}>
      {busy ? <ActivityIndicator color="#fff"/> : <Text style={s.primaryLabel}>{editing ? 'Save draft changes' : 'Create draft'}</Text>}
    </TouchableOpacity>
    {editing && <TouchableOpacity onPress={()=>{setEditing(null);setForm(blank);setError('')}}><Text style={s.cancel}>Cancel editing</Text></TouchableOpacity>}
    <Text style={s.body}>Drafts are not visible to creators. Publishing and closing require brand authorization.</Text>
  </View>;
}
const s=StyleSheet.create({root:{marginTop:24,borderTopWidth:1,borderTopColor:'#ddd',paddingTop:25},heading:{fontSize:22,fontWeight:'900',color:'#171717'},subheading:{fontSize:17,fontWeight:'800',marginTop:22,marginBottom:10},body:{color:'#777',marginTop:7,fontSize:13,lineHeight:19},campaign:{borderWidth:1,borderColor:'#e4e4e4',borderRadius:12,padding:13,marginVertical:5},campaignTitle:{fontWeight:'800',fontSize:16},row:{flexDirection:'row',flexWrap:'wrap',gap:8,marginTop:10},small:{padding:10,borderRadius:9,borderWidth:1,borderColor:'#ddd'},selected:{backgroundColor:'#e9f3ed',borderColor:'#44855f'},action:{fontWeight:'700',textDecorationLine:'underline'},inputWrap:{marginVertical:5},inputLabel:{fontSize:12,fontWeight:'700',color:'#555',marginBottom:5},input:{backgroundColor:'#f4f4f4',padding:12,borderRadius:9,fontSize:15,color:'#171717',minHeight:45},primary:{backgroundColor:'#171717',borderRadius:12,padding:17,alignItems:'center',marginTop:18},primaryLabel:{color:'white',fontWeight:'800'},disabled:{opacity:0.5},good:{color:'#287243',marginTop:10},bad:{color:'#aa3030',marginTop:10},cancel:{textAlign:'center',marginTop:15,textDecorationLine:'underline'}});
