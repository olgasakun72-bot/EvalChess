import { createClient } from '@supabase/supabase-js';

// The publishable key is safe to use in a browser. Environment variables can
// override it for another Supabase project without changing the UI code.
const SUPABASE_URL = import.meta.env?.VITE_SUPABASE_URL || 'https://fhztaynewakwutpemmrl.supabase.co';
const SUPABASE_ANON_KEY = import.meta.env?.VITE_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZoenRheW5ld2Frd3V0cGVtbXJsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzU3NTUxMzksImV4cCI6MjA5MTMzMTEzOX0.AQqjpCqq64KOKUBnoIpYiPakUfZTRZxIYpD4wDe9vLk';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

export type { Profile } from './auth-profile';
export { profileFromUser, usernameFromUser } from './auth-profile';

export type GameRecord = {
  id: string;
  player_id: string;
  opponent_id: string | null;
  mode: '1v1' | '2v2';
  result: 'win' | 'loss' | 'draw';
  pgn: string;
  moves_count: number;
  accuracy: number;
  created_at: string;
};

export type OnlinePresence = {
  id: string;
  user_id: string;
  last_seen: string;
};
