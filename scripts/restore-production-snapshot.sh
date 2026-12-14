#!/usr/bin/env bash
set -euo pipefail

# Restores only the checked-in local snapshot into the dedicated
# logtool-snapshot Compose project. It never connects to production.
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
COMPOSE=(docker compose --project-name logtool-snapshot -f "$ROOT_DIR/docker-compose.snapshot.yml")
SNAPSHOT_DIR="$ROOT_DIR/infrastructure/database/productionData"
MYSQL_DUMP="$SNAPSHOT_DIR/mysql-logtool.sql.gz"
POSTGRES_DUMP="$SNAPSHOT_DIR/postgres-logtool.dump"

if [[ "${LOGTOOL_SNAPSHOT_CONFIRM:-}" != "1" ]]; then
  echo "Refusing to restore without LOGTOOL_SNAPSHOT_CONFIRM=1" >&2
  exit 2
fi
[[ -f "$MYSQL_DUMP" && -f "$POSTGRES_DUMP" ]] || { echo "Production snapshot files are missing" >&2; exit 2; }

"${COMPOSE[@]}" up -d
for _ in {1..60}; do
  if "${COMPOSE[@]}" exec -T mysql mysqladmin ping -h 127.0.0.1 -uroot -psnapshot-only >/dev/null 2>&1 \
    && "${COMPOSE[@]}" exec -T postgres pg_isready -U postgres -d logtool >/dev/null 2>&1; then
    break
  fi
  sleep 2
done
"${COMPOSE[@]}" exec -T mysql mysqladmin ping -h 127.0.0.1 -uroot -psnapshot-only >/dev/null
"${COMPOSE[@]}" exec -T postgres pg_isready -U postgres -d logtool >/dev/null

echo "Restoring MySQL snapshot into the dedicated local container..."
"${COMPOSE[@]}" exec -T mysql mysql -uroot -psnapshot-only -e 'DROP DATABASE IF EXISTS logtool; CREATE DATABASE logtool CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;'
gunzip -c "$MYSQL_DUMP" | "${COMPOSE[@]}" exec -T mysql mysql -uroot -psnapshot-only logtool

echo "Restoring PostgreSQL snapshot into the dedicated local container..."
"${COMPOSE[@]}" exec -T postgres psql -U postgres -d postgres -v ON_ERROR_STOP=1 -c 'DROP DATABASE IF EXISTS logtool WITH (FORCE);'
"${COMPOSE[@]}" exec -T postgres psql -U postgres -d postgres -v ON_ERROR_STOP=1 -c 'CREATE DATABASE logtool;'
"${COMPOSE[@]}" exec -T postgres pg_restore -U postgres -d logtool --no-owner --no-privileges --exit-on-error < "$POSTGRES_DUMP"

echo "Running versioned MySQL and PostgreSQL migrations and cross-database backfills..."
(
  cd "$ROOT_DIR/backend"
  NODE_ENV=development DB_HOST=127.0.0.1 DB_PORT=13306 DB_NAME=logtool DB_USER=root DB_PASSWORD=snapshot-only \
  POSTGRES_HOST=127.0.0.1 POSTGRES_PORT=15432 POSTGRES_DB=logtool POSTGRES_USER=postgres POSTGRES_PASSWORD=snapshot-only \
  npm run db:migrate
)

echo "Snapshot restore and migration completed. MySQL: 127.0.0.1:13306; PostgreSQL: 127.0.0.1:15432"
