(() => {
  "use strict";

  const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
  const MAX_SIZE_BYTES = 20 * 1024 * 1024;
  const activeUploads = new Map();

  function sanitizeFileName(name) {
    return String(name || "photo.jpg").replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120) || "photo.jpg";
  }

  function getContext() {
    const fb = window.PixoraFirebase;
    const user = window.PixoraAuth?.getUser?.();
    if (!fb?.isConfigured) throw new Error("Firebase is not configured.");
    if (!user) throw new Error("Sign in required for cloud storage.");
    return { fb, user };
  }

  async function uploadPhoto(photo, { onProgress } = {}) {
    const app = window.Pixora;
    const { fb, user } = getContext();

    if (!navigator.onLine) {
      throw new Error("You are offline. Photo will sync when internet returns.");
    }
    if (!photo || !(photo.blob instanceof Blob)) {
      throw new Error("Local photo data is unavailable for upload.");
    }
    const contentType = ALLOWED_TYPES.has(photo.type) ? photo.type : (ALLOWED_TYPES.has(photo.blob.type) ? photo.blob.type : "");
    if (!contentType) {
      throw new Error("Unsupported image type. Only JPG, PNG, and WEBP can be uploaded.");
    }
    if (photo.blob.size > MAX_SIZE_BYTES) {
      throw new Error("Photo exceeds the 20 MB cloud upload limit.");
    }
    if (activeUploads.has(photo.id)) {
      return activeUploads.get(photo.id);
    }

    const promise = (async () => {
      const { firestoreApi, storageApi, db, storage } = fb;
      const photoRef = firestoreApi.doc(db, "users", user.uid, "photos", photo.id);

      // Avoid duplicate cloud uploads if already confirmed in Firestore
      try {
        const existingSnap = await firestoreApi.getDoc(photoRef);
        if (existingSnap.exists()) {
          const existing = existingSnap.data();
          if (existing?.downloadURL && existing?.storagePath) {
            const syncedUpdate = {
              uid: user.uid,
              cloudId: photo.id,
              cloudUrl: existing.downloadURL,
              storagePath: existing.storagePath,
              cloudStatus: "synced",
              cloudError: null,
              cloudSyncedAt: existing.updatedAt || Date.now()
            };
            Object.assign(photo, syncedUpdate);
            await window.PixoraStorage.updatePhoto(photo.id, syncedUpdate).catch(() => {});
            app.gallery.renderPhotos();
            return { ok: true, deduplicated: true, downloadURL: existing.downloadURL };
          }
        }
      } catch {
        // Proceed with upload if pre-check fails transiently.
      }

      const safeName = sanitizeFileName(photo.name);
      const storagePath = `users/${user.uid}/photos/${photo.id}/${safeName}`;
      const storageRef = storageApi.ref(storage, storagePath);

      photo.uid = user.uid;
      photo.cloudStatus = "uploading";
      photo.cloudError = null;
      await window.PixoraStorage.updatePhoto(photo.id, {
        uid: user.uid,
        cloudStatus: "uploading",
        cloudError: null
      }).catch(() => {});
      app.gallery.renderPhotos();

      try {
        const metadata = {
          contentType,
          customMetadata: {
            uid: user.uid,
            photoId: photo.id,
            originalName: String(photo.name || safeName).slice(0, 200)
          }
        };

        const uploadTask = storageApi.uploadBytesResumable(storageRef, photo.blob, metadata);

        await new Promise((resolve, reject) => {
          uploadTask.on(
            "state_changed",
            (snapshot) => {
              const pct = snapshot.totalBytes > 0
                ? Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100)
                : 0;
              onProgress?.(pct, snapshot);
            },
            (err) => reject(err),
            () => resolve()
          );
        });

        const downloadURL = await storageApi.getDownloadURL(uploadTask.snapshot.ref);
        const now = Date.now();

        const firestoreDoc = {
          id: photo.id,
          uid: user.uid,
          name: String(photo.name || safeName).slice(0, 255),
          type: contentType,
          size: Number(photo.size || photo.blob.size || 0),
          width: Number(photo.width || 0),
          height: Number(photo.height || 0),
          fingerprint: String(photo.fingerprint || ""),
          storagePath,
          downloadURL,
          favorite: Boolean(photo.favorite),
          albumIds: Array.isArray(photo.albumIds) ? photo.albumIds : [],
          trashedAt: photo.trashedAt || null,
          importedAt: Number(photo.importedAt || now),
          lastModified: Number(photo.lastModified || 0),
          updatedAt: Number(photo.updatedAt || now),
          uploadedAt: firestoreApi.serverTimestamp()
        };

        await firestoreApi.setDoc(photoRef, firestoreDoc, { merge: true });

        // Only mark backed up after BOTH Storage upload and Firestore metadata write succeed
        const syncedUpdate = {
          uid: user.uid,
          cloudId: photo.id,
          cloudUrl: downloadURL,
          storagePath,
          cloudStatus: "synced",
          cloudError: null,
          cloudSyncedAt: now,
          updatedAt: firestoreDoc.updatedAt
        };
        Object.assign(photo, syncedUpdate);
        await window.PixoraStorage.updatePhoto(photo.id, syncedUpdate).catch(() => {});
        app.gallery.renderPhotos();
        window.PixoraCloudGallery?.refresh?.();

        return { ok: true, downloadURL };
      } catch (error) {
        // Never delete local original photo on failed cloud upload
        const failedUpdate = {
          uid: user.uid,
          cloudStatus: "failed",
          cloudError: error?.message || "Upload failed"
        };
        Object.assign(photo, failedUpdate);
        await window.PixoraStorage.updatePhoto(photo.id, failedUpdate).catch(() => {});
        app.gallery.renderPhotos();
        window.PixoraCloudGallery?.refresh?.();
        throw error;
      }
    })();

    activeUploads.set(photo.id, promise);
    try {
      return await promise;
    } finally {
      activeUploads.delete(photo.id);
    }
  }

  async function uploadPhotos(photos, { onBatchProgress } = {}) {
    const targets = photos.filter((photo) => photo && photo.blob instanceof Blob && !photo.trashedAt);
    let succeeded = 0;
    let failed = 0;
    let skipped = 0;

    for (let i = 0; i < targets.length; i += 1) {
      const photo = targets[i];
      if (photo.cloudStatus === "synced" && photo.cloudUrl) {
        skipped += 1;
        onBatchProgress?.(i + 1, targets.length, photo, 100);
        continue;
      }
      try {
        await uploadPhoto(photo, {
          onProgress: (pct) => onBatchProgress?.(i + 1, targets.length, photo, pct)
        });
        succeeded += 1;
      } catch {
        failed += 1;
      }
      onBatchProgress?.(i + 1, targets.length, photo, 100);
    }

    return { succeeded, failed, skipped, total: targets.length };
  }

  async function syncPhotoMetadata(photo) {
    const { fb, user } = getContext();
    if (!navigator.onLine) return false;
    if (!photo || photo.cloudStatus !== "synced") return false;
    const { firestoreApi, db } = fb;
    const photoRef = firestoreApi.doc(db, "users", user.uid, "photos", photo.id);
    await firestoreApi.updateDoc(photoRef, {
      favorite: Boolean(photo.favorite),
      albumIds: Array.isArray(photo.albumIds) ? photo.albumIds : [],
      trashedAt: photo.trashedAt || null,
      updatedAt: Number(photo.updatedAt || Date.now())
    });
    return true;
  }

  async function deleteCloudPhoto(cloudPhoto) {
    const app = window.Pixora;
    const { fb, user } = getContext();
    if (!cloudPhoto || cloudPhoto.uid !== user.uid) {
      throw new Error("Unauthorized cloud photo deletion.");
    }
    const { firestoreApi, storageApi, db, storage } = fb;

    if (cloudPhoto.storagePath) {
      try {
        await storageApi.deleteObject(storageApi.ref(storage, cloudPhoto.storagePath));
      } catch (error) {
        if (error?.code !== "storage/object-not-found") {
          throw error;
        }
      }
    }

    await firestoreApi.deleteDoc(firestoreApi.doc(db, "users", user.uid, "photos", cloudPhoto.id));

    const local = app.state.photos.find((p) => p.id === cloudPhoto.id);
    if (local) {
      const reset = {
        cloudStatus: "local",
        cloudUrl: null,
        storagePath: null,
        cloudSyncedAt: null,
        cloudError: null
      };
      Object.assign(local, reset);
      await window.PixoraStorage.updatePhoto(local.id, reset).catch(() => {});
      app.gallery.renderPhotos();
    }
  }

  async function downloadCloudPhotoToDevice(cloudPhoto, { saveToLocal = true, triggerFileDownload = true } = {}) {
    const app = window.Pixora;
    if (!cloudPhoto?.downloadURL) {
      throw new Error("Cloud photo URL is missing.");
    }
    const response = await fetch(cloudPhoto.downloadURL);
    if (!response.ok) {
      throw new Error(`Could not download photo (HTTP ${response.status}).`);
    }
    const blob = await response.blob();

    if (saveToLocal) {
      const existing = app.state.photos.find((p) => p.id === cloudPhoto.id);
      if (!existing) {
        const record = {
          id: cloudPhoto.id,
          uid: cloudPhoto.uid,
          name: cloudPhoto.name,
          size: cloudPhoto.size || blob.size,
          type: cloudPhoto.type || blob.type || "image/jpeg",
          lastModified: cloudPhoto.lastModified || 0,
          importedAt: cloudPhoto.importedAt || Date.now(),
          updatedAt: cloudPhoto.updatedAt || Date.now(),
          width: cloudPhoto.width || 0,
          height: cloudPhoto.height || 0,
          fingerprint: cloudPhoto.fingerprint || "",
          blob,
          favorite: Boolean(cloudPhoto.favorite),
          albumIds: Array.isArray(cloudPhoto.albumIds) ? cloudPhoto.albumIds : [],
          trashedAt: cloudPhoto.trashedAt || null,
          cloudId: cloudPhoto.id,
          cloudUrl: cloudPhoto.downloadURL,
          storagePath: cloudPhoto.storagePath,
          cloudStatus: "synced",
          cloudSyncedAt: Date.now(),
          downloadedFromCloud: true
        };
        await window.PixoraStorage.savePhoto(record);
        record.url = URL.createObjectURL(blob);
        app.state.photos.push(record);
        app.gallery.render();
      }
    }

    if (triggerFileDownload) {
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = cloudPhoto.name || "pixora-photo.jpg";
      anchor.hidden = true;
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
    }
  }

  window.PixoraCloudStorage = Object.freeze({
    uploadPhoto,
    uploadPhotos,
    syncPhotoMetadata,
    deleteCloudPhoto,
    downloadCloudPhotoToDevice,
    isUploading: (id) => activeUploads.has(id)
  });
})();
