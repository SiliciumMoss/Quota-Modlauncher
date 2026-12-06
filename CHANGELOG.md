# Changelog

## 1.3.3

### Compare
- **"Make it match" now really removes mods.** Mods installed from a Thunderstore modpack are stored as part of that pack, so Compare treated nearly all of them as libraries and left them unticked. Now a removal is only left unticked if a mod you're keeping still needs it.

### Game version
- **Quota knows about v81 (The Blooming Update).** Your game was shown as v73 because Quota's list of game versions stopped there.
- The list now updates itself from the Quota repo, so a new game update no longer needs a new Quota release.
- Modpacks that targeted the newest version move up to v81 automatically, so a version lock never limits them to mods from before the update.

### Duplicate mods
- **Health check spots the same mod installed twice**, such as an unofficial v81 rebuild next to the original, or two packages shipping the same plugin. It says which one to keep and why, and one click turns the other off.
- **Installing a look-alike asks first.** If you install a mod that looks like one you already have, Quota offers to replace the old one, install both, or cancel.

## 1.3.2

### Content tab
- **No more red boxes on items.** Quota kept showing models from an earlier scan while it was open. Every scan now gets fresh models and pictures, and pictures from older versions of Quota are redrawn.
- **Suits stand upright** on the crewmate instead of lying on the ground. Suits you've already scanned are fixed straight away, without scanning again.
- **More items and furniture come through.** The scanner could make some of the game's locked models unreadable, which is why the flashlight, shotgun, fridge and others were missing. It now reads them without touching them.
- Each scan starts with a clean folder, so nothing from an earlier scan is left behind.

### Three more themes
- **Company**, an olive-drab dark theme; **Dim**, a softer dark theme with less contrast; and **Mint**, a pale green-grey light theme. Sixteen in total.

## 1.3.1

### Content tab
- **Real models for creatures, furniture and moons.** The scanner used to skip any model the game keeps locked, which is most of them, so you saw trigger boxes and radar dots instead. It now reads those models directly from the graphics card and ignores helper objects like triggers, radar dots and scan markers.
- **Suits are shown on a crewmate** instead of as a flat texture sheet.
- **Items show their 3D model** instead of the generic scrap icon most of them share.
- **Moons without a model of their own get a generated planet**, the same one every time.
- Your modpack's content helper updates itself to the new version the next time you start the game, and the content is scanned again once you're on the ship.
- The Content tab is now off for new installs. Turn it on in Settings.

### Fixes
- The setup now appears for everyone who hasn't been through it yet, including people updating from an older version.
- Changing the language during setup no longer closes it, and the language changes straight away everywhere, without restarting.
- Quota starts in English. Pick another language in the setup or in Settings.
- BepInEx no longer opens its own console window next to the game; the log is shown inside Quota. You can still turn the window back on under Logs.
- A console you popped out into its own window can be put back: use the new button in that window, or press Console at the bottom of Quota.
- The progress bar no longer freezes partway through installs, and shows how long the task has been running and how much has downloaded.
- Progress for importing, backing up and publishing now shows up at all.
- Long downloads no longer give up. A download only counts as stuck after 45 seconds without data, and it then continues where it stopped instead of starting again.
- Compare can open `.quotapack` modpack files.

## 1.3.0

### A proper first-time setup
- New players get a short setup instead of a bare welcome: pick a language, check that Quota found your game, choose a theme and highlight color, decide where modpacks and downloads go, and set sounds, Steam Deck mode and the Content tab.
- **Bring your r2modman modpacks along.** Setup finds modpacks from r2modman and the Thunderstore Mod Manager on your computer and recreates them in Quota, with the same mod versions and your settings. Your r2modman files aren't touched.
- Moving from another computer? Pick a Quota backup during setup and everything comes back.
- Every step can be skipped, and you can run setup again from Settings.

