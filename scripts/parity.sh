#!/usr/bin/env bash
# Compare the local database with Frank's live catalog export.
# Read-only against the local stack. Never links to or queries the live project.
#
#   scripts/parity.sh
#       Fingerprint the local stack into plans/parity/local.csv and compare it
#       with plans/parity/live.csv.
#
#   scripts/parity.sh --self-test
#       Clone the local database, change one function body, and require the
#       report to show that change and nothing else. Used by CI.
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
sql_file="$root/supabase/manual/parity_fingerprint.sql"
local_csv="$root/plans/parity/local.csv"
live_csv="$root/plans/parity/live.csv"
project_id=$(sed -n 's/^project_id = "\([^"]*\)".*/\1/p' "$root/supabase/config.toml" | head -n 1)
container="supabase_db_${project_id}"
mutant_db="parity_b02_mutant"

if [[ ! -f "$sql_file" ]]; then
  echo "Missing $sql_file" >&2
  exit 2
fi

require_container() {
  if ! docker inspect "$container" >/dev/null 2>&1; then
    echo "Local database container ${container} is not running. From the repo root: supabase start" >&2
    exit 2
  fi
}

# Stream the fingerprint CSV for one database inside the local Supabase container.
fingerprint_db() {
  local dbname=$1
  local outfile=$2
  mkdir -p "$(dirname "$outfile")"
  docker exec -i "$container" \
    psql -U supabase_admin -d "$dbname" -v ON_ERROR_STOP=1 -q --csv -f - \
    <"$sql_file" >"$outfile"
}

compare_csv() {
  local live_path=$1
  local local_path=$2
  python3 - "$live_path" "$local_path" <<'PY'
import csv
import sys

live_path, local_path = sys.argv[1], sys.argv[2]
columns = [
    "kind",
    "schema_name",
    "table_name",
    "object_name",
    "identity",
    "detail",
    "fingerprint",
]


def load(path):
    with open(path, newline="") as handle:
        reader = csv.DictReader(handle)
        if reader.fieldnames is None:
            sys.exit(f"{path} has no header row")
        header = [name.strip() for name in reader.fieldnames]
        if header != columns:
            sys.exit(f"{path} header is {header}, expected {columns}")
        rows = {}
        for row in reader:
            key = tuple(row[name] for name in columns[:5])
            if key in rows:
                sys.exit(f"{path} has two rows for {key}")
            rows[key] = row
        return rows


def label(row):
    kind = row["kind"]
    schema = row["schema_name"]
    table = row["table_name"]
    name = row["object_name"]
    identity = row["identity"]
    if kind == "function":
        return f"function {schema}.{name}({identity})"
    if kind == "column":
        return f"column {schema}.{table}.{name}"
    if kind == "policy":
        return f"policy {schema}.{table}.{name}"
    if kind == "index":
        return f"index {schema}.{table}.{name}"
    if kind == "trigger":
        return f"trigger {schema}.{table}.{name}"
    if kind == "rls":
        return f"rls {schema}.{table}"
    return f"{kind} {schema}.{table}.{name}"


live = load(live_path)
local = load(local_path)
if len(live) in (100, 500, 1000) and len(local) > len(live):
    print(
        f"warning: live.csv has {len(live)} rows and local.csv has {len(local)}. "
        "The SQL Editor may have truncated the download. Use Download CSV for the full result.",
        file=sys.stderr,
    )

added = [local[key] for key in sorted(local) if key not in live]
missing = [live[key] for key in sorted(live) if key not in local]
changed = [
    (live[key], local[key])
    for key in sorted(local)
    if key in live and live[key]["fingerprint"] != local[key]["fingerprint"]
]

print(f"added: {len(added)}")
print(f"missing: {len(missing)}")
print(f"changed: {len(changed)}")
for row in added:
    print(f"added {label(row)}")
for row in missing:
    print(f"missing {label(row)}")
for live_row, local_row in changed:
    print(f"changed {label(local_row)}")
    print(f"  live  {live_row['fingerprint']}")
    print(f"  local {local_row['fingerprint']}")

if added or missing or changed:
    sys.exit(1)
PY
}

unlock_postgres() {
  docker exec -i "$container" \
    psql -U supabase_admin -d template1 -v ON_ERROR_STOP=1 -q \
    -c "alter database postgres with allow_connections true;" >/dev/null
}

