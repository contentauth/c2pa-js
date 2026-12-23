# Recovering missing c2pa-node binaries

The Release workflow normally builds native binaries after publishing a new
`@contentauth/c2pa-node` version. Re-running the entire workflow after npm
publication does not rebuild binaries, because Changesets has nothing to publish.

To recover missing binaries without publishing another npm version:

1. Open **Actions > Release > Run workflow** on GitHub.
2. Select **main** so the workflow includes the manual rebuild mode.
3. Enter the already-published version, such as `0.9.10`, without a `v` prefix.
4. Select the missing native target, or **all** to build every supported target.
5. Click **Run workflow**.

The workflow checks out the exact `@contentauth/c2pa-node@<version>` tag, verifies
the version on the public npm registry, and uploads binaries to that version's
existing GitHub release. It does not publish npm packages or documentation.
Existing release assets are left unchanged; selecting **all** still builds those
targets but skips their uploads.

To repair an incompatible existing binary, select its target and enable
**replace-existing**. The workflow builds the replacement before
replacing that asset; the default still preserves existing assets.

Linux binaries are built on Ubuntu 24.04. Linux build caches include this
baseline so newer runner images cannot supply incompatible cached output.

Leaving the version empty preserves the manual documentation-only workflow.

## Publication visibility retries

An npm publication can take several minutes to become visible after Changesets
reports success. Native binary verification and documentation reconciliation
both check immediately, then use exponential backoff starting at 5 seconds and
capped at 120 seconds. There are 11 checks with 12 minutes 35 seconds of total
sleep, plus the time spent on registry requests.

If the expected publication is still unavailable, verification fails explicitly:
native binaries are not built or uploaded, and documentation promotion does not
proceed.

## Dry runs (verification without upload)

To verify a rebuild before uploading release assets, enter a version and enable
**dry-run**. The workflow still checks out the release tag, verifies npm
availability, builds and packages the binary, and looks up the existing GitHub
release, but skips the upload step. Dry runs do not modify release assets.
Before merging workflow changes, select the feature branch instead of **main**;
the binary source still comes from the specified release tag.
