# Authentication and access

How the website knows who the user is and decides whether they may use it.
The model and file names follow the Acquire Offline Logging app.

## In short

- **Who you are** comes from Windows. The API uses Windows Integrated
  Authentication (Negotiate: Kerberos, or NTLM as a fallback). The browser
  proves the signed-in Windows user; the app never sees a password, and issues
  no tokens or cookies of its own.
- **Whether you may use the website** comes from Active Directory groups in
  `Auth:AllowedGroups`. A member of **any one** of the groups is let in.
  An empty list turns the check off.
- **The backend enforces it.** The frontend only chooses what to show (the app
  or the Access denied page). Every data call from someone outside the groups
  gets `403`. This covers all four pages: both maps and both dashboards.

## Structure

| Piece | File | Role |
| --- | --- | --- |
| Negotiate setup | `Program.cs` | `AddAuthentication(Negotiate).AddNegotiate()`; middleware `UseCors()`, `UseAuthentication()`, then `UseAuthorization()` |
| Fallback policy | `Program.cs` | Applies to every endpoint not marked anonymous: when groups are configured, requires a Windows user in one of them |
| Group check | `Auth/AllowedGroupAccess.cs` | `IsAllowed(user, groups)`: true when no groups, false when anonymous, else true if `IsInRole` for any group |
| Settings | `Auth/AuthConfiguration.cs` | `GetAllowedGroups()` reads `Auth:AllowedGroups`, trimmed, without blanks or duplicates; `.\Group` becomes `SERVERNAME\Group` |
| Health | `Program.cs` | `GET /api/health` is anonymous, for the sidebar's Online/Offline indicator |
| Who am I | `Controllers/AccountController.cs` | `GET /api/me` is anonymous, challenges by itself, and returns the account card fields, `lastVerified` (UTC time of this check), `isVerified` and `isAuthorized` |
| CORS | `Program.cs` | One credentialed policy for `AccountFrontendOrigin` (Development: `http://localhost:5173`) |
| Frontend identity | `frontend/src/components/UserAccount/account.ts` | `loadAccount()` calls `/api/me` with `credentials: "include"`; the gate and the account card share one request |
| Frontend gate | `frontend/src/services/websiteAccess.ts`, `hooks/useAccessCheck.ts`, `App.tsx` | Decides `allowed` / `denied` / `unverified`; anything but `allowed` shows `pages/AccessDenied` |
| Data calls | `frontend/src/services/api/http.ts` | Every map and dashboard request sends `credentials: "include"` |
| Tests | `tests/backend.Tests/ApiFactory.cs`, `Auth/AllowedGroupAccessTests.cs`, `frontend/tests/accessCheck.test.jsx` | `TestAuthHandler` replaces Negotiate; user and groups come from the `X-Test-User` / `X-Test-Groups` headers |

## Settings

| Key | Example | Meaning |
| --- | --- | --- |
| `Auth:AllowedGroups` | `["BDOM\\DrillingMap_Users"]` | Allowed AD groups. Any one is enough. Empty = check off |
| `AccountFrontendOrigin` | `http://10.27.27.140:<port>` | The site's exact origin (scheme, host, port; no path or trailing slash). Required whenever the site and the API are on different origins |

`appsettings.json` lists `BDOM\DrillingMap_Users` as a **placeholder**. Replace
it with the real group before deploying. Until then, a group that does not
exist matches nobody, so everyone gets Access denied. That is the safe failure.

Each group is written with where it lives, and in JSON the backslash is doubled:

| Group made in | Write it as | Read by the API as |
| --- | --- | --- |
| Active Directory Users and Computers (domain group) | `BDOM\\Group` | `BDOM\Group` |
| Local Users and Groups on the IIS server (local group) | `.\\Group` | `SERVERNAME\Group` |

A local group only exists on the computer where it was made, so it must be made
on the server that runs the API. Writing a local group as `BDOM\…` never
matches: Windows looks for a domain group of that name, does not find it, and
the user gets `403`.

