export interface StadiumGoal {
  id: 'near' | 'far';
  x: number;
  z: number;
  /** Points out of the pitch, into the net. */
  direction: 1 | -1;
  width: number;
  height: number;
  depth: number;
  postRadius: number;
}

export const PITCH_SURFACE_Y = 0.065;

export function createGoals(x: number, nearZ: number, farZ: number): StadiumGoal[] {
  return [
    { id: 'near', x, z: nearZ, direction: 1 },
    { id: 'far', x, z: farZ, direction: -1 },
  ].map(goal => ({ ...goal, width: 7.32, height: 2.44, depth: 2, postRadius: 0.06 })) as StadiumGoal[];
}

/** Open at the front: the two side nets and back net are continuous surfaces. */
export function goalObstacles(goal: StadiumGoal): number[][] {
  const half = goal.width / 2 + goal.postRadius;
  return [
    ...[-1, 1].flatMap(side => [
      [goal.x + side * half, goal.z, goal.postRadius, goal.postRadius],
      [goal.x + side * half, goal.z + goal.direction * goal.depth / 2, 0.025, goal.depth / 2],
    ]),
    [goal.x, goal.z + goal.direction * goal.depth, half + 0.025, 0.025],
  ];
}
