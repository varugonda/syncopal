# Beta features (remove later)

Everything under `src/beta/` is temporary for beta testing.

## How to remove all beta later

1. Delete the `src/beta/` directory.
2. Remove every import/usage marked `// BETA:` (search the repo for `BETA:` or `@/beta`).
3. Drop beta tables: `beta_feedback` (see `drizzle/0006_beta_feedback.sql`).
4. Optional: delete this README once done.

## Features

| Id | Description |
| --- | --- |
| `ocr-misread-report` | Report control after schedule scan; stores screenshot + reporter name and push-notifies the developer (`/dev/feedback`, also `/beta/ocr-reports`) |

Do not put permanent product code in this folder.

Also delete these when removing beta:

- `src/app/beta/`
- `drizzle/0006_beta_feedback.sql` (and drop table `beta_feedback`)
