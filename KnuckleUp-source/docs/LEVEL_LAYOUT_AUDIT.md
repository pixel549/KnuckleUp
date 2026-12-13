# Level layout audit and scouting camera

## Scouting camera

The stationary scouting inset is loaded by `www/index.html` after `game.js`.

- It appears automatically after the rider has remained on the ground with effectively zero linear velocity for 0.22 seconds.
- It is positioned in the top-left corner and uses a separate Three.js perspective camera rendered into a scissored viewport.
- Swipe inside the inset to pan yaw and pitch. Touches are captured by the inset and do not reach the riding controls.
- It is observational only: it does not write to player position, velocity, facing, steering, jump state or game time.
- It hides as soon as the player moves, leaves the ground, pauses, or changes to another game mode.
- The scouting camera is intentionally independent of the normal follow camera and its occlusion smoothing.

### Acceptance checks

1. Start a level and remain still: inset appears after a short delay.
2. Swipe horizontally and vertically inside the inset: view rotates smoothly, with pitch clamped.
3. Swipe or tap outside the inset: normal game controls remain unchanged.
4. Kick, jump, grind, ride a track or move: inset disappears immediately.
5. Stop again: inset returns, facing the rider's current direction.
6. Confirm no change to player coordinates, speed, score, timers or physics while looking around.
7. Test in Android WebView in landscape, including a narrow phone viewport.

## Geometry and layout audit

The game already exposes two developer checks through `window.KU`:

- `KU.runGeometryCheck(levelIndex)` compares the collision heightfield against rendered meshes and reports invisible collision, ghost solids and buried rails/tracks.
- `KU.runLevelPlayabilityCheck()` checks level spawn points, rails, tracks, letters and secrets.

These checks are useful but are not a substitute for a visual and hands-on pass. The geometry checker samples the level at 1.5-unit intervals, so thin edges and small props can still need manual inspection.

### Required audit per level

1. **Spawn and boundaries**
   - Spawn is on a safe, visible, rideable surface.
   - Every intended route stays within the level bounds.
   - No visible floor or platform extends beyond its collision footprint.
2. **Surfaces**
   - Every ramp, platform, bowl, mound and transfer has matching visible geometry and collision height.
   - Collision does not extend through empty-looking space.
   - No solid-looking platform is non-collidable unless it is clearly decorative.
3. **Rails and tracks**
   - Rails are visible, reachable and not buried in platforms.
   - Rail height and endpoints agree with the grind path.
   - Anti-gravity tracks are visible, have clear directional markings and do not intersect solid scenery unintentionally.
4. **Walls and hazards**
   - Wall-ride panels are visually distinct and match their rideable bounds.
   - Hazards have readable silhouettes and fair clearance.
   - Decorative props do not accidentally obstruct the playable route.
5. **Secrets and pickups**
   - Letters and secrets are visible from at least one intended approach.
   - Their collection volume matches their visible location.
6. **Play test**
   - Ride each main route at low and high speed.
   - Test transfers, landings, wall rides, grinds and track entries from both directions where relevant.
   - Check that the camera does not hide the next landing or make a collision appear unfair.

### Suggested issue labels

- `INVISIBLE COLLISION`: rider is blocked or lifted by geometry that is not visibly represented.
- `GHOST SOLID`: visible solid mesh occupies rider space but has no corresponding collision.
- `BURIED RAIL/TRACK`: grind or track geometry intersects a collision surface.
- `MISMATCHED FOOTPRINT`: visible footprint and collision footprint differ.
- `UNREADABLE ROUTE`: route exists but the player cannot easily distinguish its intended path.
- `VISUAL CLUTTER`: decoration obscures route edges, hazards or landings.

## Environment readability pass

Use texture and prop language to communicate gameplay, not just to fill empty space.

- **Rideable surfaces:** distinct material treatment, edge trim and readable height changes.
- **Grind rails:** bright but restrained rail caps, visible endpoints and consistent yellow route language.
- **Anti-gravity:** cyan emissive strips and directional chevrons repeated along the full route.
- **Wall rides:** green panels or chevrons with a strong wall silhouette.
- **Boosts and launchers:** orange directional markings and a clear approach lane.
- **Hazards:** red warning accents, strong silhouette and visible active area.
- **Secrets:** small sparkle or colour accent; avoid making every decorative object glow.
- **Background architecture:** larger forms establish the room or district; medium props establish function; small props provide close-up texture.
- **Material variation:** use tile seams, grout, bevels, wear, water marks, fabric folds, metal joints and edge highlights to separate surfaces that currently share one flat colour.

Keep the ride line readable at game speed. Do not place small high-contrast detail directly across the main route where it could be mistaken for a rail, hazard or collectible.

## HTML level workshop

Open `www/level-editor.html` directly in a desktop or mobile browser. It is a standalone top-down planning editor with a palette for spawn points, solid platforms, ramps, rails, anti-gravity tracks, wall rides, props, hazards and secrets. It supports drag placement, object inspection, duplication, deletion, local save/load, JSON import/export and basic bounds/dimension checks.

The editor currently exports a versioned `knuckleup-level-draft` JSON format. The live levels are still authored through the existing `game.js` level builders, so editor JSON is a planning/export format and is not yet a drop-in runtime level pack. A conversion/import layer is required before exported drafts can populate live game geometry.
