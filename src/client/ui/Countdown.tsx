import { useEffect, useState } from 'react';
import { Icon } from './Icon';

/** Time left until the next heist drops (midnight UTC). */
function left(now: number): string {
  const d = new Date(now);
  const next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
  const s = Math.max(0, Math.floor((next - now) / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m ${String(sec).padStart(2, '0')}s`;
}

export function Countdown({ className = '' }: { className?: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <span className={`inline-flex items-center gap-1 tabular-nums ${className}`}>
      <Icon name="alarmClock" className="w-[1.05em] h-[1.05em]" /> Next heist in {left(now)}
    </span>
  );
}
