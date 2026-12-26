# Pet Care Operations

[Explore the sandbox](https://pet-care-crm-demo.vercel.app/) · [Portfolio](https://aarontagapan.vercel.app/)

A React and Vite app for a pet sitter's working day: visits, clients, keys, errands, invoices and reports. It is the sample edition of an app I built for a client, with invented records and neutral branding. Everything stays in the browser and refreshing starts over.

## Try a workflow

1. **Today**: tick a visit, then open Tomorrow, Week and Wrap up to plan the rest.
2. **Schedule → + Request → Fill from Messenger**: paste a client's reply and the dates, pets and service are filled in for you to check.
3. **Clients**: open a client to see their pets, visits, key and payments, and record a payment. Undo works.
4. **Invoices**: pick a booking and the invoice fills itself in. Change that booking afterwards and the app asks you to check the invoice.
5. **Visit Report Card**: fill in how the visit went and save it as a picture.

## What is tested

440 Node tests cover dates, prices, discounts, invoices, reminders and the message reader. 37 browser checks run across a desktop and a phone size: every screen and form passes an automated accessibility scan, nothing is cut off between 800 and 1280 pixels, and the main workflows are clicked through. The public tests do not cover private cloud data, native sharing or printers.

## Run locally

Requires Node.js 24 (matching package.json and CI).

```sh
npm ci
npm run dev
```

Demo mode is the default. It does not initialize Firebase, register push notifications or persist edited records and service settings. Refreshing resets the session. Use fictional data only; invoice previews are not requests for payment. Setting `VITE_DEMO_MODE=false` enables the inherited Firebase integration and requires a separately configured environment; it is not needed for this demo.

## Reproduce the checks

```sh
npm run lint
npm test
npm run build
npx playwright install chromium
npm run test:e2e
npm audit
```

The browser suite runs against the production preview. The sample downloads no Firebase code and makes no cloud requests.

The deployed demo can differ from a review branch. Project workflow design, AI-assisted implementation and testing are described in the portfolio case study.

## Public-source privacy

The demo uses invented records and holds no private configuration. Cloud settings for a separate, private setup belong in local environment variables and must never be committed.

Never enter personal/client information into the public sandbox or import private backups. The included Firestore rules deny all reads and writes for an isolated demo project; they are not private production rules.

## License

The code is public for portfolio review only. It is not open source, and no license to copy, reuse or host it is granted. See the [release notes](RELEASE_NOTES.md) for what changed and when.
