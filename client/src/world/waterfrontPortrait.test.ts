import { Vector3 } from 'three';
import { expect, it } from 'vitest';
import { frameWaterfrontParty } from './waterfrontPortrait';

it.each([1, 2, 6, 12, 20])('frames all %i fans with the quay sign in a landscape ticket', count => {
  const quayX = 2.45;
  const { camera, poses } = frameWaterfrontParty(count, quayX);
  expect(poses).toHaveLength(count);
  const points = [new Vector3(quayX - 2.65, 0.25, 64.88), new Vector3(quayX + 2.65, 1.01, 64.88)];
  for (const { x, z, yaw } of poses) {
    points.push(new Vector3(x - 0.6, 0.1, z), new Vector3(x + 0.6, 2.1, z));
    expect(yaw).toBeCloseTo(Math.atan2(camera.position.x - x, camera.position.z - z));
  }
  for (const point of points) {
    point.project(camera);
    expect(Math.abs(point.x)).toBeLessThan(1);
    expect(Math.abs(point.y)).toBeLessThan(1);
    expect(point.z).toBeLessThan(1);
  }
});
