// Dados 3D sobre a mesa virtual: depois de cada rolagem, os dados aparecem rolando e param com a face do
// resultado voltada para cima. O resultado vem do servidor (não é física): a animação só termina na face certa.
// Modelo: quinas arredondadas (normais suavizadas no chanfro), números gravados, materiais PBR com texturas
// geradas no próprio app e luz de ambiente (reflexos em metal, verniz e vidro). Skins em dice-skins.js.
// Inclui um pequeno som de rolagem sintetizado (WebAudio). Usa three.js (public/vendor, licença MIT).
import * as THREE from '/vendor/three.module.min.js';
import { simulateWorld } from './dice-sim.js';
import { getAudioSettings } from './audio-settings.js';
import { getMix, onMixer } from './mixer.js';
import { skinById, skinColors, DICE_SKINS, getDiceColor, getDiceColor2, getDiceSkin } from './dice-skins.js';

const SIZE = 36; // raio aproximado de cada dado, em px
const HOLD_MS = 2600;
const FADE_MS = 450;
const MAX_DICE = 36; // dados animados por rolagem (o resultado no chat conta todos)
const BEVEL = 0.13; // largura do arredondado das quinas (em unidades do dado)

// ---------- geometrias ----------
function d10Geometry() {
  const h = 1;
  const c36 = Math.cos(Math.PI / 5);
  const a = (h * (1 - c36)) / (1 + c36); // altura dos anéis para as faces (pipas) ficarem planas
  const r = 0.95;
  const T = [0, 0, h];
  const B = [0, 0, -h];
  const U = [];
  const L = [];
  for (let i = 0; i < 5; i++) {
    const t = (i * 2 * Math.PI) / 5;
    U.push([r * Math.cos(t), r * Math.sin(t), a]);
    L.push([r * Math.cos(t + Math.PI / 5), r * Math.sin(t + Math.PI / 5), -a]);
  }
  const tris = [];
  for (let i = 0; i < 5; i++) {
    const j = (i + 1) % 5;
    tris.push(T, U[i], L[i], T, L[i], U[j]); // pipa de cima
    tris.push(B, U[j], L[i], B, L[j], U[j]); // pipa de baixo
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(), 3));
  return g;
}
function baseGeometry(sides) {
  switch (sides) {
    case 4: return new THREE.TetrahedronGeometry(1.15);
    case 6: return new THREE.BoxGeometry(1.25, 1.25, 1.25);
    case 8: return new THREE.OctahedronGeometry(1.05);
    case 10: return d10Geometry();
    case 12: return new THREE.DodecahedronGeometry(1);
    default: return new THREE.IcosahedronGeometry(1);
  }
}

// Faces do poliedro: triângulos agrupados pela normal → { normal, center, verts (ordenados), size }
function polyFaces(g) {
  if (g.index) g = g.toNonIndexed();
  const pos = g.getAttribute('position');
  const faces = new Map();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    const n = new THREE.Vector3().subVectors(c, b).cross(new THREE.Vector3().subVectors(a, b)).normalize();
    if (n.dot(a) < 0) n.negate();
    const key = [n.x, n.y, n.z].map((v) => Math.round(v * 50)).join(',');
    if (!faces.has(key)) faces.set(key, { normal: n, verts: [] });
    faces.get(key).verts.push(a.clone(), b.clone(), c.clone());
  }
  return [...faces.values()].map((f) => {
    const uniq = [];
    f.verts.forEach((v) => !uniq.some((u) => u.distanceTo(v) < 1e-4) && uniq.push(v));
    const center = uniq.reduce((s, v) => s.add(v), new THREE.Vector3()).multiplyScalar(1 / uniq.length);
    const ax = new THREE.Vector3().subVectors(uniq[0], center).normalize();
    const ay = new THREE.Vector3().crossVectors(f.normal, ax);
    uniq.sort((p, q) => {
      const dp = new THREE.Vector3().subVectors(p, center);
      const dq = new THREE.Vector3().subVectors(q, center);
      return Math.atan2(dp.dot(ay), dp.dot(ax)) - Math.atan2(dq.dot(ay), dq.dot(ax));
    });
    const size = Math.min(...uniq.map((v) => v.distanceTo(center)));
    return { normal: f.normal, center, verts: uniq, size };
  });
}

