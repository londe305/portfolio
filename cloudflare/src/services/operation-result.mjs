export function requireChangedRows(result, operation) {
  const changes = result?.meta?.changes ?? result?.changes;
  if (changes !== 1) {
    const error = new Error(`Opération ${operation} sans modification effective.`);
    error.status = 409;
    error.operation = operation;
    throw error;
  }
  return result;
}

export function requireOneRow(result, operation) {
  if (!result) {
    const error = new Error(`Opération ${operation} sans résultat.`);
    error.status = 409;
    throw error;
  }
  return result;
}
