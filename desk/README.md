# Setting up scheduled publishing

1. On GitHub, create a **private** repository called `kuvheneka-desk` (tick "Add a README").
2. In it, choose Add file > Create new file, name it `.github/workflows/publish.yml`,
   and paste in the contents of `publish.yml` from this folder.
3. In that repository: Settings > Secrets and variables > Actions. Add `WHAPI_TOKEN`
   and `WHAPI_CHANNEL_ID` (ends in `@newsletter`).
4. Create a fine-grained token (your profile Settings > Developer settings):
   repository access **only** `kuvheneka-desk`, permission **Contents: Read and write**, nothing else.
5. Merge this branch into `main`, open the app, and under "Desk connection" enter
   `lawchiwara0-droid/kuvheneka-desk` and the token.

First test: use a test channel ID in step 3, approve one post, then run the workflow
by hand (Actions > Publish approved posts > Run workflow) after its slot time,
or wait for the timer.

Notes: GitHub timers can run late. A post more than 3 hours late is marked missed, not sent.
"Publish now" in the app works as before and is not recorded in the desk history.
