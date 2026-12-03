import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ActivityIndicator, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
type Props = { client: SupabaseClient; creatorId: string; userId: string };
type Fields = { full_name:string; instagram_handle:string; tiktok_handle:string; category:string; followers_instagram:string; followers_tiktok:string; bio:string; country_code:string; city:string };
const initial: Fields = {full_name:'',instagram_handle:'',tiktok_handle:'',category:'',followers_instagram:'',followers_tiktok:'',bio:'',country_code:'',city:''};
export default function CreatorProfileEditor({client,creatorId,userId}:Props) {
 const [fields,setFields] = useState<Fields>(initial);
 const [loaded,setLoaded] = useState(false); const [busy,setBusy] = useState(false); const [message,setMessage] = useState(''); const [error,setError] = useState('');
 useEffect(()=>{ let active=true; async function load(){
   const [creator,profile] = await Promise.all([
      client.from('creators').select('instagram_handle,tiktok_handle,category,followers_instagram,followers_tiktok,bio,country_code,city').eq('id',creatorId).single(),
      client.from('profiles').select('full_name').eq('id',userId).single()]);
   if(!active)return;
   if(creator.error || profile.error){setError('Could not load your profile details.');return;}
   const c=creator.data; setFields({ full_name:profile.data.full_name??'',instagram_handle:c.instagram_handle??'',tiktok_handle:c.tiktok_handle??'',category:c.category??'',
      followers_instagram:c.followers_instagram==null?'':String(c.followers_instagram),followers_tiktok:c.followers_tiktok==null?'':String(c.followers_tiktok),
      bio:c.bio??'',country_code:c.country_code??'',city:c.city??'' });setLoaded(true);
 } void load();return ()=>{active=false};},[client,creatorId,userId]);
 const field=(k:keyof Fields,v:string)=>setFields(prev=>({...prev,[k]:v}));
 async function save(){if(busy)return;
   const instagram=fields.followers_instagram.trim()===''?null:Number(fields.followers_instagram);
   const tiktok=fields.followers_tiktok.trim()===''?null:Number(fields.followers_tiktok);
   if((instagram!==null&&(!Number.isInteger(instagram)||instagram<0))||(tiktok!==null&&(!Number.isInteger(tiktok)||tiktok<0))){setError('Follower counts must be whole numbers greater than or equal to zero.');return;}
   setBusy(true);setMessage('');setError('');
   try{
     const profile = await client.from('profiles').update({full_name:fields.full_name.trim()||null}).eq('id',userId);
     if(profile.error)throw profile.error;
     const creator = await client.from('creators').update({instagram_handle:fields.instagram_handle.trim()||null,tiktok_handle:fields.tiktok_handle.trim()||null,
       category:fields.category.trim()||null,followers_instagram:instagram,followers_tiktok:tiktok,bio:fields.bio.trim()||null,
       country_code:fields.country_code.trim().toUpperCase()||null,city:fields.city.trim()||null,updated_at:new Date().toISOString()}).eq('id',creatorId);
     if(creator.error)throw creator.error;
     setMessage('Profile saved. Brands can view this information after you apply to their campaign.');
   }catch(e){setError(e instanceof Error?e.message:'Could not save profile.');}finally{setBusy(false)}
 }
 return <View style={s.root}><Text style={s.heading}>Edit creator profile · v0.8</Text>
  <Text style={s.note}>Metrics entered here are self-reported, not verified by Afflu.</Text>
  {!loaded&&!error&&<ActivityIndicator/>}
  {!!error&&<Text style={s.error}>{error}</Text>}{!!message&&<Text style={s.success}>{message}</Text>}
  {loaded&&(<>
   {([['full_name','Name'],['instagram_handle','Instagram handle'],['tiktok_handle','TikTok handle'],['category','Category'],
    ['followers_instagram','Instagram followers'],['followers_tiktok','TikTok followers'],['country_code','Country code (e.g. IT)'],['city','City'],['bio','Bio']] as [keyof Fields,string][]).map(([key,label])=><View key={key} style={s.wrap}>
    <Text style={s.label}>{label}</Text><TextInput style={s.input} value={fields[key]} onChangeText={v=>field(key,v)}
      keyboardType={key.startsWith('followers_')?'number-pad':'default'} multiline={key==='bio'} placeholder={label}/>
   </View>)}
   <TouchableOpacity disabled={busy} onPress={()=>void save()} style={[s.button,busy&&{opacity:0.5}]}>{busy?<ActivityIndicator color="white"/>:<Text style={s.buttonText}>Save profile</Text>}</TouchableOpacity>
  </>)}
 </View>
}
const s=StyleSheet.create({root:{marginTop:18},heading:{fontSize:21,fontWeight:'900'},note:{fontSize:12,color:'#777',marginTop:8,marginBottom:15},wrap:{marginTop:9},label:{fontSize:12,fontWeight:'700',color:'#666',marginBottom:6},input:{backgroundColor:'#f4f4f4',borderRadius:10,paddingHorizontal:14,paddingVertical:14,fontSize:15,color:'#171717',minHeight:48},button:{backgroundColor:'#171717',borderRadius:12,padding:17,alignItems:'center',marginVertical:20},buttonText:{fontWeight:'800',color:'white'},error:{color:'#a33',marginVertical:9},success:{color:'#287243',marginVertical:9}});
