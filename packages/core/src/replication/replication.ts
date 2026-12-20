export interface ReplicationValue<T> {
  value: T;
  version: number;
  originatingTimeMs: number;
  originatingDcId: string;
}

export function resolveReplicationConflict<T>(
  candidates: readonly ReplicationValue<T>[],
): ReplicationValue<T> | null {
  if (candidates.length === 0) return null;
  return [...candidates].sort((a, b) => {
    if (a.version !== b.version) return b.version - a.version;
    if (a.originatingTimeMs !== b.originatingTimeMs) {
      return b.originatingTimeMs - a.originatingTimeMs;
    }
    return a.originatingDcId.localeCompare(b.originatingDcId);
  })[0]!;
}
