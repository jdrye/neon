import test from 'node:test';
import assert from 'node:assert/strict';
import {createCampaign,tickCampaign} from '../src/campaign.js?v=8.5.0';
import {readCampaign} from '../src/campaign-save.js?v=8.5.0';
import {atlas,buildReason,cancelSite,construct,orderUnits,unitsOf} from '../src/strategy-engine.js?v=8.5.0';
import {STRUCTURES} from '../src/strategy-rules.js?v=8.5.0';

function setup(level='solo'){
  const s=createCampaign(93,'passes',level,65);
  const crew=unitsOf(s,0,'worker').slice(0,2).map(u=>u.id);
  function place(type,append=true){
    const tile=atlas(s).cells.find(t=>!buildReason(s,0,type,t.cell));
    const r=construct(s,0,crew,type,tile.cell,append);
    assert.ok(r.ok,r.message);return r.id;
  }
  return {s,crew,place};
}
test('une équipe bâtit dans l’ordre prévu après sauvegarde, avec un seul paiement par fondation',()=>{
  const {s,crew,place}=setup(),wood=s.teams[0].bank.wood;
  const first=place('house'),second=place('depot'),third=place('house');
  assert.equal(s.teams[0].bank.wood,wood-2*STRUCTURES.house.cost.wood-STRUCTURES.depot.cost.wood);
  const copy=readCampaign(JSON.stringify(s));assert.ok(copy);
  for(const id of crew)assert.deepEqual(copy.units.find(u=>u.id===id).order.nextSites,[second,third]);
  const sites=[first,second,third].map(id=>copy.buildings.find(b=>b.id===id));
  for(let i=0;i<800&&!sites[2].ready;i++){
    tickCampaign(copy);
    if(!sites[0].ready)assert.equal(sites[1].work,0);
    if(!sites[1].ready)assert.equal(sites[2].work,0);
  }
  assert.ok(sites.every(b=>b.ready));
  tickCampaign(copy);
  for(const id of crew)assert.equal(copy.units.find(u=>u.id===id).order.kind,'idle');
});
test('annuler une étape intermédiaire puis le chantier actif fait avancer les deux pionniers',()=>{
  const {s,crew,place}=setup(),first=place('house'),second=place('house'),third=place('house');
  const bank=s.teams[0].bank.wood;
  assert.ok(cancelSite(s,0,second).ok);assert.equal(cancelSite(s,0,second).ok,false);
  assert.ok(cancelSite(s,0,first).ok);assert.equal(s.teams[0].bank.wood,bank+2*STRUCTURES.house.cost.wood);
  for(const id of crew)assert.deepEqual(s.units.find(u=>u.id===id).order,{kind:'assist',target:third,cell:s.buildings.find(b=>b.id===third).cell});
  assert.ok(readCampaign(JSON.stringify(s)));
});
test('un ordre direct remplace la file de son destinataire, un placement refusé la préserve',()=>{
  const {s,crew,place}=setup(),first=place('house'),second=place('depot');
  const team=crew.map(id=>s.units.find(u=>u.id===id)),bank={...s.teams[0].bank};
  assert.equal(construct(s,0,crew,'house',s.buildings.find(b=>b.id===first).cell,true).ok,false);
  assert.deepEqual(s.teams[0].bank,bank);
  orderUnits(s,0,[crew[0]],'stop');
  assert.equal(team[0].order.nextSites,undefined);assert.deepEqual(team[1].order.nextSites,[second]);
  const third=place('house',false);
  for(const worker of team){assert.equal(worker.order.target,third);assert.equal(worker.order.nextSites,undefined);}
});
test('les références de chantier dupliquées, inconnues ou étrangères sont refusées à l’import',()=>{
  const {s,crew,place}=setup('even');place('house');const second=place('house');
  assert.ok(readCampaign(JSON.stringify(s)));
  const o=s.units.find(u=>u.id===crew[0]).order;
  for(const bad of [[second,second],[o.target],[s.nextId+1],null,{}]){
    o.nextSites=bad;assert.equal(readCampaign(JSON.stringify(s)),null);
  }
  o.nextSites=[second];s.buildings.find(b=>b.id===second).side=1;
  assert.equal(readCampaign(JSON.stringify(s)),null);
});

test('un nouvel ordre donné à la fin exacte des travaux peut être repris',()=>{
  const {s,crew,place}=setup(),first=place('house');
  const building=s.buildings.find(b=>b.id===first);
  for(let n=0;n<400&&!building.ready;n++)tickCampaign(s);
  assert.ok(building.ready);
  const next=place('depot');
  assert.equal(s.units.find(u=>u.id===crew[0]).order.target,next);
  assert.ok(readCampaign(JSON.stringify(s)));
});
