# AfterScent · 余味

AI-powered hand gesture interaction with a procedural 3D model, real-time rendering and particle transitions.

## Try the demo

Use a recent Chrome or Edge browser with WebGL2 and 4096-pixel texture support. Open the demo over HTTPS and select **开启手势** (Enable gestures) to grant camera permission. Hand inference runs in the browser using MediaPipe, with no microphone access or video upload.

| Input | Action |
| --- | --- |
| Open palm / S | Disperse the model into particles |
| Move open palm / mouse drag | Rotate the view |
| Closed fist / T | Reassemble the model |
| Pinch | Select a nearby photo, if added |
| Mouse wheel / double-click | Zoom / reset view |
| 添加照片 | Add optional photos locally |
| Space | Pause dynamic effects |

The demo also works with mouse and keyboard when camera access is unavailable. Photo files are processed in the browser and cleared on refresh.

## Run locally

Serve this directory with any static HTTP server (for example, `python -m http.server 8000`) and open `http://localhost:8000/`. The model, rendering shaders, Three.js, MediaPipe and WASM assets are included.

## Technology

- Three.js r160, WebGL2, procedural geometry and rendering shaders
- MediaPipe Tasks Vision 0.10.3 and Hand Landmarker (float16 v1)
- Web Worker inference with main-thread fallback and GPU particle interpolation

Third-party licenses and attribution are in `vendor/LICENSE` and `vendor/vision/`, including the MIT-licensed gesture classification source.
