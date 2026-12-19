import * as T from 'three'

const v = (x,y,z) => new T.Vector3(x,y,z)
const dark=0x29313a, silver=0xb6c3c3, orange=0xe67623, gold=0xf9a231

export function structures({frame,box,put,pipe,metal,plain,lit}) {
  function catwalk(x,y,z,length,yaw=0) {
    frame(x,y,z,yaw,()=>{
      box(metal,dark,0,0,0,length,.38,2.1)
      for(const k of [-1,1]){
        box(metal,silver,0,-.24,k,length,.1,.15)
        box(plain,gold,0,.69,k,length,.045,.045)
        box(plain,gold,0,1.15,k,length,.055,.055)
        for(let i=-length/2+.1;i<length/2;i+=1.45)box(plain,dark,i,.68,k,.06,1.12,.06)
      }
      for(let i=-length/2;i<length/2;i+=1.55)box(metal,dark,i,-.28,0,.12,.18,2.1)
    })
  }
  function antenna(x,y,z,height,radome=false) {
    const width = radome?1.1:.48, steps=Math.floor(height/2),step=height/steps
    frame(x,y,z,0,()=>{
      for(let i=0;i<4;i++)frame(0,0,0,i*Math.PI/2,()=>{
        for(let j=0;j<steps;j++){
          const color=radome?dark:j%2?0xc84a30:silver
          box(metal,color,-width,j*step+step/2,width,.14,step,.14)
          pipe(plain,color,v(-width,j*step,width),v(width,j*step+step,width),.041,5)
          pipe(plain,color,v(width,j*step,width),v(-width,j*step+step,width),.041,5)
          box(plain,color,0,j*step,width,2*width,.08,.08)
        }
      })
      if(radome){
        box(metal,dark,0,height,0,5,.52,5)
        for(let i=0;i<4;i++)frame(0,0,0,i*Math.PI/2,()=>{
          box(plain,gold,0,height+.9,2.4,4.9,.08,.08)
          for(let x=-2.4;x<=2.4;x+=1.2)box(plain,dark,x,height+.4,2.4,.05,1,.05)
        })
        const dome = new T.IcosahedronGeometry(2.95,4)
        put(dome,plain,0xe2e9ed,0,height+2.4,0)
        box(metal,silver,2,height+1.9,2,.09,3.4,.09)
        box(lit,0xff3418,2,height+3.6,2,.15,.27,.15)
      } else {
        for(let i=0;i<3;i++)frame(0,0,0,2*i*Math.PI/3,()=>{
          box(plain,dark,0,height-.8,.6,.12,.13,1.5)
          box(metal,silver,0,height-.8,1.3,.45,1.9,.23)
          box(plain,dark,0,height+.3,.94,.036,2.7,.036)
        })
        box(plain,dark,0,height+.9,0,.11,2.8,.11)
        box(lit,0xff3614,0,height+2.3,0,.19,.34,.19)
      }
    })
  }
  function dish(x,y,z,R,yaw) {
    const pole=(color,a,b,r,sides=8)=>pipe(metal,color,a,b,r*R,sides)
    frame(x,y,z,yaw,()=>{
      pole(0x545c63,v(0,0,0),v(0,.13*R,0),.38,24)
      for (let i=0;i<4;i++)frame(0,0,0,i*Math.PI/2,()=>{
        pole(0x80888a,v(.21*R,.1*R,.21*R),v(.09*R,.51*R,.09*R),.061)
        pole(dark,v(.21*R,.1*R,.21*R),v(-.09*R,.51*R,.09*R),.025)
        box(plain,gold,0,R*.22,.32*R,.64*R,.06,.06)
        for(let i=-3;i<=3;i++)box(plain,gold,i*.1*R,.16*R,.32*R,.043,.12*R,.043)
      })
      pole(dark,v(0,.41*R,0),v(0,.58*R,0),.21,16)
      pole(0x697276,v(-.27*R,.57*R,0),v(.27*R,.57*R,0),.13,16)
      frame(0,.76*R,0,0,()=>{
        const point=(t,r,height=.32*r*r)=>v(Math.cos(t)*r*R, height*R, Math.sin(t)*r*R)
        // Backing lattice and a turned parabola with a separate rolled lip.
        const profile = []
        for(let i=0;i<=20;i++)profile.push(new T.Vector2(i/20,.32*(i/20)**2))
        profile.push(new T.Vector2(1,.305))
        for(let i=19;i>=0;i--)profile.push(new T.Vector2(i/20,.32*(i/20)**2-.015))
        const bowl=new T.LatheGeometry(profile.reverse(),64)
        put(bowl,plain,0xe9ede7,0,0,0,R,R,R)
        const step=Math.PI*2/24
        for(let i=0;i<24;i++){
          const t=step*i,t2=t+step
          pole(silver,point(t,1),point(t2,1),.011)
          pole(0x687078,point(t,.95,.18),point(t2,.95,.18),.008)
          pole(0x687078,point(t,.58,-.09),point(t2,.58,-.09),.007)
          pole(dark,point(t,.95,.18),point(t,.58,-.09),.012)
          pole(dark,point(t,.95,.18),point(t2,.58,-.09),.005)
          pole(dark,point(t,.58,-.09),point(t,.15,-.22),.012)
          pole(0x687078,point(t,.95,.18),point(t,1),.009)
          pole(0x687078,point(t,.95,.18),point(t2,1),.006)
          for (let j=1;j<5;j++) {
            const r=j/5, h=.32*r*r+.002
            pole(0x9aa5aa,point(t,r,h),point(t2,r,h),.0016,4)
            pole(0x9aa5aa,point(t,r,h),point(t,r+.2,.32*(r+.2)**2+.002),.0017,4)
          }
        }
        pole(0xabb2b8,v(0,0,0),v(0,R*.32,0),.058,12)
        pole(dark,v(0,R*.26,0),v(0,R*.3,0),.071,12)
        pole(dark,v(0,R*.75,0),v(0,R*.83,0),.09,12)
        pole(silver,v(0,R*.83,0),v(0,R*.94,0),.039,12)
        for(let j=0;j<3;j++){
          const t=j*2*Math.PI/3+.36
          for(const sign of [-1,1])pole(dark,point(t+sign*.065,.83),point(t+sign*.4,.06,.81),.011)
        }
      },.8)
    })
  }
  function cable(x,y,z,endX,endY,endZ) {
    const start=v(x,y,z),end=v(endX,endY,endZ)
    let prev=start
    for(let i=1;i<=12;i++){
      const p=start.clone().lerp(end,i/12)
      p.y-=Math.sin(Math.PI*i/12)*1.8
      pipe(plain,dark,prev,p,.026,4)
      prev=p
    }
  }
  return {catwalk,antenna,dish,cable}
}
