#!/bin/sh
# The browser of the tests: it writes down the addresses that it is asked to open.
echo "$1" >>"$BROWSER_OPENED"
