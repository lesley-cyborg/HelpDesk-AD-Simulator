// AD/DC network ports — simulated in protocol traces; we NEVER open real sockets.
// Verified: Microsoft Learn "Configure firewall for AD domain and trusts"
// (Windows Server 2008+), 2026-02-12.
export const AD_PORT = {
  DNS: 53,
  KERBEROS: 88,
  W32TIME: 123,
  RPC_ENDPOINT_MAPPER: 135,
  LDAP: 389,
  KPASSWD: 464, // Kerberos password change
  LDAPS: 636,
  GLOBAL_CATALOG: 3268,
  GLOBAL_CATALOG_SSL: 3269,
  SMB: 445,
  ADWS: 9389, // Active Directory Web Services
} as const;

// RPC dynamic range (Server 2008+). Legacy Server 2003 used 1025-5000.
export const RPC_DYNAMIC_RANGE = { START: 49152, END: 65535 } as const;

// This simulator's own dev app ports. Keep in sync with apps/web/vite.config.ts.
export const APP_PORT = { API: 3001, WEB: 5173 } as const;