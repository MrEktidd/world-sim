const path = require('node:path');

const SCHEME = 'worldsim';
const HOST = 'game';
const GAME_URL = SCHEME + '://' + HOST + '/';
const topLevel = new Set(['index.html', 'offline-files.js', 'offline-worker.js']);

// Only serve the game. Never expose the rest of the package, user data, or arbitrary paths.
function bundlePath(root, rawURL) {
  try {
    const url = new URL(rawURL);
    if (url.protocol !== SCHEME + ':' || url.host !== HOST || url.username || url.password) return null;
    const name = decodeURIComponent(url.pathname.slice(1)) || 'index.html';
    const segments = name.split('/');
    if (segments.some(part => !part || part.startsWith('.') || /[\\:\x00-\x1f<>|?*"]/u.test(part))) return null;
    if (segments.length === 1 ? !topLevel.has(name) : !['assets', 'src'].includes(segments[0])) return null;
    const target = path.resolve(root, ...segments), relative = path.relative(root, target);
    if (!relative || path.isAbsolute(relative) || relative === '..' || relative.startsWith('..' + path.sep)) return null;
    return target;
  } catch {
    return null;
  }
}

module.exports = { SCHEME, GAME_URL, bundlePath };
