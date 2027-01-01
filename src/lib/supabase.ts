import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = 'https://fhztaynewakwutpemmrl.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZoenRheW5ld2Frd3V0cGVtbXJsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzU3NTUxMzksImV4cCI6MjA5MTMzMTEzOX0.AQqjpCqq64KOKUBnoIpYiPakUfZTRZxIYpD4wDe9vLk';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

export type Profile = {
  id: string;
  email: string;
  username: string;
  rating: number;
  games_played: number;
  games_won: number;
  created_at: string;
};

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
