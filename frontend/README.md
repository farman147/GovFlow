# GovFlow Frontend

React application built with Vite. The frontend uses the GovFlow Express API and stores the signed-in bearer token in browser storage.

## Run locally

1. Start MongoDB and the backend using the instructions in `../backend/README.md`.
2. In a second terminal, run:

   ```bash
   cd frontend
   npm install
   npm run dev
   ```

3. Open the local URL printed by Vite (the project defaults to `http://localhost:3003`).

Vite proxies `/api` requests to `http://127.0.0.1:5000`. For a separately hosted API, set `VITE_API_URL` in a local `.env` file before building. Set the backend `CLIENT_URL` to the deployed frontend origin when `NODE_ENV=production`.

## Commands

- `npm run dev` starts the local development server.
- `npm run build` creates the production bundle in `dist/`.
- `npm run preview` serves the production bundle locally.
- `npm run lint` runs Oxlint.

The frontend includes citizen service, appointment, token, and assistant pages; staff queue and attendance tools; and admin service, counter, appointment, attendance, and replacement request management.
