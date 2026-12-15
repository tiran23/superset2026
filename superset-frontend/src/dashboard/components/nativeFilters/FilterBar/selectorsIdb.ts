/**
 * Licensed to the Apache Software Foundation (ASF) under one
 * or more contributor license agreements.  See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership.  The ASF licenses this file
 * to you under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License.  You may obtain a copy of the License at
 *
 *   http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied.  See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */
const DB_NAME = 'superset_bi';
const DB_VERSION = 1;
const STORE_NAME = 'app_data';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = event => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbPromise = null;
      reject(request.error);
    };
  });
  return dbPromise;
}

// Чтение и запись в одной транзакции сохраняют параллельные изменения других дашбордов.
export async function updateInIDB<T>(
  key: string,
  fallback: T,
  update?: (value: T) => void,
): Promise<T> {
  const db = await openDB();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const request = store.get(key);
    let value = fallback;
    let migrated = false;
    request.onsuccess = () => {
      try {
        if (request.result !== undefined) {
          value = request.result;
        } else {
          // При первом сохранении читаем старый снимок внутри той же транзакции.
          try {
            const legacy = localStorage.getItem(key);
            if (legacy) {
              value = JSON.parse(legacy);
              migrated = true;
            }
          } catch {
            // Старое хранилище может быть недоступно или содержать повреждённый JSON.
          }
        }
        if (Array.isArray(fallback) && !Array.isArray(value)) value = fallback;
        if (update) update(value);
        if (update || migrated) store.put(value, key);
      } catch (error) {
        tx.abort();
        reject(error);
      }
    };
    tx.onabort = () =>
      reject(tx.error ?? new Error('IndexedDB transaction aborted'));
    tx.oncomplete = () => {
      resolve(value);
      if (migrated) localStorage.removeItem(key);
    };
  });
}

export async function getFromIDB<T>(key: string, fallback: T): Promise<T> {
  try {
    const db = await openDB();
    const result = await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });

    if (result !== undefined) return result;

    return localStorage.getItem(key)
      ? await updateInIDB(key, fallback)
      : fallback;
  } catch {
    return fallback;
  }
}
