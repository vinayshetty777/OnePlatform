// Decorative canvases run on their own clocks. A slow OS motion preference
// keeps the homepage reels, globe and voice gently moving without an entrance.
const gentle=matchMedia("(prefers-reduced-motion: reduce)");
function animateCanvas(canvas,paint){
  const ctx=canvas.getContext("2d");
  if(!ctx)return;
  let visible=false,frame=0,time=0,last,w=0,h=0;
  const homepage=canvas.id==="earth" || canvas.id==="voice";
  function draw(dt=0){
    if(!w||!h)return;
    const dpr=Math.min(devicePixelRatio,2);
    if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){
      canvas.width=Math.round(w*dpr);
      canvas.height=Math.round(h*dpr);
    }
    ctx.save();
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.clearRect(0,0,w,h);
    paint(ctx,w,h,time,canvas,dt);
    ctx.restore();
  }
  function tick(now){
    const elapsed=last==null?0:now-last;
    if(last==null || elapsed>=(gentle.matches?64:32)){
      const dt=Math.min(80,elapsed)/1000*(gentle.matches ? .22 : 1);
      last=now;
      time+=dt;
      draw(dt);
    }
    frame=requestAnimationFrame(tick);
  }
  function sync(){
    cancelAnimationFrame(frame);
    last=undefined;
    if(!visible || document.hidden)return;
    draw();
    if(homepage || !gentle.matches)frame=requestAnimationFrame(tick);
  }
  canvas.addEventListener("redraw",sync);
  document.addEventListener("visibilitychange",sync);
  gentle.addEventListener("change",sync);
  window.addEventListener("pageshow",sync);
  new ResizeObserver(([entry])=>{
    w=entry.contentRect.width;
    h=entry.contentRect.height;
    if(visible)draw();
  }).observe(canvas);
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;sync();}).observe(canvas);
}

const radians=Math.PI/180;
// Stylised land silhouettes, sampled once on an equal-spacing latitude grid.
const coastlines=[
  [[-168,68],[-150,71],[-115,70],[-92,73],[-81,58],[-62,62],[-53,48],[-72,43],[-81,30],[-81,25],[-89,30],[-97,26],[-91,19],[-86,21],[-83,11],[-78,8],[-90,13],[-106,20],[-126,47],[-133,57],[-155,60],[-165,54]],
  [[-80,9],[-64,11],[-47,1],[-35,-6],[-50,-29],[-63,-46],[-68,-55],[-75,-40],[-72,-19],[-82,-5]],
  [[-71,78],[-43,83],[-12,76],[-44,59],[-57,65]],
  [[-17,15],[-16,26],[-6,36],[11,37],[16,32],[32,31],[43,12],[51,12],[40,-6],[34,-25],[18,-35],[11,-17],[13,-5],[8,5],[-5,4]],
  [[-10,36],[-8,44],[0,44],[-5,48],[9,54],[18,55],[26,61],[17,63],[6,58],[11,66],[27,71],[44,67],[73,73],[102,78],[118,71],[144,72],[179,67],[157,54],[140,51],[126,36],[120,22],[106,16],[104,2],[97,14],[90,22],[77,7],[66,24],[56,27],[45,39],[35,35],[23,40],[19,45],[16,39],[8,44],[1,40]],
  [[33,30],[48,29],[59,22],[45,14]],[[112,-23],[130,-12],[139,-17],[145,-11],[154,-29],[146,-39],[123,-33],[114,-36]],
  [[-8,50],[-6,59],[1,52]],[[130,31],[144,45],[141,35]],[[46,-25],[50,-12],[43,-20]],[[97,5],[109,-6],[128,-9],[112,-9]]
];
function inside(x,y,polygon){
  let hit=false;
  for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
    const [a,b]=polygon[i],[c,d]=polygon[j];
    if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a) hit=!hit;
  }
  return hit;
}
function spherePoint(lon,lat){
  const k=Math.cos(lat*radians);
  return [k*Math.sin(lon*radians),Math.sin(lat*radians),k*Math.cos(lon*radians)];
}
let dots;
function globe(ctx,w,h,time,canvas,dt){
  const dark=canvas.id!=="earth";
  if(!dots){
    dots=[];
    for(let y=-78;y<=81;y+=1.75)
      for(let x=-180;x<180;x+=1.75/Math.cos(y*radians))
        if(coastlines.some(shape=>inside(x,y,shape))) dots.push(spherePoint(x,y));
  }
  const r=Math.min(w,h)*.43;
  ctx.translate(w/2,h/2);
  ctx.rotate(-.16);
  ctx.scale(r,r);
  const lon=Number(canvas.dataset.lon || 13);
  const lat=Number(canvas.dataset.lat || 52);
  // Spin continuously. A new city takes the shortest route to the centre.
  if(canvas.longitude!==lon){
    canvas.longitude=lon;
    canvas.destination=lon;
    canvas.heading??=lon;
  }
  canvas.destination+=dt*13;
  const delta=(canvas.destination-canvas.heading)%360;
  canvas.heading+=(delta>180?delta-360:delta< -180?delta+360:delta)*(1-Math.exp(-dt*5));
  const angle=canvas.heading*radians;
  const s=Math.sin(angle),c=Math.cos(angle);
  const project=([x,y,z])=>[x*c-z*s,-.866*y+.5*(z*c+x*s),.866*(z*c+x*s)+.5*y];
  ctx.strokeStyle=dark?"#ffffff36":"#17171a28";
  ctx.lineWidth=.003;
  for(let i=0;i<10;i++){
    ctx.beginPath();
    ctx.ellipse(0,0,1,Math.max(.01,Math.abs(Math.cos(i*Math.PI/10))),.35,0,Math.PI*2);
    ctx.stroke();
  }
  ctx.fillStyle=dark?"#f8f8ff":"#151518";
  ctx.beginPath();
  for(const [a,b,d] of dots){
    const depth=d*c+a*s, z=.866*depth+.5*b;
    if(z<0)continue;
    const x=a*c-d*s,y=-.866*b+.5*depth;
    const radius=.004+.005*z;
    ctx.moveTo(x+radius,y);ctx.arc(x,y,radius,0,Math.PI*2);
  }
  ctx.fill();
  for(let j=0;j<2;j++){
    ctx.save();ctx.rotate(j?-.42:.65);
    ctx.strokeStyle=dark?"#ffffffaa":"#18181966";ctx.beginPath();
    ctx.ellipse(0,0,1.31,.45,0,0,Math.PI*2);ctx.stroke();
    ctx.beginPath();ctx.arc(1.31*Math.cos(time*.7+j*3),.45*Math.sin(time*.7+j*3),.022,0,Math.PI*2);
    ctx.fill();ctx.restore();
  }
  const [x,y,z]=project(spherePoint(lon,lat));
  if(z<=0)return;
  ctx.globalAlpha=Math.min(1,z*6);
  ctx.beginPath();ctx.arc(x,y,.067+.017*Math.sin(3*time),0,Math.PI*2);
  ctx.lineWidth=.01;ctx.stroke();ctx.fillStyle="#fff";ctx.fill();
  ctx.beginPath();ctx.arc(x,y,.038,0,Math.PI*2);ctx.fillStyle="#111";ctx.fill();
}

