import { useState, useEffect, useCallback } from 'react';
import {
  recordPageView,
  recordTodayVisit,
  getPageViews,
  getTodayViews,
  updatePeak,
} from '../lib/counter';
import { getServerOnline } from '../lib/ws';

export default function VisitorCounter() {
  const [pageViews, setPageViews] = useState(0);
  const [todayViews, setTodayViews] = useState(0);
  const [peak, setPeak] = useState(0);
  const [online, setOnline] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const [views, today, serverOnline] = await Promise.all([
        getPageViews(),
        getTodayViews(),
        getServerOnline(),
      ]);
      setPageViews(views);
      setTodayViews(today);
      setPeak(updatePeak(today));
      setOnline(serverOnline);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    recordPageView().then(recordTodayVisit).then(refresh);
    const interval = setInterval(refresh, 30_000);
    return () => clearInterval(interval);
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
          <div className="visitor-counter__value">{loading ? '—' : online === null ? '—' : format(online)}</div>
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
