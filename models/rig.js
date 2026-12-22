import * as T from 'three'

// Kinematics shared by the soldier and the undead: two-bone limb IK, chain
// transforms and keyframed action envelopes. Nothing here allocates per call.

const { clamp } = T.MathUtils
const X = new T.Vector3(1, 0, 0)
const dir = new T.Vector3(), side = new T.Vector3(), upper = new T.Vector3()
const ax = new T.Vector3(), ay = new T.Vector3(), az = new T.Vector3()
const basis = new T.Matrix4(), frame = new T.Quaternion(), inverse = new T.Quaternion()

// Bones hang along -Y and hinge about local +X. bend = +1 folds the lower
// segment forward (elbow), -1 folds it back (knee). Vectors are in a common
// frame F; parentQ is the upper bone's parent orientation in F. Returns the
// lower segment's orientation in F in `out`.
export function limb(top, low, parentQ, start, target, pole, a, b, bend, out) {
  dir.subVectors(target, start)
  let d = dir.length()
  if (d < 1e-5) dir.set(0, -1, 0)
  else dir.multiplyScalar(1 / d)
  d = clamp(d, Math.abs(a - b) + 1e-3, a + b - 1e-4)
  side.copy(pole).addScaledVector(dir, -pole.dot(dir))
  if (side.lengthSq() < 1e-8) side.set(0, 0, bend > 0 ? 1 : -1).addScaledVector(dir, -dir.z)
  side.normalize()
  const cosA = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1)
  upper.copy(dir).multiplyScalar(cosA).addScaledVector(side, Math.sqrt(1 - cosA * cosA))
  ax.crossVectors(dir, side).multiplyScalar(-bend).normalize()
  ay.copy(upper).negate()
  az.crossVectors(ax, ay)
  frame.setFromRotationMatrix(basis.makeBasis(ax, ay, az))
  top.quaternion.copy(inverse.copy(parentQ).invert().multiply(frame))
  const cosG = clamp((a * a + b * b - d * d) / (2 * a * b), -1, 1)
  low.quaternion.setFromAxisAngle(X, bend * (Math.PI - Math.acos(cosG)))
  if (out) out.copy(frame).multiply(low.quaternion)
  return out
}

// Orient `bone` so its frame-F orientation is `wanted`, given its parent's.
export function orient(bone, parentQ, wanted) {
  bone.quaternion.copy(inverse.copy(parentQ).invert().multiply(wanted))
}

// Local matrix and orientation of a chain, root first, relative to the first parent.
export function chain(bones, matrix, quaternion) {
  matrix.identity()
  quaternion.identity()
  for (const bone of bones) {
    bone.updateMatrix()
    matrix.multiply(bone.matrix)
    quaternion.multiply(bone.quaternion)
  }
}

export const ease = t => t * t * (3 - 2 * t)
export const easeIn = t => t * t
export const easeOut = t => 1 - (1 - t) * (1 - t)
const curves = { s: ease, in: easeIn, out: easeOut, linear: t => t }

// Keyframed envelope: keys are [time, value, curve into this key]. Values may
// be numbers or arrays; arrays write into `out`. `first` replaces the first
// key's value, so a clip can start from wherever the body is.
export function track(t, keys, out, first) {
  let i = 1
  while (i < keys.length - 1 && t > keys[i][0]) i++
  const [t0] = keys[i - 1], [t1, v1, curve = 's'] = keys[i]
  const v0 = i === 1 && first !== undefined ? first : keys[i - 1][1]
  const u = curves[curve](clamp((t - t0) / Math.max(t1 - t0, 1e-6), 0, 1))
  if (typeof v0 === 'number') return v0 + (v1 - v0) * u
  for (let k = 0; k < v0.length; k++) out[k] = v0[k] + (v1[k] - v0[k]) * u
  return out
}

// Pivot `object` by `angle` about the X axis through `point` (in its parent).
const turn = new T.Quaternion(), offset = new T.Vector3()
export function hingeX(object, point, angle, extra = 0) {
  turn.setFromAxisAngle(X, angle)
  object.quaternion.copy(turn)
  offset.copy(point).applyQuaternion(turn)
  object.position.copy(point).sub(offset)
  object.position.y += extra
}
