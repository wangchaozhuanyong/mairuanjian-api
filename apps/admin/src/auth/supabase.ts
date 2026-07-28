import {
  createClient,
  type AuthChangeEvent,
  type Session,
  type Subscription
} from '@supabase/supabase-js';

const supabaseUrl = String(import.meta.env.VITE_SUPABASE_URL ?? '').trim();
const supabaseKey = String(
  import.meta.env.VITE_SUPABASE_ANON_KEY ?? import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? ''
).trim();

const supabase =
  supabaseUrl && supabaseKey
    ? createClient(supabaseUrl.replace(/\/$/, ''), supabaseKey, {
        auth: {
          autoRefreshToken: true,
          detectSessionInUrl: false,
          persistSession: true
        }
      })
    : null;

export function isSupabaseAuthConfigured() {
  return Boolean(supabase);
}

export async function getSupabaseSession() {
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  return data.session;
}

export async function setSupabaseSession(accessToken: string, refreshToken: string) {
  if (!supabase) return null;
  const { data, error } = await supabase.auth.setSession({
    access_token: accessToken,
    refresh_token: refreshToken
  });
  if (error) throw error;
  return data.session;
}

export async function clearSupabaseSession() {
  if (!supabase) return;
  await supabase.auth.signOut({ scope: 'local' });
}

export function subscribeSupabaseSession(
  listener: (event: AuthChangeEvent, session: Session | null) => void
): Subscription | null {
  if (!supabase) return null;
  return supabase.auth.onAuthStateChange(listener).data.subscription;
}
