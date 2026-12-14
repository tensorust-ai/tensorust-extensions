# LLM Price Lens

See what every LLM model in your code costs, without leaving the editor.

- **Inline prices**: model names in your code get their input and output price per 1M tokens at the end of the line.
- **Hover card**: input, output, cache read/write and batch prices, the cost of a typical call, cheaper providers for the same model, the date the price was checked and a link to the provider's pricing page.
- **Search** (`LLM Price Lens: Search model prices`): every model in the table, sorted cheapest first.
- **Estimate** (`LLM Price Lens: Estimate the cost of a call`): per-call and monthly cost from your token counts.

Covers OpenAI, Anthropic, Google, Mistral, xAI, DeepSeek, Cohere, Perplexity, AWS Bedrock, OpenRouter, Groq, Together and Fireworks. Works in VS Code, Cursor, Windsurf and VSCodium. Model ids, aliases (`mistral-large-latest`), dated ids (`claude-opus-4-5-20251101`), vendor-prefixed ids (`anthropic/claude-opus-4-5`) and Bedrock ids are recognised.

Prices come from the free public llm-prices table, refreshed once a day, with a bundled copy for offline use. The extension sends nothing about your code anywhere.

## Need prices that are current to the hour?

[LLM Prices Pro](https://prices.tensorust.com/?channel=openvsx) is the live version: an API refreshed every hour, the full history of every price change, alerts to your webhook when a model you use is repriced or retired, and a cost optimizer that turns your real usage export into a monthly bill and a cheaper provider mix.

Settings: `llmPriceLens.inlinePrices` (on by default), `llmPriceLens.maxFileSizeKB`.
