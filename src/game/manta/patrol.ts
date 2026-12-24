import { Vector3 } from 'three/webgpu';
import { ease, sites } from './route';

const { sin, cos, PI } = Math;
export const lap = 42;
export const feeding = new Vector3(-538, 0, 199);

// Both paths meet at the landing with the same tangent. Ease the tighter turns.
export function patrol(site: number, time: number, rider = false) {
  const eight = Math.floor(time / lap) % 2, a = time * 2 * PI / lap;
  const b = a - .13 * sin(2 * a);
  const x = eight ? 5.7 * sin(2 * b) : 8.6 * sin(b);
  const z = 8.1 * (1 - cos(b));
  const dx = eight ? 11.4 * cos(2 * b) : 8.6 * cos(b), dz = 8.1 * sin(b);
  const bank = eight ? cos(b) : 1;
  const p = sites[site].clone();
  p.x += x; p.z += z;
  p.y += .17 * sin(a * 3) - .59 * sin(b) ** 2;
  let pitch = -.062 * sin(2 * b), roll = (.085 + .063 * sin(3 * b)) * bank;
  // One backward feeding loop per pair of laps, only over the deep end.
  const u = (time % (2 * lap)) - lap / 2;
  const feed = rider ? 0 : 1 - ease(4.8, 10, Math.abs(u));
  if (feed > 0) {
    const angle = 2 * PI * ease(-5, 5, u);
    pitch += angle;
    p.y += feed * (-2.92 - 1.08 * cos(angle));
    p.x += feed * (x * -.89 - 1.68 * sin(angle));
    roll *= 1 - feed;
  }
  const yaw = Math.atan2(-dx, -dz);
  return { p, yaw, pitch, roll, feed };
}

export function circle(t: number) {
  const a = t * 2 * PI / 32;
  const p = feeding.clone();
  p.x += 5.16 * sin(a); p.z -= 4.8 * cos(a);
  const roll = 2 * PI * ease(.28, .72, (t / 32) % 1);
  p.y = -.73 - .07 * (1 - cos(a)) - 3.31 * sin(roll) ** 2;
  return { p, yaw: Math.atan2(-5.16 * cos(a), -4.8 * sin(a)), pitch: -.14 * sin(a) + .16 * (1 - cos(a)), roll: roll - .18 };
}
