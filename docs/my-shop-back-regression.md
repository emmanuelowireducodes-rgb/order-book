# A Back button that keeps the seller in context

**Order Book · UI maintenance case study**

A seller should be able to check stock or edit a product without losing the monthly report they were reviewing. In Order Book 0.9.18, Back from a My Shop subpanel could close the entire overlay and return the seller home instead.

![Real 0.9.18 and 0.9.19 browser captures after the same Back action, using fictional records](my-shop-back-comparison.png)

## Reproduce

1. Start Order Book and open **My Shop**.
2. Set the report to **This month**, currency **USD**, and chart metric **Orders placed**.
3. Open **Products** and press Back.

| Same browser action, genuine version assets | Observed result |
| --- | --- |
| 0.9.18 | The overlay closed and the seller landed on Home. |
| 0.9.19 | The seller returned to My Shop; all three report settings were preserved. |

## Why it happened

The app displays nested views in a single overlay. In 0.9.18, opening a child replaced its content without storing a return route, and the Back handler fell through to closing the overlay. The date range, currency and chart choice were kept by the My Shop view, but Back had no way to restore that view.

## What changed

The updated overlay records a parent callback. My Shop also remembers its view settings, scroll position and focused control. Back returns to the immediate parent where one exists, and only closes to Home when the user backs out of My Shop itself. The panel header control now says **Back** inside a child view instead of always saying **Close**.

## Regression coverage

```sh
npm ci
npx playwright install chromium
npm run test:browser
```

The test launches the real index page over localhost, seeds fictional orders, and checks the Android JavaScript Back callback, on-screen Back, and Escape. It covers nested products, expenses, daily closing, refunds and report drill-down, including reopening the correct parent and restoring report settings, scroll and keyboard focus. It also checks that ordinary dialogs still close normally.

The same test was run against the original 0.9.18 and 0.9.19 web assets, then against this public browser demo. The first version failed the destination assertion; the latter two passed. If you already have an authorized historical web asset directory, pass it as an argument:

```sh
npm run test:browser -- /path/to/version/assets
```

This checks the same JavaScript callback the native wrapper uses. It does not independently verify physical Android key delivery, OEM behavior or APK signing. Historical Android packages and production configuration are not included in this repository.
