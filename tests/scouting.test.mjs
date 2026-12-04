import test from 'node:test';
import assert from 'node:assert/strict';
import {createCampaign,tickCampaign} from '../src/campaign.js?v=8.8.0';
import {readCampaign} from '../src/campaign-save.js?v=8.8.0';
import {makeUnit,orderUnits,ready,refreshVision,unitCell,unitsOf,walkable} from '../src/strategy-engine.js?v=8.8.0';
import {grid,mapDistance} from '../src/strategy-rules.js?v=8.8.0';
import {scoutingRoute} from '../src/scouting.js?v=8.8.0';

const skimmer=s=>unitsOf(s,0,'skimmer')[0];
const coverage=s=>s.teams[0].explored.reduce((a,b)=>a+b,0);
function until(s,predicate,max=450){
  for(let n=0;n<max&&!predicate();n++)tickCampaign(s);
  assert.ok(predicate());
}
test('les Voltigeurs dévoilent le terrain en mouvement et reprennent une mission sauvegardée',()=>{
  for(const size of [27,85]){
    const s=createCampaign(93,'passes','solo',size),u=skimmer(s),initial=coverage(s);
    assert.ok(orderUnits(s,0,[u.id],'explore').ok);
    assert.equal(coverage(s),initial);
    assert.ok(u.path.every(cell=>s.teams[0].explored[cell]&&walkable(s,cell)));
    until(s,()=>coverage(s)>initial+15);
    const copy=readCampaign(JSON.stringify(s));assert.ok(copy);
    const scout=skimmer(copy),before=coverage(copy);
    assert.equal(scout.order.kind,'explore');
    until(copy,()=>coverage(copy)>before+50);
    assert.ok(orderUnits(copy,0,[scout.id],'scout-home').ok);
    until(copy,()=>scout.order.kind==='idle');
    assert.ok(mapDistance(size,unitCell(scout,size),ready(copy,0,'forum')[0].cell)<=2);
    assert.equal(scout.anchor,unitCell(scout,size));
  }
});
test('un contact interrompt la reconnaissance et le Voltigeur se replie sans engager le combat',()=>{
  const s=createCampaign(93,'delta','even',45),u=skimmer(s);
  assert.ok(orderUnits(s,0,[u.id],'explore').ok);
  until(s,()=>mapDistance(s.size,unitCell(u,s.size),ready(s,0,'forum')[0].cell)>7);
  const hostile=makeUnit(s,1,'worker',unitCell(u,s.size)),hp=hostile.hp;
  refreshVision(s);tickCampaign(s);
  assert.equal(u.order.kind,'scout-home');assert.equal(hostile.hp,hp);
  assert.ok(s.log.some(e=>e.text.includes('présence ennemie')));
  assert.ok(orderUnits(s,0,[u.id],'stop').ok);assert.equal(u.order.kind,'idle');
});
test('un scout retourne au forum lorsque la carte accessible est épuisée',()=>{
  const s=createCampaign(8,'delta','solo',27),u=skimmer(s);
  assert.ok(orderUnits(s,0,[u.id],'explore').ok);
  until(s,()=>u.order.kind==='idle',12000);
  assert.ok(coverage(s)>.75*s.size*s.size);
  assert.ok(s.log.some(e=>e.text.includes('secteurs accessibles')));
  assert.equal(orderUnits(s,0,[u.id],'explore').ok,false);
});
test('le choix d’un point d’observation respecte les obstacles et le brouillard',()=>{
  const size=27,start=7*size+7,known=new Uint8Array(size*size),blocked=new Uint8Array(size*size);
  known[start]=1;
  for(let dx=1;dx<=4;dx++)known[start+dx]=1;
  blocked[start+1]=1;
  assert.deepEqual(scoutingRoute(size,start,known,blocked,2,[]),[]);
  blocked[start+1]=0;
  const path=scoutingRoute(size,start,known,blocked,2,[]);
  assert.ok(path.length>0);
  let prev=start;
  for(const cell of path){assert.ok(known[cell]&&!blocked[cell]&&grid(size).neighbors[prev].includes(cell));prev=cell;}
});
test('seuls les Voltigeurs reçoivent et restaurent les ordres de reconnaissance',()=>{
  const s=createCampaign(5,'mesas','solo',45),worker=unitsOf(s,0,'worker')[0],u=skimmer(s);
  const original=structuredClone(worker.order);
  assert.equal(orderUnits(s,0,[worker.id],'explore').ok,false);
  assert.ok(orderUnits(s,0,[worker.id,u.id],'explore').ok);
  assert.deepEqual(worker.order,original);
  worker.order={kind:'explore',cell:u.order.cell};
  assert.equal(readCampaign(JSON.stringify(s)),null);
});

test('la cité affiche les quatre relevés de gisements et les commandes correspondant à la mission',async()=>{
  const {cityPanel}=await import('../src/campaign-panel.js?v=8.8.0');
  const s=createCampaign(93,'passes','solo',65),u=skimmer(s);
  const city=cityPanel(s,'territory');
  assert.equal((city.match(/data-rts-act="locate-deposit"/g)||[]).length,4);
  assert.match(city,/data-rts-act="send-scout"/);
  assert.doesNotMatch(city,/data-rts-act="locate-scout"/);
  assert.ok(orderUnits(s,0,[u.id],'explore').ok);
  assert.match(cityPanel(s,'territory'),/data-rts-act="locate-scout"/);
});
