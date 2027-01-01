# Rabitcon

A single-page Three.js meadow with a controllable rabbit, built for browsers with WebGL 2. All of the geometry, textures, and animation data needed at runtime are served locally. The reference screenshot is not used in the scene.

## Join the live meadow

Open [Rabitcon](https://alpenglow-zeta.vercel.app/). Register with a display name, unique username and password. Email is optional. Use **Log in** with your username and password to return to the same rabbit. You stay signed in for up to 30 days. **Settings → Log out** ends the session. Only one tab can play as that rabbit at a time.

New rabbits spawn on open grass at least 12 m from others. Open **Map** or press **M** to locate anyone in the valley. To meet at the original ridge, press **R** or choose **Return to start** in Settings.

Vercel uses Neon for profiles and sessions. Passwords use scrypt with individual salts. The browser receives an HttpOnly session cookie. The public player data includes the display name and username. Progression starts at level 1 with zero XP and an empty inventory. Email recovery and earning XP are not enabled. Local development and the Node preview use a separate SQLite file named `.rabitcon.sqlite`. Use Node.js 22.13 or newer.

The shared meadow supports 64 visitors. New arrivals retry when the room is full. Closing a page removes its rabbit. The server checks unresponsive connections every seven seconds. If a worker disappears, its players expire after 22 seconds without a heartbeat, at the next cleanup. A tab that reconnects within 90 seconds can reclaim its rabbit and position. If somebody occupies that spot, the server looks for a free spot nearby.

**Chat** opens with Enter or the existing chat button. Enter sends up to 180 characters and Shift + Enter adds a line. Select **Private**, choose one to seven online players, then **Open chat**. Send a message or join voice to notify them. Only the selected group receives private messages and call invitations. Private messages never appear over rabbits. Everyone in the group must be online to start voice or send new messages. Each tab holds its latest 120 entries for this page only, with up to 32 conversations. The server keeps no chat history.

**Join voice** requests microphone access in the selected conversation. Up to eight players can talk at once. Use the mic button to mute, select a speaker to silence them locally, or choose **Leave**. Closing the overlay keeps voice active. Switching conversations, leaving the page or losing connection ends your call. Rejoining always requires a click.

## Run locally

Double-click **Alpenglow.html** for solo play with the full scene and valley map. Multiplayer and chat need a shared server.

### Start an independent local room

Use Node.js 22.12 or newer. On a fresh checkout run the following in the project folder.

```sh
npm ci
npm run build
npm start
```

Open [the local meadow](http://localhost:4173/) on this computer. For other devices on the same network, use the **Join on LAN** address printed by the server. Everyone needs to use the same running server. To restart an existing build just run `npm start`. Stop with Ctrl+C. The default bind address is `0.0.0.0` on port `4173`. Set `HOST=127.0.0.1` for local access only, or change `PORT` to use another port.

### Hosting and voice

A plain HTTP LAN link supports movement, the map and text. For microphone access use localhost on the host machine or serve the site over HTTPS. Voice uses WebRTC between the participants. The default connection discovery service is Google's public STUN server. Some networks need a TURN relay. You can configure a JSON array of ICE servers through `VITE_ICE_SERVERS` before building. These settings are visible to browsers, so keep private relay secrets out of the build.

The live Vercel deployment routes `/meadow` to the Node WebSocket server in `api/meadow.js`. The Neon integration supplies `DATABASE_URL_UNPOOLED` on the server. A direct PostgreSQL connection is required for LISTEN / NOTIFY. The function initializes its presence table on demand. Never put this URL in client code or a Vite public variable. Production and previews use separate room keys. Browser sockets renew ahead of the function deadline. A successful handoff keeps the player and their voice call active.

PostgreSQL coordinates names, spawns, short-lived reconnection tickets and active positions. It stores ticket hashes and relays chat and voice setup without storing message history. Stale entries are purged on subsequent activity. Anyone with the website link can join, view all players on the map and participate in group chat. Voice audio goes directly between participants. Availability depends on the hosting and database plan quotas.

For development run `npm run dev`. Rebuild with `npm run build` after changes to update both `dist` and the standalone HTML. Run `npm run preview` to test the build. Vite development and preview each provide their own multiplayer room. Run `npm test` for the real-socket multiplayer tests. To include the separate two-server tests, provide `MEADOW_TEST_DATABASE_URL` with a direct connection string for a test database.

## Explore

| Action | Input |
| --- | --- |
| Move relative to the view | WASD or arrow keys |
| Sprint | Hold Shift while moving |
| Swim | Walk into the lake to paddle automatically. Use Shift or push the stick to its edge to swim faster. Stop to float or swim back to shore to walk. |
| Jump | Tap Space |
| Jetpack | Tap Space or the jump button outdoors for a jump with a quick suit animation. Hold to fasten the gear, lower the goggles and deploy the wings before takeoff. Steer with the camera, WASD, arrows or the touch stick. Release to fold away the gear and glide down. Over the lake you land in the water and start swimming. |
| Orbit the rabbit | Drag the landscape |
| Zoom | Wheel or camera distance slider |
| Face north | N |
| Open or close the valley map | M or tap the minimap to open |
| Track a landmark | Choose a place below the full map. Choose it again to clear the guide. |
| Kiss, wave or bow | Actions. Kiss blows a kiss solo or lets you invite a nearby rabbit within 3.2 m. |
| Open text and voice chat | Enter, T or Chat |
| Open or close nearby cabin doors | E or the door prompt on either side |
| Ride the zipline | E or Ride zipline on the upper deck |
| Board or leave the lake launch | E or tap Board boat / Leave boat |
| Take the helm | G or tap Drive boat |
| Open Clover & Pine | E or tap Open shop at the entrance |
| Throttle, reverse and steer | W/S and A/D, arrow keys or the touch stick |
| Wrap the nearest eligible rabbit in vines | V or the leaf button |
| Close a dialog | Escape or its close button |
| Return to the ridge | R |
| Show or hide the interface | H |
| Field bag | B or the backpack beside your health bar. Select Find to track a pickup on the minimap. |
| Settings and pause | Escape or the gear menu, then Controls & graphics |
| Fullscreen | F where supported |

Touch devices have a movement stick and jump button. Push the stick to its edge to sprint. Drag the rest of the view to orbit. World sounds start with the first interaction. The gear menu remembers your mute preference.

Walk over finds to collect them. A ruby heart restores up to 25 HP or goes in the bag at full health. Carrots restore 10 HP. Pink thorns take up to 15 HP and leave at least 1 HP. Coins add 5 to the wallet. Trade a glacier crystal for 20 coins in the bag. A found jetpack permanently unlocks the same gear as the shop. Pickups are personal and refill after five minutes, except owned gear. The shared server checks collection range and saves health and items to the account. Offline play uses this browser's solo save.

The map follows the actual terrain, trees, shoreline and cabins. Drag to pan, scroll or pinch to zoom, and select a player to locate them. **Face rabbit** turns your view toward that player. **Find me** centers your own marker. The setting and place names are fictional.

The explorable area is bounded by a 564 m × 564 m square. The rabbit stays on dry land and collides with tree trunks and the cabin exteriors. The farther mountain ranges provide the horizon.

## Carrot Rush

Press **M** or tap the minimap and select **Carrot Rush**. The farm is inland on the north side of Alpine Lake, about 23 metres northwest of the zipline landing. Stand in front of the striped counter and press **E** or tap **Play Carrot Rush**.

Choose solo practice or host a race for 2–8 rabbits. Other players join at the same counter. The host sets a 45 or 90 second round. Everyone selects **Ready up**, then the host selects **Start race**. Changing the duration clears readiness.

Your rabbit lines up during the countdown. Run over orange, golden and crystal carrots for 1, 5 and 10 points. Each carrot goes to the first rabbit to reach it and regrows after 7.5 seconds. The highest score wins. Race points stay separate from your field bag and wallet. The standalone file includes solo practice.

## Local daylight

**Settings → Local daylight** shows the local time, reference city and today’s estimated sunrise and sunset. Online, the clock synchronizes with the server during signup, on joining and through the regular connection heartbeat. The standalone file uses your device clock. All times use your browser’s time zone.

The default location comes from [IANA’s time zone table](https://data.iana.org/time-zones/tzdb/zone.tab). If the zone has no reference city, the game estimates daylight at the equator using the clock offset. For more accurate sunrise and sunset times, choose **Use my location** and grant browser permission. The game keeps the coordinates in memory for this session and never sends them to the room. Choose **Use time zone** to switch back.

The [solar position calculation](https://gml.noaa.gov/grad/solcalc/solareqns.PDF) uses the same sun direction for the sky, moving shadows, mountains and lake. The displayed times assume a level horizon. The mountain silhouettes can hide the sun earlier in the evening or later in the morning. Drag upward to see a high sun. Players in different regions share the same room and can see different skies.

At dusk the cabin windows and shop glow amber, cool lights trace the dock and zipline, and the boats carry navigation lights. Each rabbit lights a small circle that fades out over 3.65 metres. Press **M** or tap the minimap to see illuminated destinations and other rabbits.

## Implementation

- Vines require two grounded rabbits within 8 m and a clear path. The server anchors the target during 0.55 seconds of growth and three seconds of capture. Camera controls remain usable. Protection lasts six seconds after release. The caster can use the ability every 12 seconds.
- `src/vine-geometry.js` builds the shared mesh and `src/vines.js` animates the surface and shadows. `blender/Vines.blend` is an editable animation study generated by `scripts/editable-vines.py`. Changes to the Blender copy do not automatically update the procedural mesh.
- The map marks the zipline east of the ridge at (103, −4). Approach up the south steps. A one-way crossing to the north shore takes 26.5 seconds including boarding and dismount. One rabbit rides at a time. The room sends a start timestamp and pose, then each client follows the curve in `src/zipline-path.js`. A broken connection returns the rider to the nearer platform.
- The south dock starts at (2, −82), almost straight downhill from the ridge. Walk out toward the mooring. The launch carries one driver and three passengers. Slow down to pick up swimmers. Leave boat puts you on the dock or a clear nearby bank when available. In open water you swim beside the boat. Call boat returns an unattended launch to its berth.
- Clover & Pine sits at (16, 32), southeast of the starting ridge. Follow the bag marker and approach the front steps. The Alpine Jetpack costs 300 of the 500 starting Meadow coins. It equips automatically. Offline purchases are stored separately in this browser.
- Seat assignments and the latest motion state travel over the existing meadow socket. PostgreSQL stores one launch per room in `alpenglow_boats`. Driver input expires after 750 ms without renewal, then the boat coasts to a stop. A disconnect frees the seat and passengers can take over.
- `src/world.js` defines the terrain, lake basin, tree distribution, and cabin foundations. The height grid is shared between placement, movement and vegetation shaders.
- `src/solar.js` calculates solar position and daily events. `src/daylight.js` drives sky and landscape lighting in `src/nature.js`. The canopy shadow texture updates as the sun moves. `src/lanterns.js` draws the night lights and a shared texture for their illumination.
- `src/meadow.js` reuses instanced grass, seed heads and flowers around the camera. Wind and displacement near the rabbit run in the vertex shader.
- `src/lake.js` combines displaced water geometry with animated ripples, reflection rendering, depth-dependent color and shoreline shading.
- `src/forest.js` switches nearby firs to 3D meshes, uses transparent tree cutouts in the distance and for the aspens, and places the cabin models, reeds and stones.
- `src/play.js` handles keyboard, mouse, touch, camera collision, jumping and audio. `src/rabbit.js` animates the joints of the rabbit.
- `src/social.js` connects the live roster, the WebSocket client, chat, voice, map and remote rabbit animations. Cloned rabbits share the original model and textures with separate skeletons.
- `server/meadow.mjs` handles presence, movement validation, chat limits and session recovery. It shares collision checks with the browser. `server/voice.mjs` routes call setup between voice participants.
- Graphics defaults to Auto. Select High for the densest grass or Performance for fewer blades and lower pixel count.

## Assets and sources

The bundled models are in [public/models](public/models). The generation scripts are optional and are not run by the site.

- [White Pet Rabbit by Mint](https://mint.gg/free-3d-models/white-pet-rabbit), CC0. The downloaded mesh and PBR textures were adapted with a skeleton, vertex weights and fur. Rebuild with `python scripts/rabbit.py`, which fetches the original unless given a local GLB.
- [Alpine cabin](public/models/cabin.glb), modeled in Blender with procedural roof tiles, weathered timbers and a woodpile. See [the wood scan credits and regeneration guide](scripts/cabin-assets/README.md).
- [Fir](public/models/fir.glb) and tree cutouts generated with `node scripts/trees.mjs`.
- Mountain height and lighting data generated with `python scripts/peaks.py` using NumPy and Pillow.
- CC0 materials from Poly Haven include [Grass Ground](https://polyhaven.com/a/grass_ground), [Leafy Grass](https://polyhaven.com/a/leafy_grass), [Rock Ground](https://polyhaven.com/a/rock_ground) and [Rocky Terrain](https://polyhaven.com/a/rocky_terrain).

## Edit in Blender

Open the files in [blender](blender) with Blender 5.2 or newer. Their image textures are packed. The website reads GLBs separately, so saving Blender edits leaves the current website intact.

| File | Editable contents |
| --- | --- |
| [Rabbit.blend](blender/Rabbit.blend) | Pose the Rabbit armature in Pose Mode. Body, guard hairs, eyes, glints and whiskers are separate. |
| [FlightSuit.blend](blender/FlightSuit.blend) | Edit the separate goggle frame, lenses, instruments, guards and wings. The rabbit and pack are fit guides. Export only the flight gear collection with custom properties and vertex colors to `public/models/flight-suit.glb`. To regenerate both files from scratch, run Blender with `--background --factory-startup --python scripts/flight-suit.py`. |
| [Cabin.blend](blender/Cabin.blend) | The Cabin collection has 21 parts, including hinged doors, wall sections, firewood, tile sets and roof framing. The building is an exterior model. |
| [Fir.blend](blender/Fir.blend) | Edit the trunk, dry twigs and four foliage sections. Use Material Preview for needle transparency. |
| [Zipline.blend](blender/Zipline.blend) | Full-size stations, cable and trolley. Run Blender in the background with `--factory-startup --python scripts/zipline.py` to rebuild the editable file and the local-space GLB. The web scene supplies the cable curve and motion. |
| [Boat.blend](blender/Boat.blend) | South dock and four-seat launch, grouped separately. Rebuild the editable scene and `public/models/boat.glb` with Blender in the background using `--factory-startup --python scripts/boat.py`. |
| [Shop.blend](blender/Shop.blend) | Clover & Pine, including awning, flowers, lettering, lanterns and glazing. Run Blender in the background with `--factory-startup --python scripts/shop.py` to regenerate the editable model and `public/models/shop.glb`. |
| [Collectibles.blend](blender/Collectibles.blend) | Ruby heart, carrot, coin, crystal and thorns. Run Blender in the background with `--factory-startup --python scripts/collectibles.py` to regenerate this file and `public/models/collectibles.glb`. |
| Alpenglow.blend | The assembled valley includes the terrain and mountains, animated lake, rocks, reeds, trees, cabins, rabbit and a sample patch of grass and flowers. |

In the combined scene, use the Outliner to select a model or the first hut's individual parts. Other huts and nearby firs are collection instances. Use **Make Instances Real** for an independent object, then **Make Single User** for separate mesh data. Distant trees and aspens use textured planes. The rabbit is rigged in its rest pose. Real-time hopping, grass wind, camera-facing trees, and atmospheric lighting are implemented by the website. The lake has Blender shape keys for its waves.

To assemble a new combined file from the three standalone sources, run the following from the project root with Node.js, installed project dependencies and Blender on PATH.

```sh
blender --background --factory-startup --python-exit-code 1 --python scripts/editable-scene.py
```

This regenerates `blender/Alpenglow.blend`. Save edits under another name first. The three `scripts/editable-<model>.py` scripts regenerate their corresponding standalone sources and can overwrite edits, so use them only for rebuilding.

When sending changed models back to the website, export a separate GLB and test it in a working copy first. The current cabin and fir loaders consume one baked mesh each. The rabbit uses a specific skeleton, scale, pivot layout and mesh named `Coat`, plus facial details added in `src/rabbit.js`. Match those conventions or adapt the loaders before replacing the original GLBs. Run `npm run build` to refresh the offline version after changes.

