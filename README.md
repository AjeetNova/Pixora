# PIXORA

**Your Photos. Your Memories.** PIXORA is a polished, responsive photo gallery built with HTML, CSS, and vanilla JavaScript. It gives you a private place to preview images, mark favorites, and organize albums without uploading your photos to a server.

## Features

- Premium dark interface with a custom camera-inspired violet logo, animated splash screen, and responsive mobile navigation.
- Add multiple images from your device; image previews, favorites, and albums update immediately.
- Search by photo name, file metadata, or album; sort and filter saved photos; browse recently imported photos.
- **Phase 2:** JPG, JPEG, PNG, and WEBP originals are stored in IndexedDB on this device, with upload progress, preview, download, share, and photo details.
- **Phase 3:** persistent favorites, albums with custom covers, multi-select actions, and a recoverable Trash with permanent-delete controls.
- PWA-ready manifest and service worker cache the application shell for offline access after the first successful visit.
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
js/
  storage.js
  gallery.js
  photo-actions.js
  favorites.js
  albums.js
  search.js
  trash.js
manifest.webmanifest
service-worker.js
assets/
  logo.svg
```

## Storage

The IndexedDB database `pixora-library` stores original photo blobs and metadata in `photos`, and album records in `albums`. A database upgrade migrates the earlier PIXORA Phase 2 album data from the legacy `state` store. Browser data can be cleared through PIXORA Settings or the browser's site-data controls. Deleting a photo moves it to Trash first; permanent deletion is a separate confirmed action.
