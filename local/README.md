# local/ — git-ignored, local-only data

Everything in this folder is ignored by git except this README and
`*.example.yaml` templates (see `.gitignore`).

`territory-cases.local.yaml` holds **real, unreviewed** territorial-pressure
cases copied by hand from the Notion research page
"Territorial pressures & struggles — research and prototype". It is read **only**
by `astro dev` (see `src/lib/territory/adapter.ts`); `astro build` never opens it.

Start from `territory-cases.example.yaml`. Do not commit the local file, do not
paste it into issues/PRs, and do not run the dev server with `--host` on an
untrusted network while it is present.
