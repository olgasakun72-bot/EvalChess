import { useState, useEffect } from 'react';
import { getServerOnline } from '../lib/ws';

/** Real connections reported by our own WebSocket health endpoint. */
export default function VisitorCounter() {
  const [online, setOnline] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const load = async () => {
      const count = await getServerOnline();
      if (!active) return;
      setOnline(count ?? 0);
      setLoading(false);
    };
    void load();
    const interval = window.setInterval(() => { void load(); }, 30_000);
    return () => { active = false; window.clearInterval(interval); };
  }, []);

  const format = (value: number): string => {
    if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
    if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
    return String(value);
  };

  return (
    <div className="visitor-counter" title="Подключения к игровому серверу">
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
