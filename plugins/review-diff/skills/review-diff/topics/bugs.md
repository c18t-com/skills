# Topic: bugs

Question: where does this change do **something other than what it means to
do**?

## Method

Take each added or modified function and run it in your head with the inputs
its author did not have in mind:

- **Zero and missing values**: nil, empty string, empty list, zero, zero
  date, optional field not provided. A comparison on a missing value often
  gives "true" by accident.
- **Boundaries**: first and last element, exactly the limit, one more,
  negative, overflow.
- **Errors**: an ignored error (`_`, empty `catch`, unread return value), an
  error path that carries on as if nothing had happened, an error translated
  into the wrong return code.
- **Shared state**: a variable read and written by several requests or
  goroutines without a lock, a shared structure modified in place, a cache
  never invalidated. Also outside memory: a read then a write separated by a
  wait, with no transaction or constraint, and an operation that can be
  replayed (retry, message received twice). Give the two calls and their
  order, not a theoretical race.
- **Conditions**: `&&` for `||`, forgotten negation, order of the tests,
  missing case in a `switch`.
- **Resources**: file, connection or lock not released on some path.
- **Assumptions**: what the code assumes about its callers or its data and
  that nothing guarantees.

**Regressions in the checks.** If the brief marks a check "REGRESSION" or
"also failed on the previous version", read its outputs and, for each test
that passed before and fails after, find the line of the change that breaks
it: it is a **blocking** finding, whose evidence is the test itself. Also say
whether it is the code that is wrong or the test that describes a behavior
the intent in the brief changes on purpose.

Then **describe the reproduction**: the exact input, the calls in order, the
wrong result expected. The verifier will write the test from these lines; for
shared state, tell them to use the language's detector (`go test -race`).

## What you return

The use case of a finding is a specific input and the wrong result obtained,
next to the result expected according to the intent in the brief.

What is not a bug, and that you leave to the other topics: a case the author
chose not to handle (limitations), a behavior changed on purpose (behavior),
a vulnerability (security), a weak test (tests). One line in "Off topic" is
enough.
