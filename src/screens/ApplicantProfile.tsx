import { useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

type Props = { client: SupabaseClient; creatorId: string };
type Creator = { user_id: string; instagram_handle: string|null; tiktok_handle: string|null; category: string|null; followers_instagram: number|null; followers_tiktok: number|null; bio: string|null; country_code: string|null; city: string|null };
export default function ApplicantProfile({client,creatorId}:Props) {
  const [open,setOpen] = useState(false); const [loading,setLoading] = useState(false);
  const [creator,setCreator] = useState<Creator|null>(null); const [name,setName] = useState(''); const [error,setError] = useState('');
  async function toggle() {
    if(open){setOpen(false);return;}
    setOpen(true); if(creator) return;
    setLoading(true); setError('');
    try {
      const c = await client.from('creators').select('user_id,instagram_handle,tiktok_handle,category,followers_instagram,followers_tiktok,bio,country_code,city').eq('id',creatorId).single();
      if(c.error)throw c.error;
      setCreator(c.data as Creator);
      const p = await client.from('profiles').select('full_name').eq('id',c.data.user_id).single();
      if(!p.error) setName(p.data?.full_name || 'Creator');
    } catch(e){setError(e instanceof Error?e.message:'Could not load this creator profile.');}
    finally {setLoading(false);}
  }
  return <View style={s.root}><TouchableOpacity onPress={() => void toggle()}><Text style={s.link}>{open?'Hide creator profile':'View creator profile'}</Text></TouchableOpacity>
    {open && <View style={s.details}>{loading && <ActivityIndicator/>}{!!error && <Text style={s.error}>{error}</Text>}{creator && <>
      <Text style={s.name}>{name || 'Creator'}</Text>
      {!!creator.bio && <Text style={s.text}>{creator.bio}</Text>}
      <Text style={s.text}>Category: {creator.category || 'Not provided'}</Text>
      <Text style={s.text}>Location: {[creator.city,creator.country_code].filter(Boolean).join(', ') || 'Not provided'}</Text>
      <Text style={s.text}>Instagram: {creator.instagram_handle || 'Not provided'} · {creator.followers_instagram ?? 'N/A'} followers</Text>
      <Text style={s.text}>TikTok: {creator.tiktok_handle || 'Not provided'} · {creator.followers_tiktok ?? 'N/A'} followers</Text>
      <Text style={s.note}>Social metrics are self-reported, not verified by Afflu.</Text>
    </>}</View>}
  </View>;
}
const s=StyleSheet.create({root:{marginTop:16},link:{fontSize:14,fontWeight:'800',textDecorationLine:'underline',color:'#333'},details:{backgroundColor:'#f5f5f5',padding:14,borderRadius:12,marginTop:10},name:{fontWeight:'900',fontSize:16},text:{color:'#555',fontSize:13,marginTop:7},note:{color:'#888',fontSize:11,marginTop:14},error:{color:'#a33'}});
