import * as T from 'three'

// Assemble static props once, one indexed buffer per material. Use world
// texture scale on architectural faces so patterns stay aligned at seams.
export function builder(group) {
  const batches = new Map()
  const cube = new T.BoxGeometry(), quad = new T.PlaneGeometry()
  const transform = new T.Matrix4(), normalMatrix = new T.Matrix3(), local = new T.Matrix4()
  const point = new T.Vector3(), n = new T.Vector3(), tint = new T.Color()
  const q = new T.Quaternion(), up = new T.Vector3(0, 1, 0)
  const cylinders = new Map()
  let basis = new T.Matrix4(), level = 0
  function frame(x, y, z, yaw, fn, tilt = 0) {
    const parent = basis
    const m = new T.Matrix4().makeRotationFromEuler(new T.Euler(tilt, yaw, 0, 'YXZ'))
    basis = parent.clone().multiply(m.setPosition(x, y, z))
    fn()
    basis = parent
  }
  function put(geo, mat, color, x, y, z, w = 1, h = 1, d = 1, rotation, uv) {
    let data = batches.get(mat)
    if (!data) {
      data = { position: [], normal: [], uv: [], color: [], index: [] }
      batches.set(mat, data)
    }
    if (rotation) local.makeRotationFromQuaternion(rotation)
    else local.identity()
    local.scale(point.set(w,h,d)).setPosition(x,y,z)
    transform.multiplyMatrices(basis,local)
    normalMatrix.getNormalMatrix(transform)
    tint.set(color)
    const start = data.position.length / 3
    const a = geo.attributes, scale = mat.userData.metres
    for (let i = 0; i < a.position.count; i++) {
      point.fromBufferAttribute(a.position,i).applyMatrix4(transform)
      n.fromBufferAttribute(a.normal,i).applyNormalMatrix(normalMatrix)
      data.position.push(point.x,point.y,point.z)
      data.normal.push(n.x,n.y,n.z)
      // Contact darkening on the bottom edge of objects, above the current floor level.
      const rise = point.y - level
      const shade = !uv && rise < 1.4 ? 0.52 + Math.max(rise,0) * 0.34 : 1
      data.color.push(tint.r*shade,tint.g*shade,tint.b*shade)
      if (scale) {
        const u = Math.abs(n.x) > 0.5 ? -point.z * Math.sign(n.x) : point.x
        data.uv.push(u / scale, (Math.abs(n.y) > 0.5 ? point.z : point.y) / scale)
      } else {
        const u = a.uv.getX(i), v = a.uv.getY(i)
        if (uv) data.uv.push(uv[0]+u*uv[2], uv[1]+v*uv[3])
        else data.uv.push(u,v)
      }
    }
    if (geo.index) {
      for (const idx of geo.index.array) data.index.push(start+idx)
    } else {
      for (let i = 0; i < a.position.count; i++) data.index.push(start+i)
    }
  }
  function box(mat, color, x,y,z, w,h,d) {
    put(cube,mat,color,x,y,z,w,h,d)
  }
  function pipe(mat, color, a, b, radius, sides=8) {
    if (!cylinders.has(sides)) cylinders.set(sides,new T.CylinderGeometry(1,1,1,sides))
    const length = point.subVectors(b,a).length()
    q.setFromUnitVectors(up,point.normalize())
    put(cylinders.get(sides),mat,color,(a.x+b.x)/2,(a.y+b.y)/2,(a.z+b.z)/2,radius,length,radius,q)
  }
  function finish() {
    for (const [mat,data] of batches) {
      const g = new T.BufferGeometry()
      for (const name of ['position','normal','uv','color']) {
        g.setAttribute(name,new T.Float32BufferAttribute(data[name],name==='uv'?2:3))
      }
      g.setIndex(data.index)
      const mesh = new T.Mesh(g,mat)
      mesh.castShadow = mat.userData.casts !== false
      mesh.receiveShadow = !mat.isMeshBasicMaterial
      group.add(mesh)
    }
    batches.clear()
  }
  // Multi-level maps set the floor height that contact shading is measured from.
  const setLevel = y => { level = y }
  return { frame, box, put, pipe, quad, finish, setLevel }
}

export function canvas2d(w,h) {
  const canvas = document.createElement('canvas')
  canvas.width=w
  canvas.height=h
  return canvas.getContext('2d')
}

export function graphicAtlas(put,quad) {
  const c = canvas2d(2048,2048)
  const map = new T.CanvasTexture(c.canvas)
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=4
  const ink = new T.MeshLambertMaterial({map, vertexColors:true, alphaTest:0.38})
  ink.userData.casts=false
  const entries = new Map()
  return (label,x,y,z,w,h,fg='#fffef2',bg='') => {
    const key = label+fg+bg
    if (!entries.has(key)) {
      const id = entries.size, u = id % 4 * 512, v = (id >> 2) * 256
      if (id >= 32) throw new Error('Sign atlas overflow')
      c.save()
      c.translate(u,v)
      if (label==='hazard') {
        c.fillStyle='#181d20'
        c.fillRect(0,0,512,256)
        c.beginPath()
        c.rect(0,0,512,256)
        c.clip()
        c.transform(1,0,-0.15,1,0,0)
        c.fillStyle='#ffbd39'
        for (let k=0;k<12;k++) c.fillRect(k*52,0,26,256)
      } else {
        if (bg) { c.fillStyle=bg; c.fillRect(0,0,512,256) }
        c.fillStyle=fg
        c.font='900 240px Arial, sans-serif'
        c.textAlign='center'
        c.textBaseline='middle'
        c.scale(456/c.measureText(label).width,1)
        c.fillText(label,256*c.measureText(label).width/456,142)
      }
      c.restore()
      entries.set(key,[(u+3)/2048,1-(v+253)/2048,506/2048,250/2048])
    }
    put(quad,ink,0xffffff,x,y,z,w,h,1,null,entries.get(key))
  }
}
