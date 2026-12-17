pico-8 cartridge // http://www.pico-8.com
version 41
__lua__
-- .home/logic.lua is main.lua minus drawing (see tools/test.sh)
#include .home/logic.lua
function ck(name,v) printh((v and "pass " or "FAIL ")..name,"results") end
srand(3)
new_run()
ck("far distances do not overflow",dist(300,400)>400 and dist(3,4)==5)
local a=bld(5,-7)
city={}
local b=bld(5,-7)
ck("same block builds the same city",a.x==b.x and a.ht==b.ht and a.park==nil==(b.park==nil))
local inside=true
for i=-20,20 do
 local c=bld(i,3)
 if c.w and (c.x<i*b_sz+road+1 or c.x+c.w>(i+1)*b_sz-1) then inside=false end
end
ck("buildings stay off the roads",inside)
-- a building falls and drops isotopes
local t
for i=0,40 do t=bld(i,0) if t.w then break end end
hitb(t,999)
ck("a flattened building starts falling",t.fall==0 and flat==1)
for n=1,31 do upd_play() end
ck("rubble drops isotopes",t.dead and #gems>0)
-- crushing a soldier underfoot
foes={}
addfoe(1,px+2,py)
upd_foes()
ck("soldiers underfoot are crushed",#foes==0 and kills==1)
-- a tank under the kaiju is pushed away
addfoe(2,px+2,py)
upd_foes()
ck("tanks are pushed out from underfoot",#foes==1 and dist(foes[1].x-px,foes[1].y-py)>=6)
-- levelling up
gems={} xp=nxt-1
add(gems,{x=px,y=py-6,v=1,vx=0,vy=0,t=20})
upd_gems()
ck("collecting isotopes levels up",state=="up" and lv==2 and #choices==3)
ck("level curve grows",nxt>5)
-- damage and dying
state="play" inv=0 hp=3
hurt_player(3)
ck("the kaiju can fall",state=="dying" and hp==0)
-- defcon schedule
new_run() secs=119 gt=59 upd_play()
ck("defcon drops every two minutes",defc==4)
secs=599 gt=59 upd_play()
ck("ten minutes wins the run",state=="win")
