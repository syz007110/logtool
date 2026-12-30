#!/usr/bin/env bash

set -Eeuo pipefail

# Export the production MySQL and PostgreSQL databases from the running
# LogTool containers. The output is compatible with restore-production-snapshot.sh.
# This script never changes database contents and never writes database passwords
# to the snapshot files.

OUTPUT_ROOT="${LOGTOOL_SNAPSHOT_OUTPUT_DIR:-/root/logtool-snapshots}"
MYSQL_CONTAINER="${LOGTOOL_MYSQL_CONTAINER:-logtool-mysql-1}"
POSTGRES_CONTAINER="${LOGTOOL_POSTGRES_CONTAINER:-logtool-postgres-1}"
DATABASE_NAME="${LOGTOOL_DATABASE_NAME:-logtool}"

die() {
  echo "ERROR: $*" >&2
  exit 1
}

command -v docker >/dev/null 2>&1 || die "docker is required"
docker info >/dev/null 2>&1 || die "Docker is not available to the current user"

container_is_running() {
  [[ "$(docker inspect -f '{{.State.Running}}' "$1" 2>/dev/null || true)" == "true" ]]
}

container_is_running "$MYSQL_CONTAINER" || die "MySQL container is not running: $MYSQL_CONTAINER"
container_is_running "$POSTGRES_CONTAINER" || die "PostgreSQL container is not running: $POSTGRES_CONTAINER"

timestamp="$(date '+%Y%m%d-%H%M%S')"
snapshot_dir="$OUTPUT_ROOT/logtool-production-snapshot-$timestamp"
archive_path="$OUTPUT_ROOT/logtool-production-snapshot-$timestamp.tar.gz"
mkdir -p "$snapshot_dir"

cleanup_on_error() {
  local status=$?
  if (( status != 0 )); then
    echo "Snapshot export failed. Partial files remain at: $snapshot_dir" >&2
  fi
  exit "$status"
}
trap cleanup_on_error EXIT

echo "Exporting MySQL from $MYSQL_CONTAINER..."
docker exec -i "$MYSQL_CONTAINER" sh -c '
  test -n "${MYSQL_ROOT_PASSWORD:-}" || {
    echo "MYSQL_ROOT_PASSWORD is not available inside the MySQL container" >&2
    exit 2
  }
  exec mysqldump -uroot -p"$MYSQL_ROOT_PASSWORD" \
    --single-transaction \
    --routines \
    --events \
    --triggers \
    --no-tablespaces \
    "$1"
' sh "$DATABASE_NAME" | gzip -c > "$snapshot_dir/mysql-logtool.sql.gz"

echo "Exporting MySQL schema..."
docker exec -i "$MYSQL_CONTAINER" sh -c '
  test -n "${MYSQL_ROOT_PASSWORD:-}" || {
    echo "MYSQL_ROOT_PASSWORD is not available inside the MySQL container" >&2
    exit 2
  }
  exec mysqldump -uroot -p"$MYSQL_ROOT_PASSWORD" \
    --no-data \
    --routines \
    --events \
    --triggers \
    --no-tablespaces \
    "$1"
' sh "$DATABASE_NAME" | gzip -c > "$snapshot_dir/mysql-schema.sql.gz"

echo "Exporting PostgreSQL from $POSTGRES_CONTAINER..."
docker exec -i "$POSTGRES_CONTAINER" sh -c '
  test -n "${POSTGRES_PASSWORD:-}" || {
    echo "POSTGRES_PASSWORD is not available inside the PostgreSQL container" >&2
    exit 2
  }
  exec env PGPASSWORD="$POSTGRES_PASSWORD" pg_dump \
    -U "${POSTGRES_USER:-postgres}" \
    -d "$1" \
    --format=custom \
    --no-owner \
    --no-privileges
' sh "$DATABASE_NAME" > "$snapshot_dir/postgres-logtool.dump"

echo "Exporting PostgreSQL schema..."
docker exec -i "$POSTGRES_CONTAINER" sh -c '
  test -n "${POSTGRES_PASSWORD:-}" || {
    echo "POSTGRES_PASSWORD is not available inside the PostgreSQL container" >&2
    exit 2
  }
  exec env PGPASSWORD="$POSTGRES_PASSWORD" pg_dump \
    -U "${POSTGRES_USER:-postgres}" \
    -d "$1" \
    --schema-only \
    --no-owner \
    --no-privileges
' sh "$DATABASE_NAME" > "$snapshot_dir/postgres-schema.sql"

gzip -t "$snapshot_dir/mysql-logtool.sql.gz" "$snapshot_dir/mysql-schema.sql.gz"
[[ -s "$snapshot_dir/postgres-logtool.dump" ]] || die "PostgreSQL dump is empty"
[[ -s "$snapshot_dir/postgres-schema.sql" ]] || die "PostgreSQL schema dump is empty"

cat > "$snapshot_dir/database-environment.txt" <<EOF
source=production-container
database=$DATABASE_NAME
mysql_container=$MYSQL_CONTAINER
postgres_container=$POSTGRES_CONTAINER
generated_at=$(date --iso-8601=seconds)
EOF

(cd "$snapshot_dir" && sha256sum * > SHA256SUMS)
tar -C "$OUTPUT_ROOT" -czf "$archive_path" "$(basename "$snapshot_dir")"

echo "Snapshot directory: $snapshot_dir"
echo "Snapshot archive:   $archive_path"
echo "Archive checksum:"
sha256sum "$archive_path"

trap - EXIT
