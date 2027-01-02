(() => {
  "use strict";

  function getPhoto(id) {
    return window.Pixora.state.photos.find((photo) => photo.id === id);
  }

  function open(id, showDetails = false) {
    const photo = getPhoto(id);
    if (!photo || photo.trashedAt) return;
    const app = window.Pixora;
    app.state.activeCloudPhoto = null;
    app.state.activePhotoId = id;
    const image = document.getElementById("photo-dialog-image");
    image.src = photo.url;
    image.alt = photo.name;
    document.getElementById("photo-dialog-title").textContent = photo.name;
    document.getElementById("photo-details").hidden = !showDetails;
    document.getElementById("dialog-favorite").classList.toggle("is-favorite", Boolean(photo.favorite));
    updateDetails(photo);
    document.getElementById("photo-dialog").showModal();
  }

  function updateDetails(photo) {
    const app = window.Pixora;
    document.getElementById("detail-type").textContent = photo.type || photo.blob?.type || "Unknown";
    document.getElementById("detail-size").textContent = formatSize(photo.size || photo.blob?.size || 0);
    document.getElementById("detail-date").textContent = new Date(photo.importedAt).toLocaleString();
    document.getElementById("detail-dimensions").textContent = photo.width && photo.height ? `${photo.width} × ${photo.height}` : "Unavailable";
    document.getElementById("detail-favorite").textContent = photo.favorite ? "Yes" : "No";
    const names = (photo.albumIds || []).map((id) => app.state.albums.find((album) => album.id === id)?.name).filter(Boolean);
    document.getElementById("detail-albums").textContent = names.length ? names.join(", ") : "None";
  }

  function formatSize(bytes) {
    if (!bytes) return "0 bytes";
    const units = ["bytes", "KB", "MB", "GB"];
    const unit = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
    return `${(bytes / (1024 ** unit)).toFixed(unit ? 1 : 0)} ${units[unit]}`;
  }

  function download(id) {
    const app = window.Pixora;
    if (!id && app.state.activeCloudPhoto) {
      window.PixoraCloudGallery?.downloadPhoto?.(app.state.activeCloudPhoto.id);
      return;
    }
    const photo = getPhoto(id);
    if (!photo || photo.trashedAt) return;
    const anchor = document.createElement("a");
    anchor.href = photo.url;
    anchor.download = photo.name;
    anchor.hidden = true;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
  }

  async function share(id) {
    const app = window.Pixora;
    const photo = getPhoto(id);
    if (!photo || photo.trashedAt) return;
    try {
      if (navigator.share && window.File) {
        const file = new File([photo.blob], photo.name, { type: photo.type || photo.blob.type });
        if (!navigator.canShare || navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: photo.name });
          return;
        }
      }
      app.showToast("Photo sharing is not supported by this browser. You can download it instead.");
    } catch (error) {
      if (error.name !== "AbortError") app.showError(error, "Could not share this photo.");
    }
  }

  window.PixoraPhotoActions = Object.freeze({ open, download, share, formatSize, updateDetails });
})();
