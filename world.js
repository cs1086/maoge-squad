import * as T from 'three'
import { maps } from './maps.js'
import { builder, graphicAtlas, canvas2d } from './world/batch.js'
import { lighting, mountains, ground, forest, surface } from './world/landscape.js'
import { structures } from './world/structures.js'
import { harbor } from './world/harbor.js'
import { buildTomb } from './world/tomb.js'

const dark = 0x29313b, steel = 0x69767a, trim = 0x98a6a5, yellow = 0xffae22, silver=0xc8caca
const v=(x,y,z)=>new T.Vector3(x,y,z)
const pair=[-1,1]

export function buildWorld(scene,mapId,renderer) {
  const map=maps[mapId], ice=mapId==='nerve', coast=mapId==='peng'
  if(map.zombie)return buildTomb(scene,map,renderer,{mobile:matchMedia('(pointer:coarse)').matches})
  const accent=ice?0xf44720:0xf98222
  let seed=12397
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
  const group = new T.Group()
  group.name=mapId
  scene.add(group)
  const freeLights=lighting(group,scene,renderer,ice,coast)
  if(!coast)mountains(group,ice,random)
  ground(group,map,ice,random)

  const b=builder(group)
  const {box,pipe,frame,put,quad}=b
  const sign=graphicAtlas(put,quad)
  const plain = new T.MeshLambertMaterial({vertexColors:true})
  const metal = new T.MeshLambertMaterial({vertexColors:true,map:surface('rough_concrete')})
  metal.userData.metres=3.7
  const slab = new T.MeshLambertMaterial({vertexColors:true,map:surface('concrete_slab_wall_02')})
  slab.userData.metres=4.8
  const lit = new T.MeshBasicMaterial({vertexColors:true})
  lit.userData.casts=false
  const {catwalk,antenna,dish,cable}=structures({...b,metal,plain,lit})
  const lamp=canvas2d(128,128)
  const gradient=lamp.createRadialGradient(64,64,0,64,64,63)
  gradient.addColorStop(0,'#ffffff73')
  gradient.addColorStop(.25,'#ffffff29')
  gradient.addColorStop(1,'#ffffff00')
  lamp.fillStyle=gradient
  lamp.fillRect(0,0,128,128)
  const glow=new T.MeshBasicMaterial({
    map:new T.CanvasTexture(lamp.canvas),blending:T.AdditiveBlending,
    transparent:true,depthWrite:false,vertexColors:true
  })
  glow.userData.casts=false
  const shade=canvas2d(64,256)
  const glass=shade.createLinearGradient(0,0,0,256)
  for(const [stop,color] of [[0,'#142433'],[.18,'#213e4d'],[.48,ice?'#3b8ba0':'#39576d'],[.93,ice?'#66cfe3':'#718a9b'],[1,'#2a4b5b']])glass.addColorStop(stop,color)
  shade.fillStyle=glass
  shade.fillRect(0,0,64,256)
  const pane=new T.CanvasTexture(shade.canvas)
  pane.colorSpace=T.SRGBColorSpace
  const windowGlass=new T.MeshBasicMaterial({map:pane,vertexColors:true})
  windowGlass.userData.casts=false

  // Work in the outward-facing coordinate system of each facade.
  function sides({x,z,w,d},fn) {
    for(let side=0;side<4;side++){
      const yaw=side*Math.PI/2
      frame(x+Math.sin(yaw)*w/2,0,z+Math.cos(yaw)*d/2,yaw,()=>fn(side%2?d:w,side))
    }
  }
  function building(obj,i) {
    const {x,z,w,d,h,kind}=obj
    const lab=kind==='lab',wide=kind==='hall'||kind==='dish'
    const paint=ice?0xb6d1da:0xf3efe4
    const edge=ice?0x4d677a:0xd0c5b4
    box(slab,paint,x,h/2,z,w,h,d)
    box(metal,edge,x,.33,z,w+.15,.67,d+.15)
    box(metal,dark,x,h-.13,z,w+.24,.26,d+.24)
    box(plain,ice?0xe7f4ff:0xc0b7a2,x,h+.035,z,w+.34,.09,d+.34)
    box(plain,accent,x,h-.63,z,w+.05,.5,d+.05)
    sides(obj,(span,side)=>{
      for (const k of pair){
        const offset=k*(span/2-.32)
        box(metal,edge,offset,h/2,.06,.46,h,.21)
        box(metal,dark,offset,.19,.09,.5,.38,.25)
        box(plain,accent,offset,h-.63,.17,.47,.5,.045)
      }
      if (span<3.4) return
      const mount=!ice&&((x===-13&&z===-14&&side===3)||(x===8&&z===-17&&side===1)
        ||(side===0&&(x===-1 || z===27 || z===29))
        ||(side===2&&(z===-30 || z===-29)))
      const shutter=(side+i)%3===1&&!lab&&!mount
      if(shutter){
        const dw=Math.min(4.6,span-1.65)
        box(plain,dark,0,1.67,.01,dw+.38,3.34,.16)
        box(metal,ice?0x708998:0x88867d,0,1.55,.115,dw,3.1,.05)
        for(let y=.24;y<3;y+=.23)box(plain,0x484f51,0,y,.149,dw,.022,.02)
        for(const k of pair){
          box(plain,yellow,k*(dw/2+.12),.82,.13,.12,1.64,.08)
          for(let y=.23;y<1.65;y+=.34)box(plain,dark,k*(dw/2+.12),y,.18,.12,.15,.04)
        }
        box(metal,dark,0,3.36,.15,dw+.58,.17,.58)
        box(lit,ice?0xb7faff:0xffeda7,0,3.26,.38,1.52,.06,.056)
        put(quad,glow,ice?0x6dcfff:0xffbc6b,0,3.25,.42,3.7,1.22)
        const area=ice?['COLD STORAGE','TRANSFER','CRYO  07']:['MGS  //  04','D - 11','UPLINK']
        sign(area[i%3],0,2.35,.18,2.08,.42,'#f3f4f0')
        for (let n=0;n<2;n++)box(plain,0x363e43,0,.36+.12*n,.174,dw-.04,.048,.04)
      } else if (!mount) {
        if (span>5.5 && !lab && (i+side)%2===0) {
          const offset=span*.23
          box(metal,dark,offset,1.27,.05,1.55,2.55,.18)
          box(metal,ice?0x68869d:0x6e7369,offset,1.2,.16,1.34,2.4,.055)
          box(plain,dark,offset,1.68,.195,.94,.52,.055)
          box(plain,ice?0x60b1c8:0x6c8890,offset,1.68,.23,.82,.41,.04)
          box(plain,silver,offset-.44,1,.22,.26,.068,.12)
          box(metal,dark,offset,2.65,.21,1.86,.14,.61)
          box(lit,0xffedb7,offset,2.56,.46,.97,.07,.09)
          put(quad,glow,ice?0x6dcfff:0xffbc6b,offset,2.56,.52,2.46,.93)
          sign('RESTRICTED',offset,2.16,.21,.94,.18,'#f9f6e9','#b33820')
        }
        if (span>6) {
          const pos=-span*.32
          if (lab) {
            box(metal,dark,pos,1.75,.055,1.2,2.8,.2)
            for(let y=.6;y<2.8;y+=.44){
              box(plain,0x455961,pos,y,.16,1,.29,.03)
              box(lit,0x4dffc8,pos-.34,y,.19,.16,.056,.04)
              box(lit,0xfbb854,pos-.1,y,.19,.07,.056,.04)
            }
          } else {
            for (let k=0;k<2;k++){
              const px=pos+k*.28
              pipe(plain,k?trim:steel,v(px,.2,.13),v(px,h-1.2,.13),.087)
              for(let y=.45;y<h-1.3;y+=1.42)box(plain,dark,px,y,.13,.2,.09,.2)
            }
            box(metal,steel,pos+.12,1.5,.09,.85,1,.32)
            sign('⚠',pos+.12,1.6,.26,.44,.4,'#ffcb31')
          }
        }
      }
      if((wide||lab)&&h>4.95&&(!shutter||h>=5.8)) {
        const y=h-1.73, width=span-1.28
        box(plain,dark,0,y,.037,width,1.25,.11)
        for(let n=0;n<Math.floor(width/1.24);n++){
          const sw=width/Math.floor(width/1.24)
          const wx=-width/2+(n+.5)*sw
          put(quad,windowGlass,n%3===1?0xc8d0dc:0xffffff,wx,y,.14,sw-.075,1.03)
          box(plain,dark,wx,y-.33,.151,sw,.031,.018)
          if (ice && n%2===0) box(lit,0xa3e9fa,wx,y+.38,.15,sw*.75,.065,.03)
        }
        box(metal,edge,0,y-.66,.15,width,.135,.43)
      } else if(!shutter&&!mount){
        const letter=i%3===0?'03':i%3===1?'07':'12'
        sign(letter,0,h-1.88,.035,Math.min(1.75,span-.7),1.28,'#ecede1')
      }
    })
    if (kind==='dish'||lab)return
    // HVAC packs with louvres and safety rails, kept on top of colliders.
    if (i%3!==1){
      box(metal,steel,x,h+.62,z,2.55,1.18,1.8)
      for (const k of pair){
        for(let j=0;j<6;j++)box(plain,dark,x,h+.2+j*.16,z+k*.91,2.27,.08,.05)
      }
      box(plain,ice?0xdceef7:trim,x,h+1.25,z,2.75,.15,1.93)
      pipe(metal,steel,v(x+w*.3,h,z-d*.25),v(x+w*.3,h+1.85,z-d*.25),.24)
      pipe(plain,dark,v(x+w*.3,h+1.8,z-d*.25),v(x+w*.3,h+1.97,z-d*.25),.3)
    }
    if(w>=7){
      for(const k of pair){
        const offset=z+k*(d/2-.18)
        for(let t=-w/2+.4;t<w/2;t+=1.5)box(plain,steel,x+t,h+.55,offset,.05,1.1,.05)
        for(const y of [.57,1.1])box(plain,yellow,x,h+y,offset,w,.048,.048)
      }
    }
  }

  function cover(obj,i) {
    const {x,z,w,d,h,kind}=obj
    if(kind==='wall'){
      box(slab,ice?0xadc8d6:0xddd4c5,x,h/2,z,w,h,d)
      box(plain,ice?0xe5f7ff:trim,x,h-.06,z,w+.07,.12,d+.07)
      sides(obj,span=>{
        sign('hazard',0,h-.28,.02,span-.1,.28)
        for(const k of pair)box(plain,steel,k*(span/2-.18),h*.32,.03,.13,h*.64,.06)
      })
      return
    }
    const cargo=kind==='cargo'
    const paint=cargo?[0xce6c47,0x386a88,0x767f7b][i%3]:ice?0x6c8798:0x878568
    box(metal,paint,x,h/2,z,w,h,d)
    sides(obj,span=>{
      const end=cargo&&span<5
      const texture=cargo ? [0xea865b,0x4682a5,0x929994][i%3] : 0xbcbca8
      if (cargo&&!end) {
        for(let t=-span/2+.32;t<span/2-.1;t+=.34){
          box(metal,texture,t,h/2,.02,.15,h-.18,.07)
        }
        sign('MAOGE  //  LOGISTICS',0,h*.66,.069,3.95,.58)
      }
      if(end) {
        for(const k of pair){
          for (let n=.4;n<span/2;n+=.65){
            pipe(plain,trim,v(k*n,.18,.08),v(k*n,h-.18,.08),.035)
            box(plain,dark,k*n,1,.1,.24,.068,.12)
          }
        }
        box(plain,dark,0,h/2,.01,.04,h,.015)
        sign('MGS 018',0,h-.41,.022,.59,.23)
      }
      if(!cargo) {
        for(let y=.33;y<h-.19;y+=.24)box(metal,texture,0,y,.025,span-.18,.043,.056)
        for(const k of pair){
          box(plain,dark,k*span*.32,h/2,.062,.14,h,.06)
          box(plain,steel,k*span*.32,h-.3,.09,.19,.21,.06)
        }
        box(metal,paint,0,h*.53,.064,.8,.58,.04)
        sign(['MGS 018','MGS 011','S-204','MGS 061'][i%4],0,h*.53,.09,.7,.22)
      }
      for(const k of pair){
        box(plain,dark,k*(span/2-.064),h/2,.028,.13,h,.066)
        box(plain,steel,0,h/2+k*(h/2-.08),.042,span,.16,.094)
        box(plain,yellow,k*(span/2-.22),h-.08,.096,.21,.105,.028)
      }
    })
    if(ice)box(plain,0xd2efff,x,h+.016,z,w+.015,.04,d+.015)
  }
  let waves
  if (coast) {
    waves=harbor({group,map,random,b,metal,plain,slab,lit,windowGlass,sign,cover,sides,cable})
  } else map.boxes.forEach((obj,i)=>['wall','crate','cargo'].includes(obj.kind)?cover(obj,i):building(obj,i))

  // Reinforced perimeter and mesh-fence posts leave the ridgeline visible.
  if(!coast)for(let i=0;i<4;i++){
    const span=i%2?map.depth:map.width,off=i%2?map.width:map.depth
    frame(0,0,0,i*Math.PI/2,()=>{
      const edge=-off/2
      box(slab,ice?0xc9e3ef:0xddd4bb,0,.9,edge-.27,span+.4,1.8,.54)
      box(plain,ice?0xe3f5ff:dark,0,1.81,edge-.23,span+.4,.15,.55)
      for(let x=-span/2;x<=span/2;x+=3){
        box(metal,steel,x,1.65,edge-.04,.18,3.3,.28)
        if(x%12===0)box(plain,accent,x,3.24,edge-.05,.27,.18,.36)
      }
      for(let y=2.15;y<3.35;y+=.38)box(plain,dark,0,y,edge-.05,span,.031,.03)
      for(let x=-span/2+6;x<span/2;x+=12)sign('RESTRICTED',x,1.25,edge+.024,1.55,.28,'#f9f6e9','#b33820')
    })
  }

  if(!ice&&!coast){
    forest(b,map,random)
    dish(-1,4.85,0,9.8,-.53)
    for(const [x,z] of [[-41,-22],[44,15]]){
      pipe(metal,steel,v(x,-8,z),v(x,x<0?3:1,z),4.7,16)
    }
    dish(-41,3,-22,8.4,1.7)
    dish(44,1,15,11,-1.88)
    antenna(-14,5.8,28,12)
    antenna(26,7,-33,15)
    antenna(31,6.3,-3,8)
    catwalk(-4,4,13,11)
    catwalk(18.5,4.2,-19,14)
    cable(-14,13,28,-27,6.8,3)
    cable(-13.7,13,28,-26.7,6.8,3)
    cable(26,15,-33,31,9,-3)
    // Signs are oriented towards each approach. Labels repeat at the sites.
    for(const [x,z,yaw,label] of [[-10,32.32,0,'◀  A'],[10.7,33.82,0,'B  ▶'],[-3.1,4.26,0,'◀  A'],[1.1,4.26,0,'B  ▶'],[-10,-35.32,Math.PI,'A  ▶'],[8.5,-32.32,Math.PI,'◀  B']]){
      frame(x,0,z,yaw,()=>{
        box(plain,dark,0,2.72,0,2.9,1.31,.15)
        sign(label,0,2.72,.086,2.6,1.22)
      })
    }
    frame(-3,0,-21.8,Math.PI,()=>{
      sign('A  ▶',1.42,1,.012,2.05,.85)
      sign('◀  B',-1.42,1,.012,2.05,.85)
    })
    for(const [x,z,yaw,label] of [[-15.82,-14,-Math.PI/2,'A'],[11.82,-14,Math.PI/2,'B']]){
      frame(x,0,z,yaw,()=>{
        box(plain,accent,0,2.38,0,2.7,3.35,.08)
        sign(label,0,2.38,.05,2.28,3.15)
      })
    }
  } else if(ice) {
    antenna(-13,7.45,8,6,true)
    antenna(-14,6.8,30,9)
    antenna(25,7.5,-22,10,true)
    antenna(20,7.5,-21,12)
    catwalk(18,4.8,20,22)
    catwalk(-2,4.3,12,14)
    catwalk(13,4,-5,22)
    cable(-13,10,8,-14,12,30)
    cable(-12.8,10,8,-13.8,12,30)
    // Walkable research room underneath a single overhead canopy.
    box(metal,dark,1,5.37,-18,23.8,.46,16.6)
    box(plain,0xd5f4ff,1,5.66,-18,23.96,.14,16.8)
    for(const k of pair){
      for(const x of [-8,-2,4,10]){
        box(plain,steel,x,5.05,-18+k*2.4,.88,.24,4.65)
        box(lit,0xc5fbff,x,4.91,-18+k*2.4,.47,.055,4.55)
      }
      frame(1,0,-18+k*8.25,k===1?0:Math.PI,()=>{
        box(metal,dark,0,4.38,0,7,1.63,.58)
        box(plain,accent,0,3.6,0,7,.19,.68)
        sign('BIO LAB   /   04',0,4.41,.32,5.35,.91)
      })
      for (let i=0;i<2;i++){
        const y=4.55+i*.5
        pipe(plain,steel,v(-11,y,-18+k*3.6),v(13,y,-18+k*3.6),.18)
        for(let x=-10;x<12;x+=2)pipe(plain,yellow,v(x,y,-18+k*3.6),v(x+.11,y,-18+k*3.6),.21)
      }
    }
    box(metal,0x869eaa,1,-.02,-18,23,.06,16)
    for(let z=-25.5;z<-10;z++)box(plain,0x465356,1,.013,z,22.96,.004,.028)
    for(const s of pair)frame(1,0,-18,s===1?0:Math.PI,()=>{
      box(plain,yellow,0,.013,2.33,4.85,.01,.13)
      box(plain,yellow,2.33,.013,0,.13,.01,4.85)
    })
    for(let i=0;i<4;i++)frame(0,0,0,Math.PI*i/2,()=>{
      const edge=(i%2?map.width:map.depth)/2
      for(let x=-30;x<=30;x+=10) {
        const h=5+random()*4
        pipe(metal,trim,v(x,0,-edge-7),v(x,h,-edge-7),3.4,20)
        pipe(plain,accent,v(x,h-1,-edge-7),v(x,h-.56,-edge-7),3.45,20)
        pipe(plain,0xd8f3ff,v(x,h,-edge-7),v(x,h+.23,-edge-7),3.5,20)
      }
    })
  }

  b.finish()
  let snow
  if(ice) {
    const pos=Float32Array.from({length:4200},(_,i)=>i%3===1?random()*15:(random()-.5)*86)
    for(let i=0;i<pos.length;i+=3){
      if(Math.abs(pos[i]-1)<12 && Math.abs(pos[i+2]+18)<9) pos[i+2]+=24
    }
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.BufferAttribute(pos,3))
    snow=new T.Points(geo,new T.PointsMaterial({size:.04,opacity:.72,transparent:true,depthWrite:false}))
    group.add(snow)
  }
  return {
    update(dt) {
      waves?.(dt)
      if(!snow) return
      const p=snow.geometry.attributes.position
      for(let i=0;i<p.count;i++){
        let y=p.getY(i)-dt*(1.4+.11*(i%9))
        if(y<0)y+=15
        p.setY(i,y)
      }
      p.needsUpdate=true
    },
    dispose(){
      scene.remove(group)
      scene.fog=null
      freeLights()
      group.traverse(child=>{
        child.geometry?.dispose()
        if (child.material) {
          for(const prop of Object.values(child.material))if(prop?.isTexture)prop.dispose()
          child.material.dispose()
        }
      })
    }
  }
}
