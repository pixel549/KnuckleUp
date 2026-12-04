# Knuckle Up — 16 District Mega-Park

## Design promise

At least sixteen distinct level districts in one giant rideable world. The Bathroom is the starting hub; the existing Laundry Mountain, Kitchen Catastrophe, Garage Rampage and Neon Rooftop remain the first expansion ring. Eleven stranger districts form the outer ring.

The Tony Hawk / Jet Set Radio Future reference means **strong visual identity, memorable landmarks, multiple route choices, flow and exploration**—not a collection of flat ramps. Each district has:
- an obvious, forgiving main line that a new player can ride into immediately;
- an elevated line with a transfer or rail;
- a hard optional line with a visible catch zone;
- one signature landmark and a distinct colour/silhouette;
- at least one way to loop back toward the main route.

The current game uses a single max-height collision field. Do not build overlapping rideable decks, tunnels beneath decks, or true stacked floors until layered collision exists. The routes in this pass are separated spatially and connected by broad ground-level travel.

## The 16 districts

| # | District | Signature fantasy |
|---:|---|---|
| 1 | Bathroom | Familiar starting playground; tub, shower, toothbrush and towel rails |
| 2 | Laundry Mountain | Washer drum, towel-stack kicker, ironing-board loft and clothesline |
| 3 | Kitchen Catastrophe | Counter runs, drawers, pan rail, rolling-pin hump |
| 4 | Garage Rampage | Workbench, toolbox steps, car bonnet launch and shelf line |
| 5 | Neon Rooftop | Glow plaza, quarter-pipe, rooftop rail and signboard transfer |
| 6 | Sewer Surf | Huge storm drains, slime banks, grate rails and pipe-mouth transfers |
| 7 | Roof Rat Run | Attic rafters, insulation bales, roof beams and a skylight-shaped target |
| 8 | Office After Hours | Desk islands, rolling-chair carousel, copier launch and cubicle-wall transfers |
| 9 | Toybox Assembly | Giant gears, toy blocks, conveyor rhythm and wind-up machine landmarks |
| 10 | Mall Madness | Shopfronts, escalator-like banks, food-court tables and atrium rail |
| 11 | Aquarium Drift | Fish silhouettes, bubble markers, coral-like banks and a giant viewing-window landmark |
| 12 | The Stacks | Book towers, shelf-end transfers, rolling ladder and long library table |
| 13 | Arcade Afterburn | Cabinet alleys, glowing screen faces, token-ring rail and high-score sign |
| 14 | Greenhouse Glide | Planter rows, oversized leaves, watering-can landmark and glasshouse arch |
| 15 | Construction Chaos | I-beams, scaffold decks, suspended load landmark, concrete banks and hazard-striped routes |
| 16 | Orbit Room | Planetary centerpiece, orbital ring, satellite blocks and starfield-colour platforms |

## Outer-ring world placement

New districts are placed in two outer rows, away from the original bathroom and first expansion ring. Approximate centres are game-world coordinates; keep the areas inside the expanded room boundary.

| District | Centre (x,z) |
|---|---:|
| Sewer Surf | (-330, 190) |
| Roof Rat Run | (-200, 190) |
| Office After Hours | (-70, 190) |
| Toybox Assembly | (60, 190) |
| Mall Madness | (190, 190) |
| Aquarium Drift | (320, 190) |
| The Stacks | (-330, -190) |
| Arcade Afterburn | (-200, -190) |
| Greenhouse Glide | (-70, -190) |
| Construction Chaos | (60, -190) |
| Orbit Room | (190, -190) |

## Route design details

### 6. Sewer Surf
**Main line — Drain Run:** enter through a huge circular pipe landmark and follow a broad low bank past a grate. The route should feel damp and fast, with teal-green concrete and rusty metal.

**Technical line — Grate Grind:** a long grate rail leads onto a raised maintenance lip, then returns to the bank.

**Hard line — Slime Transfer:** launch across a narrow channel to a pipe-side ledge. The channel is visual only; its floor remains a safe catch surface. Missed transfers drop onto the lower run.

### 7. Roof Rat Run
**Main line — Eaves Cruise:** ride along wide attic decking with roof beams overhead and stacked boxes as rhythm features.

**Technical line — Rafter Rail:** transfer from a broad beam to a narrow ridge rail and land on a bale platform.

