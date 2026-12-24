# n8n-nodes-llm-cost

See what the AI steps in your n8n workflows cost, in dollars.

**Install:** in n8n open **Settings > Community Nodes > Install** and enter `n8n-nodes-llm-cost`.

Put the node after your AI step and give it the model and the token counts. Every item gets its cost, ready for a sheet, a Slack message or a limit.

| Operation | What you get | Key |
|---|---|---|
| **Price AI Usage** | The cost of every item | No |
| **Compare Models** | The same tokens on up to 20 models, cheapest first | No |
| **Find a Cheaper Mix** | The cheapest models for your real usage, with the monthly saving | LLM Prices Pro |
| **Price History** | Every price a model has had since tracking began | LLM Prices Pro |

[LLM Prices Pro](https://prices.tensorust.com/checkout?plan=pro&channel=n8n-node) is $39 a month.

The node also works as a tool for the n8n AI Agent.

## Good to know

- Amounts are list prices, without discounts from your contract. The free operations use the price table inside this version and send nothing anywhere.
- A model without a known price gets an empty cost and a warning, never zero.
- **Find a Cheaper Mix** sends model names and token counts to prices.tensorust.com, never prompts or other fields.

Made by Tensorust LLC. Not affiliated with n8n or any AI provider. Questions: support@tensorust.com
