const assert = require('node:assert/strict');
const test = require('node:test');

const { createAuditService, AuditValidationError } = require('./auditService');

function createServiceHarness() {
  const rows = [];
  const auditLog = {
    async create(row, options) {
      rows.push({ row, options });
      return row;
    }
  };

  const service = createAuditService({
    auditLog,
    generateEventId: () => '01K8ABCDEF1234567890ABCDEFG',
    now: () => new Date('2026-10-31T08:30:00.000Z')
  });

  return { service, rows };
}

test('records a role reassignment with request and actor context', async () => {
  const { service, rows } = createServiceHarness();

  await service.record({
    actor: { type: 'USER', userId: 7, username: 'admin' },
    request: { requestId: 'req_01K8', ip: '203.0.113.10', userAgent: 'LogtoolTest/1.0' }
  }, {
    eventCode: 'RBAC.USER_ROLE_REASSIGNED',
    outcome: 'SUCCESS',
    reasonCode: null,
    target: { type: 'USER', id: '101' },
    details: {
      before: { roleCodes: ['user'] },
      after: { roleCodes: ['reviewer'] }
    }
  });

  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].row, {
    event_id: '01K8ABCDEF1234567890ABCDEFG',
    schema_version: 1,
    occurred_at: new Date('2026-10-31T08:30:00.000Z'),
    event_code: 'RBAC.USER_ROLE_REASSIGNED',
    category: 'rbac',
    outcome: 'SUCCESS',
    reason_code: null,
    actor_type: 'USER',
    actor_user_id: 7,
    actor_username: 'admin',
    target_type: 'USER',
    target_id: '101',
    request_id: 'req_01K8',
    ip: '203.0.113.10',
    user_agent: 'LogtoolTest/1.0',
    details: {
      before: { roleCodes: ['user'] },
      after: { roleCodes: ['reviewer'] }
    }
  });
});

test('rejects non-sensitive event details outside the event whitelist', async () => {
  const { service, rows } = createServiceHarness();

  await assert.rejects(
    service.record(null, {
      eventCode: 'RBAC.USER_ROLE_REASSIGNED',
      outcome: 'SUCCESS',
      reasonCode: null,
      target: { type: 'USER', id: '101' },
      details: {
        before: { roleCodes: ['user'] },
        after: { roleCodes: ['reviewer'] },
        unexpected: 'must-not-be-stored'
      }
    }),
    AuditValidationError
  );

  assert.equal(rows.length, 0);
});

test('device creation requires a device target on success and forbids one for a rejected series', async () => {
  const { service, rows } = createServiceHarness();
  const details = { seriesId: 1, deviceModelId: 2 };
  const denied = { eventCode: 'DEVICE.CREATED', outcome: 'DENIED', reasonCode: 'DEVICE_MODEL_SERIES_MISMATCH', details };
  await assert.rejects(service.record(null, { ...denied, target: { type: 'DEVICE', id: 10 } }), AuditValidationError);
  await assert.rejects(service.record(null, { ...denied, details: { ...details, number: '7' } }), AuditValidationError);
  await assert.rejects(service.record(null, { ...denied, reasonCode: 'OTHER' }), AuditValidationError);
  await assert.rejects(service.record(null, {
    eventCode: 'DEVICE.CREATED', outcome: 'SUCCESS', details: { ...details, hospitalId: null, hasSuffix: false }
  }), AuditValidationError);
  assert.equal(rows.length, 0);
});

test('records denied device deletion and key interval conflicts with reason details', async () => {
  const { service, rows } = createServiceHarness();

  await service.record(null, {
    eventCode: 'DEVICE.DELETED',
    outcome: 'DENIED',
    reasonCode: 'DEVICE_IN_USE',
    target: { type: 'DEVICE', id: '10' },
    details: { mysql: { logs: 2 }, postgres: { surgeries: 1, surgeryAnalysisTaskMeta: 0 } }
  });
  await service.record(null, {
    eventCode: 'DEVICE_KEY.CREATED',
    outcome: 'DENIED',
    reasonCode: 'DEVICE_KEY_INTERVAL_OVERLAP',
    target: null,
    details: { internalDeviceId: 10, conflictScope: 'otherDevice' }
  });

  assert.equal(rows.length, 2);
  assert.equal(rows[0].row.outcome, 'DENIED');
  assert.equal(rows[0].row.reason_code, 'DEVICE_IN_USE');
  assert.equal(rows[1].row.reason_code, 'DEVICE_KEY_INTERVAL_OVERLAP');
});

test('removes sensitive detail fields before validating and persisting', async () => {
  const rows = [];
  const warnings = [];
  const service = createAuditService({
    auditLog: { create: async (row) => { rows.push(row); return row; } },
    generateEventId: () => '01K8ABCDEF1234567890ABCDEFG',
    now: () => new Date('2026-10-31T08:30:00.000Z'),
    logger: { warn: (...args) => warnings.push(args) }
  });

  await service.record(null, {
    eventCode: 'RBAC.USER_ROLE_REASSIGNED',
    outcome: 'SUCCESS',
    reasonCode: null,
    target: { type: 'USER', id: '101' },
    details: {
      before: { roleCodes: ['user'] },
      after: { roleCodes: ['reviewer'] },
      password: 'must-not-be-stored'
    }
  });

  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].details, {
    before: { roleCodes: ['user'] },
    after: { roleCodes: ['reviewer'] }
  });
  assert.equal(warnings.length, 1);
});

