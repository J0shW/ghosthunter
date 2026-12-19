-- ghost hunter
-- dig up graves at night to find
-- ghost friends. some are cursed.
-- numbers count everything spooky
-- next to a grave: ghosts and curses.

cols,rows=6,5
tw,th=13,17
gx,gy=3,12
nights=5
places={"the churchyard","the hill","the old crypt","the swamp","the abbey"}
fogc={6,13,5,3,14}

cartdata("j0shw_ghosthunter_1")

-- every row and column, as lists of graves
lines={}
for r=0,rows-1 do
 local l={}
 for x=0,cols-1 do add(l,r*cols+x+1) end
 add(lines,l)
end
for x=0,cols-1 do
 local l={}
 for r=0,rows-1 do add(l,r*cols+x+1) end
 add(lines,l)
end

-- glenda's kit: name, sprite, hint
items={
 {"specs",21,"split a number: ghost/curse"},
 {"salt",22,"break a curse for +2"},
 {"flask",23,"refill 3 oil"},
 {"scout",96,"send a ghost to peek"},
}

-- ghost species: name, colour,
-- rarity (1 common 2 uncommon
-- 3 rare 4 salt only), first night.
-- sprite is 95+id
species={
 {"sheet",7,1,1},
 {"wisp",12,1,1},
 {"dusty",6,1,1},
 {"jack",9,1,1},
 {"moss",11,2,2},
 {"giggles",15,2,2},
 {"glimmer",10,2,3},
 {"digger",4,2,3},
 {"bogey",3,3,4},
 {"shade",5,3,4},
 {"banshee",8,3,5},
 {"lost soul",14,4,9},
}
weights={6,3,1}

-- a random species that can
-- appear on this night
function roll()
 local bag={}
 for id,sp in ipairs(species) do
  if sp[4]<=night then
   for k=1,weights[sp[3]] or 0 do add(bag,id) end
  end
 end
 return rnd(bag)
end

-- journal: dget(id) is how many of
-- that species have been banked
function known()
 local n=0
 for id=1,#species do
  if dget(id)>0 then n+=1 end
 end
 return n
end

function _init()
 -- deeper night: black becomes midnight
 -- blue, dark grey becomes plum grey
 pal(0,129,1)
 pal(5,133,1)
 t=0
 shake=0
 flash=0
 fx={}
 parts={}
 msgt=0
 stars={}
 for k=1,45 do add(stars,{rnd(128),rnd(70),rnd()}) end
 flies={}
 for k=1,7 do add(flies,{rnd(128),20+rnd(100),rnd()}) end
 state="title"
 music(0,0,7)
end

function new_run()
 newsp={}
 banked=0
 bghosts=0
 oil=8
 hearts=3
 night=0
 kit={specs=1,salt=1,flask=0}
 new_night()
end

function new_night()
 night+=1
 if night>1 then oil+=5 end
 nghost=({6,6,7,7,8})[night]
 ncurse=({2,2,3,3,4})[night]
 g={}
 for i=1,cols*rows do
  add(g,{s=0,n=0,gn=0,st=({0,11,22})[(i*7+night)%3+1]})
 end
 done={}
 found=0
 trail={}
 started=false
 cur=1
 ongate=false
 inkit=false
 ksel=1
 tool=nil
 pose=0
 introt=70
 state="dig"
 music(2,800,7)
end

-- neighbours of grave i (up to 8)
function nbrs(i)
 local x,y=(i-1)%cols,(i-1)\cols
 local r={}
 for dy=-1,1 do
  for dx=-1,1 do
   local nx,ny=x+dx,y+dy
   if (dx!=0 or dy!=0) and nx>=0 and nx<cols and ny>=0 and ny<rows then
    add(r,ny*cols+nx+1)
   end
  end
 end
 return r
end

