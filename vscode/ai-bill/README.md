# AI Bill

**What did Claude Code and Codex cost you today, and how much of it did you pay for twice?**

The answer sits in your status bar. Click it for the rest.

![AI Bill with example numbers](https://raw.githubusercontent.com/tensorust-ai/tensorust-extensions/master/vscode/ai-bill/media/screenshot.png)

*Example numbers.*

- **Usage in dollars**: today, 7 days, 30 days, by model and by project.
- **Paid twice**: when the prompt cache is lost, your whole conversation is billed again. AI Bill finds every time it happened, adds it up, and says why.
- **How to stop it**: one line for each cause.
- **Private**: it reads the token counts already on your computer. No sign-in, no keys, nothing sent anywhere.
- **Ask your agent**: "What did I spend today?", "What did I pay for twice, and why?", "What would this cost on another model?"

Works in Cursor, Windsurf, Antigravity, VSCodium and VS Code. Reads sessions of Claude Code, Codex and Muse Code, wherever you ran them: terminal, editor or app.

## Ask your agent to lower the bill

With [LLM Prices Pro](https://prices.tensorust.com/checkout?plan=pro&channel=ai-bill) ($39 a month) your agent can also find the cheapest model mix for your usage, at prices refreshed every hour. Only then are model names and token counts sent to prices.tensorust.com, never prompts or project names. Run **AI Bill: Enter LLM Prices Pro key** to turn it on.

## Good to know

- Amounts are at API list prices. On a Pro, Max or ChatGPT plan you do not get this bill, but the same tokens eat your limits.
- The first run reads 30 days of sessions and can take a minute if you use agents a lot. After that it only reads what is new.
- Models without a known list price are named and left out. Web search fees are not included.
- Moved your logs? Set `CLAUDE_CONFIG_DIR`, `CODEX_HOME` or `XDG_DATA_HOME`.
- In a terminal: `npx breakup-receipt` prints a receipt with what the same tokens cost elsewhere.

## Building on AI APIs?

[LLM Prices](https://crates.io/crates/llm-prices) lowers that bill by itself and shows what it saved.
