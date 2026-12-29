# BriefReady

Team **arewe** — CodePulse 48 Round 2 prototype.

Paste a client's message. See what it settles, what it leaves open, and what to ask next — with exact quotes beside every confirmed item.

## Core Design Decision

The AI only finds phrases and sorts them into a fixed list of project decisions. It has **no `confirmed` field** and **no `missing` field**. Ordinary, tested TypeScript code verifies every quote through an ordered 6-rule pipeline and builds the entire review, brief, checklist, exclusions, conflicts, and client questions from one pure function (`deriveProject`).

## Structure

- `frontend/` — Next.js 16 (App Router, TypeScript, Tailwind CSS v4), Vitest unit tests, local-first freelancer workspace + client link preview route (`/c/[token]`).

## Run locally

```bash
cd frontend
npm install
npm test -- --run   # or: npx vitest run
npm run dev
```

## Notes

- Zero login required — lands straight inside the paste-a-request workbench.
- Pure local-first prototype in this step: rule checks run deterministically in the browser so judges can test the entire workflow with zero API keys. The same `FindingInputSchema` and 6-rule pipeline connect cleanly to a paid-tier Gemini API route and 2-table Neon Postgres client-link store.
