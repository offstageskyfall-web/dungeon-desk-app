// Física dos dados (cannon-es), sem desenho: roda num worker para a tela não travar enquanto calcula
// (com muitos dados num aparelho fraco, o cálculo levava segundos). Também roda na página, se não houver worker.
export const SIZE = 36; // raio aproximado de cada dado, em px (igual ao de dice3d.js)
const G = 3200; // gravidade em px/s² (um pouco "câmera lenta", para dar tempo de ver os dados rolando)
const PHYS_STYLES = ['mao', 'mao', 'mao', 'queda'];
export const P = { fric: 0.55, rest: 0.25, wall: 0.4, ld: 0.25, ad: 0.3, k: 30, v0: 90, vmax: 1300, ang: 0.6 };
// specs: [{ sides, target: { x, y } }] • obstacles: [{ x, y }] dados de outras rolagens ainda na caixa
export function simulateWorld(C, specs, w, h, obstacles, hulls) {
  // hulls: { [lados]: { verts: [[x,y,z]...], faces: [[i...]...] } } (forma de cada dado, tamanho 1)
  const shapeCache = {};
  const hullShape = (sides) => shapeCache[sides] || (shapeCache[sides] = new C.ConvexPolyhedron({ vertices: hulls[sides].verts.map((v) => new C.Vec3(v[0] * SIZE, v[1] * SIZE, v[2] * SIZE)), faces: hulls[sides].faces.map((f) => f.slice()) }));
  // muitos dados: menos iterações do solver (o custo cresce rápido com o número de contatos)
  const n = specs.length;
  const world = new C.World({ gravity: new C.Vec3(0, 0, -G) });
  world.broadphase = new C.SAPBroadphase(world);
  world.allowSleep = true;
  world.solver.iterations = n > 16 ? 7 : n > 8 ? 9 : 12;
  const mDie = new C.Material('dado');
  const mFloor = new C.Material('chao');
  const mWall = new C.Material('borda');
  // feltro: segura e abafa (os dados param onde caem, em vez de deslizar até a parede)
  world.addContactMaterial(new C.ContactMaterial(mDie, mFloor, { friction: P.fric, restitution: P.rest }));
  world.addContactMaterial(new C.ContactMaterial(mDie, mDie, { friction: 0.12, restitution: 0.45 }));
  world.addContactMaterial(new C.ContactMaterial(mDie, mWall, { friction: 0.1, restitution: P.wall }));
  world.addBody(new C.Body({ mass: 0, material: mFloor, shape: new C.Plane() }));
  const mx = w / 2 - SIZE * 0.8;
  const my = h / 2 - SIZE * 0.8;
  const wall = (nx, ny, px, py) => {
    const b = new C.Body({ mass: 0, material: mWall, shape: new C.Plane() });
    b.quaternion.setFromVectors(new C.Vec3(0, 0, 1), new C.Vec3(nx, ny, 0));
    b.position.set(px, py, 0);
    world.addBody(b);
  };
  wall(1, 0, -mx, 0);
  wall(-1, 0, mx, 0);
  wall(0, 1, 0, -my);
  wall(0, -1, 0, my);
  for (const o of obstacles) {
    // coluna alta (e não esfera): o dado novo bate de lado e não consegue parar em cima do outro
    const b = new C.Body({ mass: 0, material: mDie, shape: new C.Box(new C.Vec3(SIZE * 0.75, SIZE * 0.75, SIZE * 12)) });
    b.position.set(o.x, o.y, SIZE * 12);
    world.addBody(b);
  }
  // De onde vem a mão: um ponto sorteado em qualquer lado da caixa (ou de cima, soltando os dados)
  const style = P.style || PHYS_STYLES[Math.floor(Math.random() * PHYS_STYLES.length)];
  const cl = (v, m) => Math.max(-m, Math.min(m, v));
  const edge = Math.floor(Math.random() * 4); // 0 esquerda, 1 direita, 2 baixo (perto de quem olha), 3 fundo
  const nx = edge === 0 ? 1 : edge === 1 ? -1 : 0; // direção para dentro da caixa
  const ny = edge === 2 ? 1 : edge === 3 ? -1 : 0;
  const along = (Math.random() - 0.5) * 1.2; // posição ao longo do lado (-0.6..0.6 do comprimento)
  const ex = nx ? -nx * (mx - SIZE * 1.2) : along * mx;
  const ey = ny ? -ny * (my - SIZE * 1.2) : along * my;
  // os dados saem da mão como um punhado: grade 3D compacta, sem um dado dentro do outro
  const per = Math.max(1, Math.min(4, Math.ceil(Math.sqrt(specs.length))));
  const order = specs.map((_, i) => i).sort(() => Math.random() - 0.5);
  const bodies = specs.map((sp, i) => {
    const b = new C.Body({ mass: 1, material: mDie, shape: hullShape(sp.sides), linearDamping: P.ld, angularDamping: P.ad, allowSleep: true, sleepSpeedLimit: 7, sleepTimeLimit: 0.25 });
    const tg = sp.target;
    const k = order[i];
    let sx;
    let sy;
    let sz;
    if (style === 'queda') {
      // soltos do alto, um pouco ao lado do lugar onde vão parar
      sx = cl(tg.x + (Math.random() - 0.5) * SIZE * 2.4, mx - SIZE);
      sy = cl(tg.y + (Math.random() - 0.5) * SIZE * 2.4, my - SIZE);
      sz = SIZE * (4 + Math.random() * 2) + k * SIZE * 0.6;
    } else {
      const col = (k % per) - (per - 1) / 2;
      const layer = Math.floor(k / per);
      const gap = SIZE * 2.15;
      // ao longo do lado, com fileiras para dentro e camadas para cima quando são muitos
      const row = layer % 2;
      const lvl = Math.floor(layer / 2);
      sx = cl(ex + (ny ? col * gap : 0) + nx * row * gap + (Math.random() - 0.5) * SIZE * 0.3, mx - SIZE);
      sy = cl(ey + (nx ? col * gap : 0) + ny * row * gap + (Math.random() - 0.5) * SIZE * 0.3, my - SIZE);
      sz = SIZE * (1.6 + Math.random() * 0.6) + lvl * gap;
    }
    b.position.set(sx, sy, sz);
    const dx = tg.x - sx;
    const dy = tg.y - sy;
    const dist = Math.hypot(dx, dy) || 1;
    // força sorteada para cada dado (uns vão mais longe que outros) e direção um pouco torta: o grupo se espalha
    const speed = style === 'queda' ? 80 + Math.random() * 160 : Math.min(P.vmax, P.k * Math.sqrt(dist) + P.v0) * (0.8 + Math.random() * 0.4);
    const ang = Math.atan2(dy, dx) + (Math.random() - 0.5) * P.ang;
    b.velocity.set(Math.cos(ang) * speed, Math.sin(ang) * speed, style === 'queda' ? 0 : 120 + Math.random() * 260);
    b.quaternion.setFromEuler(Math.random() * 6.3, Math.random() * 6.3, Math.random() * 6.3);
    const av = () => (Math.random() - 0.5) * 2 * (9 + Math.random() * 7);
    b.angularVelocity.set(av(), av(), av() * 0.5);
    world.addBody(b);
    return b;
  });
  // batidas (para o som acompanhar o que se vê): [tempo s, tipo 0 feltro / 1 parede / 2 outro dado, velocidade]
  const hits = [];
  let stepT = 0;
  bodies.forEach((b, i) => {
    let last = -1;
    b.addEventListener('collide', (e) => {
      const o = e.body;
      const j = bodies.indexOf(o);
      if (j >= 0 && j < i) return; // dado com dado: conta uma vez só
      const v = Math.abs(e.contact.getImpactVelocityAlongNormal());
      const kind = o.material === mFloor ? 0 : o.material === mWall ? 1 : 2;
      if (v < (kind === 0 ? 22 : 35)) return; // encostos sem força não fazem som
      if (stepT - last < 0.03) return; // o mesmo choque gera vários contatos seguidos
      last = stepT;
      hits.push(stepT, kind, v);
    });
  });
  const frames = bodies.map(() => []);
  const dt = 1 / 120;
  let still = 0;
  for (let step = 0; step < 120 * 7; step++) {
    stepT = step * dt;
    world.step(dt);
    if (step % 2 === 0) {
      bodies.forEach((b, i) => frames[i].push(b.position.x, b.position.y, b.position.z, b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w));
    }
    const asleep = bodies.every((b) => b.sleepState === C.Body.SLEEPING || (b.velocity.lengthSquared() < 9 && b.angularVelocity.lengthSquared() < 0.02));
    still = asleep ? still + 1 : 0;
    if (still > 24) break;
  }
  const out = frames.map((f) => {
    const n2 = f.length / 7;
    const last = (n2 - 1) * 7;
    return { frames: new Float32Array(f), n: n2, q: [f[last + 3], f[last + 4], f[last + 5], f[last + 6]], restZ: f[last + 2] };
  });
  if (out.length) out[0].hits = hits; // as batidas da rolagem inteira vão junto do primeiro dado
  return out;
}
