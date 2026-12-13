# Axiom Feedback

The feedback board at **feedback.useaxiom.app**: bug reports, feature requests and general enquiries (votes, comments with replies, attachments, Markdown) and a roadmap. It is a Cloudflare Worker of its own, separate from the calculator's, kept in this repo so it can share Axiom's theme and beUI components (`@/components/…`). The calculator links to it from its footer (**Feedback**, beside Privacy; hidden in Press-to-Test).

- **Anyone** can post, comment, reply, attach files and vote. Each post has a tag, picked before it can be posted: Bug report, Feature request or General enquiry (`bug`, `feature`, `question`); the board filters by it. A new post starts with its author's vote, as on Reddit.
- **Authors** can edit their post's title, description and tag until Axiom closes it (Completed, Rejected or Duplicate), and delete it until Axiom takes it up (on the roadmap, or closed). The board knows its author by the same hashed browser id that names them.
- **Descriptions and comments are Markdown,** written as formatted text with a toolbar (headings, bold, italic, strikethrough, lists, code, quotes, links, attach a picture) or, after **Show Markdown**, as source to paste into. Files dragged onto a post or comment box are attached ("Drop your files here").
- **History:** each change of a post's status, title, description or tag, by its author, Axiom on the site or an agent, shows in its discussion between the comments, with who made it and when, as GitHub shows an issue's events. The same person changing the same thing again within five minutes updates that entry (and removes it if the change is undone). A title change keeps the old title, as GitHub does; a description edit keeps no copy of the old text. There are no accounts. Each browser keeps a random id in `localStorage` (`axiom-feedback-id`), and the Worker turns its hash into a two-word name such as "Tidy Otter" (`shared/names.ts`). Nobody can pick or change a name, or post as Axiom. Votes show only as "{n} people voted".
- **A new post needs Cloudflare Turnstile.** When someone starts a post, the widget appears above the Post button and shows "Verifying…" while it checks them. Once it passes it leaves the page, and Post becomes available. The Worker checks the token with Cloudflare before saving anything (`verifyHuman` in `worker/index.ts`). Comments, votes and Axiom's own posts don't need the check.
- **The maintainer** signs in at `/admin`, which nothing links to, with the `ADMIN_PASSWORD` secret. They then post, comment and vote as **Axiom**, edit any post (Edit, beside its title), set its status, delete posts and comments, and drag cards on the roadmap (dnd kit: mouse, pen or touch). Alt and the arrow keys move a focused card too.
- **Agents** (yours) use the agent API with the `AGENT_TOKEN` secret: an MCP server at `/mcp` and JSON at `/api/agent/*` ([below](#the-agent-api)). They can read everything, and comment, post, edit and delete posts as Axiom.
- **Statuses:** Open, Under review, Planned, In progress, Completed, Rejected and Duplicate (with a link to the original). Planned, In progress and Completed make the roadmap's columns. Completed, Rejected and Duplicate lock a post: no more votes, replies or edits by its author, except from Axiom, and it sinks below the open ones.

## Layout

| Path | What it is |
|---|---|
| `worker/index.ts` | The board's API under `/api/*`: posts (with the Turnstile check), votes, comments, files, sign-in. Everything else is static files. |
| `worker/agent.ts` | The agent API: `/mcp` (MCP over Streamable HTTP, stateless) and the same tools as JSON under `/api/agent/`. |
| `worker/writes.ts` | Every change to a post or comment (make, comment, edit, tag, status, duplicate, place, delete), with its checks and the post's history, for the site and agents alike. |
| `worker/common.ts` | What both share: the bindings (`Env`), errors, and reading posts. |
| `worker/auth.ts` | The admin cookie: an expiry signed with HMAC under `ADMIN_PASSWORD`, so changing the password signs every session out. |
| `shared/` | What the Worker and the page both use: statuses and limits (`types.ts`), names (`names.ts`), and sorting, filtering, similar titles and roadmap order (`rank.ts`). |
| `src/` | The page: `board.tsx` (the posts and the form to post), `turnstile.tsx`, `post.tsx` (one post, its discussion and history), `editor.tsx` (the Markdown editor, Tiptap) and `prose.tsx` (Markdown shown), both loaded only when needed, `roadmap.tsx`, `admin.tsx`, and the shared pieces in `ui.tsx`. |
| `migrations/` | D1's schema. Add a new numbered file for each change, and never edit one that has already been applied. |
| `wrangler.jsonc` | The Worker: assets, D1 (`DB`), R2 (`FILES`) and the rate limits. It holds no account IDs, secrets or domain, so it's in git (the root `.gitignore` allows this one file). |

## Run it locally

Create `feedback/.dev.vars` (git ignores it). The Turnstile keys below are Cloudflare's published test keys, which always pass and show "For testing only" in the widget:

```ini
ADMIN_PASSWORD=pick-one
TURNSTILE_SITE_KEY=1x00000000000000000000AA
TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA
AGENT_TOKEN=any-long-string-for-local-use
```

Then `npm run feedback:dev`. It applies the migrations to a local database and serves the board at http://localhost:5175. D1 and R2 are simulated in `feedback/.wrangler/`; delete that folder to start again with an empty board. To try a refused check, use the secret `2x0000000000000000000000000000000AA`, which always fails.

## Deploying from the Cloudflare dashboard

Everything below happens in the dashboard (dash.cloudflare.com); you never run wrangler yourself. Cloudflare builds the board from GitHub and redeploys it on every push to the production branch. Turnstile's server-side check is a `fetch` from the same Worker, so it needs no second Worker.

**Before you start:** the board's code must be on the branch Cloudflare will deploy. Production deploys come from `release`, so merge `main` into `release` first (or pick `main` as the production branch in step 5 while you try it out).

### 1. Turn on R2 and make the bucket

1. **R2 Object Storage** in the sidebar. The first time, it asks you to enable R2 (a card is needed; the free tier covers this board).
2. **Create bucket**. Name it `axiom-feedback-files` exactly, leave **Location** on Automatic and **Default storage class** on Standard, then **Create bucket**.
3. Leave public access off. The Worker serves the files itself.

### 2. Make the database

1. **Storage & Databases → D1 SQL Database → Create Database** (in some accounts it's **Workers & Pages → D1**).
2. Name it `axiom-feedback` exactly, leave the location on Automatic, then **Create**.

Leave it empty. Each deploy creates the tables from `feedback/migrations/`.

### 3. Make the Turnstile widget

1. **Turnstile** in the sidebar (under Application security in newer layouts) → **Add widget**.
2. **Widget name:** Axiom Feedback.
3. **Hostnames:** add `feedback.useaxiom.app`. Since `useaxiom.app` is on the account you can pick it from the list.
4. **Widget mode:** **Managed**. Most people see "Verifying…" for a second and pass, and the board then removes the widget. Only a suspicious visitor is asked to tick a box.
5. **Pre-clearance:** No. Then **Create**.
6. Keep the page open. You need the **Site key** and the **Secret key** in step 6.

### 4. Connect GitHub (once)

If Cloudflare can't already see your repos: **Workers & Pages → Create → Import a repository → Connect GitHub**, then install the Cloudflare app on `notnooob/axiom` (all repos, or only this one).

### 5. Create the Worker from the repo

**Workers & Pages → Create → Import a repository →** pick `notnooob/axiom`, then fill in:

| Field | Value |
|---|---|
| **Project name** | `axiom-feedback`. It must match `name` in `feedback/wrangler.jsonc`. |
| **Production branch** | `release` |
| **Build command** | `cd .. && npm ci && npm run feedback:build` |
| **Deploy command** | `cd .. && npx wrangler d1 migrations apply DB --remote -c feedback/wrangler.jsonc && npx wrangler deploy -c feedback/dist/axiom_feedback/wrangler.json` |
| **Non-production branch deploy command** | `cd .. && npx wrangler versions upload -c feedback/dist/axiom_feedback/wrangler.json`, or switch non-production builds off. Either way `main` never goes live. |
| **Advanced settings → Path** (root directory) | `feedback` |
| **Advanced settings → Build variables** | `NODE_VERSION` = `22` |
| **API token** | Let it create one. |

Then **Deploy**. Each `cd ..` is there because the commands start in `feedback/`, but the board builds with the whole repo's packages and shares Axiom's components. The first build takes two or three minutes. Under **Deployments** it should end with the D1 migration applied and the Worker uploaded.

If the migration step fails with an authentication or permission error, the build's token is missing D1 access. Open the Worker's **Settings → Build → API token**, add **D1: Edit**, and press **Retry build**.

Optionally, under **Settings → Build → Build watch paths**, set the include paths to `feedback/*`, `components/*`, `lib/*`, `src/index.css`, `features/cas/toast.tsx`, `features/cas/sound.ts`, `package.json` and `package-lock.json`, so a calculator-only change doesn't rebuild the board.

### 6. Add the secrets

`axiom-feedback` → **Settings → Variables and Secrets → Add**. For each row, choose **Type: Secret**, then **Deploy** after the last one:

| Variable name | Value |
|---|---|
| `ADMIN_PASSWORD` | Your password for `/admin`: long and unique. |
| `TURNSTILE_SITE_KEY` | The widget's **Site key** from step 3. |
| `TURNSTILE_SECRET_KEY` | The widget's **Secret key** from step 3. |
| `AGENT_TOKEN` | A long random string for your agents, for example a password manager's 64-character password. |

Use Secret for all four, not Text: deploys from GitHub replace text variables but leave secrets alone. Until both Turnstile keys are in, the board refuses new posts with "Posting is switched off for a moment". It never lets them through unchecked.

### 7. Attach feedback.useaxiom.app

`axiom-feedback` → **Settings → Domains & Routes → Add → Custom domain** → `feedback.useaxiom.app` → **Add domain**. Cloudflare makes the DNS record and the certificate itself, which takes a minute or two.

`wrangler.jsonc` deliberately has no `routes`, so deploys leave this domain alone. If a deploy ever does drop it, add `"routes": [{ "pattern": "feedback.useaxiom.app", "custom_domain": true }]` to the file and later deploys will keep it.

On the same page, the Worker's own `axiom-feedback.<you>.workers.dev` address is on. Posting fails there, because that hostname isn't on the Turnstile widget. To turn it off for good, switch it off here **and** add `"workers_dev": false` to `wrangler.jsonc`, or the next deploy turns it back on.

### 8. Check it

1. Open https://feedback.useaxiom.app. The board loads, empty.
2. Start a post. "Verifying…" appears above Post, then disappears, and posting works.
3. Open `/admin` and sign in. You see "Signed in as Axiom", and Edit beside your post. Mark it Planned and find it on the Roadmap, then delete it.
4. Agent API: `curl -H "Authorization: Bearer <AGENT_TOKEN>" https://feedback.useaxiom.app/api/agent/board` returns the board as JSON.

If something fails, `axiom-feedback` → **Observability → Logs** shows the Worker's errors, and **Deployments** shows each build's log.

### From then on

- **Pushing to `release`** rebuilds and redeploys the board, applying any new migration before the new code goes live.
- **Changing the database:** add `feedback/migrations/0002_….sql` (never edit `0001`), try it locally, and push.
- **Changing a secret:** Settings → Variables and Secrets. It takes effect on the next request, with no redeploy.
- **Looking at the data:** D1 → `axiom-feedback` → **Console** runs SQL on the live database (`SELECT * FROM posts`), and R2 → `axiom-feedback-files` lists the attachments.

### From your own machine (optional)

`npx wrangler login` once, then `npm run feedback:deploy`. It runs the same build, migrations and upload as the dashboard does.

## The agent API

For your own AI agents and scripts: everything on the board to read, and Axiom's hand to act with, behind `AGENT_TOKEN` (send `Authorization: Bearer <token>`). A wrong token gets 401, and repeated wrong tokens count against the sign-in rate limit. Agents see the same pseudonyms the board shows, never a browser id or its hash.

**MCP** (`https://feedback.useaxiom.app/mcp`, Streamable HTTP). Its tools are:

| Tool | Gives |
|---|---|
| `board_overview` | Totals, posts per status, the roadmap's columns with their items in order, the most-voted open posts, the newest posts and comments. |
| `list_posts` | Posts with full descriptions. Filter by `status` and `tag`, search with `query` (titles, descriptions and comments), `sort` (trending, top, discussed, recent), and page with `limit`/`offset`. |
| `get_post` | One post in full: description, tag, attachments with URLs, votes, status, the post it duplicates, every comment with its replies, and its history. |
| `get_roadmap` | Planned, In progress and Completed, each item with its position, description and counts. |
| `export_board` | All of the above at once. |
| `add_comment` | Comments on a post as Axiom (`postId`, `body`), or replies to a comment (`replyTo`). Works on locked posts. |
| `create_post` | Makes a post as Axiom (`title`, `tag`, `body`, `status`), with Axiom's vote. Planned, started or completed put it straight on the roadmap. |
| `update_post` | Changes a post: `title`, `body`, `tag`, `status` (its roadmap column; completed, rejected and duplicate lock it), `duplicateOf`, and `position` in its column (1 is the top). |
| `delete_post` | Deletes a post (`id`) for good, with its comments, votes, history and attachments. |

The writes are public at once, signed Axiom (in the post's history too), through the same checks as the site's forms.

Connect it:

```bash
# Claude Code
claude mcp add --transport http axiom-feedback https://feedback.useaxiom.app/mcp --header "Authorization: Bearer <AGENT_TOKEN>"
```

```json
// Cursor, VS Code and other clients that take remote servers with headers
{ "mcpServers": { "axiom-feedback": { "type": "http", "url": "https://feedback.useaxiom.app/mcp", "headers": { "Authorization": "Bearer <AGENT_TOKEN>" } } } }
```

```json
// Claude Desktop (its config file runs local servers, so this bridges to the remote one)
{ "mcpServers": { "axiom-feedback": { "command": "npx", "args": ["-y", "mcp-remote", "https://feedback.useaxiom.app/mcp", "--header", "Authorization: Bearer <AGENT_TOKEN>"] } } }
```

claude.ai's web connectors only take servers that sign in with OAuth, so they can't use a bearer token. Use one of the above.

**JSON** for curl and scripts: the same tools, with the fields as a JSON body:

| Request | Tool |
|---|---|
| `GET /api/agent/board` | `export_board` |
| `GET /api/agent/roadmap` | `get_roadmap` |
| `GET /api/agent/posts/:id` | `get_post` |
| `POST /api/agent/posts` `{"title", "tag", "body", "status"}` | `create_post` |
| `PATCH /api/agent/posts/:id` `{"title", "body", "tag", "status", "duplicateOf", "position"}` | `update_post` |
| `DELETE /api/agent/posts/:id` | `delete_post` |
| `POST /api/agent/posts/:id/comments` `{"body", "replyTo"}` | `add_comment` |

For example: `curl -X PATCH -H "Authorization: Bearer <AGENT_TOKEN>" -H "Content-Type: application/json" -d '{"status":"planned","position":1}' https://feedback.useaxiom.app/api/agent/posts/12`

To revoke access, put a new `AGENT_TOKEN`. The old one stops working at once.

## Limits and safety

- Titles must be 4 to 120 characters, descriptions up to 6,000 and comments up to 3,000. A post or comment can carry up to 4 files of 8 MB each, and only these types: images (PNG, JPEG, GIF, WebP), PDF, text, `.py`, `.tns` and `.axiom`. SVG and HTML are never accepted.
- Files are served with `nosniff` and a sandboxing CSP. Only images display in the page, and anything else downloads.
- Each address can make 60 writes and 5 sign-in attempts (or wrong agent tokens) a minute. The write limit is generous because a whole class often shares one address.
- Descriptions and comments are drawn as Markdown (Streamdown, sanitized). Raw HTML in them shows as text, never as HTML; links open behind Streamdown's "open external link?" check; and pictures show only from the board's own attachments (`/api/files/`), so a post can't load a tracking pixel from elsewhere.
- Deleting a post deletes it for good: its row, its comments, votes, history and file rows (foreign keys with `ON DELETE CASCADE`, which D1 enforces), and its files in R2. Post numbers come from SQLite's `AUTOINCREMENT`, so a deleted post's number is never handed to a new one, and an old link to it says it was removed rather than opening someone else's post.
- Turnstile's script loads only once someone starts a post. The page sends the referrer as its origin only (`strict-origin`), which the widget needs to know the site.
- Clearing a browser's data gives it a new name, and lets it vote again. With no accounts, nothing can prevent that.
