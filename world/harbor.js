import * as T from 'three'

const v=(x,y,z)=>new T.Vector3(x,y,z)
const pair=[-1,1], dark=0x263948, cream=0xfff6e1, red=0xc44627, gold=0xffb828

function ocean(group) {
  const time={value:0}
  const sea=new T.Mesh(new T.PlaneGeometry(340,340).rotateX(-Math.PI/2),new T.ShaderMaterial({
    uniforms:{time},
    vertexShader:`
      varying vec3 world;
      void main(){
        world=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:`
      varying vec3 world;
      uniform float time;
      void main(){
        vec2 p=world.xz;
        float d=length(cameraPosition-world);
        vec3 view=normalize(cameraPosition-world);
        float ripple=sin(p.x*2.+cos(p.y*1.5-time)+time)*.35+cos(p.y*5.-sin(p.x*2.+time)+time)*.25;
        ripple+=sin(12.*p.x-9.*p.y+time*1.8+ripple*4.)*.25;
        float foam=smoothstep(.57,.84,ripple)*(1.-smoothstep(40.,100.,d));
        vec3 col=mix(vec3(.009,.24,.36),vec3(.02,.66,.59),min(1.,view.y*2.+ripple*.29));
        col+=vec3(.6,.9,1.)*foam*.62;
        col=mix(col,vec3(.29,.66,.86),smoothstep(24.,115.,d));
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }))
  sea.position.y=-1.34
  group.add(sea)
  return dt=>{time.value+=dt}
}

export function harbor({group,map,random,b,metal,plain,slab,lit,windowGlass,sign,cover,sides,cable}){
  const {frame,box,pipe,put,quad}=b
  const pole=(color,x,y,z,h,r,n=12)=>pipe(plain,color,v(x,y,z),v(x,y+h,z),r,n)
  const tile=new T.CylinderGeometry(.11,.11,1,6)
  const roll=new T.Quaternion().setFromAxisAngle(v(1,0,0),Math.PI/2)
  function home(o,index){
    const {x,z,h,w,d}=o
    const paint=[0x267587,0x285784,0x53938f,0x973f28][index%4]
    const roof=[0xb04a24,0xc35731,0xc76a3d][index%3]
    box(metal,new T.Color(1.65,1.68,1.9),x,h/2,z,w,h,d)
    box(slab,0x96a1a1,x,.28,z,w+.08,.56,d+.08)
    box(plain,paint,x,h-.14,z,w+.2,.3,d+.2)
    // Shallow double-pitched red-tiled roof with glazed ridge caps.
    for(const k of pair)frame(x,h+.03,z, k===1?0:Math.PI,()=>{
      const a=.3, depth=d/2+.64, length=depth/Math.cos(a)
      frame(0,depth*Math.tan(a)*.5,depth*.5,0,()=>{
        box(metal,roof,0,0,0,w+.94,.28,length)
        for(let j=.1;j<length;j+=.45)box(plain,roof,0,.14,j-length/2,w+.93,.062,.07)
        for(let tx=-w/2-.36;tx<w/2+.4;tx+=.38)
          put(tile,plain,roof,tx,.11,0,1,length,1,roll)
      },a)
    })
    pipe(plain,red,v(x-w/2-.56,h+d*.155+.36,z),v(x+w/2+.56,h+d*.155+.36,z),.2)
    for(const k of pair)frame(x+k*w/2,h,z,k*Math.PI/2,()=>{
      const tri=new T.Shape()
      tri.moveTo(-d/2,0);tri.lineTo(d/2,0);tri.lineTo(0,d*.155)
      put(new T.ShapeGeometry(tri),plain,cream,0,0,0)
    })
    if(index%3===1){
      pole(dark,x-2,h+1,z,2.3,.041)
      for(let i=0;i<3;i++)box(plain,dark,x-2,h+2.4+i*.33,z,1.18-i*.21,.052,.048)
    }
    sides(o,(span,side)=>{
      for(const k of pair) {
        const wx=span*.314*k
        box(plain,cream,k*(span*.5-.135),h*.48,.033,.23,h*.95,.12)
        box(plain,paint,wx,1.85,.043,1.8,1.59,.102)
        put(quad,windowGlass,0xffffff,wx,1.85,.1,1.56,1.36)
        box(plain,cream,wx,1.85,.12,.065,1.38,.08)
        box(plain,cream,wx,2,.12,1.6,.065,.08)
        box(plain,cream,wx,1.04,.1,1.94,.13,.24)
        if(h>5){
          box(plain,paint,wx,4.11,.035,1.71,1.29,.086)
          put(quad,windowGlass,0xffffff,wx,4.11,.1,1.5,1.07)
          box(plain,cream,wx,4.11,.12,.072,1.14,.066)
        }
      }
      if ((index+side)%3===2){
        const w=Math.min(span*.34,3.4)
        box(plain,paint,0,1.54,.05,w+.21,3.08,.16)
        box(plain,0x7c9096,0,1.46,.13,w,2.92,.1)
        for(let j=0;j<15;j++)box(plain,0x596a70,0,.19+j*.18,.19,w,.032,.049)
        box(plain,paint,0,3.04,.35,w+.35,.22,.82)
        sign('MGS',0,2.29,.22,1.04,.39)
        return
      }
      box(plain,dark,0,1.34,.045,1.94,2.68,.14)
      box(metal,paint,0,1.27,.123,1.73,2.54,.048)
      for(const k of pair){
        box(plain,paint,k*.4,1.72,.142,.62,1.07,.076)
        box(plain,gold,k*.12,1.14,.218,.069,.31,.049)
      }
      box(plain,paint,0,2.78,.44,2.58,.11,1)
      const business=['海港商行','澎島漁會','海風旅店','南海冰廠','海灣小館','漁具行','船舶維修'][(index+side)%7]
      sign(business,0,3.38,.05,2.67,.8,'#f9f4d4','#1b5161')
      for(const k of pair){
        put(new T.SphereGeometry(1,10,6),plain,0xdf4023,k*1.18,2.4,.27,.19,.29,.19)
        pole(gold,k*1.18,2.03,.27,.12,.07)
        pole(gold,k*1.18,2.66,.27,.1,.07)
      }
    })
  }

  function beacon({x,z,w,d,h}) {
    box(slab,0xfdf3e8,x,h/2,z,w,h,d)
    box(plain,red,x,h-.18,z,w+.21,.36,d+.21)
    pole(0x38434a,x,h,z,.72,3.52,32)
    for(let i=0;i<5;i++){
      put(new T.CylinderGeometry(2.77-i*.21,2.98-i*.21,2.65,24),plain,i%2?red:cream,x,h+2.04+i*2.65,z)
    }
    pole(dark,x,17.4,z,.47,2.96,32)
    pole(0x205b7f,x,17.87,z,2.64,1.75,24)
    pole(0x364350,x,20.45,z,.26,2.1,24)
    put(new T.ConeGeometry(2.2,1.3,24),plain,red,x,21.36,z)
    pole(dark,x,21.96,z,2.2,.078)
    pole(gold,x,24.1,z,.24,.15)
    for(let i=0;i<16;i++)frame(x,17.8,z,i*Math.PI/8,()=>{
      box(plain,dark,0,1.35,1.75,.1,2.7,.12)
      box(lit,0xffed9d,0,1.34,1.74,.57,1.72,.08)
      box(plain,dark,0,.58,2.74,.077,1.18,.077)
      box(plain,dark,0,1.12,2.74,1.12,.078,.078)
    })
    for(let j=0;j<4;j++)frame(x,0,z,j*Math.PI/2,()=>{
      for(const [y,r] of [[5.65,2.97],[10.85,2.51],[16.02,2.12]]){
        box(plain,dark,0,y,r,.59,.93,.13)
        box(plain,0x6598af,0,y,r+.074,.44,.77,.028)
        box(plain,cream,0,y-.53,r,.78,.09,.31)
      }
    })
    sides({x,z,w,d},(span,side)=>{
      box(plain,0x20506b,0,1.67,.092,4.8,1.46,.2)
      sign(side<2?'碼頭   PIER   ▶':'◀   PIER   碼頭',0,1.67,.207,4.3,.81)
    })
  }
  map.boxes.forEach((o,i)=>o.kind==='beacon'?beacon(o):o.kind==='house'?home(o,i):cover(o,i))

  // Submarine alongside the boarding ramp, beyond the collision perimeter.
  frame(40,0,-23,0,()=>{
    const hull=0x243341
    put(new T.SphereGeometry(1,48,24),plain,hull,0,-1.93,0,4.46,3.55,21)
    box(plain,dark,0,1.46,0,2.6,.33,14.1)
    box(plain,hull,0,3.2,-3,2,3.85,5.25)
    for(const k of pair)pole(hull,0,1.55,-3+k*2.62,3.55,1,16)
    box(plain,0x0e1e28,0,4.71,-3,2.1,.32,5.22)
    box(plain,0x2b4653,0,3.78,-3,7.8,.24,1.45)
    for(let j=0;j<4;j++){
      const top=[7,9,8,7][j]
      pole(dark,0,5,-5+j,top-5,.11)
      pole(0x778d91,0,top-.61,-5+j,.32,.135)
      box(plain,0x516575,0,top,-5+j,.28,.26,.71)
      box(lit,j%2?0x3ec9f7:0xff4242,0,top+.18,-5+j,.12,.13,.11)
    }
    frame(-1.03,3,-4,-Math.PI/2,()=>sign('MGS  82',0,0,.04,2.6,1.03))
    for(let i=0;i<3;i++){
      box(plain,0x4c5864,-1.04,2.3+i*.24,-1.4,.11,.098,1.06)
    }
    for(let i=0;i<9;i++){
      pole(0x61737a,-1.06,1.6+i*.34,-5.14,.07,.12)
    }
    for(let j=-6;j<=6;j++)box(plain,0x0d1921,-3.68,.016,j*1.6,.26,.28,.84)
    box(plain,0x435466,0,1.3,17,1,3.52,2.3)
    box(plain,dark,0,.59,17,7.72,.28,2.1)
  })
  frame(36.6,.78,-23,Math.PI/2,()=>{
    frame(0,0,0,0,()=>{
      box(metal,0xaabcc1,0,0,0,3.4,.22,5.66)
      for(const s of pair){
        box(plain,gold,s*1.57,1,0,.08,.095,5.65)
        for(let i=-2.7;i<2.8;i+=.9)box(plain,dark,s*1.57,.5,i,.08,1.05,.08)
      }
      for(let i=0;i<14;i++)box(plain,0x434f5b,0,.115,-2.58+.39*i,3.06,.018,.058)
    },-.29)
  })
  for(let j=0;j<4;j++){
    const edge=(j%2?map.width:map.depth)/2, span=j%2?map.depth:map.width
    frame(0,0,0,j*Math.PI/2,()=>{
      box(slab,dark,0,-1.66,-edge-.15,span,3,.33)
      for(let x=-span/2;x<span/2;x+=2){
        if(j===3&&Math.abs(x+23)<3)continue
        box(plain,dark,x+1,.14,-edge,2,.28,.32)
        box(plain,gold,x+.5,.14,-edge,1,.32,.33)
        pole(dark,x,.24,-edge,.71,.065)
        for(const h of [.53,.95])box(plain,0x607884,x+1,h,-edge,2.01,.045,.045)
      }
    })
  }
  // Blue water broken by distant groups of columnar basalt stacks.
  for(let n=0;n<10;n++){
    const a=n*Math.PI*.2+.14, radius=83+random()*33
    for(let j=0;j<25;j++){
      const t=j*2.4,d=Math.sqrt(j)*2.16
      const h=(15-d*.94)*(.45+random()*.7)
      const x=Math.cos(a)*radius+d*Math.sin(t),z=Math.sin(a)*radius+d*Math.cos(t)
      pole(0x465b5b,x,-3,z,h,2.45,6)
      pole(0x638e50,x,h-3,z,.65,2.47,6)
    }
  }
  for(const [x,z,yaw] of [[39,20,.7],[-26,-55,-2.2],[31,-52,2.1]]){
    frame(x,0,z,yaw,()=>{
      box(slab,0xacb0ae,0,-1.8,0,6.2,3.6,6.2)
      pole(dark,0,-4,0,14,1.55)
      for(const n of [1,2,8,9])pole(gold,0,n,0,.41,1.59)
      box(plain,gold,0,10,0,4,2,5)
      box(plain,0x305371,0,11.68,.4,2,1.6,2.6)
      for(const k of pair){
        pipe(plain,gold,v(k,11,0),v(k,21,14),.21)
        pipe(plain,gold,v(k,12,0),v(k,22,14),.21)
        pipe(plain,dark,v(k,10,-2),v(k,21,14),.053)
        for(let i=0;i<14;i++)pipe(plain,gold,v(k,11+i*10/14,i),v(k,12+(i+1)*10/14,i+1),.09)
      }
      box(plain,gold,0,21,14,2.5,.6,.68)
      pole(dark,0,15,14,6,.044)
      box(plain,dark,0,15,14,.43,.66,.45)
    })
  }
  // Fishing boats outside the harbour perimeter provide scale to the cliffs.
  for(const [x,z,yaw] of [[62,-4,-.55],[-54,-9,.86],[21,64,1.4],[-8,-73,.8]]){
    frame(x,0,z,yaw,()=>{
      put(new T.SphereGeometry(1,18,10),plain,0x084b61,0,-1.1,0,2.25,1.3,7.6)
      box(plain,red,0,-.36,0,3.84,.36,10.05)
      box(plain,cream,0,.57,-1.7,3.24,1.57,4.7)
      box(plain,0x316985,0,1.16,-1.7,3.34,.72,4.82)
      box(plain,cream,0,1.66,-1.7,3.8,.26,5.34)
      pole(dark,0,1.75,-2.7,3.49,.077)
      box(plain,red,.62,4.86,-2.7,1.2,.72,.04)
      pole(dark,0,0,3.5,3,.063)
      cable(0,5.13,-2.7,0,2.9,3.5)
    })
  }
  cable(-13,5.8,29,-14,4.74,13)
  cable(13,4.7,30,10,6.43,13)
  cable(-26,6.38,0,-29,5,-15)
  return ocean(group)
}
