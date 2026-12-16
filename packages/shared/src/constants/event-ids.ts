// Windows Security event IDs we simulate. Titles verified against Microsoft Learn
// / Ultimate Windows Security Encyclopedia (see docs/VERIFY.md). We emit these as
// simulated audit records — never real Windows events.
export const SECURITY_EVENT = {
  LOGON_SUCCESS: 4624, // An account was successfully logged on
  LOGON_FAILURE: 4625, // An account failed to log on
  LOGON_EXPLICIT_CREDENTIALS: 4648, // A logon was attempted using explicit credentials
  USER_CREATED: 4720, // A user account was created
  USER_ENABLED: 4722, // A user account was enabled
  PASSWORD_CHANGE_ATTEMPT: 4723, // An attempt was made to change an account's password
  PASSWORD_RESET_ATTEMPT: 4724, // An attempt was made to reset an account's password
  USER_DISABLED: 4725, // A user account was disabled
  USER_DELETED: 4726, // A user account was deleted
  GLOBAL_GROUP_MEMBER_ADDED: 4728, // A member was added to a security-enabled global group
  GLOBAL_GROUP_MEMBER_REMOVED: 4729, // A member was removed from a security-enabled global group
  LOCAL_GROUP_MEMBER_ADDED: 4732, // A member was added to a security-enabled local group
  LOCAL_GROUP_MEMBER_REMOVED: 4733, // A member was removed from a security-enabled local group
  USER_LOCKED_OUT: 4740, // A user account was locked out
  USER_UNLOCKED: 4767, // A user account was unlocked
  KERBEROS_TGT_REQUESTED: 4768, // A Kerberos authentication ticket (TGT) was requested
  KERBEROS_SERVICE_TICKET_REQUESTED: 4769, // A Kerberos service ticket was requested
  KERBEROS_PREAUTH_FAILED: 4771, // Kerberos pre-authentication failed
  NTLM_CREDENTIAL_VALIDATION: 4776, // The DC attempted to validate the credentials for an account
  DIRECTORY_OBJECT_MODIFIED: 5136, // A directory service object was modified
  DIRECTORY_OBJECT_CREATED: 5137, // A directory service object was created
  DIRECTORY_OBJECT_MOVED: 5139, // A directory service object was moved
  DIRECTORY_OBJECT_DELETED: 5141, // A directory service object was deleted
} as const;

export type SecurityEventId = (typeof SECURITY_EVENT)[keyof typeof SECURITY_EVENT];