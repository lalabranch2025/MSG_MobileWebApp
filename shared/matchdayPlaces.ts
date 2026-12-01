/** The waterfront photo spot: where the memory ticket is taken and where the hub guides fans. */
export const MEMORY_SPOT = { x: 5, z: 61, label: '수변 포토존' }
export const PHOTO_GROUP_RADIUS = 8
export const PLAZA_PHOTOGRAPHER = {
  id: 'waterfront-photographer', role: 'photographer', label: '수변 사진사',
  x: 3, z: 58, yaw: Math.atan2(MEMORY_SPOT.x - 3, MEMORY_SPOT.z - 58),
} as const
