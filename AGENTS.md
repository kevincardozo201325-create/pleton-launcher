# PLETON — agent notes

## Version and desktop refresh

Whenever you make a code change:

1. Bump the patch version in `package.json` and `package-lock.json`, for example:

```powershell
npm version patch --no-git-tag-version
```

2. Run:

```powershell
npm run desktop:update
```

This compiles the launcher, packages the new version, copies the new `app.asar`
into `%LOCALAPPDATA%\Programs\PLETON`, and refreshes the `PLETON.lnk` shortcut on
the desktop. The installed desktop app's displayed version must match the new
version. Do not ask the user to reinstall manually.

## Interface changes

Read `docs/IA-SLOP.md` and `DESIGN.md` before changing the interface, and run the checklist in `DESIGN.md` before you finish.