function voice(ctx,w,h,t){
  for(let i=0;i<29;i++){
    ctx.beginPath();
    for(let x=0;x<=w;x+=2){
      const u=x/w,phase=u*12+t*1.6+i*.13;
      const amplitude=Math.sin(Math.PI*u)**1.6;
      ctx.lineTo(x,h*(.5+.45*amplitude*Math.sin(phase)*Math.cos(5*u-t*.75+i*.045)));
    }
    ctx.strokeStyle="rgba(255,255,255,"+(.18+i*.018)+")";
    ctx.lineWidth=.85;ctx.stroke();
  }
}

// Abstract pages only. The artwork never reads applicant data or the sheet.
function pageShape(ctx,x,y,width,height,r=7){
  ctx.beginPath();
  ctx.roundRect(x,y,width,height,r);
  ctx.fill();
  ctx.stroke();
}
function miniature(ctx){
  ctx.fillStyle="#1d1d21";
  ctx.strokeStyle="#ffffffaf";
  ctx.lineWidth=1.2;
  pageShape(ctx,-51,-65,102,130);
  ctx.fillStyle="#f5f5f7";
  ctx.fillRect(-36,-46,35,5);
  for(let i=0;i<8;i++){
    ctx.fillStyle=i%3===0?"#ffffffa6":"#ffffff55";
    ctx.fillRect(-36,-28+i*10,[54,71,63,38,70,62,47,70][i],2);
  }
}
function scanner(ctx,w,h,t){
  const scale=Math.min(w/310,h/200);
  ctx.translate(w/2,h/2);
  ctx.scale(scale,scale);
  for(let i=0;i<12;i++){
    ctx.beginPath();
    ctx.strokeStyle="rgba(255,255,255,"+(.3-i*.018)+")";
    ctx.ellipse(0,0,87+i*7,77+i*3,t*.14+i*.055,0,2*Math.PI);
    ctx.stroke();
  }
  ctx.rotate(-.08+Math.sin(t*.7)*.055);
  miniature(ctx);
  const y=Math.sin(t*1.35)*54;
  const glow=ctx.createLinearGradient(0,y-18,0,y+18);
  glow.addColorStop(0,"#ffffff00");
  glow.addColorStop(.5,"#ffffff42");
  glow.addColorStop(1,"#ffffff00");
  ctx.fillStyle=glow;
  ctx.fillRect(-50,y-18,100,36);
  ctx.fillStyle="#fff";ctx.fillRect(-65,y-1,130,2);
  for(const x of [-65,65]){
    ctx.beginPath();ctx.arc(x,y,3,0,2*Math.PI);ctx.fill();
  }
}
function documents(ctx,w,h,t){
  const scale=Math.min(w/320,h/220);
  ctx.translate(w/2,h/2);
  ctx.scale(scale,scale);
  for(const i of [-1,1,0]){
    ctx.save();
    ctx.translate(i*(61+7*Math.cos(t)),Math.abs(i)*10+Math.sin(t+i*1.4)*7);
    ctx.rotate(.26*i+Math.sin(t*.9+i)*.06);
    miniature(ctx);
    ctx.restore();
  }
  ctx.beginPath();ctx.arc(43,49,21,0,2*Math.PI);
  ctx.fillStyle="#fff";ctx.fill();
  ctx.beginPath();ctx.moveTo(34,49);ctx.lineTo(41,56);ctx.lineTo(53,42);
  ctx.lineWidth=3;ctx.strokeStyle="#1b1b20";ctx.stroke();
}

const scenes={globe,voice,scanner,documents};
for(const canvas of document.querySelectorAll("canvas[data-scene]")){
  const scene=scenes[canvas.dataset.scene];
  if(scene)animateCanvas(canvas,scene);
}
