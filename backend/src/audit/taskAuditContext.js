// Queue and Agent requests carry actor/request identity across process boundaries.
function taskAuditContext(userId, requestId) {
  const id = Number(userId);
  return {
    actor: Number.isInteger(id) && id > 0 ? { type: 'USER', userId: id } : { type: 'SYSTEM' },
    request: requestId ? { requestId } : undefined
  };
}

module.exports = { taskAuditContext };
