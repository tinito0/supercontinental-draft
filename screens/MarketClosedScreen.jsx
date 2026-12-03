import React, { memo } from 'react';
import { ExternalLink, Lock, LogOut, Wrench } from 'lucide-react';
import { useCountdown } from '../components/MarketClosedBanner.jsx';
import { formatMarketDate, MARKET_MODE_LABELS } from '../utils/marketCountdown.js';

/**
 * With the market closed, managers don't enter the draft: they land here (app.jsx). Admins and early-access clubs
 * pass. Shows the next window from Administración → General (mode, dates, countdown); the app opens by itself when
 * it starts. The league site stays public.
 */
export const MarketClosedScreen = memo(function MarketClosedScreen({ marketState, teamName, onLogout, onOpenPes }) {
  const next = marketState?.next || null;
  const countdown = useCountdown(next?.start);
  return (
    <main className="flex min-h-screen items-center justify-center bg-canvas p-4">
      <div className="panel w-full max-w-md p-6 sm:p-8 text-center" role="status">
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-warning/10 text-warning-soft">
          <Lock className="h-7 w-7" aria-hidden="true" />
        </div>
        <h1 className="page-title">Mercado cerrado</h1>
        {next ? (
          <>
            <p className="mt-3 text-sm text-ink-2">
              <span className="font-semibold text-ink">{MARKET_MODE_LABELS[next.mode]}</span>: abre el{' '}
              <span className="font-semibold text-ink">{formatMarketDate(next.start)}</span>
              {next.end && <> y cierra el <span className="font-semibold text-ink">{formatMarketDate(next.end)}</span></>}.
            </p>
            {countdown && (
              <p className="mt-4 font-display text-4xl font-bold text-warning-soft num" aria-label={`Faltan ${countdown}`}>{countdown}</p>
            )}
          </>
        ) : (
          <p className="mt-3 text-sm text-ink-2">El administrador cerró el mercado. Atento al grupo: cuando abra, entrás desde acá.</p>
        )}
        {teamName && <p className="mt-4 text-sm text-ink-3">Entraste como {teamName}. Esta pantalla se abre sola cuando arranca el mercado.</p>}
        <div className="mt-6 flex flex-col gap-2">
          <a href="/" className="btn btn-secondary min-h-11"><ExternalLink className="h-4 w-4" aria-hidden="true" />Ver la web de la liga</a>
          {onOpenPes && (
            <button type="button" onClick={onOpenPes} className="btn btn-ghost min-h-11"><Wrench className="h-4 w-4" aria-hidden="true" />Editor PES</button>
          )}
          <button type="button" onClick={onLogout} className="btn btn-ghost min-h-11"><LogOut className="h-4 w-4" aria-hidden="true" />Cerrar sesión</button>
        </div>
      </div>
    </main>
  );
});

export default MarketClosedScreen;
