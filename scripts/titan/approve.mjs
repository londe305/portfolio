import { FileApprovalProvider } from '../../agent/core/approval-provider.mjs';

const args = Object.fromEntries(process.argv.slice(2)
  .filter(argument => argument.includes('='))
  .map(argument => argument.slice(2).split('=', 2)));
const correctionId = args.id;
const diffHash = args.diff;
const decision = args.decision;
const approvedBy = args.user;

if (!correctionId || !diffHash || !['approve', 'reject'].includes(decision) || !approvedBy) {
  console.error('Usage: node scripts/titan/approve.mjs --id=<id> --diff=<sha256> --decision=approve|reject --user=<utilisateur>');
  process.exit(2);
}

const provider = new FileApprovalProvider();
if (decision === 'approve') {
  const expiresAt = args.expires
    ? new Date(args.expires).toISOString()
    : new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  const approved = await provider.approve({
    correctionId,
    diffHash,
    approvedBy,
    expiresAt
  });
  console.log(JSON.stringify({ correctionId, approved }, null, 2));
  process.exit(approved ? 0 : 1);
}

console.error('Le refus explicite n est pas encore persiste par la CLI.');
process.exit(2);