### Play together
- **Who needs it.** Every mod is marked as needed by everyone, only the host, or just you, based on how its author labels it and which libraries it uses. Filter your mods by it, and see why a mod got its label.
- **Comparing modpacks** now tells you which differences would stop you playing together, and which don't matter.
- **Follow a crew's modpack.** Paste a Thunderstore modpack link, or a link to a modpack file on Dropbox, Google Drive or GitHub. When the host changes it, Quota shows you exactly what changed, including their settings, and updates yours with one click.
- **Publish to Thunderstore.** Put any modpack on Thunderstore straight from Quota, with your cover as the icon and, if you like, your settings included. Anyone can install it in Quota or r2modman, and your crew can follow it.

### Keep track of your mods
- **Notes** on any mod, for things like "keep this version, the new one breaks X". Notes travel with modpack files.
- **Don't update.** Pin a mod to the version that works; Update all skips it, and you still see that a newer version exists.
- **Back up everything** into one small file: all modpacks, covers, settings, custom mods and presets. Mods are downloaded again when you restore.

### When something breaks
- **Report a problem** puts the game log, Unity log, crash explanation, modlist and Quota's own log into one zip, ready for Discord or GitHub. Your user folder and any keys or tokens are left out, and you choose what goes in.

### In your language
- Quota is now available in **German, French, Spanish, Brazilian Portuguese, Polish and Russian**, alongside English. It follows your system language, or pick one in Settings. Mod names and descriptions stay as their authors wrote them.

### Also
- Windows may warn about an "unknown publisher" when you install Quota. The README explains how to continue.

## 1.2.0

### New: see what's in your modpack
- A new **Content** tab lists every creature, moon, item and cosmetic in a modpack, from the base game and from your mods.
- Click anything for its stats, where it appears and how often, and a **3D model** you can turn and zoom.
- Moons show their route price, risk, weather, interiors, and which creatures and scrap you'll find there. Creatures and items link back to the moons they appear on.
- Filter by mod to see exactly what one mod adds.
- It's optional and set per modpack. Turning it on adds a small helper mod that reads the content from your own game files the next time you're on the ship. The helper is never included when you share a modpack, and you can turn it off at any time. You can also hide the tab entirely in Settings.

### More themes
- Five new themes: **Abyss**, **Twilight**, **Ember**, **Graphite** and **Snow**, for thirteen in total. Pair any of them with your own highlight color.

### Fixes
- Images that fail to load now show a clean placeholder instead of an empty frame.

## 1.1.0

### Fix things when they break
- **History**: Quota saves a snapshot before every install, update, uninstall and import. See what changed since then and go back with one click.
- **Troubleshoot**: after a game session, Quota explains in plain words what went wrong and which mod caused it, with a button to fix it.
- **Find the broken mod**: Quota switches half your mods off and asks whether the problem still happens, narrowing it down to the one mod responsible in a few launches.
- **What's new before updating**: see each mod's changelog before you update, and pick which updates to apply.

### Settings, made easier
- See every setting you changed from its default, and reset any of them.
- Compare settings between two modpacks and copy over the ones you want.
- Save your favourite settings as **presets** and apply them to any modpack, or share them.

### Comfort
- Thirteen themes and a highlight color of your choice.
- Subtle interface sounds with a volume slider, a new startup screen, and a short tour the first time you open Quota.
- **Free up space** finds old downloads and snapshots you no longer need.
- Quota now **updates itself**: it lets you know when a new version is ready and installs it for you.

### Steam Deck and Linux
- Deck mode with bigger controls, plus full controller navigation.
- Quota sets the Proton launch option mods need for you.
- Works with Flatpak and Snap versions of Steam.

### Also new
- **Custom mods**: add your own or fixed mods, and swap them in for the original.
- **Export for editing**: pack any mod with its settings and recent errors, ready to fix yourself or with an AI assistant.
- **Desktop shortcuts** that start the game straight into a modpack.
- **Modpack files** that carry everything, including your cover image and settings.
- **Compare** modpacks and make yours match a friend's in one click.
- A **live game console** inside Quota while you play.
