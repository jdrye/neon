import test from 'node:test';
import assert from 'node:assert/strict';
import {createCampaign,districtRates,installationYield,tickCampaign,TICKS_PER_CYCLE} from '../src/campaign.js?v=8.8.0';
import {advanceRover,launchRover,recallRover,scanRover} from '../src/campaign-rover.js?v=8.8.0';
import {readCampaign} from '../src/campaign-save.js?v=8.8.0';
import {atlas,buildReason,makeBuilding,refreshVision,unitCell,vision} from '../src/strategy-engine.js?v=8.8.0';
import {mapDistance} from '../src/strategy-rules.js?v=8.8.0';
import {RELICS,recoverRelic} from '../src/relics.js?v=8.8.0';
import {roverPanel} from '../src/campaign-panel.js?v=8.8.0';

function addBuilding(s,type){
  const spot=atlas(s).cells.find(t=>!buildReason(s,0,type,t.cell));
  assert.ok(spot,type);
  return makeBuilding(s,0,type,spot.cell,true);
}
function settlement(size=45){
  const s=createCampaign(93,'passes','solo',size);
  addBuilding(s,'hangar');
  return s;
}
function until(s,p){
  for(let n=0;n<1600&&!p();n++)tickCampaign(s);
  assert.ok(p());
}
test('le vestige arrive avec le spécimen, un rappel à vide ne débloque rien',()=>{
  let s=settlement(85);
  assert.ok(launchRover(s,'flora').ok);
  assert.ok(recallRover(s).ok);until(s,()=>!s.campaign.rover);
  assert.equal(recoverRelic(s,'flora','restore').ok,false);
  assert.ok(launchRover(s,'flora').ok);
  const target=s.campaign.rover.target;
  until(s,()=>s.campaign.rover.loaded);
  assert.equal(recoverRelic(s,'flora','salvage').ok,false);
  s=readCampaign(JSON.stringify(s));assert.ok(s);
  until(s,()=>!s.campaign.rover);
  assert.deepEqual(s.campaign.relics.flora,{cell:target,choice:null});
  const bank={...s.teams[0].bank};
  assert.ok(recoverRelic(s,'flora','salvage').ok);
  const copy=readCampaign(JSON.stringify(s));assert.ok(copy);
  for(const key of ['water','food'])assert.equal(copy.teams[0].bank[key],bank[key]+RELICS.flora.salvage[key]);
  assert.equal(recoverRelic(copy,'flora','restore').ok,false);
  assert.equal(recoverRelic(copy,'flora','salvage').ok,false);
});
test('les anciennes collectes donnent accès au carnet et le jardin produit avec les serres en service',()=>{
  let s=settlement();s.campaign.specimens=['flora'];delete s.campaign.relics;
  s=readCampaign(JSON.stringify(s));assert.ok(s);
  assert.match(roverPanel(s,'scout',false),/Jardin de rosée/);
  const tile=atlas(s).cells.find(t=>!buildReason(s,0,'house',t.cell));
  const b=makeBuilding(s,0,'greenhouse',tile.cell,true),before=districtRates(s).water;
  assert.ok(recoverRelic(s,'flora','restore').ok);
  assert.equal(districtRates(s).water,before+2);
  assert.equal(s.campaign.relics.flora.cell,null);
  assert.equal(installationYield(s,{...b,side:1}).water||0,0);
  const stock=s.teams[0].bank.water;
  for(let i=0;i<TICKS_PER_CYCLE;i++)tickCampaign(s);
  assert.equal(s.teams[0].bank.water,stock+before+2);
  assert.ok(readCampaign(JSON.stringify(s)));
});
test('la lentille étend le balayage et le cœur augmente la cargaison sur un prélèvement achevé',()=>{
  const s=settlement();s.campaign.specimens=['strata','prism'];
  assert.ok(launchRover(s,'flora','hauler').ok);
  const r=s.campaign.rover;until(s,()=>r.stage==='field');
  assert.ok(recoverRelic(s,'strata','restore').ok);
  assert.ok(recoverRelic(s,'prism','restore').ok);s.teams[0].bank.energy=0;
  assert.ok(scanRover(s).ok);assert.equal(s.teams[0].bank.energy,0);
  const far=atlas(s).cells.find(t=>mapDistance(s.size,unitCell(r,s.size),t.cell)>8&&Math.hypot(t.x-r.x,t.y-r.y)<=10);
  assert.ok(far);refreshVision(s);assert.equal(vision(s,0)[far.cell],1);
  while(!r.loaded)advanceRover(s);
  assert.equal(r.cargo.ore,12);
});
test('l’import écarte les décisions incohérentes et les coordonnées hors carte',()=>{
  const s=settlement();s.campaign.specimens=['flora'];
  for(const records of [{other:{cell:null,choice:null}},{prism:{cell:null,choice:'restore'}},{flora:{cell:-1,choice:null}},{flora:{cell:null,choice:'twice'}},[]]){
    s.campaign.relics=records;assert.equal(readCampaign(JSON.stringify(s)),null);
  }
});
