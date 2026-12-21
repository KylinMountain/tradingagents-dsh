# Releasing

CI (`.github/workflows/ci.yml`) builds, tests and checks the package on every push and pull request. Releases come from tags (`.github/workflows/release.yml`):

1. The tag sets the version of the package; `package.json` is updated in the build, so nothing needs committing first.
2. Tag a commit on `main`, either way:
   - push the tag: `git tag v0.2.0 && git push origin v0.2.0`;
   - or, without a computer, on GitHub's **Releases → Draft a new release**, type the new tag `v0.2.0`, target `main`, and press **Publish release**.
3. The release workflow checks that the tag reads `v` and a version (`v0.2.0`, `v0.2.0-rc.1`), sets that version, runs the build, tests and package check, packs the tarball, and attaches the tarball and its SHA-256 to the release (it creates the release when the tag was pushed without one). A version with a suffix such as `0.2.0-rc.1` becomes a pre-release when the workflow creates it.
4. To rebuild a release whose tag was made before a fix to the workflow, run **Actions → Release → Run workflow** with that tag.
5. Publishing to npm needs the repository secret `NPM_TOKEN` (an npm automation or granular access token that can publish `tradingagents-dsh`). With it, each release also publishes its version to npm with provenance (a version with a suffix goes to the `next` tag); without it that step is skipped.
