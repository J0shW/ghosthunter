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

function _init()
 t=0
 shake=0
 fx={}
 state="title"
end

function new_run()
 banked=0
 oil=10
 hearts=3
 night=0
 new_night()
end

function new_night()
 night+=1
 if night>1 then oil+=8 end
 nghost=6
 ncurse=min(1+night,6)
 g={}
 for i=1,cols*rows do
  add(g,{s=0,open=false,flag=false,n=0})
 end
 found,trail=0,0
 started=false
 cur=1
 ongate=false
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
  end
 end
end

function tilexy(i)
 return gx+(i-1)%cols*tw,gy+(i-1)\cols*th
end

function dig(i)
 local c=g[i]
 if c.open or c.flag then return end
 if not started then
  -- first dig is free and safe
  started=true
  place(i)
 else
  oil-=1
 end
 c.open=true
 if c.s==0 then
  sfx(0)
  if c.n==0 then flood(i) end
 elseif c.s==1 then
  sfx(2)
  found+=1
  trail+=1
  local x,y=tilexy(i)
  add(fx,{x=x+2,y=y,t=0})
  if found==nghost then
   end_night("haunt")
   return
  end
 else
  sfx(1)
  shake=10
  hearts-=1
  end_night("curse")
  return
 end
 if oil<=0 then end_night("dawn") end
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
 endt=0
 state="end"
end

function _update()
 t+=1
 if shake>0 then shake-=1 end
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
  else
   local x,y=(cur-1)%cols,(cur-1)\cols
   if btnp(0) then x=(x-1)%cols end
   if btnp(1) then x=(x+1)%cols end
   if btnp(2) then y=max(y-1,0) end
   if btnp(3) then
    if y==rows-1 then ongate=true else y+=1 end
   end
   cur=y*cols+x+1
   if btnp(4) then dig(cur) end
   if btnp(5) and not g[cur].open then
    g[cur].flag=not g[cur].flag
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
  spr(17,f.x,f.y-f.t)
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
   if c.s==0 and c.n>0 then
    local nc=({6,7,10,9,8,8,8,8})[c.n]
    print(c.n,tx+5,ty+2,nc)
   elseif c.s==1 then
    spr(17,tx+2,ty+1+sin(t/40+i/7))
   elseif c.s==2 then
    spr(18,tx+2,ty)
   end
  else
   spr(1,tx+2,ty)
   spr(2,tx+2,ty+8)
   if state=="end" and c.s>0 then
    -- show what was hiding
    spr(c.s==1 and 6 or 7,tx+3,ty+3)
   elseif c.flag then
    spr(19,tx+2,ty+2)
   end
  end
 end
 if state=="dig" and not ongate then
  local tx,ty=tilexy(cur)
  rect(tx,ty-1,tx+tw-1,ty+th-2,t%16<8 and 7 or 10)
 end
end

function draw_side()
 local x=gx+cols*tw+3
 rectfill(x,12,126,96,2)
 print("trail",x+3,15,14)
 for k=1,3 do
  print("♥",x-5+k*8,86,k<=hearts and 8 or 5)
 end
 for k=1,trail do
  local cx=x+3+(k-1)%5*7
  local cy=23+(k-1)\5*8
  spr(6,cx,cy+sin(t/30+k/5))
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
 if state=="dig" then
  if ongate then
   print("🅾️ bank trail  ⬆️ back",2,121,1)
  else
   print("🅾️ dig (-1 oil)  ❎ mark",2,121,1)
  end
 end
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
