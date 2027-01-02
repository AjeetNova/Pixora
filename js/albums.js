(() => {
  "use strict";

  function refreshCoverOptions(selectedId = "") {
    const app = window.Pixora;
    const select = document.getElementById("album-cover-select");
    const photos = app.state.photos.filter((photo) => !photo.trashedAt);
    select.innerHTML = `<option value="">Use an automatic cover</option>${photos.map((photo) =>
      `<option value="${app.escapeHtml(photo.id)}">${app.escapeHtml(photo.name)}</option>`
    ).join("")}`;
    select.value = photos.some((photo) => photo.id === selectedId) ? selectedId : "";
  }

  function openCreate() {
    const app = window.Pixora;
    document.getElementById("album-form").reset();
    document.getElementById("album-edit-id").value = "";
    document.getElementById("album-dialog-title").textContent = "Create an album";
    document.getElementById("album-dialog-copy").textContent = "Give this collection a name you'll remember.";
    document.getElementById("album-submit").innerHTML = `${app.icon("plus")} Create album`;
    refreshCoverOptions();
    document.getElementById("album-dialog").showModal();
    window.setTimeout(() => document.getElementById("album-name").focus(), 0);
  }

  function openRename(id) {
    const album = window.Pixora.state.albums.find((entry) => entry.id === id);
    if (!album) return;
    document.getElementById("album-form").reset();
    document.getElementById("album-edit-id").value = id;
    document.getElementById("album-name").value = album.name;
    document.getElementById("album-dialog-title").textContent = "Edit album";
    document.getElementById("album-dialog-copy").textContent = "Rename this collection or change its cover.";
    document.getElementById("album-submit").innerHTML = `${window.Pixora.icon("check")} Save changes`;
    refreshCoverOptions(album.coverPhotoId);
    document.getElementById("album-dialog").showModal();
    window.setTimeout(() => document.getElementById("album-name").focus(), 0);
  }

  async function save() {
    const app = window.Pixora;
    await app.ready;
    const id = document.getElementById("album-edit-id").value;
    const name = document.getElementById("album-name").value.trim();
    const coverPhotoId = document.getElementById("album-cover-select").value || null;
    if (!name) return;
    if (app.state.albums.some((album) => album.id !== id && album.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      app.showToast("An album with that name already exists.");
      document.getElementById("album-name").focus();
      return;
    }
    const current = app.state.albums.find((album) => album.id === id);
    const album = current
      ? { ...current, name, coverPhotoId }
      : { id: app.createId(), name, coverPhotoId, photoIds: [], createdAt: Date.now() };
    try {
      await window.PixoraStorage.saveAlbum(album);
      if (current) Object.assign(current, album);
      else app.state.albums.push(album);
      window.PixoraSync?.enqueueAlbumSync?.(current || album);
      document.getElementById("album-dialog").close();
      app.gallery.render();
      if (!current) app.navigate("albums");
      app.showToast(current ? `“${name}” album updated.` : `“${name}” album created.`);
    } catch (error) {
      app.showError(error, "Could not save this album.");
    }
  }

  async function remove(id) {
    const app = window.Pixora;
    const album = app.state.albums.find((entry) => entry.id === id);
    if (!album) return;
    if (!await app.confirm("Delete album?", `Delete “${album.name}”? The photos inside will stay in your library.`, "Delete album")) return;
    try {
      await window.PixoraStorage.deleteAlbum(id);
      window.PixoraSync?.enqueueAlbumDelete?.(id);
      app.state.albums.splice(app.state.albums.indexOf(album), 1);
      app.state.photos.forEach((photo) => {
        if ((photo.albumIds || []).includes(id)) {
          photo.albumIds = (photo.albumIds || []).filter((albumId) => albumId !== id);
          window.PixoraSync?.enqueueMetadataUpdate?.(photo);
        }
      });
      if (app.state.activeAlbumId === id) app.state.activeAlbumId = null;
      if (app.state.albumFilter === id) app.state.albumFilter = "";
      app.gallery.render();
      app.showToast(`“${album.name}” album deleted. Your photos are safe.`);
    } catch (error) {
      app.showError(error, "Could not delete this album.");
    }
  }

  async function assign(ids, albumId) {
    const app = window.Pixora;
    await app.ready;
    const album = app.state.albums.find((entry) => entry.id === albumId);
    if (!album) {
      app.showToast("Choose an album first.");
      return false;
    }
    const photoIds = [...new Set(ids)].filter((id) => app.state.photos.some((photo) => photo.id === id && !photo.trashedAt));
    try {
      await window.PixoraStorage.assignPhotos(albumId, photoIds);
      const members = new Set(album.photoIds || []);
      photoIds.forEach((id) => {
        members.add(id);
        const photo = app.state.photos.find((entry) => entry.id === id);
        photo.albumIds = [...new Set([...(photo.albumIds || []), albumId])];
        window.PixoraSync?.enqueueMetadataUpdate?.(photo);
      });
      album.photoIds = [...members];
      window.PixoraSync?.enqueueAlbumSync?.(album);
      app.gallery.render();
      app.showToast(`Added ${photoIds.length} ${photoIds.length === 1 ? "photo" : "photos"} to “${album.name}”.`);
      return true;
    } catch (error) {
      app.showError(error, "Could not add photos to this album.");
      return false;
    }
  }

  async function removePhotos(albumId, ids) {
    const app = window.Pixora;
    const album = app.state.albums.find((entry) => entry.id === albumId);
    if (!album) return;
    try {
      await window.PixoraStorage.assignPhotos(albumId, ids, true);
      const removed = new Set(ids);
      album.photoIds = (album.photoIds || []).filter((id) => !removed.has(id));
      app.state.photos.forEach((photo) => {
        if (removed.has(photo.id)) {
          photo.albumIds = (photo.albumIds || []).filter((id) => id !== albumId);
          window.PixoraSync?.enqueueMetadataUpdate?.(photo);
        }
      });
      window.PixoraSync?.enqueueAlbumSync?.(album);
      app.gallery.render();
      app.showToast("Removed from album. The original photo is still in your gallery.");
    } catch (error) {
      app.showError(error, "Could not remove photo from this album.");
    }
  }

  window.PixoraAlbums = Object.freeze({ refreshCoverOptions, openCreate, openRename, save, remove, assign, removePhotos });
})();
