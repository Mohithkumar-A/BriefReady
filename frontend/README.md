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

1. `src/lib/analyzer.ts` finds phrases in the client's message.
2. `src/lib/rules.ts` checks each quote against the message and sorts it.
3. `src/lib/derive.ts` works out everything on screen from the messages, the phrases and the choices made. It is one pure function, so the check, the questions and the brief cannot disagree.
4. Choices are only ever added, never overwritten.

Work is saved in the browser's local storage (`src/lib/storage.ts`, `src/lib/workspace.ts`). There is no server yet, so a client link opens only in the browser that made it.

## Where the screens are

| Step | File in `src/components` |
|---|---|
| Paste | `StartScreen.tsx`, `LiveExample.tsx` |
| Check | `CheckScreen.tsx`, `FullList.tsx` |
| Ask | `AskClientView.tsx`, with its sorting rules in `src/lib/ask-plan.ts` |
| Client's page | `ClientLinkPage.tsx`, `VisualSketchCard.tsx` |
| Brief | `BriefView.tsx` |

Colours, type sizes and buttons are set in `src/app/globals.css`.

Read `AGENTS.md` before changing Next.js code.
