# 3D heart handoff

The Home hero uses Brian Trepanier's CC BY 4.0 mechanical heart. Attribution and the model source are in `assets/medical-heart/ATTRIBUTION.md`. The bundled web GLB is `assets/medical-heart/heart.glb`, derived from the owner's original in private Cloudflare R2. Keep the original Blender and GLB files in R2 as editable sources.

The original GLB has 1,120,452 triangles and is 38,731,604 bytes. Build 599 used 358,461 triangles and 14,627,688 bytes. The optimized model has 81,789 triangles, one draw primitive and is 2,612,200 bytes. Its SHA-256 is `7c5053556d428ca036d327190d022ca0c27c07506d459258646e01015389ad00`. Its texture is 2048 pixels. The conversion uses glTF Transform 4.4.0, with parameters in `scripts/medical-asset.js`.

The fixed camera, sizing and WebGL resource cleanup are in `src/ui/medical-viewer.mjs`. ECG-driven contraction and smoke are in `src/ui/medicalheart.js`. Home layout and controls are in `app/css/home.css` and `src/app/home.js`. The fallback and lifecycle are wired in `app/systole.html`. The PWA build is `scripts/build-pwa.js`. See `docs/BUILD.md` for the asset override and build instructions.

Before release, build with the private export, exercise the actual model in Chromium and WebKit including pause, reduced motion, navigation and offline fallback, and verify the Cloudflare Access-protected production deployment. Never commit licensed question-bank material or credentials.