-- fill the graveyard, keeping the
-- first grave and its neighbours empty
function place(first)
 local safe={[first]=true}
 for j in all(nbrs(first)) do safe[j]=true end
 local pool={}
 for i=1,#g do
  if not safe[i] then add(pool,i) end
 end
 for k=1,nghost+ncurse do
  local i=rnd(pool)
  del(pool,i)
  g[i].s=k<=nghost and 1 or 2
  if k<=nghost then g[i].sp=roll() end
 end
 for i=1,#g do
  for j in all(nbrs(i)) do
   if g[j].s>0 then g[i].n+=1 end
   if g[j].s==1 then g[i].gn+=1 end
   if g[j].s==2 then g[i].fr=true end
  end
 end
end

-- rising stakes: the nth ghost
-- in a trail is worth n
function worth(n)
 return n*(n+1)/2
end

function tilexy(i)
 return gx+(i-1)%cols*tw,gy+(i-1)\cols*th
end

function say(s,c)
 msg=s
 msgc=c or 7
 msgt=75
end

function deny(s)
 sfx(9)
 say(s,8)
end

-- particles: dirt falls, sparks float
function burst(x,y,n,cs,grav,spd)
 for k=1,n do
  add(parts,{x=x,y=y,dx=(rnd(2)-1)*spd,dy=-rnd(spd)-0.3,c=rnd(cs),l=15+rnd(15),gr=grav})
 end
end

function rise(i,sp)
 local x,y=tilexy(i)
 add(fx,{x=x+3,y=y+2,t=0,sp=sp})
 burst(x+6,y+6,10,{7,10,sp and species[sp][2] or 7},-0.02,0.8)
end

