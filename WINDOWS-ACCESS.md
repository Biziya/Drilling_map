# Windows access for Drilling Map

## Current mode — open access

The shipped setting in `backend/appsettings.json` is `Authentication.Mode = "Open"`. Restart the API after changing the mode. Everyone who can reach the data endpoints can read drilling data. Keep the site inside the trusted network. Maps, dashboards, export and local hexagon import work without provisioning users, SQL permissions, AD or signing keys. The drilling database is still required for live data.

Enable anonymous access at the host for both the frontend and API if using this mode. An IIS authentication challenge takes place before application code runs. The card makes an independent credentialed request to GET /api/me. On Windows development Kestrel, Negotiate challenges only that request. For IIS, enable Windows authentication and disable anonymous access specifically at /api/me while keeping map and dashboard access open. If the browser cannot supply an identity, the card offers Retry. The Developer label is cosmetic.

A normal frontend build (without `VITE_ACCESS_MODE=restricted`) behaves exactly as before access control:
- The maps render at once. Nothing waits for an identity check.
- The maps keep one shared saved copy in the browser, so they still show when the API cannot be reached.
- Data and health requests carry no credentials. The API answers them with its open CORS policy (any origin), so the site works whatever host name or port people use.
- Only the account card (`/api/me`) sends credentials. It uses the Account policy: `AccountFrontendOrigin` when set, otherwise http://localhost:5173 in development, otherwise the API host on a standard web port.

Open sessions do not receive offline grants. Use HTTPS where possible.

## Future restricted rollout

Set Authentication.Mode to Restricted only after provisioning the access database, explicit grants, trusted HTTPS origins and Windows authentication. Missing or unknown mode values use the restricted checks.

A restricted rollout needs both halves:
- **API:** `Authentication:Mode=Restricted`, plus `AccountFrontendOrigin` set to the site's exact HTTPS origin. Outside development the API refuses to start without it.
- **Frontend:** a build made with `VITE_ACCESS_MODE=restricted`. Only that build shows the sign-in screen, sends credentials on data requests and keeps per-user saved maps. A normal build against a restricted API would get 401s on every data request. Restricted mode currently uses SQL role memberships and permissions. All instructions below apply to restricted mode.

## Request flow

```mermaid
flowchart TD
  A[Open site or reconnect] --> B[GET /api/auth/me with Windows credentials]
  B --> C[IIS or Kestrel verifies Windows identity]
  C --> D[Read SID and domain, optional LDAPS lookup]
  D --> E[Access database checks account and active role permissions]
  E -->|Approved| F[React account context and scoped caches]
  F --> G[Render maps and dashboards]
  G --> H[Repeat server checks on every data or action request]
  B -->|Transport failure| I[Probe API health]
  I -->|Unreachable| J[Verify signed read grant, profile and expiry]
  J -->|Valid| K[Offline cached maps only]
  K --> A
  J -->|Missing or expired| L[Lock application]
  E -->|Denied| L
  B -->|HTTP error| L
```

All controllers require explicitly declared permission metadata. The authorization middleware uses the authenticated principal's primary SID and a fresh SQL lookup. No caller-supplied name, role, grant or account ID can authenticate an API call. X-Access-User detects a mismatch between browser state and authenticated account. A mismatch forces revalidation. The legacy account response is retained. Only GET /api/health has anonymous metadata. IIS can also require Windows authentication there.

The application checks the account before mounting any page. The shared hook is `useAuth()` in `frontend/src/auth/access.ts`. The header shows the name on larger screens, with account, department if supplied, roles, status and application verification time in the card. This timestamp records a successful server access check. A domain controller may have issued the Windows ticket earlier.

## Provisioning

