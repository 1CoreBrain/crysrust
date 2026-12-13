# Preparing a stable release

1. Update the workspace version in `Cargo.toml`, the frontend version in `package.json`, the Tauri version in `src-tauri/tauri.conf.json`, the lockfile, and [the bilingual release notes](../../release_notes.md).
2. Run `cargo test --workspace --locked`, `pnpm build` and `cargo run --locked -p crysrust-release -- vX.Y.Z` with the intended tag. Check all three CI platforms on the release commit. Keep the updater signing key compatible with installed clients.
3. Test a clean installation and a signed upgrade from the previous stable version in an isolated environment. Check the active language, saved application preferences, re-launch, file import and both simulations.
4. **Pushing a stable version tag starts automatic publication.** The workflow checks the versions and creates or reuses an unpublished draft. Windows, Linux and both macOS architectures upload to that draft. The final job checks the presence of nine packages, verifies seven updater signatures against the configured key and signed version, and writes a single manifest. DMG presence is checked separately from the signed macOS update archives.
5. A successful tag push publishes the verified draft and runs the OSS mirror. Manual dispatch on an existing unpublished stable tag stops at the draft. Existing public releases cannot be overwritten by this workflow. A failed draft can be retried via GitHub Actions.
6. Check both public manifest endpoints and download links after publication. If mirroring fails, rerun the mirror workflow for the current latest published version. Versioned files are retained for recovery. Storage usage grows over time.

The updater signature checks are separate from Windows publisher signing and macOS notarization.
