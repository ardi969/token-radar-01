# token-radar-01

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/ardi969/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/ardi969/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Radar ranks pre-token DeFi protocols by implied token value using a power-law model fitted to the DefiLlama snapshot (mcap ~ 1058 x TVL^0.522), with category, growth and maturity adjustments — every estimate shown as a range, because the fit's residual spread is about 8x. Each protocol carries a concrete farm plan with costs and times.

## Model

The curve is fitted at run time from the snapshot itself (ordinary least squares of log market cap on log TVL over the 128 protocols that trade), never from a hardcoded list of names. A protocol's category is compared with traded protocols in its own TVL band, its seven-day growth bends the estimate a little, and its age bends it a little more. The board holds all 40 watchlist protocols plus the 160 largest pre-token protocols below the $50M floor; protocols whose token already trades are shown apart, in a Live view, as fact. Click any row to see why the model scored it that way, the low–central–high range, and its seven farm steps.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <path-to-snapshot.json>
```

---
<sub>Entered on [make.fun](https://make.fun/?ref=q4secj0s&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