// Quinas arredondadas: cada face encolhe no próprio plano; entre duas faces entra uma tira e em cada vértice um
// pequeno polígono. Cada ponto leva a normal da face de onde veio, então a luz "escorrega" pela tira e pelo
// canto como numa quina arredondada de verdade (com flat=true fica facetado, como uma gema lapidada).
function rounded(faces, bevel) {
  const ids = [];
  const idOf = (v) => {
    let k = ids.findIndex((u) => u.distanceTo(v) < 1e-4);
    if (k < 0) k = ids.push(v.clone()) - 1;
    return k;
  };
  const fv = faces.map((f) => f.verts.map(idOf));
  const inset = faces.map((f) => f.verts.map((v) => {
    const d = new THREE.Vector3().subVectors(f.center, v);
    return v.clone().addScaledVector(d, Math.min(0.45, bevel / d.length()));
  }));
  const P = [];
  const N = [];
  const push = (p, n) => {
    P.push(p.x, p.y, p.z);
    N.push(n.x, n.y, n.z);
  };
  // triângulo com a orientação para fora; cada vértice com a sua normal
  const tri = (a, b, c) => {
    const n = new THREE.Vector3().subVectors(c[0], b[0]).cross(new THREE.Vector3().subVectors(a[0], b[0]));
    const cen = new THREE.Vector3().add(a[0]).add(b[0]).add(c[0]);
    if (n.dot(cen) < 0) [b, c] = [c, b];
    push(a[0], a[1]);
    push(b[0], b[1]);
    push(c[0], c[1]);
  };
  const fan = (pts) => {
    for (let i = 1; i < pts.length - 1; i++) tri(pts[0], pts[i], pts[i + 1]);
  };
  inset.forEach((pts, f) => fan(pts.map((p) => [p, faces[f].normal])));
  const edges = new Map();
  fv.forEach((ring, f) => ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    const key = a < b ? a + '-' + b : b + '-' + a;
    if (!edges.has(key)) edges.set(key, []);
    edges.get(key).push({ f, a, b, ia: i, ib: (i + 1) % ring.length });
  }));
  for (const list of edges.values()) {
    if (list.length !== 2) continue;
    const [e1, e2] = list;
    const n1 = faces[e1.f].normal;
    const n2 = faces[e2.f].normal;
    const p1a = [inset[e1.f][e1.ia], n1];
    const p1b = [inset[e1.f][e1.ib], n1];
    const p2a = [inset[e2.f][fv[e2.f].indexOf(e1.a)], n2];
    const p2b = [inset[e2.f][fv[e2.f].indexOf(e1.b)], n2];
    tri(p1a, p1b, p2b);
    tri(p1a, p2b, p2a);
  }
  ids.forEach((v, k) => {
    const pts = [];
    fv.forEach((ring, f) => {
      const i = ring.indexOf(k);
      if (i >= 0) pts.push([inset[f][i], faces[f].normal]);
    });
    if (pts.length < 3) return;
    const axis = v.clone().normalize();
    const cen = pts.reduce((s, p) => s.add(p[0]), new THREE.Vector3()).multiplyScalar(1 / pts.length);
    const ax = new THREE.Vector3().subVectors(pts[0][0], cen).normalize();
    const ay = new THREE.Vector3().crossVectors(axis, ax);
    pts.sort((p, q) => {
      const dp = new THREE.Vector3().subVectors(p[0], cen);
      const dq = new THREE.Vector3().subVectors(q[0], cen);
      return Math.atan2(dp.dot(ay), dp.dot(ax)) - Math.atan2(dq.dot(ay), dq.dot(ax));
    });
    fan(pts);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  // UV por projeção na direção dominante (as texturas são orgânicas: emendas não aparecem)
  const uv = [];
  for (let i = 0; i < P.length; i += 9) {
    const nx = Math.abs(N[i] + N[i + 3] + N[i + 6]);
    const ny = Math.abs(N[i + 1] + N[i + 4] + N[i + 7]);
    const nz = Math.abs(N[i + 2] + N[i + 5] + N[i + 8]);
    for (let k = 0; k < 9; k += 3) {
      const [x, y, z] = [P[i + k], P[i + k + 1], P[i + k + 2]];
      if (nx >= ny && nx >= nz) uv.push(y * 0.42 + 0.5, z * 0.42 + 0.5);
      else if (ny >= nz) uv.push(x * 0.42 + 0.5, z * 0.42 + 0.5);
      else uv.push(x * 0.42 + 0.5, y * 0.42 + 0.5);
    }
  }
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

const shapeCache = new Map();
function shape(sides) {
  if (shapeCache.has(sides)) return shapeCache.get(sides);
  const faces = polyFaces(baseGeometry(sides));
  const s = { geometry: rounded(faces, BEVEL * (sides === 4 ? 1.15 : sides === 6 ? 1.1 : 1)), faces };
  shapeCache.set(sides, s);
  return s;
}

// ---------- texturas geradas (sem imagens de terceiros) ----------
// ruído suave (value noise com oitavas), em ladrilho que emenda
function makeNoise(seed) {
  const N = 64;
  const r = new Float32Array(N * N);
  let s = seed * 9301 + 49297;
  for (let i = 0; i < r.length; i++) {
    s = (s * 9301 + 49297) % 233280;
    r[i] = s / 233280;
  }
  const at = (x, y) => r[((y % N + N) % N) * N + ((x % N + N) % N)];
  const sm = (t) => t * t * (3 - 2 * t);
  const noise = (x, y) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const tx = sm(x - xi);
    const ty = sm(y - yi);
    const a = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * tx;
    const b = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * tx;
    return a + (b - a) * ty;
  };
  return (x, y, oct = 4) => {
    let v = 0;
    let amp = 0.5;
    let f = 1;
    for (let o = 0; o < oct; o++) {
      v += noise(x * f, y * f) * amp;
      amp *= 0.5;
      f *= 2;
    }
    return v;
  };
}
const hexRgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const texCacheBody = new Map();
// kind: 'mescla' (duas cores em redemoinho) | 'perola' (nuvens de brilho) | 'salpico' (pontinhos) | 'brushed' (metal)
function bodyTexture(kind, c = {}) {
  const key = [kind, c.body, c.body2, (c.dots || []).join(',')].join('|');
  if (texCacheBody.has(key)) return texCacheBody.get(key);
  const S = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const x = cv.getContext('2d');
  const img = x.createImageData(S, S);
  const fbm = makeNoise(7 + kind.length * 13 + (c.body ? parseInt(c.body.slice(1, 3), 16) : 0));
  const c1 = hexRgb(c.body || '#ffffff');
  const c2 = hexRgb(c.body2 || c.body || '#ffffff');
  for (let j = 0; j < S; j++) {
    for (let i = 0; i < S; i++) {
      const u = (i / S) * 8;
      const v = (j / S) * 8;
      let rgb;
      if (kind === 'mescla') {
        // faixas de redemoinho com borda suave, como resina de duas cores misturada
        const n = fbm(u * 0.45, v * 0.45, 5);
        const band = (Math.sin(u * 0.9 + v * 0.6 + n * 11) + 1) / 2;
        const k = Math.min(1, Math.max(0, (band - 0.42) * 5));
        rgb = mix(c1, c2, k);
        rgb = mix(rgb, [255, 255, 255], Math.max(0, fbm(u * 3, v * 3, 2) - 0.72) * 0.6);
      } else if (kind === 'perola') {
        // nuvens claras e escuras dentro da cor: profundidade de pérola
        const n = fbm(u * 0.6, v * 0.6, 5);
        rgb = n > 0.5 ? mix(c1, [255, 255, 255], (n - 0.5) * 0.9) : mix(c1, [0, 0, 0], (0.5 - n) * 0.5);
      } else if (kind === 'salpico') {
        rgb = mix(c1, [0, 0, 0], fbm(u * 2, v * 2, 3) * 0.25);
      } else {
        // brushed: riscos finos (metal escovado)
        const n = fbm(u * 0.4, v * 60, 3);
        rgb = mix([255, 255, 255], [200, 200, 200], n);
      }
      const p = (j * S + i) * 4;
      img.data[p] = rgb[0];
      img.data[p + 1] = rgb[1];
      img.data[p + 2] = rgb[2];
      img.data[p + 3] = 255;
    }
  }
  x.putImageData(img, 0, 0);
  if (kind === 'salpico') {
    // pontinhos de duas cores, de tamanhos variados (alguns brilhando um pouco)
    const dots = c.dots || ['#ffffff', '#cccccc'];
    let seed = 17;
    const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    for (let k = 0; k < 520; k++) {
      const r = 0.8 + rnd() * 2.2;
      x.fillStyle = dots[k % dots.length];
      x.globalAlpha = 0.65 + rnd() * 0.35;
      x.beginPath();
      x.arc(rnd() * S, rnd() * S, r, 0, Math.PI * 2);
      x.fill();
    }
    x.globalAlpha = 1;
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  const out = { map: tex };
  texCacheBody.set(key, out);
  return out;
}

// ---------- números das faces ----------
// Feitos para serem lidos de longe: fonte grossa, grande, com um contorno forte da cor de contraste do tema.
const texCache = new Map();
function numberTexture(text, num, line, glow) {
  const key = [text, num, line, glow ? 1 : 0].join('|');
  if (texCache.has(key)) return texCache.get(key);
  const cv = document.createElement('canvas');
  cv.width = cv.height = 256;
  const x = cv.getContext('2d');
  const fs = text.length > 2 ? 110 : text.length > 1 ? 138 : 170;
  x.font = `800 ${fs}px "Roboto Condensed", "Arial Narrow", "Segoe UI", sans-serif`;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.lineJoin = 'round';
  const under = text === '6' || text === '9'; // sublinhado para não confundir 6 e 9
  const shape = (fn) => {
    fn(() => x.fillText(text, 128, 134), () => x.strokeText(text, 128, 134));
    if (under) fn(() => x.fillRect(82, 218, 92, 14), () => x.strokeRect(82, 218, 92, 14));
  };
  // contorno por fora…
  x.strokeStyle = line;
  x.lineWidth = 20;
  shape((fill, stroke) => stroke());
  // …e o número por cima (aceso no neon)
  if (glow) {
    x.shadowColor = num;
    x.shadowBlur = 22;
  }
  x.fillStyle = num;
  shape((fill) => fill());
  x.shadowBlur = 0;
  const t = new THREE.CanvasTexture(cv);
  t.anisotropy = 8;
  t.colorSpace = THREE.SRGBColorSpace;
  texCache.set(key, t);
  return t;
}
// materiais dos números: compartilhados (um por rótulo e cores); a versão apagada é para dados descartados
const labelMat = new Map();
function labelMaterial(text, num, line, glow, dim) {
  const k = [text, num, line, glow ? 1 : 0, dim ? 1 : 0].join('|');
  if (!labelMat.has(k)) labelMat.set(k, new THREE.MeshBasicMaterial({ map: numberTexture(text, num, line, glow), transparent: true, depthWrite: false, opacity: dim ? 0.5 : 1, polygonOffset: true, polygonOffsetFactor: -2 }));
  return labelMat.get(k);
}
const planeCache = new Map();
function labelPlane(sz) {
  const k = sz.toFixed(3);
  if (!planeCache.has(k)) planeCache.set(k, new THREE.PlaneGeometry(sz, sz));
  return planeCache.get(k);
}

// Rótulo de cada face. d100 usa dois d10: dezenas (00–90) e unidades (0–9).
function faceLabels(sides, kind) {
  if (kind === 'tens') return ['00', '10', '20', '30', '40', '50', '60', '70', '80', '90'];
  if (kind === 'units') return ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
  return Array.from({ length: sides }, (_, i) => String(i + 1));
}

// Material do corpo: a cor do tema com o acabamento (o acabamento é só um detalhe; quem diferencia é a cor)
// Material do corpo conforme o estilo do tema
function bodyMaterial(skin, c, dim) {
  const f = skin.finish || 'opaco';
  const op = dim ? 0.5 : 1;
  const base = { roughness: 0.32, metalness: 0, clearcoat: 0.85, clearcoatRoughness: 0.2, envMapIntensity: 0.85, transparent: true, opacity: op };
  if (f === 'mescla' || f === 'salpico' || f === 'perola') {
    const extra = f === 'perola' ? { roughness: 0.22, clearcoat: 1, iridescence: 0.75, iridescenceIOR: 1.45, sheen: 0.8, sheenColor: new THREE.Color('#ffffff'), sheenRoughness: 0.35 } : f === 'salpico' ? { roughness: 0.36 } : { roughness: 0.26, clearcoat: 1 };
    return new THREE.MeshPhysicalMaterial(Object.assign(base, { color: new THREE.Color('#ffffff'), map: bodyTexture(f, c).map }, extra));
  }
  if (f === 'vidro') return new THREE.MeshPhysicalMaterial(Object.assign(base, { color: new THREE.Color(c.body), roughness: 0.05, clearcoat: 1, opacity: 0.68 * op, depthWrite: false }));
  if (f === 'metal') return new THREE.MeshPhysicalMaterial(Object.assign(base, { color: new THREE.Color(c.body), metalness: 1, roughness: 0.3, clearcoat: 0.3, envMapIntensity: 1.2, roughnessMap: bodyTexture('brushed').map }));
  return new THREE.MeshPhysicalMaterial(Object.assign(base, { color: new THREE.Color(c.body), roughness: 0.38, clearcoat: 0.75 }));
}

// cols: { c1, c2 } — as duas cores escolhidas pela pessoa (usadas pelos temas "na sua cor")
function makeDie(sides, cols, kind, dim, skin = DICE_SKINS[0], labelsOverride = null) {
  const s = shape(sides);
  const group = new THREE.Group();
  const c = skinColors(skin, cols.c1, cols.c2);
  const mat = bodyMaterial(skin, c, dim);
  const body = new THREE.Mesh(s.geometry, mat);
  body.renderOrder = skin.finish === 'vidro' ? 1 : 0;
  group.add(body);
  const labels = labelsOverride || faceLabels(sides, kind);
  s.faces.forEach((f, i) => {
    const sz = f.size * (sides === 4 ? 1.1 : sides === 6 ? 1.22 : 1.45);
    const plane = new THREE.Mesh(labelPlane(sz), labelMaterial(labels[i], c.num, c.line, false, dim));
    plane.position.copy(f.center).addScaledVector(f.normal, 0.006);
    plane.lookAt(plane.position.clone().add(f.normal));
    plane.renderOrder = 2;
    group.add(plane);
  });
  group.userData = { faces: s.faces, labels, mat };
  return group;
}

// ---------- prévia dos temas (o menu mostra o dado de verdade, desenhado pelo próprio app) ----------
let thumbR = null;
const thumbCache = new Map();
export function skinThumb(skinId, playerColor, color2, size = 96) {
  const key = [skinId, playerColor, color2, size].join('|');
  if (thumbCache.has(key)) return thumbCache.get(key);
  try {
    if (!thumbR) {
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
      renderer.setPixelRatio(1);
      const scene = new THREE.Scene();
      scene.environment = makeEnvironment(renderer);
      scene.add(new THREE.HemisphereLight(0xffffff, 0x2a2420, 0.45));
      const key = new THREE.DirectionalLight(0xffffff, 1.5);
      key.position.set(-0.7, 0.9, 1.3);
      scene.add(key);
      const cam = new THREE.OrthographicCamera(-1.25, 1.25, 1.25, -1.25, -10, 10);
      cam.position.set(0, 0, 5);
      thumbR = { renderer, scene, cam };
    }
    const { renderer, scene, cam } = thumbR;
    renderer.setSize(size, size, false);
    const die = makeDie(20, { c1: playerColor, c2: color2 || '#1b1b1f' }, null, false, skinById(skinId));
    // o 20 de frente, levemente inclinado para mostrar as quinas
    const { faces, labels } = die.userData;
    const q = new THREE.Quaternion().setFromUnitVectors(faces[labels.indexOf('20')].normal.clone().normalize(), new THREE.Vector3(0, 0, 1));
    die.quaternion.copy(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.32, -0.38, 0.12)).multiply(q));
    scene.add(die);
    renderer.render(scene, cam);
    const url = renderer.domElement.toDataURL('image/png');
    scene.remove(die);
    die.userData.mat.dispose();
    thumbCache.set(key, url);
    return url;
  } catch {
    return null;
  }
}

