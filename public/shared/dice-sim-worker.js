// Worker da física dos dados: recebe as rolagens, devolve os quadros gravados (sem travar a tela)
import * as C from '/vendor/cannon-es.js';
import { simulateWorld } from './dice-sim.js';

self.onmessage = (e) => {
  const { id, specs, w, h, obstacles, hulls } = e.data;
  try {
    const sims = simulateWorld(C, specs, w, h, obstacles, hulls);
    self.postMessage({ id, sims }, sims.map((x) => x.frames.buffer));
  } catch (err) {
    self.postMessage({ id, error: String(err) });
  }
};
