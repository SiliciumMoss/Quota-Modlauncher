# Quota: a Lethal Company mod manager

An unofficial, open-source mod manager for **Lethal Company**, inspired by r2modman.

![Installed](docs/screenshots/01-installed-dark.png)

| | |
|---|---|
| ![Troubleshoot](docs/screenshots/32-troubleshoot-dark.png) | ![History](docs/screenshots/29-history-dark.png) |
| ![Browse](docs/screenshots/11-browse-light.png) | ![Game console](docs/screenshots/22-console-docked-dark.png) |

## Features

**Finding and installing**
- Detects Steam and the game automatically (registry, every Steam library, Flatpak/Snap on Linux), or you can set the paths yourself.
- Browse Thunderstore in a grid or list, with search, sort and categories, plus the readme, changelog and version history of each mod. You can install any version.
- Dependencies are resolved automatically, and the full install plan is shown before anything downloads.
- Outdated mods get an update arrow, and **Update all** handles them in one go.
- Optional **Nexus Mods** tab (needs your API key). Premium accounts download directly; free accounts use the website's “Mod manager download” button, and Quota handles the `nxm://` link.

**Modpacks**
- Separate modpacks, each with a cover image, notes and a target game version.
- **Desktop shortcut per modpack**: the shortcut starts Lethal Company with that modpack directly. Quota only opens if the health check finds a problem.
- **Share as a `.quotapack` file**: mods with exact versions, configs, cover, notes and enabled states. Opening the file rebuilds the modpack and downloads everything. It also opens in r2modman if you rename it to `.r2z`.
- **Share codes** through Thunderstore, compatible with r2modman.
- **Export a modlist** as Markdown, CSV, plain text or JSON, with name, author, version, latest version, enabled state, source and link. A JSON modlist can be imported back as a modpack.
- **Compare** the current modpack with another modpack, a modlist file, an `.r2z` or a share code. You see what's missing, what's extra, version differences and enabled-state differences, then tick the changes you want and click **Make it match**.

**Custom mods**
- A **Custom mods** library for mods that aren't on Thunderstore. Add a mod zip, a single plugin DLL or a folder, then install it into any modpack.
- **Export for editing** on any installed mod produces a kit: the mod as installed, its config, the relevant lines from the last game log, and a README telling a person or an AI agent how to fix and repackage it. Add the fixed zip back and Quota recognises it as an edit of the original and offers to swap it in.
- Modlists, `.quotapack` files and Compare all mark custom mods, with a fingerprint of the exact build. Friends who don't have the file see it under **Waiting for files**; once they add it, every modpack waiting for it installs it automatically. You can also bundle custom mods inside a `.quotapack`, but only do that with mods you're allowed to share.

**When something breaks**
- **History and rollback**: a snapshot is saved before every install, update, uninstall, import and comparison, covering mods, versions, enabled states and configs. You can see what changed since any snapshot and restore it with one click (restoring is undoable too).
- **Troubleshoot → What went wrong** reads the last game session and explains each problem in plain language, grouped by the mod that caused it: missing dependencies, mods built for another game version, failed code patches, bugs and multiplayer sync errors. Each one comes with a fix you can click: update, try another version, disable, or export for editing.
- **Troubleshoot → Find the broken mod** switches half the mods off, asks whether the problem still happens, and repeats until one mod is left. It takes about 5 launches even with 30 mods, and everything is switched back afterwards.
- **What's new before updating**: before updating, each mod shows its changelog for the versions you'd skip, and you choose which updates to apply.

**Keeping it working**
- **Game version check**: works out your installed version (from the Steam branch or the update date) and warns you when the modpack targets a different one. An optional **version lock** installs only mod releases that existed for that game version.
- **Health check**: flags missing, disabled or outdated dependencies, a missing BepInEx, deprecated mods, mods older or newer than the target version, duplicate DLLs, incompatibilities that mods state in their descriptions, conflict lists (your own, or a shared one from a URL), and load errors from the last game session. It can fix many of these with one click, and it runs automatically before each launch.
- **Live game console**: a green phosphor terminal that slides up when you start the game, replacing BepInEx's separate console window. It counts errors and warnings, has filters and find, can pause, and can pop out into its own window (optionally kept on top).
- **Logs**: BepInEx, Unity `Player.log` and Quota's own log, with level filters. You can switch BepInEx's console and log levels per modpack.
- **Config editor**: BepInEx `.cfg` files become toggles, dropdowns and fields, with descriptions and defaults. A raw text mode is available too.
- **Changed from defaults** lists every setting you changed, and you can reset any of them. **Compare** shows the settings that differ between two modpacks and copies the ones you pick. **Presets** save a set of settings (say “Hard mode”), apply it to any modpack, or share it as a file.

**Comfort**
- Eight themes (Steel, Concrete, Midnight, Rust, Facility, Paper, High contrast, or follow the system) and a highlight color of your choice: eight presets or any custom color. Compact density and text size options too.
- Subtle interface sounds, synthesized live, with a volume slider. A startup animation, and a short guided tour on first launch that you can replay from Settings.
- Choose where the catalog cache, downloads, custom mods and modpacks are stored. **Free up space** removes downloads nothing uses, unfinished downloads, old logs and older snapshots.
- **Updates itself**: Quota checks this repository's releases on startup, shows the release notes, then updates and restarts.

**Steam Deck and Linux**
- Detects native, Flatpak and Snap Steam, and launches through the right one.
- Sets the Proton launch option that BepInEx needs (`WINEDLLOVERRIDES="winhttp=n,b" %command%`) for you, and backs up Steam's settings file first.
- **Deck mode** gives bigger text and buttons, and turns on automatically on a Steam Deck. **Controller navigation**: D-pad or stick to move, A to select, B to go back, LB/RB to switch pages, Start to play, View for the game console.

## Install

Run `Quota-Setup-<version>.exe`. It installs per user, so no admin rights are needed. You can choose the folder and opt in to a desktop shortcut, `nxm://` link handling and opening `.quotapack`/`.r2z` files with Quota. The uninstaller can keep or remove your modpacks.

## Develop

```bash
npm install
npm start            # real mode
npm run demo         # offline sample catalog, no network needed
npm test             # core logic tests
npm run screenshots  # regenerate docs/screenshots (demo mode)
npm run dist:win     # build dist/Quota-Setup-<version>.exe (uses NSIS, no Wine needed)
```

### Releasing an update
1. Bump `version` in `package.json` (for example 1.1.0 to 1.2.0) and commit.
2. `git tag v1.2.0 && git push --tags`
3. GitHub Actions builds `Quota-Setup-1.2.0.exe` and `Quota-1.2.0.AppImage` and publishes them as a release. Write the release notes on GitHub; Quota shows them in its update dialog.

Installed copies find the new release on their next start. On Windows the update installs silently and Quota restarts. AppImages replace themselves.

---
Quota is a fan project. It isn't affiliated with Zeekerss, Thunderstore, Nexus Mods or Valve, and it ships no game assets.
