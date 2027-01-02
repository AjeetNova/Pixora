(() => {
  "use strict";

  async function toggle(id) {
    const app = window.Pixora;
    const photo = app.state.photos.find((entry) => entry.id === id && !entry.trashedAt);
    if (!photo) return;
    const previous = photo.favorite;
    photo.favorite = !previous;
    app.gallery.renderPhotos();
    try {
      await window.PixoraStorage.updatePhoto(id, { favorite: photo.favorite });
      window.PixoraSync?.enqueueMetadataUpdate?.(photo);
      if (app.state.activePhotoId === id) {
        document.getElementById("dialog-favorite").classList.toggle("is-favorite", photo.favorite);
        window.PixoraPhotoActions.updateDetails(photo);
      }
    } catch (error) {
      photo.favorite = previous;
      app.gallery.renderPhotos();
      app.showError(error, "Could not update favorite.");
    }
  }

  async function setMany(ids, value) {
    const app = window.Pixora;
    const photos = ids.map((id) => app.state.photos.find((photo) => photo.id === id)).filter((photo) => photo && !photo.trashedAt);
    const previous = photos.map((photo) => photo.favorite);
    photos.forEach((photo) => { photo.favorite = value; });
    app.gallery.renderPhotos();
    try {
      await window.PixoraStorage.updatePhotos(photos.map((photo) => photo.id), { favorite: value });
      photos.forEach((photo) => window.PixoraSync?.enqueueMetadataUpdate?.(photo));
    } catch (error) {
      photos.forEach((photo, index) => { photo.favorite = previous[index]; });
      app.gallery.renderPhotos();
      app.showError(error, "Could not update favorites.");
    }
  }

  window.PixoraFavorites = Object.freeze({ toggle, setMany });
})();
