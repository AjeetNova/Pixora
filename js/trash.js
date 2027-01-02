(() => {
  "use strict";

  async function move(id) {
    const app = window.Pixora;
    const photo = app.state.photos.find((entry) => entry.id === id && !entry.trashedAt);
    if (!photo) return;
    const trashedAt = Date.now();
    photo.trashedAt = trashedAt;
    app.state.selected.delete(id);
    app.gallery.render();
    try {
      await window.PixoraStorage.updatePhoto(id, { trashedAt });
      window.PixoraSync?.enqueueMetadataUpdate?.(photo);
      app.showToast("Photo moved to Trash. You can restore it any time.");
    } catch (error) {
      delete photo.trashedAt;
      app.gallery.render();
      app.showError(error, "Could not move photo to Trash.");
    }
  }

  async function restore(id) {
    const app = window.Pixora;
    const photo = app.state.photos.find((entry) => entry.id === id && entry.trashedAt);
    if (!photo) return;
    const trashedAt = photo.trashedAt;
    delete photo.trashedAt;
    app.gallery.render();
    try {
      await window.PixoraStorage.updatePhoto(id, { trashedAt: null });
      window.PixoraSync?.enqueueMetadataUpdate?.(photo);
      app.showToast("Photo restored to your gallery.");
    } catch (error) {
      photo.trashedAt = trashedAt;
      app.gallery.render();
      app.showError(error, "Could not restore photo.");
    }
  }

  async function permanentlyDelete(ids) {
    const app = window.Pixora;
    const existing = ids.map((id) => app.state.photos.find((photo) => photo.id === id && photo.trashedAt)).filter(Boolean);
    if (!existing.length) return;
    if (!await app.confirm("Permanently delete?", `This will permanently remove ${existing.length} ${existing.length === 1 ? "photo" : "photos"} from this device. This cannot be undone.`, "Delete forever")) return;
    try {
      for (const photo of existing) {
        await window.PixoraStorage.deletePhoto(photo.id);
        URL.revokeObjectURL(photo.url);
        app.state.photos.splice(app.state.photos.indexOf(photo), 1);
        app.state.albums.forEach((album) => {
          album.photoIds = (album.photoIds || []).filter((id) => id !== photo.id);
          if (album.coverPhotoId === photo.id) album.coverPhotoId = null;
        });
      }
      app.gallery.render();
      app.showToast(`${existing.length} ${existing.length === 1 ? "photo" : "photos"} permanently deleted.`);
    } catch (error) {
      app.gallery.render();
      app.showError(error, "Could not permanently delete photo.");
    }
  }

  async function clear() {
    const app = window.Pixora;
    const trashed = app.state.photos.filter((photo) => photo.trashedAt);
    if (!trashed.length) {
      app.showToast("Your Trash is already empty.");
      return;
    }
    if (!await app.confirm("Clear Trash?", `Permanently delete all ${trashed.length} photos in Trash? This cannot be undone.`, "Clear trash")) return;
    try {
      await window.PixoraStorage.clearTrash();
      trashed.forEach((photo) => {
        URL.revokeObjectURL(photo.url);
        app.state.photos.splice(app.state.photos.indexOf(photo), 1);
        app.state.albums.forEach((album) => {
          album.photoIds = (album.photoIds || []).filter((id) => id !== photo.id);
          if (album.coverPhotoId === photo.id) album.coverPhotoId = null;
        });
      });
      app.gallery.render();
      app.showToast("Trash has been cleared.");
    } catch (error) {
      app.showError(error, "Could not clear Trash.");
    }
  }

  window.PixoraTrash = Object.freeze({ move, restore, permanentlyDelete, clear });
})();