// prévia já pronta (não desenha nada; null se ainda não foi feita)
export function skinThumbCached(skinId, playerColor, color2, size = 96) {
  return thumbCache.get([skinId, playerColor, color2, size].join('|')) || null;
}
// fila de prévias desenhadas aos poucos, uma por vez nos momentos livres, para nunca travar a tela
const thumbQueue = [];
let thumbBusy = false;
const idle = (fn) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 400 }) : setTimeout(fn, 30));
function pumpThumbs() {
  if (thumbBusy || !thumbQueue.length) return;
  thumbBusy = true;
  idle(() => {
    const job = thumbQueue.shift();
    thumbBusy = false;
    if (job) {
      const url = skinThumb(...job.args);
      job.done.forEach((f) => f(url));
    }
    pumpThumbs();
  });
}
export function skinThumbAsync(skinId, playerColor, color2, size = 96, urgent = false) {
  const hit = skinThumbCached(skinId, playerColor, color2, size);
  if (hit) return Promise.resolve(hit);
  const key = [skinId, playerColor, color2, size].join('|');
  return new Promise((resolve) => {
    let job = thumbQueue.find((j) => j.key === key);
    if (!job) {
      job = { key, args: [skinId, playerColor, color2, size], done: [] };
      urgent ? thumbQueue.unshift(job) : thumbQueue.push(job);
    } else if (urgent) {
      thumbQueue.splice(thumbQueue.indexOf(job), 1);
      thumbQueue.unshift(job);
    }
    job.done.push(resolve);
    pumpThumbs();
  });
}
// pré-carregamento: alguns segundos depois de abrir o app, prepara todas as prévias do menu de dados
let prewarmed = false;
export function prewarmSkinThumbs(playerColor, color2, sizes = [72, 48], delay = 2500) {
  if (prewarmed) return;
  prewarmed = true;
  setTimeout(() => {
    for (const size of sizes) for (const sk of DICE_SKINS) skinThumbAsync(sk.id, playerColor, color2, size);
  }, delay);
}

// Quaternion que deixa a face com o rótulo `label` virada para a câmera (+Z), com um giro aleatório em Z
function targetQuat(die, label) {
  const { faces, labels } = die.userData;
  const idx = Math.max(0, labels.indexOf(label));
  const q = new THREE.Quaternion().setFromUnitVectors(faces[idx].normal.clone().normalize(), new THREE.Vector3(0, 0, 1));
  const spin = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.random() * Math.PI * 2);
  return spin.multiply(q);
}

// Lista de dados a mostrar a partir do resultado do servidor (Dice.roll → parts)
export function diceFromRoll(roll) {
  const out = [];
  const parts = (roll.parts || []).filter((p) => p.type === 'dice' && Array.isArray(p.rolls) && (p.sides === 100 || [4, 6, 8, 10, 12, 20].includes(p.sides)));
  // vagas divididas entre os grupos (20d6 + 3d8 + 2d20 mostra os três tipos, e não só os d6 que vieram primeiro):
  // cada rodada dá uma vaga a cada grupo que ainda tem dados, até acabar o limite (o d100 ocupa duas)
  const take = parts.map(() => 0);
  let used = 0;
  for (let more = true; more; ) {
    more = false;
    parts.forEach((p, i) => {
      const cost = p.sides === 100 ? 2 : 1;
      if (take[i] < p.rolls.length && used + cost <= MAX_DICE) {
        take[i]++;
        used += cost;
        more = true;
      }
    });
  }
  for (const [i, p] of parts.entries()) {
    for (const r of p.rolls.slice(0, take[i])) {
      if (p.sides === 100) {
        const v = r.v === 100 ? 0 : r.v;
        const tens = Math.floor((v % 100) / 10) * 10;
        out.push({ sides: 10, kind: 'tens', label: String(tens).padStart(2, '0'), kept: r.kept });
        out.push({ sides: 10, kind: 'units', label: String(v % 10), kept: r.kept });
      } else if ([4, 6, 8, 10, 12, 20].includes(p.sides)) out.push({ sides: p.sides, label: String(r.v), kept: r.kept });
    }
  }
  return out;
}

// ---------- luz de ambiente (reflexos) ----------
// Uma "sala" simples com painéis de luz, convertida em mapa de ambiente: é o que faz metal, verniz e vidro
// refletirem de verdade (em vez de só sombrear).
function makeEnvironment(renderer) {
  const room = new THREE.Scene();
  const box = new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.22, 0.2, 0.19), side: THREE.BackSide }));
  room.add(box);
  const panel = (w, h, x, y, z, k, tint = [1, 1, 1]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(tint[0] * k, tint[1] * k, tint[2] * k), side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    room.add(m);
  };
  panel(4, 4, -2.5, 4.5, 3, 6); // luz principal no alto à esquerda (mesma direção da sombra)
  panel(3, 1.2, 3.5, 2, 3, 2.2, [1, 0.92, 0.82]); // luz quente lateral
  panel(6, 1.5, 0, -4.5, 1, 0.8, [0.8, 0.85, 1]); // rebatida fria de baixo
  panel(1.5, 5, 4.6, 0, -2, 1.6);
  const pm = new THREE.PMREMGenerator(renderer);
  const env = pm.fromScene(room, 0.03).texture;
  pm.dispose();
  return env;
}

// ---------- som de rolagem ----------
let actx = null;
function audio() {
  try {
    if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state !== 'running') actx.resume().catch(() => {});
    return actx;
  } catch {
    return null;
  }
}
// Saída única de todos os sons de dados: volume geral + limitador, para várias rolagens juntas não estourarem
let diceOut = null;
function diceOutput(ac) {
  if (diceOut && diceOut.context === ac) return diceOut;
  const g = ac.createGain();
  g.gain.value = 0.6 * getMix('dice');
  onMixer((id) => (!id || id === 'dice') && g.gain.setTargetAtTime(0.6 * getMix('dice'), ac.currentTime, 0.03));
  const lim = ac.createDynamicsCompressor();
  lim.threshold.value = -9;
  lim.knee.value = 3;
  lim.ratio.value = 20;
  lim.attack.value = 0.002;
  lim.release.value = 0.2;
  g.connect(lim).connect(ac.destination);
  diceOut = g;
  return g;
}
let lastRollSound = 0;
// O navegador só libera o áudio depois de um clique; destrava no primeiro gesto do usuário
['pointerdown', 'keydown'].forEach((ev) => window.addEventListener(ev, () => audio(), { once: true, capture: true }));

// Som de reserva (rolagem sem a simulação 3D): uma das gravações de dados; se não carregar, usa o som sintetizado.
let customBuf;
let customLoading = null;
function loadCustomSound(ac) {
  if (customBuf !== undefined || customLoading) return customLoading;
  customLoading = (async () => {
    try {
      const r = await fetch('/sounds/dice/d6-2.wav');
      if (r.ok) return (customBuf = await ac.decodeAudioData(await r.arrayBuffer()));
    } catch {}
    customBuf = null;
    return null;
  })();
  return customLoading;
}
function playCustom(ac, count) {
  const play = (delay, vol) => {
    const src = ac.createBufferSource();
    src.buffer = customBuf;
    src.playbackRate.value = 0.95 + Math.random() * 0.1;
    const g = ac.createGain();
    g.gain.value = vol;
    src.connect(g).connect(diceOutput(ac));
    src.start(ac.currentTime + delay);
  };
  play(0, 0.8);
  if (count > 2) play(0.07 + Math.random() * 0.05, 0.3); // mais dados: uma segunda camada levemente atrasada
}

