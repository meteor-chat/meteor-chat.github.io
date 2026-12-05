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

## Access control model (Task 6)

- The first peer in an empty room becomes host. The host key is the private session id, so the host regains control after a refresh and skips the PIN.
- The host can switch the room between `open` and `pin` with a `set-access` message. A PIN is 4 to 8 digits and is stored only as a salted SHA-256 hash in Durable Object storage, so it survives hibernation and is never broadcast.
- A joiner in a PIN room stays pending. A pending socket is hidden from the peer list, receives no broadcast, and cannot relay signaling. It may only send `auth`. The PIN travels in that message and not in the URL, so it stays out of access logs.
- Limits: 3 wrong PINs close the socket with 4004, 10 wrong PINs per minute lock the whole room with 4006, at most 8 pending sockets, and a pending socket that never authenticates is dropped after 60 seconds.
- When the host leaves, the longest present peer is promoted. When the room empties, access resets to `open`.
- A PIN only gates new joiners. Peers already inside stay.

## Waiting room (Task 7)

- The host can set access to `approval`. A joiner then receives `waiting` and stays pending, and only the host receives a `knock` with the joiner id, sanitized name, and device.
- The host answers with `admit` or `deny`. Only the host may decide. A pending socket cannot admit itself, and an `auth` message is ignored in approval mode.
- `deny` sends `DENIED` and closes with 4004. A knocker who leaves or times out after 60 seconds triggers `knock-cancel` to the host.
- Switching modes re-gates everyone waiting: `open` admits them, `pin` asks them for a PIN, and `approval` turns PIN prompts into knocks.
- A host who refreshes, or a newly promoted host, receives every outstanding knock again.
- Meteor Control and TableSync share the `MeetRoom` Durable Object but never send `set-access`, so their rooms stay open.
- A knocker may wait 120 seconds. A PIN prompt still times out after 60 seconds.
- A guest who was admitted by PIN or by the host is remembered by session id, so a page refresh does not ask again. The list is cleared when the host changes access or when the room empties. Only peers who are still inside at the moment of the change keep their pass.

## Client UI (Task 8)

- A full screen gate covers the call while a joiner waits. In PIN mode it shows a PIN field, validates 4 to 8 digits locally, and reports a wrong PIN without closing. In approval mode it shows a waiting state. Both have a cancel button.
- The People panel has an access section with three modes: open, approval, and PIN. Only the host can press them. Other peers see the current mode and the host name.
- The host sees a waiting list with admit and deny buttons, and the People button shows the number of people waiting.
- The header shows a badge when the room is not open. The people list marks the host.
- All peer supplied text in these views is set with `textContent`. Tests confirm that a name like `<img onerror>` renders as text.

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
