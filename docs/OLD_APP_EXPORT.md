# What the older app needs, to move everything into Monthly Expenses

## Do you need to change the older app?

| What you want to move | Needs a change in the older app? |
| --- | --- |
| Entries (spend, income, transfers, notes, categories, tags) | **No.** Its CSV export has them; Monthly Expenses imports the CSV and skips entries it already has, so it can be repeated. |
| Account types, opening balances, card limits / statement / due days, budgets | **Yes (small).** A CSV carries only the account's name. Without this, use Accounts > Set up accounts and the card sheet by hand. |
| **Milk & Water**: its items, the daily marks (skips, other amounts), what was paid | **Yes (small).** None of it is in a CSV. |

The one change: **a plain JSON export** (not locked with the account key). Monthly Expenses restores it with
Settings > Data > Backup > Restore, either "Add what is missing" (safe, repeatable) or "Replace everything".

## What to add to the older app

A new action, for example Settings > Backup > "Export for Monthly Expenses (plain file)":

```js
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { buildFullBackup } from './backup';           // already in the older app (it embeds receipt photos as base64)

export async function exportForMonthlyExpenses(db) {
  // ONLY these three sections. NOT sealed: the file is plain JSON.
  const payload = await buildFullBackup(db, undefined, ['settings', 'expenses', 'deliveries']);
  const d = new Date(); const p2 = (n) => String(n).padStart(2, '0');
  const name = `monthly-expenses-backup-${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}.json`;
  const uri = (FileSystem.documentDirectory || FileSystem.cacheDirectory) + name;
  await FileSystem.writeAsStringAsync(uri, JSON.stringify(payload), { encoding: 'utf8' });
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: 'application/json' });
  return uri;
}
```

(In Monthly Expenses this is `src/jsonBackup.js` `saveJsonBackup`; the older app's `exportBackup` refuses to write without a seal, so call
`buildFullBackup` directly as above.)

## The file format Monthly Expenses reads

```json
{
  "app": "Monthly_Expenses",
  "schema": 2,
  "exportedAt": "2026-11-30T11:00:00.000Z",
  "data": {
    "settings":   { "...": "..." },
    "expenses":   { "accounts": [ { "id": "...", "name": "...", "kind": "bank|credit card|cash|wallet|payable", "opening": 0, "creditLimit": 0, "availableCredit": 0, "availableAsOf": "YYYY-MM-DD", "statementDay": 25, "dueDay": 5, "balanceAt": "ISO", "balanceFrom": "typed" } ],
                     "txns": [ { "id": "...", "type": "spend|income|transfer", "amount": 0, "at": "ISO", "party": "", "account": "<account id>", "toAccount": "<account id, transfers>", "category": "", "main": "", "tags": [], "link": { "src": "delivery", "key": "day:YYYY-MM-DD:<itemId>" } } ],
                     "budgets": { "2026-11": 40000 } },
    "deliveries": { "items": [ { "id": "...", "name": "Milk", "unit": "packet", "qty": 2, "alt": 4, "price": 45, "days": [0,1,2,3,4,5,6], "every": 1, "start": "YYYY-MM-DD" } ],
                    "marks": { "YYYY-MM-DD": { "<itemId>": { "qty": 0 } } },
                    "paid":  { "YYYY-MM": { "<itemId>": { "amount": 2520, "at": "ISO", "account": "<account id or null>" } } },
                    "duesFrom": "YYYY-MM" }
  }
}
```

Rules Monthly Expenses applies when it restores:
- Only `settings`, `expenses` and `deliveries` are read. Every other section in the file is ignored.
- A file locked with the account key (`"kind": "cloud-backup"`) is refused with a message.
- Entries the older app's other tools made (a loan repayment, a goal) keep amount, date and account; their `link` is dropped, so they are ordinary entries.
- Milk & Water entries (`link.src = "delivery"`) keep their link **only when the file also carries the `deliveries` data**; then the tool owns them and keeps them in step.
- "Add what is missing" never changes or deletes what is already in Monthly Expenses; entries are matched by `id`.

## Using both apps for a while

Until the older app is retired, export from it and restore with "Add what is missing" whenever you want the new app to catch up. Or use
the CSV for entries only. Save a backup from Monthly Expenses now and then too.