// Som encorpado e grave (usado quando não há arquivo de som): cada batida é um "tum" de madeira (seno com queda de afinação) somado a um ruído
// abafado (passa-baixa) e um estalo curto e médio. As batidas ficam mais fracas e próximas, como dados quicando.
function playRollSound(count) {
  if (!getAudioSettings().diceSound) return; // som dos dados desligado nas configurações
  const ac = audio();
  if (!ac || ac.state !== 'running') return;
  // várias rolagens no mesmo instante (ex.: o grupo todo rolando) tocam um som só
  const nowMs = performance.now();
  if (nowMs - lastRollSound < 120) return;
  lastRollSound = nowMs;
  if (customBuf === undefined) {
    // primeira rolagem: tenta carregar o arquivo; enquanto carrega, toca assim que estiver pronto
    loadCustomSound(ac).then((b) => (b ? playCustom(ac, count) : synthRoll(ac, count)));
    return;
  }
  if (customBuf) return playCustom(ac, count);
  synthRoll(ac, count);
}

function synthRoll(ac, count) {
  const now = ac.currentTime + 0.02;
  const master = ac.createGain();
  master.gain.value = 0.55;
  const comp = ac.createDynamicsCompressor();
  comp.threshold.value = -18;
  comp.ratio.value = 4;
  master.connect(comp).connect(diceOutput(ac));
  const noise = ac.createBuffer(1, Math.floor(ac.sampleRate * 0.18), ac.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2.2);
  const thud = (t, vol) => {
    // corpo grave com queda de afinação
    const o = ac.createOscillator();
    o.type = 'sine';
    const f0 = 120 + Math.random() * 40;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f0 * 0.45, t + 0.16);
    const og = ac.createGain();
    og.gain.setValueAtTime(0.0001, t);
    og.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    o.connect(og).connect(master);
    o.start(t);
    o.stop(t + 0.25);
    // segundo harmônico de madeira (dá "corpo")
    const o2 = ac.createOscillator();
    o2.type = 'triangle';
    o2.frequency.setValueAtTime(f0 * 2.3, t);
    o2.frequency.exponentialRampToValueAtTime(f0 * 1.2, t + 0.1);
    const g2 = ac.createGain();
    g2.gain.setValueAtTime(0.0001, t);
    g2.gain.exponentialRampToValueAtTime(vol * 0.35, t + 0.004);
    g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    o2.connect(g2).connect(master);
    o2.start(t);
    o2.stop(t + 0.14);
    // ruído abafado do impacto
    const src = ac.createBufferSource();
    src.buffer = noise;
    src.playbackRate.value = 0.7 + Math.random() * 0.3;
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 650 + Math.random() * 350;
    lp.Q.value = 0.9;
    const ng = ac.createGain();
    ng.gain.value = vol * 0.9;
    src.connect(lp).connect(ng).connect(master);
    src.start(t);
    // estalo médio bem curto (o dado batendo na madeira)
    const cl = ac.createBufferSource();
    cl.buffer = noise;
    const bp = ac.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 900 + Math.random() * 500;
    bp.Q.value = 2;
    const cg = ac.createGain();
    cg.gain.setValueAtTime(vol * 0.25, t);
    cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
    cl.connect(bp).connect(cg).connect(master);
    cl.start(t);
    cl.stop(t + 0.04);
  };
  const n = Math.min(4, count);
  for (let k = 0; k < n; k++) {
    let t = now + k * 0.05 + Math.random() * 0.04;
    let gap = 0.24 + Math.random() * 0.06;
    let vol = 0.9 - k * 0.12;
    for (let i = 0; i < 6; i++) {
      thud(t, Math.max(0.02, vol));
      t += gap;
      gap *= 0.66;
      vol *= 0.58;
    }
  }
}

// Som que acompanha a física: cada batida calculada vira um som no instante em que acontece.
// Feltro: um "tup" abafado e curto (o tecido engole o estalo). Parede: toque oco de madeira. Dado com dado: clique de resina.
let hitNoise = null;
function noiseBuf(ac) {
  if (hitNoise && hitNoise.sampleRate === ac.sampleRate) return hitNoise;
  hitNoise = ac.createBuffer(1, Math.floor(ac.sampleRate * 0.25), ac.sampleRate);
  const d = hitNoise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return hitNoise;
}
export function hitSound(ac, out, t, kind, force) {
  const nb = noiseBuf(ac);
  const burst = (dur, filt, freq, q, vol, attack = 0.002) => {
    const s = ac.createBufferSource();
    s.buffer = nb;
    s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ac.createBiquadFilter();
    f.type = filt;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(out);
    s.start(t, Math.random() * 0.15);
    s.stop(t + dur + 0.01);
  };
  const tone = (f0, f1, dur, vol, type = 'sine') => {
    const o = ac.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + dur + 0.01);
  };
  const v = force;
  if (kind === 0) {
    // feltro sobre madeira: baque grave e abafado, quase sem agudo
    burst(0.045 + v * 0.03, 'lowpass', 380 + v * 700, 0.7, 0.55 * v, 0.004);
    tone(95 + Math.random() * 30, 60, 0.06 + v * 0.04, 0.45 * v);
    if (v > 0.55) burst(0.012, 'bandpass', 1800 + Math.random() * 600, 1.2, 0.06 * v); // só os choques fortes deixam escapar um leve toque
  } else if (kind === 1) {
    // parede de madeira: toque oco
    burst(0.05, 'bandpass', 700 + Math.random() * 400, 1.6, 0.5 * v);
    tone(200 + Math.random() * 60, 150, 0.09, 0.35 * v, 'triangle');
    burst(0.01, 'highpass', 2500, 0.7, 0.18 * v, 0.001);
  } else {
    // dado com dado: clique seco e brilhante de resina
    burst(0.018, 'bandpass', 3200 + Math.random() * 1500, 2.5, 0.42 * v, 0.001);
    tone(2400 + Math.random() * 1600, 2000, 0.025, 0.12 * v);
  }
}
function playHits(hits) {
  if (!getAudioSettings().diceSound) return;
  const ac = audio();
  if (!ac || ac.state !== 'running') return;
  if (!hits || !hits.length) return playRollSound(1);
  // escolhe as batidas mais fortes (muitos dados geram centenas) e no máximo 3 a cada 15 ms
  const list = [];
  for (let i = 0; i < hits.length; i += 3) list.push({ t: hits[i], kind: hits[i + 1], v: hits[i + 2] });
  list.sort((a, b) => b.v - a.v);
  const keep = [];
  const slots = new Map();
  for (const h of list) {
    if (keep.length >= 70) break;
    const k = Math.floor(h.t / 0.015);
    const c = slots.get(k) || 0;
    if (c >= 3) continue;
    slots.set(k, c + 1);
    keep.push(h);
  }
  const out = ac.createGain();
  out.gain.value = 0.9;
  out.connect(diceOutput(ac));
  const t0 = ac.currentTime + 0.03;
  for (const h of keep) {
    // força 0..1 (velocidade do choque em px/s), com curva para os toques fracos ficarem bem baixinhos
    const f = Math.min(1, Math.pow(h.v / (h.kind === 0 ? 900 : 1100), 1.2));
    if (f < 0.02) continue;
    hitSound(ac, out, t0 + h.t, h.kind, f);
  }
}

// Gravações reais de dados rolando (SFX Pack - Rolling Dice, CC0; ver public/sounds/dice/CREDITOS.txt):
// uma por tipo de dado e quantidade. A rolagem toca a do tipo que tem mais dados (e a do segundo tipo, mais baixa).
const REC_COUNTS = [1, 2, 3, 4, 6, 8, 10];
const REC_SIDES = [4, 6, 8, 10, 12, 20];
const recCache = new Map();
function loadRec(ac, name) {
  if (!recCache.has(name)) {
    recCache.set(
      name,
      fetch(`/sounds/dice/${name}.wav`)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('sem arquivo'))))
        .then((b) => ac.decodeAudioData(b))
        .catch(() => null),
    );
  }
  return recCache.get(name);
}
function recName(sides, count) {
  const s = REC_SIDES.includes(sides) ? sides : 6;
  const c = REC_COUNTS.reduce((best, k) => (Math.abs(k - count) < Math.abs(best - count) ? k : best), 1);
  return `d${s}-${c}`;
}
// deixa as gravações prontas (a 1ª rolagem já sai com som, no tempo certo)
export function preloadDiceSounds() {
  const ac = audio();
  if (!ac) return;
  for (const s of REC_SIDES) for (const c of REC_COUNTS) loadRec(ac, `d${s}-${c}`); // ~4 MB, uma vez só
}
function playRecordedRoll(list, delay) {
  if (!getAudioSettings().diceSound) return;
  const ac = audio();
  if (!ac || ac.state !== 'running') return;
  const nowMs = performance.now();
  if (nowMs - lastRollSound < 120) return; // várias rolagens no mesmo instante: um som só
  lastRollSound = nowMs;
  const by = new Map();
  for (const d of list) by.set(d.sides, (by.get(d.sides) || 0) + 1);
  const groups = [...by.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2);
  const startAt = ac.currentTime + Math.max(0, delay - 0.01);
  groups.forEach(([sides, count], k) => {
    loadRec(ac, recName(sides, count)).then((buf) => {
      if (!buf) {
        if (k === 0) playRollSound(list.length);
        return;
      }
      const src = ac.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = 0.94 + Math.random() * 0.12; // a mesma gravação nunca soa igual
      // feltro: amacia um pouco os agudos do estalo
      const lp = ac.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 6500;
      lp.Q.value = 0.5;
      const g = ac.createGain();
      g.gain.value = k === 0 ? 1 : 0.55;
      src.connect(lp).connect(g).connect(diceOutput(ac));
      src.start(Math.max(ac.currentTime, startAt + k * 0.05));
    });
  });
}

