const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

function resize() {
  canvas.width = Math.floor(window.innerWidth * devicePixelRatio);
  canvas.height = Math.floor(window.innerHeight * devicePixelRatio);
}
resize();
addEventListener("resize", resize);

class Vec2 {
  constructor(x=0,y=0){ this.x=x; this.y=y; }
  clone(){ return new Vec2(this.x,this.y); }
  set(x,y){ this.x=x; this.y=y; return this; }
  add(v){ this.x+=v.x; this.y+=v.y; return this; }
  sub(v){ this.x-=v.x; this.y-=v.y; return this; }
  mul(s){ this.x*=s; this.y*=s; return this; }
  div(s){ this.x/=s; this.y/=s; return this; }
  len(){ return Math.hypot(this.x,this.y); }
  norm(){ const l=this.len(); if(l>1e-8){ this.x/=l; this.y/=l; } return this; }
  dot(v){ return this.x*v.x+this.y*v.y; }
  perp(){ return new Vec2(-this.y, this.x); }
  static add(a,b){ return new Vec2(a.x+b.x, a.y+b.y); }
  static sub(a,b){ return new Vec2(a.x-b.x, a.y-b.y); }
  static mul(a,s){ return new Vec2(a.x*s, a.y*s); }
}

function clamp(v,min,max){ return Math.max(min, Math.min(max, v)); }

const Input = {
  mx: 0, my: 0, worldMouse: new Vec2(),
  leftDown: false,
  rightDown: false,
  keys: new Set()
};

canvas.addEventListener("mousemove", (e)=>{
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  Input.mx = (e.clientX - rect.left) * scaleX;
  Input.my = (e.clientY - rect.top) * scaleY;
});

canvas.addEventListener("mousedown", (e)=>{
  if (e.button === 0) Input.leftDown = true;
  if (e.button === 2) Input.rightDown = true;
});
canvas.addEventListener("mouseup", (e)=>{
  if (e.button === 0) Input.leftDown = false;
  if (e.button === 2) Input.rightDown = false;
});
canvas.addEventListener("contextmenu", (e)=>{ e.preventDefault(); });

addEventListener("keydown",(e)=>{
  Input.keys.add(e.key.toLowerCase());
});
addEventListener("keyup",(e)=>{
  Input.keys.delete(e.key.toLowerCase());
});

class AABB {
  constructor(x,y,w,h){ this.x=x; this.y=y; this.w=w; this.h=h; }
  left(){ return this.x; }
  right(){ return this.x+this.w; }
  top(){ return this.y; }
  bottom(){ return this.y+this.h; }
  edges(){
    const p1 = new Vec2(this.left(), this.top());
    const p2 = new Vec2(this.right(), this.top());
    const p3 = new Vec2(this.right(), this.bottom());
    const p4 = new Vec2(this.left(), this.bottom());
    return [[p1,p2],[p2,p3],[p3,p4],[p4,p1]];
  }
  containsPoint(p){
    return p.x >= this.left() && p.x <= this.right() && p.y >= this.top() && p.y <= this.bottom();
  }
}

function raySegmentIntersection(ro, rd, a, b){
  const v1 = Vec2.sub(ro, a);
  const v2 = Vec2.sub(b, a);
  const v3 = new Vec2(-rd.y, rd.x);
  const denom = v2.dot(v3);
  if (Math.abs(denom) < 1e-8) return null;
  const t1 = (v2.x * v1.y - v2.y * v1.x) / denom;
  const t2 = v1.dot(v3) / denom;
  if (t1 >= 0 && t2 >= 0 && t2 <= 1){
    const hit = Vec2.add(ro, Vec2.mul(rd, t1));
    return { t: t1, p: hit };
  }
  return null;
}

function circleAABBResolve(px, py, r, box){
  let nx = clamp(px, box.left(), box.right());
  let ny = clamp(py, box.top(), box.bottom());
  let dx = px - nx, dy = py - ny;
  let d2 = dx*dx + dy*dy;
  if (d2 > r*r) return null;
  const d = Math.max(1e-6, Math.sqrt(d2));
  const pen = r - d;
  let nmx = dx / d, nmy = dy / d;
  if (d < 1e-6){
    if (Math.abs(px - box.left()) < Math.abs(px - box.right())) { nmx = -1; nmy = 0; }
    else if (Math.abs(px - box.right()) < Math.abs(px - box.left())) { nmx = 1; nmy = 0; }
    else if (Math.abs(py - box.top()) < Math.abs(py - box.bottom())) { nmx = 0; nmy = -1; }
    else { nmx = 0; nmy = 1; }
  }
  return { nx: nmx, ny: nmy, pen };
}

