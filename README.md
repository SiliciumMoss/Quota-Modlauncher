# Quota

**A mod manager for Lethal Company.** Find mods, keep modpacks for different crews, share them in one click, and fix things when a mod breaks your game.

![Installed](docs/screenshots/01-installed-dark.png)

| | |
|---|---|
| ![Who needs each mod](docs/screenshots/60-installed-who-needs-dark.png) | ![Changes from a followed modpack](docs/screenshots/67-follow-review-dark.png) |
| ![Content](docs/screenshots/50-content-bestiary-dark.png) | ![Troubleshoot](docs/screenshots/32-troubleshoot-dark.png) |
| ![First-time setup](docs/screenshots/77-setup-modpacks-dark.png) | ![Quota in German](docs/screenshots/80-de-installed-dark.png) |

## Get started

1. Download **Quota-Setup.exe** from the [latest release](https://github.com/SiliciumMoss/Quota-Modlauncher/releases/latest) and run it. No admin rights are needed. On Linux or Steam Deck, use the `.AppImage`.
2. A short setup finds Lethal Company, lets you pick a language and a look, and brings over your r2modman modpacks if you have any.
3. Open **Browse**, pick some mods, and press **Play modded**.

> **Windows says "Windows protected your PC"?** Quota isn't signed with a paid code-signing certificate yet, so Windows SmartScreen doesn't recognise it. Click **More info**, then **Run anyway**. You'll only see this when installing; updates install without it.

Quota keeps itself up to date and tells you when a new version is ready.

## What you can do

### Find and install mods
- Browse every Lethal Company mod on Thunderstore, with readmes, changelogs and every version.
- Anything a mod needs is installed with it. You see the full list before anything downloads.
- Mods with updates get an arrow. Before updating, Quota shows what changed so you can decide.
- Optionally connect your Nexus Mods account for texture, sound and model replacers.

### Keep separate modpacks
- Make a modpack for each crew or play style, each with its own mods, settings, cover image and notes.
- Put a **desktop shortcut** to any modpack on your desktop: one click starts the game with exactly those mods.
- Pick which game version a modpack is for. Quota warns you when your game doesn't match, and can install only mod versions made for that game version.

### See what's in a modpack
- The **Content** tab lists every creature, moon, item and cosmetic in your modpack, the base game's and the ones mods add.
- Click any entry for its stats, where it shows up, and a 3D model you can spin around.

### Play together
- **Who needs it**: every mod is marked as needed by everyone, only the host, or just you, so you know what your crew has to install. Comparing modpacks tells you which differences would stop you playing together.
- **Follow a crew's modpack**: paste a Thunderstore modpack link, or a link to a modpack file. When the host changes it, Quota shows what changed and updates yours with one click.
- **Publish to Thunderstore**: put your modpack on Thunderstore so anyone can install it, in Quota or r2modman, and your crew can follow it.
- **Share a modpack** as a single file. Your friends open it and Quota downloads everything, including your settings and cover image. Share codes also work, and they open in r2modman too.
- **Compare** your modpack with a friend's to see exactly what's different, then make yours match in one click.
- **Export a modlist** for Discord or a spreadsheet, with names, authors, versions and links.

### Fix problems
- **Report a problem** saves the logs, crash explanation and modlist in one zip to post on Discord or GitHub. Your user folder and any keys are left out.
- **Health check** catches missing dependencies, conflicts, duplicate files and mods built for another game version before you launch.
- **Troubleshoot** reads your last game session and explains in plain words what went wrong and which mod caused it, with a button to fix it.
- **Find the broken mod** switches half your mods off, asks whether the problem still happens, and narrows it down to the one mod responsible in a few launches.
- **History** saves a snapshot before every change. Something broke after an update? Go back to how it was.
- **Live game console** shows the mod loader's output inside Quota while you play.

### Make your own fixes
- **Export for editing** packs any mod with its settings, the relevant log lines and instructions, ready for you or an AI assistant to fix.
- Add the fixed version under **Custom mods**, and Quota swaps it in. Custom mods are marked in shared modpacks, so friends know to add the same file.

### Tweak settings
- Edit mod settings with switches and dropdowns instead of text files.
- See every setting you changed, compare settings between modpacks, and save favourite setups as **presets** to reuse or share.

### Keep track
- Add a **note** to any mod, like why it's there or which version works.
- **Don't update** a mod: pin it to the version that works, and Update all skips it.
- **Back up everything**, all modpacks, custom mods, presets and settings, into one small file, and restore it on a new computer.

### Make it yours
- In English, German, French, Spanish, Brazilian Portuguese, Polish and Russian.
- Thirteen themes, light and dark, plus a highlight color of your choice.
- Interface sounds with a volume slider, a startup screen, and a short tour on first launch.
- **Steam Deck**: bigger controls, full controller navigation, and one-click setup of the launch option mods need under Proton.
- Choose which drives hold your modpacks and downloads, and free up space with one click.

## Questions

**Does it work with my r2modman modpacks?** Yes. The setup finds your r2modman modpacks and brings them over, and you can import r2modman exports and share codes at any time. Quota's share codes and published modpacks work in r2modman too.

**How does Quota know who needs a mod?** From the categories mod authors pick on Thunderstore, such as client-side or server-side, and from the libraries a mod uses. It's a good guide, but it's only as accurate as the author's labels.

**What do I need to publish to Thunderstore?** A Thunderstore team and a service account token from the team's settings page. Quota stores the token encrypted on your computer.

**Where are my mods stored?** In Quota's own folder, separate from the game, so your game files stay clean. You can see and change the location in Settings → Storage.

**A mod broke my game. What now?** Open **Troubleshoot**. If the cause isn't obvious, use **Find the broken mod**, or go back to a working state in **History**.

**How does the Content tab know what my mods add?** Quota adds a small helper mod, Quota Content Scanner, to the modpack. The next time you're on the ship, it lists what the game has loaded and saves models and pictures from your own game files. Nothing is uploaded, and the helper is left out of anything you share.

## Building from source

```bash
npm install
npm start          # run Quota
npm run demo       # run with sample data, no internet needed
npm test
```

---
Quota is a fan project. It isn't affiliated with Zeekerss, Thunderstore, Nexus Mods or Valve, and it ships no game assets.
