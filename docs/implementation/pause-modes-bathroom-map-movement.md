# KnuckleUp — Pause, Modes, Bathroom Map & Movement Pass

## Intent

Turn the current prototype into a coherent play space with clear session modes, reliable board physics, and expressive finger locomotion. Implement against the existing game architecture and input conventions; this document defines expected behaviour, not a replacement engine or unrelated feature set.

## 1. Pause

- Add a persistent, easy-to-hit pause control during gameplay.
- Pause must freeze gameplay simulation, board/finger movement, trick progression, timers, and any gameplay animations that advance independently of the simulation.
- Show a compact pause overlay with **Resume** and **Restart**. Return to the mode/map selection flow only if that flow already exists.
- Resume returns to the exact paused state; it must not reset the run or consume elapsed timed-mode time.
- Prevent gameplay gestures from firing while the pause overlay is open. UI controls must remain interactive.
- Support the platform's normal pause/back behaviour where applicable, without creating duplicate pause states.

## 2. Modes

Provide a mode choice before a session begins:

### Timed
- Start a visible countdown when gameplay actually begins, not while the player is selecting a mode or loading.
- Pause freezes the countdown.
- When time expires, stop accepting movement/trick input and show the existing results/end-of-run flow if one exists. If no results flow exists, provide a simple end state with **Restart** and **Free Roam**/mode selection.
- Keep the duration configurable in one place; do not hard-code it across gameplay scripts.

### Free Roam
- No countdown or time-expiry state.
- The player can explore and practise indefinitely.
- Restart returns the player and board to the mode's spawn/reset state.

Both modes use the same bathroom map, movement, collision, and trick rules.

## 3. Bathroom map redevelopment

Replace the current map layout with a recognisable, playable bathroom rather than a generic flat arena with bathroom props.

- Establish a clear bathroom footprint and visual read: tiled floor and walls, a vanity/sink and mirror, toilet, shower or bath area, door/entry, and appropriate bathroom storage/details.
- Arrange fixtures with believable scale, spacing, and orientation. Avoid cluttering the main rideable area.
- Preserve a generous, continuous practice area for rolling, turning, and landing tricks. The player must be able to move between useful areas without being forced through decorative props.
- Give every major fixture a deliberate collision treatment: solid body, walkable/rideable surface where appropriate, or non-colliding decoration.
- Use the map's geometry and lighting to make edges, gaps, and rideable surfaces readable.
- Keep the map performant; prefer reusable modular tiles/fixtures and simple collision meshes over expensive per-detail collision.

## 4. Board collision and clipping

Fix cases where the board clips through map geometry, particularly during fast movement, rotations, and trick animations.

- Separate visual board geometry from its collision representation.
- Ensure walls, vanity/toilet/shower bodies, floor edges, and other intended obstacles have correct colliders and collision layers.
- Use continuous/swept collision or sub-stepping for fast board motion where discrete frame checks allow tunnelling.
- Do not teleport the board through solid geometry to complete a trick or snap a landing.
- Resolve collision before applying landing alignment; preserve a valid board position and orientation when a landing is blocked.
- Avoid oversized invisible colliders that make visibly open space unusable.
- Verify collisions from multiple approach angles and during a 180 turn, not only while moving straight.

## 5. Finger movement should read as legs

Improve the fingers' movement so they feel like two small legs supporting and propelling the player.

- Use alternating steps during forward movement, with feet lifting, swinging forward, planting, and pushing off.
- Keep the planted finger/foot stable relative to the ground during its stance phase instead of sliding continuously.
- Use a clear gait cycle whose cadence responds to movement speed; idle should settle into a natural stance.
- Include appropriate weight shift and small body/finger bob, but avoid excessive wobble that makes board control difficult.
- Movement direction and facing should agree. Turning should transition smoothly rather than snapping the fingers independently of the board.
- Keep animation grounded to the actual floor and avoid foot penetration or floating on uneven/raised geometry.

## 6. Inverted-U swipe for a 180

Recognise a deliberate swipe that travels **up, then curves back down/around** (an inverted-U or up-and-back gesture) as a 180-degree turn.

- Track the gesture as a path, not just two unrelated swipe directions.
- Require a clear upward segment followed by a return/curved segment, with a configurable minimum travel distance and reasonable completion time.
- Trigger one 180 per completed gesture; ignore partial gestures, tiny jitter, and accidental taps.
- Use the current movement/facing direction to determine the turn axis and direction consistently.
- Drive the board through a controlled 180-degree rotation while keeping the player/fingers coordinated.
- Keep the board subject to collision throughout the turn. If blocked, resolve safely rather than clipping through the obstacle.
- Provide a small visual or animation cue so the player can tell the gesture registered.
- Tune thresholds for touch input and test with different screen sizes/aspect ratios.

## Acceptance checklist

- Pause/resume preserves the exact session state and freezes the timer in Timed mode.
- Timed and Free Roam are selectable and behave distinctly; Free Roam never ends due to time.
- The map reads unmistakably as a bathroom and retains a clear, continuous practice area.
- Board does not tunnel through major bathroom fixtures during fast movement or 180s.
- Finger gait alternates, plants, and pushes off without obvious ground sliding.
- An intentional inverted-U swipe produces one clean 180; incomplete/noisy gestures do not.
- All new gameplay input is disabled while paused or after a timed run ends.
