# Deploying SteamPricesRU

## Why a Russian VPS and not Vercel

The audience is in Russia, and that rules out the obvious host.

Vercel serves `*.vercel.app` fine from Russia, but the IPs it assigns to
**custom domains** are widely blocked — reported continuously through
[January–May 2026](https://community.vercel.com/t/ip-i-was-provided-by-vercel-for-my-custom-domain-is-blocked-by-russia/32366)
and [earlier](https://github.com/vercel/next.js/discussions/31528). The only
known workaround is an A record pointing at `76.76.21.21` instead of the
recommended CNAME: an undocumented IP that Vercel's own dashboard flags as
misconfigured, with no staff commitment behind it in any of those threads. A
site whose entire audience is behind Roskomnadzor should not depend on that.
Cloudflare Pages is out for the same family of reasons — Cloudflare itself is
throttled in Russia.

So: a VPS at a Russian provider ([Timeweb Cloud](https://timeweb.cloud/) or
[Selectel](https://selectel.ru/), ~700–900 ₽/mo for 2 vCPU / 2 GB). This is not
a compromise on every axis — it removes more problems than it adds:

- **No function duration cap.** A full sync takes ~15 minutes. Vercel Hobby caps
  a function at 300s, so the scheduler could never have run there as-is; it
  would have needed batching across invocations. Here `src/scripts/cron.ts` runs
  unchanged.
- **No connection pooling problem.** Postgres is on the same box, so there is no
  serverless-function-per-request connection storm to defend against.
- **Scraping happens inside Russia**, which is where the stores' customers are.

The costs, stated plainly: you maintain the box, and there is no
`x-vercel-ip-country` header, so region auto-detection stays inert (see
"Region detection" below). The manual region switcher works regardless.

## Prerequisites

A VPS running Ubuntu 22.04+ with Docker and the compose plugin, and a domain
pointed at its IP.

```bash
# On the server, as root
curl -fsSL https://get.docker.com | sh
```

## 1. Get the code onto the server

```bash
git clone https://github.com/tale1807/steam-price-comparator.git
cd steam-price-comparator/steam-aggregator
```

## 2. Configure secrets

`.env` is **not** in git. Create it from the template and generate a real
password on the server, so it never travels through a chat window, a shell
history on your laptop, or a commit:

```bash
cp .env.example .env
POSTGRES_PASSWORD="$(openssl rand -base64 24 | tr -d '/+=')"

cat > .env <<EOF
DATABASE_URL="postgresql://steamprices:${POSTGRES_PASSWORD}@db:5432/steamprices?schema=public"
POSTGRES_USER=steamprices
POSTGRES_PASSWORD=${POSTGRES_PASSWORD}
POSTGRES_DB=steamprices
EOF

chmod 600 .env
```

Note the host is `db`, not `localhost` — compose reaches Postgres by service
name over the internal network. The password inside `DATABASE_URL` and
`POSTGRES_PASSWORD` must match; the heredoc above guarantees it.

## 3. Start the stack

```bash
docker compose up -d --build
```

Order is enforced by compose, not by hope: `migrate` runs
`prisma migrate deploy` and exits, and `web`/`worker` only start once it has
succeeded. Neither can serve or scrape against a schema that isn't there.

## 4. Populate the catalogue

The database starts empty. The `worker` image carries the pipeline scripts:

```bash
docker compose run --rm worker npm run seed      # stores
docker compose run --rm worker npm run discover  # ~90 games from SteamSpy
docker compose run --rm worker npm run enrich    # Steam metadata + DLC lists
docker compose run --rm worker npm run sync      # first price scrape (~15 min)
```

`enrich` must precede `sync`: the DLC lists it caches are what stop resellers'
DLC listings being sold to visitors as the base game.

After this the `worker` container keeps prices fresh on its own (every 6h). The
on-demand refresh in `ensureFreshOffers` remains the backstop for anything
staler than 6h that cron hasn't reached yet.

## 5. Put nginx in front

The web container publishes to `127.0.0.1:3000` only — it is not reachable from
the internet by design. nginx terminates TLS and proxies to it:

```nginx
server {
    listen 80;
    server_name example.ru;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
    }
}
```

Then `certbot --nginx -d example.ru` for TLS.

## Updating

```bash
git pull && docker compose up -d --build
```

New migrations apply automatically via the `migrate` service. `.env` is
untracked, so a pull never touches your secrets.

## Region detection

`src/lib/region.ts` resolves a visitor's region in this order: the manual
override cookie, then a geo header (`x-vercel-ip-country` / `cf-ipcountry`),
then the configured default.

On this deployment **no geo header exists**, so every visitor falls through to
the default until the switcher is used. Nothing breaks — but auto-detection is
not doing anything. Making it real means a GeoIP lookup on the box (MaxMind
GeoLite2 via nginx's `ngx_http_geoip2_module`, setting a header `region.ts`
already knows how to read). Deliberately left out of this change: it needs a
MaxMind account and belongs with the regional-pricing work, not the deploy.

## Backups

The database is the only state; `pgdata` is a named Docker volume, so removing
containers does not remove it — but nothing off-box does either.

```bash
docker compose exec -T db pg_dump -U steamprices steamprices | gzip > backup-$(date +%F).sql.gz
```

Worth a nightly cron to somewhere that isn't this server. The catalogue is
rebuildable from the pipeline in step 4; price *history* is not.
