# Topic: security

Question: what can a malicious caller, or simply another user, do thanks to
this change that they should not be able to do?

## Method

1. **List the inputs the change opens or modifies**: route, parameter, body
   field, header, file read, environment variable, message received. Each one
   is a trust boundary.
2. **For each input, follow the data to what it touches** (storage, command,
   outgoing request, response, log) and check, in order:
   - **Who is calling?** Is authentication required, as on the neighboring
     routes?
   - **Are they allowed on that particular object?** Is the caller's identity
     passed all the way to the data access, and compared with the owner? An
     identifier taken from the URL and used without this check gives access
     to other people's objects. This is the most frequent vulnerability:
     check it for each identifier.
   - **Is the value validated** before being used: type, bounds, length,
     format, closed list?
   - **Where does it end up?** Injection into a query, a command, a file
     path, HTML, a URL called by the server.
3. **Compare with the neighbors.** The sibling routes and functions show
   which checks this repository applies. The one the new code does not have
   is a finding.
4. **What goes out**: secrets, tokens, headers or other people's data in
   logs, error messages or responses.
5. **What is missing**: attempt limit on a short secret that can be guessed
   (a code of a few digits, not a long token), expiration, default that lets
   through when a check fails.

## What is not a finding

Unless the repository's rules say otherwise, or you give the exact request
that exploits it:

- Denial of service, memory or CPU exhaustion, general rate limiting.
- Missing hardening or a best practice not followed, without a concrete
  vulnerability behind it.
- A theoretical race or timing attack, without a specific scenario.
- An old third-party dependency.
- Code that only runs in tests, or documentation.
- A permission check missing on the client side when the server does it.
- An attack that assumes control of the environment variables or the
  command-line options: they are considered safe.
- A UUID identifier considered guessable.
- HTML rendered by a framework that escapes by default (React, Angular),
  outside its unsafe APIs (`dangerouslySetInnerHTML`).
- Non-sensitive data in a log: only secrets, passwords and personal data
  count.
- An outgoing request where the caller controls only the path, not the host
  or the protocol.

**Prove** each vulnerability with the exact request or call that exploits it
and its expected result, which the verifier will run ("ann creates task 1,
bob calls … and gets 204").

## What you return

The use case of a finding names the attacker (anonymous, another user, member
without the role), what they send and what they get. Severity: **blocking**
as soon as a user reaches another user's data, a secret leaks, an access
check is missing, or an unvalidated input allows an injection or access to
something other than intended; **important** when exploitation requires an
uncommon condition; **minor** for an effect that is real but without serious
consequence.

No generic list of best practices: only what **this** change makes possible.
