# Función del mercado (Supabase Edge Function `market`)

Los fichajes y la aceptación de traspasos se ejecutan en el servidor, no en el navegador. Así no se pueden
falsificar precios, presupuestos ni el estado del mercado.

```
App ──(token de Firebase + "fichar 7511")──▶ Supabase Edge Function `market`
                                              ├─ verifica el token (claves públicas de Google)
                                              ├─ lee precio real (catalog.json), presupuesto, mercado
                                              └─ escribe en Firestore (API REST, cuenta de servicio)
```

| Pieza | Archivo |
|---|---|
| Entrada (Deno) | `supabase/functions/market/index.ts` |
| Lógica de fichar / aceptar | `supabase/functions/_shared/market.js` |
| Guardar el once, control de reglas | `supabase/functions/_shared/lineup.js`, `_shared/squadRules.js` (copia de `utils/squadRules.js`) |
| Cliente REST de Firestore con transacciones | `supabase/functions/_shared/firestoreRest.js` |
| Token de Firebase y cuenta de servicio | `supabase/functions/_shared/googleAuth.js` |
| Precios (generado) | `supabase/functions/_shared/catalog.json` ← `node scripts/build-market-catalog.mjs` |
| Llamada desde la app | `services/marketService.js`, `services/lineupService.js` |
| Reglas que lo exigen | `firestore.rules` (sección MERCADO) |
| Tests | `tests/marketFunction.test.js`, `tests/marketServiceResetFranchise.test.js`, `tests/lineupFunction.test.js`, `tests/rules/marketFunction.test.js`, `tests/rules/lineupFunction.test.js`, `tests/rules/marketRules.test.js` |

Qué hace el servidor y qué sigue en el navegador:

- **Servidor:**
  - fichar (lock, feed, franquicia);
  - liberar (lock, carrito, fichaje del feed, plantilla pública; cierra las ofertas abiertas por el jugador; no
    libera Jugadores Franquicia; no libera con el mercado cerrado);
  - aceptar ofertas (lock, presupuestos, plantillas, carrito del vendedor, oferta, feed; cierra las demás ofertas
    por ese jugador; respeta el estado del mercado). Nombres, escudos y datos del jugador salen de los equipos y
    del catálogo, no de la oferta.
  - migrar una cuenta vieja (email) a la cuenta de Google del mismo manager cuando esa cuenta de Google ya
    existe por separado (`migrateAccount`): perfil, equipo, locks, carrito, ofertas y traspasos en una
    transacción. La cuenta vieja autoriza el pedido y la de Google prueba que es suya con su propio token
    (`screens/LinkGoogleScreen.jsx`, con una instancia secundaria de Firebase).
  - cambiar el manager de un club (`transferClub`, **solo admin**: `ADMIN_USER_IDS` o claim `admin`): mueve el
    club entero a un equipo pendiente y vacío, también su página de la web, el overlay, las formaciones
    compartidas, el scouting y la asignación de Draft → PES; bloquea la cuenta anterior (`clubTransferredTo`). Se
    niega con cuentas de administrador. Flujo para el admin: `docs/GUIA_ADMIN_LIGA.md` §3.
  - resetear la franquicia de un club (`resetFranchise`, **solo admin**; Administración → Equipos → Resetear
    franquicia). Pedido `{ action: 'resetFranchise', teamId }`. En una transacción lee `franchisePlayerId` del
    perfil y el lock de ese jugador: borra el lock y lo saca de la plantilla pública solo si `lockedBy` es ese
    club; borra la copia del carrito; deja `franchisePlayerUsed: false` y `franchisePlayerId: null` (solo esos
    dos campos). Responde `{ teamId, playerId, lock }`, con `lock` = `released` (liberado), `otherClub` (el id
    guardado estaba viejo y el jugador es de otro club: el lock queda), `missing` (no había lock) o `none` (no
    había franquicia guardada). 403 si no es admin, 404 si el club no existe. Si la función publicada es
    anterior responde "Acción desconocida." y la app muestra que hay que volver a publicarla: no hay plan B
    desde el navegador.
  - draft de promesas (`_shared/youthDraft.js`, documento `config/youthDraft`):
    - `pickYouthDraft`: el club con el turno abierto (`turnTeamId`) elige una promesa del grupo publicado
      (`pool`). Crea el lock con `isDraftee: true`, anota `picks[uid]`, cierra el turno y escribe el feed con
      precio 0. Se niega si no es su turno, si el club ya eligió, si la promesa no está en el grupo o ya fue
      elegida, o si no cumple edad/OVR originales.
    - `undoYouthDraftPick` (**solo admin**): borra el lock, el carrito, la plantilla pública y el feed de esa
      promesa, saca el pick y le devuelve el turno al club.
    - Los jugadores del grupo no se fichan en el mercado común (`signPlayer` responde 409), los elegidos no se
      liberan ni se aceptan ofertas por ellos, y no descuentan presupuesto (`_shared/budget.js`). Las reglas
      tampoco dejan crear ofertas por un lock con `isDraftee`.
    - El orden, el turno y el grupo los escribe el admin desde el navegador (`services/youthDraftService.js`;
      `config/*` solo lo escribe el admin). `picks` lo escribe solo el servidor.
  - guardar el once (`saveLineup`): pedido `{ action: 'saveLineup', lineup, teamId?, formation?, dorsals?,
    setPieces?, tactics?, availability?, formationStates?, advancedInstructions? }`. Arma el plantel desde
    `player_locks` y `catalog.json`, lee el mínimo del banco de `config/squadRules` (`benchMinAvgOvr`, 73 por
    defecto) y valida con `checkBench` (el mismo de la app: mide con 21 jugadores y el once completo). Saca del once
    a los jugadores que el club ya no tiene (`dropped`), calcula `matchBench` y escribe todos los campos, cada uno
    entero, en `users/{uid}/profile/data` y `teams/{uid}`. Responde `{ teamId, saved, dropped, bench }`. Errores
    con `code`: `bench-below-minimum` (409, `details: { average, min, benchCount }`), `lineup-invalid` (400),
    `forbidden` (403, otro club sin ser admin), `team-not-found` (404). Las reglas no dejan escribir `lineup` ni
    `matchBench` desde el navegador (salvo el admin).
  - control de reglas (`squadCompliance`, **solo admin**): plantel mínimo, banco y locales de cada club aprobado,
    como el tablero de Reglas (`evaluateMatchdayCompliance`). Plantel y locales no bloquean ninguna acción: la
    regla es una fecha límite.