// ---------- camada 3D ----------
// ---------- sombra no chão (mancha suave, compartilhada) ----------
let shadowTex = null;
function shadowTexture() {
  if (shadowTex) return shadowTex;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const x = cv.getContext('2d');
  const g = x.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0, 'rgba(0,0,0,0.85)');
  g.addColorStop(0.45, 'rgba(0,0,0,0.45)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  shadowTex = new THREE.CanvasTexture(cv);
  return shadowTex;
}
const unitPlane = new THREE.PlaneGeometry(1, 1);

// ---------- estilos de lançamento ----------
// Cada rolagem sorteia um estilo; em todos os dados PERCORREM a mesa e giram na medida do caminho (como uma bola
// rolando sem escorregar), em vez de girar no lugar. Todos terminam exatamente na face do resultado.
//  arremesso — atravessam a mesa vindos de um lado, com pequenos quiques
//  ricochete — vêm de um canto, batem na borda da mesa e voltam até parar
//  rolar     — vêm de baixo rolando pelo chão
//  queda     — caem do alto longe do lugar e ainda deslizam rolando até parar
//  varrida   — entram pelo alto num arco largo e varrem a mesa
const STYLES = ['arremesso', 'ricochete', 'rolar', 'queda', 'varrida'];

const easeFric = (t) => 1 - Math.pow(1 - t, 2.2); // rápido no começo, desacelera como se tivesse atrito
const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
const tmpQ = new THREE.Quaternion();
const tmpV = new THREE.Vector2();
const qArr = [0, 0, 0, 1];
const ROLL = 1.05; // giro por distância (1 = rola sem escorregar; um pouco mais parece mais vivo)

// Caminho em trechos retos (com uma curva opcional em cada trecho). Guarda o comprimento de cada um e, para a
// rotação, a orientação no começo de cada trecho, de trás para frente: assim o dado rola em torno do eixo do
// trecho atual e a orientação é contínua quando muda de direção (no ricochete).
function buildPath(points, curve, target) {
  const segs = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const d = new THREE.Vector2().subVectors(b, a);
    const len = d.length() || 1;
    d.multiplyScalar(1 / len);
    // eixo de rolar: perpendicular ao movimento, no plano da mesa (com um leve desvio para não parecer robótico)
    const axis = new THREE.Vector3(-d.y, d.x, (Math.random() - 0.5) * 0.25).normalize();
    segs.push({ a, b, len, nx: -d.y, ny: d.x, axis, curve: i === 0 ? curve : curve * 0.4 });
  }
  const total = segs.reduce((s, g) => s + g.len, 0);
  // orientação no começo de cada trecho (calculada do fim para o começo)
  let q = target.clone();
  for (let i = segs.length - 1; i >= 0; i--) {
    segs[i].qEnd = q.clone();
    q = new THREE.Quaternion().setFromAxisAngle(segs[i].axis, (segs[i].len / SIZE) * ROLL).multiply(q);
  }
  return { segs, total };
}
// posição e orientação a uma distância `dist` do começo do caminho
function pathAt(path, dist, out, quat) {
  let rest = dist;
  for (let i = 0; i < path.segs.length; i++) {
    const g = path.segs[i];
    if (rest <= g.len || i === path.segs.length - 1) {
      const k = clamp01(rest / g.len);
      const bend = Math.sin(Math.PI * k) * g.curve;
      out.set(g.a.x + (g.b.x - g.a.x) * k + g.nx * bend, g.a.y + (g.b.y - g.a.y) * k + g.ny * bend);
      tmpQ.setFromAxisAngle(g.axis, ((g.len - Math.min(rest, g.len)) / SIZE) * ROLL);
      quat.copy(tmpQ).multiply(g.qEnd);
      return i;
    }
    rest -= g.len;
  }
  return 0;
}

// ---------- física (cannon-es, public/vendor) ----------
// A rolagem inteira é simulada de uma vez quando chega (dados lançados, quicando no chão, batendo nas bordas
// da mesa e uns nos outros) e gravada quadro a quadro; depois é só tocar. Como o resultado vem do servidor,
// o número da face que parou para cima é trocado pelo resultado antes de mostrar (troca com a face que o tinha).
let CANNON = null;
let cannonLoading = null;
function loadPhysics() {
  if (CANNON) return Promise.resolve(CANNON);
  if (!cannonLoading) cannonLoading = import('/vendor/cannon-es.js').then((m) => (CANNON = m)).catch(() => null);
  return cannonLoading;
}
const G = 3200; // gravidade em px/s² (um pouco "câmera lenta", para dar tempo de ver os dados rolando)
const FPS = 60;
const hullCache = new Map();
function hullData(sides) {
  if (hullCache.has(sides)) return hullCache.get(sides);
  const faces = shape(sides).faces;
  const verts = [];
  const idx = (v) => {
    let k = verts.findIndex((u) => u.distanceTo(v) < 1e-4);
    if (k < 0) k = verts.push(v.clone()) - 1;
    return k;
  };
  const f = faces.map((fc) => fc.verts.map(idx));
  const out = { verts, faces: f };
  hullCache.set(sides, out);
  return out;
}
function hullShape(sides) {
  const C = CANNON;
  const h = hullData(sides);
  return new C.ConvexPolyhedron({ vertices: h.verts.map((v) => new C.Vec3(v.x * SIZE, v.y * SIZE, v.z * SIZE)), faces: h.faces.map((f) => f.slice()) });
}
// face (índice) virada para cima (+Z, para a câmera) numa orientação
function upFace(sides, q) {
  const faces = shape(sides).faces;
  const qq = new THREE.Quaternion(q[0], q[1], q[2], q[3]);
  let best = 0;
  let bz = -2;
  faces.forEach((f, i) => {
    const z = f.normal.clone().applyQuaternion(qq).z;
    if (z > bz) {
      bz = z;
      best = i;
    }
  });
  return best;
}
// física: no worker quando dá (a tela segue fluida enquanto calcula); senão na própria página
let simWorker = null;
let simWorkerOk = true;
let simSeq = 0;
const simWaiting = new Map();
function hullsFor(specs) {
  const out = {};
  for (const sp of specs) {
    if (out[sp.sides]) continue;
    const h = hullData(sp.sides);
    out[sp.sides] = { verts: h.verts.map((v) => [v.x, v.y, v.z]), faces: h.faces };
  }
  return out;
}
function worker() {
  if (simWorker || !simWorkerOk) return simWorker;
  try {
    simWorker = new Worker('/shared/dice-sim-worker.js', { type: 'module' });
    simWorker.onmessage = (e) => {
      const cb = simWaiting.get(e.data.id);
      simWaiting.delete(e.data.id);
      if (cb) cb(e.data);
    };
    simWorker.onerror = () => {
      // worker não carregou: daqui em diante calcula na página
      simWorkerOk = false;
      simWorker = null;
      for (const cb of simWaiting.values()) cb({ error: 'worker' });
      simWaiting.clear();
    };
  } catch {
    simWorkerOk = false;
    simWorker = null;
  }
  return simWorker;
}
// specs: [{ sides, target(Vector2) }] → [{ frames, n, up, restZ }]
function simulate(specs, w, h, obstacles) {
  const plain = specs.map((sp) => ({ sides: sp.sides, target: { x: sp.target.x, y: sp.target.y } }));
  const hulls = hullsFor(specs);
  const finish = (sims) => sims.map((x, i) => ({ frames: x.frames, n: x.n, restZ: x.restZ, up: upFace(specs[i].sides, x.q), hits: x.hits }));
  const local = () => loadPhysics().then((C) => {
    if (!C) throw new Error('sem física');
    return finish(simulateWorld(C, plain, w, h, obstacles, hulls));
  });
  const wk = worker();
  if (!wk) return local();
  return new Promise((resolve, reject) => {
    const id = ++simSeq;
    simWaiting.set(id, (r) => {
      if (r.sims) resolve(finish(r.sims));
      else local().then(resolve, reject); // erro no worker: tenta na página
    });
    wk.postMessage({ id, specs: plain, w, h, obstacles, hulls });
  });
}

// Caixa de rolagem: madeira escura com fundo de feltro preto, desenhada em 3D e vista na diagonal
// (como quem está sentado à mesa). Aparece no meio da mesa a cada rolagem e os dados rolam só dentro dela
// (as bordas da física são as paredes da caixa).
const TRAY_W = 420; // tamanho do feltro (unidades = px na física) para poucos dados; cresce com muitos
const TRAY_H = 280;
const WALL_T = 18; // espessura das paredes
const WALL_H = 58; // altura das paredes (profundidade da caixa)
const TILT = (36 * Math.PI) / 180; // inclinação da câmera em relação à vertical