class World {
  constructor(){
    this.gravity = new Vec2(0, 2000);
    this.buildings = [];
    this.generate();
  }
  generate(){
    const baseY = 600;
    let x = -400;
    for (let i=0;i<120;i++){
      const w = 140 + Math.random()*120;
      const h = 150 + Math.random()*350;
      const gap = 120 + Math.random()*160;
      const y = baseY - h;
      this.buildings.push(new AABB(x, y, w, h));
      x += w + gap;
    }
  }
}

class Player {
  constructor(x,y){
    this.p = new Vec2(x,y);
    this.v = new Vec2(350,0);
    this.r = 16;
    this.onGround = false;
  }
}

class WebRope {
  constructor(){
    this.active = false;
    this.anchor = new Vec2();
    this.length = 0;
    this.minLen = 60;
    this.maxLen = 900;
  }
  attach(anchor, currentPos){
    this.active = true;
    this.anchor = anchor.clone();
    this.length = Vec2.sub(currentPos, anchor).len();
    this.length = clamp(this.length, this.minLen, this.maxLen);
  }
  detach(){
    this.active = false;
  }
  reel(delta){
    if (!this.active) return;
    this.length = clamp(this.length + delta, this.minLen, this.maxLen);
  }
}

class Camera {
  constructor(){
    this.pos = new Vec2(0,0);
  }
  update(target, dt){
    const desiredX = target.p.x - canvas.width*0.5;
    const desiredY = target.p.y - canvas.height*0.5;
    const lerp = 1 - Math.pow(0.001, dt);
    this.pos.x += (desiredX - this.pos.x) * lerp;
    this.pos.y += (desiredY - this.pos.y) * lerp;
  }
}

const world = new World();
const player = new Player(0, 100);
const web = new WebRope();
const cam = new Camera();

function tryAttachWeb(){
  const worldMouse = Input.worldMouse;
  const dir = Vec2.sub(worldMouse, player.p);
  if (dir.len() < 1e-3) return;
  dir.norm();
  let best = null;
  for (const b of world.buildings){
    for (const [a1,a2] of b.edges()){
      const hit = raySegmentIntersection(player.p, dir, a1, a2);
      if (hit && hit.t <= 1200){
        if (!best || hit.t < best.t) best = hit;
      }
    }
  }
  if (best){
    web.attach(best.p, player.p);
  }
}

function detachWeb(){
  web.detach();
}

