(() => {
  "use strict";

  let cloudPhotos = [];
  let isLoading = false;
  let loadError = null;
  let unsubscribeSnapshot = null;

  function escape(value) {
    return window.Pixora.escapeHtml(value);
  }

  function icon(name) {
    return window.Pixora.icon(name);
  }

  function getScopedLocalPhotos() {
    const app = window.Pixora;
    const user = window.PixoraAuth?.getUser?.();
    return app.state.photos.filter(
      (p) => !p.trashedAt && (!p.uid || (user && p.uid === user.uid))
    );
  }

  function updateDashboard() {
    const user = window.PixoraAuth?.getUser?.();
    const fb = window.PixoraFirebase;
    const localPhotos = getScopedLocalPhotos();
    const activeCloud = cloudPhotos.filter((p) => !p.trashedAt);

    const pendingCount = localPhotos.filter(
      (p) => p.cloudStatus === "pending" || p.cloudStatus === "uploading"
    ).length;
    const failedCount = localPhotos.filter((p) => p.cloudStatus === "failed").length;
    const unsyncedCount = localPhotos.filter(
      (p) => !p.cloudStatus || p.cloudStatus === "local" || p.cloudStatus === "failed" || p.cloudStatus === "pending"
    ).length;

    const elLocal = document.getElementById("cloud-stat-local");
    const elCloud = document.getElementById("cloud-stat-cloud");
    const elPending = document.getElementById("cloud-stat-pending");
    const elFailed = document.getElementById("cloud-stat-failed");
    const elLastSync = document.getElementById("cloud-last-sync");
    const elBackupBadge = document.getElementById("cloud-backup-badge");
    const elNavCount = document.getElementById("cloud-nav-count");
    const elRetryBtn = document.getElementById("cloud-retry-failed-btn");
    const elUploadAllBtn = document.getElementById("cloud-upload-local-btn");

    if (elLocal) elLocal.textContent = localPhotos.length;
    if (elCloud) elCloud.textContent = activeCloud.length;
    if (elPending) elPending.textContent = pendingCount;
    if (elFailed) elFailed.textContent = failedCount;
    if (elNavCount) elNavCount.textContent = activeCloud.length;
    if (elLastSync) elLastSync.textContent = window.PixoraSync?.formatSyncTime(window.PixoraSync?.getLastSyncAt?.()) || "Never synced";

    if (elRetryBtn) elRetryBtn.hidden = failedCount === 0;
    if (elUploadAllBtn) elUploadAllBtn.hidden = !user || unsyncedCount === 0;

    if (elBackupBadge) {
      let badgeText = "Local only";
      let badgeClass = "is-neutral";
      if (!fb?.isConfigured) {
        badgeText = "Not configured";
        badgeClass = "is-neutral";
      } else if (!user) {
        badgeText = "Sign in required";
        badgeClass = "is-neutral";
      } else if (!window.PixoraSync?.isOnline?.()) {
        badgeText = "Offline";
        badgeClass = "is-offline";
      } else if (window.PixoraSync?.isSyncing?.()) {
        badgeText = "Syncing…";
        badgeClass = "is-syncing";
      } else if (failedCount > 0) {
        badgeText = `${failedCount} failed`;
        badgeClass = "is-error";
      } else if (pendingCount > 0) {
        badgeText = `${pendingCount} pending`;
        badgeClass = "is-pending";
      } else if (localPhotos.length > 0 && unsyncedCount === 0) {
        badgeText = "All backed up";
        badgeClass = "is-synced";
      } else if (activeCloud.length > 0) {
        badgeText = "Cloud connected";
        badgeClass = "is-synced";
      } else {
        badgeText = "Ready to sync";
        badgeClass = "is-neutral";
      }
      elBackupBadge.textContent = badgeText;
      elBackupBadge.className = `cloud-status-badge ${badgeClass}`;
    }
  }

  function cloudPhotoCard(photo) {
    const app = window.Pixora;
    const isOnDevice = app.state.photos.some((p) => p.id === photo.id);
    const statusLabel = isOnDevice ? "Synced" : "Cloud only";
    const statusClass = isOnDevice ? "is-synced" : "is-cloud-only";

    return `<article class="photo-card cloud-photo-card" data-cloud-photo-card="${escape(photo.id)}" tabindex="0" aria-label="View cloud photo ${escape(photo.name)}">
      <img src="${escape(photo.downloadURL)}" alt="${escape(photo.name)}" loading="lazy" decoding="async">
      <span class="photo-cloud-pill ${statusClass}">${statusLabel}</span>
      <span class="photo-card-name">${escape(photo.name)}</span>
      <div class="photo-card-tools">
        <button class="photo-tool" data-cloud-action="download" data-photo-id="${escape(photo.id)}" aria-label="Download ${escape(photo.name)} to device" title="Download to device">${icon("download")}</button>
        <button class="photo-tool" data-cloud-action="delete" data-photo-id="${escape(photo.id)}" aria-label="Delete ${escape(photo.name)} from cloud" title="Delete from cloud">${icon("trash")}</button>
      </div>
    </article>`;
  }

  function render() {
    updateDashboard();
    const grid = document.getElementById("cloud-gallery-grid");
    const emptyEl = document.getElementById("cloud-empty");
    const loadingEl = document.getElementById("cloud-loading");
    const errorEl = document.getElementById("cloud-error");
    const errorTextEl = document.getElementById("cloud-error-text");

    if (!grid) return;

    const user = window.PixoraAuth?.getUser?.();
    const activeCloud = cloudPhotos.filter((p) => !p.trashedAt);

    if (loadingEl) loadingEl.hidden = !isLoading;
    if (errorEl) errorEl.hidden = !loadError;
    if (errorTextEl && loadError) errorTextEl.textContent = loadError;

    if (!user || isLoading || loadError) {
      grid.innerHTML = "";
      if (emptyEl) emptyEl.hidden = true;
      return;
    }

    if (!activeCloud.length) {
      grid.innerHTML = "";
      if (emptyEl) emptyEl.hidden = false;
      return;
    }

    if (emptyEl) emptyEl.hidden = true;
    grid.innerHTML = activeCloud.map(cloudPhotoCard).join("");
  }

  function openCloudPhoto(id) {
    const photo = cloudPhotos.find((p) => p.id === id);
    if (!photo) return;
    const app = window.Pixora;
    const local = app.state.photos.find((p) => p.id === id && !p.trashedAt);
    if (local) {
      window.PixoraPhotoActions.open(local.id);
      return;
    }
    app.state.activePhotoId = null;
    app.state.activeCloudPhoto = photo;
    const image = document.getElementById("photo-dialog-image");
    image.src = photo.downloadURL;
    image.alt = photo.name;
    document.getElementById("photo-dialog-title").textContent = photo.name;
    document.getElementById("photo-details").hidden = true;
    document.getElementById("dialog-favorite").classList.toggle("is-favorite", Boolean(photo.favorite));
    document.getElementById("detail-type").textContent = photo.type || "Image";
    document.getElementById("detail-size").textContent = window.PixoraPhotoActions.formatSize(photo.size || 0);
    document.getElementById("detail-date").textContent = new Date(photo.importedAt || Date.now()).toLocaleString();
    document.getElementById("detail-dimensions").textContent = photo.width && photo.height ? `${photo.width} × ${photo.height}` : "Cloud photo";
    document.getElementById("detail-favorite").textContent = photo.favorite ? "Yes" : "No";
    document.getElementById("detail-albums").textContent = "Cloud Library";
    document.getElementById("photo-dialog").showModal();
  }

  async function downloadPhoto(id) {
    const app = window.Pixora;
    const photo = cloudPhotos.find((p) => p.id === id);
    if (!photo) return;
    try {
      app.showToast(`Downloading ${photo.name}…`);
      await window.PixoraCloudStorage.downloadCloudPhotoToDevice(photo, {
        saveToLocal: true,
        triggerFileDownload: true
      });
      app.showToast(`${photo.name} saved to your device.`);
      render();
    } catch (error) {
      app.showError(error, "Could not download cloud photo.");
    }
  }

  async function deletePhoto(id) {
    const app = window.Pixora;
    const photo = cloudPhotos.find((p) => p.id === id);
    if (!photo) return;
    if (!await app.confirm(
      "Delete from Cloud?",
      `Remove “${photo.name}” from Firebase Cloud Storage? Any local copy on this device will stay safe.`,
      "Delete from Cloud"
    )) return;
    try {
      await window.PixoraCloudStorage.deleteCloudPhoto(photo);
      cloudPhotos = cloudPhotos.filter((p) => p.id !== id);
      render();
      app.showToast("Photo removed from PIXORA Cloud.");
    } catch (error) {
      app.showError(error, "Could not delete cloud photo.");
    }
  }

  async function uploadLocalToCloud() {
    const app = window.Pixora;
    const user = window.PixoraAuth?.getUser?.();
    if (!user) {
      window.PixoraAuth?.openAuthModal("signin");
      return;
    }
    const candidates = getScopedLocalPhotos().filter(
      (p) => !p.cloudStatus || p.cloudStatus === "local" || p.cloudStatus === "failed" || p.cloudStatus === "pending"
    );
    if (!candidates.length) {
      app.showToast("All local photos are already backed up to the cloud.");
      return;
    }
    for (const photo of candidates) {
      await window.PixoraSync.enqueuePhotoUpload(photo);
    }
    await window.PixoraSync.syncNow({ silent: false });
  }

  function subscribeToCloud(user) {
    if (unsubscribeSnapshot) {
      unsubscribeSnapshot();
      unsubscribeSnapshot = null;
    }
    const fb = window.PixoraFirebase;
    if (!fb?.isConfigured || !user) {
      cloudPhotos = [];
      isLoading = false;
      loadError = null;
      render();
      return;
    }

    isLoading = true;
    loadError = null;
    render();

    try {
      const { firestoreApi, db } = fb;
      const q = firestoreApi.query(
        firestoreApi.collection(db, "users", user.uid, "photos"),
        firestoreApi.orderBy("importedAt", "desc")
      );
      unsubscribeSnapshot = firestoreApi.onSnapshot(
        q,
        (snapshot) => {
          cloudPhotos = snapshot.docs.map((d) => d.data()).filter((p) => p && p.uid === user.uid);
          isLoading = false;
          loadError = null;
          render();
        },
        (error) => {
          console.error("PIXORA cloud listener error:", error);
          isLoading = false;
          loadError = error?.message || "Could not load cloud photos.";
          render();
        }
      );
    } catch (error) {
      isLoading = false;
      loadError = error?.message || "Could not connect to Firestore.";
      render();
    }
  }

  function onAuthChanged(user) {
    subscribeToCloud(user);
  }

  function setCloudPhotos(list) {
    if (Array.isArray(list)) {
      cloudPhotos = list;
      render();
    }
  }

  window.PixoraCloudGallery = Object.freeze({
    render,
    updateDashboard,
    onAuthChanged,
    setCloudPhotos,
    openCloudPhoto,
    downloadPhoto,
    deletePhoto,
    uploadLocalToCloud,
    refresh: () => render(),
    getCloudPhotos: () => cloudPhotos
  });
})();
