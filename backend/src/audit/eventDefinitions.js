const Ajv = require('ajv');
const addFormats = require('ajv-formats');
const { AuditValidationError } = require('./validation');

const OUTCOMES = new Set(['SUCCESS', 'DENIED', 'FAILURE']);
const ACTOR_TYPES = new Set(['USER', 'ANONYMOUS', 'SYSTEM']);
const TARGET_TYPES = new Set(['USER', 'ROLE', 'PERMISSION', 'CONFIG', 'AUDIT_LOG', 'REPORT', 'DATA_RECORD', 'DEVICE', 'DEVICE_MODEL', 'HOSPITAL', 'DEVICE_KEY']);
const TARGET_POLICIES = Object.freeze({
  REQUIRED: 'REQUIRED',
  OPTIONAL: 'OPTIONAL',
  NONE: 'NONE'
});

const ajv = new Ajv({ allErrors: true, strict: true });
addFormats(ajv);

const NON_EMPTY_STRING = Object.freeze({ type: 'string', minLength: 1, maxLength: 100, pattern: '\\S' });
const ROLE_CODES_SCHEMA = Object.freeze({
  type: 'array',
  minItems: 1,
  items: { type: 'string', minLength: 1, maxLength: 50, pattern: '\\S' }
});
const PERMISSION_CODES_SCHEMA = Object.freeze({
  type: 'array',
  uniqueItems: true,
  items: { type: 'string', minLength: 1, maxLength: 100, pattern: '\\S' }
});
const PERMISSION_CHANGE_SNAPSHOT_SCHEMA = Object.freeze({
  type: 'object',
  additionalProperties: false,
  required: ['permissionCodes'],
  properties: { permissionCodes: PERMISSION_CODES_SCHEMA }
});

const EXPORT_FILTERS_SCHEMA = Object.freeze({
  type: 'object',
  additionalProperties: false,
  required: ['from', 'to', 'eventCode', 'actorUserId', 'actorUsername'],
  properties: {
    from: { type: ['string', 'null'], format: 'date-time' },
    to: { type: ['string', 'null'], format: 'date-time' },
    eventCode: { type: ['string', 'null'], minLength: 1, maxLength: 100 },
    actorUserId: { type: ['string', 'null'], pattern: '^[1-9][0-9]*$' },
    actorUsername: { type: ['string', 'null'], minLength: 1, maxLength: 100 }
  }
});

function createExportDetailsSchema(exportedRowCount) {
  return {
    type: 'object',
    additionalProperties: false,
    required: ['filters', 'format', 'exportedRowCount'],
    properties: {
      filters: EXPORT_FILTERS_SCHEMA,
      format: { const: 'csv' },
      exportedRowCount
    }
  };
}

function formatSchemaErrors(errors = []) {
  return errors
    .map((error) => `${error.instancePath || 'details'} ${error.message || 'is invalid'}`)
    .join('; ');
}

function createEventDefinition({ category, summary, targetPolicy, allowedTargetTypes = [], outcomes }) {
  if (!Object.values(TARGET_POLICIES).includes(targetPolicy)) {
    throw new Error(`Unsupported audit target policy: ${targetPolicy}`);
  }

  const compiledOutcomes = Object.fromEntries(
    Object.entries(outcomes).map(([outcome, outcomeDefinition]) => {
      if (!OUTCOMES.has(outcome)) {
        throw new Error(`Unsupported audit outcome in definition: ${outcome}`);
      }

      const outcomeTargetPolicy = outcomeDefinition.targetPolicy ?? targetPolicy;
      if (!Object.values(TARGET_POLICIES).includes(outcomeTargetPolicy)) {
        throw new Error(`Unsupported audit target policy: ${outcomeTargetPolicy}`);
      }
      const validate = ajv.compile(outcomeDefinition.detailsSchema);
      return [outcome, Object.freeze({
        targetPolicy: outcomeTargetPolicy,
        reasonCodes: new Set(outcomeDefinition.reasonCodes),
        validate
      })];
    })
  );

  return Object.freeze({
    category,
    summary,
    targetPolicy,
    allowedTargetTypes: new Set(allowedTargetTypes),
    outcomes: Object.freeze(compiledOutcomes),
    validateDetails(details, outcome) {
      const outcomeDefinition = compiledOutcomes[outcome];
      if (!outcomeDefinition?.validate(details)) {
        throw new AuditValidationError(`details does not match the ${outcome} schema: ${formatSchemaErrors(outcomeDefinition?.validate.errors)}`);
      }
      return details;
    }
  });
}

