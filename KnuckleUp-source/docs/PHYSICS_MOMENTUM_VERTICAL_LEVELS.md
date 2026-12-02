# Physics, Momentum & Vertical Level Pass

## Intent
KnuckleUp is a fingerboard game, not a character platformer. The board should feel like a small, weighty object with speed, grip, pop, and consequences. The room should be a skatepark made from oversized bathroom objects: a route is a sequence of opportunities to preserve speed, launch, transfer, grind, and land.

This is a design and implementation brief for the existing Three.js/WebView build. Main remains the source of truth for code and values.

## Current implementation observations
- Movement is fixed-step at 120 Hz and uses board-length units.
- Ground movement derives acceleration from terrain gradient; ramps can accelerate or slow the board.
- Repeated kicks build FLOW and increase the speed cap.
- Ground movement loses speed through velocity-dependent drag; sideways drift is strongly damped.
- Jump velocity inherits board speed and terrain slope. Airborne motion uses gravity and currently has little explicit air resistance.
- Landing projects velocity onto the landing surface, then converts it to forward board speed. A sideways landing above the stack-angle threshold bails.
- Rails have their own along-rail speed and friction.
- Terrain collision is a max-height heightfield: overlapping shapes resolve to the highest surface. It cannot correctly represent an underpass, tunnel, or two independently rideable surfaces.

The last point is the key level-design blocker. Simply stacking more boxes into the existing heightfield makes the upper surface hide the lower one. Vertical level design needs a layered surface model, not just more heightfield shapes.

## Physics goals

### Momentum should be a resource
- Preserve meaningful speed after a clean landing; ride away and link into the next feature without an immediate kick.
- Landing speed loss should depend on impact, alignment, and surface angle, not apply a universal reset.
- Uphill travel converts speed into height; downhill travel returns some potential as speed.
- FLOW rewards rhythm and route planning, but is not the only way to maintain fun speed.
- Hard carves redirect velocity progressively. Avoid instantaneous heading changes.
- Ground and rail friction must be tuneable independently.

### Air control should shape, not erase, launch momentum
- Launch velocity inherits horizontal board velocity and ramp direction.
- Air steering/spin may rotate the board and slightly influence trajectory, but must not create large horizontal speed from nothing.
- Distinguish board orientation from travel direction. Slightly off-axis landings can ride out; severe sideways impacts still bail.
- Add a readable landing window: show projected touchdown point and approximate alignment near landing, without covering trick prompts.
- Elevated and sloped landings use the surface normal and preserve tangent velocity.

### Tune by measurement
Create a repeatable physics test scene or harness:
1. Flat-ground coast-down from speeds 4, 8, 12, and 16.
2. Kick impulse at low, medium, and near-cap speed.
3. Downhill and uphill ramp traversal.
4. Jump from flat ground and a kicker at equal incoming speed.
5. Land aligned, 30 degrees off-axis, and 60 degrees off-axis.
6. Rail entry, mid-rail speed, and pop-off transfer.

Record speed before/after, airtime, horizontal range, and landing speed. Keep the 120 Hz fixed step. Tune drag, gravity, pop, kick, air steering, and landing loss as a coherent set.

## Layered collision and level architecture

### Required surface model
Replace the single height-at-x/z assumption for rideable geometry with surface queries that can return multiple candidates at the same x/z:
- surface ID and type
- top height and normal
- x/z bounds or footprint
- collision side faces
- optional launch lip / quarter-pipe behaviour
- rail or grindable-edge metadata
- material properties (grip, bounce, grind friction)
- layer / route membership

Grounding chooses the reachable surface immediately below the board, with a small snap tolerance. Airborne collision checks the swept board path against platform tops and side faces. Keep a compatibility wrapper for the existing single-layer floor so the bathroom remains playable while new surfaces are added.

Do not implement upper platforms as invisible heightfield patches: that erases the lower route and creates false walls. Underpasses require explicit underside clearance and side collision.

### Vertical readability
- Use at least three distinct elevations in a vertical test level: floor, mid-level, and upper route.
- Every elevated route has at least two exits: a safe drop and a skillful transfer/launch.
- Place openings and gaps where the camera can see the destination before commitment.
- Keep headroom for intended pop and trick animations.
- Keep goal triggers out of collision volumes and visible from the approach camera.
- Use silhouettes, colour bands, decals, and prop scale to communicate elevation and route affordances.

## Prototype level: Bathroom — Stack Attack
A vertical remix of the existing bathroom, not a replacement theme.

### Route layers
- **Ground route (Y 0–4):** start zone, soap slide, long floor carve, low hump, forgiving rail entry. Recovery route; retain flow after a modest mistake.
- **Mid route (Y 4–10):** vanity countertop, towel hill, hamper deck, tissue-box transfer. Connect with a ramp, quarter-pipe, and rail. Include a mid-to-mid jump that does not touch the floor.
- **Upper route (Y 10–16):** cistern/top-shelf route and narrow high rail. Shorter and riskier, with a clear launch back down or transfer to mid.
- **Vertical spine:** one large quarter-pipe or curved launch between ground and upper route. Destination landing zone must be visible from takeoff.
- **Underpass:** rideable ground shortcut beneath vanity/upper deck. This proves independent surfaces work.

### Flow loop
Start on ground → build speed through low hump → launch to vanity mid-route → grind towel rail → pop onto upper route → collect high-risk goal → drop or transfer to quarter-pipe → land on ground with enough speed to continue.

Provide a lower-risk alternate loop through floor and mid route. A player can complete a run without mastering the upper route, but the upper route offers better score, flow, and spectacle.

## Additional level themes
1. **Laundry Mountain:** stacked baskets, folded towels, ironing-board ramps, hanging rails, rolling hamper. Focus on uneven surfaces and quick transfers.
2. **Kitchen Catastrophe:** countertops, cutting-board kickers, drawer ledges, chair rails, sink basin. Focus on narrow landing targets and route choice.
3. **Garage Rampage:** toolboxes, workbench levels, shelving, car bonnet, floor ramps. Focus on long speed lines, big drops, and rail chains.

Each level has a safe line, technical line, and high-risk/high-reward line. Reuse physics and modular geometry; do not hand-code a separate movement model per level.

## Fun / level design rules
- Every major feature builds speed, redirects speed, launches, catches a grind, creates a transfer, or offers a risk/reward choice.
- Avoid dead-end platforms unless they are intentional trick showcases with a clear exit.
- Build sequences, not isolated obstacles: approach, feature, airtime, landing, next feature.
- Include at least one optional shortcut and one recoverable bailout route per level.
- Missed transfers should often land on a lower route rather than instantly stop the run.
- Goals reward route mastery (clean transfer, rail-to-rail, upper route, gap range), not only raw airtime.
- Camera blockout matters: show the landing before launch whenever possible.

## Acceptance checklist
- [ ] Clean landings preserve speed for the next feature.
- [ ] Momentum is visibly gained/lost on slopes and ramps.
- [ ] Board orientation and travel direction are distinct in air and at landing.
- [ ] Sideways landings have graded outcomes: ride-out, speed loss, or bail.
- [ ] Multiple rideable surfaces coexist at one x/z without hiding the lower surface.
- [ ] Ground-level underpass works beneath an upper platform.
- [ ] Vertical test level has three elevations and a complete route loop.
- [ ] Every elevated route has a safe exit and skillful transfer.
- [ ] Tests cover coast-down, kick, slope, jump, landing, and rail momentum.
- [ ] Existing touch controls, trick prompts, score goals, and bathroom level remain functional.
