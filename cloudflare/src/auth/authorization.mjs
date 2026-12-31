export function requireRole(identity, roles) {
  if (!identity || !roles.includes(identity.role)) {
    const error = new Error('Autorisation insuffisante.');
    error.status = 403;
    throw error;
  }
}
