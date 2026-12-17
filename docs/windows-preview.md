# World Sim for Windows (prototype)

The Windows preview packages the existing HTML, maps, assets, workers, and simulation in Electron. It has no separate game engine, remote game server, or browser installation. The web build still runs as before.

## Try the ZIP

1. Download the Windows x64 preview ZIP from the GitHub Actions run. If GitHub wraps the artifact in another ZIP, extract that outer file first.
2. Extract the full game ZIP into one folder. Double-click **World Sim.exe** inside it; do not move the executable away from the other files.
3. In the browser version, use **Export .world** to create a portable campaign backup. In the desktop version, use the campaign library to import it. Browser and desktop autosaves are separate. This preview still uses IndexedDB inside the app's profile; ordinary save-folder management is not part of this prototype.
4. Test with the network disconnected: open your campaign, advance a day, make a save, quit, launch the game again, and verify the saved date. Compare the same zoom in the browser and desktop at the same quality, resolution, and game speed.

This is an unsigned test build. Public installer signing and distribution are not set up yet.

## Build on Windows

Install Node.js 24 LTS and Git, clone the repository, and open PowerShell in the repository folder. Use the branch containing the Windows prototype.

```powershell
npm ci
npm run desktop
npm run make
```

The first command installs the pinned build tools, the second opens the game for development, and the third creates the Windows x64 ZIP in `out/make/zip/win32/x64`. Initial dependency downloads require internet. Players need neither Node.js nor Python.

`npm test` checks the browser/simulation code and the desktop asset routing. The Windows preview workflow launches the packaged game and checks import, save, restart, and export/import with external network requests blocked.