- **Navegador (validado por reglas):** enviar/rechazar/contraofertar/retirar ofertas por turnos (montos enteros
  positivos), formación y tácticas (todo menos `lineup` y `matchBench`), carrito privado. El carrito es una copia: `hooks/useSquadSync.js` lo alinea con los
  locks, y el presupuesto y las exportaciones salen de los locks (`_shared/budget.js`, compartido con la app).
- **Vencimiento de ofertas:** cada turno (oferta, contraoferta, nueva oferta) vence a las 48 h
  (`expiresAtMs`, `_shared/offerExpiry.js`). Una oferta pendiente vencida no retiene plata del comprador y el
  servidor no la acepta; las reglas exigen un vencimiento de unas 48 h en cada turno. Las ofertas anteriores, sin
  `expiresAtMs`, no vencen.
- **Aprobación de equipos:** una cuenta nueva crea su equipo con `approved: false` y no ficha, no oferta ni
  escribe en el chat hasta que el admin la aprueba (Admin → Equipos → Aprobar). Los equipos anteriores no tienen
  el campo y cuentan como aprobados (`_shared/membership.js`, mismas reglas en `firestore.rules`).
- **Mercado cerrado:** los mánagers no entran al draft (`screens/MarketClosedScreen.jsx`); admins, acceso
  anticipado y roles PES en `/pes` sí. El servidor rechaza igual fichar, ofertar, aceptar y liberar.
- **Mercado programado:** `config/market.windows` = `[{ mode: 'open'|'FranchiseMarket', start, end }]`, instantes
  ISO; `marketStateAt` (`_shared/marketTime.js`) da el estado en cada instante, igual en la app y en el servidor.
  Un `openTime` viejo (sin `windows`) se lee como un mercado general sin cierre; sin zona, en hora argentina.

## Puesta en marcha (una vez)

El orden importa. Las reglas nuevas impiden fichar desde el navegador, así que **la función tiene que estar
andando antes de publicar las reglas y la app**.

