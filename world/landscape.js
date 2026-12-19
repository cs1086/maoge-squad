import * as T from 'three'
import { canvas2d } from './batch.js'

export function surface(name) {
  const tex = new T.TextureLoader().load(new URL('./'+name+'.jpg',import.meta.url).href)
  tex.colorSpace = name.endsWith('_normal') ? T.NoColorSpace : T.SRGBColorSpace
  tex.wrapS=tex.wrapT=T.RepeatWrapping
  tex.anisotropy=4
  return tex
}

export function lighting(group,scene,renderer,ice,coast=false) {
  const sun = new T.DirectionalLight(ice?0xfff8eb:0xffdda8,ice?2.7:3.65)
  sun.position.set(ice?40:-43,ice?53:42,28)
  if(coast) {
    sun.color.set(0xfff1d2)
    sun.position.set(38,62,32)
    sun.intensity=3.35
  }
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFShadowMap
  sun.castShadow=true
  Object.assign(sun.shadow.camera,{left:-56,right:56,bottom:-43,top:43,near:1,far:145})
  sun.shadow.camera.updateProjectionMatrix()
  const size = Math.min(renderer.capabilities.maxTextureSize, innerWidth<850?2048:3072)
  sun.shadow.mapSize.set(size,size)
  sun.shadow.bias=-0.00027
  sun.shadow.normalBias=0.045
  sun.shadow.radius=1.6
  sun.shadow.autoUpdate=false
  sun.shadow.needsUpdate=true
  const dome = new T.HemisphereLight(ice?0xb7deff:0xb4d6ff,ice?0x7298ae:0xd9ba99,ice?2.1:1.9)
  group.add(sun,dome)
  const haze = new T.Color(coast?0xc5efff:ice?0xd3e8ef:0xf6e6cf)
  scene.fog=new T.FogExp2(haze,ice?0.0115:0.0088)
  // A noise field projected onto two cloud layers. Drawing at the far
  // plane avoids shading the sky behind opaque building geometry.
  const pixels = new Uint8Array(256*256)
  for (let i=0,s=6639;i<pixels.length;i++) {
    s=(Math.imul(1664525,s)+1013904223)>>>0
    pixels[i]=s>>>24
  }
  const noise = new T.DataTexture(pixels,256,256,T.RedFormat)
  noise.generateMipmaps=true
  noise.magFilter=T.LinearFilter
  noise.minFilter=T.LinearMipmapLinearFilter
  noise.wrapS=noise.wrapT=T.RepeatWrapping
  noise.needsUpdate=true
  const sky = new T.Mesh(new T.BoxGeometry(1,1,1),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    uniforms:{
      field:{value:noise},sunDir:{value:sun.position.clone().normalize()},
      zenith:{value:new T.Color(coast?0x0074ba:ice?0x194d73:0x194a81)},haze:{value:haze},
      scatter:{value:new T.Color(ice?0xabcfff:0xffb35e)}
    },
    vertexShader:`
      varying vec3 direction;
      void main(){
        direction=position;
        gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        gl_Position.z=gl_Position.w;
      }
    `,
    fragmentShader:`
      varying vec3 direction;
      uniform vec3 sunDir,zenith,haze,scatter;
      uniform sampler2D field;
      float clouds(vec2 p){
        return texture2D(field,p).r*0.49+texture2D(field,p*2.1).r*.26+
          texture2D(field,p*4.5).r*.15+texture2D(field,p*9.).r*.07+texture2D(field,p*18.).r*.03;
      }
      void main(){
        vec3 dir=normalize(direction);
        float t=max(dir.y,0.);
        float s=max(dot(dir,sunDir),0.);
        vec2 p=(dir.xz/(t+.08))*vec2(.008,.015);
        float n=clouds(p)+.14*(clouds(p*11.)-.5);
        vec3 col=mix(haze,zenith,1.-exp(-t*4.7));
        float edge=clouds(p+vec2(.001,.0002));
        vec3 cloud=mix(vec3(.31,.41,.59),vec3(1.,.96,.91),smoothstep(-.12,.16,n-edge));
        col=mix(col,cloud,smoothstep(.44,.72,n)*smoothstep(.04,.3,t)*.96);
        col+=scatter*(.42*pow(s,6.)+.45*pow(s,55.)+2.*pow(s,700.));
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  }))
  sky.frustumCulled=false
  sky.renderOrder=1000
  group.add(sky)
  return () => { sun.shadow.dispose(); noise.dispose() }
}

export function mountains(group,ice,random) {
  const ringCount=12, slices=380, pos=[], colors=[], idx=[], uv=[]
  for (let j=0;j<=ringCount;j++) {
    for (let i=0;i<slices;i++) {
      const a=i*2*Math.PI/slices
      const r=60+j*6+random()*4
      const envelope=Math.sin(Math.PI*j/ringCount)
      const ridge=29+6*Math.cos(7*a+j*.1)+5*Math.sin(16*a)+4*Math.sin(39*a+3)+2*Math.sin(81*a)+random()*6
      const y=-9+ridge*envelope*(ice?1.32:.92)
      pos.push(r*Math.cos(a),y,r*Math.sin(a))
      const col=new T.Color(ice?0x506880:0x2a474e)
      col.lerp(new T.Color(ice?0xdff5ff:0xcac5c0),T.MathUtils.smoothstep(y+random()*19,ice?23:22,ice?42:37))
      colors.push(col.r,col.g,col.b)
      uv.push(i/18,(y+j*2)/26)
      if(j>0){
        const k=j*slices+i,m=j*slices+(i+1)%slices
        idx.push(k-slices,m-slices,k,k,m-slices,m)
      }
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geometry.setIndex(idx)
  const flat=geometry.toNonIndexed()
  flat.computeVertexNormals()
  const rock = surface('rough_concrete')
  group.add(new T.Mesh(flat,new T.MeshLambertMaterial({vertexColors:true,map:rock,color:new T.Color(1.12,1.21,1.4)})))
}

// A low-cost band of silhouetted firs between the perimeter and far ridge.
// Both crossed cards and their alpha mask are generated from the map seed.
export function forest(batch,map,random) {
  const c=canvas2d(256,512)
  c.fillStyle='#edf6db'
  c.beginPath()
  c.moveTo(128,5)
  c.lineTo(131,512)
  c.lineTo(125,512)
  c.fill()
  for(let i=0;i<180;i++) {
    const t=random(), y=7+t*414, w=(7+106*t**.84)*(.32+.68*random())
    const dir=i%2===0?1:-1
    c.strokeStyle=['#73958b','#97a282','#607971'][i%3]
    c.lineWidth=2.6
    c.beginPath()
    c.moveTo(128,y)
    const dy=w*(.24+random()*.4)
    c.lineTo(128+dir*w,y+dy)
    for(let j=0;j<17;j++){
      const p=j/17
      const x=128+dir*w*p,z=y+dy*p
      c.moveTo(x,z)
      c.lineTo(x+dir*(4+random()*12),z+((j%2)?1:-1)*(4+random()*18)*(1.1-p))
    }
    c.stroke()
  }
  const tex = new T.CanvasTexture(c.canvas)
  tex.colorSpace=T.SRGBColorSpace
  const leaf = new T.MeshLambertMaterial({
    map:tex,vertexColors:true,side:T.DoubleSide,alphaTest:.34
  })
  leaf.userData.casts=false
  for(let i=0;i<4;i++){
    const reach=(i%2?map.width:map.depth)/2
    batch.frame(0,0,0,Math.PI*i/2,()=>{
      for(let n=0;n<44;n++){
        const x=(random()-.5)*98
        const z=-reach-(i%2?26:10)-random()*10
        const h=7+random()*13
        const color=n%2===0?0x475549:0x6e7354
        batch.frame(x,h/2-4.5,z,random(),()=>{
          for(let k=0;k<2;k++)batch.frame(0,0,0,k*Math.PI/2,()=>{
            batch.put(batch.quad,leaf,color,0,0,0,h*.5,h,1)
          })
        })
      }
    })
  }
}

export function ground(group,map,ice,random) {
  const {width:w,depth:d,boxes}=map
  const size=2048, ctx=canvas2d(size,size)
  ctx.scale(size/w,size/d)
  ctx.fillStyle='#fff'
  ctx.fillRect(0,0,w,d)
  ctx.translate(w/2,d/2)
  // Unique large-scale wear over repeated high-frequency albedo.
  for(let i=0;i<900;i++){
    const x=(random()-.5)*w,z=(random()-.5)*d,r=random()*4
    const grd=ctx.createRadialGradient(x,z,0,x,z,r)
    grd.addColorStop(0,'#05263a13')
    grd.addColorStop(1,'#05263a00')
    ctx.fillStyle=grd
    ctx.fillRect(x-r,z-r,r*2,r*2)
  }
  if(!ice) {
    ctx.lineWidth=.018
    ctx.strokeStyle='#20272f62'
    for(let x=-w/2;x<w/2;x+=5.5) {
      for(let z=-d/2;z<d/2;z+=6)ctx.strokeRect(x,z,5.5,6)
    }
  }
  for (const b of boxes) {
    for (const [offset,opacity] of [[1.35,'0f'],[.84,'17'],[.51,'22'],[.32,'30'],[.22,'43'],[.15,'65']]) {
      ctx.fillStyle='#0c1929'+opacity
      ctx.beginPath()
      ctx.roundRect(b.x-b.w/2-offset,b.z-b.d/2-offset,b.w+2*offset,b.d+2*offset,offset)
      ctx.fill()
    }
  }
  for (const x of (ice?[-21,15]:[-22,1,19])){
    for (const direction of [-1,1]) {
      ctx.save()
      ctx.translate(x+direction,0)
      ctx.rotate(.058)
      ctx.fillStyle='#08122413'
      for (let z=-d/2;z<d/2;z+=.24) {
        ctx.fillRect(-.17,z,.34,.12)
        ctx.fillRect(-.13,z,.26,.24)
      }
      ctx.restore()
    }
  }
  const occlusion = new T.CanvasTexture(ctx.canvas)
  occlusion.channel=1
  const geo = new T.PlaneGeometry(w,d).rotateX(-Math.PI/2)
  geo.setAttribute('uv1',geo.attributes.uv.clone())
  const base=ice?'snow_01':'asphalt_01'
  const mapTex=surface(base),normalMap=surface(base+'_normal')
  mapTex.repeat.set(w/4,d/4)
  normalMap.repeat.copy(mapTex.repeat)
  const floor = new T.Mesh(geo,new T.MeshStandardMaterial({
    map:mapTex,normalMap,aoMap:occlusion,aoMapIntensity:1,roughness:.94,
    normalScale:new T.Vector2(.65,.65),
    color:map.escape ? new T.Color(2.45,2.78,3.06) : ice ? new T.Color(0xd3e8fc) : new T.Color(1.4,1.7,2.03)
  }))
  floor.receiveShadow=true
  group.add(floor)

  // Painted lane dividers and no-parking margins around cover.
  const paint=canvas2d(size,size)
  paint.scale(size/w,size/d)
  paint.translate(w/2,d/2)
  paint.lineWidth=.09
  for (const b of boxes) {
    if(!['cargo','hall','bay','dish','lab'].includes(b.kind))continue
    paint.strokeStyle=ice?'#283f6097':'#ffc65ba0'
    paint.setLineDash(b.kind==='cargo'?[.7,.3]:[])
    paint.strokeRect(b.x-b.w/2-.7,b.z-b.d/2-.7,b.w+1.4,b.d+1.4)
  }
  paint.setLineDash([])
  for(const side of [-1,1]) {
    paint.fillStyle=ice?'#39608072':'#f1ece7a8'
    if (!ice || side<0) {
      for(let i=0;i<6;i++)paint.fillRect(-4.15+i*1.54,side*(d/2-10),.65,side*1.8)
      paint.fillRect(-4.55,side*(d/2-11),9.4,side*.12)
    }
    for (const k of [-1,1]) {
      paint.fillStyle='#12191fa0'
      paint.fillRect(k*5.8,side*(d/2-18),k*.32,side*12.7)
      paint.fillStyle='#909ba0a0'
      for (let i=0;i<70;i++)paint.fillRect(k*5.8,side*(d/2-18+i*.18),k*.32,side*.082)
    }
  }
  for(const s of map.escape?[map.escape]:ice?[map.exit]:map.sites){
    const color=map.escape?'#ffd943':ice?'#068697':'#ff8826'
    paint.fillStyle=color
    paint.strokeStyle=color
    paint.beginPath()
    paint.lineWidth=.17
    paint.arc(s.x,s.z,s.r,0,Math.PI*2)
    paint.stroke()
    paint.setLineDash([.32,.2])
    paint.lineWidth=.12
    paint.beginPath()
    paint.arc(s.x,s.z,s.r-.28,0,Math.PI*2)
    paint.stroke()
    paint.setLineDash([])
    paint.font='900 '+(map.escape?1.6:ice?2.2:4.6)+'px Arial'
    paint.textAlign='center'
    paint.fillText(map.escape?'PIER':ice?'EXFIL':s.label,s.x,s.z+(map.escape?.58:ice?.7:1.6))
  }
  paint.globalCompositeOperation='destination-out'
  paint.fillStyle='#0007'
  for(let i=0;i<32000;i++){
    paint.fillRect((random()-.5)*w,(random()-.5)*d,.03+random()*.08,.04+random()*.19)
  }
  const detail = new T.CanvasTexture(paint.canvas)
  detail.colorSpace=T.SRGBColorSpace
  detail.anisotropy=4
  const lines=new T.Mesh(geo,new T.MeshLambertMaterial({map:detail,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}))
  lines.receiveShadow=true
  group.add(lines)
}
