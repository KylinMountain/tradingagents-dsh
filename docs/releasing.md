# Releasing

CI (`.github/workflows/ci.yml`) builds, tests and checks the package on every push and pull request. Releases come from tags (`.github/workflows/release.yml`):

1. The tag sets the version of the package; `package.json` is updated in the build, so nothing needs committing first.
2. Tag a commit on `main`, either way:
   - push the tag: `git tag v0.2.0 && git push origin v0.2.0`;
   - or, without a computer, on GitHub's **Releases → Draft a new release**, type the new tag `v0.2.0`, target `main`, and press **Publish release**. This pushes the tag, so the workflow runs once either way. A release published for a tag that is already there starts nothing: use step 4.
3. The release workflow checks that the tag reads `v` and a version (`v0.2.0`, `v0.2.0-rc.1`), sets that version, runs the build, tests and package check, packs the tarball, and attaches the tarball and its SHA-256 to the release (it creates the release when the tag was pushed without one). It attaches the same file again as `tradingagents-dsh.tgz`, so that `https://github.com/KylinMountain/tradingagents-dsh/releases/latest/download/tradingagents-dsh.tgz` is always the latest release that is not a pre-release. A version with a suffix such as `0.2.0-rc.1` becomes a pre-release when the workflow creates it.
4. To rebuild a release whose tag was made before a fix to the workflow, run **Actions → Release → Run workflow** with that tag.
5. Publishing to npm uses trusted publishing: npm accepts the `release.yml` workflow of this repository by its OIDC identity, so the repository stores no npm token (npm ends direct publishing with tokens that skip 2FA on 2027-02-28). Once it is set up, each release also publishes its version to npm with provenance (a version with a suffix goes to the `next` tag). While `tradingagents-dsh` is not on npm the step is skipped. To set it up, once:
   1. Publish the first version by hand, because a trusted publisher is set in the settings of a package that exists: download the tarball of a release, run `npm login`, then `npm publish tradingagents-dsh-<version>.tgz --access public` and enter the 2FA code.
   2. On npmjs.com open the package's **Settings → Trusted publishing**, choose **GitHub Actions** and enter user `KylinMountain`, repository `tradingagents-dsh`, workflow `release.yml`, no environment, and allow `npm publish`.
   3. Make a release within 2 days: a new trusted publisher expires unless a publish confirms it in that time. One that expired is deleted and added again.
