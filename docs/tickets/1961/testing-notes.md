# Testing Notes — #1961

## Manual testing

Tested manually on `/search`. The text looks fine.

- Pressing Continue with no court entered shows the "There are no matching results" block.
- Pressing Continue with text that does not match a court shows the same block.
- The "Double check your spelling" and "Find a court or tribunal using A to Z" bullets are indented from "You can:".
- The A to Z link goes to `/courts-tribunals-list`.
- Welsh content (`?lng=cy`) displays correctly.
