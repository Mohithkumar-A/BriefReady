# BriefReady

Team **arewe** — CodePulse 48 Round 2 prototype.

Paste a client's message. See what it settles, what it leaves open, and what to ask next — with exact quotes beside every confirmed item.

## Core Design Decision

The AI only finds phrases and sorts them into a fixed list of project decisions. It has **no `confirmed` field** and **no `missing` field**. Ordinary, tested TypeScript code verifies every quote through an ordered 6-rule pipeline and builds the entire review, brief, checklist, exclusions, conflicts, and client questions from one pure function (`deriveProject`).

## The four steps

1. **Paste** the client's message.
2. **Check** what was found. The client's words stay beside the brief, and one blank opens at a time.
3. **Ask** the client what is still open: quick questions first, then their reply, then a call sheet for the rest.
4. **Brief:** edit, copy, print or export it.

## Structure

- `frontend/`: the app (Next.js 16, TypeScript, Tailwind CSS 4) with its unit tests. See `frontend/README.md`.
- `CHANGELOG.md`: what changed in each version.

## Run locally

```bash
cd frontend
npm ci
npm test
npm run dev
```

## Notes

- No sign-up. The app opens on the message box.
- Projects are saved in the browser. The server keeps only the questions and answers of a client link, for 14 days at most.
- Without an AI key the app uses its built-in reader, and no message leaves the computer.
- To try everything on your own computer, copy `frontend/.env.example` to `frontend/.env.local`. The local database needs no account.
