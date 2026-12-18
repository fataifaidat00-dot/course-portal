# Course Portal

A Node.js/Express portal for student course registration and administrator course management. It uses Neon PostgreSQL for application data and sessions, so it can run on Vercel's serverless Node.js runtime.

## Requirements

- Node.js 22
- npm
- A Neon PostgreSQL database

## Set up the database

Create a Neon project and copy its pooled PostgreSQL connection string. Set it as `DATABASE_URL` in your local shell, then run:

```sh
npm ci
npm run db:migrate
```

The migration creates the schema and sample courses. If all three administrator variables are set when you run it, it also creates the first administrator:

```sh
export ADMIN_NAME="Portal Administrator"
export ADMIN_EMAIL="admin@example.edu"
export ADMIN_PASSWORD="replace-with-a-unique-password-of-at-least-12-characters"
npm run db:migrate
```

The migration is safe to rerun. Existing data in an old local SQLite file is not imported automatically.

## Deploy to Vercel

1. Import this GitHub repository into Vercel.
2. In **Project Settings → Environment Variables**, add:
   - `DATABASE_URL`: the Neon pooled connection string
   - `SESSION_SECRET`: a random secret of at least 32 characters
   - `ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD`: credentials for the initial administrator
3. Before the first deployment, run `npm run db:migrate` locally with those same values and `DATABASE_URL` set.
4. Deploy the project using Node.js 22. Vercel routes requests to the Express function in `api/index.js`; the site health endpoint is `/healthz`.

The app does not need a Vercel disk: Neon stores student, course, registration, and session data persistently. Do not commit the connection string, session secret, or administrator password.

## Run locally

After setting `DATABASE_URL` and applying the migration:

```sh
export SESSION_SECRET="$(node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))")"
npm start
```

The portal listens on `http://localhost:3000`.

## Checks

```sh
npm run check
npm test
```

Tests use PGlite, a local PostgreSQL-compatible test database; they do not need a Neon account or `DATABASE_URL`.