**Hard line — Skylight Skip:** jump between two roof-bay platforms around a bright skylight landmark. Keep the target landing broad and visibly edged.

### 8. Office After Hours
**Main line — Cubicle Circuit:** broad desk islands and low divider banks create a flowing slalom.

**Technical line — Copier Pop:** launch from a copier-sized block to a long desk edge, then rail the cubicle cap.

**Hard line — Chair Spin:** a circular chair-base feature feeds a desk-to-desk transfer. The chair is a visual landmark; avoid small collision clutter around the wheels.

### 9. Toybox Assembly
**Main line — Block Party:** oversized toy blocks form a simple step-and-bank rhythm.

**Technical line — Gear Train:** ride a low conveyor-like deck, grind a gear-rim rail, then transfer to a raised assembly platform.

**Hard line — Wind-Up:** chain two small launches around a giant wind-up gear. Misses land on the block route.

### 10. Mall Madness
**Main line — Food Court Flow:** tables and broad shopfront banks create an accessible loop.

**Technical line — Escalator Line:** a long diagonal bank rises to a balcony-like deck with a rail.

**Hard line — Atrium Gap:** transfer across the open centre to a shop sign platform. Use bright trim and clear landing markers.

### 11. Aquarium Drift
**Main line — Reef Run:** wide blue platforms with fish silhouettes and coral-like banks.

**Technical line — Bubble Rail:** grind the viewing-window edge and transfer onto a raised reef platform.

**Hard line — Shark Tank:** a fast launch past a giant shark silhouette to a broad elevated landing. The tank is not a lethal pit; falling returns to the low route.

### 12. The Stacks
**Main line — Quiet Lap:** broad library table, book-stack steps and shelf-end banks.

**Technical line — Rolling Ladder:** grind the shelf edge and transfer onto a long reading-table line.

**Hard line — Dewey Drop:** launch from a high book tower to a marked table landing, then ride a low return.

### 13. Arcade Afterburn
**Main line — Cabinet Alley:** wide cabinet lanes with neon screen faces as visual rhythm.

**Technical line — Token Loop:** a token-ring rail links cabinet tops and a raised score platform.

**Hard line — High Score:** launch through the cabinet alley, land on the high-score sign deck and return via a safe bank.

### 14. Greenhouse Glide
**Main line — Planter Path:** long low planter rows and broad glasshouse banks.

**Technical line — Vine Line:** grind a greenhouse arch and transfer between raised planter edges.

**Hard line — Watering Can:** launch around an oversized watering-can landmark to a clear upper landing. Plants should be visual blockers only unless their collision is intentionally authored.

### 15. Construction Chaos
**Main line — Site Run:** concrete banks, hazard stripes and scaffold rhythm.

**Technical line — I-Beam:** grind a broad beam and transfer to a scaffold deck.

**Hard line — Suspended Load:** jump past a hanging block to a marked platform, then drop to the safe main route. No moving hazards in the first pass.

### 16. Orbit Room
**Main line — Moonwalk:** wide low platforms circle a planet centerpiece.

**Technical line — Orbital Rail:** grind the orbital ring and transfer to satellite platforms.

**Hard line — Escape Velocity:** launch from a raised platform to a high satellite landing, with a wide lower recovery deck beneath it.

## Implementation state and follow-up requirements

The first geometry pass adds all eleven outer districts to `www/game.js`: each has a broad entry ramp, main deck, raised transfer, high deck, themed landmark props and a signature rail. World bounds and ceiling were expanded. The APK asset copy must remain byte-identical to the source copy.

This is a **layout/geometry pass**, not final level polish. Next:
1. Playtest each district at touch-control speed; tune approach angles, landing widths and camera framing.
2. Add district-specific objectives, collectible routes and score challenges.
3. Replace placeholder box-like landmarks with bespoke silhouettes and stronger materials/lighting.
4. Add a world map / district name markers so players can navigate the mega-park.
5. When layered collision is implemented, redesign select districts with real tunnels, bridges, underpasses and stacked rooftop paths.
6. Add a dedicated automated safe-route test per district and verify no unexpected bail.

Acceptance standard: a first-time player can find and ride the main line without a precision jump; skilled players can discover a higher route and link multiple features; failure on the hardest line drops the player into a recoverable route rather than stopping the session.
