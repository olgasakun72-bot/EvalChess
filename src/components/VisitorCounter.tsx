import { useState, useEffect, useCallback } from 'react';
import {
  recordPageView,
  recordTodayVisit,
  getPageViews,
  getTodayViews,
  getPeak,
  updatePeak,
  startHeartbeat,
  stopHeartbeat,
  estimateOnlineNow,
} from '../lib/counter';

export default function VisitorCounter() {
  const [pageViews, setPageViews] = useState(0);
  const [todayViews, setTodayViews] = useState(0);
  const [peak, setPeak] = useState(0);
  const [online, setOnline] = useState(0);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const views = await getPageViews();
      const today = await getTodayViews();
      const newPeak = updatePeak(today);
      const onlineNow = await estimateOnlineNow();
      setPageViews(views);
      setTodayViews(today);
      setPeak(newPeak);
      setOnline(onlineNow);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    async function init() {
      setLoading(true);
      await recordPageView();
      await recordTodayVisit();
      startHeartbeat();
      await refresh();
    }
    init();
    // Refresh every 30s to feel "live"
    const interval = setInterval(refresh, 30_000);
    return () => {
      clearInterval(interval);
      stopHeartbeat();
    };
  }, [refresh]);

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
      <div className="visitor-counter__divider" />
      <div className="visitor-counter__item">
        <div>
          <div className="visitor-counter__value">{loading ? '—' : format(todayViews)}</div>
          <div className="visitor-counter__label">сегодня</div>
        </div>
      </div>
      <div className="visitor-counter__divider" />
      <div className="visitor-counter__item">
        <div>
          <div className="visitor-counter__value visitor-counter__value--peak">{loading ? '—' : format(peak)}</div>
          <div className="visitor-counter__label">пик</div>
        </div>
      </div>
      <div className="visitor-counter__divider" />
      <div className="visitor-counter__item">
        <div>
          <div className="visitor-counter__value">{loading ? '—' : format(pageViews)}</div>
          <div className="visitor-counter__label">всего</div>
        </div>
      </div>
    </div>
  );
}
