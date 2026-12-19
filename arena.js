import * as T from 'three'
import {buildWorld} from './world.js'
import {createViewModel,createSoldier} from './models.js'
import {eyeHeight} from './shared.js'
import {cue,gunshot} from './audio.js'
import {$,isGun} from './ui.js'

const {damp,clamp}=T.MathUtils
const vec=(...args)=>new T.Vector3(...args)
function createCase(isBomb) {
  const root=new T.Group()
  const body=new T.MeshStandardMaterial({color:isBomb?0x394533:0xff9823,roughness:.56})
  const trim=new T.MeshStandardMaterial({color:0x202226})
  const light=new T.MeshBasicMaterial({color:isBomb?0xff3322:0x3dfec0})
  function box(mat,x,y,z,w,h,d) {
    const mesh=new T.Mesh(new T.BoxGeometry(w,h,d),mat)
    mesh.position.set(x,y,z)
    root.add(mesh)
  }
  box(body,0,.16,0,.64,.31,.43)
  box(trim,0,.2,0,.65,.04,.44)
  for(const sign of [-1,1]){
    box(trim,sign*.205,.165,0,.058,.322,.46)
    box(trim,sign*.085,.363,0,.022,.103,.04)
    box(light,0,.137,.22*sign,.18,.04,.02)
  }
  box(trim,0,.407,0,.19,.03,.04)
  box(light,0,.32,.104,.17,.025,.068)
  const ring=new T.Mesh(new T.RingGeometry(.59,.62,40),light)
  ring.rotation.x=-Math.PI/2
  ring.position.y=.03
  root.add(ring)
  return {root,light}
}

