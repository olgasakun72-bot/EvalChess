import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { getSessionId } from '../lib/counter';

export default function VisitorCounter() {
  const [online, setOnline] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function init() {
      setLoading(true);
      const sessionId = getSessionId();

      // Insert or update presence
      const { data: { user } } = await supabase.auth.getUser();
      
      if (user) {
        // Upsert presence record
        await supabase
          .from('online_presence')
          .upsert({
            user_id: user.id,
            last_seen: new Date().toISOString()
          }, { onConflict: 'user_id' });
      }

      // Subscribe to realtime changes
      const channel = supabase
        .channel('online-counter')
        .on('postgres_changes', 
          { event: '*', schema: 'public', table: 'online_presence' },
          async () => {
            await fetchOnlineCount();
          }
        )
        .subscribe();

      // Initial count
      await fetchOnlineCount();

      // Update every 30 seconds
      const interval = setInterval(() => {
        if (user) {
          supabase
            .from('online_presence')
            .update({ last_seen: new Date().toISOString() })
            .eq('user_id', user.id);
        }
        fetchOnlineCount();
      }, 30_000);

      setLoading(false);

      return () => {
        channel.unsubscribe();
        clearInterval(interval);
      };
    }

    async function fetchOnlineCount() {
      // Count users active in last 2 minutes
      const twoMinutesAgo = new Date(Date.now() - 2 * 60 * 1000).toISOString();
      const { count } = await supabase
        .from('online_presence')
        .select('*', { count: 'exact', head: true })
        .gte('last_seen', twoMinutesAgo);
      
      setOnline(count || 0);
    }

    init();
  }, []);

  const format = (n: number): string => {
    if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M';
    if (n >= 1_000) return (n / 1_000).toFixed(1) + 'K';
    return String(n);
  };

  return (
    <div className="visitor-counter">
      <div className="visitor-counter__item">
        <div className="visitor-counter__dot visitor-counter__dot--online" />
        <div>
          <div className="visitor-counter__value">{loading ? '—' : format(online)}</div>
          <div className="visitor-counter__label">онлайн</div>
        </div>
      </div>
    </div>
  );
}
