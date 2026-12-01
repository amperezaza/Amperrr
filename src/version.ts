declare const __APP_VERSION__: string;
declare const __BUILD_DATE__: string;

/** Game version (package.json) and build date, injected by Vite. Bump the version for every release. */
export const VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev';
export const BUILD_DATE = typeof __BUILD_DATE__ === 'string' ? __BUILD_DATE__ : '';
export const VERSION_LABEL = `v${VERSION}${BUILD_DATE ? ` • ${BUILD_DATE}` : ''}`;
