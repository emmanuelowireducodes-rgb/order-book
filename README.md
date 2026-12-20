# Order Book

**Track orders, payments and deliveries without digging through chats or notebooks.**

Order Book is a mobile-first tool for sellers who need to know what’s due, who still owes a balance, and how the shop is doing. This repository contains the browser demo and business logic from Order Book 0.9.19.

[Walkthrough (3:56)](https://github.com/emmanuelowireducodes-rgb/emmanuelowireducodes-rgb/releases/download/portfolio-walkthroughs/Order.Book.Walkthrough.mp4) · [Android demo build source](https://github.com/emmanuelowireducodes-rgb/order-book/releases/tag/android-demo-source-0.9.19) · [Automated test runs](https://github.com/emmanuelowireducodes-rgb/order-book/actions)

<img src="docs/my-shop.png" width="340" alt="My Shop on a narrow phone screen, showing sales and cash from fictional orders">

## Try it

Serve the repository with Python 3, then open **http://localhost:8080**.

```sh
python3 -m http.server 8080
```

1. Choose **Add order** for a pickup or delivery, or **Quick sale** for a sale at the counter.
2. Record a deposit and mark an order ready or delivered. Payment and fulfillment are tracked separately.
3. Open **My Shop** to see weekly or monthly trends, manage products and stock, record expenses, and review the daily close.

Use fictional information. The browser demo stores records locally and does not include production analytics or send messages.

## Engineering decisions

- **Separate cash and order value.** My Shop distinguishes orders placed, money received, outstanding balances and refunds. Product costs are saved on the order so later catalog edits don’t rewrite historical margins.
- **Keep reporting currency-specific.** Amounts are stored as integer minor units, and reports never add unlike currencies together.
- **Keep rules testable.** `model.js` owns order and payment rules, `shop.js` builds reports, `catalog.js` manages products and stock, and `ledger.js` separates expenses from stock purchases.
- **Keep the seller’s place.** [Read the My Shop Back bug case study](docs/my-shop-back-regression.md) for the actual before/after, root cause, and regression test.

[Read what early feedback changed and how the seller pilot will measure adoption](docs/user-feedback.md).

## Run the checks

The five dependency-free domain suites cover orders, refunds, reminders, profit, and stock. The browser test exercises the navigation bug and checks the report settings, focus, and scroll restoration.

```sh
npm ci
npm test
npx playwright install chromium
npm run test:browser
```

## Browser demo vs. Android

The [separate Android demo source](https://github.com/emmanuelowireducodes-rgb/order-book/releases/tag/android-demo-source-0.9.19) builds the browser demo into its own Android package. It is not the production app’s source and won’t update an existing installation. Native OS reminders, encrypted Android file backup, production signing, analytics, and payments are not included in the demo. The [public Android app](https://orderbooknexora.pages.dev/) is maintained separately.