// texturas da caixa (feitas na hora, sem imagens)
let feltTex = null;
function feltTexture() {
  if (feltTex) return feltTex;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 256;
  const g = cv.getContext('2d');
  g.fillStyle = '#141416';
  g.fillRect(0, 0, 256, 256);
  const img = g.getImageData(0, 0, 256, 256);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 22;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
  feltTex = new THREE.CanvasTexture(cv);
  feltTex.wrapS = feltTex.wrapT = THREE.RepeatWrapping;
  feltTex.colorSpace = THREE.SRGBColorSpace;
  return feltTex;
}
let woodTex = null;
function woodTexture() {
  if (woodTex) return woodTex;
  const cv = document.createElement('canvas');
  cv.width = 1024;
  cv.height = 256;
  const g = cv.getContext('2d');
  // nogueira: marrom quente, com faixas largas (anéis do tronco) e veios finos
  const base = g.createLinearGradient(0, 0, 0, 256);
  base.addColorStop(0, '#6e4024');
  base.addColorStop(0.5, '#7d4b2a');
  base.addColorStop(1, '#64391f');
  g.fillStyle = base;
  g.fillRect(0, 0, 1024, 256);
  const wave = (y0, amp, fr, ph) => (x) => y0 + Math.sin(x * fr + ph) * amp + Math.sin(x * fr * 2.7 + ph * 1.3) * amp * 0.35;
  for (let k = 0; k < 9; k++) {
    // faixas largas, mais escuras ou mais claras
    const f = wave(Math.random() * 256, 4 + Math.random() * 8, 0.003 + Math.random() * 0.004, Math.random() * 6.3);
    g.strokeStyle = Math.random() < 0.6 ? `rgba(60,30,12,${0.18 + Math.random() * 0.18})` : `rgba(160,100,55,${0.12 + Math.random() * 0.12})`;
    g.lineWidth = 6 + Math.random() * 14;
    g.beginPath();
    for (let x = 0; x <= 1024; x += 8) g.lineTo(x, f(x));
    g.stroke();
  }
  for (let k = 0; k < 140; k++) {
    const f = wave(Math.random() * 256, 1 + Math.random() * 4, 0.003 + Math.random() * 0.008, Math.random() * 6.3);
    g.strokeStyle = Math.random() < 0.7 ? `rgba(40,18,6,${0.2 + Math.random() * 0.35})` : `rgba(190,125,70,${0.12 + Math.random() * 0.18})`;
    g.lineWidth = 0.5 + Math.random() * 1.4;
    g.beginPath();
    for (let x = 0; x <= 1024; x += 6) g.lineTo(x, f(x));
    g.stroke();
  }
  // poros escuros alongados
  for (let k = 0; k < 500; k++) {
    g.fillStyle = `rgba(35,15,5,${0.25 + Math.random() * 0.3})`;
    g.fillRect(Math.random() * 1024, Math.random() * 256, 3 + Math.random() * 7, 1);
  }
  woodTex = new THREE.CanvasTexture(cv);
  woodTex.wrapS = woodTex.wrapT = THREE.RepeatWrapping;
  woodTex.colorSpace = THREE.SRGBColorSpace;
  return woodTex;
}

