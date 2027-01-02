(() => {
  "use strict";

  const app = window.Pixora = {
    state: {
      photos: [],
      albums: [],
      selected: new Set(),
      page: "home",
      activeAlbumId: null,
      albumFilter: "",
      favoritesOnly: false,
      sort: "newest",
      query: "",
      visibleLimit: 72,
      activePhotoId: null,
      activeCloudPhoto: null,
      pendingAlbumPhotoIds: [],
      user: null
    },
    icon(name) {
      return `<svg aria-hidden="true"><use href="#i-${name}"></use></svg>`;
    },
    escapeHtml(value) {
      return String(value ?? "").replace(/[&<>"']/g, (character) => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
      })[character]);
    },
    createId() {
      return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    },
    showToast(message) {
      const toast = document.createElement("div");
      toast.className = "toast";
      toast.textContent = message;
      document.getElementById("toast-region").append(toast);
      window.setTimeout(() => toast.remove(), 4200);
    },
    showError(error, context) {
      console.error(`PIXORA: ${context}`, error);
      if (error?.name === "QuotaExceededError") {
        app.showToast("Device storage is full. Free up space in Trash or your browser settings, then try again.");
      } else {
        app.showToast(`${context} ${error?.message || "Please try again."}`);
      }
    },
    updateStats() {
      const uid = window.PixoraAuth?.getUser?.()?.uid || app.state.user?.uid || null;
      const active = app.state.photos.filter((photo) => !photo.trashedAt && (!photo.uid || (uid && photo.uid === uid)));
      document.getElementById("stat-photos").textContent = active.length;
      document.getElementById("stat-albums").textContent = app.state.albums.length;
      document.getElementById("stat-favorites").textContent = active.filter((photo) => photo.favorite).length;
    },
    async confirm(title, message, acceptText = "Continue") {
      const dialog = document.getElementById("confirm-dialog");
      document.getElementById("confirm-title").textContent = title;
      document.getElementById("confirm-copy").textContent = message;
      document.getElementById("confirm-accept").textContent = acceptText;
      dialog.showModal();
      return new Promise((resolve) => {
        app.confirmResolve = resolve;
      });
    },
    navigate(page, { keepAlbum = false } = {}) {
      const target = document.getElementById(`page-${page}`);
      if (!target) return;
      if (page === "gallery" && !keepAlbum) app.state.activeAlbumId = null;
      if (page !== "gallery") app.state.activeAlbumId = null;
      if (page === "trash") app.state.selected.clear();
      app.state.page = page;
      document.querySelectorAll(".page-section").forEach((section) => section.classList.toggle("active", section === target));
      document.querySelectorAll("[data-page]").forEach((button) => button.classList.toggle("active", button.dataset.page === page));
      document.getElementById("page-title").textContent = target.dataset.title;
      window.scrollTo({ top: 0, behavior: "smooth" });
      app.gallery.render();
    },
    async loadLibrary() {
      try {
        await window.PixoraStorage.open();
        const [records, storedAlbums] = await Promise.all([
          window.PixoraStorage.getPhotos(),
          window.PixoraStorage.getAlbums()
        ]);
        const albumIds = new Map();
        storedAlbums.forEach((album) => {
          (album.photoIds || []).forEach((id) => {
            if (!albumIds.has(id)) albumIds.set(id, []);
            albumIds.get(id).push(album.id);
          });
        });
        app.state.albums = storedAlbums.map((album) => ({
          ...album,
          photoIds: Array.isArray(album.photoIds) ? album.photoIds : [],
          createdAt: album.createdAt || Date.now(),
          coverPhotoId: album.coverPhotoId || null
        }));
        const validRecords = records.filter((record) => record.blob instanceof Blob);
        if (validRecords.length !== records.length) {
          console.error("PIXORA skipped photo records without stored image data.");
          app.showToast("Some saved photo records are incomplete and were skipped.");
        }
        app.state.photos = validRecords.map((record) => ({
          ...record,
          type: record.type || record.blob?.type || "application/octet-stream",
          size: record.size || record.blob?.size || 0,
          importedAt: record.importedAt || record.addedAt || Date.now(),
          lastModified: record.lastModified || 0,
          albumIds: [...new Set([...(record.albumIds || []), ...(albumIds.get(record.id) || [])])],
          favorite: Boolean(record.favorite),
          url: URL.createObjectURL(record.blob)
        }));
        app.gallery.render();
        if (app.state.photos.length) app.showToast("Your offline photo library is ready.");
      } catch (error) {
        app.showError(error, "Could not open the offline photo library.");
      }
    }
  };

  app.gallery = window.PixoraGallery;

  function navigateFromButton(button) {
    app.navigate(button.dataset.page);
  }

  function updateSelection(id) {
    if (app.state.selected.has(id)) app.state.selected.delete(id);
    else app.state.selected.add(id);
    app.gallery.renderPhotos();
  }

  function openAssignDialog(ids) {
    const activeAlbums = app.state.albums;
    if (!activeAlbums.length) {
      app.showToast("Create an album first, then organize your photos.");
      return;
    }
    app.state.pendingAlbumPhotoIds = [...new Set(ids)];
    document.getElementById("assign-dialog").showModal();
  }

  async function importFiles(fileList) {
    const files = Array.from(fileList || []);
    await app.ready;
    const input = document.getElementById("photo-input");
    const status = document.getElementById("upload-status");
    const progress = document.getElementById("upload-progress");
    const message = document.getElementById("upload-message");
    const allowed = /\.(jpe?g|png|webp)$/i;
    const supported = files.filter((file) => allowed.test(file.name) || ["image/jpeg", "image/png", "image/webp"].includes(file.type));
    const rejected = files.length - supported.length;
    if (rejected) app.showToast(`${rejected} file${rejected === 1 ? " was" : "s were"} skipped. Choose JPG, JPEG, PNG, or WEBP photos.`);
    if (!supported.length) {
      input.value = "";
      return;
    }

    status.hidden = false;
    progress.max = supported.length;
    progress.value = 0;
    const signatures = new Set(app.state.photos.map((photo) => photo.fingerprint).filter(Boolean));
    let imported = 0;
    let skipped = 0;
    let failed = 0;
    for (let index = 0; index < supported.length; index += 1) {
      const file = supported[index];
      const extension = file.name.split(".").pop().toLocaleLowerCase();
      const extensionType = ({
        jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp"
      })[extension];
      const normalizedType = ["image/jpeg", "image/png", "image/webp"].includes(file.type)
        ? file.type
        : extensionType || file.type;
      message.textContent = `Processing ${index + 1} of ${supported.length}: ${file.name}`;
      const fingerprint = `${file.name}\u0000${file.size}\u0000${file.lastModified}`;
      try {
        if (signatures.has(fingerprint)) {
          skipped += 1;
          progress.value = index + 1;
          continue;
        }
        let width = 0;
        let height = 0;
        if ("createImageBitmap" in window) {
          try {
            const bitmap = await createImageBitmap(file);
            width = bitmap.width;
            height = bitmap.height;
            bitmap.close();
          } catch {
            // Some supported image formats do not expose dimensions on every browser.
          }
        }
        const currentUser = window.PixoraAuth?.getUser?.();
        const record = {
          id: app.createId(),
          uid: currentUser?.uid || null,
          name: file.name,
          size: file.size,
          type: normalizedType,
          lastModified: file.lastModified,
          importedAt: Date.now(),
          updatedAt: Date.now(),
          width,
          height,
          fingerprint,
          blob: file,
          favorite: false,
          albumIds: [],
          trashedAt: null,
          cloudStatus: currentUser ? "pending" : "local"
        };
        await window.PixoraStorage.savePhoto(record);
        record.url = URL.createObjectURL(record.blob);
        app.state.photos.push(record);
        signatures.add(fingerprint);
        imported += 1;
        if (currentUser) {
          await window.PixoraSync?.enqueuePhotoUpload?.(record);
        }
      } catch (error) {
        failed += 1;
        app.showError(error, `Could not save ${file.name}.`);
      } finally {
        progress.value = index + 1;
      }
      app.gallery.renderPhotos();
    }
    status.hidden = true;
    input.value = "";
    if (imported || skipped) {
      const suffix = skipped ? ` ${skipped} duplicate${skipped === 1 ? " was" : "s were"} skipped.` : "";
      app.showToast(`${imported} photo${imported === 1 ? "" : "s"} saved on this device.${suffix}`);
      if (imported && window.PixoraAuth?.getUser?.() && window.PixoraSync?.isOnline?.()) {
        window.PixoraSync.syncNow({ silent: true });
      }
    } else if (!failed) {
      app.showToast("No new photos were added.");
    }
  }

  document.addEventListener("click", async (event) => {
    const target = event.target instanceof Element ? event.target.closest("button") || event.target : null;
    if (!target) return;

    const pageButton = target.closest("[data-page]");
    if (pageButton) {
      event.preventDefault();
      navigateFromButton(pageButton);
      return;
    }

    const photoAction = target.closest("[data-photo-action]");
    if (photoAction) {
      event.stopPropagation();
      const { photoId, albumId } = photoAction.dataset;
      if (photoAction.dataset.photoAction === "favorite") await window.PixoraFavorites.toggle(photoId);
      if (photoAction.dataset.photoAction === "select") updateSelection(photoId);
      if (photoAction.dataset.photoAction === "download") window.PixoraPhotoActions.download(photoId);
      if (photoAction.dataset.photoAction === "share") await window.PixoraPhotoActions.share(photoId);
      if (photoAction.dataset.photoAction === "info") window.PixoraPhotoActions.open(photoId, true);
      if (photoAction.dataset.photoAction === "assign") openAssignDialog([photoId]);
      if (photoAction.dataset.photoAction === "trash") {
        if (await app.confirm("Move to Trash?", "You can restore this photo from Trash until it is permanently deleted.", "Move to Trash")) await window.PixoraTrash.move(photoId);
      }
      if (photoAction.dataset.photoAction === "restore") await window.PixoraTrash.restore(photoId);
      if (photoAction.dataset.photoAction === "permanent-delete") await window.PixoraTrash.permanentlyDelete([photoId]);
      if (photoAction.dataset.photoAction === "remove-from-album") await window.PixoraAlbums.removePhotos(albumId, [photoId]);
      return;
    }

    const albumAction = target.closest("[data-album-action]");
    if (albumAction) {
      event.stopPropagation();
      if (albumAction.dataset.albumAction === "rename") window.PixoraAlbums.openRename(albumAction.dataset.albumId);
      if (albumAction.dataset.albumAction === "delete") await window.PixoraAlbums.remove(albumAction.dataset.albumId);
      return;
    }

    if (target.closest("[data-action='add-photos']")) {
      document.getElementById("photo-input").click();
      return;
    }
    if (target.closest("[data-action='create-album']")) {
      window.PixoraAlbums.openCreate();
      return;
    }
    if (target.closest("[data-close-dialog]")) {
      target.closest("dialog")?.close();
      return;
    }
    if (target.id === "clear-search") {
      document.getElementById("photo-search").value = "";
      app.state.query = "";
      app.state.visibleLimit = 72;
      app.gallery.renderPhotos();
      return;
    }
    if (target.id === "clear-album-filter") {
      app.state.activeAlbumId = null;
      app.state.albumFilter = "";
      document.getElementById("filter-album").value = "";
      app.gallery.renderPhotos();
      return;
    }
    if (target.id === "load-more") {
      app.state.visibleLimit += 72;
      app.gallery.renderPhotos();
      return;
    }
    if (target.id === "select-all-visible") {
      app.gallery.visibleIds().forEach((id) => app.state.selected.add(id));
      app.gallery.renderPhotos();
      return;
    }
    if (target.id === "clear-selection") {
      app.state.selected.clear();
      app.gallery.renderPhotos();
      return;
    }
    if (target.id === "bulk-favorite") {
      await window.PixoraFavorites.setMany([...app.state.selected], true);
      app.state.selected.clear();
      app.gallery.renderPhotos();
      return;
    }
    if (target.id === "bulk-album") {
      openAssignDialog([...app.state.selected]);
      return;
    }
    if (target.id === "bulk-download") {
      [...app.state.selected].forEach((id) => window.PixoraPhotoActions.download(id));
      return;
    }
    if (target.id === "bulk-trash") {
      const ids = [...app.state.selected];
      if (await app.confirm("Move selected to Trash?", `Move ${ids.length} selected photos to Trash? You can restore them later.`, "Move to Trash")) {
        for (const id of ids) await window.PixoraTrash.move(id);
        app.state.selected.clear();
        app.gallery.render();
      }
      return;
    }
    if (target.id === "empty-trash") {
      await window.PixoraTrash.clear();
      return;
    }
    if (target.id === "photo-download") {
      window.PixoraPhotoActions.download(app.state.activePhotoId);
      return;
    }
    if (target.id === "photo-share") {
      await window.PixoraPhotoActions.share(app.state.activePhotoId);
      return;
    }
    if (target.id === "photo-details-toggle") {
      const details = document.getElementById("photo-details");
      details.hidden = !details.hidden;
      return;
    }
    if (target.id === "photo-trash") {
      const id = app.state.activePhotoId;
      if (id && await app.confirm("Move to Trash?", "You can restore this photo from Trash until it is permanently deleted.", "Move to Trash")) {
        await window.PixoraTrash.move(id);
        document.getElementById("photo-dialog").close();
      }
      return;
    }
    if (target.id === "photo-add-album") {
      openAssignDialog([app.state.activePhotoId]);
      return;
    }
    if (target.id === "confirm-accept") {
      app.confirmResolve?.(true);
      app.confirmResolve = null;
      document.getElementById("confirm-dialog").close();
      return;
    }
    if (target.id === "confirm-cancel") {
      app.confirmResolve?.(false);
      app.confirmResolve = null;
      document.getElementById("confirm-dialog").close();
      return;
    }
    if (target.closest("#notifications-button")) {
      app.showToast("You're all caught up. Enjoy your photo space.");
      return;
    }
    if (target.closest("#profile-button") || target.closest("#sidebar-user") || target.id === "settings-account-btn") {
      window.PixoraAuth?.openAuthModal?.();
      return;
    }
    if (target.id === "cloud-signin-btn") {
      window.PixoraAuth?.openAuthModal?.("signin");
      return;
    }
    if (target.id === "cloud-signup-btn") {
      window.PixoraAuth?.openAuthModal?.("signup");
      return;
    }
    if (target.id === "cloud-configure-btn" || target.id === "settings-firebase-config-btn") {
      window.PixoraAuth?.openConfigModal?.();
      return;
    }
    if (target.id === "sync-now-btn") {
      await window.PixoraSync?.syncNow?.({ silent: false });
      return;
    }
    if (target.id === "cloud-upload-local-btn") {
      await window.PixoraCloudGallery?.uploadLocalToCloud?.();
      return;
    }
    if (target.id === "cloud-retry-failed-btn") {
      await window.PixoraSync?.retryFailedUploads?.();
      return;
    }
    if (target.id === "bulk-cloud-upload") {
      const user = window.PixoraAuth?.getUser?.();
      if (!user) {
        window.PixoraAuth?.openAuthModal?.("signin");
        return;
      }
      const selectedPhotos = [...app.state.selected]
        .map((id) => app.state.photos.find((p) => p.id === id))
        .filter(Boolean);
      for (const photo of selectedPhotos) {
        await window.PixoraSync?.enqueuePhotoUpload?.(photo);
      }
      app.state.selected.clear();
      app.gallery.renderPhotos();
      await window.PixoraSync?.syncNow?.({ silent: false });
      return;
    }

    const cloudAction = target.closest("[data-cloud-action]");
    if (cloudAction) {
      event.stopPropagation();
      const id = cloudAction.dataset.photoId;
      if (cloudAction.dataset.cloudAction === "download") await window.PixoraCloudGallery?.downloadPhoto?.(id);
      if (cloudAction.dataset.cloudAction === "delete") await window.PixoraCloudGallery?.deletePhoto?.(id);
      return;
    }

    const cloudCard = target.closest("[data-cloud-photo-card]");
    if (cloudCard) {
      window.PixoraCloudGallery?.openCloudPhoto?.(cloudCard.dataset.cloudPhotoCard);
      return;
    }

    const albumCard = target.closest("[data-open-album]");
    if (albumCard) {
      app.state.activeAlbumId = albumCard.dataset.openAlbum;
      app.navigate("gallery", { keepAlbum: true });
      return;
    }
    const photoCard = target.closest("[data-photo-card]");
    if (photoCard) window.PixoraPhotoActions.open(photoCard.dataset.photoCard);
  });

  document.addEventListener("keydown", (event) => {
    if ((event.key === "Enter" || event.key === " ") && event.target.matches("[data-photo-card]")) {
      event.preventDefault();
      window.PixoraPhotoActions.open(event.target.dataset.photoCard);
    }
    if ((event.key === "Enter" || event.key === " ") && event.target.matches("[data-cloud-photo-card]")) {
      event.preventDefault();
      window.PixoraCloudGallery?.openCloudPhoto?.(event.target.dataset.cloudPhotoCard);
    }
  });

  document.getElementById("photo-input").addEventListener("change", (event) => importFiles(event.target.files));
  document.getElementById("album-form").addEventListener("submit", (event) => {
    event.preventDefault();
    window.PixoraAlbums.save();
  });
  document.getElementById("assign-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const albumId = document.getElementById("assign-album").value;
    const saved = await window.PixoraAlbums.assign(app.state.pendingAlbumPhotoIds, albumId);
    if (saved) {
      document.getElementById("assign-dialog").close();
      app.state.selected.clear();
      app.state.pendingAlbumPhotoIds = [];
      app.gallery.render();
    }
  });
  document.getElementById("photo-search").addEventListener("input", (event) => {
    app.state.query = event.target.value;
    app.state.visibleLimit = 72;
    app.gallery.renderPhotos();
  });
  document.getElementById("sort-photos").addEventListener("change", (event) => {
    app.state.sort = event.target.value;
    app.gallery.renderPhotos();
  });
  document.getElementById("filter-album").addEventListener("change", (event) => {
    app.state.activeAlbumId = null;
    app.state.albumFilter = event.target.value;
    app.gallery.renderPhotos();
  });
  document.getElementById("filter-favorites").addEventListener("change", (event) => {
    app.state.favoritesOnly = event.target.value === "favorites";
    app.gallery.renderPhotos();
  });
  document.getElementById("dialog-favorite").addEventListener("click", async () => {
    if (app.state.activePhotoId) await window.PixoraFavorites.toggle(app.state.activePhotoId);
  });
  document.getElementById("clear-library").addEventListener("click", async () => {
    if (!app.state.photos.length && !app.state.albums.length) {
      app.showToast("Your photo library is already clear.");
      return;
    }
    if (!await app.confirm("Clear photo library?", "Permanently remove every saved photo, album, and favorite from this browser?", "Clear library")) return;
    try {
      await window.PixoraStorage.clearLibrary();
      app.state.photos.forEach((photo) => URL.revokeObjectURL(photo.url));
      app.state.photos = [];
      app.state.albums = [];
      app.state.selected.clear();
      app.gallery.render();
      app.navigate("home");
      app.showToast("The local photo library has been cleared.");
    } catch (error) {
      app.showError(error, "Could not clear the library.");
    }
  });
  document.getElementById("photo-dialog").addEventListener("close", () => {
    document.getElementById("photo-dialog-image").removeAttribute("src");
    app.state.activePhotoId = null;
    app.state.activeCloudPhoto = null;
  });
  document.getElementById("confirm-dialog").addEventListener("close", () => {
    if (app.confirmResolve) {
      app.confirmResolve(false);
      app.confirmResolve = null;
    }
  });
  window.setTimeout(() => document.getElementById("splash").classList.add("is-hidden"), 1250);
  app.gallery.render();
  app.ready = app.loadLibrary().then(async () => {
    await window.PixoraSync?.init?.();
    await window.PixoraAuth?.init?.();
  });
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./service-worker.js").catch((error) => app.showError(error, "Offline mode could not be enabled."));
    });
  }
})();
