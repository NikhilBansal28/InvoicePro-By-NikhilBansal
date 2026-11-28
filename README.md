# InvoicePro

**GST invoices, exact to the paisa.** A complete invoicing app that runs in the browser, with no server, no account and no runtime dependencies.

[![CI](https://github.com/NikhilBansal28/InvoicePro-By-NikhilBansal/actions/workflows/ci.yml/badge.svg)](https://github.com/NikhilBansal28/InvoicePro-By-NikhilBansal/actions/workflows/ci.yml)
![License: MIT](https://img.shields.io/badge/license-MIT-green)
![Runtime dependencies: 0](https://img.shields.io/badge/runtime%20dependencies-0-blue)

**Live:** https://nikhilbansal28.github.io/InvoicePro-By-NikhilBansal/

Write a tax invoice, and InvoicePro works out CGST, SGST or IGST from the client's state, numbers the invoice in sequence for the financial year, checks the GSTIN, and shows the finished document beside the form as you type. Everything is stored in the user's own browser and can be backed up, restored, printed or saved as a PDF.

![The editor: the form on the left, the finished tax invoice on the right](docs/screenshots/02-editor.png)

## Contents

- [Why](#why)
- [Features](#features)
- [Quick start](#quick-start)
- [A tour](#a-tour)
- [How it works](#how-it-works)
- [How the maths is kept exact](#how-the-maths-is-kept-exact)
- [Testing](#testing)
- [Results](#results)
- [Security and privacy](#security-and-privacy)
- [Project layout](#project-layout)
- [Limitations](#limitations)
- [Roadmap](#roadmap)
- [Author](#author)
- [License](#license)

## Why

A freelancer or small business in India needs invoices that add up, carry the right split of GST, and are numbered without gaps or repeats. Spreadsheets get the rounding wrong, and most invoicing products want an account and a subscription before they print anything.

InvoicePro does that one job properly and keeps the data on the user's device.

## Features

| | |
| --- | --- |
| **GST worked out from the place of supply** | A client in the seller's state is charged CGST + SGST; a client in another state is charged IGST. Changing the state switches the invoice at once |
| **Exact totals** | All money is held as whole paise. Tax is rounded once per line, the two halves of a split tax always add up, and a shared discount never gains or loses a paisa |
| **GSTIN checksum** | Every GSTIN is verified against its base-36 check character, so a mistyped number is caught before the invoice is issued. A valid GSTIN fills in the state |
| **Sequential numbering** | Numbers such as `INV/2026-27/0007` run consecutively within each financial year, restart on 1 April, and are checked for duplicates |
| **Line items** | Any number of items, each with quantity (to three decimals), rate, discount, tax rate and HSN/SAC code |
| **Discounts, shipping, round-off** | Per-line and whole-invoice discounts (percentage or fixed), tax-inclusive or tax-exclusive rates, shipping, and rounding to a whole rupee |
| **Live preview** | The printed invoice redraws with every keystroke, including the tax summary by rate and the amount in words in lakh and crore |
| **Status that cannot go stale** | Draft, unpaid, part paid, paid and overdue are derived from the dates and payments, never stored separately |
| **Dashboard** | Outstanding, overdue, received and invoiced totals, with status filters and search |
| **Saved clients** | Fill an invoice from a saved client in one click, and see what each client owes |
| **Autosave** | No save button. Work is kept as it is typed, and an untouched new invoice is discarded so its number is reused |
| **Print and PDF** | A print stylesheet produces a clean A4 page; a PDF can also be downloaded directly |
| **Backup, restore and CSV** | A full JSON backup, a restore that validates the file, and a CSV export for an accountant |
| **Five currencies** | INR, USD, EUR, GBP and AED, each with its own formatting and amount in words. Outside GST, a single tax rate or no tax |
| **Accessible** | Labelled controls, keyboard operable, focus moved to the first error, live regions for totals and messages |

## Quick start

**Requirements:** Node.js 20.11 or later, only for the development server and the tests. The app itself is plain files.

```bash
git clone https://github.com/NikhilBansal28/InvoicePro-By-NikhilBansal.git
cd InvoicePro-By-NikhilBansal
npm start                 # http://localhost:5173
```

Open the app, choose **Load sample data** to see six invoices in every status, or go to **Settings** and enter your own business details.

To run the checks:

```bash
npm install               # development tools only
npm run check             # lint, type check, unit tests, end-to-end tests
```

## A tour

**1. The invoice list** shows what is owed and what is late, with filters by status and search by number or client.

![The invoice list with outstanding and overdue totals](docs/screenshots/01-invoices.png)

**2. The editor** is a form beside the finished document. This invoice is for a client in Karnataka from a business in Uttar Pradesh, so it carries IGST. Moving the client to Uttar Pradesh would split the same tax into CGST and SGST. (The picture at the top of this page.)

**3. Problems are named, not hinted at.** An invoice cannot be issued, printed or downloaded until it is complete. Each problem is listed in plain words and links to its field. Here a GSTIN has one wrong character and an item has no rate.

![A list of two problems above the form, each linking to its field](docs/screenshots/03-validation.png)

**4. It works on a phone.** The same app, with the layout rearranged for a narrow screen.

<img src="docs/screenshots/04-mobile.png" alt="The invoice list on a phone" width="300">

## How it works

```mermaid
flowchart LR
    UI[Views<br/>list, editor, clients, settings] --> Model[Invoice model<br/>factories, status, totals]
    Model --> Calc[calc.js<br/>lines, discounts, tax, round-off]
    Calc --> Money[money.js<br/>integer paise]
    Model --> Rules[gstin.js, numbering.js,<br/>validate.js, dates.js, words.js]
    UI --> Doc[document.js<br/>the printed invoice]
    UI --> Repo[Repository]
    Repo --> Store[(Web Storage<br/>one versioned document)]
    Repo --> Backup[backup.js<br/>JSON and CSV]
```

The code is in three layers, and the dependencies point one way.

| Layer | What it does | Code |
| --- | --- | --- |
| **Domain** | Pure functions over plain data: money, totals, GSTIN, numbering, dates, words, validation. No DOM, no storage, no clock unless passed in | [src/domain/](src/domain/) |
| **Data** | A repository over Web Storage with a versioned schema, plus backup, CSV and sample data | [src/data/](src/data/) |
| **UI** | Views built from DOM nodes, a hash router, and the printed document | [src/ui/](src/ui/) |

A few decisions worth explaining:

- **No framework and no build step.** The app is about 2,000 lines of standard JavaScript modules. A browser loads them as they are, so what is in the repository is what runs.
- **The domain layer never touches the browser.** ESLint is configured to give `src/domain` and `src/data` no browser globals, so they run unchanged under Node, which is where the tests run.
- **Status is derived.** There is no "paid" flag to forget to update. `statusOf` works it out from the draft flag, the balance and the due date.
- **An invoice keeps a snapshot of the seller and the client.** Changing the business address later does not rewrite invoices already issued.
- **One function draws the invoice.** The live preview, the printed page and the PDF all come from `renderDocument`, so they cannot disagree.
- **Unreadable data is never overwritten.** If stored data is corrupt or was written by a newer version, the repository goes read-only and the app offers a download of the raw data before anything is replaced.
- **A second tab cannot clobber the first.** When another tab changes the data, this one drops any pending save and reloads.

## How the maths is kept exact

Decimal fractions cannot be stored exactly in binary floating point. In JavaScript, `0.1 + 0.2` is `0.30000000000000004`, and `Math.round(1.005 * 100)` is `100`, not `101`. On an invoice with tax and discounts, that is a total which is a paisa out.

InvoicePro avoids the problem instead of patching over it:

1. **Amounts are integers.** `"1,234.50"` is parsed from its text into `123450` paise, without a floating-point multiplication. Quantities are held in thousandths and rates in hundredths of a percent.
2. **One rounding rule.** Every division goes through `roundDiv`, which rounds half away from zero.
3. **Splits are allocated, not divided.** CGST and SGST come from `allocate(tax, [1, 1])`, which hands out the odd paisa so the halves always add back to the tax. A fixed discount is shared across lines the same way, in proportion to their value.

One item at ₹10.10 with 5% GST, sold within a state:

| | |
| --- | --- |
| Taxable value | ₹10.10 |
| GST at 5% | ₹0.51 (0.505 rounded half up) |
| CGST | ₹0.26 |
| SGST | ₹0.25 |
| Total | ₹10.61 |

The order of operations is fixed and documented at the top of [calc.js](src/domain/calc.js): line gross, line discount, invoice discount spread across lines, tax per line, split, shipping, round-off.

## Testing

```bash
npm test                  # 130 unit tests, about a quarter of a second
npm run test:coverage     # the same, with coverage
npm run test:e2e          # 18 end-to-end tests in a real browser
npm run lint              # ESLint
npm run typecheck         # TypeScript checks the JSDoc types of the domain and data layers
```

To run the end-to-end tests with a browser already on the machine, set `PW_CHANNEL=msedge` or `PW_CHANNEL=chrome`. Otherwise run `npx playwright install chromium` once.

**Unit tests** use Node's built-in test runner, with no test framework to install. They cover the domain and data layers, including:

- parsing and rounding cases that floating point gets wrong
- CGST and SGST adding up when the tax is an odd number of paise
- tax-inclusive prices across four GST rates
- **500 generated invoices** checked against the accounting identities (taxable value plus tax plus shipping plus round-off equals the total, and the tax parts add up to the tax)
- the GSTIN checksum against published numbers, and **all 525 single-character substitutions** of a valid GSTIN being rejected
- financial-year boundaries, leap days, and numbering across a year change
- storage that is full, corrupt, or from a newer version
- CSV cells that a spreadsheet would run as a formula

**End-to-end tests** use Playwright and drive the real app: creating and issuing an invoice, autosave across a reload, the CGST/SGST to IGST switch, GSTIN checking, payment, duplicate, delete, CSV and backup round-trips, PDF download, and a phone-sized screen. Any console error fails the test.

**Continuous integration** runs all of it on every push: lint, type check, unit tests with coverage, then the end-to-end tests. See [ci.yml](.github/workflows/ci.yml).

## Results

Measured on this repository. Each figure can be reproduced with the command beside it.

| Measure | Result | How |
| --- | --- | --- |
| Unit tests | 130 passing | `npm test` |
| End-to-end tests | 18 passing | `npm run test:e2e` |
| Line coverage, domain and data layers | 100% | `npm run test:coverage` |
| Branch coverage, domain and data layers | 97.95% | `npm run test:coverage` |
| Generated invoices checked for exact totals | 500, 0 failures | `tests/calc.test.js` |
| GSTIN single-character errors detected | 525 of 525 | `tests/gstin.test.js` |
| Runtime dependencies | 0 | `package.json` |
| App size before compression (HTML, CSS, JavaScript) | 115 KB | sum of the files the app page loads |
| App download size as served | 47 KB in 25 requests | Lighthouse, deployed site |

Lighthouse scores for the deployed site on the desktop profile, last measured on 29 November 2026. On the mobile profile the app scored the same and the landing page scored 99 for performance and 100 for the rest. Performance can vary by a point or two between runs.

| Page | Performance | Accessibility | Best practices | SEO |
| --- | --- | --- | --- | --- |
| Landing page | 100 | 100 | 100 | 100 |
| App | 100 | 100 | 100 | 100 |

Coverage is for the calculation and storage code. The views are covered by the end-to-end tests, which are not counted in the coverage figure.

## Security and privacy

- **No server.** Nothing the user types is sent anywhere. Data is stored in the browser's Web Storage.
- **Content Security Policy.** The app page allows scripts only from its own origin and from the one pinned PDF library, and allows network requests only to its own origin.
- **No HTML from user text.** The interface is built with `createElement` and text nodes. ESLint forbids `innerHTML` and `outerHTML` across the project.
- **The PDF library is pinned.** It is loaded on demand with a Subresource Integrity hash, so a changed file is refused by the browser.
- **CSV injection.** Exported cells that begin with `=`, `+`, `-` or `@` are neutralised.
- **Uploads stay local.** A logo or signature is scaled down in the browser and stored with the rest of the data.

Because the data lives in the browser, clearing site data removes it, and it does not follow the user to another device. The **Backup** button is there for that.

## Project layout

```
index.html              landing page
invoice.html            the app
src/
  domain/               pure logic, no browser APIs
    money.js            integer money: parse, round, allocate, format
    calc.js             invoice totals
    gstin.js            GSTIN checksum, state codes, tax mode
    numbering.js        financial years and invoice numbers
    dates.js            calendar-date arithmetic in UTC
    words.js            amount in words, Indian and western grouping
    model.js            invoice factories, derived totals and status
    validate.js         validation with messages by field
  data/
    storage.js          repository over Web Storage, schema versioning
    backup.js           JSON backup, CSV export
    sample.js           sample data
  ui/
    app.js              shell, router, toasts, confirmations
    dom.js              element helpers and form binding
    document.js         the printed invoice
    files.js            downloads, image scaling, PDF
    views/              invoices, editor, clients, settings
assets/css/             base, app, document (screen, print, PDF), landing
assets/fonts/           Inter, self-hosted (SIL Open Font License)
tests/                  130 unit tests
e2e/                    18 end-to-end tests
tools/serve.mjs         development server
```

## Limitations

- **One device.** There is no sync. Moving to another browser means a backup and a restore.
- **Storage is limited** to what the browser gives Web Storage, usually around 5 MB. That is thousands of invoices, but a large logo uses a noticeable share, which is why images are scaled down.
- **GST coverage is the common case.** CGST, SGST and IGST by place of supply are handled. Cess, reverse charge, composition scheme, e-invoicing (IRN and QR code) and exports are not.
- **Shipping is not taxed.** It is added after tax as a plain amount.
- **The downloaded PDF is an image of the invoice**, so its text cannot be selected. Printing to PDF from the browser gives selectable text.
- **A GSTIN is checked for form, not for existence.** The checksum catches typing mistakes; it cannot tell whether the number is registered.
- **English only.**
- **Not tax advice.** Check invoices against the rules that apply to the business.

## Roadmap

- A text-based PDF, drawn directly instead of rendered from the page.
- Recurring invoices and credit notes.
- A UPI payment QR code on the invoice.
- Optional encrypted sync between devices.
- Hindi interface.

## Author

Built by [Nikhil Bansal](https://github.com/NikhilBansal28).

## License

[MIT](LICENSE)
