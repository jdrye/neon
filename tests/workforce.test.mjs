import test from 'node:test';
import assert from 'node:assert/strict';
import {createCampaign,tickCampaign} from '../src/campaign.js?v=8.4.0';
import {readCampaign} from '../src/campaign-save.js?v=8.4.0';
import {enqueue,nearestSource,orderUnits,ready,setRally,unitCell,unitsOf} from '../src/strategy-engine.js?v=8.4.0';
import {manageWorkforce,workforce} from '../src/workforce.js?v=8.4.0';

function advanceUntil(s,condition){
  for(let n=0;n<300&&!condition();n++)tickCampaign(s);
  assert.ok(condition(),'La simulation doit atteindre la condition attendue.');
}

test('l’intendance répartit uniquement les pionniers libres entre les récoltes explorées',()=>{
  const s=createCampaign(93,'delta','even',45);
  const before=structuredClone(s.units);
  const {idle,teams}=workforce(s);
  assert.equal(idle.length,1);
  assert.equal(teams.wood.length,2);
  assert.ok(manageWorkforce(s,'balance').ok);
  assert.equal(workforce(s).teams.crystal[0].id,idle[0].id);
  assert.deepEqual(s.units.filter(u=>u.id!==idle[0].id),before.filter(u=>u.id!==idle[0].id));
  assert.equal(manageWorkforce(s,'hire','food').ok,false);
  assert.ok(manageWorkforce(s,'release','wood').ok);
  assert.ok(manageWorkforce(s,'hire','food').ok);
  assert.equal(workforce(s).teams.food.length,2);
  assert.ok(manageWorkforce(s,'release','crystal').ok);
  s.teams[0].explored.fill(0);
  assert.equal(manageWorkforce(s,'balance').ok,false);
  assert.equal(workforce(s).idle.length,1);
});

test('un pionnier retiré livre sa cargaison une seule fois, même après une reprise',()=>{
  let s=createCampaign(93,'delta','solo',27);
  orderUnits(s,0,unitsOf(s,0,'worker').map(u=>u.id),'stop');
  assert.ok(manageWorkforce(s,'hire','wood').ok);
  const id=workforce(s).teams.wood[0].id;
  const pioneer=()=>s.units.find(u=>u.id===id);
  advanceUntil(s,()=>Boolean(pioneer().cargo));
  const load=pioneer().cargo.n,stock=s.teams[0].bank.wood;
  assert.ok(manageWorkforce(s,'release','wood').ok);
  assert.equal(workforce(s).returning,1);
  assert.equal(manageWorkforce(s,'release','wood').ok,false);
  s=readCampaign(JSON.stringify(s));assert.ok(s);
  assert.equal(workforce(s).returning,1);
  advanceUntil(s,()=>pioneer().order.kind==='idle');
  assert.equal(pioneer().cargo,null);
  assert.equal(s.teams[0].bank.wood,stock+load);
  for(let n=0;n<50;n++)tickCampaign(s);
  assert.equal(s.teams[0].bank.wood,stock+load);
  assert.equal(workforce(s).returning,0);
});

test('le forum mémorise la récolte, remplace un gisement épuisé et accepte ensuite un ralliement ordinaire',()=>{
  for(const exhausted of [false,true]){
    let s=createCampaign(93,'delta','solo',85);
    const forum=ready(s,0,'forum')[0],start=unitCell(s.units[0],s.size);
    const tree=nearestSource(s,0,start,'wood');
    assert.ok(setRally(s,0,forum.id,tree).ok);
    assert.ok(enqueue(s,0,forum.id,'unit','worker').ok);
    s=readCampaign(JSON.stringify(s));assert.ok(s);
    if(exhausted){s.nodes.find(n=>n.cell===tree).left=0;s.rev++;}
    advanceUntil(s,()=>unitsOf(s,0,'worker').length===6);
    const recruit=unitsOf(s,0,'worker').at(-1);
    assert.equal(recruit.order.kind,'gather');assert.equal(recruit.order.resource,'wood');
    if(exhausted)assert.notEqual(recruit.order.cell,tree);
    else assert.equal(recruit.order.cell,tree);
    assert.ok(setRally(s,0,forum.id,start).ok);
    assert.equal(ready(s,0,'forum')[0].rallyResource,undefined);
    assert.ok(readCampaign(JSON.stringify(s)));
  }
});
