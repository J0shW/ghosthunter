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
hitb(t,999,t.x-5,t.y+t.h/2)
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
-- toppling: a tower hit from the left falls right
new_run() city={} foes={}
local tw={i=0,j=0,x=10,y=10,w=12,h=12,ht=14,hp=5,mx=5,c=1,shk=0}
local nb={i=1,j=0,x=36,y=12,w=10,h=10,ht=6,hp=30,mx=30,c=1,shk=0}
city["0,0"]=tw city["1,0"]=nb
addfoe(2,30,16)
hitb(tw,99,0,16)
ck("buildings fall away from the blow",tw.fall==0 and tw.fx==1 and tw.fy==0)
land(tw)
ck("a toppled tower lies across the street",tw.dead and tw.x==10 and tw.w==28)
ck("it crushes tanks where it lands",#foes==0 and kills==1)
ck("it knocks the next building over",nb.fall==0 and nb.fx==1)
-- cover
px,py=200,200
local cv={i=0,j=2,x=10,y=74,w=12,h=12,ht=6,hp=30,mx=30,c=1,shk=0}
city["0,2"]=cv
shots={}
shot(8,80,1,0,1,1,10)
shot(8,82,1,0,2,1,9,false,true)
for n=1,4 do upd_shots() end
ck("buildings stop ground fire",#shots==1 and shots[1].tr and hp==20)
-- bosses: a giant of the last unit type arrives with each defcon
new_run() foes={} secs=119 gt=59 upd_play()
local bs
for f in all(foes) do if f.boss then bs=f end end
ck("a giant soldier arrives at defcon 4",bs and bs.k==1 and bs.s==3 and boss==bs)
px,py=bs.x,bs.y upd_foes()
ck("a boss soldier is not crushed underfoot",bs.hp>0 and #foes>0)
hurt_foe(bs,999)
ck("killing a boss clears it and drops a pile",boss==nil and #gems>=10)
for d=3,1,-1 do
 foes={} secs=(5-d)*120-1 gt=59 upd_play()
 ck("defcon "..d.." boss is kind "..(5-d),boss and boss.k==5-d)
end
-- the bomber drops a line of bombs toward the kaiju
fxs={} fire(boss)
ck("the bomber drops a line of bombs",#fxs==7 and fxs[1].pl)
