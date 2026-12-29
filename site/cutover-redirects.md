# xmeta.eidos.space → eidos.space/hexis Cutover Redirect Plan

When `https://eidos.space/hexis` (EN) and `https://eidos.space/zh/hexis` (ZH) go
live on the main Eidos site, redirect human landing traffic from
`xmeta.eidos.space` while keeping all machine-consumed installer, release
channel, and agent documentation endpoints returning **HTTP 200** on
`xmeta.eidos.space`.

## Endpoint Matrix

| Path on `xmeta.eidos.space` | Status | Target / Behavior              |
| :-------------------------- | :----- | :----------------------------- |
| `/`                         | `301`  | `https://eidos.space/hexis`    |
| `/zh` and `/zh/`            | `301`  | `https://eidos.space/zh/hexis` |
| `/install.sh`               | `200`  | Served directly (no redirect)  |
| `/install.ps1`              | `200`  | Served directly (no redirect)  |
| `/cli/latest.txt`           | `200`  | Served directly (no redirect)  |
| `/llms.txt`                 | `200`  | Served directly (no redirect)  |
| `/llms-full.txt`            | `200`  | Served directly (no redirect)  |
| `/docs/*.md`                | `200`  | Served directly (no redirect)  |

## Cloudflare Redirect Rules (Recommended)

In the Cloudflare Dashboard for `eidos.space` → **Rules → Redirect Rules**, add
two single-path static redirects scoped to `http.host eq "xmeta.eidos.space"`:

1. **English landing redirect**
   - Expression: `(http.host eq "xmeta.eidos.space" and http.request.uri.path eq "/")`
   - Type: Static, Status: `301`
   - Target URL: `https://eidos.space/hexis`
   - Preserve query string: Yes
2. **Chinese landing redirect**
   - Expression: `(http.host eq "xmeta.eidos.space" and (http.request.uri.path eq "/zh" or http.request.uri.path eq "/zh/"))`
   - Type: Static, Status: `301`
   - Target URL: `https://eidos.space/zh/hexis`
   - Preserve query string: Yes

Because these rules match only `/` and `/zh`/`/zh/`, all script and doc paths
(`/install.sh`, `/install.ps1`, `/cli/latest.txt`, `/llms.txt`, `/llms-full.txt`,
`/docs/*.md`) continue to fall through to the static Worker assets with `200 OK`.

## Alternative: Cloudflare Workers Assets `_redirects`

If managing redirects inside the static assets bundle instead of Dashboard
Redirect Rules, copy the following lines to `site/public/_redirects` right
before deploying the cutover build:

```text
/    https://eidos.space/hexis     301
/zh  https://eidos.space/zh/hexis  301
/zh/ https://eidos.space/zh/hexis  301
```

Verify after deployment:

```bash
curl -sI https://xmeta.eidos.space/ | grep -iE '^(http/|location:)'
curl -sI https://xmeta.eidos.space/zh/ | grep -iE '^(http/|location:)'
for p in /install.sh /install.ps1 /cli/latest.txt /llms.txt /docs/cli.md /docs/extension.md /docs/agent-guide.md; do
  printf '%s -> ' "$p"
  curl -s -o /dev/null -w '%{http_code}\n' "https://xmeta.eidos.space$p"
done
```
