# InvoicePro

**A browser-based invoice generator that turns a simple form into a print-ready PDF invoice — no server, no sign-up, no installation.**

![HTML5](https://img.shields.io/badge/HTML5-E34F26?logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-1572B6?logo=css3&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?logo=javascript&logoColor=black)
![Bootstrap](https://img.shields.io/badge/Bootstrap_4-7952B3?logo=bootstrap&logoColor=white)

---

## Table of contents

- [Overview](#overview)
- [Features](#features)
- [How it works](#how-it-works)
- [Tech stack](#tech-stack)
- [Getting started](#getting-started)
- [Configuration](#configuration)
- [Usage](#usage)
- [Project structure](#project-structure)
- [Limitations and roadmap](#limitations-and-roadmap)
- [Author](#author)

---

## Overview

Freelancers and small businesses often build invoices by hand in a word processor, which is slow and error-prone: totals are calculated manually, layouts drift between invoices, and every invoice needs a new number.

InvoicePro replaces that with a single web form. The user enters biller, client, and item details, sees a formatted invoice preview immediately, and downloads it as a PDF. All processing happens in the browser, so invoice data never leaves the user's machine.

The project has two pages:

1. **Landing page** (`index.html`) — introduces the product, lists its features, and shows a rotating business-news feed.
2. **Invoice page** (`invoice.html`) — the invoice form, live preview, and PDF download.

## Features

| Feature | Description |
|---|---|
| **Quick invoice generation** | One form captures biller details, client details, and the invoice line item. |
| **Real-time invoice preview** | Submitting the form renders a formatted invoice on the same page, ready to review before download. |
| **Automatic tax calculation** | The total is computed from quantity, unit price, and tax percentage: `total = (price × quantity) + tax`. |
| **Unique invoice IDs** | Each invoice is assigned an `INV`-prefixed number automatically. |
| **Download as PDF** | The preview is exported to a letter-size PDF with one click. |
| **Digital signature** | An uploaded signature image is embedded in the invoice. |
| **GST support** | The biller's GST number is captured and printed on the invoice. |
| **Terms and conditions** | Free-text terms are printed at the foot of the invoice. |
| **Business news feed** | The landing page rotates through current business headlines every five seconds. |
| **Responsive layout** | Built on the Bootstrap grid, so it works on desktop and mobile screens. |

## How it works

```
┌──────────────┐   submit    ┌────────────────┐   click    ┌───────────────┐
│ Invoice form │ ──────────▶ │ Invoice preview │ ─────────▶ │ PDF download  │
│ invoice.html │             │ (same page)     │            │ html2pdf.js   │
└──────────────┘             └────────────────┘            └───────────────┘
        invoice.js reads the form, calculates the total,
        generates the invoice number, and fills the preview
```

1. **Form capture** — `invoice.js` listens for the form's `submit` event and reads every field.
2. **Calculation** — the total is calculated from price, quantity, and tax percentage and rounded to two decimal places.
3. **Preview rendering** — the values are written into the preview section of the page. If a signature image was uploaded, the browser's `FileReader` API converts it to a data URL and displays it.
4. **PDF export** — on **Download PDF**, `html2pdf.js` rasterises the preview with `html2canvas` and writes it to a letter-size, portrait PDF using `jsPDF`.
5. **News feed** — `news.js` requests top business headlines from NewsAPI, keeps the articles that have both a title and an image, and cycles through them on a timer.

## Tech stack

| Layer | Technology |
|---|---|
| Markup and styling | HTML5, CSS3, Bootstrap 4.5 |
| Logic | Vanilla JavaScript (ES6+) |
| PDF generation | [html2pdf.js](https://github.com/eKoopmans/html2pdf.js) 0.9.3 (html2canvas + jsPDF) |
| News data | [NewsAPI](https://newsapi.org/) top-headlines endpoint |
| UI helpers | jQuery 3.5, Popper.js (Bootstrap dependencies) |

All libraries are loaded from CDNs; there is nothing to build or install.

## Getting started

### Prerequisites

- A modern web browser (Chrome, Edge, Firefox, or Safari)
- Optional: a free [NewsAPI](https://newsapi.org/) key for the news feed

### Installation

```bash
git clone https://github.com/NikhilBansal28/InvoicePro-By-NikhilBansal.git
cd InvoicePro-By-NikhilBansal
```

Open `index.html` in your browser. To serve it locally instead (recommended, and required by NewsAPI's free plan):

```bash
npx serve .
# or
python -m http.server 8080
```

## Configuration

The news feed needs a NewsAPI key. The key is kept out of the repository:

1. Copy `config.example.js` to `config.js`.
2. Replace `YOUR_NEWSAPI_KEY` with your own key.

```js
// config.js
window.NEWS_API_KEY = 'your-key-here';
```

`config.js` is listed in `.gitignore`, so it is never committed. Without a key, the invoice generator works normally and the news section shows a "not configured" message.

> NewsAPI's free developer plan only accepts browser requests from `localhost`, so the news feed will not load on a deployed site without a paid plan or a server-side proxy.

## Usage

1. Open the invoice page.
2. Fill in the **Biller Information** (name, email, mobile, address, GST number).
3. Fill in the **Client Information** (name, email, mobile, address).
4. Enter the **Invoice Details**: item description, quantity, price, tax percentage, and invoice date.
5. Optionally upload a **digital signature** image and add **terms and conditions**.
6. Click **Generate Invoice** to see the preview.
7. Click **Download PDF** to save `invoice.pdf`.

## Project structure

```
InvoicePro-By-NikhilBansal/
├── index.html          # Landing page: hero, features, testimonials, news feed
├── invoice.html        # Invoice form and preview
├── invoice.js          # Form handling, total calculation, preview, PDF export
├── news.js             # Business news feed (NewsAPI)
├── config.example.js   # Template for the local NewsAPI key
├── style.css           # Shared styles
├── logo.png            # Brand assets
└── logo1.png
```

## Limitations and roadmap

Current limitations:

- One line item per invoice.
- Invoice numbers are random, not sequential.
- Invoices are not saved; refreshing the page clears the form.

Planned improvements:

- [ ] Multiple line items with per-item tax
- [ ] Sequential invoice numbering and invoice history in `localStorage`
- [ ] Currency selection and discount support
- [ ] Field validation for email, mobile, and GST formats
- [ ] Server-side proxy for the news feed

## Author

**Nikhil Bansal** — Software Engineer

[GitHub](https://github.com/NikhilBansal28) · [LinkedIn](https://www.linkedin.com/in/nikhilbansal28/) · [Portfolio](https://nikhilbansal28.github.io/)