`appsettings.Development.json` sets `"AllowedGroups": [ "" ]` to switch the
check off for `dotnet run` and the tests. An empty `[]` would not do it: .NET
merges arrays from settings files by position, so an empty array leaves the base
file's groups in place. The blank entry replaces position 0 and blanks are
ignored. If `appsettings.json` ever lists more groups, add one `""` per group in
the Development file.

On IIS, set one environment variable per group (they override the JSON file
and survive a publish), plus the site's origin:

```text
Auth__AllowedGroups__0 = BDOM\DrillingMap_Users
Auth__AllowedGroups__1 = BDOM\Another_Group
AccountFrontendOrigin  = http://10.27.27.140:<frontend port>
```

At startup the API logs the groups it uses, for example
`Website access limited to members of any of these AD groups: BDOM\DrillingMap_Users`.
An empty list logs a warning in Development and an error elsewhere. A missing
`AccountFrontendOrigin` outside Development also logs an error.

## Decision rules

The fallback policy is on whenever at least one group is configured.

| Request | No groups | Groups set |
| --- | --- | --- |
| `GET /api/health` | `200` | `200` |
| `GET /api/me`, anonymous | `401` challenge | `401` challenge |
| `GET /api/me`, signed in | `200`, `isAuthorized: true` | `200`, `isAuthorized` = in any group |
| `/api/exploration-map`, `/api/techno-map`, `/api/Dashboard/*`, anonymous | `200` | `401` challenge |
| The same routes, signed in, in a group | `200` | `200` |
| The same routes, signed in, in no group | `200` | `403` |

`/api/me` answers `200` even for someone outside the groups, so the website
can say who was refused. The routes and their response shapes are unchanged;
only who may call them is new.

## Flow charts

### 1. Windows sign-in handshake

The browser sends Windows credentials on its own only to `localhost` and Local
intranet sites. Other host names must be added to the Local intranet zone (or
an `AuthServerAllowlist` policy).

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser (frontend)
    participant A as Backend API
    participant W as Windows / AD (domain controller)

    B->>A: GET /api/me (no credentials yet)
    A-->>B: 401 + WWW-Authenticate: Negotiate
    B->>W: Get a Kerberos ticket for the API (NTLM if Kerberos is unavailable)
    W-->>B: Ticket for the signed-in Windows user
    B->>A: Same request + Authorization: Negotiate <token>
    A->>A: Negotiate validates the token, builds WindowsPrincipal (user + group SIDs)
    A->>A: AllowedGroupAccess.IsAllowed(user, Auth:AllowedGroups)
    A-->>B: 200 { username, account, domain, displayName, lastVerified, isVerified, isAuthorized }
```

### 2. One API request through the backend

```mermaid
flowchart TD
    R[Request arrives] --> CO[UseCors: answers preflights, adds headers for AccountFrontendOrigin]
    CO --> AU[UseAuthentication: Negotiate reads the Authorization header if present]
    AU --> AZ{Endpoint anonymous?<br/>/api/health, /api/me}
    AZ -- yes --> C1[Endpoint runs<br/>/api/me challenges by itself]
    AZ -- no --> P{Any group configured?}
    P -- no --> C2[Controller runs]
    P -- yes --> AUTH{Authenticated Windows user?}
    AUTH -- no --> E401[401 + WWW-Authenticate: Negotiate<br/>browser signs in and retries]
    AUTH -- yes --> M{IsInRole for ANY allowed group?<br/>nested groups count}
    M -- yes --> C2
    M -- "no (or Windows cannot resolve every group)" --> E403[403 Forbidden]
    C2 --> SQL[SQL as the configured service login]
