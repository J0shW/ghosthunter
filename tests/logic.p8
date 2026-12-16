pico-8 cartridge // http://www.pico-8.com
version 41
__lua__
#include ../main.lua
function ck(name,v) printh((v and "pass " or "FAIL ")..name,"results") end
srand(7)
new_run()
dig(15)
local before=0 for k,v in pairs(kit) do before+=v end
ck("first dig gives no items",before==2)
ck("first dig is free",oil==10)
-- find cells
local curse,ghost,num,hid
for i=1,#g do local c=g[i]
 if not c.open then
  if c.s==2 and not curse then curse=i end
  if c.s==1 and not ghost then ghost=i end
  if c.s==0 and not hid then hid=i end
 elseif c.s==0 and c.n>0 and not num then num=i end
end
-- specs
pick("specs") use("specs",num)
ck("specs splits",g[num].split and kit.specs==0)
-- salt on non-curse
pick("salt") use("salt",hid or ghost)
ck("salt wasted marks grave",g[hid or ghost].salted and kit.salt==0)
-- salt on curse
kit.salt=1
pick("salt") use("salt",curse)
ck("salt breaks curse +2 lost souls",g[curse].s==3 and #trail==2 and trail[1]==12)
-- scout
local c2
for i=1,#g do if not g[i].open and not g[i].seen then c2=i break end end
pick("scout") use("scout",c2)
ck("scout costs 1 ghost and peeks",#trail==1 and g[c2].seen)
-- flask
kit.flask=1 local o=oil pick("flask")
ck("flask +3 oil",oil==o+3 and kit.flask==0)
-- dig a ghost
dig(ghost)
ck("ghost dig costs oil and joins trail",oil==o+2 and #trail==2 and g[ghost].sp>0)
-- curse ends night and costs heart
local c3
for i=1,#g do if g[i].s==2 and not g[i].open then c3=i break end end
g[c3].flag=false dig(c3)
ck("curse ends night, -1 heart, trail lost",state=="end" and hearts==2 and lost==2)
-- journal: banking records species
for id=1,#species do dset(id,0) end
new_run() dig(15)
local gh
for i=1,#g do if g[i].s==1 then gh=i break end end
dig(gh)
local id=g[gh].sp
end_night("home")
ck("banked ghost recorded in journal",dget(id)==1 and has(newsp,id) and known()==1)
night=1
local ok=true
for k=1,200 do if species[roll()][4]>1 then ok=false end end
ck("night 1 only rolls night-1 species",ok)
night=5
local seen={}
for k=1,2000 do seen[roll()]=true end
ck("night 5 can roll rares, never lost soul",seen[11] and not seen[12])
-- a cursed trail is not recorded
for id=1,#species do dset(id,0) end
new_run() dig(15)
for i=1,#g do if g[i].s==1 then dig(i) break end end
for i=1,#g do if g[i].s==2 and not g[i].open then g[i].flag=false dig(i) break end end
ck("cursed trail not recorded",known()==0)