1. **Cuenta de servicio de Firebase.** En Google Cloud Console → IAM → Cuentas de servicio del proyecto
   `supercont-d62df`, creá una cuenta solo para esto, con el rol **Cloud Datastore User**. Generá una clave JSON.
   Si usás la clave del "Firebase Admin SDK" de la consola de Firebase también funciona, pero tiene permisos de
   administrador sobre todo el proyecto. **La clave es secreta: no la subas al repo.**
2. **Secretos en Supabase** (Dashboard → Edge Functions → Secrets, o por CLI):
   ```bash
   npx supabase login
   npx supabase secrets set --project-ref pcmhsucbtonnaikiatuy \
     FIREBASE_SERVICE_ACCOUNT="$(cat ruta/a/la-clave.json)" \
     MARKET_ALLOWED_ORIGINS="https://supercontinental-draft.vercel.app,https://supercont-d62df.web.app,https://supercont-d62df.firebaseapp.com"
   ```
   Agregá a `MARKET_ALLOWED_ORIGINS` tu dominio propio si tenés uno, y `http://localhost:5173` para desarrollo.
3. **Publicar la función** con la verificación de JWT de Supabase apagada. La función verifica el token de
   Firebase por su cuenta:
   ```bash
   npx supabase functions deploy market --no-verify-jwt --project-ref pcmhsucbtonnaikiatuy
   ```
4. **Probar** con la app en local (`npm run dev`, con las variables `VITE_SUPABASE_*` en `.env`) contra la
   base real: fichar un jugador y aceptar una oferta. Si falla, mirá los logs (Dashboard → Edge Functions →
   market → Logs).
5. **Publicar reglas y app juntas:**
   ```bash
   npm run build && firebase deploy
   ```

### Publicar `saveLineup` (orden)

1. Función: `npx supabase functions deploy market --no-verify-jwt --project-ref pcmhsucbtonnaikiatuy`. Las apps
   viejas siguen guardando directo en Firestore, que todavía lo permite.
2. App (push a `master`, Vercel) con la Pizarra guardando por `services/lineupService.js`. Si la función no está
   publicada, la app recibe "Acción desconocida." y no guarda el once.
3. Reglas: `firebase deploy --only firestore:rules`. Desde ahí una pestaña con la app vieja falla al guardar un
   once distinto (la escritura entera, con formación y tácticas) hasta que recarga.

## Mantenimiento

- **Cambió `utils/squadRules.js`:** copiá las funciones a `_shared/squadRules.js`; `tests/marketFunction.test.js`
  falla si difieren.
- **Cambió `public/jugadores.json`:** corré `node scripts/build-market-catalog.mjs` y volvé a publicar la
  función (paso 3). `npm test` falla si el catálogo quedó desactualizado.
- **Proyecto de Supabase en plan gratis:** se pausa tras 7 días sin actividad. Pausado, nadie puede fichar ni
  aceptar traspasos hasta reactivarlo desde el dashboard.
- **Volver atrás:** publicá la versión anterior de `firestore.rules` y de la app (`git checkout <commit> --
  firestore.rules` + build + deploy).

## Probar localmente

```bash
npm test                                   # catálogo, constantes, token
npm run test:rules                         # función + reglas contra el emulador (Java 21)
npx supabase functions serve market --no-verify-jwt --env-file ruta/.env.market   # opcional, necesita Docker
```

## Copia de los locks (`locks_index/current`)

Los mánagers no leen `player_locks` entero (~400 documentos por sesión, demasiado para el plan Spark): leen
`public/data/locks_index/current`, un documento con `locks.{playerId} = { lockedBy, teamName, lockedAt, isFranchise,
isDraftee }` (`_shared/locksIndex.js`).
- Cada acción que crea, mueve o borra un lock (`signPlayer`, `acceptOffer`, `releasePlayer`, el pick y el deshacer del
  draft de promesas, `resetFranchise`, `migrateAccount`, `transferClub`) llama a `writeLocksIndex` en la misma
  transacción: una escritura con máscara, sin leer la copia, así dos fichajes a la vez no se traban en ella.
- El navegador del admin escucha `player_locks` y la copia; si difieren, la reescribe entera con `complete: true`.
  Así se arma la primera vez y se corrige lo que cambia a mano (reinicio de temporada, borrar un club).
- Sin `complete: true`, o si no se puede leer, el draft lee `player_locks` como antes.
