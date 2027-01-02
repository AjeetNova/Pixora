(() => {
  "use strict";

  let isSyncing = false;
  let lastSyncAt = null;
  let syncProgress = { current: 0, total: 0, label: "" };

  function isOnline() {
    return navigator.onLine !== false;
  }

  function formatSyncTime(ts) {
    if (!ts) return "Never synced";
    const diff = Date.now() - ts;
    if (diff < 60_000) return "Just now";
    return new Date(ts).toLocaleString();
  }

  function updateNetworkIndicator() {
    const online = isOnline();
    document.querySelectorAll("[data-network-indicator]").forEach((el) => {
      el.classList.toggle("is-online", online);
      el.classList.toggle("is-offline", !online);
      const label = el.querySelector("[data-network-label]");
      if (label) label.textContent = online ? "Online" : "Offline";
    });
    window.PixoraCloudGallery?.updateDashboard?.();
  }

  function updateSyncIndicator() {
    const syncBtn = document.getElementById("sync-now-btn");
    const syncText = document.getElementById("sync-progress-text");
    const syncBar = document.getElementById("sync-progress-bar");
    const syncBanner = document.getElementById("sync-progress-banner");

    if (syncBtn) {
      syncBtn.disabled = isSyncing || !isOnline();
      syncBtn.classList.toggle("is-syncing", isSyncing);
    }
    if (syncBanner) {
      syncBanner.hidden = !isSyncing;
    }
    if (syncText && isSyncing) {
      syncText.textContent = syncProgress.label || "Synchronizing with PIXORA Cloud…";
    }
    if (syncBar && isSyncing) {
      syncBar.max = Math.max(syncProgress.total, 1);
      syncBar.value = syncProgress.current;
    }
    window.PixoraCloudGallery?.updateDashboard?.();
  }

  async function enqueuePhotoUpload(photo) {
    if (!photo || photo.trashedAt) return;
    if (photo.cloudStatus === "synced" && photo.cloudUrl) return;
    const user = window.PixoraAuth?.getUser?.();
    photo.cloudStatus = "pending";
    photo.cloudError = null;
    if (user) photo.uid = user.uid;
    await window.PixoraStorage.updatePhoto(photo.id, {
      cloudStatus: "pending",
      cloudError: null,
      uid: photo.uid || null
    }).catch(() => {});
    await window.PixoraStorage.putSyncItem({
      id: `photo:${photo.id}`,
      type: "upload-photo",
      targetId: photo.id,
      uid: user?.uid || null,
      createdAt: Date.now()
    });
    window.Pixora.gallery.renderPhotos();
    updateSyncIndicator();
  }

  async function enqueueMetadataUpdate(photo) {
    if (!photo) return;
    const user = window.PixoraAuth?.getUser?.();
    photo.updatedAt = Date.now();
    await window.PixoraStorage.updatePhoto(photo.id, { updatedAt: photo.updatedAt }).catch(() => {});
    if (photo.cloudStatus === "synced" && user) {
      await window.PixoraStorage.putSyncItem({
        id: `meta:${photo.id}`,
        type: "update-photo-meta",
        targetId: photo.id,
        uid: user.uid,
        createdAt: Date.now()
      });
      if (isOnline()) {
        syncNow({ silent: true });
      }
    }
  }

  async function enqueueAlbumSync(album) {
    if (!album) return;
    const user = window.PixoraAuth?.getUser?.();
    album.updatedAt = Date.now();
    if (user) album.uid = user.uid;
    await window.PixoraStorage.saveAlbum(album).catch(() => {});
    if (user) {
      await window.PixoraStorage.putSyncItem({
        id: `album:${album.id}`,
        type: "sync-album",
        targetId: album.id,
        uid: user.uid,
        createdAt: Date.now()
      });
      if (isOnline()) {
        syncNow({ silent: true });
      }
    }
  }

  async function enqueueAlbumDelete(albumId) {
    const user = window.PixoraAuth?.getUser?.();
    if (!user) return;
    await window.PixoraStorage.deleteSyncItem(`album:${albumId}`).catch(() => {});
    await window.PixoraStorage.putSyncItem({
      id: `album-del:${albumId}`,
      type: "delete-album",
      targetId: albumId,
      uid: user.uid,
      createdAt: Date.now()
    });
    if (isOnline()) {
      syncNow({ silent: true });
    }
  }

  async function syncAlbumToCloud(album, fb, user) {
    const { firestoreApi, db } = fb;
    const albumRef = firestoreApi.doc(db, "users", user.uid, "albums", album.id);
    const payload = {
      id: album.id,
      uid: user.uid,
      name: String(album.name || "Untitled").slice(0, 60),
      coverPhotoId: album.coverPhotoId || null,
      photoIds: Array.isArray(album.photoIds) ? album.photoIds.slice(0, 2000) : [],
      createdAt: Number(album.createdAt || Date.now()),
      updatedAt: Number(album.updatedAt || Date.now())
    };
    await firestoreApi.setDoc(albumRef, payload, { merge: true });
    album.uid = user.uid;
    album.cloudSyncedAt = Date.now();
    await window.PixoraStorage.saveAlbum(album).catch(() => {});
  }

  async function reconcileAlbumsFromCloud(fb, user) {
    const app = window.Pixora;
    const { firestoreApi, db } = fb;
    const snap = await firestoreApi.getDocs(firestoreApi.collection(db, "users", user.uid, "albums"));
    let changed = false;

    for (const docSnap of snap.docs) {
      const cloud = docSnap.data();
      if (!cloud || cloud.uid !== user.uid) continue;
      const local = app.state.albums.find((a) => a.id === cloud.id);
      if (!local) {
        const mergedAlbum = {
          id: cloud.id,
          uid: user.uid,
          name: cloud.name,
          coverPhotoId: cloud.coverPhotoId || null,
          photoIds: Array.isArray(cloud.photoIds) ? cloud.photoIds : [],
          createdAt: cloud.createdAt || Date.now(),
          updatedAt: cloud.updatedAt || Date.now(),
          cloudSyncedAt: Date.now()
        };
        app.state.albums.push(mergedAlbum);
        await window.PixoraStorage.saveAlbum(mergedAlbum).catch(() => {});
        changed = true;
      } else {
        // Conflict-safe merge: union photoIds, pick newer metadata
        const mergedPhotoIds = [...new Set([...(local.photoIds || []), ...(cloud.photoIds || [])])];
        const cloudNewer = (cloud.updatedAt || 0) > (local.updatedAt || 0);
        const nextName = cloudNewer ? cloud.name : local.name;
        const nextCover = cloudNewer ? (cloud.coverPhotoId || null) : (local.coverPhotoId || null);

        if (
          mergedPhotoIds.length !== (local.photoIds || []).length ||
          nextName !== local.name ||
          nextCover !== local.coverPhotoId
        ) {
          local.photoIds = mergedPhotoIds;
          local.name = nextName;
          local.coverPhotoId = nextCover;
          local.updatedAt = Math.max(local.updatedAt || 0, cloud.updatedAt || 0);
          local.cloudSyncedAt = Date.now();
          await window.PixoraStorage.saveAlbum(local).catch(() => {});
          changed = true;
        }
        // Push back merged union if local had extra members
        if (mergedPhotoIds.length > (cloud.photoIds || []).length) {
          await syncAlbumToCloud(local, fb, user).catch(() => {});
        }
      }
    }

    // Also push any local albums that haven't been synced to this user's cloud yet
    for (const local of app.state.albums) {
      if (!local.cloudSyncedAt && (!local.uid || local.uid === user.uid)) {
        await syncAlbumToCloud(local, fb, user).catch(() => {});
      }
    }

    if (changed) {
      app.gallery.renderAlbums();
    }
  }

  async function reconcilePhotosFromCloud(fb, user) {
    const app = window.Pixora;
    const { firestoreApi, db } = fb;
    const snap = await firestoreApi.getDocs(firestoreApi.collection(db, "users", user.uid, "photos"));
    const cloudList = [];

    for (const docSnap of snap.docs) {
      const cloud = docSnap.data();
      if (!cloud || cloud.uid !== user.uid) continue;
      cloudList.push(cloud);

      const local = app.state.photos.find((p) => p.id === cloud.id) ||
        (cloud.fingerprint ? app.state.photos.find((p) => p.fingerprint === cloud.fingerprint && (!p.uid || p.uid === user.uid)) : null);

      if (local) {
        const mergedAlbums = [...new Set([...(local.albumIds || []), ...(cloud.albumIds || [])])];
        const cloudNewer = (cloud.updatedAt || 0) > (local.updatedAt || 0);
        const nextFavorite = cloudNewer ? Boolean(cloud.favorite) : Boolean(local.favorite);
        const nextTrashed = cloudNewer ? (cloud.trashedAt || null) : (local.trashedAt || null);

        const update = {
          uid: user.uid,
          cloudId: cloud.id,
          cloudUrl: cloud.downloadURL || local.cloudUrl || null,
          storagePath: cloud.storagePath || local.storagePath || null,
          cloudStatus: cloud.downloadURL ? "synced" : local.cloudStatus,
          cloudSyncedAt: cloud.updatedAt || Date.now(),
          albumIds: mergedAlbums,
          favorite: nextFavorite,
          trashedAt: nextTrashed
        };
        Object.assign(local, update);
        await window.PixoraStorage.updatePhoto(local.id, update).catch(() => {});
      }
    }

    window.PixoraCloudGallery?.setCloudPhotos?.(cloudList);
  }

  async function syncNow({ silent = false } = {}) {
    const app = window.Pixora;
    const fb = window.PixoraFirebase;
    const user = window.PixoraAuth?.getUser?.();

    if (isSyncing) return;
    if (!fb?.isConfigured) {
      if (!silent) app.showToast("Configure Firebase first to sync with the cloud.");
      return;
    }
    if (!user) {
      if (!silent) app.showToast("Sign in to sync your photos with PIXORA Cloud.");
      return;
    }
    if (!isOnline()) {
      if (!silent) app.showToast("You are offline. Changes will sync when internet returns.");
      return;
    }

    isSyncing = true;
    syncProgress = { current: 0, total: 1, label: "Checking sync queue…" };
    updateSyncIndicator();

    let errors = 0;
    let uploadedCount = 0;

    try {
      // 1. Gather pending/failed local photos for this user (or unowned local photos)
      const pendingPhotos = app.state.photos.filter(
        (p) => !p.trashedAt &&
          (!p.uid || p.uid === user.uid) &&
          (p.cloudStatus === "pending" || p.cloudStatus === "failed")
      );
      const queue = (await window.PixoraStorage.getSyncQueue()).filter(
        (item) => !item.uid || item.uid === user.uid
      );

      const totalWork = pendingPhotos.length + queue.length + 2;
      let done = 0;

      // Process queued operations
      for (const item of queue) {
        done += 1;
        syncProgress = { current: done, total: totalWork, label: `Syncing item ${done} of ${totalWork}…` };
        updateSyncIndicator();

        try {
          if (item.type === "upload-photo") {
            const photo = app.state.photos.find((p) => p.id === item.targetId);
            if (!photo || photo.trashedAt) {
              await window.PixoraStorage.deleteSyncItem(item.id);
              continue;
            }
            if (photo.cloudStatus === "synced" && photo.cloudUrl) {
              await window.PixoraStorage.deleteSyncItem(item.id);
              continue;
            }
            await window.PixoraCloudStorage.uploadPhoto(photo);
            uploadedCount += 1;
            await window.PixoraStorage.deleteSyncItem(item.id);
          } else if (item.type === "update-photo-meta") {
            const photo = app.state.photos.find((p) => p.id === item.targetId);
            if (photo) {
              await window.PixoraCloudStorage.syncPhotoMetadata(photo);
            }
            await window.PixoraStorage.deleteSyncItem(item.id);
          } else if (item.type === "sync-album") {
            const album = app.state.albums.find((a) => a.id === item.targetId);
            if (album) {
              await syncAlbumToCloud(album, fb, user);
            }
            await window.PixoraStorage.deleteSyncItem(item.id);
          } else if (item.type === "delete-album") {
            await fb.firestoreApi.deleteDoc(fb.firestoreApi.doc(fb.db, "users", user.uid, "albums", item.targetId));
            await window.PixoraStorage.deleteSyncItem(item.id);
          }
        } catch {
          errors += 1;
        }
      }

      // Upload any pending/failed photos not already handled via queue
      for (const photo of pendingPhotos) {
        if (photo.cloudStatus === "synced") continue;
        done += 1;
        syncProgress = { current: done, total: totalWork, label: `Uploading ${photo.name}…` };
        updateSyncIndicator();
        try {
          await window.PixoraCloudStorage.uploadPhoto(photo);
          uploadedCount += 1;
          await window.PixoraStorage.deleteSyncItem(`photo:${photo.id}`).catch(() => {});
        } catch {
          errors += 1;
        }
      }

      syncProgress = { current: totalWork - 1, total: totalWork, label: "Syncing albums & metadata…" };
      updateSyncIndicator();
      await reconcileAlbumsFromCloud(fb, user);
      await reconcilePhotosFromCloud(fb, user);

      if (errors === 0) {
        lastSyncAt = Date.now();
        await window.PixoraStorage.setState("lastSyncAt", lastSyncAt).catch(() => {});
        if (!silent) {
          app.showToast(uploadedCount ? `Synced ${uploadedCount} photo${uploadedCount === 1 ? "" : "s"} to PIXORA Cloud.` : "PIXORA Cloud is up to date.");
        }
      } else if (!silent) {
        app.showToast(`Sync finished with ${errors} failed operation${errors === 1 ? "" : "s"}. You can retry from Cloud.`);
      }
    } catch (error) {
      console.error("PIXORA sync error:", error);
      if (!silent) app.showError(error, "Cloud synchronization failed.");
    } finally {
      isSyncing = false;
      app.gallery.render();
      updateSyncIndicator();
    }
  }

  async function retryFailedUploads() {
    const app = window.Pixora;
    const user = window.PixoraAuth?.getUser?.();
    const failed = app.state.photos.filter(
      (p) => !p.trashedAt && p.cloudStatus === "failed" && (!p.uid || p.uid === user?.uid)
    );
    if (!failed.length) {
      app.showToast("No failed uploads to retry.");
      return;
    }
    for (const photo of failed) {
      await enqueuePhotoUpload(photo);
    }
    await syncNow({ silent: false });
  }

  async function recoverInterruptedUploads() {
    const app = window.Pixora;
    let recovered = 0;
    for (const photo of app.state.photos) {
      if (photo.cloudStatus === "uploading") {
        photo.cloudStatus = "pending";
        await window.PixoraStorage.updatePhoto(photo.id, { cloudStatus: "pending" }).catch(() => {});
        await window.PixoraStorage.putSyncItem({
          id: `photo:${photo.id}`,
          type: "upload-photo",
          targetId: photo.id,
          uid: photo.uid || null,
          createdAt: Date.now()
        }).catch(() => {});
        recovered += 1;
      }
    }
    if (recovered) {
      app.gallery.renderPhotos();
    }
  }

  async function onAuthChanged(user) {
    if (!user) {
      updateSyncIndicator();
      return;
    }
    await recoverInterruptedUploads();
    if (isOnline()) {
      await syncNow({ silent: true });
    } else {
      updateSyncIndicator();
    }
  }

  async function init() {
    lastSyncAt = await window.PixoraStorage.getState("lastSyncAt").catch(() => null);
    window.addEventListener("online", () => {
      updateNetworkIndicator();
      window.Pixora.showToast("Back online. Syncing pending changes…");
      syncNow({ silent: true });
    });
    window.addEventListener("offline", () => {
      updateNetworkIndicator();
      window.Pixora.showToast("You are offline. Local photos remain available.");
    });
    updateNetworkIndicator();
    updateSyncIndicator();
  }

  window.PixoraSync = Object.freeze({
    init,
    isOnline,
    isSyncing: () => isSyncing,
    getLastSyncAt: () => lastSyncAt,
    formatSyncTime,
    enqueuePhotoUpload,
    enqueueMetadataUpdate,
    enqueueAlbumSync,
    enqueueAlbumDelete,
    syncNow,
    retryFailedUploads,
    onAuthChanged,
    updateNetworkIndicator,
    updateSyncIndicator
  });
})();
