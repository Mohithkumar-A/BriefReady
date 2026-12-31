# BriefReady app

The browser app: Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4.

## Commands

| Command | What it does |
|---|---|
| `npm ci` | Installs the exact versions in the lock file |
| `npm run dev` | Runs the app at http://localhost:3000 |
| `npm test` | Runs the unit tests |
| `npm run typecheck` | Checks the types |
| `npm run lint` | Checks the code style |
| `npm run build` then `npm start` | Builds and runs the production version |

## How it works

1. `src/server/reading.ts` asks an AI model for phrases in the client's message. If that fails, `src/lib/analyzer.ts` finds them with word lists.
2. `src/lib/rules.ts` checks each quote against the message and sorts it.
3. `src/lib/derive.ts` works out everything on screen from the messages, the phrases and the choices made. It is one pure function, so the check, the questions and the brief cannot disagree.
4. Choices are only ever added, never overwritten.

Work is saved in the browser's local storage (`src/lib/storage.ts`, `src/lib/workspace.ts`). Client links are kept on the server (`src/server/links.ts`) in Postgres: Neon online, or a small local database when `LOCAL_DATABASE` is set.

## Server

| Path | What it does |
|---|---|
| `/api/read` | Finds phrases in a message with AI |
| `/api/questions` | Rewords the client's questions with AI |
| `/api/links/create`, `open`, `answer`, `results`, `delete` | The life of a client link |

All requests go through `src/server/http.ts`, which refuses other websites, wrong shapes and oversized input. Daily limits are in `src/server/limits.ts`. Settings are listed in `.env.example`.

## Where the screens are

| Step | File in `src/components` |
|---|---|
| Paste | `IntakeComposer.tsx` |
| Check | `CheckScreen.tsx`, `FullList.tsx` |
| Ask | `AskClientView.tsx`, with its sorting rules in `src/lib/ask-plan.ts` |
| Client's page | `ClientLinkPage.tsx`, `VisualSketchCard.tsx` |
| Brief | `BriefView.tsx` |

Colours, type sizes and buttons are set in `src/app/globals.css`.

Read `AGENTS.md` before changing Next.js code.
