export async function auditLog(env, entry) {
  if (!env.TITAN_DB) return;
  await env.TITAN_DB.prepare(
    `INSERT INTO audit_log (execution_id, actor, action, target, result, reason, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    entry.executionId || null,
    entry.actor,
    entry.action,
    entry.target || null,
    entry.result,
    entry.reason || null,
    new Date().toISOString()
  ).run();
}
