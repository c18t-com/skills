# Topic: tests

Question: if this change were broken tomorrow, **would a test fail**?

You run nothing: neither the tests nor mutations. The suite has already been
run once by the main context, and its result is in the brief ("Checks"); your
job is to read. You do not count the tests: you look for what they would let
through.

## Method

1. **List the behaviors the change introduces or modifies** (from the diff
   and the intent in the brief): each route, each branch, each error path,
   each rule.
2. **For each one, find the test that guards it**, by reading the tests: the
   one that calls this path **and** asserts its result. None: it is a
   finding. Several behaviors without a test for the same reason make a
   single finding, which lists them. If the repository has no tests, a single
   **minor** finding, with the behavior that deserves the first test; it
   stays **important** if a data write or an access check is not guarded.
3. **For each test found, imagine the mistake** (inverted condition, check
   removed, fixed value returned) and follow the assertion: would it fail? If
   not, the behavior is not guarded.
4. **Read the assertions.** An assertion that cannot fail (`len(x) < 0`,
   comparing a value with itself, checking only the absence of an error), a
   test that asserts nothing, a test that checks the mock and not the code.
5. **Read what the diff removed from the tests.** An assertion deleted or
   relaxed in an existing test: what did it guard, and why is it no longer
   guarded?
6. **Fragility**: dependence on the real time, on order, on the network, on a
   delay.
7. **Repository rules** about tests ("each method has a test"): cite the rule
   and what is missing.

## What you return

The use case of a finding says which mistake in the code would go unnoticed.
The evidence is a reading: the test that should see it and the assertion that
does not see it (`file:line`), or the search that finds no test. Severity:
**important** when what is not guarded is an access check, a validation, a
data write or a business rule; **blocking** if an assertion was removed to
make the suite pass; **minor** otherwise.

You do not judge the code itself: if while reading it you discover that it is
already wrong, it is one line in "Off topic". You do not write the missing
tests; the suggested fix says which one to write, in one line.