test('redacts camelCase and separated secret keys from nested details before persistence', async () => {
  const rows = [];
  const warnings = [];
  const service = createAuditService({
    auditLog: { create: async (row) => { rows.push(row); return row; } },
    logger: { warn: (...args) => warnings.push(args) }
  });

  await service.record(null, {
    eventCode: 'RBAC.ROLE_PERMISSIONS_UPDATED',
    outcome: 'SUCCESS',
    target: { type: 'ROLE', id: '12' },
    details: {
      before: { permissionCodes: ['role:read'], accessToken: 'secret-canary-1' },
      after: {
        permissionCodes: [],
        refresh_token: 'secret-canary-2',
        'client-secret': 'secret-canary-3'
      }
    }
  });

  assert.deepEqual(rows[0].details, {
    before: { permissionCodes: ['role:read'] },
    after: { permissionCodes: [] }
  });
  assert.deepEqual(warnings[0][1].paths, [
    'details.before.accessToken',
    'details.after.refresh_token',
    'details.after.client-secret'
  ]);
  assert.doesNotMatch(JSON.stringify(rows), /secret-canary/);
  assert.doesNotMatch(JSON.stringify(warnings), /secret-canary/);
});

test('rejects unexpected or missing nested role-permission audit fields', async () => {
  const { service, rows } = createServiceHarness();
  const base = {
    eventCode: 'RBAC.ROLE_PERMISSIONS_UPDATED',
    outcome: 'SUCCESS',
    target: { type: 'ROLE', id: '12' }
  };

  await assert.rejects(service.record(null, {
    ...base,
    details: { before: { permissionCodes: [], profile: { note: 'unexpected' } }, after: { permissionCodes: [] } }
  }), AuditValidationError);
  await assert.rejects(service.record(null, {
    ...base,
    details: { before: {}, after: { permissionCodes: [] } }
  }), AuditValidationError);
  assert.equal(rows.length, 0);
});

test('requires the protected-super-admin reason code for a denied event', async () => {
  const { service, rows } = createServiceHarness();

  await assert.rejects(
    service.record(null, {
      eventCode: 'RBAC.LAST_SUPER_ADMIN_PROTECTED',
      outcome: 'DENIED',
      reasonCode: 'RBAC.UNRELATED_REASON',
      target: { type: 'USER', id: '1' },
      details: {
        context: {
          attemptedAction: 'USER_DEACTIVATE',
          remainingActiveSuperAdminCount: 1
        }
      }
    }),
    AuditValidationError
  );

  assert.equal(rows.length, 0);
});

test('records an audit export with an exact success details schema and no target', async () => {
  const { service, rows } = createServiceHarness();

  await service.record({
    actor: { type: 'USER', userId: 7, username: 'admin' },
    request: { requestId: 'req_export', ip: null, userAgent: null }
  }, {
    eventCode: 'AUDIT.LOGS_EXPORTED',
    outcome: 'SUCCESS',
    reasonCode: null,
    target: null,
    details: {
      filters: {
        from: '2026-10-31T00:00:00.000Z',
        to: '2026-11-01T00:00:00.000Z',
        eventCode: null,
        actorUserId: null,
        actorUsername: null
      },
      format: 'csv',
      exportedRowCount: 42
    }
  });

  assert.equal(rows.length, 1);
  assert.equal(rows[0].row.event_code, 'AUDIT.LOGS_EXPORTED');
  assert.equal(rows[0].row.category, 'audit');
  assert.equal(rows[0].row.target_type, null);
  assert.equal(rows[0].row.target_id, null);
  assert.equal(rows[0].row.details.exportedRowCount, 42);
});

test('rejects audit export details outside the event schema and non-null targets', async () => {
  const { service, rows } = createServiceHarness();
  const details = {
    filters: {
      from: null,
      to: null,
      eventCode: null,
      actorUserId: null,
      actorUsername: null
    },
    format: 'csv',
    exportedRowCount: 1
  };

  await assert.rejects(
    service.record(null, {
      eventCode: 'AUDIT.LOGS_EXPORTED',
      outcome: 'SUCCESS',
      reasonCode: null,
      target: { type: 'AUDIT_LOG', id: 'fake' },
      details
    }),
    AuditValidationError
  );

  await assert.rejects(
    service.record(null, {
      eventCode: 'AUDIT.LOGS_EXPORTED',
      outcome: 'SUCCESS',
      reasonCode: null,
      target: null,
      details: { ...details, unexpected: true }
    }),
    AuditValidationError
  );

  assert.equal(rows.length, 0);
});

test('requires null exportedRowCount for failed audit exports', async () => {
  const { service, rows } = createServiceHarness();
  const filters = {
    from: null,
    to: null,
    eventCode: null,
    actorUserId: null,
    actorUsername: null
  };

  await assert.rejects(
    service.record(null, {
      eventCode: 'AUDIT.LOGS_EXPORTED',
      outcome: 'FAILURE',
      reasonCode: 'AUDIT.EXPORT_LIMIT_EXCEEDED',
      target: null,
      details: { filters, format: 'csv', exportedRowCount: 0 }
    }),
    AuditValidationError
  );

  await service.record(null, {
    eventCode: 'AUDIT.LOGS_EXPORTED',
    outcome: 'FAILURE',
    reasonCode: 'AUDIT.EXPORT_LIMIT_EXCEEDED',
    target: null,
    details: { filters, format: 'csv', exportedRowCount: null }
  });

  assert.equal(rows.length, 1);
  assert.equal(rows[0].row.reason_code, 'AUDIT.EXPORT_LIMIT_EXCEEDED');
});
