export function cameraRelativeMovement(horizontal, vertical, cameraForward, fallbackYaw = 0) {
  const horizontalLength = Math.hypot(cameraForward?.x ?? NaN, cameraForward?.z ?? NaN)
  const yaw = Number.isFinite(fallbackYaw) ? fallbackYaw : 0
  const forwardX = Number.isFinite(horizontalLength) && horizontalLength > 1e-6 ? cameraForward.x / horizontalLength : -Math.sin(yaw)
  const forwardY = Number.isFinite(horizontalLength) && horizontalLength > 1e-6 ? cameraForward.z / horizontalLength : -Math.cos(yaw)
  const moveX = horizontal * -forwardY - vertical * forwardX
  const moveY = horizontal * forwardX - vertical * forwardY
  const scale = Math.max(1, Math.hypot(moveX, moveY))
  return { moveX: moveX / scale, moveY: moveY / scale }
}