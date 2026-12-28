# Far Road

A free-roam motorcycle game that runs in the browser, on phone or desktop. You ride a classic scrambler through an endless generated world of lakes, mountains, forests and towns. There are no missions.

![Far Road](docs/preview.jpg)

## Controls

| Key | Action |
| --- | --- |
| W, S | Gas, brake |
| A, D | Steer |
| Space | Rear brake |
| Shift | Wheelie |
| C | Change view |
| F | Cruise |
| J | Go to a ramp |
| O | Photo mode |
| M | Map |
| Esc | Menu |

On a phone, steer with your left thumb and use the buttons on the right. If the phone sends tilt data, you can switch on **Tilt steering** on the start screen and steer by turning the phone. If it runs slowly, lower Menu > Graphics.

## Files

- `docs/` is the website. It needs no build step to host.
- `src/` holds the source. `python3 build.py` joins it into `docs/index.html`.
- `tools/tex.c` draws the ground, road and leaf textures.

To run it on your computer: `python3 -m http.server -d docs`, then open http://localhost:8000.

Uses [three.js](https://threejs.org) r160 (MIT License).
