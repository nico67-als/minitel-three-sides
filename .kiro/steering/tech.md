# Tech

## Stack
- Vite + TypeScript, no UI framework.
- Tests: Vitest + fast-check (property-based tests for pure logic).
- Deployment: Vercel, with serverless functions in `api/`.

## Data
- No database. Use CDN caching only (cache headers on `api/` responses).

## Secrets
- Secrets live only in environment variables. Never commit them. The repo is public.
- Never log secrets. Keep `.env*` files in `.gitignore`.

## Code
- Keep code simple and readable.
- Prefer pure functions. Keep side effects (DOM, network, audio) at the edges.
- Add no dependency without a clear reason.
