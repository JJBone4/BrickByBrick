This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, install all dependencies and set up the local database:

```bash
npm run setup
```

This runs `npm install` (which also generates the Prisma client via `postinstall`) and creates a local PGlite database at `./local.db`. You only need to run it once, or again after pulling new dependencies — it's safe to re-run.

Next, create your environment file from the template and fill in the values:

```bash
cp .env.example .env.local
```

Without a `DATABASE_URL`, the app uses the local database automatically. The BrickLink keys are needed for price lookups.

Then, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

## Accounts

Every page except sign-in, sign-up and password reset requires an account. Sign up at `/sign-up`; the verification link is emailed through Resend, or printed in the `npm run dev` terminal if Resend can't deliver it (no API key, or an address other than your Resend account's).

Collection and wish list items belong to one user. Prices, sales history and catalog data are shared, so one BrickLink lookup serves everyone who owns an item.

## Search by name

Add Item can find minifigs and sets by name. BrickLink's API has no search, so names come from a copy of
BrickLink's catalog kept in the `CatalogItem` table (items already looked up are searchable too).

To fill or update it, sign in at <https://www.bricklink.com/catalogDownload.asp>, download Minifigures and Sets
(tab-delimited or XML, with item number, name, category and year), then run:

```bash
node --env-file=.env.local scripts/load-catalog.mjs ~/Downloads/Minifigures.txt ~/Downloads/Sets.txt
```

Use `--env-file=.env` for production. Re-running updates names; add `--dry-run` to check a file first.

## Database changes

Schema changes go through Prisma migrations in `prisma/migrations`. Apply them to the database in `DATABASE_URL` with:

```bash
npx prisma migrate deploy
```

On a database that had items before accounts existed, `migrate deploy` stops at the `require_item_owner` migration because those items have no owner yet. Sign up and verify your email, give the items to your account, then run `migrate deploy` again:

```bash
node scripts/claim-items.mjs you@example.com
```

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
