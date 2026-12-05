# Ironline: Tower Defense

A military tower defense game for the browser, built with Phaser 3, TypeScript and Vite. It runs on desktop, iPad and phones, installs to the home screen, and works offline once opened. There are no image or audio files: every sprite is drawn in code at startup and every sound is synthesised with Web Audio.

## Play

- Pick a tower in the side panel (or press 1 to 0) and click open ground to build. On touch screens, tap once to preview and tap again to build.
- Select a tower to see its stats and its two upgrade paths. Click a path card (or press Q for path A, E for path B) to buy the next tier. On touch screens, tap the card once to arm it and again to buy.
- T changes targeting, Delete sells. Towers sold before the next wave starts are refunded in full.
- Start each wave with Space. Calling the next wave while enemies are still on the field earns bonus cash.
- F changes game speed (1x, 2x, 3x). Esc or P pauses.
- **Tutorial:** a brand-new player's first match is guided step by step (pick the Rifle, build on the glowing tile, start the wave, select the tower, buy an upgrade). Skip ends it; **Tutorial** on the main menu replays it on Dustline Outpost (Recruit).
- Modes: **Easy** is 20 waves and towers can't be destroyed; **Medium** is 25 waves; **Hard** (rank 5) is 30 waves with elite squads, harder hits and 10 lives; **Hardcore** (rank 10) is 30 waves with elite squads, 8 lives, 20% more enemy health, harder hits and less cash.
- **Endless** (rank 8): Hard rules, but after wave 30 the late-game waves come round again with health still climbing and more elite, shielded, armored and hidden squads. Your best wave is saved; stars for reaching waves 30, 40 and 50.
- **Nightmare** (rank 15): the hardest mode and the only one that pays **Gems**. Its own 30 waves of unique enemies, mini-bosses on waves 8, 13, 18 and 22, and bosses on 15 (Iron Tyrant), 25 (Hollow Sovereign) and 30 (all of them). 10 lives, 15% more enemy health, 40% harder hits. See "Nightmare" below.
- Older saves: Recruit, Regular and Veteran progress shows up as Easy, Medium and Hard (the save ids are unchanged; tests and code still call them recruit, regular and veteran).

## Online co-op

Two players on two devices defend one base together. It works two ways:

- **GitHub Pages site or home-screen app:** one player taps **Online Co-op** and **Create Squad** and gets a 6-digit code; the other enters the code on the keypad and taps **Join**. The devices find each other through PeerJS's free public matchmaking server and then connect directly (WebRTC). Both need internet, and some school or office Wi-Fi blocks direct connections.
- **Ironline page on claude.ai:** squads are listed automatically, no code needed.

- On claude.ai, the partner needs Contributor access (or higher) to the page, because viewers can't send moves.
- Lives are shared. Each player has their own cash (60% of the solo amount to start, and 60% of every reward) and their own towers. Only a tower's owner can upgrade, sell or retarget it. Relays heal every tower near them, whoever owns it. Enemies have 15% more health.
- Either player can start waves and change speed. The menu doesn't pause an online game.
- The host's device runs the battle, so the host should keep the page open and in front. If the partner drops out, their towers keep fighting and they can rejoin the same squad from Online Co-op.
- To try it on one computer, run the dev server and open two tabs with `?mockroom` at the end of the address, or run a local PeerServer and add `?peerhost=127.0.0.1:9000`.

## Coins and the Armory

- Every finished match pays coins: more per wave on harder modes, a win bonus, and extra for stars. Online co-op pays 20% more.
- New players start with the **Rifle** only. Its upgrades cover air, stealth (Recon) and armor (AP Rounds), and in bot tests 12 upgraded Rifles win Recruit on every map (they do not win Regular).
- Every other tower needs **both** a rank and coins: reach the rank, then buy it in the **Armory**. Unlock ranks are spaced unevenly, and since v2.4.0 each counter arrives before its threat gets heavy: Mortar (rank 2 / 500), Marksman (3 / 650), Flak (4 / 600), Cryo (6 / 750), Breacher (7 / 900), Gatling (9 / 1,100), Tesla (10 / 1,300), Supply Depot (11 / 1,400), Field Hospital (13 / 1,500), Command Relay (15 / 1,800), Motor Pool (17 / 2,000), Chopper Pad (20 / 2,600), Railgun (22 / 4,000), Missile Battery (25 / 5,000), Sonic Emitter (27 / 5,500). Gem towers: Inferno (15 / 100 gems), Howitzer (18 / 180), Aegis Generator (20 / 220), Pulse Laser (24 / 300). The early towers come quickly, then the gaps grow. Rewards rise steeply with difficulty (see "Rewards by mode"), plus coins for each new rank and daily quests. Saves from before keep the towers they already had.
- Perks are gone. Coins spent on perks were refunded once, at the old prices.
- Everything is saved on the device. There is no real money and nothing random to buy.

## Stats and save backup

**Stats & Save Backup** on the main menu shows career totals (wins, kills, bosses, best wave per mode), damage per tower and the enemies you defeat most. Progress lives in the browser; **Export** gives a text code with everything (rank, coins, unlocks, stats, map stars), and **Import** on another device or browser restores it.

## Endless rewards grow with the wave you reach (v2.8.2)

Endless used to pay a flat 9 coins and 18 XP per wave, so dying early paid the most per minute. Now each wave is worth more than the one before it: wave *i* pays 1 + 0.05 x i² coins and 2 + 0.06 x i² XP (the growth stops at wave 50, after that every wave pays the same as wave 50). Online co-op still adds 20%.

| Wave reached | Coins (old) | XP (old) |
|---|---|---|
| 5 | 8 (45) | 13 (90) |
| 10 | 29 (90) | 43 (180) |
| 20 | 164 (180) | 212 (360) |
| 30 | 503 (270) | 627 (540) |
| 40 | 1,147 (360) | 1,408 (720) |
| 50 | 2,196 (450) | 2,676 (900) |
| 60 | 3,456 (540) | 4,196 (1,080) |

Reaching wave 30 pays about the same as a full Hard win (480 coins, 612 XP). With the wave timers, coins per minute climb from about 3 when dying at wave 10 to about 13.5 at wave 30 and 29 at wave 50 (a Nightmare win is still the best grind and the only source of Gems). `tests/meta.test.ts` checks that at the same pace, a run to wave 30 or more always pays at least 1.5x more per minute than any run that ends by wave 20, counting a 20s restart for each short run.

## 3x speed is back (v2.8.1)

The speed button cycles 1x, 2x, 3x again (F on a keyboard). In co-op either player can pick it. To keep 3x smooth on slower phones and iPads, a frame never advances the battle more than 0.2 seconds: if the device can't keep up, 3x simply runs a little slower rather than stuttering.

## Phone layout (v2.8.0)

The game is designed for a 1280 x 720 screen and scaled to fit, which on a phone held sideways is only about half size. Phones now get their own layout (iPad and computers are unchanged):