function dig(i)
 local c=g[i]
 if c.open or c.flag then return end
 local first=not started
 if first then
  -- first dig is free and safe
  started=true
  place(i)
 else
  oil-=1
 end
 c.open=true
 pose,poset=1,12
 local x,y=tilexy(i)
 burst(x+6,y+12,12,{4,9,4,3},0.15,1.2)
 if c.s==2 then
  sfx(1)
  shake=12
  flash=8
  burst(x+6,y+4,20,{8,2,14},-0.03,1.5)
  hearts-=1
  end_night("curse")
  return
 end
 if c.s==0 then
  sfx(0)
  if c.n==0 then flood(i) end
 else
  found+=1
  add(trail,c.sp)
  rise(i,c.sp)
  pose,poset=2,30
  local sp=species[c.sp]
  sfx(sp[3]==3 and 4 or 2)
  say((sp[3]==3 and "rare! " or "")..(dget(c.sp)==0 and "new! " or "")..sp[1].." +"..#trail.."  next +"..(#trail+1),sp[2]==5 and 6 or sp[2])
 end
 -- lines opened by the free first dig don't count
 check_lines(first)
 if found==nghost then
  end_night("all")
 elseif oil<=0 then
  end_night("dawn")
 end
end

-- open the empty graves around a 0, for free
function flood(i)
 for j in all(nbrs(i)) do
  local c=g[j]
  if not c.open and c.s==0 then
   c.open=true
   c.flag=false
   if c.n==0 then flood(j) end
  end
 end
end

-- a fully opened row or column
-- earns a random kit item
function check_lines(quiet)
 for li,l in ipairs(lines) do
  if not done[li] then
   local ok=true
   for i in all(l) do
    if not g[i].open then ok=false end
   end
   if ok and quiet then
    done[li]=true
   elseif ok then
    done[li]=true
    local k=rnd({"specs","salt","flask"})
    kit[k]+=1
    say((li<=rows and "row" or "column").." clear! +1 "..k,10)
    sfx(10)
    add(fx,{line=l,t=0})
   end
  end
 end
end

-- choose a kit item
function pick(k)
 if k=="scout" then
  if #trail<1 then return deny("no ghosts in your trail") end
 elseif kit[k]<1 then
  return deny("no "..k.." left")
 end
 inkit=false
 if k=="flask" then
  kit.flask-=1
  oil+=3
  sfx(10)
  say("glug glug: +3 oil",9)
 else
  sfx(11)
  tool=k
 end
end

-- use the chosen item on grave i
function use(k,i)
 local c=g[i]
 local x,y=tilexy(i)
 if k=="specs" then
  if not c.open or c.s!=0 or c.n==0 or c.split then
   return deny("aim specs at a number")
  end
  kit.specs-=1
  c.split=true
  sfx(8)
  burst(x+6,y+4,8,{12,8,7},-0.02,0.6)
 elseif c.open or c.seen then
  return deny("aim at a closed grave")
 elseif k=="salt" then
  kit.salt-=1
  sfx(6)
  burst(x+6,y+8,14,{7,6,7},0.1,0.8)
  if c.s==2 then
   -- the trapped spirit is freed
   c.open=true
   c.flag=false
   c.s=3
   c.sp=12
   add(trail,12)
   add(trail,12)
   rise(i,12)
   pose,poset=2,30
   sfx(3)
   say("curse broken! +2 ghosts",14)
   check_lines()
  else
   c.salted=true
   say("no curse here",6)
  end
 else
  -- the most common ghost goes
  local low=1
  for k,id in ipairs(trail) do
   if species[id][3]<species[trail[low]][3] then low=k end
  end
  deli(trail,low)
  c.seen=true
  if c.s==2 then c.flag=true end
  sfx(8)
  burst(x+6,y+4,8,{12,7},-0.02,0.6)
  say("your ghost sees: "..({"nothing","a ghost!","a curse!"})[c.s+1],12)
 end
 tool=nil
end

function end_night(why)
 result=why
 lost=0
 gain=worth(#trail)
 if why=="curse" then
  lost=gain
  gain=0
 else
  sfx(why=="all" and 3 or 7)
  bghosts+=#trail
  -- banked ghosts go in the journal
  for id in all(trail) do
   if dget(id)==0 and not has(newsp,id) then add(newsp,id) end
   dset(id,dget(id)+1)
  end
 end
 banked+=gain
 trail={}
 tool=nil
 inkit=false
 msgt=0
 endt=0
 state="end"
end

function _update()
 t+=1
 if shake>0 then shake-=1 end
 if flash>0 then flash-=1 end
 if msgt>0 then msgt-=1 end
 if introt and introt>0 then introt-=1 end
 if poset and poset>0 then
  poset-=1
  if poset==0 then pose=0 end
 end
 for f in all(fx) do
  f.t+=1
  if f.t>30 then del(fx,f) end
 end
 for p in all(parts) do
  p.x+=p.dx
  p.y+=p.dy
  p.dy+=p.gr
  p.l-=1
  if p.l<0 then del(parts,p) end
 end
 for f in all(flies) do
  f[1]=(f[1]+sin(t/200+f[3])*0.3)%128
  f[2]+=cos(t/150+f[3])*0.2
 end

 if state=="title" then
  if btnp(4) then
   sfx(11)
   new_run()
  end
  if btnp(5) then
   sfx(11)
   jsel=1
   state="journal"
  end
 elseif state=="journal" then
  local j=jsel
  if btnp(0) then jsel=max(jsel-1,1) end
  if btnp(1) then jsel=min(jsel+1,#species) end
  if btnp(2) then jsel=max(jsel-4,1) end
  if btnp(3) then jsel=min(jsel+4,#species) end
  if jsel!=j then sfx(5) end
  if btnp(4) or btnp(5) then
   sfx(11)
   state="title"
  end
 elseif state=="dig" then
  if ongate then
   if btnp(2) then ongate=false sfx(5) end
   if btnp(4) then end_night("home") end
  elseif inkit then
   local k=ksel
   if btnp(2) then ksel=max(ksel-1,1) end
   if btnp(3) then ksel=min(ksel+1,#items) end
   if ksel!=k then sfx(5) end
   if btnp(0) or btnp(5) then inkit=false sfx(5) end
   if btnp(4) then pick(items[ksel][1]) end
  else
   local c0=cur
   local x,y=(cur-1)%cols,(cur-1)\cols
   if btnp(0) then x=max(x-1,0) end
   if btnp(1) then
    if x<cols-1 then
     x+=1
    elseif not tool then
     if started then
      inkit=true
      sfx(5)
     else
      deny("dig first, then use your kit")
     end
    end
   end
   if btnp(2) then y=max(y-1,0) end
   if btnp(3) then
    if y<rows-1 then
     y+=1
    elseif not tool then
     ongate=true
     sfx(5)
    end
   end
   cur=y*cols+x+1
   if cur!=c0 then sfx(5) end
   if btnp(4) then
    if tool then use(tool,cur) else dig(cur) end
   end
   if btnp(5) then
    if tool then
     tool=nil
     sfx(5)
    elseif not g[cur].open then
     g[cur].flag=not g[cur].flag
     sfx(5)
    end
   end
  end
 elseif state=="end" then
  endt+=1
  if endt>20 and btnp(4) then
   sfx(11)
   if hearts<=0 or night>=nights then
    end_run()
   else
    new_night()
   end
  end
 elseif state=="over" then
  endt+=1
  if endt>30 and btnp(4) then
   sfx(11)
   state="title"
   music(0,500,7)
  end
 end
end

function end_run()
 best=dget(20)
 newbest=banked>best
 if newbest then dset(20,banked) best=banked end
 endt=0
 state="over"
 music(0,500,7)
end

-- thresholds from tools/sim.py
ranks={{0,"skeptic"},{10,"curious"},{20,"ghost friend"},{30,"medium"},{45,"true believer"}}
function rank(n)
 local r=ranks[1][2]
 for v in all(ranks) do
  if n>=v[1] then r=v[2] end
 end
 return r
end

function has(t,v)
 for x in all(t) do
  if x==v then return true end
 end
end

--------------------------------
-- drawing helpers

function cprint(s,y,c)
 print(s,64-#s*2,y,c)
end

-- text with a dark outline
function oprint(s,x,y,c,o)
 for dx=-1,1 do
  for dy=-1,1 do
   print(s,x+dx,y+dy,o or 0)
  end
 end
 print(s,x,y,c)
end

function ocprint(s,y,c,o)
 oprint(s,64-#s*2,y,c,o)
end

-- ghost sprite of a species, at scale sc
function ghost(id,x,y,sc)
 sc=sc or 1
 sspr((id-1)*8,48,8,8,x,y,8*sc,8*sc)
end

-- glenda: pose 0 idle 1 dig 2 cheer
function glenda(p,x,y,sc,flip)
 sc=sc or 1
 sspr(64+p*16,32,16,16,x,y,16*sc,16*sc,flip)
end

function stone(st,x,y)
 sspr(st,32,11,10,x,y)
end

function sky(h)
 rectfill(0,0,127,h,0)
 for s in all(stars) do
  if s[2]<h then
   local tw=sin(t/80+s[3])
   pset(s[1],s[2],tw>0.7 and 7 or tw>0 and 6 or 13)
  end
 end
end

function moon(x,y,r)
 fillp(0xa5a5.8)
 circfill(x,y,r+6,13)
 fillp()
 circfill(x,y,r,7)
 circfill(x-r/3,y-r/4,r/5,6)
 circfill(x+r/3,y+r/3,r/6,6)
 circfill(x+r/5,y-r/2,r/8,6)
end

function lantern_glow(x,y,r,c1,c2)
 local f=r+sin(t/23)*1.5
 fillp(0xa5a5.8)
 circfill(x,y,f,c1)
 fillp()
 circfill(x,y,f*0.65,c2)
end

function flies_draw()
 for f in all(flies) do
  local on=sin(t/40+f[3]*3)>0.2
  pset(f[1],f[2],on and 10 or 9)
  if on then pset(f[1],f[2]-1,11) end
 end
end

function parts_draw()
 for p in all(parts) do
  pset(p.x,p.y,p.c)
 end
end

--------------------------------

function _draw()
 cls(1)
 if state=="title" then
  draw_title()
 elseif state=="over" then
  draw_over()
 elseif state=="journal" then
  draw_journal()
 else
  camera(shake>0 and rnd(4)-2 or 0,shake>0 and rnd(2)-1 or 0)
  draw_ground()
  draw_grid()
  for f in all(fx) do
   if f.sp then
    ghost(f.sp,f.x,f.y-f.t*0.8)
   end
  end
  parts_draw()
  draw_hud()
  draw_side()
  draw_gate()
  camera()
  if flash>0 then
   fillp(0xa5a5.8)
   rectfill(0,0,127,127,8)
   fillp()
  end
  if state=="end" then draw_end() end
  if introt>0 and state=="dig" then draw_intro() end
 end
end

function draw_ground()
 rectfill(0,10,127,127,1)
 -- grassy texture
 fillp(0x8241.8)
 rectfill(0,10,127,127,2)
 fillp()
 -- glenda's lantern lights the graves near the cursor
 if state=="dig" and not ongate and not inkit then
  local x,y=tilexy(cur)
  lantern_glow(x+6,y+8,26,2,13)
 end
 -- drifting fog
 local fc=fogc[night]
 for k=0,2 do
  local y=30+k*30+sin(t/300+k/3)*4
  fillp(0x5f5f.8)
  rectfill(0,y,127,y+3,fc)
  fillp(0x7fdf.8)
  rectfill(0,y-2,127,y+6,fc)
  fillp()
 end
 flies_draw()
end

function draw_hud()
 sky(10)
 line(0,10,127,10,2)
 print("night "..night.."/"..nights,2,2,7)
 spr(20,41,1)
 local oc=10
 if oil<=2 and t%20<10 then oc=8 end
 print(oil,50,2,oc)
 ghost(1,64,1)
 print(found.."/"..nghost,73,2,7)
 spr(71,94,1)
 print(ncurse,103,2,14)
 for k=1,3 do
  print("♥",104+k*6,2,k<=hearts and 8 or 2)
 end
end

function draw_grid()
 -- dark backing: the 1px gaps between plots form the grid lines
 rectfill(gx-1,gy-1,gx+cols*tw-1,gy+rows*th-1,0)
 for i=1,#g do
  local c=g[i]
  local tx,ty=tilexy(i)
  local x2,y2=tx+tw-2,ty+th-2
  local bob=sin(t/40+i/7)
  if c.open then
   -- dug: a sunken pit of dark earth
   rectfill(tx,ty,x2,y2,2)
   line(tx,ty,x2,ty,0)
   line(tx,ty,tx,y2,0)
   line(tx+1,y2,x2,y2,4)
   line(x2,ty+1,x2,y2,4)
   pset(tx+3,y2-2,4)
   pset(tx+8,y2-3,4)
   if c.s==0 and c.fr then
    -- frost: a curse is touching this grave
    rect(tx,ty,x2,y2,12)
    for p in all({{tx,ty},{x2,ty},{tx,y2},{x2,y2}}) do
     pset(p[1],p[2],7)
    end
    line(tx+1,ty+1,x2-1,ty+1,7)
    for k=2,9,3 do
     pset(tx+k,ty+2,12)
     pset(tx+k+1,ty+2,6)
    end
    pset(tx+1,y2-1,7)
    pset(x2-1,y2-1,7)
   end
   if c.s==0 and c.split then
    -- specs: ghosts in blue, curses in red
    print(c.gn,tx+2,ty+6,12)
    print("/",tx+5,ty+6,13)
    print(c.n-c.gn,tx+8,ty+6,8)
   elseif c.s==0 and c.n>0 then
    local nc=({12,11,10,9,8,8,14,14})[c.n]
    print("\^w\^t"..c.n,tx+4,ty+4,0)
    print("\^w\^t"..c.n,tx+3,ty+3,nc)
   elseif c.s==1 or c.s==3 then
    ghost(c.sp,tx+2,ty+4+bob)
   elseif c.s==2 then
    if t%8<4 then pal(14,8) end
    spr(71,tx+2,ty+4)
    pal()
   end
  else
   -- undug: a raised grassy plot with its headstone
   rectfill(tx,ty,x2,y2,3)
   line(tx,ty,x2,ty,11)
   line(tx,ty,tx,y2,11)
   line(tx+1,y2,x2,y2,1)
   line(x2,ty+1,x2,y2,1)
   pset(tx+3,ty+13,11)
   pset(tx+8,ty+12,11)
   stone(c.st,tx+1,ty+1)
   if c.salted then
    pset(tx+3,ty+12,7)
    pset(tx+6,ty+13,7)
    pset(tx+9,ty+12,7)
   end
   if (state=="end" or c.seen) and c.s>0 then
    -- show what was hiding
    if c.s==1 then
     ghost(c.sp,tx+2,ty+2+bob)
    else
     spr(71,tx+2,ty+2)
    end
   elseif c.seen then
    print("ok",tx+3,ty+4,3)
   end
   if c.flag then
    sspr(44,32,5,7,tx+7,ty+7)
   end
  end
 end
 for f in all(fx) do
  if f.line then
   for i in all(f.line) do
    local x,y=tilexy(i)
    rect(x-1,y-1,x+tw-1,y+th-1,f.t%4<2 and 10 or 9)
   end
  end
 end
 if state=="dig" and not ongate and not inkit then
  local tx,ty=tilexy(cur)
  local cc=t%16<8 and 10 or 9
  if tool then cc=({specs=12,salt=7,scout=14})[tool] end
  local x1,y1,x2,y2=tx-1,ty-1,tx+tw-1,ty+th-1
  rect(x1,y1,x2,y2,cc)
  local o=t%20<10 and 1 or 2
  for p in all({{x1-o,y1-o,1,1},{x2+o,y1-o,-1,1},{x1-o,y2+o,1,-1},{x2+o,y2+o,-1,-1}}) do
   line(p[1],p[2],p[1]+p[3]*3,p[2],7)
   line(p[1],p[2],p[1],p[2]+p[4]*3,7)
  end
 end
end

function draw_side()
 local x=gx+cols*tw+3
 -- glenda's satchel
 rectfill(x,12,126,96,4)
 rectfill(x+2,14,124,94,2)
 for y=15,93,4 do
  pset(x+1,y,9)
  pset(125,y,9)
 end
 lantern_glow(x+9,24,9,1,2)
 glenda(pose,x+3,14)
 print("trail",x+21,16,14)
 print("+"..worth(#trail),x+21,23,#trail>0 and 10 or 13)
 for k=1,min(#trail,10) do
  ghost(trail[k],x+3+(k-1)%5*8,32+(k-1)\5*9+sin(t/30+k/5))
 end
 if #trail>10 then print("+"..(#trail-10),x+30,23,7) end
 for k,it in ipairs(items) do
  local y=52+(k-1)*10
  local name=it[1]
  local n=kit[name]
  local ok=name=="scout" and #trail>0 or n and n>0
  local sel=inkit and ksel==k
  if sel then rectfill(x+2,y-1,124,y+8,9) end
  spr(it[2],x+3,y)
  local s=name
  if n then s=s.." "..n end
  print(s,x+12,y+2,sel and 0 or ok and 7 or 13)
 end
 rectfill(x,99,126,108,0)
 rect(x,99,126,108,4)
 print("home",x+3,101,6)
 local b=tostr(banked)
 print(b,125-#b*4,101,10)
end

function draw_gate()
 local y=gy+rows*th+2
 local w=cols*tw-2
 local col=ongate and 9 or 4
 rectfill(gx,y,gx+w,y+8,col)
 rect(gx,y,gx+w,y+8,ongate and 10 or 2)
 local s="go home"
 if #trail>0 then s=s.." +"..worth(#trail) end
 print(s,gx+w/2-#s*2+1,y+2,ongate and 0 or 15)
 rectfill(0,111,127,127,0)
 line(0,111,127,111,2)
 if state!="dig" then return end
 if msgt>0 then
  print(msg,2,113,msgt%8<4 and msgc or 7)
 elseif inkit then
  print(items[ksel][3],2,113,15)
 elseif ongate then
  print("bank your trail and rest",2,113,6)
 end
 local h="🅾️ dig  ❎ mark  ➡️ kit"
 if ongate then
  h="🅾️ go home  ⬆️ back"
 elseif inkit then
  h="🅾️ use  ⬅️ back"
 elseif tool then
  h="🅾️ use "..tool.."  ❎ cancel"
 end
 print(h,2,121,13)
end

function draw_intro()
 local a=min(introt,20)/20
 local y=50
 rectfill(0,y,127,y+22,0)
 line(0,y,127,y,2)
 line(0,y+22,127,y+22,2)
 ocprint("night "..night,y+4,10)
 ocprint(places[night],y+13,7)
end

function panel(y1,y2)
 rectfill(10,y1+2,117,y2+2,0)
 rectfill(8,y1,115,y2,1)
 rect(8,y1,115,y2,13)
 rect(9,y1+1,114,y2-1,2)
end

function draw_end()
 panel(24,100)
 local title,col,line,p
 if result=="curse" then
  title,col,p="cursed!",8,0
  line="trail scattered: -"..lost
  if hearts<=0 then line="your nerve is gone..." end
 elseif result=="all" then
  title,col,p="every ghost found!",10,2
  line="spirit banked: +"..gain
 elseif result=="dawn" then
  title,col,p="out of oil",9,0
  line="you head home: +"..gain
 else
  title,col,p="home safe",11,2
  line="spirit banked: +"..gain
 end
 glenda(p,56,29+(p==2 and sin(t/30)*2 or 0))
 if result=="curse" then
  spr(71,72,30+sin(t/20))
 end
 ocprint(title,48,col)
 cprint(line,58,7)
 cprint("total spirit: "..banked,68,10)
 if result=="curse" then
  cprint("-1 ♥   "..hearts.." left",78,8)
 elseif night<nights then
  cprint("oil "..oil.." +5 next night",78,6)
 end
 if endt>20 and t%30<20 then
  local s="🅾️ next night"
  if hearts<=0 or night>=nights then s="🅾️ see results" end
  cprint(s,90,7)
 end
end

function hills()
 circfill(24,150,72,2)
 circfill(120,146,60,2)
 -- far graves as silhouettes
 for c=1,15 do pal(c,1) end
 for p in all({{6,84},{20,80},{34,79},{100,88},{114,90},{86,89}}) do
  sspr(0,32,11,10,p[1],p[2],7,6)
 end
 pal()
 circfill(64,196,104,13)
 fillp(0x8241.8)
 circfill(64,196,104,2)
 fillp()
end

tips={
 "numbers count ghosts and curses",
 "frost: a curse touches it",
 "each ghost is worth more",
 "a curse scatters your trail",
 "go home to bank your spirit",
}

function draw_title()
 sky(127)
 moon(102,24,11)
 -- a ghost drifts across the moon
 ghost(1,94+sin(t/200)*12,22+sin(t/50)*2)
 hills()
 -- front graves
 for p in all({{70,100},{86,96},{104,102},{118,98}}) do
  stone(({0,11,22})[p[1]%3+1],p[1],p[2])
  sspr(33,32,11,7,p[1],p[2]+10)
 end
 -- glenda with her lantern
 lantern_glow(26,99,22,2,13)
 glenda(0,12,64+sin(t/60)*1.5,3)
 -- ghost friends
 ghost(2,72,70+sin(t/45)*3,2)
 ghost(4,96,62+sin(t/55+0.3)*3,2)
 ghost(12,116,78+sin(t/40+0.6)*2)
 flies_draw()
 -- logo
 oprint("\^w\^tghost",7,7,10,0)
 print("\^w\^tghost",7,8,9)
 print("\^w\^tghost",7,7,10)
 oprint("\^w\^thunter",7,22,10,0)
 print("\^w\^thunter",7,23,9)
 print("\^w\^thunter",7,22,10)
 oprint("コ゛-ストハンタ-",8,38,7,2)
 rectfill(0,117,127,127,0)
 line(0,117,127,117,2)
 if t%30<20 then print("🅾️ start",4,120,10) end
 print("❎ journal "..known().."/"..#species,60,120,13)
 local b=dget(20)
 if b>0 then oprint("best "..b,7,46,6,0) end
 local tip=tips[t\150%#tips+1]
 oprint(tip,64-#tip*2,109,15,0)
end

function draw_over()
 -- the sun comes up
 rectfill(0,0,127,127,1)
 for k=0,5 do
  local y=48+k*10
  fillp(0xa5a5)
  rectfill(0,y,127,y+9,({0x12,0x2e,0xe9,0x9a,0xa9,0x9a})[k+1])
 end
 fillp()
 circfill(100,98,22,10)
 circfill(100,98,16,7)
 circfill(24,170,72,2)
 circfill(110,166,60,2)
 local cheer=hearts>0
 glenda(cheer and 2 or 0,8,70+(cheer and sin(t/30)*2 or 0),3)
 ocprint(cheer and "the sun rises" or "run over",8,cheer and 10 or 8)
 ocprint(banked.." spirit, "..bghosts.." ghosts",20,7)
 ocprint("rank: "..rank(banked),30,10)
 ocprint(newbest and "new best!" or "best: "..best,40,newbest and 11 or 6)
 for k,id in ipairs(newsp) do
  ghost(id,64-#newsp*5+(k-1)*10,62+sin(t/40+k/4)*2)
 end
 if #newsp>0 then ocprint("new in your journal!",52,14) end
 if endt>30 and t%30<20 then oprint("🅾️ title",84,118,7) end
end

function draw_journal()
 -- a well-loved notebook
 cls(4)
 rectfill(4,3,123,124,15)
 line(64,3,64,124,9)
 for y=12,120,8 do
  line(6,y,121,y,14)
 end
 rectfill(4,3,123,11,9)
 print("glenda's ghost journal",20,5,2)
 print(known().."/"..#species.." found",80,14,2)
 for id,sp in ipairs(species) do
  local x=10+(id-1)%4*28
  local y=22+(id-1)\4*24
  local n=dget(id)
  -- a taped-in photo
  rectfill(x-1,y-1,x+18,y+18,7)
  rectfill(x+1,y+1,x+16,y+16,n>0 and 1 or 5)
  if n>0 then
   ghost(id,x+1,y+1+(id==jsel and sin(t/30) or 0),2)
  else
   for c=1,15 do pal(c,0) end
   ghost(id,x+1,y+1,2)
   pal()
   print("?",x+7,y+6,6)
  end
  line(x+4,y-2,x+13,y-2,10)
  if id==jsel then rect(x-3,y-3,x+20,y+20,8) end
 end
 local sp=species[jsel]
 local n=dget(jsel)
 rectfill(4,96,123,124,15)
 if n>0 then
  cprint(sp[1],99,2)
  cprint(({"common","uncommon","rare","freed by salt"})[sp[3]].." - banked "..n,107,4)
 else
  cprint("???",99,4)
  cprint(sp[3]==4 and "hint: break a curse" or "appears from night "..sp[4],107,4)
 end
 cprint("🅾️ back",117,13)
end