1. Have the DBA confirm whether the enterprise already has an approved permissions store. This repository has no existing access schema. If there is one, map its records in `AccessStore` before use. Otherwise, have the DBA run [001-access.sql](backend/Access/001-access.sql) once in an empty **separate application database**. Never run it against the drilling source. Use [AccessAudit.sql](tests/backend.Tests/AccessAudit.sql) only in a disposable test database after provisioning. It rolls back the test rows.
2. Map the application pool service account to a database user and add that user to `AccessRuntime`. The service can read permissions, insert audit events and update last login. Use separate individually authenticated Windows DBA accounts for provisioning. Protect access logs and apply your retention policy. The drilling connection remains read-only.
3. Configure `ConnectionStrings__Access` outside the repository with the dedicated server and catalog, integrated security, encryption and a trusted SQL certificate. Keep the existing drilling connection separate. Rotate any credentials previously committed. Never store private keys or passwords in frontend environment variables.
4. Resolve each account in AD and verify its SID, for example with `Get-ADUser -Identity <samAccountName> -Properties SID`. Use the Windows logon domain. Supply the following parameters through the DBA's SQL client. Create a named role once, then repeat the permission and membership inserts only for new associations.

```sql
-- Bind @account, @sid, @username, @domain, @role and @permission.
-- A new account starts online-only.
INSERT [access].Users(WindowsIdentity, WindowsSid, Username, Domain, IsActive, HasAccess)
VALUES (@account, @sid, @username, @domain, 1, 1);

INSERT [access].Roles(Name) VALUES (@role);

INSERT [access].RolePermissions(RoleId, PermissionId)
SELECT r.Id, p.Id FROM [access].Roles r CROSS JOIN [access].Permissions p
WHERE r.Name = @role AND p.Name = @permission;

INSERT [access].UserRoles(UserId, RoleId)
SELECT u.Id, r.Id FROM [access].Users u CROSS JOIN [access].Roles r
WHERE u.WindowsSid = @sid AND r.Name = @role;
```

| Permission | Effective scope |
| --- | --- |
| data.read | Required for all four online pages. Only the two cached maps are eligible offline. |
| data.export | Additional online permission for map screenshots and table CSV/Excel exports. |
| data.upload | Additional online permission for the Techno Map's local Excel import. |

Roles are configurable groups of permissions. There are no seeded users, role assignments or administrator bypasses. Grant data.read to a viewer role. Add only approved actions for other roles. Set HasAccess or IsActive to zero to revoke a user, deactivate a role or remove a membership to revoke grants. Never reassign a user ID or change its SID. Use a new account for a different SID.

## Windows and hosting

- Prefer a single HTTPS origin at the site root. Install the ASP.NET Core 10 hosting bundle and IIS Windows Authentication role service. Bind a trusted HTTPS certificate for the DNS name, require SSL and disable anonymous authentication on the API. Enable Windows Authentication with the enterprise-approved Negotiate and NTLM policy. Leave AccountNegotiate false for IIS. Keep the existing public web.config unchanged. Serve the static shell and public map assets only to the approved audience. Anyone who can load static assets can inspect them.
- Ask the domain administrator to verify that the HTTP service principal name for the site's DNS name is unique and registered to the identity actually decrypting Kerberos tickets. Align IIS kernel mode and pool credentials accordingly. Confirm intranet zone and managed browser integrated-login policies in Edge and Chrome. See [Microsoft Windows authentication guidance](https://learn.microsoft.com/en-us/aspnet/core/security/authentication/windowsauth?view=aspnetcore-10.0).
- Direct Windows Kestrel uses AccountNegotiate=true. Avoid proxying Negotiate without one-to-one connection affinity. Production requests must reach the app as HTTPS. For a separate API, set AccountFrontendOrigin to the exact trusted HTTPS origin without a trailing slash and VITE_API_BASE_URL to the HTTPS API origin before building. Permit credential-free OPTIONS preflights through the host for that origin while protecting actual requests. Never enable wildcard credentials. POST action checks require both application headers and a matching account. Do not allow untrusted scripts on the origin. Configure CSP and frame protection at the host after testing the app's existing styles, map images and blobs.
- For optional directory enrichment configure Authentication__LdapHost as the DC DNS name and Authentication__LdapBase as the search base DN. Allow LDAPS on 636, trust the certificate and give the process account minimal directory read rights. Lookup uses the authenticated SID. A detected disabled AD account is denied. By default an unavailable profile falls back to SQL fields. Set Authentication__RequireDirectory=true to fail closed with 503 when the directory cannot confirm status. Use this where prompt AD disablement is required.
- Set Authentication__AllowedDomains__0 and subsequent numeric entries for a domain allowlist. Without it the SID must still be explicitly provisioned. Authentication__RevalidationIntervalMinutes defaults to 15, bounded to 1–60. Data requests always check access. The client also rechecks on visibility, connectivity and health transitions. Denials clear approval and signal other open tabs.

