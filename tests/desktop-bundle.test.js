import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import bundle from '../desktop/bundle.cjs';

test('desktop bundle serves only scoped game files, including versioned and encoded asset URLs', () => {
 const root=path.resolve('bundle-fixture');
 assert.equal(bundle.bundlePath(root,'worldsim://game/'),path.join(root,'index.html'));
 assert.equal(bundle.bundlePath(root,'worldsim://game/src/main.js?v=0.3.54'),path.join(root,'src','main.js'));
 assert.equal(bundle.bundlePath(root,'worldsim://game/assets/icons/item%20name.png'),path.join(root,'assets','icons','item name.png'));
 for(const url of ['https://game/', 'worldsim://other/', 'worldsim://game:55/', 'worldsim://game/desktop/main.cjs',
  'worldsim://game/package.json','worldsim://game/src/%2e%2e%2fdesktop/main.cjs',
  'worldsim://game/src/%5C..%5Cdesktop%5Cmain.cjs', 'worldsim://game/assets/%00.png',
  'worldsim://game/assets/x:secret', 'worldsim://game/assets/%xx'])assert.equal(bundle.bundlePath(root,url),null,url);
});
