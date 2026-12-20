# GLOSSARY.md — terms introduced, in plain language (append each phase)

## P0
- Forest: AD's outermost security boundary — one shared schema + configuration;
  everything in a forest trusts everything else by default.
- Tree: a set of domains sharing a contiguous DNS namespace within a forest.
- Domain: an administrative + replication boundary with its own directory database
  and account policies (e.g., novatide.local).
- OU (Organizational Unit): a container inside a domain used to delegate admin
  rights and target Group Policy at a slice of the company.
- DN (Distinguished Name): an object's full path in the directory, e.g.
  CN=Jordan Blake,OU=IT,OU=Employees,OU=Novatide,DC=novatide,DC=local.
- NetBIOS name: the short (<=15 char) legacy domain name, e.g. NOVATIDE.
- Domain SID: the domain's unique security identifier prefix; account SIDs = domain
  SID + a RID (relative identifier).
- Virtual clock: the single injectable time source; all time-dependent logic reads
  it so we can fast-forward and keep tests deterministic.
- Seeded RNG: the single deterministic random source (seed 42) for reproducible data.
- Workspace (pnpm): one package in the monorepo (shared, core, server, web).

## P1a
- Protected from accidental deletion: a guard that blocks deletion of a directory
  object until the protection is cleared.
- Tombstone: a retained record of a deleted directory object, including its prior
  DN and deletion time. This lab keeps tombstones visible indefinitely.

## P1b
- Domain controller (DC): a server that handles directory authentication and
  stores directory data. This lab simulates NVT-DC01 and NVT-DC02.
- badPwdCount: the count of recent invalid password attempts observed by one DC.
- Lockout policy: the threshold, observation window, and duration controlling
  when the simulator marks an account locked.
- Audit event: a simulator record corresponding to a selected Windows Security
  event ID; it is not a native Windows event log.
- Replication metadata: the simulator's record of an attribute version, its
  originating DC/time, and its value.