## Local checks

Use Windows with a trusted test domain, a test access database and an approved SID. Set environment variables in the API process before starting it. Development defaults to integrated Negotiate on Windows and accepts http://localhost:5173. Point VITE_API_BASE_URL directly at http://localhost:5236 for local development. No mock identities ship.

```powershell
dotnet build backend -c Release
dotnet test tests/backend.Tests -c Release
dotnet run --project backend --launch-profile http
# Separate terminal
Set-Location frontend
npm.cmd ci
npm.cmd run check
npm.cmd run dev
```

The frontend check runs lint, typecheck, Vitest and Vite build. Test service worker behavior with a production build at a trusted origin. No SQL connection is required for the normal automated tests.

## Managed offline access

Disabled by default. Only enable on a dedicated origin restricted to managed, single-user Windows devices with separate browser profiles, device encryption, screen locking and trusted clocks. **The browser cannot identify the current Windows user offline.** The managed-device flags are operator attestations, not device attestation. Do not enable this on shared computers, shared profiles or an origin reachable by unmanaged clients.

1. Provision a dedicated ECDSA P-256 signing key. Store its PEM private key outside all web roots and source control, readable only by the API service. Set Authentication__SigningKeyPath to the file path. Set VITE_OFFLINE_PUBLIC_KEY at build time to the corresponding Base64 DER SubjectPublicKeyInfo without PEM headers. Use a distinct pair per environment. Rotate keys with a new frontend build and require a fresh online visit.
2. Set Authentication__OfflineAccessEnabled=true and Authentication__ManagedSingleUser=true. Set Authentication__OfflineAccessDurationHours to the approved period, default 24, bounded to 1–168. Enable OfflineAccessAllowed only on approved users. Keep offline disabled if the configured API origin can mask authorization failures as connectivity errors.
3. Open each required map online. Wait for the datasets and the production service worker to finish caching. The worker only caches a static allowlist including the bundled default maps. External or custom map assets need separate offline review. The browser stores minimal signed approval in IndexedDB and a matching marker in local storage. A pinned public key verifies scope, signature and time. The API never accepts an offline grant for sign-in.
4. Disconnect, reload and confirm read-only operation, no dashboards, no refresh, uploads or exports. Reconnect and confirm access is rechecked before returning online. Repeat for expiry, revocation and a changed account. Clear old site storage before provisioning a reused device, when decommissioning a profile and when retiring legacy unscoped caches. Software ignores old unscoped data. The browser does not encrypt existing local data itself.

Only transport failure or timeout plus an unreachable health probe can activate offline access. An HTTP error never activates it. Local clock rollback, profile compromise and cached grant replay by someone with device control are outside this model. Revocation cannot reach a disconnected device before reconnection or expiry. Strict environments must disable offline mode. Browser storage eviction or private mode can prevent offline availability.

## Auditing and limitations

SQL triggers maintain CreatedBy, CreatedAt, UpdatedBy and UpdatedAt on access users using the administrator's SQL login and UTC server time. The original creation information survives edits. Role and membership changes are audited. Authentication, denials and action authorizations use the Windows request identity. IIS failures that never reach ASP.NET must be reviewed in host logs. A database outage can prevent SQL logging.

