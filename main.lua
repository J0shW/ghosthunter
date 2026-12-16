-- ghost hunter
-- dig up graves at night to find
-- ghost friends. some are cursed.
-- numbers count everything spooky
-- next to a grave: ghosts and curses.

cols,rows=6,5
tw,th=13,17
gx,gy=3,12
nights=5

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
 {"scout",6,"send a ghost to peek"},
}

function _init()
 t=0
 shake=0
 fx={}
 msgt=0
 state="title"
end

function new_run()
 banked=0
 oil=10
 hearts=3
 night=0
 kit={specs=1,salt=1,flask=0}
 new_night()
end

function new_night()
 night+=1
 if night>1 then oil+=8 end
 nghost=6
 ncurse=min(1+night,6)
 g={}
 for i=1,cols*rows do
  add(g,{s=0,n=0,gn=0})
 end
 done={}
 found,trail=0,0
 started=false
 cur=1
 ongate=false
 inkit=false
 ksel=1
 tool=nil
 state="dig"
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
 end
 for i=1,#g do
  for j in all(nbrs(i)) do
   if g[j].s>0 then g[i].n+=1 end
   if g[j].s==1 then g[i].gn+=1 end
  end
 end
end

function tilexy(i)
 return gx+(i-1)%cols*tw,gy+(i-1)\cols*th
end

function say(s)
 msg=s
 msgt=75
end

function rise(i,c)
 local x,y=tilexy(i)
 add(fx,{x=x+2,y=y,t=0,c=c})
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
 if c.s==2 then
  sfx(1)
  shake=10
  hearts-=1
  end_night("curse")
  return
 end
 if c.s==0 then
  sfx(0)
  if c.n==0 then flood(i) end
 else
  sfx(2)
  found+=1
  trail+=1
  rise(i,7)
 end
 -- lines opened by the free first dig don't count
 check_lines(first)
 if found==nghost then
  end_night("haunt")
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
    say((li<=rows and "row" or "column").." clear! +1 "..k)
    sfx(3)
   end
  end
 end
end

-- choose a kit item
function pick(k)
 if k=="scout" then
  if trail<1 then return say("no ghosts in your trail") end
 elseif kit[k]<1 then
  return say("no "..k.." left")
 end
 inkit=false
 if k=="flask" then
  kit.flask-=1
  oil+=3
  sfx(2)
  say("+3 oil")
 else
  tool=k
 end
end

-- use the chosen item on grave i
function use(k,i)
 local c=g[i]
 if k=="specs" then
  if not c.open or c.s!=0 or c.n==0 or c.split then
   return say("aim specs at a number")
  end
  kit.specs-=1
  c.split=true
  sfx(2)
 elseif c.open or c.seen then
  return say("aim at a closed grave")
 elseif k=="salt" then
  kit.salt-=1
  if c.s==2 then
   -- the trapped spirit is freed
   c.open=true
   c.flag=false
   c.s=3
   trail+=2
   rise(i,14)
   sfx(3)
   say("curse broken! +2 ghosts")
   check_lines()
  else
   c.salted=true
   sfx(0)
   say("no curse here")
  end
 else
  trail-=1
  c.seen=true
  if c.s==2 then c.flag=true end
  sfx(2)
  say("your ghost sees: "..({"nothing","a ghost!","a curse!"})[c.s+1])
 end
 tool=nil
end

function end_night(why)
 result=why
 lost=0
 gain=trail
 if why=="curse" then
  lost=trail
  gain=0
 elseif why=="haunt" then
  gain=trail*2
  sfx(3)
 end
 banked+=gain
 trail=0
 tool=nil
 inkit=false
 msgt=0
 endt=0
 state="end"
end