function deviceKeyChange(summary) {
  return createEventDefinition({
    category: 'device', summary, targetPolicy: TARGET_POLICIES.REQUIRED, allowedTargetTypes: ['DEVICE_KEY'],
    outcomes: {
      SUCCESS: { reasonCodes: [null], detailsSchema: {
        type: 'object', additionalProperties: false, required: ['internalDeviceId', 'validFrom', 'validTo', 'descriptionChanged'],
        properties: {
          internalDeviceId: { type: 'integer', minimum: 1 }, validFrom: { type: 'string', format: 'date-time' },
          validTo: { type: ['string', 'null'], format: 'date-time' }, descriptionChanged: { type: 'boolean' }
        }
      } },
      DENIED: { targetPolicy: TARGET_POLICIES.NONE, reasonCodes: ['DEVICE_KEY_INTERVAL_OVERLAP'], detailsSchema: {
        type: 'object', additionalProperties: false, required: ['internalDeviceId', 'conflictScope'],
        properties: {
          internalDeviceId: { type: 'integer', minimum: 1 },
          conflictScope: { enum: ['sameDevice', 'otherDevice'] }
        }
      } }
    }
  });
}

function lookupDetails(matched) {
  return { type: 'object', additionalProperties: false, required: ['matched', 'atProvided'],
    properties: { matched: { const: matched }, atProvided: { type: 'boolean' } } };
}

