(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const f1 = (n) => n.toFixed(1);

  // Hasard reproductible : le dessin est identique à chaque visite.
  const random = (seed) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  /* ---------- Dessin des tissus ---------- */

  // Polygone aux angles arrondis, comme une membrane.
  const roundPoly = (pts) => {
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    let m = mid(pts[pts.length - 1], pts[0]);
    let d = `M${f1(m[0])} ${f1(m[1])}`;
    pts.forEach((p, i) => {
      m = mid(p, pts[(i + 1) % pts.length]);
      d += `Q${f1(p[0])} ${f1(p[1])} ${f1(m[0])} ${f1(m[1])}`;
    });
    return d + "Z";
  };

  // Mosaïque de cellules : plates en surface, rondes en profondeur.
  const tissue = (W, H, s, warp) => {
    const jitter = (x, y) => {
      const r = random(Math.round(x) * 7919 + Math.round(y) * 104729);
      return [x + (r() - 0.5) * s * 0.62, y + (r() - 0.5) * s * 0.62];
    };
    const bend = ([x, y]) => [x, y <= 0 ? y : H * Math.pow(y / H, warp)];
    const rnd = random(19);
    const tones = ["", "", ""];
    let nuclei = "";
    const dx = Math.sqrt(3) * s;
    for (let row = 0, y = 0; y < H + s; row++, y += 1.5 * s) {
      for (let x = row % 2 ? dx / 2 : 0; x < W + dx; x += dx) {
        const pts = [];
        for (let k = 0; k < 6; k++) {
          const a = ((60 * k - 30) * Math.PI) / 180;
          pts.push(bend(jitter(x + s * Math.cos(a), y + s * Math.sin(a))));
        }
        const cx = pts.reduce((t, p) => t + p[0], 0) / 6;
        const cy = pts.reduce((t, p) => t + p[1], 0) / 6;
        const inner = pts.map((p) => [cx + (p[0] - cx) * 0.98, cy + (p[1] - cy) * 0.96]);
        tones[Math.floor(rnd() * 3)] += roundPoly(inner);
        const depth = cy / H;
        if (depth > 0.16) {
          const r = s * (0.13 + 0.12 * depth);
          nuclei += `<ellipse cx="${f1(cx + (rnd() - 0.5) * 8)}" cy="${f1(cy)}" rx="${f1(r * 1.15)}" ry="${f1(r * (0.45 + 0.5 * depth))}" opacity="${(0.25 + depth * 0.6).toFixed(2)}"/>`;
        }
      }
    }
    return { tones, nuclei };
  };

  const loneCell = (cx, cy, r, rnd, squash = 0.72) => {
    const pts = [];
    const turn = rnd() * 1.2;
    for (let k = 0; k < 7; k++) {
      const a = turn + (k / 7) * Math.PI * 2;
      const q = r * (0.9 + rnd() * 0.32);
      pts.push([cx + Math.cos(a) * q, cy + Math.sin(a) * q * squash]);
    }
    return roundPoly(pts);
  };

  const cellGradient = (id, a, b, c) =>
    `<radialGradient id="${id}" cx=".38" cy=".3" r=".8"><stop offset="0" stop-color="${a}"/><stop offset=".6" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></radialGradient>`;

  // Épiderme
  {
    const t = tissue(1600, 1000, 50, 1.5);
    $("epi-back").innerHTML =
      `<path d="${t.tones[0]}" fill="#fbdcd6"/><path d="${t.tones[1]}" fill="#f8d2cb"/><path d="${t.tones[2]}" fill="#fce3de"/><g fill="#e58f8b">${t.nuclei}</g>`;

    const r = random(7);
    const drift = [
      [1180, 250, 92], [1400, 420, 128], [1060, 520, 58], [1290, 660, 84],
      [1490, 760, 70], [1120, 820, 104], [760, 210, 54], [420, 260, 74],
      [150, 330, 48], [930, 340, 36], [1360, 180, 44], [600, 330, 30],
    ];
    $("epi-mid").innerHTML =
      `<defs>${cellGradient("cg", "#fff6f3", "#f7c4bb", "#e88f8a")}${cellGradient("cn", "#e8545c", "#c8101f", "#8d0713")}</defs>` +
      drift.map(([x, y, s]) =>
        `<path d="${loneCell(x, y, s, r)}" fill="url(#cg)" opacity=".94"/><ellipse cx="${x + s * 0.08}" cy="${y + s * 0.04}" rx="${f1(s * 0.27)}" ry="${f1(s * 0.21)}" fill="url(#cn)"/>`
      ).join("");

    $("epi-front").innerHTML =
      `<defs>${cellGradient("cf", "#fbd3cb", "#ee9c95", "#d4646a")}</defs>` +
      [[1560, 170, 210], [1500, 980, 260], [40, 130, 150]]
        .map(([x, y, s]) => `<path d="${loneCell(x, y, s, r)}" fill="url(#cf)" opacity=".8"/>`).join("");
  }

  // Jonction dermo-épidermique : les papilles
  {
    const wave = (base, amp, phase) => {
      const pts = [];
      const r = random(31 + phase);
      const n = 11;
      for (let i = 0; i <= n * 2; i++) {
        const up = i % 2 === phase % 2;
        pts.push([(i / (n * 2)) * 1700 - 50, base + (up ? -amp : amp) * (0.65 + r() * 0.5)]);
      }
      let d = `M${f1(pts[0][0])} ${f1(pts[0][1])}`;
      for (let i = 1; i < pts.length; i++) {
        const [x0, y0] = pts[i - 1];
        const [x1, y1] = pts[i];
        const h = (x1 - x0) * 0.55;
        d += `C${f1(x0 + h)} ${f1(y0)} ${f1(x1 - h)} ${f1(y1)} ${f1(x1)} ${f1(y1)}`;
      }
      return d + "L1660 230L-60 230Z";
    };
    $("junction").innerHTML =
      `<path d="${wave(92, 46, 1)}" fill="#e4747a"/><path d="${wave(140, 48, 0)}" fill="#c4000e"/>`;
  }

  // Fibres de collagène et d'élastine
  const fibres = (seed, bundles, strands, width, colours, opacity) => {
    const r = random(seed);
    let out = "";
    for (let b = 0; b < bundles; b++) {
      const y = ((b + 0.2 + r() * 0.6) / bundles) * 1600;
      const slope = (r() - 0.5) * 420;
      const amp = 34 + r() * 74;
      const freq = 2 + r() * 2.2;
      const ph = r() * 6.28;
      for (let s = 0; s < strands; s++) {
        const off = (s - strands / 2) * width * 1.25;
        const lag = s * 0.09;
        let d = "";
        for (let i = 0; i <= 16; i++) {
          const x = -60 + i * 108;
          const u = i / 16;
          const yy = y + off * (0.75 + 0.45 * Math.sin(u * 5 + ph)) + slope * (u - 0.5) + amp * Math.sin(u * freq * 6.28 + ph + lag);
          d += `${i ? "L" : "M"}${f1(x)} ${f1(yy)}`;
        }
        // Lissage des segments en courbes
        const p = d.slice(1).split("L").map((q) => q.split(" ").map(Number));
        let c = `M${p[0][0]} ${p[0][1]}`;
        for (let i = 1; i < p.length - 1; i++) {
          c += `Q${p[i][0]} ${p[i][1]} ${f1((p[i][0] + p[i + 1][0]) / 2)} ${f1((p[i][1] + p[i + 1][1]) / 2)}`;
        }
        out += `<path d="${c}" stroke="${colours[Math.floor(r() * colours.length)]}" stroke-width="${f1(width * (0.4 + r() * 0.7))}" opacity="${opacity}"/>`;
      }
    }
    return `<g fill="none" stroke-linecap="round">${out}</g>`;
  };
  $("der-back").innerHTML = fibres(3, 9, 7, 9, ["#a3000c", "#8f020d", "#b2101b"], 0.75);
  $("der-mid").innerHTML = fibres(11, 6, 5, 6, ["#e2444c", "#d8232f", "#f07d7d"], 0.62);
  $("der-front").innerHTML = fibres(23, 2, 4, 30, ["#8a0410", "#a80a16"], 0.6);

  // Lobules de l'hypoderme
  const lobules = (seed, count, min, max, fill, keep) => {
    const r = random(seed);
    const placed = [];
    for (let tries = 0; placed.length < count && tries < count * 60; tries++) {
      const s = min + r() * (max - min);
      const x = r() * 1700 - 50;
      const y = r() * 1700 - 50;
      if (keep && !keep(x, y)) continue;
      if (placed.every(([a, b, c]) => Math.hypot(a - x, b - y) > (c + s) * 0.94)) placed.push([x, y, s]);
    }
    return placed.map(([x, y, s]) => `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(s)}" fill="url(#${fill})"/>`).join("");
  };
  const lobGradient = (id, a, b, c) =>
    `<defs><radialGradient id="${id}" cx=".5" cy=".86" r=".95"><stop offset="0" stop-color="${a}"/><stop offset=".45" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></radialGradient></defs>`;
  const sides = (x) => x < 380 || x > 1220;
  $("hyp-back").innerHTML = lobGradient("l1", "#5a1716", "#370a10", "#22060b") + lobules(5, 150, 40, 105, "l1");
  $("hyp-mid").innerHTML = lobGradient("l2", "#e79a4c", "#8e2b1c", "#3f0a11") + lobules(8, 26, 46, 130, "l2", sides);
  $("hyp-front").innerHTML = lobGradient("l3", "#b45a2a", "#5a1514", "#2b070c") + lobules(14, 5, 150, 230, "l3", (x) => x < 120 || x > 1480);

  {
    const r = random(41);
    let c = "";
    for (let x = -40; x < 1660; x += 74 + r() * 40) {
      const s = 58 + r() * 52;
      c += `<circle cx="${f1(x)}" cy="${f1(222 - s * 0.35)}" r="${f1(s)}"/>`;
    }
    $("junction-hypo").innerHTML = `<g fill="#3a0610">${c}</g>`;
  }

  /* ---------- Gâteau en coupe de peau ---------- */
  {
    const r = random(19);
    const L = 90, R = 910, TOP = 170, BOT = 420;
    const edge = (y, amp, n) => {
      let d = `M${L} ${y}`;
      const w = (R - L) / n;
      for (let i = 0; i < n; i++) {
        const x = L + i * w;
        const a = amp * (0.7 + r() * 0.6);
        d += `C${f1(x + w * 0.25)} ${y} ${f1(x + w * 0.25)} ${f1(y + a)} ${f1(x + w * 0.5)} ${f1(y + a)}S${f1(x + w * 0.75)} ${y} ${f1(x + w)} ${y}`;
      }
      return d;
    };

    let strands = "";
    for (let i = 0; i < 15; i++) {
      const y = 248 + r() * 92;
      const a = 5 + r() * 9;
      let d = `M${L} ${f1(y)}`;
      for (let x = L; x < R; x += 82) d += `q20.5 ${f1(-a)} 41 0t41 0`;
      strands += `<path d="${d}" stroke="${["#ee5a60", "#9c0510", "#f08a88"][i % 3]}" stroke-width="${f1(1 + r() * 2.4)}" opacity=".6"/>`;
    }

    let fat = "";
    for (let row = 0; row < 3; row++) {
      for (let x = L + (row % 2) * 17; x < R + 20; x += 34) {
        fat += `<circle cx="${f1(x + r() * 8)}" cy="${f1(362 + row * 26 + r() * 6)}" r="${f1(14 + r() * 5)}"/>`;
      }
    }

    let roots = "", candles = "";
    for (let i = 0; i < 19; i++) {
      const x = 140 + i * 40;
      const h = 82 + r() * 26;
      const y = TOP - h;
      const deep = 268 + r() * 44;
      const delay = (i * 0.05 + r() * 0.03).toFixed(2);
      // La bougie est plantée comme un poil dans son follicule.
      roots += `<path d="M${x - 6} ${TOP}L${x - 6} ${f1(deep - 16)}q-5 12 6 16q11 -4 6 -16L${x + 6} ${TOP}Z" fill="#fff" opacity=".3"/><path d="M${x} ${TOP}V${f1(deep - 6)}" stroke="#fff" stroke-width="2.4" opacity=".7"/>`;
      let stripes = "";
      for (let k = y - 6; k < TOP; k += 15) stripes += `M${x - 6} ${f1(k + 10)}l12 -11v5.5l-12 11Z`;
      candles +=
        `<clipPath id="k${i}"><rect x="${x - 4.5}" y="${f1(y)}" width="9" height="${f1(h + 3)}" rx="2"/></clipPath>` +
        `<g clip-path="url(#k${i})"><rect x="${x - 5}" y="${f1(y)}" width="10" height="${f1(h + 3)}" fill="#fff3ef"/><path d="${stripes}" fill="#d2000f"/><rect x="${x + 1.5}" y="${f1(y)}" width="4" height="${f1(h + 3)}" fill="#5a0008" opacity=".16"/></g>` +
        `<path d="M${x} ${f1(y)}v-7" stroke="#6b5552" stroke-width="1.6" stroke-linecap="round"/>` +
        `<g transform="translate(${x} ${f1(y - 4)})" style="--d:${delay}s">` +
        `<path class="smoke" d="M0 -4c-7 -9 6 -14 0 -24s5 -13 1 -22" fill="none" stroke="#a39a9c" stroke-width="2" stroke-linecap="round"/>` +
        `<g class="flame" style="animation-delay:-${(r() * 2).toFixed(2)}s"><circle cy="-14" r="26" fill="url(#halo)"/><path d="M0 0C-9 -4 -8.5 -16 0 -31C8.5 -16 9 -4 0 0Z" fill="url(#fl)"/><path d="M0 -1.5C-4 -4 -3.6 -10 0 -17C3.6 -10 4 -4 0 -1.5Z" fill="#fffbe9"/></g></g>`;
    }

    $("cake").innerHTML =
      `<defs>
        <clipPath id="body"><path d="M${L} ${TOP + 16}q0 -16 16 -16H${R - 16}q16 0 16 16V${BOT - 6}q0 6 -6 6H${L + 6}q-6 0 -6 -6Z"/></clipPath>
        <linearGradient id="fl" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#ff7a1f"/><stop offset=".45" stop-color="#ffc04d"/><stop offset="1" stop-color="#fff0b8"/></linearGradient>
        <radialGradient id="halo"><stop offset="0" stop-color="#ffb347" stop-opacity=".55"/><stop offset="1" stop-color="#ffb347" stop-opacity="0"/></radialGradient>
        <radialGradient id="fat" cx=".4" cy=".3" r=".8"><stop offset="0" stop-color="#ffdf9c"/><stop offset=".6" stop-color="#f0a94a"/><stop offset="1" stop-color="#c26a22"/></radialGradient>
        <linearGradient id="plate" x1="0" x2="1"><stop offset="0" stop-color="#8f888b"/><stop offset=".3" stop-color="#f1eeef"/><stop offset=".7" stop-color="#c9c4c6"/><stop offset="1" stop-color="#7f787b"/></linearGradient>
      </defs>
      <path d="M40 ${BOT}H960q-14 20 -60 20H100q-46 0 -60 -20Z" fill="url(#plate)"/>
      <g clip-path="url(#body)">
        <rect x="${L}" y="${TOP}" width="${R - L}" height="${BOT - TOP}" fill="#c4000e"/>
        <g fill="none">${strands}</g>
        <rect x="${L}" y="346" width="${R - L}" height="80" fill="#8a3414"/>
        <g fill="url(#fat)">${fat}</g>
        <path d="${edge(214, 26, 20)}V${TOP}H${L}Z" fill="#f3a79f"/>
        <path d="${edge(196, 16, 14)}V${TOP}H${L}Z" fill="#fde4df"/>
        ${roots}
      </g>${candles}`;
  }

  /* ---------- Défilement ---------- */

  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const fine = matchMedia("(hover: hover) and (pointer: fine)");
  const opening = document.querySelector(".opening");
  const halfA = document.querySelector(".half-a");
  const halfB = document.querySelector(".half-b");
  const blade = document.querySelector(".blade i");
  const gaugeName = document.querySelector(".gauge-name");
  const gaugeDepth = document.querySelector(".gauge-depth");
  const layers = [...document.querySelectorAll("[data-speed]")].map((el) => ({
    el,
    speed: Number(el.dataset.speed),
    host: el.closest("section"),
    pinned: !!el.closest(".stage"),
  }));

  const copies = [...document.querySelectorAll(".copy")].map((el) => ({ el, host: el.closest("section") }));

  // Vecteurs le long de la lame et perpendiculaires à elle
  const ALONG = [0.6897, 0.7241];
  const ACROSS = [0.7241, -0.6897];

  let vw, vh, openLen, reach, stops;
  const measure = () => {
    vw = innerWidth;
    vh = document.querySelector(".stage").offsetHeight;
    openLen = opening.offsetHeight - vh;
    reach = (vw / 2) * ACROSS[0] + vh * 0.62 * -ACROSS[1] + 60;
    layers.forEach((l) => {
      l.mid = l.host.offsetTop + l.host.offsetHeight / 2;
      l.max = l.el.offsetHeight * 0.15;
    });
    copies.forEach((c) => { c.end = c.host.offsetTop + c.host.offsetHeight; });
    const at = (id) => $(id).offsetTop - vh * 0.5;
    stops = [
      [openLen * 0.06, 0, "surface", "Surface"],
      [at("derme"), 0.1, "epiderme", "Épiderme"],
      [at("hypoderme"), 3, "derme", "Derme"],
      [at("bougies"), 12, "hypoderme", "Hypoderme"],
    ];
  };

  const gauge = (y) => {
    let i = stops.findIndex((s) => y < s[0]);
    if (i === -1) {
      document.body.dataset.layer = "bougies";
      return;
    }
    let mm = 0;
    if (i > 0) {
      const [y0, d0] = stops[i - 1];
      const [y1, d1] = stops[i];
      mm = d0 + ((y - y0) / (y1 - y0)) * (d1 - d0);
    }
    document.body.dataset.layer = stops[i][2];
    gaugeName.textContent = stops[i][3];
    gaugeDepth.textContent =
      mm.toLocaleString("fr-FR", { minimumFractionDigits: i === 1 ? 2 : i ? 1 : 0, maximumFractionDigits: i === 1 ? 2 : 1 }) + " mm";
  };

  let y = scrollY, px = 0, py = 0, tx = 0, ty = 0, running = false;

  const draw = () => {
    const p = clamp(y / openLen);
    const t = clamp((p - 0.03) / 0.55);
    const open = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

    if (calm.matches) {
      halfA.style.opacity = halfB.style.opacity = blade.style.opacity = 1 - open;
    } else {
      const d = open * reach;
      const s = open * vh * 0.16;
      halfA.style.transform = `translate3d(${-ACROSS[0] * d - ALONG[0] * s}px, ${-ACROSS[1] * d - ALONG[1] * s}px, 0)`;
      halfB.style.transform = `translate3d(${ACROSS[0] * d + ALONG[0] * s}px, ${ACROSS[1] * d + ALONG[1] * s}px, 0)`;
      blade.style.setProperty("--blade", `${clamp(p / 0.3) * vh * 1.9}px`);

      for (const l of layers) {
        const travel = l.pinned ? (0.55 - p) * vh * 0.5 : l.mid - (y + vh / 2);
        const move = clamp(l.pinned ? travel * l.speed : -travel * l.speed, -l.max, l.max);
        const k = Math.abs(l.speed) * 26;
        l.el.style.transform = `translate3d(${(px * k).toFixed(1)}px, ${(move + py * k).toFixed(1)}px, 0)`;
      }
    }
    // Le texte s'efface quand sa couche quitte l'écran.
    for (const c of copies) c.el.style.opacity = clamp(((c.end - y) / vh - 0.6) / 0.34).toFixed(3);

    const shown = open >= 1 ? "hidden" : "visible";
    halfA.style.visibility = halfB.style.visibility = shown;
  };

  const tick = () => {
    y += (scrollY - y) * 0.16;
    px += (tx - px) * 0.07;
    py += (ty - py) * 0.07;
    const settled = Math.abs(scrollY - y) < 0.3 && Math.abs(tx - px) < 0.002 && Math.abs(ty - py) < 0.002;
    if (settled) y = scrollY;
    draw();
    if (settled) running = false;
    else requestAnimationFrame(tick);
  };
  const wake = () => {
    if (running) return;
    running = true;
    requestAnimationFrame(tick);
  };

  addEventListener("scroll", () => { gauge(scrollY); wake(); }, { passive: true });
  addEventListener("resize", () => { measure(); gauge(scrollY); wake(); });
  addEventListener("load", () => { measure(); gauge(scrollY); wake(); });
  addEventListener("pointermove", (e) => {
    if (!fine.matches || calm.matches) return;
    tx = 0.5 - e.clientX / vw;
    ty = 0.5 - e.clientY / vh;
    wake();
  }, { passive: true });

  measure();
  gauge(scrollY);
  draw();

  /* ---------- Souffler ---------- */
  const fete = $("bougies");
  const title = $("fete-title");
  const button = $("blow");
  let timer;
  button.addEventListener("click", () => {
    const lit = fete.dataset.lit !== "true";
    fete.dataset.lit = String(lit);
    clearTimeout(timer);
    timer = setTimeout(() => {
      title.textContent = lit ? "Dix-neuf bougies, à vous de souffler" : "19 ans, et toujours bien dans notre peau";
      button.textContent = lit ? "Souffler les bougies" : "Rallumer les bougies";
    }, lit || calm.matches ? 0 : 1000);
  });
})();
