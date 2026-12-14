# PRICORA — Smart Price Distributor

A React + Vite website that distributes a target amount across item prices.

## Run locally

1. Install Node.js (LTS).
2. Extract this ZIP.
3. Open the extracted folder in VS Code.
4. Open the terminal in that folder and run:

```bash
npm install
npm run dev
```

5. Open the local URL printed by Vite (usually http://localhost:5173).

## Features

- Add and remove items.
- Quantity or length can be decimal.
- Set minimum and maximum whole-number unit prices.
- Lock an optional fixed price.
- Randomly distribute adjustable prices.
- Keep every final unit price, including fixed prices, divisible by 5.
- Choose a final total at least 5% above the target.
- Export results to CSV.

## Price distribution notes

- Fixed prices never change.
- Every final unit price is a multiple of 5.
- Prices remain within the item's minimum and maximum.
- The final total is always at least 5% above the target (target × 1.05).
- Whole-number quantities use a bounded search to find the smallest reachable total at or above the required minimum, then randomly choose among valid price combinations.
- Decimal quantities use randomized trials; the result is the best valid result found during those trials, so an exact mathematical optimum is not guaranteed. If the required minimum exceeds the maximum possible total, the app reports an error.
