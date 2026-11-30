# Ironline: Tower Defense

A military tower defense game for the browser, built with Phaser 3, TypeScript and Vite. It runs on desktop, iPad and phones, installs to the home screen, and works offline once opened. There are no image or audio files: every sprite is drawn in code at startup and every sound is synthesised with Web Audio.

## Play

- Pick a tower in the side panel (or press 1 to 9) and click open ground to build. On touch screens, tap once to preview and tap again to build.
- Select a tower to upgrade it (U), repair it (R), change its targeting (T) or sell it (Delete). Towers sold before the next wave starts are refunded in full.
- Start each wave with Space. Calling the next wave while enemies are still on the field earns bonus cash.
- F changes game speed (1x, 2x, 3x). Esc or P pauses.
- Survive 20 waves on Recruit, Regular or Veteran difficulty.

## Towers fight back

Towers have HP. Some enemies attack them, and a tower at 0 HP is destroyed and its tile freed.

| Enemy | Attack |
|---|---|
| Sapper | Melee, hits towers next to the road |
| Rocketeer | Ranged rockets at your most valuable tower |
| Grenadier | Lobbed grenades that hurt clustered towers |
| Kamikaze Drone | Dives into a tower and explodes |
| Siege Walker (mini-boss) | Artillery shells plus periodic 3-shell barrages |
| Warlord (boss) | Machine gun, calls in Raiders |
| Juggernaut (final boss) | Cannon plus an EMP that disables towers for 3 s |

Counters: repair towers for cash, place Command Relays (repair aura and damage buff), keep expensive towers out of rocket range, and spread out against grenades.

Other enemies (Trooper, Raider, Bulwark APC, Brute, Scout Drone, Field Medic, Drone Carrier, and the stealthy Ghost) just follow the road. Ghosts can only be targeted by a Marksman Nest, a level 3 Railgun, or towers near a level 2+ Command Relay.

## Towers

| Tower | Role |
|---|---|
| Rifle Post | Cheap early-game all-rounder |
| Gatling Nest | Spins up to a very high fire rate |
| Breacher | Short-range shotgun cone, very tough |
| Mortar Pit | Splash damage |
| Marksman Nest | Long-range sniper, ignores armor, sees stealth |
| Cryo Emitter | Slows enemies |
| Tesla Coil | Chain lightning |
| Command Relay | Support: buffs damage and rate, repairs, reveals stealth |
| Railgun | Expensive, pierces every enemy in a line |

Three maps: Dustline Outpost (desert), Rustport Docks (urban) and Whiteridge Pass (snow).

## Develop

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests and simulated balance runs
npm run build      # type-check and production build to dist/
npm run preview    # serve dist/ locally
```

## Code layout

```
src/
  config/    all balance data: towers, enemies, waves, maps, economy, difficulty, tower combat
  sim/       game rules with no Phaser dependency (World, combat, economy, waves, path)
  render/    texture generation, map drawing, sprite views (pooled), effects
  scenes/    Boot, Menu, Game, UI (side panel), Pause, Settings, GameOver
  ui/        button and theme helpers
  audio/     Web Audio sound effects and music
  core/      session state shared by scenes, saved settings and progress
tests/       Vitest tests, including a bot that plays full games for balance checks
```

The simulation in `src/sim` is deterministic and independent of rendering, so the rules can be tested in Node. The Game scene steps the `World`, then syncs pooled sprites to its entities and turns its events (shots, deaths, leaks) into effects and sounds. Change balance numbers in `src/config` only, then run `npm test` to confirm a sensible strategy still wins and a lazy one still loses.

## Deploy

`npm run build` outputs a static site in `dist/` that uses relative asset paths, so it works from any folder or subpath over HTTPS. There's no server code and nothing from devDependencies ends up in the bundle.

**Offline / home screen:** the build includes a web app manifest and a service worker (`sw.js`, generated in `vite.config.ts`) that caches every file. Open the site once online, then use Add to Home Screen; it runs without internet afterwards. Service workers need HTTPS (or localhost).

**GitHub Pages:** push this folder to a GitHub repository, open Settings > Pages and set Source to "GitHub Actions". The included workflow (`.github/workflows/deploy.yml`) tests, builds and publishes on every push to `main`. The game will be served at `https://<user>.github.io/<repo>/`.

**Netlify:** drag the `dist/` folder onto https://app.netlify.com/drop, or connect the repository. `netlify.toml` already sets the build command and output folder.

**Any static host** (Cloudflare Pages, Vercel, S3, nginx): upload the contents of `dist/`.
