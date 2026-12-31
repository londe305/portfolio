CREATE TABLE IF NOT EXISTS session_revocations (
  session_id TEXT PRIMARY KEY,
  revoked_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_session_revocations_expires
  ON session_revocations(expires_at);

CREATE UNIQUE INDEX IF NOT EXISTS idx_approvals_one_pending
  ON approvals(correction_id)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_approvals_expiration
  ON approvals(expires_at);

CREATE INDEX IF NOT EXISTS idx_corrections_diff_hash
  ON corrections(diff_hash);

CREATE INDEX IF NOT EXISTS idx_audit_log_actor
  ON audit_log(actor);

CREATE INDEX IF NOT EXISTS idx_audit_log_action
  ON audit_log(action);

CREATE TRIGGER IF NOT EXISTS approvals_require_identity
BEFORE INSERT ON approvals
FOR EACH ROW
WHEN NEW.requested_by IS NULL OR NEW.requested_by = '' OR NEW.diff_hash IS NULL OR NEW.diff_hash = ''
BEGIN
  SELECT RAISE(ABORT, 'approval identity and diff hash are required');
END;

CREATE TRIGGER IF NOT EXISTS approvals_require_decider
BEFORE UPDATE OF status ON approvals
FOR EACH ROW
WHEN NEW.status IN ('approved', 'rejected') AND (NEW.approved_by IS NULL OR NEW.approved_by = '')
BEGIN
  SELECT RAISE(ABORT, 'approval decider is required');
END;

CREATE TRIGGER IF NOT EXISTS approval_audit_requires_terminal_state
BEFORE INSERT ON audit_log
FOR EACH ROW
WHEN NEW.action IN ('approve-correction', 'reject-correction')
 AND NOT EXISTS (
   SELECT 1
   FROM approvals a
   JOIN corrections c ON c.id = a.correction_id
   WHERE c.id = NEW.target
     AND a.status = CASE
       WHEN NEW.action = 'approve-correction' THEN 'approved'
       ELSE 'rejected'
     END
     AND a.approved_by = NEW.actor
 )
BEGIN
  SELECT RAISE(ABORT, 'approval audit requires terminal approval');
END;

CREATE TRIGGER IF NOT EXISTS approval_audit_no_duplicate
BEFORE INSERT ON audit_log
FOR EACH ROW
WHEN NEW.action IN ('approve-correction', 'reject-correction')
 AND EXISTS (
   SELECT 1 FROM audit_log
   WHERE action = NEW.action
     AND target = NEW.target
 )
BEGIN
  SELECT RAISE(ABORT, 'approval audit already exists');
END;