const AUDIT_EVENT_DEFINITIONS = Object.freeze({
  'DEVICE_KEY.CREATED': deviceKeyChange('添加设备密钥'),
  'DEVICE_KEY.UPDATED': deviceKeyChange('修改设备密钥'),
  'DEVICE_KEY.DELETED': deviceKeyChange('删除设备密钥'),
  'DEVICE_KEY.LOOKUP': createEventDefinition({
    category: 'device', summary: '按密钥查找设备', targetPolicy: TARGET_POLICIES.REQUIRED, allowedTargetTypes: ['DEVICE'],
    outcomes: {
      SUCCESS: { reasonCodes: [null], detailsSchema: lookupDetails(true) },
      FAILURE: { targetPolicy: TARGET_POLICIES.NONE, reasonCodes: ['DEVICE_KEY_NOT_FOUND', 'DEVICE_KEY_AMBIGUOUS'], detailsSchema: lookupDetails(false) }
    }
  }),
  'DEVICE.CREATED': createEventDefinition({
    category: 'device', summary: '创建设备', targetPolicy: TARGET_POLICIES.REQUIRED, allowedTargetTypes: ['DEVICE'],
    outcomes: {
      SUCCESS: { reasonCodes: [null], detailsSchema: { type: 'object', additionalProperties: false, required: ['seriesId', 'deviceModelId', 'hospitalId', 'hasSuffix'], properties: { seriesId: { type: 'integer', minimum: 1 }, deviceModelId: { type: 'integer', minimum: 1 }, hospitalId: { type: ['integer', 'null'], minimum: 1 }, hasSuffix: { type: 'boolean' } } } },
      DENIED: {
        targetPolicy: TARGET_POLICIES.NONE,
        reasonCodes: ['DEVICE_MODEL_SERIES_MISMATCH'],
        detailsSchema: {
          type: 'object', additionalProperties: false, required: ['seriesId', 'deviceModelId'],
          properties: { seriesId: { type: 'integer', minimum: 1 }, deviceModelId: { type: 'integer', minimum: 1 } }
        }
      }
    }
  }),
  'DEVICE.HOSPITAL_CHANGED': createEventDefinition({
    category: 'device', summary: '变更设备医院', targetPolicy: TARGET_POLICIES.REQUIRED, allowedTargetTypes: ['DEVICE'],
    outcomes: { SUCCESS: { reasonCodes: [null], detailsSchema: { type: 'object', additionalProperties: false, required: ['oldHospitalId', 'newHospitalId'], properties: { oldHospitalId: { type: ['integer', 'null'], minimum: 1 }, newHospitalId: { type: ['integer', 'null'], minimum: 1 } } } } }
  }),
  'DEVICE.DELETED': createEventDefinition({
    category: 'device', summary: '删除设备', targetPolicy: TARGET_POLICIES.REQUIRED, allowedTargetTypes: ['DEVICE'],
    outcomes: {
      SUCCESS: { reasonCodes: [null], detailsSchema: { type: 'object', additionalProperties: false, required: ['seriesId', 'deviceModelId'], properties: { seriesId: { type: ['integer', 'null'], minimum: 1 }, deviceModelId: { type: ['integer', 'null'], minimum: 1 } } } },
      DENIED: { reasonCodes: ['DEVICE_IN_USE'], detailsSchema: {
        type: 'object', additionalProperties: false, required: ['mysql', 'postgres'],
        properties: {
          mysql: { type: 'object', additionalProperties: { type: 'integer', minimum: 0 } },
          postgres: { type: 'object', additionalProperties: { type: 'integer', minimum: 0 } }
        }
      } }
    }
  }),
  'DEVICE_MODEL.CREATED': createEventDefinition({
    category: 'device', summary: '创建设备型号', targetPolicy: TARGET_POLICIES.REQUIRED, allowedTargetTypes: ['DEVICE_MODEL'],
    outcomes: { SUCCESS: { reasonCodes: [null], detailsSchema: { type: 'object', additionalProperties: false, required: ['seriesId', 'numberDigits'], properties: { seriesId: { type: 'integer', minimum: 1 }, numberDigits: { type: 'integer', minimum: 1, maximum: 9 } } } } }
  }),
  'DEVICE_MODEL.STATUS_CHANGED': createEventDefinition({
    category: 'device', summary: '变更设备型号状态', targetPolicy: TARGET_POLICIES.REQUIRED, allowedTargetTypes: ['DEVICE_MODEL'],
    outcomes: { SUCCESS: { reasonCodes: [null], detailsSchema: { type: 'object', additionalProperties: false, required: ['activeBefore', 'activeAfter'], properties: { activeBefore: { type: 'boolean' }, activeAfter: { type: 'boolean' } } } } }
  }),
  'DEVICE_MODEL.DELETED': createEventDefinition({
    category: 'device', summary: '删除设备型号', targetPolicy: TARGET_POLICIES.REQUIRED, allowedTargetTypes: ['DEVICE_MODEL'],
    outcomes: {
      SUCCESS: { reasonCodes: [null], detailsSchema: { type: 'object', additionalProperties: false, required: ['seriesId'], properties: { seriesId: { type: 'integer', minimum: 1 } } } },
      DENIED: { reasonCodes: ['DEVICE_MODEL_IN_USE'], detailsSchema: { type: 'object', additionalProperties: false, required: ['deviceCount'], properties: { deviceCount: { type: 'integer', minimum: 1 } } } }
    }
  }),
  'HOSPITAL.CREATED': createEventDefinition({
    category: 'device', summary: '创建医院', targetPolicy: TARGET_POLICIES.REQUIRED, allowedTargetTypes: ['HOSPITAL'],
    outcomes: { SUCCESS: { reasonCodes: [null], detailsSchema: { type: 'object', additionalProperties: false, required: ['countryCode', 'regionCode'], properties: { countryCode: { type: 'string', minLength: 2, maxLength: 16 }, regionCode: { type: 'string', minLength: 1, maxLength: 64 } } } } }
  }),
  'HOSPITAL.STATUS_CHANGED': createEventDefinition({
    category: 'device', summary: '变更医院状态', targetPolicy: TARGET_POLICIES.REQUIRED, allowedTargetTypes: ['HOSPITAL'],
    outcomes: { SUCCESS: { reasonCodes: [null], detailsSchema: { type: 'object', additionalProperties: false, required: ['activeBefore', 'activeAfter'], properties: { activeBefore: { type: 'boolean' }, activeAfter: { type: 'boolean' } } } } }
  }),
  'HOSPITAL.RENAMED': createEventDefinition({
    category: 'device', summary: '修改医院名称', targetPolicy: TARGET_POLICIES.REQUIRED, allowedTargetTypes: ['HOSPITAL'],
    outcomes: { SUCCESS: { reasonCodes: [null], detailsSchema: { type: 'object', additionalProperties: false, required: ['nameChanged'], properties: { nameChanged: { const: true } } } } }
  }),
  'HOSPITAL.DELETED': createEventDefinition({
    category: 'device', summary: '删除医院', targetPolicy: TARGET_POLICIES.REQUIRED, allowedTargetTypes: ['HOSPITAL'],
    outcomes: {
      SUCCESS: { reasonCodes: [null], detailsSchema: { type: 'object', additionalProperties: false, required: ['countryCode', 'regionCode'], properties: { countryCode: { type: 'string', minLength: 2, maxLength: 16 }, regionCode: { type: 'string', minLength: 1, maxLength: 64 } } } },
      DENIED: { reasonCodes: ['HOSPITAL_IN_USE'], detailsSchema: { type: 'object', additionalProperties: false, required: ['deviceCount'], properties: { deviceCount: { type: 'integer', minimum: 1 } } } }
    }
  }),
  'AUTH.LOCAL_LOGIN': createEventDefinition({
    category: 'auth', summary: '本地登录', targetPolicy: TARGET_POLICIES.OPTIONAL, allowedTargetTypes: ['USER'],
    outcomes: {
      SUCCESS: { reasonCodes: [null], detailsSchema: { type: 'object', additionalProperties: false, required: ['loginChannel', 'captchaRequired'], properties: { loginChannel: { const: 'local' }, captchaRequired: { type: 'boolean' } } } },
      DENIED: { reasonCodes: ['INVALID_CREDENTIALS', 'CAPTCHA_INVALID', 'LOGIN_LOCKED', 'LOCAL_LOGIN_DISABLED', 'LOCAL_LOGIN_NOT_ALLOWED', 'ACCOUNT_INACTIVE'], detailsSchema: { type: 'object', additionalProperties: false, required: ['loginChannel', 'captchaRequired'], properties: { loginChannel: { const: 'local' }, captchaRequired: { type: 'boolean' } } } }
    }
  }),
  'AUTH.EMERGENCY_LOGIN': createEventDefinition({
    category: 'auth', summary: '应急管理员登录', targetPolicy: TARGET_POLICIES.OPTIONAL, allowedTargetTypes: ['USER'],
    outcomes: {
      SUCCESS: { reasonCodes: [null], detailsSchema: { type: 'object', additionalProperties: false, required: ['loginChannel', 'captchaRequired'], properties: { loginChannel: { const: 'emergency' }, captchaRequired: { type: 'boolean' } } } },
      DENIED: { reasonCodes: ['INVALID_CREDENTIALS', 'CAPTCHA_INVALID', 'LOGIN_LOCKED', 'EMERGENCY_LOGIN_FORBIDDEN', 'ACCOUNT_INACTIVE'], detailsSchema: { type: 'object', additionalProperties: false, required: ['loginChannel', 'captchaRequired'], properties: { loginChannel: { const: 'emergency' }, captchaRequired: { type: 'boolean' } } } }
    }
  }),
  'AUTH.DINGTALK_LOGIN': createEventDefinition({
    category: 'auth', summary: '钉钉登录', targetPolicy: TARGET_POLICIES.OPTIONAL, allowedTargetTypes: ['USER'],
    outcomes: {
      SUCCESS: { reasonCodes: [null], detailsSchema: { type: 'object', additionalProperties: false, required: ['loginChannel', 'accountCreated'], properties: { loginChannel: { const: 'dingtalk' }, accountCreated: { type: 'boolean' } } } },
      DENIED: { reasonCodes: ['DINGTALK_AUTH_FAILED', 'DINGTALK_CORP_FORBIDDEN', 'ACCOUNT_INACTIVE'], detailsSchema: { type: 'object', additionalProperties: false, required: ['loginChannel', 'accountCreated'], properties: { loginChannel: { const: 'dingtalk' }, accountCreated: { type: 'boolean' } } } }
    }
  }),
  'AUTH.LOGOUT': createEventDefinition({
    category: 'auth', summary: '退出登录', targetPolicy: TARGET_POLICIES.REQUIRED, allowedTargetTypes: ['USER'],
    outcomes: { SUCCESS: { reasonCodes: [null], detailsSchema: { type: 'object', additionalProperties: false, required: ['sessionRevoked'], properties: { sessionRevoked: { type: 'boolean' } } } } }
  }),
  'AUTH.INITIAL_PASSWORD_CHANGED': createEventDefinition({
    category: 'auth', summary: '完成初始密码设置', targetPolicy: TARGET_POLICIES.REQUIRED, allowedTargetTypes: ['USER'],
    outcomes: {
      SUCCESS: { reasonCodes: [null], detailsSchema: { type: 'object', additionalProperties: false } },
      DENIED: { reasonCodes: ['PASSWORD_POLICY_VIOLATION'], detailsSchema: { type: 'object', additionalProperties: false } }
    }
  }),
  'AUTH.ADMIN_CREDENTIAL_RECOVERED': createEventDefinition({
    category: 'auth', summary: '运维恢复超级管理员凭据', targetPolicy: TARGET_POLICIES.REQUIRED, allowedTargetTypes: ['USER'],
    outcomes: {
      SUCCESS: { reasonCodes: [null], detailsSchema: { type: 'object', additionalProperties: false, required: ['ticketId', 'operatorId', 'revokedSessionCount', 'localLoginEnabledBefore', 'localLoginEnabledAfter'], properties: { ticketId: NON_EMPTY_STRING, operatorId: NON_EMPTY_STRING, revokedSessionCount: { type: 'integer', minimum: 0 }, localLoginEnabledBefore: { type: 'boolean' }, localLoginEnabledAfter: { const: true } } } },
      DENIED: { reasonCodes: ['RECOVERY_TARGET_INVALID', 'RECOVERY_NOT_SUPER_ADMIN', 'RECOVERY_LOCAL_LOGIN_DISABLED', 'PASSWORD_POLICY_VIOLATION', 'RECOVERY_SESSION_VERSION_EXHAUSTED'], detailsSchema: { type: 'object', additionalProperties: false, required: ['ticketId', 'operatorId'], properties: { ticketId: NON_EMPTY_STRING, operatorId: NON_EMPTY_STRING } } }
    }
  }),
  'AUTH.REFRESH_TOKEN_REUSE_DETECTED': createEventDefinition({
    category: 'auth', summary: '检测到刷新令牌重放', targetPolicy: TARGET_POLICIES.REQUIRED, allowedTargetTypes: ['USER'],
    outcomes: { SUCCESS: { reasonCodes: [null], detailsSchema: { type: 'object', additionalProperties: false, required: ['revokedSessionCount'], properties: { revokedSessionCount: { type: 'integer', minimum: 0 } } } } }
  }),
  'RBAC.ROLE_CREATED': createEventDefinition({ category: 'rbac', summary: '创建自定义角色', targetPolicy: TARGET_POLICIES.REQUIRED, allowedTargetTypes: ['ROLE'], outcomes: { SUCCESS: { reasonCodes: [null], detailsSchema: { type: 'object', additionalProperties: false, required: ['roleCode'], properties: { roleCode: NON_EMPTY_STRING } } } } }),
  'RBAC.ROLE_UPDATED': createEventDefinition({ category: 'rbac', summary: '更新角色', targetPolicy: TARGET_POLICIES.REQUIRED, allowedTargetTypes: ['ROLE'], outcomes: { SUCCESS: { reasonCodes: [null], detailsSchema: { type: 'object', additionalProperties: false, required: ['roleCode'], properties: { roleCode: NON_EMPTY_STRING } } } } }),
  'RBAC.ROLE_DELETED': createEventDefinition({ category: 'rbac', summary: '删除角色', targetPolicy: TARGET_POLICIES.REQUIRED, allowedTargetTypes: ['ROLE'], outcomes: { SUCCESS: { reasonCodes: [null], detailsSchema: { type: 'object', additionalProperties: false, required: ['roleCode'], properties: { roleCode: NON_EMPTY_STRING } } } } }),
  'RBAC.ROLE_PERMISSIONS_UPDATED': createEventDefinition({ category: 'rbac', summary: '更新角色权限', targetPolicy: TARGET_POLICIES.REQUIRED, allowedTargetTypes: ['ROLE'], outcomes: { SUCCESS: { reasonCodes: [null], detailsSchema: { type: 'object', additionalProperties: false, required: ['before', 'after'], properties: { before: PERMISSION_CHANGE_SNAPSHOT_SCHEMA, after: PERMISSION_CHANGE_SNAPSHOT_SCHEMA } } } } }),
  'RBAC.USER_ROLE_REASSIGNED': createEventDefinition({
    category: 'rbac',
    summary: '用户角色重新分配',
    targetPolicy: TARGET_POLICIES.REQUIRED,
    allowedTargetTypes: ['USER'],
    outcomes: {
      SUCCESS: {
        reasonCodes: [null],
        detailsSchema: {
          type: 'object',
          additionalProperties: false,
          required: ['before', 'after'],
          properties: {
            before: {
              type: 'object',
              additionalProperties: false,
              required: ['roleCodes'],
              properties: { roleCodes: ROLE_CODES_SCHEMA }
            },
            after: {
              type: 'object',
              additionalProperties: false,
              required: ['roleCodes'],
              properties: { roleCodes: ROLE_CODES_SCHEMA }
            }
          }
        }
      }
    }
  }),
  'RBAC.SUPER_ADMIN_ROLE_REASSIGNED': createEventDefinition({
    category: 'rbac', summary: '重新分配超级管理员角色', targetPolicy: TARGET_POLICIES.REQUIRED, allowedTargetTypes: ['USER'], outcomes: { SUCCESS: { reasonCodes: [null], detailsSchema: { type: 'object', additionalProperties: false, required: ['before', 'after'], properties: { before: { type: 'object', additionalProperties: false, required: ['roleCodes'], properties: { roleCodes: ROLE_CODES_SCHEMA } }, after: { type: 'object', additionalProperties: false, required: ['roleCodes'], properties: { roleCodes: ROLE_CODES_SCHEMA } } } } } }
  }),
  'RBAC.LAST_SUPER_ADMIN_PROTECTED': createEventDefinition({
    category: 'rbac',
    summary: '保护最后一个超级管理员',
    targetPolicy: TARGET_POLICIES.REQUIRED,
    allowedTargetTypes: ['USER'],
    outcomes: {
      DENIED: {
        reasonCodes: ['RBAC.LAST_SUPER_ADMIN_PROTECTED'],
        detailsSchema: {
          type: 'object',
          additionalProperties: false,
          required: ['context'],
          properties: {
            context: {
              type: 'object',
              additionalProperties: false,
              required: ['attemptedAction', 'remainingActiveSuperAdminCount'],
              properties: {
                attemptedAction: NON_EMPTY_STRING,
                remainingActiveSuperAdminCount: { type: 'integer', minimum: 1 }
              }
            }
          }
        }
      }
    }
  }),
  'AUDIT.LOGS_EXPORTED': createEventDefinition({
    category: 'audit',
    summary: '导出审计记录',
    targetPolicy: TARGET_POLICIES.NONE,
    outcomes: {
      SUCCESS: {
        reasonCodes: [null],
        detailsSchema: createExportDetailsSchema({ type: 'integer', minimum: 0 })
      },
      FAILURE: {
        reasonCodes: ['AUDIT.EXPORT_LIMIT_EXCEEDED', 'AUDIT.EXPORT_GENERATION_FAILED'],
        detailsSchema: createExportDetailsSchema({ type: 'null' })
      }
    }
  })
});

function getEventDefinition(eventCode) {
  const definition = AUDIT_EVENT_DEFINITIONS[eventCode];
  if (!definition) {
    throw new AuditValidationError(`Unsupported audit eventCode: ${eventCode}`);
  }
  return definition;
}

function listPublicEventDefinitions() {
  return Object.entries(AUDIT_EVENT_DEFINITIONS).map(([eventCode, definition]) => ({
    eventCode,
    category: definition.category,
    summary: definition.summary
  }));
}

module.exports = {
  ACTOR_TYPES,
  AUDIT_EVENT_DEFINITIONS,
  OUTCOMES,
  TARGET_POLICIES,
  TARGET_TYPES,
  getEventDefinition,
  listPublicEventDefinitions
};
