(() => {
  "use strict";

  const normalize = (value) => String(value || "").normalize("NFKC").toLocaleLowerCase();

  function filterPhotos(photos, albums, state) {
    const query = normalize(state.query).trim();
    const chosenAlbum = state.activeAlbumId || state.albumFilter;
    const albumNames = new Map(albums.map((album) => [album.id, album.name]));
    return photos
      .filter((photo) => !photo.trashedAt)
      .filter((photo) => !state.favoritesOnly || photo.favorite)
      .filter((photo) => !chosenAlbum || (photo.albumIds || []).includes(chosenAlbum))
      .filter((photo) => {
        if (!query) return true;
        const names = (photo.albumIds || []).map((id) => albumNames.get(id) || "").join(" ");
        const searchable = [
          photo.name,
          photo.type,
          photo.size,
          photo.width,
          photo.height,
          photo.importedAt,
          names
        ].map(normalize).join(" ");
        return searchable.includes(query);
      })
      .sort((a, b) => {
        if (state.sort === "oldest") return a.importedAt - b.importedAt;
        if (state.sort === "name-asc") return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
        if (state.sort === "name-desc") return b.name.localeCompare(a.name, undefined, { sensitivity: "base" });
        return b.importedAt - a.importedAt;
      });
  }

  window.PixoraSearch = Object.freeze({ filterPhotos });
})();
