# PIXORA

**Your Photos. Your Memories.** PIXORA is a polished, responsive photo gallery built with HTML, CSS, and vanilla JavaScript. It gives you a private place to preview images, mark favorites, and organize albums without uploading your photos to a server.

## Features

- Premium dark interface with a custom camera-inspired violet logo, animated splash screen, and responsive mobile navigation.
- Add multiple images from your device; image previews, favorites, and albums update immediately.
- Search by photo name, file metadata, or album; sort and filter saved photos; browse recently imported photos.
- **Phase 2:** JPG, JPEG, PNG, and WEBP originals are stored in IndexedDB on this device, with upload progress, preview, download, share, and photo details.
- **Phase 3:** persistent favorites, albums with custom covers, multi-select actions, and a recoverable Trash with permanent-delete controls.
- **Phase 4:** Firebase Authentication (Email/Password, Google Sign-In, Password Reset), Firebase Cloud Storage uploads, Cloud Firestore metadata & album/favorite synchronization, offline-first sync queue, Cloud Photos gallery, Storage Dashboard, and user-isolated Security Rules.
- PWA-ready manifest and service worker cache the application shell for offline access after the first successful visit.
- No framework or build step required.

## Firebase Setup (Phase 4)

1. **Create a Firebase Project** in the [Firebase Console](https://console.firebase.google.com/).
2. **Enable Authentication**:
   - Open **Authentication → Sign-in method** and enable **Email/Password** and **Google**.
   - Under **Authentication → Settings → Authorized domains**, add `localhost` (for local testing) and your GitHub Pages domain (e.g., `ajeetnova.github.io`).
3. **Enable Cloud Firestore**:
   - Open **Firestore Database → Create database** (Standard edition, Production mode).
   - Deploy `firestore.rules` via Firebase Console Rules editor or `firebase deploy --only firestore:rules`.
4. **Enable Firebase Cloud Storage**:
   - Open **Storage → Get started**.
   - Deploy `storage.rules` via Firebase Console Rules editor or `firebase deploy --only storage`.
5. **Connect PIXORA to Firebase**:
   - Open **Project Settings → Your apps → Web app (`</>`)** and copy your `firebaseConfig`.
   - Paste your credentials into `FIREBASE_CONFIG` inside `js/firebase.js` (or configure them directly in the app under **Cloud → Configure Firebase** / **Settings → Firebase Config**).
   - **Security note:** Never commit Firebase Admin SDK service account keys. Firebase Web App config is public client configuration; privacy is enforced by `firestore.rules`, `storage.rules`, and Firebase Authentication.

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

The site uses relative asset paths and can be served from a repository subpath. No backend or build configuration is needed.

## Project files

```text
index.html
style.css
script.js
firestore.rules
storage.rules
js/
  firebase.js
  auth.js
  cloud-storage.js
  cloud-gallery.js
  sync-manager.js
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

## Storage & Synchronization

- **Local (Offline-first):** The IndexedDB database `pixora-library` (v5) stores original photo blobs and metadata in `photos`, album records in `albums`, sync metadata in `state`, and pending cloud operations in `syncQueue`.
- **Cloud (Online):** Authenticated users' photos are stored in Firebase Cloud Storage under `users/{uid}/photos/{photoId}/{fileName}` with metadata and albums in Cloud Firestore under `users/{uid}/photos` and `users/{uid}/albums`.
- **Resilience:** Failed cloud uploads never delete local originals. Interrupted or offline operations remain queued in `syncQueue` and synchronize automatically when connectivity returns.
