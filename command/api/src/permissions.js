'use strict';

async function listPermissions(pool, role) {
  const result = await pool.query(
    'SELECT permission FROM auth.role_permissions WHERE role = $1 ORDER BY permission',
    [role]
  );
  return result.rows.map((row) => row.permission);
}

async function requirePermission(pool, session, permission) {
  const result = await pool.query(
    'SELECT 1 FROM auth.role_permissions WHERE role = $1 AND permission = $2',
    [session.role, permission]
  );
  if (!result.rowCount) {
    const error = new Error('Permission refusée.');
    error.status = 403;
    error.code = 'permission_denied';
    throw error;
  }
}

module.exports = { listPermissions, requirePermission };
