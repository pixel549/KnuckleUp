# Knuckle Up — Expansion Level Pack: The Big Four

Status: playable level-design specification for implementation  
Target: existing Three.js/WebView fingerboard game  
Design rule: **easy to enter, hard to master**. Every district has a forgiving route, a technical route, and a high-risk line with visible landings. The board should carry momentum between features; this is not a platformer.

## World layout and access

Keep The Bathroom as the starting district and expand it into a connected mega-park. No level-select loading screen is required for the first implementation: ride through oversized doors, ramps, and open corridors into the new districts. Each district has a distinct silhouette and colour language visible from its entry.

World map, approximate centres (existing Bathroom remains near 0,0):

| District | Centre | Footprint | Signature height |
|---|---:|---:|---:|
| Laundry Mountain | (+105,+40) | 70 × 55 | 3 / 7 / 11 |
| Kitchen Catastrophe | (+115,-60) | 75 × 55 | 3.5 / 6.5 / 10 |
| Garage Rampage | (-125,-45) | 80 × 65 | 3.6 / 7.2 / 12 |
| Neon Rooftop | (-120,+85) | 80 × 55 | 2.4 / 6.8 / 13 |

Extend the world bounds and floor/walls to contain these districts, but keep each feature inside the existing max-height collision model's limits. Avoid overlapping two rideable surfaces at the same X/Z: the current heightfield returns only the highest surface and cannot support true underpasses. Add layered collision only as a separate physics task, not as a fake level shortcut.

## District 1 — Laundry Mountain

**Fantasy:** a gigantic laundry room where the player rides across a moving-day mess. Warm orange, wicker brown, towel stripes, pastel appliance enamel.

### Main route — The Wash Cycle
Start on a broad, low connector from the Bathroom. Build speed across a 3-unit rise onto the wide laundry deck. The deck is intentionally forgiving and has a long, shallow return ramp. Use a hamper lid as a small kicker, then a towel-stack bank to redirect the board into the next feature.

Sequence: connector → wide deck → hamper-lid kicker → towel-stack bank → long return → landing zone.

### Technical route — Ironing Board Express
A narrow ironing board rises to a 7-unit loft. The board's tip is a clean launch lip; the loft has a wide catch platform before narrowing into a short rail. Add a clothesline rail with two visible poles and a hanging-shirt silhouette (shirts are visual obstacles only unless collision is deliberately implemented).

### High-risk line — Spin Cycle
A washer drum sits beside the loft. Its circular opening is a visual landmark, not a hole to fall through. Launch from the board, clear the washer's outer rim, land on the loft rail, then transfer to the lower deck. Missing the loft should drop onto the main deck, not cause a bail.

### Goals
- Clean hamper-lid transfer
- Grind the clothesline from end to end
- Loft route: board → rail → loft in one linked combo
- Collect the three detergent-star tokens on the upper line

## District 2 — Kitchen Catastrophe

**Fantasy:** a countertop-sized kitchen during a ridiculous cooking disaster. Turquoise cabinets, hot pink appliances, yellow cookware, steam and splattered sauce decals.

### Main route — Counter Run
Enter from the Bathroom's shower/tub side through a broad 3.5-unit connector. Ride across a long cabinet run with drawer faces as visual rhythm. A cutting-board kicker launches over a safe, wide floor landing. A rolling pin is a low curved hump; it must redirect speed rather than stop the board.

### Technical route — The Chef's Line
A 6.5-unit rise leads to a long countertop. The counter edge is a grindable lip; add a suspended pan rail and a spoon-shaped transfer. The high line should reward rail-to-rail linking, but each rail has a visible drop to a catch zone.

### High-risk line — Hot Plate Gap
Launch from the counter across a clearly visible gap to a raised chopping-board platform. Put a large bright landing decal on the target. A short quarter-pipe on the far side can return the player to the low route. Do not put a goal trigger inside the landing collision volume.

### Goals
- Countertop gap transfer
- Pan-rail grind
- Rolling-pin carve without losing FLOW
- Chef's Line: two grinds and a clean landing in one combo

## District 3 — Garage Rampage

**Fantasy:** a cluttered garage transformed into a speed park. Deep violet shadows, rusty orange metal, teal car paint, hazard stripes.

