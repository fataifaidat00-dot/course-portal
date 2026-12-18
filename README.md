# Course Portal

A Node.js/Express portal for student course registration and administrator course management.

## Requirements

- Node.js 22 or newer (up to Node.js 26)
- npm

## Run locally

```sh
npm ci
export SESSION_SECRET="$(node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))")"
export ADMIN_NAME="Portal Administrator"
export ADMIN_EMAIL="admin@example.edu"
export ADMIN_PASSWORD="replace-with-a-unique-password-of-at-least-12-characters"
npm start
```

The portal listens on `http://localhost:3000`. The SQLite database is created at
`database/portal.sqlite` by default. To use another location, set `DATABASE_PATH`.
Set all three `ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` variables together
to create the initial administrator; an existing administrator is not overwritten.
Leave them unset to start without bootstrapping an administrator.

## Deployment

Deploy with Node.js 22+ and run `npm ci` followed by `npm start`. Configure
`SESSION_SECRET` to a random secret of at least 32 characters and configure
`PORT` if the host does not supply it. For the first administrator, also set the
three `ADMIN_*` variables above. On hosts with ephemeral filesystems, attach a
persistent disk and set `DATABASE_PATH` to a file on that disk; otherwise the
SQLite database will not survive a redeploy. The app binds to `0.0.0.0` and
provides `GET /healthz` for health checks. HTTPS deployments use secure,
HTTP-only session cookies.

## Checks

```sh
npm test
npm run check
```
