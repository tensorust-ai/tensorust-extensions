# Trading Indicators and Backtests for AI Chat

Ask your editor's AI agent about a price file and it computes the answer instead of writing the formula from memory.

- "What is the 14-day ATR in `data/spy.csv`?"
- "Which indicators measure volume pressure? Run the best two on this file."
- "Backtest buying when RSI is under 30 and price is above the 200-day average."
- "Sweep the RSI length. Is the best one better than luck?"

Install it and the tools appear in the agent's tool list. There is nothing else to set up.

## What runs where

**On your machine, free:** finding and computing 743 indicators.

**Hosted, with a key:** backtests, parameter sweeps with deflated Sharpe ratios, signals, portfolio risk and weights. The price file you name is sent to fin.tensorust.com. The free plan needs no card and gives 30 runs a month. Pro is $39 a month.

Run **Fin Primitives: Get a Backtest Key**, then **Fin Primitives: Enter Backtest Key**.

## Price files

CSV with a header: `date, open, high, low, close, volume`. Only `close` is required. Add a `symbol` column for several symbols.

Works in editors that support MCP servers from extensions, including Cursor. For any other app, run **Fin Primitives: Copy MCP Config for Another App**.

Not investment advice.
