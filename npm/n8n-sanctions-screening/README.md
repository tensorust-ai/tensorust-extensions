# n8n-nodes-sanctions-screening

Check vendors and customers against sanctions and banned-vendor lists, inside your n8n workflow.

**Install:** in n8n open **Settings > Community Nodes > Install** and enter `n8n-nodes-sanctions-screening`.

Put the node after a form, a spreadsheet or your CRM and give it the company name. Send the hits to a person and let the rest go on.

| Operation | What you get | Key |
|---|---|---|
| **Check a Name** | Name match on five US lists: DoD 1260H, Section 889, FCC Covered List, UFLPA, BIOSECURE, with the date and the official source | No |
| **Full Screen** | Hit, review or clear for every item, with misspellings, other spellings and aliases, OFAC, and companies owned by listed parties. Global plans add the UN, EU, UK, Canada and Australia lists | Yes |
| **Ownership** | Whether listed parties own 50% or more, with the path | Yes |
| **Company, Owners and Officers** | One decision for a company and the people behind it | Yes, global plan |

[Plans and keys](https://tensorust.com/restricted-parties/checkout?src=n8n-node)

The node also works as a tool for the n8n AI Agent.

## Good to know

- **Check a Name** is a name match on those five lists only. No match does not mean the company is cleared.
- If the service gives no answer for a name, the node reports an error. It never passes a name as clear.
- Company names go to feed.tensorust.com to be checked. With **Company, Owners and Officers**, so do the people you enter.
- Results are evidence for a compliance review, not a legal determination.

Made by Tensorust LLC. Not affiliated with n8n or any government agency. Questions: support@tensorust.com
