# Waakye Orders

React + Vite + Tailwind CSS v4 prototype of a voice-note waakye ordering app with two connected phones: Auntie's side and the customer's side.

## Running

Uses **npm**.

- `npm install` — install dependencies
- `npm run dev` — start the dev server (http://localhost:8443, or `$PORT`)
- `npm run build` — production build into `dist/`
- `npm run preview` — serve the production build
- `npm run format` — format with oxfmt

## Structure

- `src/App.tsx` — the real app (full screen, one sign-in; sellers go to Auntie's screens) and, at `?demo`, the two-phone test layout with demo controls
- `src/lib/` — data model, prices, store (reducer), shared UI
- `src/lib/supabase.ts` — Supabase clients (one session per phone), from `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` in `.env`
- `src/lib/remote.ts` — order reads/writes and app ↔ database mapping
- `supabase/sql/` — SQL to run in the Supabase SQL Editor
- `src/components/` — item picker, Auntie's item chips, receipt lines
- `src/auntie/` — Auntie's screens (queue, new orders, packing, collection, finished, money, items)
- `src/customer/` — customer screens (sign-in, order, voice review, pay flow, receipt, status)
- `src/index.css` — Tailwind import, theme tokens, fonts

## Code quality

- Use double quotes for strings containing apostrophes.
- Export components as default exports.
