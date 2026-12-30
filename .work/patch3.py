s=open('build.mjs').read()
s=s.replace("import { toCreasedNormals }","import { toCreasedNormals, mergeVertices }")
s=s.replace("return toCreasedNormals(g, 0.55);","return mergeVertices(toCreasedNormals(g, 0.55), 1e-3);")
s=s.replace("bevelSegments: 4","bevelSegments: bevel > 0.6 ? 3 : 2")
s=s.replace("rings = rings.map(clean)","rings = rings.map(r => simplify(clean(r), 0.035))")
s=s.replace("function solid(","""function simplify(r, eps) {       // Douglas-Peucker sur anneau ferme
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

function solid(""",1)
s=s.replace("t += p.count / 3","t += (m.geometry.index?.count ?? p.count) / 3")
open('build.mjs','w').write(s)
v=open('viewer.js').read()
v=v.replace("  renderer.setAnimationLoop(now","  if (still) { controls.update(); renderer.render(scene, camera); document.title = 'pret'; return; }\n  renderer.setAnimationLoop(now")
open('viewer.js','w').write(v)
