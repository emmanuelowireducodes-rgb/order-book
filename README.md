# Order Book

**Track orders, payments and deliveries without digging through chats or notebooks.**

Order Book is a mobile-first tool for sellers who need to know what’s due, who still owes a balance, and how the shop is doing. This repository contains the readable web interface and business logic from Order Book 0.9.19, prepared as a standalone browser demo.

<img src="docs/my-shop.png" width="340" alt="My Shop on a narrow phone screen, showing sales and cash from fictional orders">

## Try it

Serve the repository locally with Python 3, then open **http://localhost:8080**:

```sh
python3 -m http.server 8080
```

1. Choose **Add order** for a pickup or delivery, or **Quick sale** for a sale at the counter.
2. Record a deposit and mark an order ready or delivered. Payment and fulfillment are tracked separately.
3. Open **My Shop** to see weekly or monthly trends, manage products and stock, record expenses, and review the daily close.

Use fictional information. The demo stores records in this browser and does not include production analytics or send messages.

## Engineering decisions

- **Separate cash and order value.** My Shop distinguishes orders placed, money received, outstanding balances and refunds. Product costs are saved on the order so later catalog edits don’t rewrite historical margins.
- **Keep reporting currency-specific.** Amounts are stored as integer minor units, and reports never add unlike currencies together.
- **Keep business rules testable.** `model.js` owns order and payment rules, `shop.js` builds reports, `catalog.js` manages products and stock, and `ledger.js` separates expenses from stock purchases.
- **Preserve the working context.** Returning from Products, Stock, Expenses or Daily Close takes the seller back to My Shop, not the home screen.

Run the dependency-free domain tests with Node.js 20 or newer:

```sh
node --test test/*.test.cjs
```

Tests cover currency isolation, cash vs. booked values, gross profit with missing costs, refunds, stock, reminder rules and backup merging.

## Browser demo vs. Android release

This is **not** a rebuildable Android project or a copy of the production service. The native Android wrapper, scheduled OS notifications, encrypted Android file backups, signing, production analytics and donation integrations are not included. The UI and portable business rules run in the browser; browser storage is not a production backup.
