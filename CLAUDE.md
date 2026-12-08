# HealthAI Co-Creation Platform

Two separate npm projects, with no root `package.json`: `backend/` (Express, Mongoose, TypeScript) and `frontend/` (React, Vite, TypeScript).

## Commands

| | in `backend/` | in `frontend/` |
|---|---|---|
| Install | `npm ci` | `npm ci` |
| Run locally | `npm run dev` | `npm run dev` |
| Tests | `npm test` | `npm test` |
| Build | `npm run build` | `npm run build` |
| End-to-end check of the built server | `npm run smoke` | |

- Both builds type-check the test files too, so a type error in a test breaks the deploy.
- `npm test` and `npm run smoke` start their own throwaway database.
- `npm run dev` and the `seed:*`, `remove:*`, `migrate:*` and `reset-password` scripts use `backend/.env`, which may point at the live database. Check `MONGO_URI` before running one.

## Live setup

Frontend on Vercel, API on Render, MongoDB Atlas, mail through Resend, AI through Gemini. The checklist is in `DEPLOY.md`.

- A push to `main` publishes the website. Do not push to `main` unless asked to.
- `GET /api/health` reports the commit the live API runs, as `version`.
- Keep `--single-threaded-gc` in the backend `start` script.

## Rules for changes

- The repository is public. Never commit `.env` files or keys, only `.env.example`.
- Create notices with `pushNotification`, which respects the switches on the profile page. A new notification type needs a line in `SWITCH_FOR` (`backend/services/notificationService.ts`).
- Send mail only through `backend/services/emailService.ts`. Mail has a daily sending limit, so think before adding anything that mails many people.
- Put user-written text through `escapeHtml` before it goes into HTML mail, and through `escapeRegex` before it goes into a regular expression.
- Add every new interface text to all five files in `frontend/src/i18n/locales/` (en, tr, es, nl, pt). The tests only check Turkish.
- The Terms of Use and Privacy Policy texts come from the instructor. Do not reword them unasked, and keep the code true to them (for example, logs are deleted after 12 months).
