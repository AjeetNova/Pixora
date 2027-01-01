# PIXORA

**Your Photos. Your Memories.** PIXORA is a polished, responsive photo gallery built with HTML, CSS, and vanilla JavaScript. It gives you a private place to preview images, mark favorites, and organize albums without uploading your photos to a server.

## Features

- Premium dark interface with a custom camera-inspired violet logo, animated splash screen, and responsive mobile navigation.
- Add multiple images from your device; image previews, favorites, and albums update immediately.
- Search the gallery, preview photos, create/delete albums, and clear the current session.
- Client-side only: selected images are never uploaded. Phase 1 holds photos temporarily in browser memory and clears them when the page is closed or refreshed.
- PWA-ready manifest and service worker cache the application shell for offline access after the first successful visit. Image persistence in IndexedDB is reserved for a future phase.
- No framework or build step required.

## Run locally

Serve the project directory with any static web server. For example:

```bash
python3 -m http.server 8000
```

Then open [http://localhost:8000](http://localhost:8000). A local HTTP server is recommended because browsers do not register service workers from `file://` URLs.

## GitHub Pages deployment

1. Push the project files to the repository's `main` branch.
2. In GitHub, open **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, select **main** and **/(root)**, then save.
4. Once the Pages build completes, visit **https://AjeetNova.github.io/Pixora/**.

The site uses relative asset paths and can be served from a repository subpath. No secrets, backend, or build configuration are needed.

## Project files

```text
index.html
style.css
script.js
manifest.webmanifest
service-worker.js
assets/
  logo.svg
```

## Phase 2 direction

The UI currently holds photo `File` objects through object URLs and keeps album/favorite state in memory. A future storage module can replace that temporary state with IndexedDB records and stored `Blob` data, with no server upload required.
