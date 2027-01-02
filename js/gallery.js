(() => {
  "use strict";

  const icon = (name) => window.Pixora.icon(name);
  const escape = (value) => window.Pixora.escapeHtml(value);

  function cloudBadge(photo) {
    if (!photo.cloudStatus || photo.cloudStatus === "local") return "";
    const labels = {
      synced: "Backed up",
      pending: "Pending",
      uploading: "Uploading…",
      failed: "Sync failed"
    };
    const label = labels[photo.cloudStatus];
    if (!label) return "";
    return `<span class="photo-cloud-pill is-${escape(photo.cloudStatus)}" title="${escape(photo.cloudError || label)}">${label}</span>`;
  }

  function photoCard(photo, options = {}) {
    const app = window.Pixora;
    const selected = app.state.selected.has(photo.id);
    const inAlbum = options.albumId || app.state.activeAlbumId || app.state.albumFilter;
    const actions = options.trash
      ? `<button class="photo-tool" data-photo-action="restore" data-photo-id="${escape(photo.id)}" aria-label="Restore ${escape(photo.name)}">${icon("restore")}</button><button class="photo-tool" data-photo-action="permanent-delete" data-photo-id="${escape(photo.id)}" aria-label="Permanently delete ${escape(photo.name)}">${icon("trash")}</button>`
      : `<button class="photo-tool ${photo.favorite ? "is-favorite" : ""}" data-photo-action="favorite" data-photo-id="${escape(photo.id)}" aria-label="${photo.favorite ? "Remove from" : "Add to"} favorites" aria-pressed="${Boolean(photo.favorite)}">${icon("heart")}</button>
         <button class="photo-tool ${selected ? "is-selected" : ""}" data-photo-action="select" data-photo-id="${escape(photo.id)}" aria-label="${selected ? "Deselect" : "Select"} ${escape(photo.name)}" aria-pressed="${selected}">${icon("check")}</button>
         <button class="photo-tool" data-photo-action="download" data-photo-id="${escape(photo.id)}" aria-label="Download ${escape(photo.name)}">${icon("download")}</button>
         ${inAlbum ? `<button class="photo-tool" data-photo-action="remove-from-album" data-photo-id="${escape(photo.id)}" data-album-id="${escape(inAlbum)}" aria-label="Remove from album">${icon("close")}</button>` : `<button class="photo-tool" data-photo-action="trash" data-photo-id="${escape(photo.id)}" aria-label="Move to Trash">${icon("trash")}</button>`}`;
    return `<article class="photo-card ${selected ? "is-selected" : ""}" data-photo-card="${escape(photo.id)}" tabindex="0" aria-label="View ${escape(photo.name)}">
      <img src="${photo.url}" alt="${escape(photo.name)}" loading="lazy" decoding="async">
      ${options.trash ? "" : cloudBadge(photo)}
      <span class="photo-card-name">${escape(photo.name)}</span>
      <div class="photo-card-tools">${actions}</div>
    </article>`;
  }

  function scopedPhotos() {
    const app = window.Pixora;
    const uid = window.PixoraAuth?.getUser?.()?.uid || app.state.user?.uid || null;
    return app.state.photos.filter((photo) => !photo.uid || (uid && photo.uid === uid));
  }

  function renderPhotos() {
    const app = window.Pixora;
    const state = app.state;
    const userPhotos = scopedPhotos();
    const pagePhotos = userPhotos.filter((photo) => !photo.trashedAt);
    const filterState = { ...state, favoritesOnly: state.page === "favorites" || state.favoritesOnly };
    const visible = window.PixoraSearch.filterPhotos(pagePhotos, state.albums, filterState);
    const page = state.page;
    const recent = [...pagePhotos].sort((a, b) => b.importedAt - a.importedAt).slice(0, 4);
    const favorites = window.PixoraSearch.filterPhotos(pagePhotos, state.albums, { ...state, favoritesOnly: true });
    const trashed = userPhotos.filter((photo) => photo.trashedAt).sort((a, b) => b.trashedAt - a.trashedAt);
    const galleryPagePhotos = visible.slice(0, state.visibleLimit);
    const favoritePagePhotos = favorites.slice(0, state.visibleLimit);
    const trashPagePhotos = trashed.slice(0, state.visibleLimit);
    const currentCount = page === "favorites" ? favorites.length : page === "trash" ? trashed.length : visible.length;
    const currentVisibleCount = page === "favorites" ? favoritePagePhotos.length : page === "trash" ? trashPagePhotos.length : galleryPagePhotos.length;

    document.getElementById("recent-grid").innerHTML = recent.map((photo) => photoCard(photo)).join("");
    document.getElementById("recent-empty").hidden = pagePhotos.length > 0;
    document.getElementById("gallery-grid").innerHTML = galleryPagePhotos.map((photo) => photoCard(photo)).join("");
    document.getElementById("gallery-result-count").textContent = `${visible.length} ${visible.length === 1 ? "photo" : "photos"}`;
    document.getElementById("gallery-empty").hidden = visible.length > 0 || Boolean(state.query);
    document.getElementById("search-empty").hidden = !state.query || visible.length > 0;
    document.getElementById("gallery-empty-title").textContent = state.activeAlbumId ? "This album is waiting for photos" : "No photos just yet";
    document.getElementById("gallery-empty-copy").textContent = state.activeAlbumId ? "Add photos to this album from the gallery." : "Your gallery is ready when you are.";
    document.getElementById("clear-album-filter").hidden = !state.activeAlbumId;
    const loadMore = document.getElementById("load-more");
    loadMore.hidden = !["gallery", "favorites", "trash"].includes(page) || currentCount <= currentVisibleCount;
    const listLabel = page === "trash" ? "deleted " : page === "favorites" ? "favorite " : "";
    loadMore.textContent = `Load more ${listLabel}photos`;
    document.getElementById("favorites-grid").innerHTML = favoritePagePhotos.map((photo) => photoCard(photo)).join("");
    document.getElementById("favorites-empty").hidden = favorites.length > 0;
    document.getElementById("trash-grid").innerHTML = trashPagePhotos.map((photo) => photoCard(photo, { trash: true })).join("");
    document.getElementById("trash-empty").hidden = trashed.length > 0;
    document.getElementById("trash-nav-count").textContent = trashed.length;
    document.getElementById("gallery-nav-count").textContent = pagePhotos.length;

    const select = document.getElementById("filter-album");
    const previousAlbum = select.value;
    select.innerHTML = `<option value="">All albums</option>${state.albums.map((album) =>
      `<option value="${escape(album.id)}">${escape(album.name)}</option>`
    ).join("")}`;
    select.value = state.albums.some((album) => album.id === previousAlbum) ? previousAlbum : "";
    document.getElementById("selection-toolbar").hidden = state.selected.size === 0;
    document.getElementById("selection-count").textContent = `${state.selected.size} selected`;
    document.getElementById("clear-search").hidden = !state.query;
    app.updateStats();
    window.PixoraCloudGallery?.updateDashboard?.();

    if (page === "favorites" && !favorites.length) document.getElementById("favorites-empty").hidden = false;
  }

  function renderAlbums() {
    const app = window.Pixora;
    const photos = app.state.photos;
    const photosById = new Map(photos.map((photo) => [photo.id, photo]));
    const grid = document.getElementById("album-grid");
    grid.innerHTML = app.state.albums.map((album) => {
      const selectedCover = photosById.get(album.coverPhotoId);
      const coverPhoto = selectedCover && !selectedCover.trashedAt
        ? selectedCover
        : (album.photoIds || []).map((id) => photosById.get(id)).find((photo) => photo && !photo.trashedAt);
      const cover = coverPhoto
        ? `<img src="${coverPhoto.url}" alt="" loading="lazy" decoding="async">`
        : `<div class="album-cover-empty">${icon("album")}</div>`;
      const count = (album.photoIds || []).filter((id) => photosById.has(id) && !photosById.get(id).trashedAt).length;
      return `<article class="album-card" data-open-album="${escape(album.id)}">
        <div class="album-cover">${cover}</div><h3>${escape(album.name)}</h3>
        <p>${count} ${count === 1 ? "photo" : "photos"}</p>
        <div class="album-card-actions">
          <button class="photo-tool" data-album-action="rename" data-album-id="${escape(album.id)}" aria-label="Rename ${escape(album.name)}">${icon("edit")}</button>
          <button class="photo-tool" data-album-action="delete" data-album-id="${escape(album.id)}" aria-label="Delete ${escape(album.name)}">${icon("trash")}</button>
        </div>
      </article>`;
    }).join("");
    document.getElementById("albums-empty").hidden = app.state.albums.length > 0;
    const assignSelect = document.getElementById("assign-album");
    assignSelect.innerHTML = app.state.albums.map((album) =>
      `<option value="${escape(album.id)}">${escape(album.name)}</option>`
    ).join("");
  }

  function visibleIds() {
    if (window.Pixora.state.page === "trash") return [];
    return window.PixoraSearch.filterPhotos(
      window.Pixora.state.photos.filter((photo) => !photo.trashedAt),
      window.Pixora.state.albums,
      { ...window.Pixora.state, favoritesOnly: window.Pixora.state.page === "favorites" || window.Pixora.state.favoritesOnly }
    ).slice(0, window.Pixora.state.visibleLimit).map((photo) => photo.id);
  }

  window.PixoraGallery = Object.freeze({
    render: () => { renderPhotos(); renderAlbums(); },
    renderPhotos,
    renderAlbums,
    photoCard,
    visibleIds
  });
})();
