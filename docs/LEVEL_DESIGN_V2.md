# Knuckle Up — Level Design v2 ("tech decks don't care about gravity")

Supersedes the 15 templated districts (Laundry … Orbit Room), which all shared one wedge-deck-wedge layout and
read as coloured boxes. Those levels are retired; the Bathroom stays as the tutorial room.

## 1. Global rules every map follows

**Readability language — the same colour always means the same verb, on every map.**

| Verb | Look | Notes |
|---|---|---|
| Grind | Yellow/chrome coping, glowing end caps | Any rail, ledge edge, alien suit piping, pinball wireform |
| Anti-grav track | Cyan ribbon with scrolling white chevrons | One-way: ride with the arrows and speed never decays; stop or ride against them and you fall off |
| Wall ride | Green chevron stripes on the wall | Low-gravity wall ride; flick up on the wall to push along it |
| Boost | Orange floor strip with arrows | Sets you to boost speed in the arrow direction |
| Launch | Round pad with a ring target | Fires you along a fixed arc |
| Danger | Red / red cone | Turrets, the pinball, the snake's head. Since v0.25 hazards KNOCK (combo lost, speed cut, 3 s invulnerable) instead of bailing; the turret needs 1.1 s of continuous line of sight, beeps and thickens its beam as it charges, then reboots for 5 s |
| Secret | Subtle sparkle + off-colour panel | Never on the main loop; rewards curiosity |
| Tap-pop lip | Hot-pink strip on a ramp lip / pink last stretch of a rail | Tap JUMP right at the edge (or within 0.15 s after leaving it) for a max-height pop with slow-mo, no charging. Auto-applied to launch ramps (drop beyond the lip) and rail ends 2.5+ above the ground |

**Prop honesty.** A prop is built to its real silhouette first (tube, coil, flipper, suit), then a rideable surface is
fitted under it. If a player can't name the object in one second, it's redesigned.

**Route grammar.** Each map has:
1. A **flow loop** — a closed circuit you can ride forever without stopping, so there's no "end" of the level.
2. At least **three junctions** where the loop splits (high line / low line / tech line) and later rejoins.
3. **Redirectors** — banks, quarter-pipes, portals, turnarounds — so a missed line never means a long walk back.
4. **Two secrets** reachable only by a non-obvious use of a mechanic (leave a track early, ride a moving rail, enter a hidden portal).
5. Five **letters** spelling a word, placed one per route type (never all on the main loop).

**Gravity is optional.** Fingerboards are held, not ridden, so the game leans into it: rails don't slow on uphills,
wall rides last as long as you keep speed, and one-way tracks loop, corkscrew and run across walls.

## 2. The maps

### 2.1 Deck Park — "a real skatepark, honestly built"
*Philosophy:* the control map. Every classic obstacle a skater would ask for, at deck scale, all in one concrete palette
so players learn the colour language with no theming noise. Three lanes — street (south-west), transition (north),
tech (south-east) — all feed the central plaza, the main junction.
- Bowl with full coping loop (circular grind), halfpipe with coping, spine, pyramid funbox, stair set + handrail, manual pad, big vert wall.
- Flow loop: plaza → bowl deck bank → halfpipe → funbox → plaza.
- Long uphill "Flow Rail" from the funbox to the vert-wall deck.
- Anti-grav: **Sponsor Loop** (full vertical loop beside the plaza) and **Billboard Climb** up the face of the billboard.
- Wall rides: chain-link perimeter fence.
- Secrets: Billboard rooftop (ride the climb track to the top); vert-wall deck (only via the Flow Rail).
- Letters: D-E-C-K-S.

