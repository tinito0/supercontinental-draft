import React, { memo } from 'react';
import { ExternalLink, LogOut, Wrench } from 'lucide-react';
import { useCountdown } from '../components/MarketClosedBanner.jsx';
import { formatMarketDateShort, MARKET_MODE_LABELS } from '../utils/marketCountdown.js';

/**
 * With the market closed, managers don't enter the draft: they land here (app.jsx). Admins and early-access clubs
 * pass. Shows the calendar from Administración → General (each market with its opening and closing) and a countdown
 * to the next one; the app opens by itself when it starts. The league site stays public.
 */
export const MarketClosedScreen = memo(function MarketClosedScreen({ marketState, teamName, onLogout, onOpenPes }) {
  const upcoming = marketState?.upcoming || [];
  const next = upcoming[0] || null;
  const countdown = useCountdown(next?.start);
  return (
    <main className="flex min-h-screen items-center justify-center bg-canvas p-4">
      <div className="panel w-full max-w-md p-6 sm:p-8" role="status">
        <div className="flex items-center gap-3">
          <img src="/landing/crest.webp" alt="" width="48" height="48" className="h-12 w-12 shrink-0" />
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-3">SuperContinental League</p>
            <h1 className="page-title">Mercado cerrado</h1>
          </div>
        </div>

        {next ? (
          <>
            {countdown && (
              <div className="mt-6">
                <p className="text-sm text-ink-2">{MARKET_MODE_LABELS[next.mode]} abre en</p>
                <p className="font-display text-5xl font-bold leading-none text-ink num">{countdown}</p>
              </div>
            )}
            <ol className="mt-6 divide-y divide-line/[0.12] rounded-xl border border-line/[0.12]" aria-label="Próximos mercados">
              {upcoming.map(window => (
                <li key={window.start.toISOString()} className="px-4 py-3">
                  <p className="text-sm font-semibold text-ink">{MARKET_MODE_LABELS[window.mode]}</p>
                  <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 text-sm">
                    <dt className="text-ink-3">Abre</dt><dd className="text-ink-2 num">{formatMarketDateShort(window.start)}</dd>
                    {window.end && <><dt className="text-ink-3">Cierra</dt><dd className="text-ink-2 num">{formatMarketDateShort(window.end)}</dd></>}
                  </dl>
                </li>
              ))}
            </ol>
          </>
        ) : (
          <p className="mt-6 text-sm text-ink-2">Todavía no hay fecha de apertura. Atento al grupo de la liga.</p>
        )}

        <p className="mt-5 text-sm text-ink-3">
          {teamName ? <>Entraste como <span className="text-ink-2">{teamName}</span>. </> : null}
          Cuando abra, esta pantalla te deja pasar sola.
        </p>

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