- **Full screen:** the canvas is widened to the phone's shape, so there are no black bars at the sides.
- **Battle panel:** the side panel takes that extra width and is drawn about 1.5x bigger, laid out wide and short: the two upgrade paths sit side by side, the wave, All, speed and pause buttons are wider, keyboard hints are left out, and the smallest text is a size up. The tutorial bubble is bigger too.
- **Menus:** every menu is zoomed in about 1.3x. The main menu and map select are rearranged to fit one screen; other pages (Armory, Loadout, HQ, Stats, Co-op) scroll with a finger drag, and a drag never presses the button it started on. The Settings and results dialogs zoom only as far as they still fit.

A phone is a touch screen whose short side is at most 500 CSS pixels; it is decided once at start-up. Add `?ui=phone` or `?ui=desktop` to the address to force a layout. Phones with a 16:9 screen (for example iPhone SE or 8) get the bigger menus, but their battle panel keeps the normal layout because the screen has no spare width. Code: `src/config/screen.ts` (detection, canvas width, menu zoom), `src/ui/phone.ts` (menu zoom and drag scrolling), and the `PH` layout constants at the top of `src/scenes/UIScene.ts`.

## Cloud save with Google sign-in (v2.7.0)

**Cloud Save** on the main menu signs in with a Google account and keeps rank, XP, coins, Gems, unlocked towers, loadout, daily quests, stats and map stars in the cloud, so the same progress shows up on an iPad, a phone and a computer. Settings (volume, Low graphics and so on) stay per device. Signing in is optional: guests play exactly as before, and Firebase is not even downloaded until someone opens Cloud Save. The line under the menu buttons shows the state (Guest, Cloud: saved, syncing, offline).

How it syncs:
- Every save is written to the device first, then pushed to the cloud about 4 seconds later (and right away when the app goes to the background). Offline play keeps working and syncs when the connection comes back.
- Opening the menu, or coming back to the app, pulls changes made on another device (at most every 30 seconds).
- Each cloud write has a revision number. If only one side changed since the last sync, that side wins. If both changed (one device played offline, or the first sign-in of a device that already has progress), the two saves are **merged**: the one with more progress (rank XP, then lifetime coins earned) is kept whole, towers unlocked on either device stay unlocked, and each map keeps its best result and stars. Nothing a player earned is lost; the smaller save's coins and quests are the part that gives way.
- Signing out keeps the progress on the device. Signing in on the same device with a **different** Google account loads that account's own cloud save instead of mixing the two (if that account has no cloud save yet, the device's progress becomes its first save).
- Export / Import codes still work. An imported code counts as new progress and is synced (merged with the cloud if the cloud changed too).

Setup (one time, free Firebase Spark plan):
1. https://console.firebase.google.com > Add project. Analytics is not needed.
2. Build > Authentication > Get started > Sign-in method > Google > Enable, pick a support email, Save.
3. Authentication > Settings > Authorized domains > Add domain: the GitHub Pages host, for example `amperezaza.github.io` (`localhost` is there already for `npm run dev`).
4. Build > Firestore Database > Create database (production mode, any region). Rules tab: paste `firestore.rules` from this repository and Publish. The rules let a signed-in player read and write only `saves/{their user id}`, cap the save size and require each write to bump the revision by one.
5. Project settings (gear) > Your apps > Web (`</>`), register an app (no Hosting). Copy `apiKey`, `authDomain`, `projectId` and `appId` into `src/core/cloudConfig.ts`. These values are public in every Firebase web app; the rules are what protect the saves. With `apiKey` empty, the Cloud Save button is hidden.

Sign-in uses a Google popup, opened in the same tick as the tap so Safari on iPad allows it (v2.7.1). There is no full-page redirect fallback: the game (github.io) and Firebase's sign-in page (firebaseapp.com) are different sites, and Safari's storage partitioning breaks redirect sign-in with "Unable to process request due to missing initial state". If pop-ups are blocked, the dialog says how to allow them. It needs the game served over HTTPS from an authorized domain, so it does not work from the offline play zip opened as a local file. The cloud code is in `src/core/cloud.ts` (sync), `src/core/cloudMerge.ts` (merge rules) and `src/ui/cloudDialog.ts` (dialog); `tests/cloud.test.ts` plays two fake devices against a fake Firebase (first sign-in, PC to iPad and back, offline merge, reload, account switch).

## Rank, loadout and daily quests

- **Rank:** every match gives XP (more on harder modes, for a win, and in co-op). Each new rank pays coins and puts new towers up for sale (see above). XP to the next rank is 120 + 60 per rank. **Hard opens at rank 5, Endless at 8, Hardcore at 10 and Nightmare at 15.**
- **Loadout:** pick up to 5 towers to bring into a match (Loadout on the main menu or the map page). Build keys 1–5 follow the loadout order. Rank 12 adds a 6th slot.
- **Daily quests:** three a day, the same all day and new at your local midnight. They count solo and co-op matches, and pay coins and XP. See them on **HQ: Rank & Quests**.

## Wave timer and skip

Wave 1 waits for you. From then on every wave runs on its own timer, which starts with the wave: 50s for wave 1 on Medium (60s Easy, 45s Hard, 40s Hardcore), then 1.5s more for every wave after that, at least 25s after a wave's last enemy, +10s for mini-boss waves and +20s for boss waves, rounded up to 5s (v2.3.0). On Medium that is 50s at wave 1, about 65s around wave 10, 80s around wave 20 and 110s for the final boss. When it runs out the next wave comes even if enemies are still on the road, so waves can overlap. **Skip** opens 10 seconds into a wave (at 40s on a 50s timer): it calls the next wave now and pays the early-call bonus, the full amount if you skip right away and less as the timer runs down. The wave button shows the timer. In co-op the host's timer runs for both and either player can skip. Settings > Wave timer turns it off.

In bot tests the timer didn't change results (Recruit 9/9 wins either way, Regular 2/9, Veteran 0/9): the bots clear most waves inside the timer and skip as soon as the road is clear.

**Auto-skip (v2.6.0).** With the wave timer on, once every enemy of the wave has spawned and none are left on the map, the next wave starts after a **3-second countdown** ("Wave cleared! Wave N in 3" at the top of the map, with ticks). It pays the same early-call bonus that pressing Skip at that moment would, so you no longer have to tap Skip to earn it; you can still tap Skip during the countdown to go right away. A lull between two groups of the same wave does not trigger it: auto-skip waits until the wave's last group has spawned. It never fires before the last wave, and it is off when Settings > Wave timer is off (then you call each wave yourself). In co-op the host runs it and the guest sees the same countdown.

**Waves in two pushes (v2.6.0).** Waves used to send every group within about 10-15 seconds. Some now come in two pushes with a 4-8 second lull between them (same enemies and counts, the later group just starts later): Medium/Hard 2, 9, 11, 14, 17, 19, 22, 26, 27, 29 and Nightmare 5, 11, 16, 19, 26, 28. Timers are long enough for the later push (at least 25s after the last spawn).

