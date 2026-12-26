# MedSlip API - Database Foundation

## Purpose

This checkpoint contains the dedicated PostgreSQL database schema and Prisma migrations for the MedSlip system. Docker exposes PostgreSQL only on the host loopback at port `15432`; it is not published to the internet.

## Prerequisites

- Docker Desktop
- Node.js 20 or newer

## Development database

From the repository root:

```powershell
Copy-Item .env.example .env
docker compose up -d postgres
Copy-Item api\.env.example api\.env
Set-Location api
npm install
npm run prisma:generate
npm run prisma:migrate
npm run prisma:seed
```

PostgreSQL is available at:

```text
127.0.0.1:15432
database=medslip
user=medslip
password=change_me
```

Change `.env` and `api/.env` values before deployment.

## Database commands

```powershell
npm run prisma:generate
npm run prisma:migrate
npm run prisma:deploy
npm run prisma:seed
npx prisma migrate status
npx prisma validate
```

## Important

The placeholder admin seed (`01700000000`) must not be used in production. Login and password hashing are the next build step.

Stop the database:

```powershell
docker compose down
```
