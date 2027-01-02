import type { User } from '@supabase/supabase-js';

export type Profile = {
  id: string;
  email: string;
  username: string;
  rating?: number;
  games_played?: number;
  games_won?: number;
  created_at: string;
};

/** Build a display profile from Auth metadata without inventing remote stats. */
export function profileFromUser(user: User): Profile {
  const metadata = user.user_metadata || {};
  const email = user.email || '';
  const candidate = metadata.username || metadata.display_name || metadata.full_name || email.split('@')[0];
  const username = String(candidate || 'Игрок').trim().slice(0, 24) || 'Игрок';
  return {
    id: user.id,
    email,
    username,
    created_at: user.created_at || new Date().toISOString(),
  };
}

export function usernameFromUser(user: User | null): string {
  return user ? profileFromUser(user).username : '';
}