The application reads drilling records. No record editor, draft store, write endpoint or synchronization queue exists. No changes were made to drilling tables. The offline banner deliberately promises read-only maps only. A future write endpoint must stamp the authenticated account, check record ownership, preserve creator fields and reauthorize each synchronized operation.

Excel imports and file generation run locally. The server verifies and audits permission before these operations. It cannot prove completion or prevent a reader from copying data already delivered. Offline transitions are best-effort client reports sent on same-account reconnection in the same session. They are not independently verifiable security events or a durable queue.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| 401 or login prompt | Browser intranet policy, IIS Windows provider, SID claim, SPN, DNS, TLS and account domain. |
| 403 | Check SID, active account, HasAccess, allowed domains, active roles and explicit permission rows. |
| 409 | The browser account changed. Reverify before retrying. |
| 503 | Check access database settings, grants, SQL TLS and required directory connectivity. |
| 500 | Check server configuration, signing key format and restricted server logs. |
| Health succeeds but data fails | Health checks process availability only. Check credentials, access grants and the drilling database separately. |
| Offline unavailable | Verify both managed flags, per-user approval, public key, HTTPS, worker installation, profile storage, system time and a previous successful visit. |

## Files in this change

```text
CHANGELOG.md
VERSION
backend/Access/001-access.sql
backend/Access/AccessGate.cs
backend/Access/AccessStore.cs
backend/Access/DirectoryProfile.cs
backend/Controllers/AccountController.cs
backend/Controllers/AuthenticationController.cs
backend/Controllers/Dashboard/DashboardController.cs
backend/Controllers/ExplorationMap/ExplorationMapController.cs
backend/Controllers/TechnoMap/TechnoMapController.cs
backend/Program.cs
backend/backend.csproj
frontend/offline-map.js
frontend/src/App.tsx
frontend/src/auth/access.ts
frontend/src/auth/actions.ts
frontend/src/auth/offline.ts
frontend/src/auth/session.ts
frontend/src/components/SelectionTable/SelectionTable.tsx
frontend/src/components/Sidebar/Sidebar.tsx
frontend/src/components/UserAccount/UserAccount.css
frontend/src/components/UserAccount/UserAccount.tsx
frontend/src/components/UserAccount/account.ts
frontend/src/pages/DrillMap/DrillMap.tsx
frontend/src/pages/DrillMap/utils/exportMap.ts
frontend/src/pages/TechnoMap/Controls/MapControls.tsx
frontend/src/pages/TechnoMap/TechnoMap.tsx
frontend/src/pages/TechnoMap/hooks/useHexagonUpload.ts
frontend/src/pages/TechnoMap/utils/exportMap.ts
frontend/src/pages/WeeklyGeos/WeeklyGeos.tsx
frontend/src/services/api/health.ts
frontend/src/services/api/http.ts
frontend/src/services/cache/drillholeCache.ts
frontend/src/shared/map/components/MapControls.tsx
frontend/src/shared/map/components/RefreshButton.tsx
frontend/src/shared/map/exportMap.ts
frontend/src/state/backendStatus.ts
frontend/src/state/mapDataStore.ts
frontend/src/utils/storage.ts
frontend/tests/authentication.test.jsx
frontend/tests/components/UserAccount.test.jsx
frontend/tests/pages/DrillMap/drillMapTools.test.jsx
frontend/tests/pages/TechnoMap/hexagonUploadPanel.test.jsx
frontend/tests/pages/TechnoMap/selectionScale.test.jsx
frontend/tests/pages/TechnoMap/technoMapPage.test.jsx
frontend/tests/pages/WeeklyGeos/weeklyGeosPage.test.jsx
frontend/tests/pages/mapPages.test.jsx
frontend/tests/services/api/http.test.js
frontend/vite.config.ts
tests/backend.Tests/AccessAudit.sql
tests/backend.Tests/AccessTests.cs
backend/README.md
WINDOWS-ACCESS.md
HANDOFF.md
```
