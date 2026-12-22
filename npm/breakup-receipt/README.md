# breakup-receipt

**What did Claude Code cost you, what did you pay for twice, and what would the same tokens cost elsewhere?**

```
npx breakup-receipt
```

![A breakup receipt with example numbers](https://raw.githubusercontent.com/tensorust-ai/tensorust-extensions/master/npm/breakup-receipt/receipt.png)

*Example numbers.*

## Moved to Pi?

```
pi install npm:breakup-receipt
```

Then type `/breakup`. It reads your old Claude Code sessions, however long ago you left, and prints the receipt in the chat. It is not sent to the model. Use `/breakup codex` or `/breakup muse` for those.

## What "paid twice" means

Coding agents resend the whole conversation with every request, and the prompt cache makes that cheap. When the cache is lost, because you took a break, switched models or changed your tools, the same text is billed at the full price again. The receipt adds up every time that happened.

## Good to know

- Everything is worked out on your computer from token counts. No sign-in, no keys, nothing sent anywhere.
- Amounts are API list prices. On a Pro, Max or ChatGPT plan you do not get this bill, but the same tokens eat your limits.
- The other prices are for the same token counts. Other models count and use tokens differently, so read them as a guide.
- Web search fees are not included.
- Reads Claude Code, Codex and Muse Code. Moved your logs? Set `CLAUDE_CONFIG_DIR`, `CODEX_HOME` or `XDG_DATA_HOME`.

Want it on screen all day? [AI Bill for Cursor, Windsurf, Antigravity and VS Code](https://open-vsx.org/extension/tensorust/ai-bill). Building on AI APIs? [LLM Prices](https://crates.io/crates/llm-prices) lowers that bill by itself.

Not made by or affiliated with Anthropic, OpenAI, Meta or Pi.
