/*
 * The reference notes as the device holds them, for the browser suites: read from their database
 * (src/core/refstore.js) through a connection of the suite's own, once every save the page has
 * made has landed. Reading them back through the page's own store would believe whatever it says.
 */
'use strict';

/* → the list, or null where there is none. */
async function storedRefs(page) {
  return page.evaluate(async () => {
    await RefStore.ready();
    await RefStore.flush();
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(RefStore.DB_NAME);
      req.onerror = () => reject(new Error('the notes\' database did not open'));
      req.onsuccess = () => {
        const d = req.result;
        const get = d.transaction(RefStore.STORE, 'readonly').objectStore(RefStore.STORE).get('notes');
        get.onsuccess = () => { d.close(); resolve(get.result || null); };
        get.onerror = () => { d.close(); reject(new Error('the notes could not be read')); };
      };
    });
  });
}

module.exports = { storedRefs };
