# Knuckle Up: Standalone level split and playability pass

## What changed
- The former 16-district mega-park is now a 16-entry level-select list: Bathroom, Laundry Mountain, Kitchen Catastrophe, Garage Rampage, Neon Rooftop, Sewer Surf, Roof Rat Run, Office After Hours, Toybox Assembly, Mall Madness, Aquarium Drift, The Stacks, Arcade Afterburn, Greenhouse Glide, Construction Chaos and Orbit Room.
- Selecting a level hides the other level's meshes, rails and environment. Each map has its own floor pad, perimeter and spawn point; ground and airborne movement bounce at that map's bounds.
- The eleven newer districts now have a three-part ride loop: a low entry/main line, a raised transfer with a return ramp, and a side transfer/return. A lower kicker/deck line and four themed rail lines create alternate trick and grind routes.
- The large themed props are moved toward the perimeter instead of sitting directly in the easiest entry lane.
- The editable source and Android WebView copy must remain byte-for-byte identical.

## Geometry smoke test
With the game loaded in a browser, set `window.KU_TEST = true` before loading `game.js` to suppress the animation loop, then run:

```js
window.KU.runLevelPlayabilityCheck()
```

The report checks all 16 spawn points against their bounds, verifies active rails are assigned to the selected map, and samples the main, side and low routes of the eleven new districts for abrupt height discontinuities and a reachable upper deck. It also samples the Laundry entry/upper return, Kitchen transfer/return, Garage transfer/return and Neon bridge/high-line return. An independent formula audit sampled 38 route lines across the 16 maps; none had a neighbouring sample height step above 1.6 board units, and the eleven new high lines return to ground. A passing geometry check is necessary, not sufficient: it does not emulate real finger swipes, device performance or human landing judgement.

## Hands-on acceptance pass
For each map, play Free Roam and verify:
1. Spawn begins on the intended entry line and the camera points into the course.
2. Kick + charged jump can clear the first gap/transfer without needing maximum charge every time.
3. The raised route can be reached, ridden, and returned to the lower course; no high deck ends in an unavoidable fall.
4. Side and low routes connect to a rideable surface and do not force a collision with a landmark.
5. At least two rails are reachable with a normal jump and the grind magnet catches them consistently.
6. Bouncing off the perimeter returns the board to the map rather than letting it enter another level.
7. No invisible collision blocks the intended route; no landmark sits across the entire playable width.

## Verification status
The source includes an in-game geometry report for the route checks above. Android packaging is handled by the repository's push-to-main workflows. A build passing proves the WebView source packages; it is not a substitute for a real-device thumb-control test. Record any failed level by name and route (entry / main / side / high / low / landing) so its geometry can be tuned independently.


## Bathroom density and level-selection update
- The Bathroom room shell, floor and ceiling now match the compact play bounds (about 124 × 92 board units) rather than the former mega-park room dimensions.
- The home screen has Level Select, and the session chooser also shows the currently selected map with a Change button, so switching levels is available immediately before starting Timed or Free Roam.
- Added linked low-height transfers around the vanity shelf, folded towels, bath mat, soap box and bath stool, with nearby grind rails. Added wall-side storage, towel stacks, bottles, a bucket/mop, bath toys and mirror dressing to break up open floor without closing the primary routes.
- These are geometry and visual-density changes. They still require thumb-control playtesting on device for jump distance, landings and whether any new obstacle feels awkward.
