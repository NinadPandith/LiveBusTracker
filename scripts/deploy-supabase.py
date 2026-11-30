#!/usr/bin/env python3
"""One-step deploy of the backend to a Supabase cloud project, over HTTPS only.

Uses the Supabase Management API, so it works where a direct Postgres
connection (supabase db push) isn't possible, such as a locked-down cloud
sandbox. On your own computer, `supabase db push` + `supabase functions deploy`
do the same job.

    SUPABASE_ACCESS_TOKEN=sbp_... python3 scripts/deploy-supabase.py \
        --project-ref <ref> [--seed] [--site-url https://your-app.vercel.app]

What it does (each step is safe to re-run):
  1. applies migrations in supabase/migrations that haven't been applied yet,
     recording them where the Supabase CLI expects, so `db push` stays in sync
  2. --seed: loads supabase/seed.sql (demo org) if the demo org isn't there
  3. stores project_url and service_role_key in Vault for the send-alerts job
  4. creates web push (VAPID) keys once and stores them as function secrets
  5. deploys the four Edge Functions
  6. --site-url: sets the Auth site URL and the /admin redirect
  7. prints the environment variables to paste into Vercel

Never prints the service role key.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
API = "https://api.supabase.com/v1"


class Deploy:
    def __init__(self, ref: str, token: str):
        self.ref = ref
        self.token = token

    def call(self, method: str, path: str, body: object | None = None) -> object:
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(
            f"{API}{path}",
            data=data,
            method=method,
            headers={
                "Authorization": f"Bearer {self.token}",
                "Content-Type": "application/json",
                "User-Agent": "live-bus-tracker-deploy",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=300) as res:
                raw = res.read()
        except urllib.error.HTTPError as e:
            detail = e.read().decode(errors="replace")[:800]
            raise SystemExit(f"\n✗ {method} {path} → HTTP {e.code}\n{detail}") from None
        return json.loads(raw) if raw else None

    def sql(self, query: str) -> list[dict]:
        result = self.call("POST", f"/projects/{self.ref}/database/query", {"query": query})
        return result if isinstance(result, list) else []


def dollar(s: str) -> str:
    """Quote a value for SQL with a dollar-quote tag that can't clash."""
    tag = "v"
    while f"${tag}$" in s:
        tag += "v"
    return f"${tag}${s}${tag}$"


def apply_migrations(d: Deploy) -> None:
    d.sql(
        "create schema if not exists supabase_migrations;"
        "create table if not exists supabase_migrations.schema_migrations"
        " (version text primary key, statements text[], name text);"
    )
    done = {r["version"] for r in d.sql("select version from supabase_migrations.schema_migrations")}
    files = sorted((ROOT / "supabase" / "migrations").glob("*.sql"))
    for f in files:
        m = re.match(r"(\d+)_(.+)\.sql$", f.name)
        if not m:
            continue
        version, name = m.groups()
        if version in done:
            print(f"  · {f.name} (already applied)")
            continue
        print(f"  · {f.name}")
        # One request = one transaction: the migration and its bookkeeping row
        # land together or not at all.
        d.sql(
            "begin;\n"
            + f.read_text()
            + f"\ninsert into supabase_migrations.schema_migrations (version, name) values ({dollar(version)}, {dollar(name)});\n"
            + "commit;"
        )


def load_seed(d: Deploy) -> None:
    exists = d.sql("select 1 as x from organisations where slug = 'demo-college'")
    if exists:
        print("  · demo org already present")
        return
    d.sql("begin;\n" + (ROOT / "supabase" / "seed.sql").read_text() + "\ncommit;")
    print("  · demo org, routes, buses, drivers and admin loaded")


def api_keys(d: Deploy) -> dict[str, str]:
    keys = d.call("GET", f"/projects/{d.ref}/api-keys?reveal=true")
    out: dict[str, str] = {}
    for k in keys if isinstance(keys, list) else []:
        name = k.get("name")
        if name in ("anon", "service_role") and k.get("api_key"):
            out[name] = k["api_key"]
        if k.get("type") == "publishable" and k.get("api_key"):
            out.setdefault("publishable", k["api_key"])
    if "anon" not in out or "service_role" not in out:
        raise SystemExit("✗ Couldn't read the project's anon and service_role keys.")
    return out