### 2.2 Mothership — "you are the specimen"
*Philosophy:* radial. The ship is a ring with spokes, so every route is a circle you can bail out of at any spoke.
The aliens are the moving architecture: their angular suits and the trays they carry are grindable, so the level
changes shape as they patrol. Alien tech means this map uses anti-grav tracks the most.
- Perimeter banked ring (ride it forever), central saucer dais with ring rail, four boost spokes, lab tables, specimen tubes.
- Three giant aliens patrolling chords; grind their glowing tray edges and shin plates (moving rails).
- Anti-grav: **Tractor Helix** climbs the hull wall around three-quarters of the ship.
- Secrets: the Cryo Vault (walled pit only reachable by leaving the helix at the top); the high shelf (ride an alien's tray to its end).
- Letters: P-R-O-B-E.

### 2.3 Test Chamber 09 — "every surface is a sentence"
*Philosophy:* clean white rideable panels, dark metal hazards, signage. A hub with three test wings (Momentum, Grav,
Gauntlet), each a self-contained skill line that ends at a portal back to the hub — loops made from teleports.
- Portals keep your speed and rotate your heading. Orange boost gel strips, launch plates to high ledges.
- **Laser turret**: sweeping red cone; stay in it and it knocks you off the board — the hand shakes it off afterwards.
  Cover blocks break its line of sight.
- Anti-grav: a wall track around the Grav wing.
- Secrets: the hidden portal behind the cracked panel in the Gauntlet (leads to the den); top of the observation box (launch plate).
- Letters: T-E-S-T-S.

### 2.4 Snake Tank — "terrarium terrain"
*Philosophy:* no straight lines. Flow comes from pumping undulations (dunes, coils) rather than ramps. The snake is
a living landmark that barely moves; its coils are rollers you ride over. The glass walls are the big wall ride.
- Dunes, water dish (bowl), hide cave tunnel, rock backdrop shelf, driftwood branch (long uphill grind chain), heat lamp.
- Snake coils = rollers; its head is a hazard (bonk it and it strikes).
- Anti-grav: **Vine** track winding up and across the back wall.
- Wall rides: all four glass panes.
- Secrets: inside the hide cave; the rock shelf under the heat lamp (end of the branch grind).
- Letters: S-C-A-L-E.

### 2.5 Pinball Wizard (the surprise) — "ride the table"
*Philosophy:* a pinball machine is already a skatepark designed around momentum: orbits, ramps, bumpers, flippers.
You're the ball now. The plunger lane is the start, the flippers fire you back up the table, the orbit is a one-way
track, the wireform ramps are long looping grinds. The actual steel ball still rolls around — don't get flattened.
- Plunger-lane launch, two flippers (launch pads), three pop bumpers (bounce + score), slingshots, drop targets.
- Anti-grav: **Orbit** track around the top arch of the table.
- Wireform: chrome ramp rails that climb to the upper playfield.
- Secrets: the upper mini-playfield (wireform end); the saucer kickout (hidden portal under the ramp).
- Letters: T-I-L-T-!.

### 2.6 Dentist's Office — "the floor belongs to the Teefies"
*Philosophy:* a level about territory. The floor is hostile, the furniture is safe, and the goal is to take the high ground and then the throne.
- **Teefies** (sentient teeth, ~2/10 of player top speed): look for each other; 3+ together form a pack that rushes and lunges at a player on the floor;
  a lone Teefy flees. They can't climb (any step over 0.35), bump into walls and each other (daze), fall over after missed lunges and get back up.
  A lunge that connects knocks you over; the hand shoos them off and they scatter for ~5 s before regrouping. Ride into one at speed to bowl it.
- **Route up**: low shelf → steel table → instrument tray → counter → lightbox ramp → upper cabinet A → grind the lamp arm → upper cabinet B (only way there).
  Stranded Teefies on the table, counter and both cabinets flee you and only jump off when cornered (or bowled).
- **King Teefy**: when every Teefy is on the floor, the compartment beside cabinet B opens. Knock the King off and his toothbrush-head crown goes on
  your hand; every Teefy then follows at a distance, bows when you stop, dives out of your path, and only trips you by accident.
- The dentist (stomping, tapping feet) and his assistant (walks the length of the room) are hazards at foot level; the assistant also flattens Teefies.
- Grinding the lamp cuts to a high, wide shot of the dentist hunched over his patient.
- Floss Loop (anti-grav), letters T-E-E-F-Y, secrets behind the dentist and on cabinet B's top shelf.

### 2.7 Arcade Table — "the bullet hell is under your wheels"

You skate on the glass of a cocktail arcade cabinet while a slow shmup plays on the screen. The bullet hell is **opt-in**: it only runs while you're on the screen. Leave the screen and after 2.5 s it pauses ("INSERT COIN"), so the bezel, table, control panels, can and marquee are a safe skate area.

- **Bullets** are slow glowing orbs (2.9–6.2 u/s, faster each stage). They only reach about 1.1 above the glass, so **jumping clears them**. They despawn at the screen edge. A hit knocks you and clears every bullet within 7 units, so you can't get chain-hit.
- **Graze**: a bullet passing within 1.35 of you without hitting scores 20 + 5 × stage. Every 5th graze flashes a counter. 60 grazes is a goal.
- **Ships** are hologram sprites: drones (aimed 3-shot fans), ringers (radial rings) and spinners (3-arm spirals). Touch one in any state to smash it.
- **Byte Boss** every 4th wave sways across the north half and cycles spiral, ring and aimed-fan patterns. Only jumping into it hurts it (HP 3 + stage). Touching it on the ground knocks you. The coin kickers are there to get you airborne.
- **Pace**: waves get bigger each wave and stage. Clearing a stage (after the boss) pays 1,500 × stage.
- **Rest of the map**: a bezel roller you can roll over, with a grindable rim. Two control panels with ramps, a joystick-knob bump and arcade-button bumpers. A soda can reached by grinding the straw uphill (secret on top). A marquee with the Neon Climb anti-grav track up its face (secret at the end of the run).

## 3. Controls, stunts and feel (v0.22 pass)
- **Kick dead zone** (Settings, default 18°) and **swipe mode** (Mixed / Split). Optional **180 button** under JUMP.
- **Camera**: distance Close / Mid / Far / High angle; side Back of hand / Palm side / Auto (swings to the outside of turns).
- **Focus slow-mo**: release JUMP inside a 0.22 s window right after the charge ring fills (button flashes gold, says NOW!). No longer tied to the beat.
- **Grind balance**: a chain of BALANCE targets to tap while grinding. Timeout, size and unpredictability scale with *rail fatigue*
  (grind seconds since you last touched the ground), so ~10 s is doable and rail-to-rail circling can't go on forever. Missing one = lose balance and pop off.
- **Stunts**: tap a big quarter to start (Kickflip / Heelflip / Shove-It / Nose Hook). The quarter you last tapped repeats the starting trick.
  The other three quarters show specials at their centre: size + colour = difficulty (green / amber / red), shape = follow-up
  (square none, block arrow = press it and drag that way, squiggle = press it and swipe along a short path in one go, star = mash anywhere, target = tap big pop-up targets).
  v0.24 made every follow-up one motion from the button you pressed, with inward-pointing directions and bigger, slower targets. Offers are fixed per (starting trick, jump tier, quarter);
  arrow directions, squiggles and target positions re-roll every attempt. Jump tier: hop / full charge or ramp air / focus or big air.
  While stunting the HUD hides, a vignette fades in and the camera pulls back with speed.
- **Tutorial** level (menu → TUTORIAL): ten stations. Each card's objective must be done 3 times before the next card appears.
  Context cards pause at the right moment (first jump → tricks, first specials → shapes, first grind → balance, first wall ride, first track, first strip use);
  the trick and balance cards keep time frozen until the player acts. In the stunt station, more than 3 fails before 3 special types unlocks a
  TRICKS IS HARD button that turns on STUNT SLOW-MO (also in Settings for everyone). Grind section has an endless practice ring; anti-grav section
  is a closed loop with a long upside-down straight.
- **v0.23**: 180 now actually turns you around; wall rides face your travel direction and the board rights itself gradually in freefall;
  JUMP works on walls (wall jump with extra height); camera distance and angle are separate; Split mode steers with a STEER STRIP
  (Anchor: drag back eases the turn · Flip: changing direction turns the other way); optional KICK button; anti-grav tracks have yellow
  guard rails (the Mothership helix deliberately doesn't); closed-loop tracks count laps.

## 4. Acceptance checks (automated in `runLevelPlayabilityCheck`)
Spawn inside bounds and on a floor; ≥2 rails; ≥1 anti-grav track; 5 letters, none buried inside geometry; ≥2 secrets.

`KU.runGeometryCheck(i)` raycasts the drawn meshes against the collision heightfield: *invisible* (collision with nothing drawn), *ghost* (solid-looking mesh in the rider's space with no collision), buried rails/tracks. Intentional overlaps (hazards, portals, foliage, rails) are flagged `userData.ghostOK`. Remaining known items are single-cell seams and tiny props.

## 5. Next pass: other finger games (Jake's ideas, not built yet)
These need their own rig, controls and tuning, so each one is a mode, not a level.
1. **Car Window Run** (cheapest; do first): the two fingers sprint non-stop along a scrolling roadside skyline
   (fences, poles, rooftops, trees). Left thumb = jump (hold for height), right flick = dash/slide. Auto-runner
   scoring on distance + style; reuses the hand rig's gait animation at max speed with no board.
2. **Finger Roller Skates**: tiny skates on each fingertip. Alternating left/right swipes = strides (rhythm builds speed,
   like FLOW), both thumbs hold = crouch/glide. Works in the existing parks; grinds become skate soul/royale grinds.
3. **Tech BMX**: index + middle on the pedals, thumb + ring on the bars. Circular swipe on the right = pedal cadence,
   left thumb = bunny-hop / manual balance; air tricks are BMX ones (tailwhip, barspin, 360). Uses the same parks
   and anti-grav tracks; needs a bike rig and a new trick tree.
Shared groundwork: split the current skater into a `rider` interface (rig, pose, ground controls, trick tree) so modes
plug into the same levels, HUD, goals and update flow.

## 5b. Small hops (v0.26)
Jumps with under 0.65 s of predicted airtime (a minimum-charge hop is ~0.55 s) offer no stunts at all and score nothing (spins / on-beat need 0.6 s). A kick swipe released during such a hop is buffered and fires on landing. During any jump, the starting tricks only show while ≥0.3 s of air remains, and each special only while there's enough air to input and land it.

## 5c. Bumps, drag and the steer strip (v0.29)

- **Ground bumps depend on angle.** Head-on (within ~35 degrees of square) spins you round to face away with ~22% of your speed. Glancing hits ricochet off the wall with a 10-50% speed penalty (worse the squarer the hit). Grazes just scrape along the wall at ~96% speed. Constants live in `groundBump()`.
- **Coasting drag scales with speed** (`GROUND_DRAG_QUAD` 0.0055). Holding JUMP pauses drag until the charge ring fills (`CHARGE_T`), then normal drag resumes.
- **Steer strip** is 104 UI units tall (was 44) so a thumb can find it.

## 5d. Camera, snake and visuals (v0.30)

- **Camera occlusion**: each frame the camera checks a heightfield march plus a raycast against the level's big opaque meshes (`buildCamOccluders`, rebuilt on level load). It snaps in front of anything between it and the player and eases back out (`camS.occ`). Small steps (under 2.6 tall) still lift the camera over. Tall walls pull it in rather than perching it on top.
- **Snake Tank snake** is now a ball python: patterned body built to sit on the roller you ride, a smooth neck tube rebuilt each frame, a wedge head with slit-pupil eyes and a forked tongue. It tracks you within 22 units. If you're within 7.5 in front of it, it pulls back for 0.5 s (the tell), then strikes about 4.9 forward. Idle, its head sits high enough that floor riders only get bitten by a strike.
- **Visual pass**: soft contact shadows under every box, speed lines over 13 speed, a cyan wheel streak over 9 speed, and stronger concrete and panel floors in Deck Park and Test Chamber.

## 6. Tuning stats
Pause → EXPORT STATS shows JSON (current run + last 30 saved runs in localStorage `ku_stats_v1`): trick counts/points, special attempts by type and difficulty (tries / ok / seconds used), every grind (length, fatigue, balance hits, how it ended: balance / jump / hop / end / hazard), focus release offsets vs the charge-full moment, bails, knocks, kicks + average strength, jump tiers, wasted / off-angle landings. Paste it back to tune.
