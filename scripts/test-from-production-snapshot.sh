#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SNAPSHOT=(docker compose --project-name logtool-snapshot -f "$ROOT_DIR/docker-compose.snapshot.yml")
mysql_test=""
postgres_test=""

cleanup() {
  if [[ -n "$mysql_test" ]]; then docker stop "$mysql_test" >/dev/null; fi
  if [[ -n "$postgres_test" ]]; then docker stop "$postgres_test" >/dev/null; fi
}
trap cleanup EXIT

# The HTTP tests require their own named test databases and can delete fixtures.
# Copy the migrated data to disposable containers with loopback-only ports.
run_tests() {
  mysql_test="$(docker run --rm -d --tmpfs /var/lib/mysql --publish 127.0.0.1::3306 \
    --env MYSQL_DATABASE=logtool_test --env MYSQL_ROOT_PASSWORD=test-only mysql:8.0)"
  postgres_test="$(docker run --rm -d --tmpfs /var/lib/postgresql/data --publish 127.0.0.1::5432 \
    --env POSTGRES_DB=surgery_analytics_test --env POSTGRES_PASSWORD=test-only postgres:17)"
  for _ in {1..60}; do
    if docker exec "$mysql_test" mysqladmin ping -h 127.0.0.1 -uroot -ptest-only >/dev/null 2>&1 \
      && docker exec "$postgres_test" pg_isready -h 127.0.0.1 -U postgres -d surgery_analytics_test >/dev/null 2>&1; then
      break
    fi
    sleep 1
  done
  "${SNAPSHOT[@]}" exec -T mysql mysqldump -uroot -psnapshot-only --no-tablespaces --single-transaction logtool \
    | docker exec -i "$mysql_test" mysql -uroot -ptest-only logtool_test
  "${SNAPSHOT[@]}" exec -T postgres pg_dump -U postgres -d logtool --format=custom --no-owner --no-privileges \
    | docker exec -i "$postgres_test" pg_restore -U postgres -d surgery_analytics_test --no-owner --no-privileges --exit-on-error

  (
    cd "$ROOT_DIR/backend"
    export NODE_ENV=test DB_HOST=127.0.0.1 DB_PORT="$(docker port "$mysql_test" 3306/tcp | cut -d: -f2)"
    export DB_NAME=logtool_test DB_USER=root DB_PASSWORD=test-only JWT_SECRET=logtool-snapshot-tests-only
    export POSTGRES_HOST=127.0.0.1 POSTGRES_PORT="$(docker port "$postgres_test" 5432/tcp | cut -d: -f2)"
    export POSTGRES_TEST_DB=surgery_analytics_test POSTGRES_USER=postgres POSTGRES_PASSWORD=test-only
    export REDIS_HOST=127.0.0.1 REDIS_PORT=1 REDIS_URL=redis://127.0.0.1:1 REDIS_PASSWORD=''
    export DEVICE_REFERENCE_POSTGRES_INTEGRATION=true DEVICE_KEY_WORKER_INTEGRATION=false
    npm test
    node --require ./src/testing/loadTestEnvironment.js --test --test-concurrency=1 --test-force-exit \
      test/integration/auth-http.test.js test/integration/audit-http.test.js test/integration/admin-credential-recovery.test.js
    node --require ./src/testing/loadTestEnvironment.js --test --test-force-exit \
      --test-name-pattern='surgery task HTTP listing|queue metadata keeps the source|only the internal owner of MySQL|PostgreSQL references block deletion|series and geography|hospital suggestions|concurrent hospital submissions|hospital binding' \
      test/integration/device-create-http.test.js
  )

  cleanup
  mysql_test=""
  postgres_test=""
}

LOGTOOL_SNAPSHOT_CONFIRM=1 bash "$ROOT_DIR/scripts/restore-production-snapshot.sh"
run_tests
bash "$ROOT_DIR/scripts/reset-to-production-snapshot.sh"
run_tests
