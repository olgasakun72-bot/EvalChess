import { supabase } from './supabase';

export interface AdminAccount {
  user_id: string;
  email: string | null;
  created_at: string;
}

/** The role is checked by a security-definer RPC, never by a client-controlled flag. */
export async function getAdminStatus(): Promise<boolean> {
  const { data, error } = await supabase.rpc('evalchess_is_admin');
  if (error) throw error;
  return data === true;
}

export async function listAdmins(): Promise<AdminAccount[]> {
  const { data, error } = await supabase.rpc('evalchess_list_admins');
  if (error) throw error;
  return (data || []) as AdminAccount[];
}

export async function grantAdmin(email: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('evalchess_grant_admin', { admin_email: email });
  if (error) throw error;
  return data === true;
}

export async function revokeAdmin(email: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('evalchess_revoke_admin', { admin_email: email });
  if (error) throw error;
  return data === true;
}

export function adminErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error || '');
  if (/admin access required|42501/i.test(message)) return 'Нет прав администратора.';
  if (/no supabase user has this email/i.test(message)) return 'Пользователь с таким email не найден в Supabase Auth.';
  if (/last administrator/i.test(message)) return 'Нельзя отозвать последнего администратора.';
  return message || 'Не удалось изменить доступ. Попробуйте ещё раз.';
}