def vault_set(d: Deploy, name: str, value: str) -> None:
    d.sql(
        f"""do $do$
        declare v_id uuid;
        begin
          select id into v_id from vault.secrets where name = {dollar(name)};
          if v_id is null then
            perform vault.create_secret({dollar(value)}, {dollar(name)});
          else
            perform vault.update_secret(v_id, {dollar(value)});
          end if;
        end $do$;"""
    )


def vault_get(d: Deploy, name: str) -> str | None:
    rows = d.sql(f"select decrypted_secret as v from vault.decrypted_secrets where name = {dollar(name)}")
    return rows[0]["v"] if rows else None


def vapid(d: Deploy, subject: str) -> str:
    public = vault_get(d, "vapid_public_key")
    names = {s.get("name") for s in d.call("GET", f"/projects/{d.ref}/secrets") or []}
    if public and "VAPID_PRIVATE_KEY" in names:
        print("  · VAPID keys already set")
        return public
    out = subprocess.run(
        ["npx", "-y", "web-push@3.6.7", "generate-vapid-keys", "--json"],
        check=True, capture_output=True, text=True,
    ).stdout
    keys = json.loads(out)
    d.call(
        "POST",
        f"/projects/{d.ref}/secrets",
        [
            {"name": "VAPID_PUBLIC_KEY", "value": keys["publicKey"]},
            {"name": "VAPID_PRIVATE_KEY", "value": keys["privateKey"]},
            {"name": "VAPID_SUBJECT", "value": subject},
        ],
    )
    # The public key isn't secret; keep a copy so re-runs can print it for Vercel.
    vault_set(d, "vapid_public_key", keys["publicKey"])
    print("  · new VAPID keys created and stored")
    return keys["publicKey"]


def deploy_functions(d: Deploy) -> None:
    env = {**os.environ, "SUPABASE_ACCESS_TOKEN": d.token}
    # --yes: the CLI otherwise refuses to deploy to a hosted project from a
    # non-interactive run; running this script is the confirmation.
    cmd = ["npx", "-y", "supabase@3.4.0", "functions", "deploy", "--project-ref", d.ref, "--use-api", "--yes"]
    subprocess.run(cmd, check=True, cwd=ROOT, env=env)


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--project-ref", required=True)
    p.add_argument("--seed", action="store_true", help="load the demo org (testing only)")
    p.add_argument("--site-url", help="your Vercel URL, for Auth redirects")
    p.add_argument("--vapid-subject", default="mailto:transport-office@example.com")
    p.add_argument("--skip-functions", action="store_true")
    a = p.parse_args()

    token = os.environ.get("SUPABASE_ACCESS_TOKEN")
    if not token:
        raise SystemExit("Set SUPABASE_ACCESS_TOKEN (Supabase → Account → Access Tokens).")
    d = Deploy(a.project_ref, token)
    url = f"https://{a.project_ref}.supabase.co"

    print("1/6 Migrations")
    apply_migrations(d)
    print("2/6 Demo data")
    if a.seed:
        load_seed(d)
    else:
        print("  · skipped (pass --seed for the demo org)")
    print("3/6 Vault secrets for the alerts job")
    keys = api_keys(d)
    vault_set(d, "project_url", url)
    vault_set(d, "service_role_key", keys["service_role"])
    print("  · project_url and service_role_key stored")
    print("4/6 Web push keys")
    vapid_public = vapid(d, a.vapid_subject)
    print("5/6 Edge Functions")
    if a.skip_functions:
        print("  · skipped")
    else:
        deploy_functions(d)
    print("6/6 Auth URLs")
    if a.site_url:
        site = a.site_url.rstrip("/")
        d.call("PATCH", f"/projects/{d.ref}/config/auth", {"site_url": site, "uri_allow_list": f"{site}/admin,{site}/**"})
        print(f"  · site URL set to {site}")
    else:
        print("  · skipped (re-run with --site-url after the first Vercel deploy)")

    print("\nDone. Add these to Vercel (Project → Settings → Environment Variables):\n")
    print(f"NEXT_PUBLIC_SUPABASE_URL={url}")
    print(f"NEXT_PUBLIC_SUPABASE_ANON_KEY={keys['anon']}")
    print(f"NEXT_PUBLIC_VAPID_PUBLIC_KEY={vapid_public}")


if __name__ == "__main__":
    try:
        main()
    except subprocess.CalledProcessError as e:
        sys.exit(f"✗ command failed: {' '.join(e.cmd)}")