// One reusable batch for the sparks and one for the tracers of all participants.
function createEffects(scene) {
  const n=180
  const sparks=new T.BufferGeometry(), lines=new T.BufferGeometry()
  const points=new T.BufferAttribute(new Float32Array(n*3),3)
  const ends=new T.BufferAttribute(new Float32Array(n*6),3)
  sparks.setAttribute('position',points)
  lines.setAttribute('position',ends)
  const dots=new T.Points(sparks,new T.PointsMaterial({color:0xffcf69,size:.028,depthWrite:false}))
  const strokes=new T.LineSegments(lines,new T.LineBasicMaterial({color:0xffdb99,depthWrite:false,transparent:true,opacity:.5}))
  dots.frustumCulled=strokes.frustumCulled=false
  scene.add(dots,strokes)
  let particles=[],traces=[]
  const random=()=>Math.random()-.5
  function impact(start,end,explode=false){
    if(!explode)traces.push({start,end,life:.055})
    const power=explode?15:3
    for(let i=0;i<(explode?120:7);i++)particles.push({
      pos:end.clone(),dir:vec(random(),Math.random(),random()).multiplyScalar(power),
      life:Math.random()*(explode?.85:.18)+.06
    })
  }
  function update(dt){
    particles=particles.filter(p=>(p.life-=dt)>0).slice(-n)
    particles.forEach(({pos,dir},i)=>{
      pos.addScaledVector(dir,dt)
      dir.y-=12*dt
      points.setXYZ(i,pos.x,pos.y,pos.z)
    })
    sparks.setDrawRange(0,particles.length)
    traces=traces.filter(t=>(t.life-=dt)>0).slice(-n)
    traces.forEach(({start,end},i)=>{
      ends.setXYZ(i*2,start.x,start.y,start.z)
      ends.setXYZ(i*2+1,end.x,end.y,end.z)
    })
    lines.setDrawRange(0,traces.length*2)
    points.needsUpdate=ends.needsUpdate=true
  }
  return {impact,update}
}
function ordnance(scene,effects) {
  const flying=new Map(), bursts=[]
  const frag=new T.SphereGeometry(.087,12,9)
  const flash=new T.CylinderGeometry(.055,.055,.18,10)
  const shell=new T.MeshStandardMaterial({color:0x565333})
  const alloy=new T.MeshStandardMaterial({color:0x868d92})
  const band=new T.CylinderGeometry(.087,.087,.022,12)
  const spark=new T.MeshBasicMaterial({color:0xff982e})
  const texture=document.createElement('canvas')
  texture.width=texture.height=128
  const ctx=texture.getContext('2d')
  const gradient=ctx.createRadialGradient(64,64,1,64,64,64)
  for(const [r,a] of [[0,1],[.17,.93],[.42,.5],[.8,.06],[1,0]])gradient.addColorStop(r,'rgba(255,255,255,'+a+')')
  ctx.fillStyle=gradient
  ctx.fillRect(0,0,128,128)
  const glow=new T.CanvasTexture(texture)
  function blast(e) {
    const white=e.weapon==='flash'
    const center=vec(e.x,e.y,e.z)
    if(!white)effects.impact(null,center,true)
    for(let i=0;i<(white?1:10);i++){
      const fire=i<=3
      const material=new T.SpriteMaterial({map:glow,transparent:true,depthWrite:false,
        color:white?0xffffff:fire?0xffab44:0x372f29,
        blending:fire?T.AdditiveBlending:T.NormalBlending})
      const sprite=new T.Sprite(material)
      sprite.position.copy(center)
      sprite.scale.setScalar(.5)
      scene.add(sprite)
      const random=()=>Math.random()-.5
      bursts.push({sprite,fire,velocity:i===0?vec(0,.1,0):vec(random()*6,Math.random()*5,random()*6),age:0,
        size:white?5.3:fire?3.8:3.1,duration:fire?.23:1.2})
    }
  }
  function update(dt,grenades){
    for(const [id,mesh] of flying){
      if(!grenades.some(g=>g.id===id)){scene.remove(mesh);flying.delete(id)}
    }
    for(const g of grenades){
      const white=g.weapon==='flash'
      if(!flying.has(g.id)){
        const obj=new T.Mesh(white?flash:frag,white?alloy:shell)
        const stripe=new T.Mesh(band,spark)
        if(white)stripe.scale.set(.68,1,.68)
        obj.add(stripe)
        obj.position.set(g.x,g.y,g.z)
        scene.add(obj)
        flying.set(g.id,obj)
      }
      const obj=flying.get(g.id)
      obj.position.lerp(vec(g.x,g.y,g.z),1-Math.exp(-45*dt))
      if(g.y>.1){obj.rotation.x+=8*dt;obj.rotation.z+=5*dt}
    }
    for(let i=bursts.length-1;i>=0;i--){
      const b=bursts[i],t=(b.age+=dt)/b.duration
      if(t>=1){
        scene.remove(b.sprite)
        b.sprite.material.dispose()
        bursts.splice(i,1)
        continue
      }
      b.sprite.position.addScaledVector(b.velocity,dt*(1-t))
      b.sprite.scale.setScalar(b.size*Math.sqrt(t))
      b.sprite.material.opacity=(1-t)*(b.fire?1.9:.73)
    }
  }
  function dispose(){
    for(const mesh of flying.values())scene.remove(mesh)
    for(const resource of [frag,flash,shell,alloy,band,spark,glow])resource.dispose()
  }
  return {update,blast,dispose}
}
export function arena(room,profile) {
  const renderer=new T.WebGLRenderer({canvas:$('view'),antialias:true,powerPreference:'high-performance'})
  renderer.autoClear=false
  const scene=new T.Scene()
  const camera=new T.PerspectiveCamera(70,1,.055,320)
  const world=buildWorld(scene,room.map,renderer)
  const effects=createEffects(scene)
  const grenades=ordnance(scene,effects)
  const item=createCase(room.map==='satellite')
  scene.add(item.root)
  const hand=createViewModel()
  const actors=new Map()
  let bob=0, foot=0, viewId, eye=1.6, clock=0
  function resize(){
    const scale=Math.min(profile.quality,Math.sqrt(3800000/(innerWidth*innerHeight)))
    renderer.setPixelRatio(scale)
    renderer.setSize(innerWidth,innerHeight,false)
    hand.camera.aspect=camera.aspect=innerWidth/innerHeight
    hand.camera.updateProjectionMatrix()
    camera.updateProjectionMatrix()
  }
  function spatial(p) {
    const x=p.x-camera.position.x,z=p.z-camera.position.z
    const dist=Math.hypot(x,z)
    const yaw=camera.rotation.y
    return {dist,pan:clamp((x*Math.cos(yaw)-z*Math.sin(yaw))/(dist+.01),-1,1)}
  }
  function shot(event,shooter) {
    const {dist,pan}=spatial(shooter)
    const local=event.id===viewId
    if(isGun(event.weapon)){
      const tip=local?vec(.13,-.12,-.83).applyQuaternion(camera.quaternion).add(camera.position):
        vec(shooter.x,shooter.y+eyeHeight(shooter)-.16,shooter.z)
      effects.impact(tip,vec(event.x,event.y,event.z))
      gunshot(event.weapon,local?0:dist,local?0:pan)
    }else if(event.weapon==='knife'||event.type==='throw'){
      cue(event.type==='throw'?'throw':'slash',local?1:1/(1+dist*.32),local?0:pan)
    }else return
    if(local)hand.fire(event.weapon)
    else actors.get(shooter.id)?.soldier.fire(event.weapon)
  }
  function blast(event){
    const {dist,pan}=spatial(event)
    grenades.blast(event)
    cue(event.weapon,1/(1+dist*.05),pan)
  }
  function explode(bomb){
    grenades.blast({...bomb,y:.45})
    cue('bomb')
  }
  function draw(dt,state,player,controls,view) {
    clock+=dt
    viewId=player.id
    const {aim,moving,sprint,swayX,swayY}=controls
    for(const [id,{soldier}] of actors){
      if(!state.players.some(p=>p.id===id)){
        scene.remove(soldier.root)
        soldier.dispose()
        actors.delete(id)
      }
    }
    for(const p of state.players){
      if(p.id===room.id)continue
      if(!actors.has(p.id)){
        const soldier=createSoldier(p.team)
        soldier.root.position.set(p.x,p.y,p.z)
        scene.add(soldier.root)
        actors.set(p.id,{soldier,foot:0})
      }
      const actor=actors.get(p.id)
      const {root}=actor.soldier
      const delta=Math.hypot(root.position.x-p.x,root.position.z-p.z)
      const speed=clamp(delta*3.6,0,1)
      const alpha=delta>3?1:1-Math.exp(-dt*26)
      root.position.lerp(vec(p.x,p.y,p.z),alpha)
      root.rotation.y=p.yaw
      // Teammates can run through each other in doorways. Cull the model if
      // the camera is about to pass through its helmet.
      const separation=Math.hypot(root.position.x-player.x,root.position.z-player.z)
      root.visible=viewId!==p.id&&(p.team!==player.team||separation>1.18)
      actor.soldier.update(dt,{moving:speed,crouch:p.crouch,pitch:p.pitch,dead:p.hp<=0,weapon:p.weapon})
      if(speed>.3&&p.hp&&root.visible&&!p.crouch&&p.y===0&&(actor.foot-=dt)<=0){
        const {dist,pan}=spatial(p)
        if(dist<17)cue('foot',1/(1+.23*dist),pan)
        actor.foot=.33
      }
    }
    const obj=state.bomb||state.sample
    item.root.visible=!!(obj&&!obj.carrier&&!state.winner)
    if(item.root.visible){
      item.root.position.set(obj.x,.018,obj.z)
      item.light.color.setScalar(.5+Math.sin(clock*9)*.3)
      item.light.color.multiply(new T.Color(state.bomb?0xff3921:0x60ffcc))
    }
    const pace=sprint?1.45:player.crouch?.63:1
    bob+=dt*10.6*pace*moving
    if(moving&&player.hp&&player.y<=.01&&(foot-=dt)<=0){
      cue('foot',player.crouch?.13:.61)
      foot=.31/pace
    }
    eye=damp(eye,player.hp?eyeHeight(player):.48,18,dt)
    camera.position.set(player.x,player.y+eye+Math.sin(bob*2)*.017*moving*(1-aim),player.z)
    camera.rotation.set(view.pitch,view.yaw,0,'YXZ')
    camera.fov=(camera.aspect<1?83:68)+(sprint?4:0)-aim*(player.weapon==='sniper'?48:15)
    camera.updateProjectionMatrix()
    world.update(dt,clock)
    grenades.update(dt,state.grenades||[])
    effects.update(dt)
    hand.update(dt,{weapon:player.weapon,aim,moving,sprint,crouch:player.crouch,reload:player.reload,swayX,swayY})
    renderer.clear()
    renderer.render(scene,camera)
    if(player.hp && !(player.weapon==='sniper'&&aim>.8)){
      renderer.clearDepth()
      renderer.render(hand.scene,hand.camera)
    }
  }
  function dispose(){
    for(const {soldier} of actors.values()){
      scene.remove(soldier.root)
      soldier.dispose()
    }
    hand.dispose()
    grenades.dispose()
    world.dispose()
    scene.traverse(o=>{o.geometry?.dispose();o.material?.dispose()})
    renderer.dispose()
  }
  return {camera,draw,shot,blast,explode,dispose,resize}
}