Bot check (`CMP=1 npx vitest run tests/autoskip-compare.test.ts`, smart bots, 3 plans x 3 maps, wave timer on), before and after v2.6.0:

| Mode | Bot that taps Skip: avg wave / cash | Bot that never taps Skip: avg wave / cash / match time |
|---|---|---|
| Medium | 15.8 / 6776 → 15.9 / 6848 | 14.6 / 5563 / 932s → 14.6 / 5967 / 553s |
| Hard | 10.6 / 3452 → 10.7 / 3554 | 10.6 / 3320 / 583s → 10.6 / 3421 / 388s |
| Hardcore | 9.7 / 2677 → 9.3 / 2482 | 8.0 / 1901 / 373s → 9.7 / 2635 / 360s |
| Nightmare | 9.9 / 3697 → 10.4 / 4039 | 10.2 / 3918 / 573s → 9.7 / 3381 / 411s |

Players who already tapped Skip see about the same result. Players who waited for the timer now play about 30-40% shorter matches and get the early-call cash they used to miss. Coins, XP and Gems after a match depend on waves reached and wins, not match length, so per-match rewards are unchanged.

## Tower abilities

Abilities belong to an upgrade **path**, not the tower (v2.3.0). A path's ability unlocks at tier 3 of that path and gets stronger at tier 4. The upgrade card says which ability a path gives, or "No ability on this path". Select the tower and press the ability button (or **R**). Each has a cooldown and a gold ring shows it is ready.

**All** (lightning button next to the wave button, or **V**) fires every ability of yours that is ready and has a target. It lights up when at least one is ready. In co-op it only fires your own towers.

Since v2.4.0 every tower has an ability on **both** paths (path A / path B):

| Tower | Path A | Path B |
|---|---|---|
| Rifle Post | Suppressing Fire (2x rate 5s) | Spotter Flare (towers within 160 see stealth 6s) |
| Mortar Pit | Barrage (3x rate 3s, 40s) | Fire Mission (3x blast with knockback, ground only, 45s) |
| Flak Battery | Skyburst | Flak Curtain (freeze) |
| Marksman Nest | Called Shot | Target Designator (marks all in range +25%) |
| Cryo Emitter | Flash Freeze | Shatter Pulse (1.5x + 0.8s stun) |
| Breacher | Hold the Line | Brace (takes 50% less damage 6s) |
| Supply Depot | Supply Drop (0.5x wave income, 90s) | Scrap Drive (kills in range pay 3x for 8s) |
| Gatling Nest | Bullet Storm | Flak Sweep |
| Tesla Coil | Overload | Static Lock (freeze) |
| Field Hospital | Emergency Surgery | Take Cover (towers in range take 40% less damage 5s) |
| Motor Pool | Tank Rush | Convoy |
| Command Relay | Rally | Emergency Repair |
| Chopper Pad | Rocket Run | Thermal Sweep (towers within 200 see stealth 6s) |
| Railgun | Overcharge Shot | Rail Sweep |
| Missile Battery | Salvo | Lock-On |
| Sonic Emitter | Shockwave | Silence |
| Inferno Projector | Firestorm | Blinding Flare |
| Siege Howitzer | Bombardment | Bunker Strike |
| Pulse Laser | Overdrive | Prism Burst |
| Aegis Generator | Barrier Pulse | Stasis Field (no stuns in the aura 8s) |

**All** skips crowd control and defensive abilities (freezes, Overload-style stuns, Target Designator, Brace, Take Cover, Stasis Field): save those for a boss wind-up or a rocket volley.

## Stacked blasts at full damage (v2.5.1)

The rule that made repeat ability blasts on one enemy weaker (40% less each time, down to 20%) is gone: every Fire Mission, Hold the Line, Shockwave, Rocket Run, Rail Sweep and Prism Burst now deals full damage, even when many land at once. Only the first blast in a few seconds still pushes an enemy back, so a wave can't be held in place.

To keep this from getting too strong, Fire Mission's cooldown is 45s (was 40s); its 3x damage, 1.4x tier-4 bonus and knockback are unchanged.

Test (Hard, Activate All every half second, enemies that leaked out of 450, average of 3 maps):

| Build | v2.5.0 (with the rule) | Rule removed, no other change | v2.5.1 |
|---|---|---|---|
| 6 Artillery Mortars, 150 brutes with 12x HP | 187 | 174 | 180 |
| 21 blast towers (6 Mortar, 6 Breacher, 3 Sonic, 3 Railgun, 3 Pulse Laser, 2 Chopper), 150 brutes with 60x HP | 143 | 126 | 150 |

Bosses die about as fast as before (Hollow Sovereign 32.9s vs 32.3s without the rule). All balance tests still pass, including no single tower carrying Medium, Hard, Hardcore, Nightmare or Endless while spamming abilities.

## Tower roles by stage (v2.5.0)

**Mortar is ground only.** The Artillery path's Airburst Fuze is replaced by **Delay Fuze** (+15 splash, +8 damage), so no Mortar can hit flying enemies, and **Fire Mission skips flyers** too. In return the Mortar ability nerfs from v2.3.1 and v2.3.2 are undone: Fire Mission is 3x damage again, pushes ground enemies back 50, and has a 40s cooldown (45s since v2.5.1, see below; tier 4: 1.4x); Barrage is 3x fire rate for 3s, 40s cooldown. Only the first blast in a few seconds pushes an enemy, and crowd control has diminishing returns.

Each tower now has a clear stage. Tested with `tests/stages.test.ts` (`STAGES=1 npx vitest run tests/stages.test.ts --reporter=verbose`): the match jumps to waves 1-8, 9-16 or 17-25 with the cash a good player would have by then, 35% goes to Rifles and the rest to one tower type, lives are unlimited, and the score is the share of enemy HP killed. The table shows how much the tower adds over spending the same cash on Rifles (Medium / Hard, percentage points, average of all 3 maps, best path). "Can't afford" means the tower costs more than the cash available in waves 1-8:

| Tower | Stage | Early | Mid | Late |
|---|---|---|---|---|
| Marksman | Early (and boss duty later) | +18 / +4 | +12 / +17 | +17 / +13 |
| Tesla | Early to mid (cheap, hits air) | +1 / -5 | +4 / +11 | +17 / +11 |
| Cryo | Early to mid support (slows; low damage alone) | -5 / -23 | -15 / -10 | -2 / -4 |
| Mortar | Mid (ground groups) | -2 / -3 | +13 / +17 | +19 / +19 |
| Breacher | Mid | -4 / -5 | +20 / +23 | +18 / +24 |
| Gatling | Mid to late (swarms, air) | -2 / -7 | +4 / +8 | +13 / +11 |
| Inferno | Mid to late (crowds, burn) | -3 / -9 | -4 / -7 | +6 / +9 |
| Pulse Laser | Mid to late | can't afford | +22 / +30 | +23 / +29 |
| Motor Pool | Mid to late | -4 / -3 | +9 / +17 | +27 / +23 |
| Railgun | Late | can't afford | +21 / +27 | +48 / +44 |
| Siege Howitzer | Late | can't afford | +11 / +8 | +50 / +21 |
| Missile Battery | Late | can't afford | +12 / +20 | +32 / +30 |
| Flak | Late air waves | -20 / -36 | +2 / +11 | +21 / +26 |
| Chopper Pad | Late (move it to the leak) | -7 / -25 | -19 / -10 | +7 / +14 |
| Sonic Emitter | Late crowd control | -4 / -13 | -2 / +2 | +7 / +8 |

