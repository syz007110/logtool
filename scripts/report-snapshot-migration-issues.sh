#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
COMPOSE=(docker compose -f "$ROOT_DIR/docker-compose.snapshot.yml")
"${COMPOSE[@]}" exec -T mysql mysql -uroot -psnapshot-only -D logtool -e '
  SELECT issue_code, COUNT(*) AS count
    FROM device_key_migration_issues
   GROUP BY issue_code
   ORDER BY issue_code;
  SELECT issue_code, record_a_id, record_b_id, owner_a_id, owner_b_id,
         valid_from_a, valid_to_a, valid_from_b, valid_to_b, details
    FROM device_key_migration_issues
   ORDER BY id;
'