export function createDice3D(mapEl) {
  const tray = document.createElement('div');
  tray.className = 'dice-tray';
  tray.innerHTML = '<div class="dice-stage"></div>';
  mapEl.appendChild(tray);
  const container = tray.firstChild; // o 3D (caixa e dados) desenha aqui
  let feltW = TRAY_W;
  let feltH = TRAY_H;
  let boxKey = '';
  let box = null;
  // tamanho do feltro: o básico, ou o que a rolagem precisar, sem passar da mesa
  function sizeTray(needW = 0, needH = 0) {
    const maxW = Math.max(220, mapEl.clientWidth * 0.86 - WALL_T * 2);
    // vista inclinada: a caixa aparece mais baixa do que é (cos da inclinação) mais a altura das paredes
    const maxH = Math.max(160, (mapEl.clientHeight * 0.82 - WALL_H * Math.sin(TILT)) / Math.cos(TILT) - WALL_T * 2);
    const busy = tray.classList.contains('on') && active.some((d) => !d.fading);
    feltW = Math.round(Math.min(maxW, Math.max(TRAY_W, needW, busy ? feltW : 0))); // com dados na caixa, ela não encolhe
    feltH = Math.round(Math.min(maxH, Math.max(TRAY_H, needH, busy ? feltH : 0)));
  }
  // monta (ou remonta, se mudou de tamanho) a caixa: fundo de feltro, quatro paredes de madeira e a sombra no chão
  function buildBox() {
    const key = feltW + 'x' + feltH;
    if (key === boxKey) return;
    boxKey = key;
    if (box) {
      scene.remove(box);
      box.traverse((o) => {
        if (o.geometry && o.geometry !== unitPlane) o.geometry.dispose();
        if (o.material) {
          if (o.material.map && o.material.map !== shadowTex) o.material.map.dispose(); // texturas clonadas da caixa
          o.material.dispose();
        }
      });
    }
    box = new THREE.Group();
    const W = feltW;
    const H = feltH;
    const T = WALL_T;
    const felt = feltTexture().clone();
    felt.needsUpdate = true;
    felt.repeat.set(W / 180, H / 180);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshStandardMaterial({ map: felt, roughness: 1, metalness: 0, envMapIntensity: 0.3 }));
    box.add(floor);
    const wood = (len) => {
      const t = woodTexture().clone();
      t.needsUpdate = true;
      t.repeat.set(len / 520, 1);
      return new THREE.MeshStandardMaterial({ map: t, roughness: 0.58, metalness: 0, envMapIntensity: 0.12 }); // pouco reflexo do ambiente: ele deixava a madeira cinza
    };
    const wall = (w, d, x, y) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, d, WALL_H), wood(Math.max(w, d)));
      m.position.set(x, y, WALL_H / 2);
      box.add(m);
    };
    wall(T, H + T * 2, -(W / 2 + T / 2), 0);
    wall(T, H + T * 2, W / 2 + T / 2, 0);
    wall(W, T, 0, H / 2 + T / 2);
    wall(W, T, 0, -(H / 2 + T / 2));
    const base = new THREE.Mesh(new THREE.BoxGeometry(W + T * 2, H + T * 2, 8), wood(W));
    base.position.z = -4.5;
    box.add(base);
    // sombra da caixa sobre a mesa
    const sh = new THREE.Mesh(unitPlane, new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false, opacity: 0.75, color: 0x000000 }));
    sh.scale.set((W + T * 2) * 1.35, (H + T * 2) * 1.45, 1);
    sh.position.set(10, -16, -9);
    box.add(sh);
    scene.add(box);
  }
  // câmera inclinada enquadrando a caixa inteira; devolve o tamanho do desenho em px
  function frameCamera() {
    const W = feltW + WALL_T * 2;
    const H = feltH + WALL_T * 2;
    const f0 = 30;
    const d = Math.max(W, H) * 2.4;
    camera.fov = f0;
    camera.aspect = 1;
    camera.position.set(0, -d * Math.sin(TILT), d * Math.cos(TILT));
    camera.up.set(0, 0, 1);
    camera.lookAt(0, 0, 0);
    camera.near = d * 0.2;
    camera.far = d * 4;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    const v = new THREE.Vector3();
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const z of [-8, WALL_H]) {
      v.set((sx * W) / 2, (sy * H) / 2, z).project(camera);
      x0 = Math.min(x0, v.x);
      x1 = Math.max(x1, v.x);
      y0 = Math.min(y0, v.y);
      y1 = Math.max(y1, v.y);
    }
    const rx = x1 - x0;
    const ry = y1 - y0;
    const aspect = rx / ry;
    const M = 0.9; // folga em volta (sombra e dados que quicam alto)
    const k = ry / (2 * M);
    camera.aspect = aspect;
    camera.fov = (2 * Math.atan(Math.tan((f0 * Math.PI) / 360) * k) * 180) / Math.PI;
    camera.updateProjectionMatrix();
    // centraliza a caixa no desenho (a parede de trás sobe na imagem)
    const cx = ((x0 + x1) / 2 / aspect) / k;
    const cy = (y0 + y1) / 2 / k;
    camera.projectionMatrix.elements[8] += cx;
    camera.projectionMatrix.elements[9] += cy;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    const pxW = Math.round(W * 1.12);
    return { pxW, pxH: Math.round(pxW / aspect) };
  }
  let renderer = null;
  let warmKeep = null; // dados do aquecimento dos shaders (mantidos para os programas não serem apagados)
  let scene;
  let camera;
  let running = false;
  let lastStyle = '';
  let pending = 0; // rolagens com a física ainda sendo calculada
  const active = [];

  function init() {
    if (renderer) return true;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch {
      return false;
    }
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.domElement.className = 'dice3d';
    container.appendChild(renderer.domElement);
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(30, 1, 10, 20000);
    try {
      scene.environment = makeEnvironment(renderer);
    } catch {}
    scene.add(new THREE.HemisphereLight(0xffffff, 0x2a2420, 0.45));
    const key = new THREE.DirectionalLight(0xffffff, 1.5);
    key.position.set(-0.7, 0.9, 1.3);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xffe8d0, 0.35);
    fill.position.set(0.9, -0.5, 0.7);
    scene.add(fill);
    fit();
    return true;
  }
  // Deixa os dados prontos na placa de vídeo antes da primeira rolagem, um por vez e com folga entre eles:
  // tudo de uma vez congelava a tela por cerca de um segundo logo que a mesa abria.
  async function warmDice() {
    const breath = () => new Promise((r) => idle(r, { timeout: 1500 }));
    // os dados da própria pessoa (cor e tema dela) vêm primeiro: são os que ela vai ver
    const mine = { c1: getDiceColor(), c2: getDiceColor2() };
    const mySkin = skinById(getDiceSkin());
    const make = [];
    [20, 6, 8, 4, 12, 10].forEach((s) => make.push(() => makeDie(s, mine, null, false, mySkin), () => makeDie(s, mine, null, true, mySkin)));
    make.push(() => makeDie(10, mine, 'tens', false, mySkin), () => makeDie(10, mine, 'units', false, mySkin));
    make.push(() => {
      const sh = new THREE.Mesh(unitPlane, new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false, opacity: 0.5 }));
      sh.scale.setScalar(SIZE * 2);
      return sh;
    });
    [4, 6, 8, 10, 12, 20].forEach((s, k) => make.push(() => makeDie(s, { c1: '#8b2b1f', c2: '#1b1b1f' }, null, false, skinById(['sua-cor', 'ouro', 'rubi', 'perola-violeta', 'espaco', 'roxo-turquesa'][k]))));
    // os materiais não são descartados: descartar apagava os shaders recém-compilados
    // (a 1ª rolagem compilava tudo de novo e o WebGL reclamava de "Program object expected")
    warmKeep = [];
    for (const f of make) {
      await breath();
      // rolagem em andamento: ela tem a vez
      while (running || pending || active.length) await new Promise((r) => setTimeout(r, 1000));
      try {
        const d = f();
        if (d.scale.x === 1) d.scale.setScalar(SIZE);
        d.position.set(0, 0, SIZE);
        warmKeep.push(d);
        await renderer.compileAsync(d, camera, scene);
        await breath();
        if (running || pending || active.length || renderer.domElement.style.display !== 'none') continue;
        // desenha um quadro escondido: envia as texturas para a placa de vídeo (compilar só monta os shaders)
        scene.add(d);
        renderer.render(scene, camera);
        scene.remove(d);
      } catch {}
    }
  }
  function fit() {
    buildBox();
    const { pxW, pxH } = frameCamera();
    container.style.width = pxW + 'px';
    container.style.height = pxH + 'px';
    renderer.setSize(pxW, pxH, false);
    renderer.domElement.style.width = pxW + 'px';
    renderer.domElement.style.height = pxH + 'px';
    // a física e a arrumação dos dados usam o tamanho do feltro
    return { w: feltW, h: feltH };
  }
  // prepara o 3D com calma, antes da primeira rolagem
  const idle = window.requestIdleCallback || ((f) => setTimeout(f, 1500));
  // (tudo em passos pequenos e separados, para não travar a tela enquanto aquece)
  let warmTries = 0;
  const prewarm = () => {
    if (renderer) return;
    if (mapEl.clientWidth) sizeTray();
    preloadDiceSounds();
    if (!mapEl.clientWidth || !mapEl.clientHeight) {
      // a mesa ainda não apareceu (tela de entrada, aba escondida): tenta de novo daqui a pouco
      if (warmTries++ < 120) setTimeout(() => idle(prewarm), 1000);
      return;
    }
    if (!init()) return;
    if (!running) renderer.domElement.style.display = 'none';
    warmDice();
  };
  idle(() =>
    loadPhysics().then((C) => {
      // física: uma simulação pequena, para o navegador já otimizar o código antes da 1ª rolagem de verdade
      if (C) idle(() => {
        try {
          simulate([20, 6].map((sides, i) => ({ sides, target: new THREE.Vector2(i * SIZE * 3, 0) })), 800, 600, []).catch(() => {});
        } catch {}
        idle(prewarm);
      });
      else idle(prewarm);
    })
  );
  // áudio: o som dos dados só pode ligar depois de um clique ou tecla; já deixa o motor de som pronto no primeiro gesto
  const primeAudio = () => {
    window.removeEventListener('pointerdown', primeAudio, true);
    window.removeEventListener('keydown', primeAudio, true);
    try {
      if (getAudioSettings().diceSound) {
        const ac = audio();
        if (ac) diceOutput(ac);
      }
    } catch {}
  };
  window.addEventListener('pointerdown', primeAudio, true);
  window.addEventListener('keydown', primeAudio, true);

  // posição (centro do grupo) longe dos dados que ainda estão na mesa
  function pickCenter(offsets, w, h) {
    const others = active.filter((d) => !d.fading).map((d) => d.to);
    const ext = offsets.reduce((m, o) => ({ x: Math.max(m.x, Math.abs(o.x)), y: Math.max(m.y, Math.abs(o.y)) }), { x: 0, y: 0 });
    const mx = Math.max(0, w / 2 - ext.x - SIZE * 1.6);
    const my = Math.max(0, h / 2 - ext.y - SIZE * 1.6);
    if (!others.length) return new THREE.Vector2((Math.random() - 0.5) * Math.min(mx, w * 0.12), -h * 0.05 + (Math.random() - 0.5) * Math.min(my, h * 0.1));
    let best = null;
    let bestScore = -1;
    for (let k = 0; k < 48; k++) {
      const c = new THREE.Vector2((Math.random() * 2 - 1) * mx, (Math.random() * 2 - 1) * my);
      let score = Infinity;
      for (const o of offsets) for (const p of others) score = Math.min(score, Math.hypot(c.x + o.x - p.x, c.y + o.y - p.y));
      score -= Math.hypot(c.x, c.y) * 0.08; // entre dois lugares livres, prefere perto do centro
      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    }
    return best;
  }

  function tick() {
    const now = performance.now();
    let moving = false;
    for (let i = active.length - 1; i >= 0; i--) {
      const d = active[i];
      const age = now - d.t0;
      if (age < 0) {
        moving = true;
        d.obj.visible = d.shadow.visible = false;
        continue;
      }
      d.obj.visible = d.shadow.visible = true;
      const t = clamp01(age / d.dur);
      if (t < 1 || !d.settled) {
        moving = true;
        d.settled = t >= 1;
        if (d.sim) physMotion(d, age);
        else motion(d, t);
      }
      // some devagar depois de um tempo parado
      if (age > d.dur + HOLD_MS) {
        moving = true;
        const k = clamp01(1 - (age - d.dur - HOLD_MS) / FADE_MS);
        if (!d.fading) {
          d.fading = true;
          // números passam a ter material próprio só agora, para sumirem junto com o dado
          d.obj.children.forEach((o) => {
            if (o !== d.obj.children[0]) o.material = o.material.clone();
            o.userData.op0 = o.material.opacity; // opacidade própria (vidro, gelo, descartado)
          });
        }
        d.obj.children.forEach((o) => (o.material.opacity = k * o.userData.op0));
        d.shadow.material.opacity = k * 0.5;
        d.obj.scale.setScalar(SIZE * (0.85 + 0.15 * k));
        if (k <= 0) {
          scene.remove(d.obj);
          scene.remove(d.shadow);
          d.obj.children.forEach((o, n) => n && o.material.dispose());
          d.userMat.dispose();
          d.shadow.material.dispose();
          active.splice(i, 1);
        }
      }
    }
    if (moving) renderer.render(scene, camera);
    if (active.length) requestAnimationFrame(tick);
    else {
      running = false;
      renderer.render(scene, camera);
      renderer.domElement.style.display = 'none';
      if (!pending) tray.classList.remove('on'); // a caixa sai junto com os últimos dados (e não some com uma rolagem a caminho)
    }
  }

  // toca a simulação gravada (com interpolação entre quadros, fica suave mesmo em telas de 120 Hz)
  function physMotion(d, age) {
    const s = d.sim;
    const f = Math.min(s.n - 1, (age / 1000) * FPS);
    const i0 = Math.floor(f);
    const i1 = Math.min(s.n - 1, i0 + 1);
    const k = f - i0;
    const a = i0 * 7;
    const b = i1 * 7;
    const F = s.frames;
    const x = F[a] + (F[b] - F[a]) * k;
    const y = F[a + 1] + (F[b + 1] - F[a + 1]) * k;
    const z = F[a + 2] + (F[b + 2] - F[a + 2]) * k;
    THREE.Quaternion.slerpFlat(qArr, 0, F, a + 3, F, b + 3, k);
    d.obj.quaternion.set(qArr[0], qArr[1], qArr[2], qArr[3]);
    // posição 3D de verdade (a câmera inclinada mostra a altura); a sombra se afasta quanto mais alto está o dado
    const hgt = Math.max(0, (z - s.restZ) / SIZE);
    d.obj.position.set(x, y, z);
    d.obj.scale.setScalar(SIZE);
    d.shadow.position.set(x + hgt * SIZE * 0.55, y - hgt * SIZE * 0.7 - SIZE * 0.12, 0.6);
    d.shadow.scale.setScalar(SIZE * (2.1 + hgt * 0.6));
    d.shadow.material.opacity = 0.5 * (1 - Math.min(0.7, hgt * 0.4));
    // d.to fica com a posição FINAL (as próximas rolagens desviam de onde este dado vai parar)
  }

  // posição (pelo caminho), altura (quiques), rotação (rolando) e sombra de um dado no instante t (0..1)
  function motion(d, t) {
    const e = easeFric(t);
    const seg = pathAt(d.path, d.path.total * e, tmpV, d.obj.quaternion);
    const x = tmpV.x;
    const y = tmpV.y;
    let hgt;
    if (d.style === 'queda') {
      // começa alto e quica cada vez mais baixo enquanto desliza
      hgt = 1.6 * Math.abs(Math.cos(Math.PI * 1.5 * Math.sqrt(t * 1.4))) * Math.pow(1 - t, 1.6);
    } else if (d.style === 'rolar') hgt = 0.1 * Math.abs(Math.sin(Math.PI * 3 * t)) * (1 - t);
    else {
      hgt = d.hop * Math.abs(Math.sin(Math.PI * d.hops * Math.pow(t, 0.7))) * Math.pow(1 - t, 1.7);
      // ricochete: um pulinho quando bate na borda
      if (d.style === 'ricochete' && d.lastSeg != null && d.lastSeg !== seg) d.bumpAt = t;
      if (d.bumpAt != null) hgt += 0.35 * Math.max(0, 1 - (t - d.bumpAt) * 9);
    }
    d.lastSeg = seg;
    d.obj.position.set(x, y, SIZE * 0.85 + hgt * SIZE * 1.4);
    d.obj.scale.setScalar(SIZE);
    // sombra: mais longe e mais fraca quanto mais alto está o dado (luz vem do alto à esquerda)
    d.shadow.position.set(x + hgt * SIZE * 0.6, y - hgt * SIZE * 0.75 - SIZE * 0.12, 0.6);
    d.shadow.scale.setScalar(SIZE * (2.1 + hgt * 0.7));
    d.shadow.material.opacity = 0.5 * (1 - Math.min(0.7, hgt * 0.45));
  }

  return {
    // m = mensagem de rolagem do chat ({ roll, color })
    show(m) {
      if (!m || !m.roll) return;
      if (!mapEl.clientWidth || !mapEl.clientHeight) return; // mesa fora da tela
      const list = diceFromRoll(m.roll);
      if (!list.length) return;
      // caixa do tamanho da rolagem (a mesma grade de arrumação usada abaixo)
      {
        const n0 = list.length;
        const c0 = Math.ceil(Math.sqrt(n0 * 1.6));
        const r0 = Math.ceil(n0 / c0);
        sizeTray(Math.min(c0, n0) * SIZE * 2.6 + SIZE * 3, r0 * SIZE * 2.6 + SIZE * 3);
      }
      tray.classList.add('on');
      if (!init()) return;
      const { w, h } = fit();
      renderer.domElement.style.display = 'block';
      const hex = (v) => /^#[0-9a-f]{6}$/i.test(v || '');
      const col = { c1: hex(m.diceColor) ? m.diceColor : hex(m.color) ? m.color : '#8b2b1f', c2: hex(m.diceColor2) ? m.diceColor2 : '#1b1b1f' };
      const skin = skinById(m.diceSkin);
      const n = list.length;
      // estilo sorteado (evita repetir o anterior)
      const pool = STYLES.filter((s) => s !== lastStyle);
      const style = pool[Math.floor(Math.random() * pool.length)];
      lastStyle = style;
      // arrumação final do grupo: grade levemente bagunçada
      const cols = Math.ceil(Math.sqrt(n * 1.6));
      const gap = SIZE * 2.6;
      const rows = Math.ceil(n / cols);
      const offsets = list.map((_, i) => {
        const r = Math.floor(i / cols);
        const c = i % cols;
        const rowCount = Math.min(cols, n - r * cols);
        return new THREE.Vector2((c - (rowCount - 1) / 2) * gap + (Math.random() - 0.5) * SIZE * 1.4, ((rows - 1) / 2 - r) * gap + (Math.random() - 0.5) * SIZE * 1.4);
      });
      const center = pickCenter(offsets, w, h);
      const now = performance.now();
      // física (calculada no worker): a caixa já aparece; os dados entram assim que o cálculo volta
      if (simWorkerOk || CANNON) {
        const obstacles = active.filter((d) => !d.fading).map((d) => ({ x: d.to.x, y: d.to.y }));
        pending++;
        simulate(list.map((spec, i) => ({ sides: spec.sides, target: new THREE.Vector2().addVectors(center, offsets[i]) })), w, h, obstacles)
          .then((sims) => {
            pending--;
            const t0 = performance.now();
            list.forEach((spec, i) => {
              const sim = sims[i];
              // a face que parou para cima recebe o resultado (troca de lugar com a face que tinha esse número)
              const labels = faceLabels(spec.sides, spec.kind);
              const ri = labels.indexOf(spec.label);
              if (ri >= 0 && ri !== sim.up) [labels[ri], labels[sim.up]] = [labels[sim.up], labels[ri]];
              const obj = makeDie(spec.sides, col, spec.kind, !spec.kept, skin, labels);
              const shadow = new THREE.Mesh(unitPlane, new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false, opacity: 0.5 }));
              obj.visible = shadow.visible = false;
              scene.add(shadow);
              scene.add(obj);
              const last = (sim.n - 1) * 7;
              active.push({ obj, shadow, sim, to: new THREE.Vector2(sim.frames[last], sim.frames[last + 1]), dur: (sim.n / FPS) * 1000, t0, kept: spec.kept, userMat: obj.userData.mat });
            });
            tray.classList.add('on');
            tray.dataset.dice = active.length; // quantos dados estão na caixa (útil para testes)
            renderer.domElement.style.display = 'block';
            // som gravado de verdade, começando no instante da primeira batida calculada pela física
            playRecordedRoll(list, sims[0] && sims[0].hits && sims[0].hits.length ? sims[0].hits[0] : 0.15);
            if (!running) {
              running = true;
              requestAnimationFrame(tick);
            }
          })
          .catch((e) => {
            pending--;
            console.warn('Física dos dados falhou; usando a animação simples', e);
            simple();
          });
        return;
      }
      loadPhysics();
      simple();
      // animação simples (sem física): caminhos desenhados à mão
      function simple() {
      const now = performance.now();
      const side = Math.random() < 0.5 ? -1 : 1;
      // ponto de entrada comum do grupo (cada dado varia um pouco)
      const W2 = w / 2 + SIZE * 2;
      const H2 = h / 2 + SIZE * 2;
      const corner = new THREE.Vector2(side * W2, -H2 + Math.random() * h * 0.25);
      list.forEach((spec, i) => {
        const obj = makeDie(spec.sides, col, spec.kind, !spec.kept, skin);
        const to = new THREE.Vector2().addVectors(center, offsets[i]);
        const jit = () => (Math.random() - 0.5) * SIZE * 2.5;
        let pts;
        let curve = (Math.random() - 0.5) * SIZE * 1.6;
        if (style === 'arremesso') {
          pts = [new THREE.Vector2(side * W2, center.y + (Math.random() - 0.5) * h * 0.55), to];
        } else if (style === 'ricochete') {
          // bate na borda do outro lado (um pouco além do destino) e volta
          const wallX = -side * (w / 2 - SIZE * 1.3);
          const wallY = to.y + (Math.random() - 0.3) * h * 0.25;
          pts = [new THREE.Vector2(corner.x + jit() * 0.4, corner.y + jit()), new THREE.Vector2(wallX, Math.max(-h / 2 + SIZE, Math.min(h / 2 - SIZE, wallY))), to];
          curve *= 0.5;
        } else if (style === 'rolar') {
          pts = [new THREE.Vector2(to.x + (Math.random() - 0.5) * w * 0.45, -H2 - Math.random() * 40), to];
          curve *= 0.6;
        } else if (style === 'queda') {
          // cai longe do lugar e desliza até ele
          const ang = Math.random() * Math.PI * 2;
          const r = Math.min(w, h) * (0.22 + Math.random() * 0.12);
          pts = [new THREE.Vector2(to.x + Math.cos(ang) * r, to.y + Math.sin(ang) * r), to];
        } else {
          // varrida: entra pelo alto num arco largo
          pts = [new THREE.Vector2(side * (w * 0.3) + jit(), H2 + Math.random() * 40), to];
          curve = side * SIZE * (4 + Math.random() * 2);
        }
        const path = buildPath(pts, curve, targetQuat(obj, spec.label));
        const sm = new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false, opacity: 0.5 });
        const shadow = new THREE.Mesh(unitPlane, sm);
        obj.visible = shadow.visible = false;
        scene.add(shadow);
        scene.add(obj);
        // duração conforme o tamanho do caminho (mais longe, mais tempo, sem ficar lento)
        const dur = Math.max(1400, Math.min(2600, 900 + path.total * 1.15)) + Math.random() * 150;
        active.push({
          obj, shadow, style, path, to, dur, t0: now + i * 55, kept: spec.kept, userMat: obj.userData.mat,
          hop: style === 'varrida' ? 0.45 : 0.55, hops: 2 + Math.floor(Math.random() * 2)
        });
      });
      playRollSound(n);
      tray.classList.add('on');
      renderer.domElement.style.display = 'block';
      if (!running) {
        running = true;
        requestAnimationFrame(tick);
      }
      }
    }
  };
}
