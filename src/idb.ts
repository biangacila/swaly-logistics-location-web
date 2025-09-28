import type { StoredLocation } from './types';

export function saveLocation(db: IDBDatabase, loc: StoredLocation): Promise<void> {
    return new Promise((resolve, reject) => {
        const tx = db.transaction('locations', 'readwrite');
        const store = tx.objectStore('locations');
        const req = store.add(loc);

        req.onsuccess = () => resolve();
        req.onerror = e => {
            const error = (e.target as IDBRequest)?.error ?? new Error('Unknown IndexedDB error');
            reject(error);
        };
    });
}
