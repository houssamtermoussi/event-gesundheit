import fs from 'node:fs';
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { toCreasedNormals, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { build } from 'esbuild';

// GLTFExporter attend FileReader, absent de Node
globalThis.FileReader = class {
  readAsArrayBuffer(b) { b.arrayBuffer().then(r => { this.result = r; this.onloadend?.(); }); }
};

const OUT = '../logos-3d';
const data = JSON.parse(fs.readFileSync('shapes.json'));
const phys = (name, hex, o) => Object.assign(new THREE.MeshPhysicalMaterial({ color: hex, ...o }), { name });
const M = {
  red: phys('Rouge', 0xcc0410, { roughness: 0.32, metalness: 0.05, clearcoat: 0.7, clearcoatRoughness: 0.15 }),
  black: phys('Noir', 0x0b0b0d, { roughness: 0.28, metalness: 0.1, clearcoat: 0.8, clearcoatRoughness: 0.12 }),
  steel: phys('Acier', 0x9aa0a8, { roughness: 0.25, metalness: 1 }),
  sub: phys('Rouge fonce', 0xa01a20, { roughness: 0.4, metalness: 0.05 }),
};

const area = r => r.reduce((s, [x, y], i) => { const [u, v] = r[(i + 1) % r.length]; return s + x * v - u * y; }, 0) / 2;
const inside = ([x, y], r) => {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [a, b] = r[i], [d, e] = r[j];
    if ((b > y) !== (e > y) && x < (d - a) * (y - b) / (e - b) + a) c = !c;
  }
  return c;
};

function clean(r) {               // retire les points quasi confondus (casseraient le biseau)
  const out = [];
  for (const p of r) if (!out.length || Math.hypot(p[0] - out.at(-1)[0], p[1] - out.at(-1)[1]) > 0.12) out.push(p);
  while (out.length > 3 && Math.hypot(out[0][0] - out.at(-1)[0], out[0][1] - out.at(-1)[1]) <= 0.12) out.pop();
  return out;
}

function simplify(r, eps) {       // Douglas-Peucker sur anneau ferme
  const rdp = p => {
    if (p.length < 3) return p;
    const [a, b] = [p[0], p.at(-1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9;
    let k = 0, m = 0;
    p.forEach((q, i) => { const d = Math.abs((b[0] - a[0]) * (a[1] - q[1]) - (a[0] - q[0]) * (b[1] - a[1])) / L; if (d > m) { m = d; k = i; } });
    return m > eps ? [...rdp(p.slice(0, k + 1)).slice(0, -1), ...rdp(p.slice(k))] : [a, b];
  };
  const h = r.length >> 1;
  return [...rdp(r.slice(0, h + 1)).slice(0, -1), ...rdp([...r.slice(h), r[0]]).slice(0, -1)];
}

function solid(rings, [w, h], depth, bevel) {
  rings = rings.map(r => simplify(clean(r), 0.035)).sort((a, b) => Math.abs(area(b)) - Math.abs(area(a)));
  const v = r => r.map(([x, y]) => new THREE.Vector2(x - w / 2, h / 2 - y));
  const outers = [];
  for (const r of rings) {
    const host = outers.find(o => inside(r[0], o.ring));
    if (host) host.shape.holes.push(new THREE.Path(v(r)));
    else outers.push({ ring: r, shape: new THREE.Shape(v(r)) });
  }
  let g = new THREE.ExtrudeGeometry(outers.map(o => o.shape), {
    depth: depth - 2 * bevel, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel,
    bevelOffset: -bevel, bevelSegments: bevel > 0.6 ? 3 : 2, steps: 1,
  });
  g.translate(0, 0, bevel - depth / 2);
  g.deleteAttribute('uv');
  return mergeVertices(toCreasedNormals(g, 0.55), 1e-3);
}

function model(name, size, parts, width) {
  const root = new THREE.Group(); root.name = name;
  for (const [n, rings, mat, depth, bevel] of parts) {
    const m = new THREE.Mesh(solid(rings, size, depth, bevel), mat); m.name = n; root.add(m);
  }
  const box = new THREE.Box3().setFromObject(root), c = box.getCenter(new THREE.Vector3());
  const k = width / (box.max.x - box.min.x);
  root.children.forEach(m => { m.geometry.translate(-c.x, -c.y, 0); m.geometry.scale(k, k, k); });
  return root;
}

const cx = r => { const xs = r.map(p => p[0]); return (Math.min(...xs) + Math.max(...xs)) / 2; };
const { eg, ent } = data;
const isBlack = r => cx(r) > 243 && cx(r) < 450;     // « VENT » et le grand G
const models = {
  'logo-eg': model('Logo EG', eg.size, [
    ['E', eg.E, M.red, 18, 0.9], ['G', eg.G, M.black, 18, 0.9], ['Lame', eg.blade, M.steel, 9, 0.3]], 2),
  'logo-event-gesundheit': model('Event Gesundheit', ent.size, [
    ['E', ent.E, M.red, 14, 0.7], ['G', ent.G, M.black, 14, 0.7], ['Lame', ent.blade, M.steel, 7, 0.25],
    ['Texte noir', ent.text.filter(isBlack), M.black, 10, 0.55],
    ['Texte rouge', ent.text.filter(r => !isBlack(r)), M.red, 10, 0.55],
    ['Filet', ent.bar, M.sub, 4, 0.4], ['Laboratoire Dermatologique', ent.sub, M.sub, 4, 0.25]], 4),
};

for (const [file, root] of Object.entries(models)) {
  const buf = await new GLTFExporter().parseAsync(root, { binary: true });
  fs.writeFileSync(`${OUT}/${file}.glb`, Buffer.from(buf));
  let t = 0, bad = 0;
  root.traverse(m => { if (m.isMesh) { const p = m.geometry.attributes.position; t += (m.geometry.index?.count ?? p.count) / 3; for (const x of p.array) if (!Number.isFinite(x)) bad++; } });
  console.log(file, `${t} triangles`, `${(buf.byteLength / 1024).toFixed(0)} Ko`, `NaN: ${bad}`);
}

const js = await build({ entryPoints: ['viewer.js'], bundle: true, minify: true, format: 'iife', write: false,
  loader: { '.glb': 'binary' }, legalComments: 'none' });
const html = fs.readFileSync('viewer.html', 'utf8')
  .replace('/*BUNDLE*/', () => js.outputFiles[0].text.replaceAll('</script', '<\\/script'));
fs.writeFileSync(`${OUT}/index.html`, html);
console.log('index.html', (html.length / 1024).toFixed(0), 'Ko');
