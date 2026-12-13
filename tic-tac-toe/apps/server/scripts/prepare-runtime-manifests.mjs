// Used only inside the server Dockerfile's `prod-deps` stage, on a throwaway copy of the manifests.
//
// Why: in an npm workspace the root lockfile records a workspace package's devDependencies as
// ordinary (production) edges, so `npm ci --omit=dev` cannot drop them. This script removes every
// devDependency and the web workspace from the manifests; a subsequent `npm install` against the
// unchanged lockfile then keeps the locked versions and prunes everything the server does not
// need at runtime.
import { readFileSync, writeFileSync } from 'node:fs';

function rewrite(path, edit = () => undefined) {
  const manifest = JSON.parse(readFileSync(path, 'utf8'));
  delete manifest.devDependencies;
  delete manifest.scripts; // no lifecycle scripts in a production install
  edit(manifest);
  writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`);
}

rewrite('package.json', (root) => {
  root.workspaces = ['packages/shared', 'apps/server'];
});
rewrite('packages/shared/package.json');
rewrite('apps/server/package.json');
