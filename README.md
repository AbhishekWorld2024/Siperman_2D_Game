# Siperman 2D Web Swinger

A simple 2D side-scrolling web-swinging game built with HTML5 Canvas and vanilla JavaScript.

- Click to shoot web and attach to building edges
- Space or right-click to detach
- A/D or ←/→ to pump your swing
- W/S to reel in/out rope length
- R to reset if you get stuck

The physics are constraint-based: a rope of fixed length with gravity and collision against buildings. With enough momentum you can arc over rooftops.

## Run locally

No build steps. Any static server will work.

- Python: `python3 -m http.server 8080`
- Node (serve): `npx serve .`

Then open: `http://localhost:8080`

## Files

- `index.html` root page and instructions HUD
- `src/main.js` game logic (world generation, rope constraint, collisions, camera)

## License

MIT