function _update()
 t+=1
 if shake>0 then shake-=1 end
 if msgt>0 then msgt-=1 end
 for f in all(fx) do
  f.t+=1
  if f.t>30 then del(fx,f) end
 end

 if state=="title" then
  if btnp(4) then new_run() end
 elseif state=="dig" then
  if ongate then
   if btnp(2) then ongate=false end
   if btnp(4) then end_night("home") end
  elseif inkit then
   if btnp(2) then ksel=max(ksel-1,1) end
   if btnp(3) then ksel=min(ksel+1,#items) end
   if btnp(0) or btnp(5) then inkit=false end
   if btnp(4) then pick(items[ksel][1]) end
  else
   local x,y=(cur-1)%cols,(cur-1)\cols
   if btnp(0) then x=max(x-1,0) end
   if btnp(1) then
    if x<cols-1 then
     x+=1
    elseif not tool then
     if started then
      inkit=true
     else
      say("dig first, then use your kit")
     end
    end
   end
   if btnp(2) then y=max(y-1,0) end
   if btnp(3) then
    if y<rows-1 then
     y+=1
    elseif not tool then
     ongate=true
    end
   end
   cur=y*cols+x+1
   if btnp(4) then
    if tool then use(tool,cur) else dig(cur) end
   end
   if btnp(5) then
    if tool then
     tool=nil
    elseif not g[cur].open then
     g[cur].flag=not g[cur].flag
    end
   end
  end
 elseif state=="end" then
  endt+=1
  if endt>20 and btnp(4) then
   if hearts<=0 or night>=nights then
    end_run()
   else
    new_night()
   end
  end
 elseif state=="over" then
  endt+=1
  if endt>30 and btnp(4) then state="title" end
 end
end

function end_run()
 best=dget(0)
 newbest=banked>best
 if newbest then dset(0,banked) best=banked end
 endt=0
 state="over"
end

ranks={{0,"skeptic"},{10,"curious"},{25,"ghost friend"},{40,"medium"},{55,"true believer"}}
function rank(n)
 local r=ranks[1][2]
 for v in all(ranks) do
  if n>=v[1] then r=v[2] end
 end
 return r
end

function cprint(s,y,c)
 print(s,64-#s*2,y,c)
end

function _draw()
 cls(13)
 if state=="title" then
  draw_title()
  return
 end
 if state=="over" then
  draw_over()
  return
 end
 camera(shake>0 and rnd(4)-2 or 0,0)
 draw_hud()
 draw_grid()
 draw_side()
 draw_gate()
 for f in all(fx) do
  pal(7,f.c)
  spr(17,f.x,f.y-f.t)
  pal()
 end
 camera()
 if state=="end" then draw_end() end
end

function draw_title()
 cls(1)
 spr(17,60,34+sin(t/60)*2)
 cprint("ghost hunter",50,7)
 cprint("dig up graves. find ghosts.",64,6)
 cprint("numbers count everything",74,13)
 cprint("spooky: ghosts and curses!",80,13)
 local b=dget(0)
 if b>0 then cprint("best: "..b.." ghosts",90,6) end
 if t%30<20 then cprint("🅾️ start",104,10) end
end

function draw_hud()
 rectfill(0,0,127,9,1)
 print("night "..night.."/"..nights,2,2,7)
 spr(20,42,1)
 local oc=7
 if oil<=2 and t%20<10 then oc=8 end
 print(oil,51,2,oc)
 spr(6,70,2)
 print(found.."/"..nghost,77,2,7)
 spr(7,102,2)
 print(ncurse,109,2,14)
end

function draw_grid()
 for i=1,#g do
  local c=g[i]
  local tx,ty=tilexy(i)
  if c.open then
   spr(3,tx+2,ty)
   spr(4,tx+2,ty+8)
   if c.s==0 and c.split then
    -- specs: ghosts in blue, curses in red
    print(c.gn,tx+3,ty+2,12)
    print(c.n-c.gn,tx+7,ty+2,8)
   elseif c.s==0 and c.n>0 then
    local nc=({6,7,10,9,8,8,8,8})[c.n]
    print(c.n,tx+5,ty+2,nc)
   elseif c.s==1 then
    spr(17,tx+2,ty+1+sin(t/40+i/7))
   elseif c.s==2 then
    spr(18,tx+2,ty)
   elseif c.s==3 then
    pal(7,14)
    spr(17,tx+2,ty+1+sin(t/40+i/7))
    pal()
   end
  else
   spr(1,tx+2,ty)
   spr(2,tx+2,ty+8)
   if c.salted then
    pset(tx+4,ty+2,7)
    pset(tx+7,ty+3,7)
    pset(tx+5,ty+5,7)
   end
   if (state=="end" or c.seen) and c.s>0 then
    -- show what was hiding
    spr(c.s==1 and 6 or 7,tx+3,ty+3)
   elseif c.seen then
    print("ok",tx+3,ty+3,11)
   elseif c.flag then
    spr(19,tx+2,ty+2)
   end
  end
 end
 if state=="dig" and not ongate and not inkit then
  local tx,ty=tilexy(cur)
  local cc=t%16<8 and 7 or 10
  if tool then cc=({specs=12,salt=7,scout=14})[tool] end
  rect(tx,ty-1,tx+tw-1,ty+th-2,cc)
 end
end

function draw_side()
 local x=gx+cols*tw+3
 rectfill(x,12,126,96,2)
 print("trail",x+3,14,14)
 for k=1,min(trail,15) do
  spr(6,x+3+(k-1)%5*7,21+(k-1)\5*7+sin(t/30+k/5))
 end
 if trail>15 then print("+"..(trail-15),x+30,14,7) end
 for k=1,3 do
  print("♥",x-5+k*8,43,k<=hearts and 8 or 5)
 end
 for k,it in ipairs(items) do
  local y=51+(k-1)*11
  local name=it[1]
  local n=kit[name]
  local ok=name=="scout" and trail>0 or n and n>0
  local sel=inkit and ksel==k
  if sel then rectfill(x+1,y-2,125,y+8,9) end
  spr(it[2],x+2,y)
  local s=name
  if n then s=s.." "..n end
  print(s,x+12,y+2,sel and 0 or ok and 7 or 5)
 end
 rectfill(x,99,126,108,1)
 print("home",x+3,101,6)
 print(banked,126-#tostr(banked)*4,101,10)
end

function draw_gate()
 local y=gy+rows*th+2
 local w=cols*tw-2
 local col=ongate and 9 or 1
 rectfill(gx,y,gx+w,y+8,col)
 local s="go home"
 if trail>0 then s=s.." +"..trail end
 print(s,gx+w/2-#s*2+1,y+2,ongate and 0 or 6)
 if state!="dig" then return end
 if msgt>0 then
  print(msg,2,112,msgt%8<4 and 7 or 10)
 elseif inkit then
  print(items[ksel][3],2,112,1)
 end
 local h="🅾️ dig  ❎ mark  kit ➡️"
 if ongate then
  h="🅾️ bank trail  ⬆️ back"
 elseif inkit then
  h="🅾️ use  ⬅️ back"
 elseif tool then
  h="🅾️ use "..tool.."  ❎ cancel"
 end
 print(h,2,121,1)
end

function draw_end()
 rectfill(12,28,115,94,1)
 rect(12,28,115,94,7)
 local title,col,line
 if result=="curse" then
  title,col="cursed!",8
  line="trail scattered: -"..lost
  if hearts<=0 then line="your nerve is gone..." end
 elseif result=="haunt" then
  title,col="full haunt!",10
  line="all ghosts found x2: +"..gain
 elseif result=="dawn" then
  title,col="out of oil",9
  line="you head home: +"..gain
 else
  title,col="home safe",11
  line="ghosts banked: +"..gain
 end
 cprint(title,34,col)
 cprint(line,46,7)
 cprint("home: "..banked.." ghosts",58,10)
 if result=="curse" then
  cprint("-1 ♥   "..hearts.." left",68,8)
 elseif night<nights then
  cprint("oil "..oil.." +8 next night",68,6)
 end
 if endt>20 and t%30<20 then
  local s="🅾️ next night"
  if hearts<=0 or night>=nights then s="🅾️ see results" end
  cprint(s,82,7)
 end
end

function draw_over()
 cls(1)
 cprint(hearts<=0 and "run over" or "the sun rises",20,hearts<=0 and 8 or 9)
 spr(17,60,34+sin(t/60)*2)
 cprint(banked.." ghosts befriended",50,7)
 cprint("rank: "..rank(banked),60,10)
 cprint(newbest and "new best!" or "best: "..best,72,newbest and 11 or 6)
 if endt>30 and t%30<20 then cprint("🅾️ title",104,7) end
end
