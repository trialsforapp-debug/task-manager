// Minimal service worker: makes the app installable on phones.
// It does not cache anything, so every visit loads the latest version.
// Notifications will be added here in the next version.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
