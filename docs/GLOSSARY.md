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

## P2a — Groups & Group Policy
- **Security group** — can be granted permissions; **distribution group** cannot (email only).
- **Group scope** — Domain Local (resource-side), Global (role-side), Universal (forest-wide).
- **AGDLP** — Accounts → Global → Domain Local → Permissions; the nesting direction that scales.
- **Effective membership** — direct + nested + the implicit primary group (RID, e.g. 513).
- **GPO** — Group Policy Object: an AD container (`gpcPath`) plus settings files (SYSVOL), versioned.
- **LSDOU** — Local → Site → Domain → OU processing order; later-applied wins per setting.
- **Link order** — within one container, 1 = highest precedence (processed last).
- **Enforced (No Override)** — link survives Block Inheritance below it; processed after non-enforced.
- **Block Inheritance** — an OU rejects all ancestor links except Enforced ones.
- **Security filtering** — the target's token must be allowed (and not denied) Read + Apply.
- **RSoP / gpresult** — Resultant Set of Policy: which GPOs applied, in what order, and why others didn't.
- **gpupdate /force** — re-pull policy now; `/force` reapplies every setting, not just changes.
- **Refresh cadence** — ~90 min ± up to 30 min on clients/servers; every 5 min on DCs.
- **PSO** — Password Settings Object: fine-grained password policy that *replaces* the domain policy for its targets.
- **Precedence (PSO)** — lowest number wins; a PSO linked directly to a user outranks a group-linked one.  

- **ACE (Access Control Entry)** — one allow/deny grant for a principal on a
  scoped object; the unit OU delegation is built from.
- **AdminSDHolder** — a template object whose permissions are copied onto
  protected accounts, so OU delegation cannot grant rights over them.
- **SDProp** — the process that performs that copy, every 60 min on the PDC
  Emulator, stamping `adminCount=1`.
- **Tier 0 / 1 / 2** — credential isolation bands: 0 = AD/DCs, 1 = servers/apps,
  2 = workstations. A credential is only used on assets of its own tier.
- **Tier crossing** — using a higher-tier credential on a lower-tier host;
  exposes that credential to whatever compromises the host.




