import React, { memo, useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import { formatCountdown, formatMarketDate, MARKET_MODE_LABELS } from '../utils/marketCountdown.js';

const TICK_MS = 1000;

/** Seconds ticking towards `target` (a Date), for countdowns. */
export function useCountdown(target) {
  const targetMs = target ? target.getTime() : null;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!targetMs) return undefined;
    const timer = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, [targetMs]);
  return targetMs ? formatCountdown(targetMs - now) : '';
}

/**
 * Closed market, seen only where a manager is let in anyway: a PES editor role in the editor (app.jsx sends everyone
 * else to MarketClosedScreen). Shows the next window and a live countdown; app.jsx re-renders when it opens.
 */
export const MarketClosedBanner = memo(function MarketClosedBanner({ marketState }) {
  const next = marketState?.next || null;
  const countdown = useCountdown(next?.start);
  return (
    <div role="status" className="mb-4 flex items-start gap-3 rounded-xl border border-warning/30 bg-warning/10 px-4 py-3">
      <Lock className="w-5 h-5 shrink-0 mt-0.5 text-warning-soft" aria-hidden="true" />
      <div className="min-w-0 text-sm">
        <p className="font-semibold text-ink">Mercado cerrado</p>
        <p className="text-ink-2">
          {next
            ? <>{MARKET_MODE_LABELS[next.mode]}: abre el <span className="font-semibold text-ink">{formatMarketDate(next.start)}</span>{countdown && <> · faltan <span className="num font-semibold text-warning-soft">{countdown}</span></>}.</>
            : 'El administrador cerró el mercado. Atento al grupo para novedades.'}
        </p>
      </div>
    </div>
  );
});
