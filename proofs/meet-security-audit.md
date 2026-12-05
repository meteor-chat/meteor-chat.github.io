# Online Meet Security Audit

Scope: the Online Meet feature only. Signaling runs through the `MeetRoom` Durable Object. Endpoints are `/api/meet/ice` and `/api/meet/room/*`. Client code lives under `src/meet/`.

The DVWA vulnerability catalogue is used only as a mapping framework to decide which vulnerability classes apply to this worker plus WebRTC architecture. Classes that cannot apply here are excluded on purpose.

## Findings

| ID | Finding | DVWA class | Severity | Status after hardening |
| --- | --- | --- | --- | --- |
| F1 | `/api/meet/ice` has no origin check and returns TURN username and credential when TURN is configured | Cryptography, Authorization Bypass, info exposure | High (only when TURN is set) | Task 2 adds origin check, Task 3 makes TURN credentials ephemeral |
| F2 | Room access is know-the-code only. No password, PIN, token, or waiting room. Codes as short as 3 characters pass `ROOM_CODE_PATTERN`. No rate limit on join or enumeration | Brute Force, Authorization Bypass, Weak Session IDs | High | Task 4 rate limit plus minimum code length, Task 6 PIN, Task 7 waiting room |
| F3 | SDP and ICE payloads are relayed verbatim with only a type check and the 65 KB frame cap. No per-message rate limit | Injection in signaling, DoS | Medium | Task 4 connect limit, Task 5 message rate limit plus per field size cap |
| F4 | The non WebSocket GET on a room returns a live participant count, a presence oracle | Info exposure | Low | Reduced by Task 2 origin scope and Task 4 limits |
| F5 | XSS surface for peer names and chat | XSS DOM, Reflected, Stored, Open Redirect | Already safe | Regression tests added in Task 1 |
| F6 | `media-state` and `hand` broadcast the full private attachment, including the session id `sid`. Any peer who learns another peer's `sid` can connect with it and force the victim out of the room through the reconnect dedupe | Weak Session IDs, Authorization Bypass | Medium | Fixed in Task 5: only public fields are broadcast |

## Excluded DVWA classes and why

- SQL Injection and Blind SQL Injection: the Meet path issues no SQL. State lives in WebSocket attachments, not a relational database.
- Command Injection: the worker never shells out.
- File Inclusion and File Upload: no file path parameters and no upload endpoint in the Meet path.
- Insecure CAPTCHA: no CAPTCHA step exists.
- CSP form bypass: handled at the headers layer, not specific to Meet forms.

## Evidence pointers

- `worker/index.js`: `/api/meet/ice` routed before any origin check, `/api/meet/room/*` guarded by `isAllowedOrigin`.
- `worker/meet-room-core.js`: `getIceServers` sources TURN from env, `handleIceRequest` returns it verbatim, `ROOM_CODE_PATTERN` accepts 3 character codes, no rate limiting, verbatim SDP and ICE relay in `webSocketMessage`.
- `worker/proxy-http.js`: `isAllowedOrigin` is the only access control on the room endpoint.
- `src/meet/meet-utils.js`: `appendSafeLinkedText` renders chat with http and https only links and plain text nodes, `sanitizeDisplayName` is applied server side.

## Verification

Findings are pinned as executable tests in `tests/meet-security.test.js`. As each hardening task lands, the matching test flips from documenting the current weak behavior to asserting the hardened behavior.
