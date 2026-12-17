-- kaiju survivors
-- you are the monster. the army
-- is coming. survive ten minutes.
-- move with the d-pad; attacks
-- fire on their own. 🅾️/❎ roars.

b_sz,road=32,8
-- roof, roof edge, wall, windows
schemes={{13,6,5,10},{4,9,2,9},{6,7,13,12},{3,11,5,10},{2,14,1,14}}
run_len=600 -- seconds

-- foe kinds: 1 soldier 2 tank 3 heli
kd={}
for k in all(split("hp=2,sp=.32,r=2,xp=1,rng=34,cool=200|hp=14,sp=.17,r=4,xp=5,rng=50,cool=180,big=1|hp=9,sp=.55,r=4,xp=4,rng=44,cool=170,big=1,air=1|hp=14,sp=.4,r=4,xp=0,rng=64,cool=200,big=1,air=1","|")) do
 local t={}
 for kv in all(split(k)) do
  local a,b=unpack(split(kv,"="))
  t[a]=b
 end
 add(kd,t)
end

-- upgrades: id, name, hint, icon
ups={}
for u in all(split("claw/claw swipe/slash foes in front/32|stomp/stomp/ground shockwave/33|breath/fire breath/burn a line of foes/34|boulder/boulder toss/hurl rubble at foes/35|hide/thick hide/+5 max hp and heal/36|regen/regenerate/slowly heal/37|stride/long stride/move faster/38|magnet/appetite/longer pickup reach/39|rage/rage/attack more often/40|growth/growth/bigger body and hits/41","|")) do
 add(ups,split(u,"/"))
end
weapons={"claw","stomp","breath","boulder"}

cartdata("j0shw_kaiju_1")
state,tt,shk,flash,fcol="title",0,0,0,7

function _init()
 music(0,0,3)
end

-- helpers ----------------------

-- distance without overflow
function dist(dx,dy)
 local ax,ay=abs(dx),abs(dy)
 if (ax>120 or ay>120) return max(ax,ay)+min(ax,ay)/2
 return sqrt(dx*dx+dy*dy)
end

function norm(dx,dy)
 local d=dist(dx,dy)
 if (d<.01) return 0,0,0
 return dx/d,dy/d,d
end

function pout(s,x,y,c,o)
 for dx=-1,1 do
  for dy=-1,1 do print(s,x+dx,y+dy,o or 0) end
 end
 print(s,x,y,c)
end

function cprint(s,y,c,o)
 local w=print(s,0,-20)
 pout(s,64-w/2,y,c,o)
end

