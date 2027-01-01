# FROSTLINE

FROSTLINE is a browser snow-skate racing game built with HTML, CSS,
JavaScript, and Three.js. The laptop is the console screen; your phone
becomes the controller.

Ride the line · Find your flow.

## Play

Open the game in a modern desktop browser (GitHub Pages or any static
host), or serve the project locally:

```powershell
python -m http.server 8080
```

Then visit `http://localhost:8080`.

### Phone controller (recommended)

1. On the laptop, click **Ride**. The game goes fullscreen and shows a
   QR code.
2. Scan the QR with your phone camera. The phone opens only the
   FROSTLINE controller — analog lean stick, L2 Slide / R2 Tuck
   triggers, and Slide / Jump / Tuck buttons — in landscape.
3. When the phone connects, the ride starts automatically on the
   laptop. If the phone disconnects, the game pauses and shows a
   fresh QR to reconnect.

The controller works on the same Wi-Fi, on a phone hotspot, and over
the internet: input rides a direct WebRTC link when possible and
falls back to a sealed MQTT relay otherwise. No account, no install,
free.

Prefer the keyboard? Click **Play on laptop** under the QR code, or
just play with touch controls when you open the game on a phone.

## Controls

| Action | Keyboard | Phone controller |
| --- | --- | --- |
| Steer / lean | Left / Right or A / D | Analog stick left / right |
| Tuck / speed | Up or W | R2, Tuck button, or stick up |
| Slide | Space | L2 or Slide button |
| Jump | J, S, or Down | Jump button |
| Pause | Escape | Controls panel → Pause |

Sensitivity, dead zone and optional tilt steering live in the
controller's Controls panel. Keyboard keys can be remapped in the
game's Controls screen.

## Courses

- **Snow Run** — First Snow. A quiet village under fresh snow. (Default)
- **Night Ride** — Aurora Drive. Northern lights and snow above the city.

## Riders

- **Kabir** — main rider, black Gen Z outfit, curtain middle-part hair
- **Sara** — white hair, cool jacket
- **Krish** — white tee and green jacket
- **Mikasa** — pink and black, pink hair

## The Frostline (Snow Surprise)

Something wakes in the snow ahead: a seam of light — today's line, the
same for everybody and new every morning — draws itself down the road
in long S-curves. The line is the path of a giant snow whale swimming
beneath the snow. Carve onto it to link: it pulls you forward, fills
the flow meter, scores every metre, and the whale rises to swim beside
you, back and dorsal fin breaking the surface. Leave the line and it
goes dark and the whale sinks away. Hold it to the end and the whale
breaches over the road in a great arc of snow spray — ride under it
for the bonus and speed surge. Snow Run's whale is powder-white;
Night Ride's glows with the aurora. Daily line names, streaks, ranks,
best coverage, and a shareable result keep the line worth chasing
tomorrow.

## Features

- The Frostline daily Snow Surprise event on both courses
- Race vs. Sara and endless game modes
- Two courses: Snow Run and Night Ride
- Character and skateboard wardrobe for all four riders
- Keyboard remapping
- Phone-controller pairing by QR, plus friend racing
- Responsive desktop and mobile layouts
- Local fonts and assets — no downloads after the page loads

## Project Files

- `index.html` - main game (laptop console screen)
- `controller.html` - phone controller (controller only, no game)
- `js/` - game systems, rendering, controller transport
- `assets/` - logo, favicon, fonts, theme music, and vendor files
- `cars/`, `skaters/`, `tex/`, and `fx/` - game resources
