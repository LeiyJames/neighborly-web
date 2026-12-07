import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const SESSION_URL_KEY = 'neighborly_ops_supabase_url';
const SESSION_ANON_KEY = 'neighborly_ops_supabase_anon_key';

function isValidConfig(url: string, key: string): boolean {
  if (!url || !key) return false;
  if (url.includes('your-project-ref.supabase.co')) return false;
  if (key === 'your-public-anon-key-here') return false;
  if (key.includes('c2VydmljZV9yb2xl')) {
    throw new Error(
      'Security violation: Never use a Supabase service_role key in browser code. Use the public anon key only.',
    );
  }
  return url.startsWith('https://') || url.startsWith('http://localhost') || url.startsWith('http://127.0.0.1');
}

export function getSupabaseConfig(): { url: string; anonKey: string; fromEnv: boolean } {
  const envUrl = (import.meta.env.PUBLIC_SUPABASE_URL ?? '').trim();
  const envKey = (import.meta.env.PUBLIC_SUPABASE_ANON_KEY ?? '').trim();

  if (isValidConfig(envUrl, envKey)) {
    return { url: envUrl, anonKey: envKey, fromEnv: true };
  }

  if (typeof window !== 'undefined') {
    const savedUrl = (window.sessionStorage.getItem(SESSION_URL_KEY) ?? '').trim();
    const savedKey = (window.sessionStorage.getItem(SESSION_ANON_KEY) ?? '').trim();
    if (isValidConfig(savedUrl, savedKey)) {
      return { url: savedUrl, anonKey: savedKey, fromEnv: false };
    }
  }

  return { url: '', anonKey: '', fromEnv: false };
}

export function saveRuntimeSupabaseConfig(url: string, anonKey: string): void {
  const cleanUrl = url.trim();
  const cleanKey = anonKey.trim();
  if (!isValidConfig(cleanUrl, cleanKey)) {
    throw new Error('Enter a valid Supabase HTTPS Project URL and public anon key.');
  }
  if (typeof window !== 'undefined') {
    window.sessionStorage.setItem(SESSION_URL_KEY, cleanUrl);
    window.sessionStorage.setItem(SESSION_ANON_KEY, cleanKey);
  }
}

export function clearRuntimeSupabaseConfig(): void {
  if (typeof window !== 'undefined') {
    window.sessionStorage.removeItem(SESSION_URL_KEY);
    window.sessionStorage.removeItem(SESSION_ANON_KEY);
  }
}

let cachedClient: SupabaseClient | null = null;
let cachedKey = '';

export function getSupabaseClient(): SupabaseClient | null {
  const { url, anonKey } = getSupabaseConfig();
  if (!url || !anonKey) return null;
  const sig = `${url}::${anonKey}`;
  if (!cachedClient || cachedKey !== sig) {
    cachedClient = createClient(url, anonKey);
    cachedKey = sig;
  }
  return cachedClient;
}