-- x,y,vx,vy,life,kind,radius,colour,gravity
function part(x,y,vx,vy,l,k,r,c,g)
 if (#pt<280) add(pt,{x=x,y=y,vx=vx,vy=vy,l=l,ml=l,k=k,r=r,c=c,g=g})
end

function shot(x,y,vx,vy,d,r,c,ex,tr)
 add(shots,{x=x,y=y,vx=vx,vy=vy,d=d,r=r,l=170,c=c,ex=ex,tr=tr})
end

-- pick a colour along a ramp of
-- hex digits by f (0 to 1)
function ramp(f,s)
 return tonum("0x"..sub(s,ceil(f*#s),ceil(f*#s)))
end

function fmt(s)
 return s\60 ..":"..(s%60<10 and "0" or "")..s%60
end

-- the city ---------------------
-- an endless grid of blocks.
-- each block holds a building
-- (or a park) made from a hash of
-- its position, so it is the same
-- every time you come back.

function bld(i,j)
 local k=i..","..j
 local b=city[k]
 if (b) return b
 local s=rnd(0x7fff)
 srand(i*7919+j*3571+seed)
 b={i=i,j=j,shk=0}
 local x0,y0=i*b_sz+road+1,j*b_sz+road+1
 if rnd()<.14 then
  b.park={}
  for n=1,3+rnd(4) do
   add(b.park,{x0+3+rnd(16),y0+3+rnd(16),2+rnd(2)})
  end
 else
  local w,h=10+flr(rnd(11)),9+flr(rnd(11))
  b.x,b.y,b.w,b.h=x0+flr(rnd(23-w)),y0+flr(rnd(23-h)),w,h
  b.ht=4+flr(rnd(rnd()<.25 and 12 or 6))
  b.c=1+flr(rnd(#schemes))
  b.hp=4+b.ht+flr(w*h/60)
  b.mx=b.hp
 end
 srand(s)
 city[k]=b
 return b
end

function solid(b)
 return b.w and not b.dead and not b.fall
end

-- circle touches building?
function cr(x,y,r,b)
 local dx,dy=x-mid(x,b.x,b.x+b.w),y-mid(y,b.y,b.y+b.h)
 return abs(dx)<r and abs(dy)<r and dx*dx+dy*dy<r*r
end

-- call fn on each standing building
-- touching a circle
function nearb(x,y,r,fn)
 for j=flr((y-r)/b_sz),flr((y+r)/b_sz) do
  for i=flr((x-r)/b_sz),flr((x+r)/b_sz) do
   local b=bld(i,j)
   if (solid(b) and cr(x,y,r,b)) fn(b)
  end
 end
end

-- sx,sy: where the blow came from.
-- a building falls away from it.
function hitb(b,dmg,sx,sy)
 if (not solid(b)) return
 b.hp-=dmg b.shk=6
 for n=1,2 do
  part(b.x+rnd(b.w),b.y-b.ht+rnd(b.h),rnd(2)-1,-rnd(1.5),20,5,0,rnd({5,6,13,schemes[b.c][1]}),.12)
 end
 if b.hp<=0 then
  local dx,dy=b.x+b.w/2-sx,b.y+b.h/2-sy
  b.fx,b.fy=0,sgn(dy)
  if (abs(dx)>abs(dy)) b.fx,b.fy=sgn(dx),0
  b.fall=0 flat+=1
  add(falling,b)
  sfx(3) shake(.6)
 end
end

-- push a ground foe out of the
-- building in its block
function push_out(f,r)
 local b=bld(f.x\b_sz,f.y\b_sz)
 if (not solid(b)) return
 local l,rr,t,bt=f.x-b.x+r,b.x+b.w+r-f.x,f.y-b.y+r,b.y+b.h+r-f.y
 local m=min(min(l,rr),min(t,bt))
 if m>0 then
  if (m==l) f.x-=l
  if (m==rr) f.x+=rr
  if (m==t) f.y-=t
  if (m==bt) f.y+=bt
 end
end

function prune()
 for k,b in pairs(city) do
  if abs(b.i*b_sz-px)>320 or abs(b.j*b_sz-py)>320 then
   city[k]=nil
  end
 end
end

-- a run ------------------------

function new_run()
 city,foes,shots,gems,pt,fxs,jets,falling,boss={},{},{},{},{},{},{},{}
 seed=flr(rnd(999))
 px,py,pvx,pvy,pfx,pfy,face,hp,mhp,inv=road/2,road/2,0,0,1,0,1,20,20,0
 lv,xp,nxt,step,roart,ppose,ppt=1,0,5,0,0,0,0
 W={}
 for u in all(ups) do W[u[1]]=0 end
 W.claw=1
 wt={claw=30,stomp=60,breath=60,boulder=60}
 gt,secs,kills,flat,hs,shk,flash,fcol=0,0,0,0,0,0,0,7
 sp_t,chain,chaint,regt,defc,banner,jt=90,0,0,0,5,0,600
 cx,cy=px-64,py-64
 state="play"
 music(0,0,3)
end

function _update60()
 tt+=1
 if state=="title" then
  if act() then
   new_run() sfx(13) shk=.6
  end
 elseif state=="play" then
  if hs>0 then
   hs-=1
  else
   upd_play()
  end
 elseif state=="up" then
  upd_up()
 elseif state=="dying" then
  dt-=1
  upd_fx()
  if (dt%7==0) boom(px+rnd(16)-8,py-rnd(16),1)
  if dt<=0 then
   state,endt="over",tt
   save()
  end
 else
  upd_fx()
  if tt>endt+60 and (act()) then
   state="title" music(0,0,3)
  end
 end
 if (shk>0) shk=max(0,shk-.04)
 if (flash>0) flash-=1
end

function upd_play()
 gt+=1
 if (gt%60==0) secs+=1
 local d=5-min(4,secs\120)
 if d<defc then
  defc,banner=d,150
  sfx(14)
  -- a boss: a giant of the unit
  -- the last defcon brought in
  local x,y=offscreen()
  boss=addfoe(5-d,x,y,true)
 end
 if secs>=run_len then
  state,endt="win",tt
  music(-1) sfx(11)
  save()
  return
 end
 -- test hook: gpio pin 1 jumps ahead
 if (peek(0x5f81)>0) secs=max(secs,peek(0x5f81)*10) poke(0x5f81,0)
 upd_player()
 upd_weapons()
 spawn()
 upd_foes()
 upd_shots()
 upd_gems()
 upd_jets()
 upd_fx()
 for b in all(falling) do
  b.fall+=1
  if (b.fall%3==0) dust(b.x+rnd(b.w)+b.fx*b.ht,b.y+b.h-rnd(4)+b.fy*b.ht,2)
  if (b.fall>=24) land(b)
 end
 -- camera leads where you walk
 cx+=(px-64+pvx*24-cx)*.08
 cy+=(py-62+pvy*24-cy)*.08
 if (banner>0) banner-=1
 if (gt%120==0) prune()
end

-- a toppled building lies across
-- the street: it crushes ground
-- units and knocks over the next
-- building like a domino.
function land(b)
 b.dead=true
 del(falling,b)
 local l=b.ht+2
 local x0,y0,x1,y1=b.x,b.y,b.x+b.w,b.y+b.h
 drop((x0+x1)/2,(y0+y1)/2,b.mx\6+2)
 if (b.fx>0) x1+=l
 if (b.fx<0) x0-=l
 if (b.fy>0) y1+=l
 if (b.fy<0) y0-=l
 b.x,b.y,b.w,b.h=x0,y0,x1-x0,y1-y0
 for n=1,6 do dust(x0+rnd(b.w),y0+rnd(b.h),3) end
 sfx(3) shake(.7)
 for f in all(foes) do
  if (not f.d.air and mid(x0,f.x,x1)==f.x and mid(y0,f.y,y1)==f.y) hurt_foe(f,40)
 end
 local o=bld(b.i+b.fx,b.j+b.fy)
 if solid(o) and o.x<x1 and o.x+o.w>x0 and o.y<y1 and o.y+o.h>y0 then
  hitb(o,99,o.x+o.w/2-b.fx,o.y+o.h/2-b.fy)
 end
end

function save()
 local s=secs
 if (s>dget(0)) dset(0,s)
 if (flat>dget(1)) dset(1,flat)
 if (kills>dget(2)) dset(2,kills)
end

-- the kaiju --------------------

function upd_player()
 local dx,dy=0,0
 if (btn(0)) dx-=1
 if (btn(1)) dx+=1
 if (btn(2)) dy-=1
 if (btn(3)) dy+=1
 if (dx!=0 and dy!=0) dx*=.707 dy*=.707
 if (dx!=0 or dy!=0) pfx,pfy=dx,dy
 if (dx!=0) face=sgn(dx)
 local sp=.72*(1+W.stride*.1)
 local slow=false
 nearb(px,py,5+W.growth,function(b)
  slow=true
  if (gt%4==0) hitb(b,1,px,py)
 end)
 if (slow) sp*=.55
 pvx+=(dx*sp-pvx)*.2
 pvy+=(dy*sp-pvy)*.2
 px=mid(-12000,px+pvx,12000)
 py=mid(-12000,py+pvy,12000)
 -- footsteps
 local s=abs(pvx)+abs(pvy)
 if s>.15 then
  local o=step\8
  step+=s
  if step\8!=o then
   for n=1,3 do dust(px+rnd(10)-5,py,1) end
   shake(.18)
   sfx(17)
  end
 end
 if (inv>0) inv-=1
 if (ppt>0) ppt-=1
 if W.regen>0 then
  regt+=1
  if regt>=330-W.regen*50 then
   regt=0 heal(1)
  end
 end
 if (roart>0) roart-=1
 if ((act()) and roart<=0) roar()
end

function shake(v) shk=max(shk,v) end
function act() return btnp(4) or btnp(5) end
function white() for c=1,15 do pal(c,7) end end

function heal(n)
 hp=min(mhp,hp+n)
end

function pose(p,t)
 ppose,ppt=p,t
end

function roar()
 roart=600
 pose(2,40)
 sfx(13) shk=1 hs=4 flash,fcol=2,7
 for n=0,2 do
  part(px,py-8,0,0,24+n*6,3,4+n*3)
 end
 for f in all(foes) do
  local nx,ny,d=norm(f.x-px,f.y-py)
  if d<56 then
   f.stun=100
   hurt_foe(f,2,nx*5,ny*5)
  end
 end
 for s in all(shots) do
  if (dist(s.x-px,s.y-py)<56) del(shots,s)
 end
end

function hurt_player(d)
 if (inv>0) return
 hp-=d inv=60
 shake(.7) flash,fcol=3,8
 sfx(8)
 if hp<=0 then
  hp=0
  state,dt="dying",110
  music(-1) sfx(15)
 end
end

-- attacks ----------------------


function upd_weapons()
 for k in all(weapons) do
  if W[k]>0 then
   wt[k]-=1
   if (wt[k]<=0) wt[k]=fire_w(k,W[k])*(1-W.rage*.08)
  end
 end
 for e in all(fxs) do
  e.t+=1
  if (e.u) e.u(e)
  if (e.t>=e.d) del(fxs,e)
 end
end

function nearest(x,y,r)
 local best,bd=nil,r
 for f in all(foes) do
  local d=dist(f.x-x,f.y-y)
  if (d<bd) best,bd=f,d
 end
 if (not best) return
 local nx,ny=norm(best.x-x,best.y-y)
 return best,nx,ny
end

function fire_w(k,l)
 local a=1+W.growth*.1
 if k=="claw" then
  local f,dx,dy=nearest(px,py-5,40*a)
  if (not f) dx,dy=pfx,pfy
  if (dx!=0) face=sgn(dx)
  pose(3,10)
  local r,dmg=(15+l*2)*a,3+l
  local ox,oy=px,py-5
  add(fxs,{t=0,d=10,x=ox,y=oy,dx=dx,dy=dy,r=r,dr=claw_fx})
  for f in all(foes) do
   local ex,ey=f.x-ox,f.y-oy
   local d=dist(ex,ey)
   if (d<r+f.r and ex*dx+ey*dy>-.25*d) hurt_foe(f,dmg,dx*2,dy*2)
  end
  nearb(ox+dx*r*.6,oy+dy*r*.6,r*.5,function(b) hitb(b,dmg,ox,oy) end)
  sfx(0)
  return 52-l*5
 elseif k=="stomp" then
  local r=(22+l*3)*a
  add(fxs,{t=0,d=14,r=r,dmg=2+l,hit={},u=stomp_u,dr=stomp_fx})
  nearb(px,py,r*.7,function(b) hitb(b,3+l,px,py) end)
  shake(.5)
  sfx(4)
  return 170-l*15
 elseif k=="breath" then
  local f,dx,dy=nearest(px,py,80)
  if (not f) dx,dy=face,0
  pose(2,30+l*8)
  add(fxs,{t=0,d=30+l*8,dx=dx,dy=dy,len=(40+l*5)*a,dmg=1+l\2,u=breath_u,dr=breath_fx})
  sfx(5)
  return 230-l*20
 else
  for n=0,l\2 do
   local tx,ty=px+rnd(80)-40,py+rnd(80)-40
   if #foes>0 then
    local f=rnd(foes)
    if (dist(f.x-px,f.y-py)<110) tx,ty=f.x,f.y
   end
   add(fxs,{t=-n*8,d=36,x0=px,y0=py-12,x=tx,y=ty,r=(13+l*2)*a,dmg=4+l*2,u=blast_u,dr=blast_fx})
  end
  sfx(6)
  return 160-l*12
 end
end

function claw_fx(e)
 local ang=atan2(e.dx,e.dy)
 local hd=-.2+.4*min(1,e.t/4)
 local c=e.t<3 and 7 or e.t<6 and 10 or 9
 for n=0,2 do
  local r=e.r-n*3
  local px,py
  for s=-.2,hd,.04 do
   local x,y=e.x+cos(ang+s)*r,e.y+sin(ang+s)*r
   if (px) line(px,py,x,y,c)
   px,py=x,y
  end
 end
end

function stomp_u(e)
 local p=e.t/e.d
 e.rr=e.r*(1-(1-p)*(1-p))
 for f in all(foes) do
  if not f.d.air and not e.hit[f] then
   local nx,ny,d=norm(f.x-px,f.y-py)
   if d<=e.rr then
    e.hit[f]=true
    hurt_foe(f,e.dmg,nx*3,ny*3)
   end
  end
 end
end

function stomp_fx(e)
 local r=e.rr or 0
 local c=e.t<4 and 7 or e.t<9 and 6 or 5
 oval(px-r,py-r*.6,px+r,py+r*.6,c)
end

function mouth()
 return px+face*6,py-11
end

function breath_u(e)
 -- turn slowly toward the nearest foe
 local f,dx,dy=nearest(px,py,90)
 if f then
  e.dx+=(dx-e.dx)*.06 e.dy+=(dy-e.dy)*.06
  e.dx,e.dy=norm(e.dx,e.dy)
 end
 if (e.dx!=0) face=sgn(e.dx)
 local ox,oy=mouth()
 if e.t%5==0 then
  for f in all(foes) do
   local ex,ey=f.x-ox,f.y-(f.d.air and oy or oy+6)
   local tp=ex*e.dx+ey*e.dy
   if (tp>0 and tp<e.len and abs(ex*e.dy-ey*e.dx)<6+f.r) hurt_foe(f,e.dmg,e.dx*.6,e.dy*.6)
  end
  for s=8,e.len,8 do
   nearb(ox+e.dx*s,oy+6+e.dy*s,3,function(b) hitb(b,e.dmg,ox,oy) end)
  end
 end
 local s=rnd(e.len)
 part(ox+e.dx*s,oy+e.dy*s,e.dx*.5,-.3,14,1,2)
end

function breath_fx(e)
 local ox,oy=mouth()
 for s=0,e.len,3 do
  local p=s/e.len
  local r=1+p*4+rnd(1.5)
  local c=p<.15 and 7 or rnd({10,9,9,8})
  circfill(ox+e.dx*s+rnd(2)-1,oy+e.dy*s+rnd(2)-1,r,c)
 end
 line(ox,oy,ox+e.dx*e.len*.6,oy+e.dy*e.len*.6,7)
end



-- the army ---------------------

function offscreen()
 local a=rnd()
 local x,y=px+cos(a)*100,py+sin(a)*100
 -- snap onto the nearest road
 local sx,sy=flr(x/b_sz)*b_sz+road/2,flr(y/b_sz)*b_sz+road/2
 if abs(x-sx)<abs(y-sy) then x=sx else y=sy end
 return x,y
end

function addfoe(k,x,y,big)
 local s=big and (k==1 and 3 or 2) or 1
 local f=add(foes,{k=k,d=kd[k],x=x,y=y,hp=(big and 30*k+20 or kd[k].hp)*(1+secs/400),kx=0,ky=0,fl=0,
  cd=60+rnd(80),ani=rnd(20),face=1,ax=1,ay=0,dir=rnd({-1,1}),stun=0,boss=big,s=s,r=kd[k].r*s})
 f.mhp=f.hp
 return f
end

function spawn()
 local m=secs/60
 sp_t-=1
 if (sp_t>0 or #foes>=min(48,14+m*6)) return
 sp_t=max(18,85-m*9)
 local x,y=offscreen()
 local r=rnd()
 if defc<=3 and r<.2 then
  addfoe(3,x,y)
 elseif defc<=4 and r<.45 then
  addfoe(2,x,y)
 else
  for n=1,2+rnd(2+m) do
   addfoe(1,x+rnd(12)-6,y+rnd(12)-6)
  end
 end
end

function upd_foes()
 for f in all(foes) do
  local d=f.d
  local nx,ny,dd=norm(px-f.x,py-f.y)
  f.ani+=1
  if f.stun>0 then
   f.stun-=1
  elseif d.air then
   -- circle the kaiju
   local pull=mid(-1,(dd-d.rng)/20,1)
   f.x+=(-ny*f.dir+nx*pull)*d.sp
   f.y+=(nx*f.dir+ny*pull)*d.sp
   f.face=sgn(nx)
  else
   local mv=0
   if (dd>d.rng) mv=d.sp
   if (dd<d.rng-14) mv=-d.sp*.5
   f.x+=nx*mv f.y+=ny*mv
   if (mv!=0) f.hz=abs(nx)>abs(ny)
   f.face=sgn(nx)
  end
  f.ax+=(nx-f.ax)*.1 f.ay+=(ny-f.ay)*.1
  f.x+=f.kx f.y+=f.ky
  f.kx*=.8 f.ky*=.8
  if (not d.air) push_out(f,f.r)
  if (f.fl>0) f.fl-=1
  -- shoot
  if (f.stun<=0) f.cd-=1
  f.aim=f.k==2 and f.cd<36
  if f.cd<=0 then
   f.cd=d.cool*(.8+rnd(.4))/f.s
   if (dd<d.rng+20 and #shots<24) fire(f)
  end
  -- underfoot
  local near=6+W.growth+f.r
  if not d.air and dd<near then
   if f.k==1 and not f.boss then
    f.hp=0
    sfx(16)
    kill(f)
   else
    f.x-=nx*(near-dd) f.y-=ny*(near-dd)
    if (gt%20==0) hurt_foe(f,1)
   end
  end
  if (dd>210 and not f.boss) del(foes,f)
 end
end

function fire(f)
 local air=f.d.air
 local ox,oy=f.x,f.y-(air and 9 or 2)
 local nx,ny=norm(px-ox,py-6-oy)
 if f.k==1 then
  shot(ox+nx*3,oy+ny*3,nx*.9,ny*.9,1,1,10)
  part(ox+nx*4,oy+ny*4,0,0,3,2,1)
  if (rnd()<.4) sfx(9)
 elseif f.k==2 then
  shot(ox+nx*6,oy+ny*6,nx*.85,ny*.85,3,2,8,true)
  part(ox+nx*6,oy+ny*6,0,0,4,2,3)
  dust(ox+nx*6,oy+ny*6,2)
  sfx(10)
 elseif f.k==4 then
  for n=1,7 do
   bomb(f.x+nx*n*16,f.y+ny*n*16,-n*4)
  end
  sfx(18)
 else
  for n=-1,1,2 do
   local a=atan2(nx,ny)+n*.03
   shot(ox,oy,cos(a),sin(a),2,1,9,false,true)
  end
  sfx(10)
 end
end

function hurt_foe(f,dmg,kx,ky)
 f.hp-=dmg f.fl=4
 local k=(f.d.big or f.boss) and .3 or 1
 f.kx+=(kx or 0)*k f.ky+=(ky or 0)*k
 part(f.x,f.y-2,rnd(2)-1,-rnd(1),8,0,0,0,.1)
 if f.hp<=0 then
  kill(f)
 else
  sfx(1)
 end
end

function kill(f)
 if (not del(foes,f)) return
 kills+=1
 local d=f.d
 boom(f.x,f.y-(d.air and 8 or 0),f.boss and 2 or d.big or 0)
 drop(f.x,f.y,f.boss and 30 or d.xp)
 if f.boss then
  if (f==boss) boss=nil
  heal(5) shake(1)
 end
end

function upd_shots()
 for s in all(shots) do
  s.x+=s.vx s.y+=s.vy s.l-=1
  if (s.tr and s.l%3==0) part(s.x,s.y,0,0,12,4,1)
  local hit=dist(s.x-px,s.y-py+7)<5+W.growth+s.r
  -- cover: ground fire stops at
  -- buildings; missiles fly over
  local b=bld(s.x\b_sz,s.y\b_sz)
  local wall=not s.tr and solid(b) and mid(b.x,s.x,b.x+b.w)==s.x and mid(b.y,s.y,b.y+b.h)==s.y
  if hit or wall or s.l<=0 then
   if (hit) hurt_player(s.d)
   if wall then
    part(s.x,s.y,0,-.3,6,4,1)
    if (s.ex) hitb(b,s.d,s.x-s.vx*9,s.y-s.vy*9)
   end
   if (s.ex) boom(s.x,s.y,0)
   del(shots,s)
  end
 end
end

-- jets fly a bombing run along a
-- line that flashes first.
-- a lobbed boulder or a dropped
-- bomb: it flies from x0,y0 to x,y
-- then blows up. bombs (pl) can
-- hurt the kaiju too.
function blast_u(e)
 if e.t==e.d-1 then
  boom(e.x,e.y,1)
  if (e.pl and dist(e.x-px,e.y-py)<12) hurt_player(3)
  for f in all(foes) do
   local nx,ny,d=norm(f.x-e.x,f.y-e.y)
   if (d<e.r) hurt_foe(f,e.dmg,nx*3,ny*3)
  end
  nearb(e.x,e.y,e.r*.6,function(b) hitb(b,e.dmg,e.x,e.y) end)
 end
end

function blast_fx(e)
 if (e.t<0) return
 local p=e.t/e.d
 local x,y=e.x0+(e.x-e.x0)*p,e.y0+(e.y-e.y0)*p
 local h=e.pl and 0 or -sin(p/2)*34
 ovalfill(x-2,y-1,x+2,y+1,0)
 circfill(x,y-h,e.pl and 1 or 3,5)
 if (not e.pl) circfill(x-1,y-h-1,2,13)
end

function bomb(x,y,t)
 add(fxs,{t=t,d=12,x0=x,y0=y-24,x=x,y=y,r=14,dmg=8,pl=true,u=blast_u,dr=blast_fx})
end

function upd_jets()
 if defc<=2 then
  jt-=1
  if jt<=0 then
   jt=max(360,900-secs)
   local dx,dy=rnd({-1,1}),0
   if (rnd()<.5) dx,dy=0,dx
   add(jets,{x=px-dx*130,y=py-dy*130,cx=px,cy=py,dx=dx,dy=dy,t=-80,hz=dx!=0,n=0})
   sfx(18)
  end
 end
 for j in all(jets) do
  j.t+=1
  if (j.t==0) sfx(19)
  if j.t>0 then
   j.x+=j.dx*4 j.y+=j.dy*4 j.n+=4
   if (j.n%12==0 and abs(j.x-j.cx)+abs(j.y-j.cy)<70) bomb(j.x,j.y,0)
   if (j.n>260) del(jets,j)
  end
 end
end



-- isotopes ---------------------

function drop(x,y,n)
 while n>0 do
  local v=n>=6 and 3 or 1
  n-=v
  if #gems<90 then
   add(gems,{x=x,y=y,v=v,vx=rnd(3)-1.5,vy=rnd(3)-1.5,t=0})
  else
   rnd(gems).v+=v
  end
 end
end

function upd_gems()
 local mg=20+W.magnet*14
 local up=false
 for g in all(gems) do
  g.t+=1
  local dx,dy=px-g.x,py-6-g.y
  local d=max(.1,dist(dx,dy))
  if g.mag or (d<mg and g.t>15) then
   g.mag=true
   g.vx+=dx/d*.45 g.vy+=dy/d*.45
  end
  g.vx*=.88 g.vy*=.88
  g.x+=g.vx g.y+=g.vy
  if d<7 and g.t>15 then
   del(gems,g)
   xp+=g.v
   chain=gt-chaint<40 and min(chain+1,31) or 0
   chaint=gt
   sfx(7,-1,chain,1)
   part(g.x,g.y,0,0,5,3,1,11)
   if (xp>=nxt) up=true
  elseif d>240 then
   del(gems,g)
  end
 end
 if (up) levelup()
end

function levelup()
 xp-=nxt lv+=1
 nxt=flr(nxt*1.18+4)
 local pool={}
 for u in all(ups) do
  if (W[u[1]]<5) add(pool,u)
 end
 choices={}
 for n=1,min(3,#pool) do
  add(choices,deli(pool,1+flr(rnd(#pool))))
 end
 if (#choices==0) choices={{"snack","snack","heal 10",37}}
 sel,updelay=1,30
 state="up"
 sfx(11) flash,fcol=4,7
end

function upd_up()
 upd_fx()
 if updelay>0 then
  updelay-=1
  return
 end
 if (btnp(2)) sel=(sel-2)%#choices+1 sfx(12)
 if (btnp(3)) sel=sel%#choices+1 sfx(12)
 if act() then
  local id=choices[sel][1]
  if id=="snack" then
   heal(10)
  else
   W[id]+=1
   if (id=="hide") mhp+=5 heal(5)
   if (wt[id] and W[id]==1) wt[id]=20
  end
  sfx(13) shk=.4
  state="play"
  if (xp>=nxt) levelup()
 end
end

-- effects ----------------------
-- particle kinds: 0 spark,
-- 1 fireball into smoke, 2 flash,
-- 3 ring, 4 dust, 5 debris

function dust(x,y,s)
 part(x,y,rnd(1)-.5,-rnd(.4),16+s*8,4,s+rnd(2))
end

function boom(x,y,s)
 part(x,y,0,0,3,2,4+s*4)
 for n=1,4+s*5 do
  local a,v=rnd(),rnd(.6+s*.5)
  part(x,y,cos(a)*v,sin(a)*v-.2,14+rnd(10+s*8),1,2+rnd(1+s*1.5))
 end
 for n=1,3+s*4 do
  local a,v=rnd(),1+rnd(1.5)
  part(x,y,cos(a)*v,sin(a)*v-1,10+rnd(10),0,0,0,.1)
 end
 if (s>0) part(x,y,0,0,12,3,3)
 shake(.15+s*.2)
 sfx(s>0 and 3 or 2)
end

function upd_fx()
 for p in all(pt) do
  p.l-=1
  if p.l<=0 then
   del(pt,p)
  else
   p.x+=p.vx p.y+=p.vy
   if (p.g) p.vy+=p.g
   if p.k==1 or p.k==4 then
    p.vx*=.9 p.vy=p.vy*.9-.02
   end
  end
 end
end

function draw_fx()
 for p in all(pt) do
  local f=p.l/p.ml
  if p.k==0 then
   pset(p.x,p.y,ramp(f,"89a"))
  elseif p.k==1 then
   circfill(p.x,p.y,p.r*(.4+f*.6),ramp(f,"15589aa"))
  elseif p.k==2 then
   circfill(p.x,p.y,p.r,p.l>1 and 7 or 10)
  elseif p.k==3 then
   local r=p.r+(p.ml-p.l)*(p.c and .8 or 2)
   circ(p.x,p.y,r,p.c or ramp(f,"567"))
  elseif p.k==4 then
   circfill(p.x,p.y,p.r*f,ramp(f,"5d"))
  else
   pset(p.x,p.y,p.c)
  end
 end
end

-- drawing ----------------------

function _draw()
 if state=="title" then
  draw_title()
  return
 end
 local sx,sy=0,0
 if (shk>0) sx,sy=(rnd(2)-1)*shk*5,(rnd(2)-1)*shk*5
 camera(flr(cx+sx),flr(cy+sy))
 draw_city()
 for e in all(fxs) do
  if (e.dr==stomp_fx) stomp_fx(e)
 end
 for g in all(gems) do
  local c=(g.t+tt)%16<8 and 11 or 3
  if g.v>1 then
   circfill(g.x,g.y,2,c) pset(g.x,g.y,7)
  else
   circfill(g.x,g.y,1,c) pset(g.x,g.y,7)
  end
 end
 for f in all(foes) do
  if (not f.d.air) draw_foe(f)
 end
 if (state!="over") draw_kaiju()
 for e in all(fxs) do
  if (e.dr!=stomp_fx) e.dr(e)
 end
 for f in all(foes) do
  if (f.d.air) draw_foe(f)
 end
 for s in all(shots) do
  circfill(s.x,s.y,s.r,s.c)
  pset(s.x,s.y,7)
 end
 draw_jets()
 draw_fx()
 -- point to a boss off screen
 if boss then
  local bx,by=mid(cx+3,boss.x,cx+124),mid(cy+12,boss.y,cy+108)
  if (bx!=boss.x or by!=boss.y) circfill(bx,by,2,tt%10<5 and 8 or 7)
 end
 camera()
 if flash>0 then
  fillp(▒)
  rectfill(0,0,127,127,fcol)
  fillp()
 end
 draw_hud()
 if (state=="up") draw_up()
 if (state=="over" or state=="win") draw_end()
end

function draw_city()
 cls(1)
 local x0,y0=flr(cx/b_sz)-1,flr(cy/b_sz)-1
 -- roads
 for i=x0,x0+5 do
  local x=i*b_sz
  rectfill(x,cy-8,x+road-1,cy+136,0)
  for y=flr(cy/8)*8,cy+128,8 do
   line(x+4,y,x+4,y+3,5)
  end
 end
 for j=y0,y0+5 do
  local y=j*b_sz
  rectfill(cx-8,y,cx+136,y+road-1,0)
  for x=flr(cx/8)*8,cx+128,8 do
   line(x,y+4,x+3,y+4,5)
  end
 end
 for j=y0,y0+5 do
  for i=x0,x0+5 do
   local x,y=i*b_sz+road,j*b_sz+road
   rect(x,y,x+b_sz-road-1,y+b_sz-road-1,13)
   draw_b(bld(i,j))
  end
 end
end

function draw_b(b)
 if b.park then
  local x,y=b.i*b_sz+road+1,b.j*b_sz+road+1
  rectfill(x,y,x+21,y+21,3)
  for t in all(b.park) do
   local tx,ty,r=unpack(t)
   circfill(tx,ty+1,r,1)
   circfill(tx,ty,r,3)
   circfill(tx-1,ty-1,r-1,11)
  end
  return
 end
 local x,y,s,ht=b.x,b.y,schemes[b.c],b.ht
 local r,bt=x+b.w-1,y+b.h-1
 if b.dead then
  rectfill(x,y,r,bt,5)
  pset(x+2,y+2,13) pset(r-2,bt-2,s[1])
  return
 end
 if b.fall then
  local p=b.fall/24
  ht=flr(ht*(1-p))
  x+=b.fx*b.ht*p y+=b.fy*b.ht*p
  r,bt=x+b.w-1,y+b.h-1
 end
 if b.shk>0 or b.fall then
  b.shk-=1
  local o=flr(rnd(3))-1
  x+=o r+=o
 end
 local top,wall=y-ht,bt-ht+1
 rectfill(r+1,top+3,r+3,bt,0)
 rectfill(x,wall,r,bt,s[3])
 for wy=wall+1,bt-2,3 do
  for wx=x+2,r-2,3 do
   if (not b.fall and (wx-x+wy*5+b.i*7+b.j)%7>2) pset(wx,wy,s[4])
  end
 end
 rectfill(x,top,r,wall-1,s[1])
 rect(x,top,r,wall-1,s[2])
 if (b.ht>9) rectfill(x+3,top+3,x+5,top+4,s[3])
 if (b.ht>14) line(r-3,top,r-3,top-5,6) pset(r-3,top-6,tt%40<20 and 8 or 2)
end

function draw_kaiju()
 local x,y=flr(px),flr(py)
 local sz=16+W.growth*2
 ovalfill(x-sz/2,y-2,x+sz/2,y+2,0)
 local fr=step\8%2
 if (ppt>0) fr=ppose
 if inv>0 and inv%6<3 then
  white()
 end
 sspr(fr*16,0,16,16,x-sz/2,y-sz+1,sz,sz,face<0)
 pal()
end

-- sprite n drawn at scale z from
-- its top-left corner x,y
function zspr(n,x,y,z,fx,fy)
 sspr(n%16*8,n\16*8,8,8,x-4*z,y,8*z,8*z,fx,fy)
end

function draw_foe(f)
 local x,y,z=flr(f.x),flr(f.y),f.s
 -- bosses are red giants
 if (f.boss) pal({[3]=2,[11]=8,[5]=2,[6]=9,[13]=4,[15]=14})
 if (f.fl>0) white()
 if f.k==1 then
  zspr(8+f.ani\10%2,x,y-6*z,z,f.face<0)
 elseif f.k==2 then
  zspr(f.hz and 10 or 11,x,y-4*z,z)
  circfill(x,y,2*z,3)
  line(x,y,x+f.ax*6*z,y+f.ay*6*z,f.aim and tt%6<3 and 8 or 11)
 else
  fillp(░)
  circfill(x,y,7*z,13)
  fillp()
  ovalfill(x-3*z,y-1,x+3*z,y+1,0)
  zspr(f.k==4 and 13 or 12,x,y-13*z,z,f.face<0)
  if f.k==3 then
   local a=tt*.09
   local c,s=cos(a)*6*z,sin(a)*6*z
   line(x-c,y-11*z-s/3,x+c,y-11*z+s/3,6)
   line(x+s,y-11*z-c/3,x-s,y-11*z+c/3,13)
  end
 end
 pal()
end

function draw_jets()
 for j in all(jets) do
  if j.t<0 then
   -- the lane flashes before the run
   if tt%10<6 then
    fillp(0b1100110011001100.1)
    rectfill(j.dy==0 and cx or j.cx-9,j.dx==0 and cy or j.cy-9,j.dy==0 and cx+127 or j.cx+9,j.dx==0 and cy+127 or j.cy+9,8)
    fillp()
   end
  else
   ovalfill(j.x-3,j.y+5,j.x+3,j.y+7,0)
   spr(j.hz and 13 or 14,j.x-4,j.y-4,1,1,j.dx<0,j.dy<0)
  end
 end
end

function draw_hud()
 rectfill(0,0,127,3,0)
 rectfill(1,1,1+flr(125*min(1,xp/nxt)),2,11)
 rectfill(1,5,42,10,0)
 rectfill(2,6,2+flr(39*hp/mhp),9,hp<=mhp/4 and tt%20<10 and 14 or 8)
 pout(hp.."/"..mhp,4,6,7,2)
 pout("lv"..lv,46,6,11)
 pout(fmt(secs),70,6,7)
 local dc=defc<=2 and (tt%30<15 and 8 or 14) or defc==3 and 9 or 10
 pout("defcon "..defc,95,6,dc)
 -- roar meter
 if roart<=0 then
  pout("🅾️ roar",2,120,tt%30<20 and 10 or 9)
 else
  rectfill(2,121,32,124,0)
  rectfill(2,121,2+flr(30*(1-roart/600)),124,4)
 end
 if boss then
  rectfill(30,112,97,116,0)
  rectfill(31,113,31+flr(65*boss.hp/boss.mhp),115,8)
  pout("boss",57,106,8)
 end
 if banner>0 and banner%30>8 then
  cprint("\^w\^tdefcon "..defc,52,8,0)
  cprint(({"all units engage","air strikes authorized","gunships deployed","tanks rolling in"})[defc],66,7)
 end
end

function draw_up()
 fillp(▒)
 rectfill(0,0,127,127,0)
 fillp()
 cprint("\^w\^tlevel up!",12,10,4)
 for n=1,#choices do
  local u,y=choices[n],26+(n-1)*30
  local on=n==sel
  rectfill(10,y,117,y+25,on and 2 or 0)
  rect(10,y,117,y+25,on and (tt%20<10 and 10 or 9) or 5)
  spr(u[4],16,y+9)
  local l=W[u[1]] or 0
  print(u[2],30,y+4,on and 7 or 6)
  print(u[3],30,y+12,on and 15 or 13)
  print(l>0 and "lv"..l+1 or "new!",98,y+4,l>0 and 9 or 11)
 end
 if (updelay<=0) cprint("⬆️⬇️ choose  🅾️ take",118,6)
end

function draw_end()
 rectfill(4,10,123,125,0)
 rect(4,10,123,125,state=="win" and 9 or 2)
 local s=secs
 if state=="win" then
  cprint("\^w\^tthe army",14,10,4)
  cprint("\^w\^tretreats!",28,10,4)
  cprint("the city is yours",46,7)
 else
  cprint("\^w\^tkaiju down",20,8,2)
  cprint("the city survives... for now",40,6)
 end
 local rows={"survived",fmt(s),"buildings flattened",flat,"units destroyed",kills,"level reached",lv}
 for n=1,7,2 do
  local y,v=61+n*5,tostr(rows[n+1])
  print(rows[n],14,y,6)
  print(v,114-#v*4,y,7)
 end
 print("best "..fmt(dget(0)),14,108,13)
 if (tt>endt+60) cprint("🅾️ go again",118,tt%30<20 and 10 or 9)
end

function draw_title()
 cls(0)
 -- moon and skyline
 srand(4)
 for n=0,12 do
  local w,h=6+rnd(10),14+rnd(30)
  local x=n*11-4
  rectfill(x,112-h,x+w,127,1)
 end
 srand(t())
 -- the kaiju stomps
 local fr=tt\20%2
 local bx=40+sin(tt/400)*2
 if tt%40==0 then
  shk=.3 sfx(17)
 end
 local sx=(rnd(2)-1)*shk*4
 ovalfill(bx+4+sx,122,bx+44+sx,127,0)
 sspr(fr*16,0,16,16,bx+sx,76,48,48)
 rectfill(0,124,127,127,0)
 local y=10+(tt%40<4 and 1 or 0)
 cprint("\^w\^tkaiju",y,9,4)
 cprint("\^w\^tsurvivors",y+14,7,5)
 cprint("you are the monster.",y+32,6)
 cprint("the army is coming.",y+40,6)
 if (tt%40<28) cprint("🅾️ rampage",62,10)
 if (dget(0)>0) cprint("best "..fmt(dget(0)),72,13)
end
