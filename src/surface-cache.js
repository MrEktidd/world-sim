import {POLITICS_VERSION} from './politics-model.js';

import {GOODS_VERSION} from './resource-model.js';
const GOODS='goods';
const DB = 'worldbuilder-atlas';
const SURFACES = 'surfaces';
const POLITICS = 'politics';
const RESOURCE_PAINT = 'resource-paint';
const KEY = 'terrain-v2';

function open() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 4);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(SURFACES)) db.createObjectStore(SURFACES);
      if (!db.objectStoreNames.contains(POLITICS)) db.createObjectStore(POLITICS);
      if (!db.objectStoreNames.contains(GOODS)) db.createObjectStore(GOODS);
      if (!db.objectStoreNames.contains(RESOURCE_PAINT)) db.createObjectStore(RESOURCE_PAINT);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(Error('World cache is blocked by another tab'));
  });
}

export async function readResourcePaint(worldKey) {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(RESOURCE_PAINT, 'readonly');
      const request = transaction.objectStore(RESOURCE_PAINT).get(worldKey);
      transaction.oncomplete = () => resolve(request.result ?? []);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

export async function writeResourcePaint(worldKey, strokes) {
  const db = await open();
  try {
    await new Promise((resolve, reject) => {
      const transaction = db.transaction(RESOURCE_PAINT, 'readwrite');
      transaction.objectStore(RESOURCE_PAINT).put(strokes, worldKey);
      transaction.oncomplete = resolve;
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

export async function readSurface() {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction([SURFACES, POLITICS, GOODS], 'readonly');
      const terrain = transaction.objectStore(SURFACES).get(KEY);
      const politics = transaction.objectStore(POLITICS).get(KEY);
      const goods = transaction.objectStore(GOODS).get(KEY);
      transaction.oncomplete = () => {
        const surface = terrain.result;
        if (!surface) return resolve(null);
        const model = politics.result;
        if (model?.version === POLITICS_VERSION) surface.politics = model;
        if(goods.result?.version===GOODS_VERSION)surface.goods=goods.result;
        resolve(surface);
      };
      transaction.onabort = () => reject(transaction.error || Error('Cache read aborted'));
    });
  } finally {
    db.close();
  }
}

export async function writeSurface(surface) {
  const db = await open();
  const {politics, goods, ...terrain} = surface;
  try {
    await new Promise((resolve, reject) => {
      const transaction = db.transaction([SURFACES, POLITICS, GOODS], 'readwrite');
      transaction.objectStore(SURFACES).put(terrain, KEY);
      const store = transaction.objectStore(POLITICS);
      if (politics) store.put(politics, KEY);
      else store.delete(KEY);
      const gs=transaction.objectStore(GOODS);if(goods)gs.put(goods,KEY);else gs.delete(KEY);
      transaction.oncomplete = resolve;
      transaction.onabort = () => reject(transaction.error || Error('Cache write aborted'));
    });
  } finally {
    db.close();
  }
}
