# Family IPO 2080

A closed-economy market strategy & simulation game built with modular ES Modules and deployable directly on GitHub Pages.

## Features
- **Character & Face Generator Studio:** Customize Player, Wife, and optional Daughter (18+) with procedural SVG face generation (men & women) or custom photo uploads.
- **Closed Economy & Exact Conservation:** Integer-paisa accounting across 200 AI men, 60+ women, order books, loans, fixed deposits, bonds, debt shares, and the Central Bond Authority.
- **High-IQ AI Men (Hard Difficulty):** 6 distinct archetypes (`Aggressive`, `Swing Trader`, `Long-Term Holder`, `Value Investor`, `Speculator`, `Collector/Elite`) plus a profit-seeking Central Bond Authority operating strictly in the 10%–30% band.
- **Real Order Book & Book-Building IPOs:** Price-time priority matching, partial fills, weekly +/-5% circuit limits, 3-primary cap with forced liquidation, and periodic new woman IPOs every 30–50 weeks.

## Running Tests
```bash
node --test tests/*.test.js
```

## Local Play
Serve the root folder over HTTP (e.g. `npx serve .` or `python -m http.server 8080`) and open `http://localhost:8080`.