Changes:

- **Railgun** (was strong at every stage, +14 early, +29 mid): costs 600 in battle (was 420), base damage 210 (was 240). Now it can't be bought in the first waves and stays the best late answer.
- **Gatling** (weak everywhere): base damage 6 (was 5), High-Cycle Motor +50% rate (was +35%), Tungsten Rounds ignores 45% armor and +4 damage (was 35% and +3).
- **Inferno**: range 115 (was 105), burn 11/s (was 9), Sticky Fuel +10/s (was +8).
- **Sonic Emitter**: fires 1.4/s (was 1.2), base damage 14 (was 12), Concussion Wave +8 damage (was +6).
- **Chopper Pad**: Rocket Pods +10 damage and 45 splash (was +8 and 35), Guided Missiles +30 damage (was +25). The test leaves the helicopter over its pad, so it underrates it.
- Supply Depot, Field Hospital, Command Relay and Aegis Generator don't attack and aren't in the table. The Depot pays back best when bought early; the Relay, Hospital and Aegis matter from mid game, when enemies start hitting towers.

Fire Mission check (Artillery Mortars on path B with late-game cash, waves 17-25): pressing All adds +5.4 points of enemy HP killed on Medium (was +3.9 with the nerfed version) and +3.0 on Hard (was +1.9). All balance tests still pass, including no single tower carrying Medium, Hard, Hardcore, Nightmare or Endless with or without abilities.

## Tower passives (v2.4.0)

Every tower has one always-on passive, shown in the tower panel. Several are about towers getting destroyed:

| Tower | Passive |
|---|---|
| Rifle Post | Sandbag Line: +8% damage per other Rifle within 100 (max +24%) |
| Mortar Pit | Ranging Fire: +15% damage to slowed, stunned or marked enemies |
| Flak Battery | Sky Watch: +25% damage to flying enemies |
| Marksman Nest | Hidden Nest: attackers pick another tower in range first |
| Cryo Emitter | Chill Field: enemies inside its range move 10% slower |
| Breacher | Frontline: takes 10% less damage |
| Supply Depot | Insured: refunds 50% of its cost if destroyed |
| Gatling Nest | Hot Barrels: keeps its spin 3s after losing a target |
| Tesla Coil | Shield Breaker: energy hits shields twice as hard |
| Field Hospital | Triage: the most damaged tower in range heals at double rate |
| Motor Pool | Spare Parts: units out of combat for 3s repair 3% HP/s |
| Command Relay | Command Net: relay buffs don't stack |
| Chopper Pad | Airborne: melee and grenade attackers can't target it |
| Railgun | Reactive Plating: takes 20% less damage |
| Missile Battery | Countermeasures: shoots down 30% of enemy shells nearby |
| Sonic Emitter | Resonant Hull: 15% less damage, stuns last at most 1s |
| Inferno Projector | Fuel Tanks: when destroyed, enemies within 80 burn 25/s for 4s |
| Siege Howitzer | Dug-in Emplacement: takes 20% less damage |
| Pulse Laser | Focused Optics: built-in stealth sight |
| Aegis Generator | Self-Shield: shields itself too |

## Tower rebalance (v2.4.0)

Goal: no tower is the answer to everything, and specialists win at their own job. Early-game pacing (tier 1-2 prices, starter stats) is unchanged.

- **Rifle Post** is no longer a cheap universal answer: AP Rounds (path A tier 2) ignores 30% armor (was 40%); tier 3 Headshots (replaces Double Tap) adds 10% more pierce and 20% crits.
- **Specialists are stronger at their job**: Marksman Elite path (fully upgraded about 40% more damage per cash vs bosses), Railgun Annihilator double damage to bosses, Siege Howitzer Bunker Buster path (+120 damage, Siege Breaker fires twice as fast with +150% vs bosses), Pulse Laser costs 750 (was 900).
- **Supply Depot**: Supply Drop pays 0.5x wave income every 90s (was 1.5x every 60s), limit 5, smaller late payouts. Money snowballed too fast.
- Smaller changes on most towers' tier 3-4 upgrades; see src/config/towers.ts.

Tested with the simulated players (tests/balance.test.ts): over 5 seeds x 3 builds x 3 maps the results match v2.3.2 (Easy 44/45 wins vs 45/45, average wave reached on Medium 14.6 vs 14.8, Hard 10.6 vs 10.6, Hardcore 9.3 vs 9.3). No single tower type (plus a Rifle opener) wins Medium, Hard, Hardcore, Nightmare or Endless, with or without spamming All.

### Ability balance (v2.3.1)

Pressing **All** with many towers used to be too strong. Two changes:

- **Diminishing returns on crowd control.** Every ability freeze, stun or knockback gives the enemy resistance for a few seconds (up to 75%, fading 10% a second), so the next freeze, stun or push on it is weaker. Many freezes at once, or chained one after another, can no longer lock a wave in place.
- **Number nerfs on the biggest abilities** (longer cooldowns, smaller multipliers): Tesla Overload 3x to 1.75x (cooldown 35s to 50s), Called Shot 6x to 4x (25s to 35s), Shockwave 3x to 2x, Fire Mission 3x to 2x, Barrage/Salvo/Bombardment 3x to 2.5x fire rate, Firestorm 4x to 3x, Bunker Strike 8x to 6x, Lock-On 6x to 5x, Flash Freeze 2.5s to 2s, Silence 2s to 1.5s. Tier-4 bonuses are smaller too.

How it was tested: 4 copies of each tower maxed on its ability path, against a stream of very tough enemies for 2 minutes, abilities off vs pressing All every half second. Extra damage from the ability before / after: Tesla +83% / +31%, Called Shot +48% / +24%, Shockwave +36% / +15%, Fire Mission +35% / +21%, Bombardment +28% / +18%. Most abilities now add 10-25%. A 16-tower mixed build went from +36% to +25% extra damage, and its leaks against that stream went from 76 to 20 before the change and from 76 to 36 after. Over a full game with the same build, spamming All cuts leaks by 16% on Medium, 15% on Hard, 1% on Hardcore and 5% on Nightmare.

### Mortar Fire Mission and stacked blasts (v2.3.2)

Many Mortars firing Fire Mission together could keep a wave from ever reaching the base. Now:

