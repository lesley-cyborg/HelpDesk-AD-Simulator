import { describe, expect, it } from "vitest";
import { resolveReplicationConflict, type ReplicationValue } from "./replication";

describe("logical replication conflict resolution", () => {
  it("selects highest version, then newest origin time, then stable DC id", () => {
    const values: ReplicationValue<string>[] = [
      { value: "older", version: 1, originatingTimeMs: 20, originatingDcId: "dc-a" },
      { value: "newer-time", version: 2, originatingTimeMs: 10, originatingDcId: "dc-b" },
      { value: "tie-winner", version: 2, originatingTimeMs: 10, originatingDcId: "dc-a" },
    ];
    expect(resolveReplicationConflict(values)?.value).toBe("tie-winner");
  });

  it("returns null when there are no candidates", () => {
    expect(resolveReplicationConflict([])).toBeNull();
  });
});