drop_mutant() {
  docker exec -i "$container" \
    psql -U supabase_admin -d template1 -v ON_ERROR_STOP=1 -q \
    -c "drop database if exists ${mutant_db} with (force);" >/dev/null
}

self_test() {
  require_container
  parity_work=$(mktemp -d "${TMPDIR:-/tmp}/parity-b02.XXXXXX")
  local live_fp="$parity_work/live.csv"
  local local_fp="$parity_work/local.csv"
  local again_fp="$parity_work/again.csv"

  cleanup() {
    unlock_postgres || true
    drop_mutant || true
    if [[ -n "${parity_work:-}" && -d "$parity_work" ]]; then
      rm -rf "$parity_work"
    fi
  }
  trap cleanup EXIT

  # Refuse new sessions, then copy the database. Re-open it in the same session.
  docker exec -i "$container" \
    psql -U supabase_admin -d template1 -v ON_ERROR_STOP=1 -q <<SQL >/dev/null
set client_min_messages to warning;
alter database postgres with allow_connections false;
select pg_terminate_backend(pid)
from pg_stat_activity
where datname = 'postgres' and pid <> pg_backend_pid();
drop database if exists ${mutant_db} with (force);
create database ${mutant_db} template postgres;
alter database postgres with allow_connections true;
SQL

  fingerprint_db postgres "$live_fp"
  fingerprint_db "$mutant_db" "$local_fp"
  echo "Self-test clone check (expect no differences):"
  if ! compare_csv "$live_fp" "$local_fp"; then
    echo "The cloned database did not match the local database before the probe change." >&2
    exit 1
  fi

  # One hand-made change on the clone only: a comment in an existing function body.
  docker exec -i "$container" \
    psql -U supabase_admin -d "$mutant_db" -v ON_ERROR_STOP=1 -q <<'SQL'
create or replace function private.touch_updated_at()
returns trigger
language plpgsql
set search_path to ''
as $function$
begin
  -- b02 parity probe
  new.updated_at := now();
  return new;
end;
$function$;
SQL

  fingerprint_db "$mutant_db" "$local_fp"
  fingerprint_db postgres "$again_fp"
  if ! cmp -s "$live_fp" "$again_fp"; then
    echo "The self-test wrote to the original local database." >&2
    exit 1
  fi

  echo "Self-test probe (expect exactly private.touch_updated_at):"
  set +e
  report=$(compare_csv "$live_fp" "$local_fp")
  status=$?
  set -e
  printf '%s\n' "$report"
  if [[ "$status" -ne 1 ]]; then
    echo "Expected compare to exit 1 after the probe change, got ${status}." >&2
    exit 1
  fi
  if ! printf '%s\n' "$report" | grep -qx 'added: 0'; then
    echo "Expected no added objects." >&2
    exit 1
  fi
  if ! printf '%s\n' "$report" | grep -qx 'missing: 0'; then
    echo "Expected no missing objects." >&2
    exit 1
  fi
  if ! printf '%s\n' "$report" | grep -qx 'changed: 1'; then
    echo "Expected exactly one changed object." >&2
    exit 1
  fi
  changed_count=$(printf '%s\n' "$report" | grep -c '^changed ' || true)
  if [[ "$changed_count" -ne 1 ]] || ! printf '%s\n' "$report" | grep -qx 'changed function private.touch_updated_at()'; then
    echo "Expected the only change to be function private.touch_updated_at()." >&2
    exit 1
  fi
  echo "Parity self-test passed."
}

if [[ "${1:-}" == "--self-test" ]]; then
  self_test
  exit 0
fi

if [[ $# -gt 0 ]]; then
  echo "Usage: scripts/parity.sh [--self-test]" >&2
  exit 2
fi

require_container
fingerprint_db postgres "$local_csv"
echo "Wrote ${local_csv}"

if [[ ! -f "$live_csv" ]]; then
  cat <<EOF
plans/parity/live.csv is missing.
Frank: open the license-logger project in the Supabase dashboard, SQL Editor,
paste supabase/manual/parity_fingerprint.sql, run it, and choose Download CSV.
Save that file as plans/parity/live.csv. The query only reads the catalog.
Then run scripts/parity.sh again.
EOF
  exit 2
fi

compare_csv "$live_csv" "$local_csv"