### Main route — Workbench Speedway
A broad connector rises to the workbench deck. A tool chest creates two low steps with generous run-up. Ride across a bench-length speed line and use a toolbox ramp to launch back down.

### Technical route — Bonnet to Shelf
A car bonnet acts as a broad, sloped launch surface (not a detailed vehicle collision mesh). Transfer onto the 7.2-unit shelf, grind its long edge, then drop to a clear floor landing. Add a high shelf route with a visible safe drop and a more difficult rail transfer.

### High-risk line — Torque Wrench
Two parallel rails separated by a gap; the second rail is slightly higher. The entry is readable from the approach. A miss lands on the workbench route. Add a giant hanging wrench as an iconic landmark, placed outside the rideable line.

### Goals
- Bonnet launch distance
- Toolbox step-to-step transfer
- Shelf rail and safe drop in one combo
- Torque Wrench rail transfer

## District 4 — Neon Rooftop

**Fantasy:** an after-hours toy-city skate plaza built from glowing bathroom clutter. Electric cyan, magenta, ultraviolet, yellow signage, black graphic outlines.

### Main route — Glow Circuit
A broad 2.4-unit entry ramp leads to a large plaza. The plaza is the recovery zone: flat, wide, and safe. A low bank and a shallow quarter-pipe make it easy to turn around and build speed.

### Technical route — Signboard Heights
A 6.8-unit rise leads to the roof deck. Add a long neon rail, two staggered signboard platforms, and a transfer back to the plaza. Make the high route readable with bright edge trim and a distinct shadow band.

### High-risk line — Rooftop Afterburn
A tall quarter-pipe launches from the plaza to a 13-unit roof. The roof has a long rail and a dramatic but visible drop to the plaza. The player can bail out safely by dropping to the mid deck; the hardest route is roof rail → signboard transfer → roof landing.

### Goals
- Quarter-pipe launch to roof
- Roof rail transfer
- Plaza-to-roof-to-plaza linked combo
- Collect the neon star tokens without touching the floor

## Shared implementation contract

1. **Keep the existing control language.** Left-thumb charge/release jump, right-thumb kick, both thumbs for air tricks, existing trick tree and score system.
2. **Momentum is the reward.** Clean landings preserve speed. Features should redirect, launch, catch, or build speed; avoid dead-end props.
3. **Route readability.** Show the landing before takeoff. Use large silhouettes, colour-coded route bands, edge highlights, and clear safe catch zones.
4. **Recoverability.** Every high route has a safe drop. Most missed transfers land on a lower route instead of causing an instant bail.
5. **Access and mastery.** A new player can ride the main route without precision jumps. Optional lines require timing, angle control, speed management, and chained grinds.
6. **Touch-first camera.** Keep approach and landing targets in frame; do not hide them behind props. Add camera look-ahead for high-speed launches if needed.
7. **Performance.** Reuse geometry/materials, instance repeated laundry/kitchen/garage props, and avoid hundreds of outlined meshes. The Android WebView remains the performance target.
8. **Physics limitation.** The current terrain is a single max-height heightfield. Do not create rideable tunnels or overlapping decks until the layered surface model in `docs/PHYSICS_MOMENTUM_VERTICAL_LEVELS.md` is implemented.
9. **Acceptance test per district.** From its entry, complete the main loop without a bail; complete one technical transfer; miss the hardest transfer and recover onto the lower route; preserve measurable speed after a clean landing.
10. **Build integration.** Add each district as data-driven geometry in `www/game.js`; mirror the exact game source to `apk/assets/www/game.js`. Keep the source and packaged copies byte-identical. Do not bump Android version/signing metadata for level geometry alone.

## Implementation order

1. Expand world bounds, camera far plane, and world floor/walls.
2. Add Laundry Mountain main route and props; verify collision and momentum.
3. Add Kitchen Catastrophe, then Garage Rampage.
4. Add Neon Rooftop last because its large vertical launches stress camera readability.
5. Add district-specific goals and landmarks after the routes are rideable.
6. Run existing browser tests and add a scripted route test for each district; verify no page errors and no unexpected bail on the safe lines.