```

### 3. Group check (`AllowedGroupAccess.IsAllowed`)

```mermaid
flowchart TD
    S[IsAllowed user, groups] --> E{Any non-blank group?}
    E -- no --> T1[true: check is off]
    E -- yes --> A{user authenticated?}
    A -- no --> F1[false]
    A -- yes --> L[For each group]
    L --> I{user.IsInRole group}
    I -- true --> T2[true: stop]
    I -- false --> N{More groups?}
    I -- "throws SystemException<br/>(domain unreachable, bad name)" --> N
    N -- yes --> L
    N -- no --> F2[false]
```

### 4. Frontend access gate

The maps also work offline from their saved copy, so the last answer from the
backend is kept in localStorage (`website-access`) and used while the backend
cannot be reached.

```mermaid
flowchart TD
    APP[App.tsx: useAccessCheck] --> CW[checkWebsiteAccess]
    CW --> ID[loadAccount<br/>GET /api/me, credentials: include]
    ID -- answered --> SAVE[Save answer in localStorage]
    SAVE --> ST{isAuthorized?}
    ST -- yes --> AL[allowed: show the app]
    ST -- no --> DN[denied: Access denied page]
    ID -- "offline / 401 / error" --> CA{Saved answer?}
    CA -- yes --> ST
    CA -- no --> UV[unverified: Access denied page with Check again]
    AL -. every 60 s .-> CW
    UV -. every 10 s .-> CW
```

## Operations

**Add or remove a group.** Edit `Auth:AllowedGroups` (or the IIS environment
variables), then recycle the app pool. The startup log shows the list in use.

**Add a user to a group.** Membership is read from the Windows login token, so
the user must sign out of Windows and back in (locking and unlocking the PC is
not enough). Until then the old membership applies.

**IIS.** Keep both Windows Authentication and Anonymous Authentication on for
the API site. Anonymous must stay on so `/api/health` and CORS preflights work;
the API itself challenges everything else.

**Troubleshooting**

| Symptom | Likely cause |
| --- | --- |
| Group member gets Access denied / `403` | Has not signed out of Windows since being added; group written without `DOMAIN\`; typo in the group name; the placeholder group is still configured |
| Member of a group made in Local Users and Groups gets `403` | Group written as `BDOM\Group`; write `.\Group` and make the group on the IIS server itself |
| What did the server decide? | The log has a `<user> is not in any allowed group (…)` warning for each refusal, listing the exact group names checked; `Group … could not be resolved` appears when Windows fails to look a group up |
| Everyone gets in | `Auth:AllowedGroups` is empty in the settings the server actually uses (check the startup log) |
| Every page shows "Can't verify your Windows account", and the browser console shows CORS errors | `AccountFrontendOrigin` is missing or does not match the site's origin exactly |
| Browser shows a login prompt, or `401` never turns into `200` | Site is not in the Local intranet zone; IIS Windows Authentication is off |
| `401` on IIS for everyone | Windows Authentication disabled on the site. Keep both Windows and Anonymous Authentication on in IIS |

## Testing

Backend unit and route tests are in `tests/backend.Tests/Auth/AllowedGroupAccessTests.cs`.
TestServer cannot run Negotiate, so `ApiFactory` swaps in `TestAuthHandler`:
a request with `X-Test-User: BDOM\jsmith` and
`X-Test-Groups: BDOM\DrillingMap_Users` is signed in as that user with those
groups. A cached empty Exploration Map list stands in for the database. The
frontend gate is tested in `frontend/tests/accessCheck.test.jsx`. Run everything
with `.\check.ps1` from the repo root, or just these:

```bash
dotnet test tests/backend.Tests
cd frontend && npx vitest run tests/accessCheck.test.jsx
```

Locally, `.claude/launch.json` has two backend profiles: `backend-group-member`
(`Auth:AllowedGroups:0=BUILTIN\Users`, you are let in) and
`backend-not-member` (`BUILTIN\Backup Operators`, you see Access denied).
Without VPN the data routes then answer `500` from SQL, which still shows that
the access check let the request through.
