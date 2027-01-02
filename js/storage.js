(() => {
  "use strict";

  const DATABASE = "pixora-library";
  const VERSION = 5;
  let connection;

  function requestResult(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("IndexedDB request failed"));
    });
  }

  function transactionResult(transaction) {
    return new Promise((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error || new Error("IndexedDB transaction failed"));
      transaction.onabort = () => reject(transaction.error || new Error("IndexedDB transaction was aborted"));
    });
  }

  function open() {
    if (connection) return Promise.resolve(connection);
    if (!("indexedDB" in window)) return Promise.reject(new Error("This browser does not support offline photo storage."));
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DATABASE, VERSION);
      request.onupgradeneeded = (event) => {
        const db = request.result;
        const transaction = request.transaction;
        const photos = db.objectStoreNames.contains("photos")
          ? transaction.objectStore("photos")
          : db.createObjectStore("photos", { keyPath: "id" });
        const albums = db.objectStoreNames.contains("albums")
          ? transaction.objectStore("albums")
          : db.createObjectStore("albums", { keyPath: "id" });
        const state = db.objectStoreNames.contains("state")
          ? transaction.objectStore("state")
          : db.createObjectStore("state");
        if (!db.objectStoreNames.contains("syncQueue")) {
          db.createObjectStore("syncQueue", { keyPath: "id" });
        }

        if (!photos.indexNames.contains("trashedAt")) photos.createIndex("trashedAt", "trashedAt");
        if (!photos.indexNames.contains("name")) photos.createIndex("name", "name");
        if (!photos.indexNames.contains("addedAt")) photos.createIndex("addedAt", "addedAt");
        if (event.oldVersion < 3 && db.objectStoreNames.contains("state")) {
          const legacyAlbums = state.get("albums");
          legacyAlbums.onsuccess = () => {
            for (const album of legacyAlbums.result || []) {
              const normalized = { ...album, photoIds: Array.isArray(album.photoIds) ? album.photoIds : [] };
              albums.put(normalized);
            }
          };
        }
      };
      request.onsuccess = () => {
        connection = request.result;
        connection.onversionchange = () => {
          connection.close();
          connection = null;
        };
        resolve(connection);
      };
      request.onerror = () => reject(request.error || new Error("Could not open the PIXORA library."));
      request.onblocked = () => reject(new Error("Close other PIXORA tabs before upgrading photo storage."));
    });
  }

  async function getAll(storeName) {
    const db = await open();
    const transaction = db.transaction(storeName, "readonly");
    const result = await requestResult(transaction.objectStore(storeName).getAll());
    await transactionResult(transaction);
    return result;
  }

  async function put(storeName, value) {
    const db = await open();
    const transaction = db.transaction(storeName, "readwrite");
    transaction.objectStore(storeName).put(value);
    await transactionResult(transaction);
  }

  async function updatePhoto(id, update) {
    const db = await open();
    const transaction = db.transaction("photos", "readwrite");
    const store = transaction.objectStore("photos");
    const current = await requestResult(store.get(id));
    if (!current) {
      transaction.abort();
      throw new Error("This photo is no longer in the library.");
    }
    store.put({ ...current, ...update });
    await transactionResult(transaction);
  }

  async function updatePhotos(ids, update) {
    const db = await open();
    const transaction = db.transaction("photos", "readwrite");
    const store = transaction.objectStore("photos");
    const records = await Promise.all(ids.map((id) => requestResult(store.get(id))));
    records.filter(Boolean).forEach((photo) => store.put({ ...photo, ...update }));
    await transactionResult(transaction);
  }

  async function assignPhotos(albumId, photoIds, remove = false) {
    const db = await open();
    const transaction = db.transaction(["albums", "photos"], "readwrite");
    const albumStore = transaction.objectStore("albums");
    const photoStore = transaction.objectStore("photos");
    const album = await requestResult(albumStore.get(albumId));
    if (!album) {
      transaction.abort();
      throw new Error("That album no longer exists.");
    }
    const photoRecords = await Promise.all(photoIds.map((id) => requestResult(photoStore.get(id))));
    const validPhotos = photoRecords.filter(Boolean);
    const members = new Set(album.photoIds || []);
    validPhotos.forEach((photo) => {
      const photoAlbums = new Set(photo.albumIds || []);
      if (remove) {
        members.delete(photo.id);
        photoAlbums.delete(albumId);
      } else {
        members.add(photo.id);
        photoAlbums.add(albumId);
      }
      photoStore.put({ ...photo, albumIds: [...photoAlbums] });
    });
    album.photoIds = [...members];
    albumStore.put(album);
    await transactionResult(transaction);
  }

  async function deleteAlbum(id) {
    const db = await open();
    const transaction = db.transaction(["albums", "photos"], "readwrite");
    transaction.objectStore("albums").delete(id);
    const photoStore = transaction.objectStore("photos");
    const request = photoStore.getAll();
    request.onsuccess = () => {
      request.result.forEach((photo) => {
        if ((photo.albumIds || []).includes(id)) {
          photoStore.put({ ...photo, albumIds: photo.albumIds.filter((albumId) => albumId !== id) });
        }
      });
    };
    await transactionResult(transaction);
  }

  async function deletePhoto(id) {
    const db = await open();
    const transaction = db.transaction(["photos", "albums"], "readwrite");
    transaction.objectStore("photos").delete(id);
    const albumStore = transaction.objectStore("albums");
    const request = albumStore.getAll();
    request.onsuccess = () => request.result.forEach((album) => {
      const photoIds = (album.photoIds || []).filter((photoId) => photoId !== id);
      if (photoIds.length !== (album.photoIds || []).length || album.coverPhotoId === id) {
        albumStore.put({ ...album, photoIds, coverPhotoId: album.coverPhotoId === id ? null : album.coverPhotoId });
      }
    });
    await transactionResult(transaction);
  }

  async function clearTrash() {
    const db = await open();
    const transaction = db.transaction(["photos", "albums"], "readwrite");
    const photoStore = transaction.objectStore("photos");
    const albumStore = transaction.objectStore("albums");
    const photoRequest = photoStore.getAll();
    const albumRequest = albumStore.getAll();
    await Promise.all([requestResult(photoRequest), requestResult(albumRequest)]);
    const trashedIds = new Set(photoRequest.result.filter((photo) => photo.trashedAt).map((photo) => photo.id));
    photoRequest.result.forEach((photo) => {
      if (trashedIds.has(photo.id)) photoStore.delete(photo.id);
    });
    albumRequest.result.forEach((album) => {
      const remaining = (album.photoIds || []).filter((id) => !trashedIds.has(id));
      const coverPhotoId = trashedIds.has(album.coverPhotoId) ? null : album.coverPhotoId;
      if (remaining.length !== (album.photoIds || []).length || coverPhotoId !== album.coverPhotoId) {
        albumStore.put({ ...album, photoIds: remaining, coverPhotoId });
      }
    });
    await transactionResult(transaction);
    return [...trashedIds];
  }

  async function getState(key) {
    const db = await open();
    const transaction = db.transaction("state", "readonly");
    const result = await requestResult(transaction.objectStore("state").get(key));
    await transactionResult(transaction);
    return result;
  }

  async function setState(key, value) {
    const db = await open();
    const transaction = db.transaction("state", "readwrite");
    transaction.objectStore("state").put(value, key);
    await transactionResult(transaction);
  }

  async function deleteSyncItem(id) {
    const db = await open();
    const transaction = db.transaction("syncQueue", "readwrite");
    transaction.objectStore("syncQueue").delete(id);
    await transactionResult(transaction);
  }

  async function clearSyncQueue() {
    const db = await open();
    const transaction = db.transaction("syncQueue", "readwrite");
    transaction.objectStore("syncQueue").clear();
    await transactionResult(transaction);
  }

  async function clearLibrary() {
    const db = await open();
    const transaction = db.transaction(["photos", "albums", "state", "syncQueue"], "readwrite");
    transaction.objectStore("photos").clear();
    transaction.objectStore("albums").clear();
    transaction.objectStore("state").clear();
    transaction.objectStore("syncQueue").clear();
    await transactionResult(transaction);
  }

  window.PixoraStorage = Object.freeze({
    open,
    getPhotos: () => getAll("photos"),
    getAlbums: () => getAll("albums"),
    savePhoto: (photo) => put("photos", photo),
    saveAlbum: (album) => put("albums", album),
    updatePhoto,
    updatePhotos,
    assignPhotos,
    deleteAlbum,
    deletePhoto,
    clearTrash,
    clearLibrary,
    getState,
    setState,
    getSyncQueue: () => getAll("syncQueue"),
    putSyncItem: (item) => put("syncQueue", item),
    deleteSyncItem,
    clearSyncQueue
  });
})();
