import * as T from 'three'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'

/**
 * Shared character shading and rigid skinning for 貓哥部隊's procedural bodies.
 *
 * characterMaterial(params?)  Vertex-coloured Lambert plus a view-dependent rim
 *   term, stronger on upward-facing surfaces, so dark silhouettes still read
 *   against dark backgrounds. All instances share one program and the `rim`
 *   uniforms. Make one per template (skinned and rigid meshes need separate
 *   instances), never one per player.
 * glowMaterial(intensity = 3)  Unlit vertex colours pushed above white for eyes,
 *   lamps and lenses. The tone curve rolls them off on every tier; 'high' blooms them.
 * setLook(mapId)               Sets the rim for a map: a faint warm sky rim by
 *   day, a cool moonlit rim in the crypt.
 * rim                          { color, strength, power } uniforms, shared by reference.
 * rigidSkin(root, bones)       Returns { add(bone, geometry, layer = 0), build(materials) }.
 *   Author each piece in its bone's local frame (metres), as for a mesh parented
 *   to that joint. build() merges everything into one SkinnedMesh under root,
 *   bound rigidly (weight 1) to the bones: one draw call per material layer.
 * cloneRig(template)           Clones a template and rebinds every SkinnedMesh to the
 *   clone's own bones. Geometry and materials stay shared.
 * releaseRig(root)             Frees the bone textures a clone owns. Call on dispose.
 * freeTemplate(root)           Frees a template's geometry, materials and maps.
 */

export const rim = {
  color: { value: new T.Color(1, 0.93, 0.82) },
  strength: { value: 0.2 },
  power: { value: 3 },
}

const looks = {
  satellite: [0xfff0d8, 0.22, 3.2],
  nerve: [0xdff0ff, 0.24, 3.2],
  peng: [0xfff4e0, 0.2, 3.2],
  crypt: [0x93a8d8, 0.3, 2.8],
}

export function setLook(mapId) {
  const [color, strength, power] = looks[mapId] || looks.satellite
  rim.color.value.setHex(color)
  rim.strength.value = strength
  rim.power.value = power
}

function shade(shader) {
  shader.uniforms.rimColor = rim.color
  shader.uniforms.rimStrength = rim.strength
  shader.uniforms.rimPower = rim.power
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform vec3 rimColor;\nuniform float rimStrength, rimPower;')
    .replace('#include <opaque_fragment>', /* glsl */`
      {
        float facing = saturate( dot( normal, normalize( vViewPosition ) ) );
        float edge = pow( 1.0 - facing, rimPower ) * ( 0.55 + 0.45 * saturate( normal.y * 0.5 + 0.5 ) );
        outgoingLight += rimColor * rimStrength * edge * ( 0.3 + 0.7 * diffuseColor.rgb );
      }
      #include <opaque_fragment>`)
}
const key = () => 'character-rim-1'

export function characterMaterial(params = {}) {
  const material = new T.MeshLambertMaterial({ vertexColors: true, ...params })
  material.onBeforeCompile = shade
  material.customProgramCacheKey = key
  return material
}

export function glowMaterial(intensity = 3) {
  const material = new T.MeshBasicMaterial({ vertexColors: true, fog: false })
  material.color.setScalar(intensity)
  return material
}

const scratch = new T.Matrix4()
export function rigidSkin(root, bones) {
  const layers = []
  return {
    add(bone, geometry, layer = 0) {
      ;(layers[layer] ||= []).push([bone, geometry])
    },
    build(materials) {
      root.updateMatrixWorld(true)
      const inverse = root.matrixWorld.clone().invert()
      const index = new Map(bones.map((b, i) => [b, i]))
      const merged = []
      for (const list of layers) {
        if (!list?.length) continue
        const parts = list.map(([bone, geometry]) => {
          geometry.applyMatrix4(scratch.multiplyMatrices(inverse, bone.matrixWorld))
          const n = geometry.attributes.position.count, i = index.get(bone)
          const skinIndex = new Uint16Array(n * 4), skinWeight = new Float32Array(n * 4)
          for (let v = 0; v < n; v++) {
            skinIndex[v * 4] = i
            skinWeight[v * 4] = 1
          }
          geometry.setAttribute('skinIndex', new T.Uint16BufferAttribute(skinIndex, 4))
          geometry.setAttribute('skinWeight', new T.Float32BufferAttribute(skinWeight, 4))
          return geometry
        })
        merged.push(mergeGeometries(parts))
        parts.forEach(g => g.dispose())
      }
      const joined = merged.length > 1 ? mergeGeometries(merged, true) : merged[0]
      if (merged.length > 1) merged.forEach(g => g.dispose())
      // Shared vertices: each one is skinned and lit once instead of per face.
      const geometry = mergeVertices(joined)
      joined.dispose()
      const mesh = new T.SkinnedMesh(geometry, merged.length > 1 ? materials : materials[0] ?? materials)
      mesh.name = 'skin'
      root.add(mesh)
      mesh.bind(new T.Skeleton(bones))
      // Generous fixed bounds: covers every pose, including lying flat.
      mesh.boundingSphere = new T.Sphere(new T.Vector3(0, 0.8, 0), 2.3)
      return mesh
    },
  }
}

export function cloneRig(template) {
  const root = template.clone()
  root.traverse(o => {
    if (!o.isSkinnedMesh) return
    const bones = o.skeleton.bones.map(b => root.getObjectByName(b.name))
    o.bind(new T.Skeleton(bones, o.skeleton.boneInverses), o.bindMatrix)
    o.boundingSphere = template.getObjectByName(o.name)?.boundingSphere?.clone() ?? null
  })
  return root
}

export function releaseRig(root) {
  root.traverse(o => { if (o.isSkinnedMesh) o.skeleton.dispose() })
}

// Frees everything a template owns: geometry, materials (arrays too) and maps.
export function freeTemplate(root) {
  const owned = new Set()
  root.traverse(o => {
    if (o.isSkinnedMesh) o.skeleton.dispose()
    if (!o.isMesh) return
    owned.add(o.geometry)
    for (const m of [o.material].flat()) {
      owned.add(m)
      if (m.map) owned.add(m.map)
    }
  })
  for (const resource of owned) resource.dispose()
}
