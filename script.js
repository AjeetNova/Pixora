(() => {
  "use strict";

  const photos = [];
  const albums = [];
  const elements = {
    splash: document.getElementById("splash"),
    fileInput: document.getElementById("photo-input"),
    albumDialog: document.getElementById("album-dialog"),
    assignDialog: document.getElementById("assign-dialog"),
    albumForm: document.getElementById("album-form"),
    albumName: document.getElementById("album-name"),
    assignForm: document.getElementById("assign-form"),
    assignAlbum: document.getElementById("assign-album"),
    photoDialog: document.getElementById("photo-dialog"),
    toastRegion: document.getElementById("toast-region"),
    search: document.getElementById("photo-search")
  };
  let activePhotoId = null;
  let activeAlbumId = null;
  let database = null;
  let isRestoring = true;

  function openLibraryDatabase() {
    return new Promise((resolve, reject) => {
      if (!("indexedDB" in window)) {
        reject(new Error("IndexedDB is not supported"));
        return;
      }
      const request = indexedDB.open("pixora-library", 2);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains("photos")) db.createObjectStore("photos", { keyPath: "id" });
        if (!db.objectStoreNames.contains("state")) db.createObjectStore("state");
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  function persistLibrary() {
    if (!database || isRestoring) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(["photos", "state"], "readwrite");
      const photoStore = transaction.objectStore("photos");
      const stateStore = transaction.objectStore("state");
      photoStore.clear();
      photos.forEach((photo) => {
        photoStore.put({
          id: photo.id,
          name: photo.name,
          type: photo.blob?.type || "",
          size: photo.blob?.size || 0,
          blob: photo.blob || null,
          favorite: photo.favorite,
          addedAt: photo.addedAt || Date.now()
        });
      });
      stateStore.put(JSON.parse(JSON.stringify(albums)), "albums");
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    }).catch((error) => {
      console.error("PIXORA could not save the library:", error);
      showToast("Your latest change could not be saved locally.");
    });
  }

  async function restoreLibrary() {
    try {
      database = await openLibraryDatabase();
      const restored = await new Promise((resolve, reject) => {
        const transaction = database.transaction(["photos", "state"], "readonly");
        const photoStore = transaction.objectStore("photos");
        const stateStore = transaction.objectStore("state");
        const photoRequest = photoStore.getAll();
        const albumRequest = stateStore.get("albums");
        transaction.oncomplete = () => resolve({
          photos: photoRequest.result || [],
          albums: albumRequest.result || []
        });
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
      });

      restored.photos
        .sort((a, b) => (a.addedAt || 0) - (b.addedAt || 0))
        .forEach((photo) => {
          if (!photo.blob) return;
          photos.push({
            id: photo.id,
            name: photo.name,
            blob: photo.blob,
            url: URL.createObjectURL(photo.blob),
            favorite: Boolean(photo.favorite),
            addedAt: photo.addedAt || 0
          });
        });
      restored.albums.forEach((album) => {
        albums.push(album);
      });
      renderPhotos();
      renderAlbums();
      if (photos.length) showToast("Your saved photo library is ready.");
    } catch (error) {
      console.error("PIXORA could not restore the library:", error);
    } finally {
      isRestoring = false;
    }
  }

  const icon = (name) => `<svg aria-hidden="true"><use href="#i-${name}"></use></svg>`;
  const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);

  function showToast(message) {
    const toast = document.createElement("div");
    toast.className = "toast";
    toast.textContent = message;
    elements.toastRegion.append(toast);
    window.setTimeout(() => toast.remove(), 3200);
  }

  function updateStats() {
    document.getElementById("stat-photos").textContent = photos.length;
    document.getElementById("stat-albums").textContent = albums.length;
    document.getElementById("stat-favorites").textContent = photos.filter((photo) => photo.favorite).length;
    document.getElementById("gallery-nav-count").textContent = photos.length;
  }

  function photoCard(photo) {
    return `<article class="photo-card" data-photo-card="${photo.id}">
      <img src="${photo.url}" alt="${escapeHtml(photo.name)}" loading="lazy">
      <span class="photo-card-name">${escapeHtml(photo.name)}</span>
      <div class="photo-card-tools">
        <button class="photo-tool" data-assign-photo="${photo.id}" aria-label="Add ${escapeHtml(photo.name)} to an album">${icon("album")}</button>
        <button class="photo-tool ${photo.favorite ? "is-favorite" : ""}" data-toggle-favorite="${photo.id}" aria-label="${photo.favorite ? "Remove from" : "Add to"} favorites">${icon("heart")}</button>
      </div>
    </article>`;
  }

  function renderPhotos() {
    const query = elements.search?.value.trim().toLocaleLowerCase() || "";
    const activeAlbum = albums.find((album) => album.id === activeAlbumId);
    const galleryPhotos = activeAlbum
      ? photos.filter((photo) => activeAlbum.photoIds.includes(photo.id))
      : photos;
    const recentPhotos = [...photos].reverse().slice(0, 4);
    const matchingPhotos = galleryPhotos.filter((photo) => photo.name.toLocaleLowerCase().includes(query));
    const favorites = photos.filter((photo) => photo.favorite);

    document.getElementById("recent-grid").innerHTML = recentPhotos.map(photoCard).join("");
    document.getElementById("recent-empty").hidden = photos.length > 0;
    document.getElementById("gallery-grid").innerHTML = matchingPhotos.map(photoCard).join("");
    document.getElementById("gallery-result-count").textContent = `${matchingPhotos.length} ${matchingPhotos.length === 1 ? "photo" : "photos"}`;
    document.getElementById("gallery-empty").hidden = galleryPhotos.length > 0 || Boolean(query);
    document.getElementById("search-empty").hidden = !query || matchingPhotos.length > 0;
    document.getElementById("gallery-empty-title").textContent = activeAlbum ? "This album is waiting for photos" : "No photos just yet";
    document.getElementById("gallery-empty-copy").textContent = activeAlbum ? `Add photos to “${activeAlbum.name}” from the gallery.` : "Your gallery is ready when you are.";
    document.getElementById("clear-album-filter").hidden = !activeAlbum;
    document.getElementById("favorites-grid").innerHTML = favorites.map(photoCard).join("");
    document.getElementById("favorites-empty").hidden = favorites.length > 0;
    updateStats();
  }

  function renderAlbums() {
    const grid = document.getElementById("album-grid");
    grid.innerHTML = albums.map((album) => {
      const coverPhotos = album.photoIds.map((id) => photos.find((photo) => photo.id === id)).filter(Boolean).slice(0, 2);
      const cover = coverPhotos.length
        ? coverPhotos.map((photo) => `<img src="${photo.url}" alt="" loading="lazy">`).join("")
        : `<div class="album-cover-empty">${icon("album")}</div>`;
      return `<article class="album-card" data-open-album="${album.id}">
        <button class="album-delete" data-delete-album="${album.id}" aria-label="Delete ${escapeHtml(album.name)}">${icon("trash")}</button>
        <div class="album-cover">${cover}</div><h3>${escapeHtml(album.name)}</h3>
        <p>${album.photoIds.length} ${album.photoIds.length === 1 ? "photo" : "photos"}</p>
      </article>`;
    }).join("");
    elements.assignAlbum.innerHTML = albums.map((album) =>
      `<option value="${album.id}">${escapeHtml(album.name)}</option>`
    ).join("");
    document.getElementById("albums-empty").hidden = albums.length > 0;
    updateStats();
  }

  function navigate(page, keepAlbum = false) {
    const target = document.getElementById(`page-${page}`);
    if (!target) return;
    if (page === "gallery" && !keepAlbum) activeAlbumId = null;
    document.querySelectorAll(".page-section").forEach((section) => section.classList.toggle("active", section === target));
    document.querySelectorAll("[data-page]").forEach((button) => button.classList.toggle("active", button.dataset.page === page));
    document.getElementById("page-title").textContent = target.dataset.title;
    window.scrollTo({ top: 0, behavior: "smooth" });
    if (page === "gallery" && elements.search) elements.search.focus({ preventScroll: true });
    if (page === "gallery") renderPhotos();
  }

  function addFiles(fileList) {
    const files = Array.from(fileList || []);
    const imageFiles = files.filter((file) => file.type.startsWith("image/"));
    if (files.length && !imageFiles.length) {
      showToast("Choose image files to add them to your gallery.");
      return;
    }
    imageFiles.forEach((file) => {
      photos.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
        name: file.name,
        blob: file,
        url: URL.createObjectURL(file),
        favorite: false,
        addedAt: Date.now()
      });
    });
    if (imageFiles.length) {
      renderPhotos();
      renderAlbums();
      persistLibrary();
      showToast(`${imageFiles.length} ${imageFiles.length === 1 ? "photo added" : "photos added"} and saved offline.`);
    }
    elements.fileInput.value = "";
  }

  function toggleFavorite(id) {
    const photo = photos.find((entry) => entry.id === id);
    if (!photo) return;
    photo.favorite = !photo.favorite;
    renderPhotos();
    persistLibrary();
    if (activePhotoId === id) updateDialogFavorite(photo);
  }

  function updateDialogFavorite(photo) {
    const button = document.getElementById("dialog-favorite");
    button.classList.toggle("is-favorite", photo.favorite);
    button.setAttribute("aria-label", photo.favorite ? "Remove from favorites" : "Add to favorites");
  }

  function openPhoto(id) {
    const photo = photos.find((entry) => entry.id === id);
    if (!photo) return;
    activePhotoId = photo.id;
    document.getElementById("photo-dialog-image").src = photo.url;
    document.getElementById("photo-dialog-image").alt = photo.name;
    document.getElementById("photo-dialog-title").textContent = photo.name;
    updateDialogFavorite(photo);
    elements.photoDialog.showModal();
  }

  document.addEventListener("click", (event) => {
    const pageButton = event.target.closest("[data-page]");
    if (pageButton) {
      event.preventDefault();
      navigate(pageButton.dataset.page);
      return;
    }
    const action = event.target.closest("[data-action]")?.dataset.action;
    if (action === "add-photos") elements.fileInput.click();
    if (action === "create-album") {
      elements.albumForm.reset();
      elements.albumDialog.showModal();
      window.setTimeout(() => elements.albumName.focus(), 0);
    }
    if (event.target.closest("[data-close-dialog]")) elements.albumDialog.close();
    const favoriteButton = event.target.closest("[data-toggle-favorite]");
    if (favoriteButton) {
      event.stopPropagation();
      toggleFavorite(favoriteButton.dataset.toggleFavorite);
      return;
    }
    const assignButton = event.target.closest("[data-assign-photo]");
    if (assignButton) {
      event.stopPropagation();
      if (!albums.length) {
        showToast("Create an album first, then add photos to it.");
        return;
      }
      elements.assignForm.dataset.photoId = assignButton.dataset.assignPhoto;
      elements.assignDialog.showModal();
      return;
    }
    const deleteButton = event.target.closest("[data-delete-album]");
    if (deleteButton) {
      event.stopPropagation();
      const index = albums.findIndex((album) => album.id === deleteButton.dataset.deleteAlbum);
      if (index >= 0) {
        const [removed] = albums.splice(index, 1);
        renderAlbums();
        persistLibrary();
        showToast(`“${removed.name}” album deleted.`);
      }
      return;
    }
    const albumCard = event.target.closest("[data-open-album]");
    if (albumCard) {
      const album = albums.find((entry) => entry.id === albumCard.dataset.openAlbum);
      if (album) {
        activeAlbumId = album.id;
        navigate("gallery", true);
      }
      return;
    }
    const photoCardElement = event.target.closest("[data-photo-card]");
    if (photoCardElement) openPhoto(photoCardElement.dataset.photoCard);
    if (event.target.closest("#notifications-button")) showToast("You're all caught up. Enjoy your photo space.");
    if (event.target.closest("#profile-button")) showToast("Welcome to your personal PIXORA space.");
  });

  elements.fileInput.addEventListener("change", (event) => addFiles(event.target.files));
  elements.albumForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const name = elements.albumName.value.trim();
    if (!name) return;
    if (albums.some((album) => album.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      showToast("An album with that name already exists.");
      elements.albumName.focus();
      return;
    }
    albums.push({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, name, photoIds: [] });
    elements.albumDialog.close();
    renderAlbums();
    persistLibrary();
    navigate("albums");
    showToast(`“${name}” album created.`);
  });
  elements.assignForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const album = albums.find((entry) => entry.id === elements.assignAlbum.value);
    const photoId = elements.assignForm.dataset.photoId;
    if (!album || !photos.some((photo) => photo.id === photoId)) {
      elements.assignDialog.close();
      showToast("That photo or album is no longer available.");
      return;
    }
    if (!album.photoIds.includes(photoId)) album.photoIds.push(photoId);
    elements.assignDialog.close();
    renderAlbums();
    persistLibrary();
    showToast(`Added to “${album.name}”.`);
  });
  elements.search?.addEventListener("input", renderPhotos);
  document.getElementById("clear-album-filter").addEventListener("click", () => {
    activeAlbumId = null;
    renderPhotos();
  });
  document.getElementById("dialog-favorite").addEventListener("click", () => {
    if (activePhotoId) toggleFavorite(activePhotoId);
  });
  document.getElementById("clear-session").addEventListener("click", () => {
    if (!photos.length && !albums.length) {
      showToast("Your photo library is already clear.");
      return;
    }
    if (!window.confirm("Clear all photos, favorites, and albums saved in this browser? This cannot be undone.")) return;
    photos.forEach((photo) => URL.revokeObjectURL(photo.url));
    photos.length = 0;
    albums.length = 0;
    persistLibrary();
    renderPhotos();
    renderAlbums();
    navigate("home");
    showToast("Your saved photo library has been cleared.");
  });
  elements.photoDialog.addEventListener("close", () => {
    document.getElementById("photo-dialog-image").removeAttribute("src");
    activePhotoId = null;
  });

  window.setTimeout(() => elements.splash.classList.add("is-hidden"), 1250);
  renderPhotos();
  renderAlbums();
  restoreLibrary();

  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./service-worker.js").catch((error) => {
        console.error("PIXORA offline shell registration failed:", error);
      });
    });
  }
})();
