# AquaNet

Landing page for AquaNet, a student prototype of a solar-powered buoy (AQN-01) that measures water quality.

Hosting: Render static site, set up by `render.yaml` (publishes `main`).

Static site, no build step. To run it locally:

```sh
python3 -m http.server
```

then open http://localhost:8000.

- `index.html`: the page (styles and script inline)
- `assets/hero/`: hero image and its layout data
- `assets/magic/`: exploded-view frames, close-ups and the background grid
- `assets/pcb/`: the 3D board (three.js viewer, model, fallback still)
- `assets/plan/`: pictures for the plan and cost section
- `assets/meta/`: site icons and the link preview image

Assets are cached for a week: bump the `?v=` in the URL when a file changes.