function integrate(dt){
  const left = Input.keys.has("a") || Input.keys.has("arrowleft");
  const right = Input.keys.has("d") || Input.keys.has("arrowright");
  const wKey = Input.keys.has("w");
  const sKey = Input.keys.has("s");
  const detachKey = Input.keys.has(" ") || Input.rightDown;
  const resetKey = Input.keys.has("r");

  if (resetKey){
    player.p.set(0,100);
    player.v.set(350,0);
    web.detach();
  }

  if (Input.leftDown){
    tryAttachWeb();
  }
  if (detachKey){
    detachWeb();
  }

  if (wKey) web.reel(-500*dt);
  if (sKey) web.reel(500*dt);

  player.v.add(Vec2.mul(world.gravity, dt));

  if (web.active){
    const toAnchor = Vec2.sub(player.p, web.anchor);
    const dist = toAnchor.len();
    if (dist > 1e-5){
      const n = Vec2.mul(toAnchor, 1/dist);
      if (dist > web.length){
        player.p = Vec2.add(web.anchor, Vec2.mul(n, web.length));
        const vn = player.v.dot(n);
        if (vn > 0) player.v.add(Vec2.mul(n, -vn));
      } else if (dist < web.length){
        const slack = web.length - dist;
        const pull = Math.min(0, slack);
        if (pull !== 0){
          const vn = player.v.dot(n);
          if (vn < 0) player.v.add(Vec2.mul(n, -vn));
        }
      }
      const tangent = new Vec2(-n.y, n.x);
      let pump = 0;
      if (left) pump -= 1;
      if (right) pump += 1;
      if (pump !== 0){
        const pumpForce = 1800;
        player.v.add(Vec2.mul(tangent, pump*pumpForce*dt));
      }
    }
  } else {
    let air = 0;
    if (left) air -= 1;
    if (right) air += 1;
    if (air !== 0){
      const airAccel = 700;
      player.v.x += air*airAccel*dt;
      player.v.x = clamp(player.v.x, -900, 1200);
    }
  }

  player.p.add(Vec2.mul(player.v, dt));

  player.onGround = false;
  for (const b of world.buildings){
    const res = circleAABBResolve(player.p.x, player.p.y, player.r, b);
    if (res){
      player.p.x += res.nx * res.pen;
      player.p.y += res.ny * res.pen;
      const vn = player.v.x*res.nx + player.v.y*res.ny;
      if (vn < 0){
        player.v.x -= vn*res.nx;
        player.v.y -= vn*res.ny;
      }
      if (Math.abs(res.ny) > 0.5 && vn < -20) player.onGround = true;
    }
  }

  if (player.p.y > 4000){
    player.p.set(0,100);
    player.v.set(350,0);
    web.detach();
  }
}

function worldToScreen(v){
  return new Vec2(v.x - cam.pos.x, v.y - cam.pos.y);
}

function draw(){
  ctx.clearRect(0,0,canvas.width,canvas.height);

  const skyGrad = ctx.createLinearGradient(0,0,0,canvas.height);
  skyGrad.addColorStop(0, "#0b0e1a");
  skyGrad.addColorStop(1, "#0f1730");
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0,0,canvas.width,canvas.height);

  ctx.save();
  ctx.translate(-cam.pos.x, -cam.pos.y);

  ctx.strokeStyle = "#11182f";
  ctx.lineWidth = 2;
  for (let gx = -2000; gx < cam.pos.x + canvas.width + 2000; gx += 200){
    ctx.beginPath();
    ctx.moveTo(gx, -2000);
    ctx.lineTo(gx, 4000);
    ctx.stroke();
  }

  for (const b of world.buildings){
    ctx.fillStyle = "#1b2550";
    ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.fillStyle = "#243069";
    for (let wx = b.x+12; wx < b.x+b.w-8; wx += 36){
      for (let wy = b.y+12; wy < b.y+b.h-8; wy += 36){
        ctx.fillRect(wx, wy, 18, 22);
      }
    }
  }

  if (web.active){
    ctx.strokeStyle = "#9cd2ff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(web.anchor.x, web.anchor.y);
    ctx.lineTo(player.p.x, player.p.y);
    ctx.stroke();

    ctx.fillStyle = "#9cd2ff";
    ctx.beginPath();
    ctx.arc(web.anchor.x, web.anchor.y, 3, 0, Math.PI*2);
    ctx.fill();
  }

  ctx.fillStyle = "#e83232";
  ctx.beginPath();
  ctx.arc(player.p.x, player.p.y, player.r, 0, Math.PI*2);
  ctx.fill();

  ctx.restore();

  ctx.fillStyle = "#e3e7ff";
  ctx.font = `${14 * devicePixelRatio}px system-ui, sans-serif`;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText(`Speed: ${Math.round(player.v.len())} px/s`, 16*devicePixelRatio, (window.innerHeight-28)*devicePixelRatio);
}

let last = performance.now();
function loop(t){
  const dt = Math.min(1/30, (t - last)/1000);
  last = t;

  const rect = canvas.getBoundingClientRect();
  const mouseWorldX = cam.pos.x + (Input.mx / canvas.width) * rect.width * devicePixelRatio;
  const mouseWorldY = cam.pos.y + (Input.my / canvas.height) * rect.height * devicePixelRatio;
  Input.worldMouse.set(mouseWorldX, mouseWorldY);

  let steps = 2;
  for (let i=0;i<steps;i++){
    integrate(dt/steps);
    cam.update(player, dt/steps);
  }
  draw();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