- Fire Mission no longer pushes enemies back (it is pure damage), and its cooldown is 60s (was 45s).
- Every ability blast on the same enemy (Mortar, Breacher, Sonic) does 40% less than the one before, down to 20%, and fades after a few seconds. (Removed in v2.5.1.)
- Breacher and Sonic blasts push back 30 (was 50), and only the first blast in a few seconds pushes a given enemy.

Test: 8 Mortars (path B tier 4) against 150 tough brutes on Hard. Without abilities 84 got through. Pressing All every half second let 38 through in v2.3.1 and 60 now.

## Icon UI (v2.3.0)

Buttons now carry pictures so they read at a glance on an iPad: play, lightning (abilities), speed and pause in battle; target, sell and ability on the tower panel; icons for every main-menu button and each mode (Easy to Nightmare); coin and gem icons on Armory prices; play, gear, restart and home icons on the pause and game-over screens. Labels are kept short next to the icons.

While a tower's upgrade menu is open, a small bar of your loadout towers sits under it (v2.3.2). Tap one to start building it straight away, without closing the menu first.

## Upgrade menu

Selecting a tower swaps the shop for the tower view (✕ or Esc goes back): HP and main stats, then Path A and Path B stacked full width. Each shows its progress, the next tier's name and a plain description, what changes, and a large Buy button. On touch, the first tap selects a path and the second buys it.

## Cash and summon towers

- **Supply Depot** (200 in battle): no attack. Pays its owner cash every time a wave is cleared (40 at base, up to 345 on the Trade path). The Salvage path makes enemies killed in its range pay up to double. Each player can own 5 at most (v2.4.0).
- **Motor Pool** (300 in battle): build it next to the road. While enemies are on the field it sends vehicles that drive up the road toward the spawn. They stop ground enemies in front of them, ram them and shoot with the garage's stats. Bosses don't stop and run them over. Path A upgrades to tanks with splash shells and Siege Tanks; path B sends more units more often, then AA jeeps that hit flyers and see stealth.

## 3D battlefield

