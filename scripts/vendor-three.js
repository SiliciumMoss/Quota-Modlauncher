// Copies the parts of three.js Quota uses into src/renderer/vendor/three, rewriting the
// bare 'three' import so the files load as plain ES modules (no bundler needed).
const fs = require('fs');
const path = require('path');
const src = path.join(__dirname, '..', 'node_modules', 'three');
const out = path.join(__dirname, '..', 'src', 'renderer', 'vendor', 'three');
fs.mkdirSync(out, { recursive: true });
for (const f of ['three.module.js', 'three.core.js']) fs.copyFileSync(path.join(src, 'build', f), path.join(out, f));
const addons = { 'GLTFLoader.js': 'examples/jsm/loaders/GLTFLoader.js', 'OrbitControls.js': 'examples/jsm/controls/OrbitControls.js', 'BufferGeometryUtils.js': 'examples/jsm/utils/BufferGeometryUtils.js', 'SkeletonUtils.js': 'examples/jsm/utils/SkeletonUtils.js' };
for (const [name, rel] of Object.entries(addons)) {
  let code = fs.readFileSync(path.join(src, rel), 'utf8');
  code = code.replace(/from\s+'three'/g, "from './three.module.js'").replace(/from\s+'\.\.\/utils\/(\w+)\.js'/g, "from './$1.js'");
  fs.writeFileSync(path.join(out, name), code);
}
fs.copyFileSync(path.join(src, 'LICENSE'), path.join(out, 'LICENSE'));
console.log('three.js vendored to', path.relative(process.cwd(), out));
