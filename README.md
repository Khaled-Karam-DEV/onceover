# Onceover

Onceover reads a small kitchen's supplier bills and won't let it pay the same one twice.

[![The film: a bill comes in twice, and the two copies turn into one](media/preview.webp)](media/onceover-promo.mp4)

[Watch the film with sound](media/onceover-promo.mp4) (30 seconds), or [try it](https://onceover-bills.vercel.app). There is nothing to sign in to.

![Onceover, with the bill you paid lying under the one that just came in](media/onceover-cover.png)

## At a glance

| | |
| --- | --- |
| **For** | A kitchen or small business that buys from many suppliers |
| **The problem** | The same bill, arriving twice, gets paid twice |
| **Runs on** | Web, phone and desktop |
| **Built with** | React, TypeScript, Motion, pdf.js, Supabase (PostgreSQL) |
| **Tested** | 127 automated checks, run on every push. [![CI](https://github.com/Khaled-Karam-DEV/onceover/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Khaled-Karam-DEV/onceover/actions/workflows/ci.yml) |
| **About** | A personal project, with no client behind it |

## What's in it

The same bill often arrives twice, once on paper and once by email, with its number written another way. Someone types in both, and both get paid.

- **It reads the bill.** Drop a PDF anywhere on the page. The figures lift off the paper into the form, and each one stays tied to its place on the page.
- **It lays one bill over another.** The bills are see-through. Two different ones make a mess of lines. The same bill twice falls into register and turns into one. Pink is new, yellow is paid, so orange means you've paid it already.
- **It sees prices creep up.** The old price lies over the new one, and the part that sticks out is the rise.
- **It adds up the lines.** If they don't come to the total, you see the gap before you say yes.
- **It keeps the pay list.** Approve, mark as paid, undo it the same day, and save it all to Excel.

It works on a phone, with only a keyboard, with a screen reader's labels in place, and with motion turned down.

## Run it

You need Node 22.18 or newer.

```bash
npm install
npm run dev
```

It opens as a demo, with bills from invented suppliers and nothing to sign in to. The demo's day is always Friday, March 12, 2027, because the bills are real PDFs with dates on them. Reload to start again.

`npm run bills` draws those PDFs again.

## The database

The demo keeps everything in memory. To keep it for real, use Supabase. With Docker running:

```bash
npx supabase start
```

That creates the tables, the rules and a private place for the files. Copy `.env.example` to `.env.local` and fill in the address and the **publishable** key that the command prints. Never put the secret key there.

Nobody can sign themselves up. Add a person under Authentication in Supabase Studio, then tie them to a kitchen:

```sql
with k as (insert into kitchens (name, timezone) values ('My kitchen', 'America/New_York') returning id)
insert into members (kitchen_id, user_id) select k.id, u.id from k, auth.users u where u.email = 'you@example.com';
```

The rules live in the database, not in the page:

- A supplier can have one live bill with a given number. `INV-4471`, `inv 4471` and `04471` are the same number. A unique index holds this, so it stands when two people press at once.
- A bill with another number but the same supplier and total within 45 days has to be called a different bill by a person, and that is written down. So does one with the same number and total under another supplier's name.
- People see only their own kitchen, and nobody writes to the tables directly.
- A paid bill can't be changed. A payment can be undone the same day, and that leaves a trace.

## Tests

```bash
npm test            # reading, comparing, money and dates
npm run test:db     # the database rules, on a Postgres that runs inside Node
npm run build
npm run test:ui     # the real page in Chrome: fast taps, Back, keyboard, eight widths, accessibility
```

`film/shoot.mjs` films the app for the video above, one frame at a time.

## Good to know

- It reads PDFs that hold text, which is what suppliers send by email. A photo or a scan is only a picture: you still see it, but you type in the supplier, number, dates and total. There is no way to type in its lines yet.
- It reads the first page of a PDF, and says so when there are more.
- It was built around the layouts of the six invented suppliers here. It looks for words like *Invoice no.*, *Due* and *Total*, so an unusual bill can come out with gaps. It says what is missing and lets you fix it.
- English bills in US dollars only.
- It moves no money. *Mark as paid* is a note that you paid.
- It has run against a local Supabase, with two people approving the same bill at the same moment. The demo online keeps everything in your browser's memory. No real kitchen has used it.
- Adding people and kitchens is done in Supabase, there is no screen for it.
- Tansy Lane Kitchen, its suppliers and every bill are made up.
