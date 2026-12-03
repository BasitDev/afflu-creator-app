import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';
import { createTimedFetch } from './timed-fetch';

// Expo replaces these two direct property reads when bundling the app.
const projectUrl = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
const publishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();

function connectionIsConfigured(): boolean {
  if (!projectUrl || !publishableKey?.startsWith('sb_publishable_')) return false;
  try {
    const url = new URL(projectUrl);
    return url.protocol === 'https:' && url.hostname.endsWith('.supabase.co') &&
      url.pathname === '/' && !url.search && !url.hash && !url.username && !url.password;
  } catch { return false; }
}

const timedFetch = createTimedFetch((input, init) => fetch(input, init));

let client: SupabaseClient | null = null;
if (connectionIsConfigured()) {
  try {
    client = createClient(projectUrl!, publishableKey!, {
      auth: {
        ...(Platform.OS === 'web' ? {} : { storage: AsyncStorage }),
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
      global: { fetch: timedFetch },
    });
  } catch { client = null; }
}

// A missing configuration produces a setup screen rather than a module crash.
// AsyncStorage stores the auth session only. Applications are read from Supabase.
export const supabase = client;