The battlefield is drawn in 3D by default, with a tilted camera that shows the whole map. Battles are always 3D (the old Classic 2D option was removed; 2D is used only if a device can't start 3D). Settings has **Low graphics** (no shadows or antialiasing and fewer pixels, for older iPads). It switches during a battle.

How it works: the game logic, co-op and menus are unchanged. `src/render3d/World3D.ts` uses Three.js to build simple low-poly models from boxes and cylinders, and reads the World every frame. The Phaser canvas sits on top with a transparent map area, so the side panel, health bars, effects and boss warnings are still Phaser, placed at the projected 3D positions (`src/render/proj.ts`). Taps are traced onto the ground plane to find the tile. Three.js is loaded as a separate file only when 3D is on, and the offline cache includes it.

- **Effects:** explosions are real 3D fireballs with a light flash, shock rings, sparks, flying debris, rising smoke and scorch marks; tracers, rail shots and lightning are glowing beams. Mortar shells, helicopter rockets, Motor Pool cannons, Flak and Railgun hits each get their own blast. Classic 2D has matching fireball flashes.
- **Range and boss warnings:** a selected tower's range shows as a glowing disc with a low wall around its edge; boss skill wind-ups draw a filling ring on the ground.
- **Camera:** pinch or mouse wheel to zoom (up to 2.4x, toward the cursor), drag with two fingers or arrow keys to pan, Home to reset. Screen shake moves the 3D camera too.

## Waves, enemies and limits (TDX-style)

Mechanics inspired by other tower defense games, with Ironline's own enemies, numbers and art.

- **Armor is a percentage.** An APC blocks 30% of every hit, a Walker 30%, the Juggernaut 40% (cap 80%). Armor pierce ignores a share of it (AP Rounds 40%, Marksman and Railgun all of it) and shred strips it (Shrapnel 20% per hit, up to 60%). The bar under an enemy's health shows its armor.
- **Trait mixes.** Any wave group can be **Hidden** (needs detection), **Armored** (+25% armor), **Shielded** (a shield worth 60% of its health) or **Elite** (x1.8 health, +10% armor, double bounty, gold dot on its health bar). Examples: hidden armored troopers in wave 14, shielded drones in 16, elite gunships in 18. There is no wave preview: you see what is coming only when it arrives.
- **Longer campaign with a steady ramp:** Recruit 20 waves, Regular 25, Veteran 30. Waves 26 to 30 are new Veteran waves built from trait mixes and elite squads (Phantom Armor, Elite Guard, Siege Line, Sky Fortress, Iron Tide).
- **Cash after every wave:** $60 + $12 per wave number (wave 10 pays $180).
- **Boss waves** are fixed milestones (7, 10, 13, 15, 20, 24, 25, 28, 30). There is no advance warning; the wave starts with a siren and the boss music.
- **Placement limits** on every tower, per player: Rifle 12; Gatling, Breacher, Mortar, Flak and Supply Depot 6; Marksman, Cryo and Tesla 5; Railgun, Motor Pool and Command Relay 3; Chopper Pad 2. The shop card shows your count, such as "Limit 2/5".
- Upgrades still use the two A/B paths.

## Sound and music

All audio is made in the browser with Web Audio (no sound files), so it is original and costs nothing to download.

- Every tower has its own shot sound; mortar shells, flak, rockets and the Railgun have their own impacts, and each tower ability (boost, blast, snipe, freeze, overload, rally, airdrop, convoy) has a cue.
- Enemies: heavy vehicles explode when they die, summons and stuns have cues, and bosses have a rising wind-up whine before each skill, then a sound per skill (smoke hiss, war cry roar, charge rumble, lockdown pulse, shield hum), a click when you interrupt one, and a growl at phase 2.
- Game flow: wave start horn, an air-raid siren on boss waves, a jingle when a wave is cleared, countdown ticks, place, upgrade, sell, select and button clicks.
- Music: three original looping tracks made by a small step sequencer: a calm menu theme, a battle theme whose drums drop out between waves and kick in when a wave starts, and a faster boss theme while a boss is alive.
- Settings has separate **Sound effects** and **Music** volume.

## Chopper Pad (movable helicopter)

The Chopper Pad ($320 in battle, 2 per player) launches a helicopter that fights from wherever it is flying. It starts over the nearest road. **Select the pad (or tap the helicopter), then tap anywhere on the map to send it there.** Its range circle follows the helicopter, and an X marks where it is heading.

- **Path A Gunship:** Heavy Guns, Rocket Pods (splash), Guided Missiles (+50% vs bosses), Attack Gunship (double damage, two targets).
- **Path B Avionics:** Turbo Rotors (faster, more range), Thermal Sight (sees stealth), Flares and AA (hits flyers), Air Superiority.

If the pad is destroyed, the helicopter goes with it. In co-op only the owner can fly it, and the partner sees it move.

Bot check: the bot can't move the helicopter, so for the bot a Chopper Pad is worse value than more rifles (with one pad it reached wave 10 on Regular instead of 12 to 15). Its value is moving it to where the trouble is, which only a player does. It doesn't win on its own or in any two-tower pair.

## Boss skills

Every boss and mini-boss has its own skills on a cooldown. Before a skill fires, a flashing ring and the skill name appear over the boss for 1 to 2 seconds. **Stun the boss during that warning to cancel the skill** (Cryo, Tesla, Flash Freeze and Overload all work). Below half health a boss enters **phase 2**: it unlocks a second skill and uses its first one more often.

| Boss | Phase 1 skill | Phase 2 skill (half health) |
|---|---|---|
| Siege Walker | Smoke Screen: it and nearby enemies can only be targeted by detection towers for 3s | Deploy Sappers: drops 2 sappers |
| Warlord | War Cry: nearby enemies run 30% faster for 4s, escorts heal 5% | Charge: dashes at double speed for 1s and breaks free of stuns |
| Juggernaut | Lockdown (plus its EMP): towers within range fire at half speed for 5s, abilities lock for 12s | Barrier: energy shield worth 12% of its max health |

Skills come 40% less often on Recruit and 20% less often on Regular. The next-wave panel lists each boss's skills. In co-op the host runs the skills and the guest sees the same warnings.

Bot check: the bot ignores warnings, so bosses are harder for it now. On Regular the counter-aware bot went from 2/9 wins to 1/9, and on average it lost about one wave earlier. Recruit is still 9/9 and Veteran is still 0/9. Players who interrupt skills should do better than the bot.

## How the balance is checked (v2.2.0)

Methods taken from tower defense design write-ups (Goal Defense's turret/creep formulas, the Crush Link TD balance spreadsheets, and Defender's Quest's design notes), applied in `tests/audit.test.ts` (run `AUDIT=1 npx vitest run tests/audit.test.ts --reporter=verbose`):

1. **Towers: damage per second x road coverage per cash.** Range counts as much as damage, because a longer-range tower shoots each enemy for longer. Outliers get nerfed or buffed.
2. **Enemies: danger vs bounty.** Each enemy gets a danger score (health and speed weighted 2, attacks on towers 1, adjusted for armor, shields, stealth, flying and revives) compared with the Trooper, and its bounty should be in proportion.
3. **Waves: "live mass" vs cash.** Total effective health of each wave against the cash the player has earned by then. A wave with more than 2.2x the health of the one before is flagged as a spike (boss waves after a light wave are expected).
4. **Counters: no lock-and-key.** Every threat (air, stealth, armor, shields, tower attackers, bosses) should have several answers, at least one of them early.
5. **Bots:** the simulated players in `tests/bot.ts`, plus the solo-tower test for every mode except Easy.

Changes from the v2.2.0 audit:
- Bounties: Raider 5 -> 6, Scout Drone 2 -> 3, Kamikaze 4 -> 8 (were underpaid for the danger); Ghost 9 -> 7, Grenadier 12 -> 10, Hexer 16 -> 12 (were overpaid).
- Towers: Mortar Cluster Shells fires 2 shells (was 3) plus 6 damage; Siege Howitzer Earthbreaker +50% damage (was +80%); Pulse Laser base damage 24 (was 16); Sonic Emitter base damage 12 (was 8) and Sonic Boom x2.5 (was x2).
- Wave spikes smoothed: Armored Column (wave 12: 6 APCs, fewer elite extras on Hard), Last Push (wave 24: weaker Warlord, fewer escorts), and Nightmare's Hex Line, Cursed Ground, Elite Column and Hex Storm.
- Bot results after the pass (3 builds x 3 maps): Easy 9/9 wins; Medium best wave 19 (most now reach 15 to 18); Hard 10 to 15; Hardcore 7 to 10; Nightmare 8 to 13.

## Rewards by mode (v2.4.1)

Easy is for learning, not grinding. Each harder mode pays much more:

| Mode | Coins per wave | Win bonus | XP multiplier | Gems |
|---|---|---|---|---|
| Easy | 1 | 8 | x0.4 | - |
| Medium | 4 | 80 | x1 | - |
| Hard | 8 | 210 | x1.8 | - |
| Hardcore | 13 | 385 | x2.6 | - |
| Endless | grows with the wave (see v2.8.2) | (no win) | (see v2.8.2) | - |
| Nightmare | 18 | 560 | x3.4 | yes |

A full Easy win (about 60 coins) now pays less than losing Medium at wave 10.

v2.4.1: win bonuses were cut by 20%, so a full win pays about 8-11% fewer coins (Medium 230 to 210, Hard 530 to 480, Hardcore 900 to 805, Nightmare 1,270 to 1,130). Coins per wave and Gems are unchanged. Match XP is about 13-15% higher: the base is now 9 XP per wave plus 70 for a win (was 8 and 60), times the mode's multiplier (a full Medium win gives 295 XP instead of 260, Nightmare 1,156 instead of 1,020).

## Tower categories (v2.1.0)

The Armory and Loadout show towers in five tabs:

- **Beginner** (ranks 1-6): Rifle, Mortar, Marksman, Flak, Cryo
- **Intermediate** (ranks 7-13): Breacher, Gatling, Tesla, Supply Depot, **Field Hospital**
- **Advanced** (ranks 15-22): Command Relay, Motor Pool, Chopper Pad, Railgun
- **Expert** (ranks 25-27, coins): **Missile Battery** (rank 25, 5,000 coins), **Sonic Emitter** (rank 27, 5,500 coins)
- **Hardcore (Gem)** (ranks 15-24, Gems): Inferno Projector, Siege Howitzer, **Aegis Generator**, Pulse Laser

New towers in v2.1.0:
- **Field Hospital** (rank 13, 1,500 coins; $200 in battle, limit 2): a dedicated healer. Heals towers nearby 10 HP/s (up to 62 HP/s), and its Fortification path makes them take up to 35% less damage. Ability **Emergency Surgery** heals every tower in range by 50% at once. The Command Relay still heals a little (3 HP/s), but it is mainly a buff tower.
- **Aegis Generator** (rank 20, 220 Gems; $500 in battle, limit 2): puts a recharging energy shield (light-blue bar) on every tower nearby. Shields soak all damage, including boss rockets and percentage hits, before health. Paths: bigger shields, or faster recharge, wider range and stun immunity. Ability **Barrier Pulse** fills every shield in range to double.
- **Missile Battery** (Expert): fires two guided missiles per salvo at air or ground, with splash. Paths add fire, extra missiles and bigger payloads, or detection, range, armor piercing and double fire rate. Ability **Salvo**.
- **Sonic Emitter** (Expert): a wide cone that slows, knocks back and (with upgrades) disarms and stuns crowds. Low damage. Ability **Shockwave** blasts everything in range back down the road.

## Gem towers (v2.0.0)

Three premium towers. Each needs a rank **and** Gems (coins can't buy them); buy them in the Armory (purple buttons). Each has an ability at tier 3.

| Tower | Rank / Gems | Cost in battle | What it does | Paths |
|---|---|---|---|---|
| Inferno Projector | 15 / 100 | $350, limit 4 | Short-range flamethrower cone; sets enemies on fire (burn ignores armor and keeps Revenants from walking off). Ability **Firestorm**: 4x damage to everything in range and a 1s stun | Napalm (wider cone, hotter fire, Hellfire) / White Phosphorus (detection, armor melt, hits air, Thermite) |
| Siege Howitzer | 19 / 180 | $650, limit 2 | Huge range (300), slow 170-damage shells with an 80 px blast that ignore 25% armor. Ability **Bombardment**: 3x fire rate for 5s | Heavy Ordnance (stuns, 3-shell volleys, Earthbreaker) / Bunker Buster (detection, armor pierce, shred, x2 vs bosses) |
| Pulse Laser | 25 / 300 | $900, limit 2 | Fast energy beam: hits air, sees stealth, breaks shields twice as fast. Ability **Overdrive**: 2x fire rate for 6s | Focus Lens (raw damage, burning beam, Annihilation Beam) / Prism (split and bouncing beams, marking, Prism Array) |

They are strong late but slow to pay off: a Gem tower costs far more than a mid-tier tower, and none of them wins a mode on its own.

## Solo-tower check (v2.0.0)

`tests/balance.test.ts` checks that **no single tower type can carry any mode except Easy**: three Rifles plus only one other tower type (every tower, both paths, fully upgraded) always loses on Medium, Hard, Hardcore and Nightmare, and never clears the 30 campaign waves of Endless. Best such runs in v2.1.0: Medium wave 24 of 25 (Railgun, Targeting path), Hard 11, Hardcore 10, Nightmare 9, Endless 11. The new towers get to wave 10 at most on their own.

## Mortar (v1.9.1)

The Mortar is now a slow, heavy gun: one shell every 1.7 seconds (was 1.25) for 40 damage (was 26) in a slightly wider blast. HE Shells give +28 damage instead of a fire-rate boost, Fire Mission gives +50% fire rate and +20 damage (was double rate), and Barrage is 3x for 3s (was 4x). A fully upgraded Artillery Mortar fires about half as often as before.

## Nightmare

Nightmare's enemies and bosses take ideas (not names, art or numbers) from bosses in other tower defense games.

**Unique enemies**
- **Revenant:** gets back up once at half health. Hit it twice.
- **Hexer:** towers within 120 px of it deal 30% less damage. Kill it first.
- **Phantom Rider:** fast stealth bike with some armor.
- **Field Outpost:** built on the road by the Foreman. It doesn't move, sends two troopers every 6 seconds and crumbles by itself after about 30 seconds.

**Mini-bosses**
| Mini-boss | Phase 1 | Phase 2 (half health) |
|---|---|---|
| The Foreman | Build Outpost; repairs enemies around it | Call the Crew: 2 shielded guards |
| Wraith Engine (flying) | Vanish: only detection towers can see it for 3.5s | Siphon: steals $40 from every commander |
| Siege Colossus (50% armor) | Rocket Volley: rockets the 3 most valuable towers in range (14% of their health each) | Stomp: hurts and stuns towers nearby for 2s |

**Bosses**
| Boss | Phase 1 | Phase 2 |
|---|---|---|
| Iron Tyrant | Royal Guard: 3 elite shielded guards; Rocket Volley at the 4 most valuable towers | Overcharge (once, at 35%): a shield worth 30% of its health |
| Hollow Sovereign | **Tethered:** direct fire deals only 40% until half health, and every enemy that dies near it tears 2% of its max health away. Collapse: 25% tower damage and a 4s stun around it (stun it during the warning to stop it). Blight: towers nearby fire at half speed for 6s and rot 8%. Siphon: steals $60. Sends Phantom Riders | Corrupt: shuts down the most valuable tower nearby for 6s |

**Hardcore** gets a few of these too: Revenants on wave 12, the Foreman on 20, Hexers on 23 and the Iron Tyrant on the final wave.

**Gems** come only from Nightmare: one per 3 waves survived, +2 for reaching wave 8, +3 for wave 15, +5 for wave 25, and +10 for a win (co-op +1), so a full win pays 30 (v2.2.1). They are shown on the main menu, in the Armory and HQ, and after each match, and they buy the Gem towers below. Gem towers are a long grind on purpose: Inferno takes about 4 Nightmare wins, Howitzer 6, Aegis Generator 8 and Pulse Laser 10 (about 27 wins for all four).

Bot check (v1.9.0): the counter-aware bot reaches waves 7 to 12 on Nightmare (0 of 9 wins), about the same as Hardcore (waves 5 to 10). It uses only the basic tower plans, so the late Nightmare bosses were checked by unit tests, not by a full bot run.

## New threats

- **Aegis Trooper:** carries a blue shield bar that must break before its health. Shields ignore armor, and energy (Tesla) breaks them twice as fast.
- **Warlord enrage:** below half health the Warlord moves 25% faster, hits harder and summons twice as often.

## Tower health

- On **Recruit**, towers can't be damaged or destroyed. On Regular and Veteran they can.
- Most enemies ignore towers. Sappers jam towers in melee and Grenadiers throw flashbangs: both **stun** (the tower stops firing) but do no damage. After a stun, a tower can't be stunned again by those attacks for 3 seconds.
- Rocketeers, Gunships and Kamikaze drones damage towers. Boss hits also take a share of the tower's max HP, so big towers feel them too. The Juggernaut's EMP stuns everything nearby regardless.
- There is no repair button. Command Relays heal nearby towers (3 HP/s at base, more with Engineering), and the Breacher's Fortress heals itself.

## Upgrade paths

Every tower has exactly two paths with four tiers each. Both paths can reach tier 2, but only one can go past it, so a tower ends up at most 4-2 or 2-4. The path card shows the next upgrade, its cost, the exact stat changes and a lock warning before you buy. Tier 3 and 4 change how the tower looks (orange details for path A, blue for path B) and every tier adds HP.

| Tower | Role | Path A | Path B |
|---|---|---|---|
| Rifle Post | Cheap all-rounder, hits air | Marksmanship: armor piercing, rate, crits | Recon: range, stealth detection, marks, 3 targets |
| Gatling Nest | Swarms and air | Overdrive: spin-up, rate, tungsten AP, twin mount | Suppression: slow, double damage to air, burning |
| Breacher | Close-range brawler | Slugger: AP slugs, knockback, stun, fire | Bulwark: HP, toughness, draws enemy fire, thorns |
| Mortar Pit | Ground splash, never hits air | Heavy Shells: damage, 2-shell volleys, stun | Artillery: range, delay fuze splash, armor shred, fire rate |
| Marksman Nest | Armor-piercing sniper, sees stealth | Elite Sniper: damage, crits, boss damage | Spotter: hits air, marks, stealth aura, ricochet |
| Cryo Emitter | Slows (ground) | Deep Freeze: stronger slows, freezes | Brittle: splash, armor shred, shatter mark, hits air |
| Tesla Coil | Chain lightning, hits air | Overcharge: more arcs, stun | Capacitor: disarm, bonus vs slowed, single ion lance |
| Flak Battery | Anti-air only | Flak Burst: splash, rate, 3 targets | Dual-Purpose: hits ground, shoots down shells, radar |
| Command Relay | Support aura | Logistics: rate, damage and range buffs | Engineering: healing, stealth detection, armor, stun-proof |
| Railgun | Expensive line piercer | Capacitor Bank: damage, boss damage | Targeting Suite: detection, hits air, slow, twin beams |

All upgrades are data in `src/config/towers.ts` (add / multiply / set on stats). The simulation has no per-tower upgrade code.

## Threats and counters

| Threat | Examples | Counters |
|---|---|---|
| Flying | Scout Drone, Kamikaze, Gunship, drones from Carriers | Rifle, Gatling (Flak Belts), Tesla, Flak, Marksman Sky Sights (Mortar can't hit air) |
| Stealth | Ghost | Marksman, Rifle Recon Optics, Relay Sensor Mast, Overwatch or Radar auras |
| Armor | Bulwark APC, Gunship, bosses | Armor pierce (Marksman, Railgun, Rifle AP, Tungsten), shred (Shrapnel, Brittle Frost), burn |
| Resistances | Shock Trooper (energy), Brute (cold), Juggernaut (fire, explosive) | Mix damage types |
| Speed | Raider | Slows, Gatling, Tesla, knockback |
| Tower attackers | Sapper, Rocketeer, Grenadier, Kamikaze, Gunship, Siege Walker | Relay healing, Draw Fire decoy, Disruptor disarm, Interceptor, Field Armor, Hardened Grid (stun-proof) |
| Bosses | Siege Walker, Warlord, Juggernaut (EMP) | Executioner, Annihilator, Hardened Grid relays |

Veteran adds elite squads to every wave (new enemy types and tower attackers, not just more health).

## Balance testing

`npm test` includes simulated players (`tests/bot.ts`). All tower and unit damage runs through one dial, `TOWER_COMBAT.damageMul` in `src/config/game.ts` (now 0.85, a 15% cut). Current results with the counter-aware bot (3 builds x 3 maps): Recruit 9 of 9 wins over 20 waves, and 12 upgraded Rifles alone still win Recruit on every map; Regular 0 of 9 wins over 25 waves (best run reaches wave 19 after the v1.9.1 Mortar slowdown, most fall between 10 and 16); Veteran 0 of 9. The bot ignores boss warnings and plays greedily, so a person should do better. No single tower type and no two-tower combination wins every map. Run `EXPLORE=1 npx vitest run tests/explore.test.ts --reporter=verbose` for per-strategy tables.

Three maps: Dustline Outpost (desert), Rustport Docks (urban) and Whiteridge Pass (snow).

## Freeze fixes (v2.4.2)

The game could sometimes freeze mid-battle, mostly on iPad. Causes found and fixed:
- **One error stopped the game for good.** Phaser asks the browser for the next frame only after the current frame finishes, so any error thrown during a frame ended the loop and the screen froze. Each scene's update and every frame are now guarded: the error is logged once to the console (`[Ironline] frame error`) and play goes on.
- **Effects piled up without limit.** Every 3D particle, ring and beam is its own draw call. A late Nightmare wave with many towers firing every ability reached 3,500+ draw calls and 2,000+ pooled particles. Live effects are now capped (320 particles, 48 rings, 40 beams; 140 / 48 / 20 on Low graphics), reusing the oldest when full. Peak draw calls in the same stress test fell to about 2,300.
- **Floating texts grew without limit.** Each CRIT! / STUNNED label is a canvas and a GPU texture; the pool reached 150. At most 24 small labels show at once now (big announcements always show), and labels are only redrawn when their text, color or size change.
- **Big crowds doubled their draw calls with shadows.** Enemies stop casting shadows when more than 70 are on the field (back on below 50).
- **GPU memory from earlier battles was kept.** Leaving a battle now frees its 3D meshes, materials and textures and releases the WebGL context at once (iPad Safari allows only a few). Towers, choppers and the placement ghost also free their own materials when upgraded or sold.
- **Music caught up after a stall.** After a slow frame or switching apps, the music scheduler played every missed note at once (hundreds of sounds), making the stall worse. It now skips ahead.

Stress test used: Rustport on Nightmare, 85 towers of every type fully upgraded, all abilities fired every 0.25s, waves started back to back up to 280 enemies at once, at 2x speed, and 4 battles in a row. No errors, memory stayed flat.

## Version

The main menu shows the version and build date in the bottom-right corner (for example `v2.8.0 • 2026-12-04`). It comes from `version` in `package.json`, which is bumped for every release. The game is cached for offline play, so after an update the new version can take one extra reload to appear. Since v2.7.2 the page itself is always fetched fresh when online (only the files it loads come from the offline cache), and the game checks for a new version each time it comes back to the front. If the game ever stays on the IRONLINE loading text for 12 seconds, it shows "Tap here to reload", which drops the offline cache (not your progress) and reloads; a page that fails to load its game file does this once by itself.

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
  scenes/    Boot, Menu, Coop (lobby), Game, UI (side panel), Pause, Settings, GameOver
  ui/        button and theme helpers
  audio/     Web Audio sound effects and music
  core/      session state shared by scenes, saved settings and progress, cloud save (Firebase)
  net/       online co-op: room connection, message splitting, battle snapshots and the guest's mirror
tests/       Vitest tests: rules, every upgrade path and lock, counters, and bots that play full games
```

The simulation in `src/sim` is deterministic and independent of rendering, so the rules can be tested in Node. The Game scene steps the `World`, then syncs pooled sprites to its entities and turns its events (shots, deaths, leaks) into effects and sounds. Change balance numbers in `src/config` only, then run `npm test` to confirm a sensible strategy still wins and a lazy one still loses.

## Deploy

`npm run build` outputs a static site in `dist/` that uses relative asset paths, so it works from any folder or subpath over HTTPS. There's no server code and nothing from devDependencies ends up in the bundle.

**Offline / home screen:** the build includes a web app manifest and a service worker (`sw.js`, generated in `vite.config.ts`) that caches every file. Open the site once online, then use Add to Home Screen; it runs without internet afterwards. Service workers need HTTPS (or localhost).

**GitHub Pages:** push this folder to a GitHub repository, open Settings > Pages and set Source to "GitHub Actions". The included workflow (`.github/workflows/deploy.yml`) tests, builds and publishes on every push to `main`. The game will be served at `https://<user>.github.io/<repo>/`.

**Netlify:** drag the `dist/` folder onto https://app.netlify.com/drop, or connect the repository. `netlify.toml` already sets the build command and output folder.

**Any static host** (Cloudflare Pages, Vercel, S3, nginx): upload the contents of `dist/`.
