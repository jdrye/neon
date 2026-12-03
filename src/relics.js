import {costText} from './strategy-rules.js?v=8.8.0';
import {gain,notify} from './strategy-engine.js?v=8.8.0';

export const RELICS={
  flora:{name:'Jardin de rosée',art:'relic-garden',story:'Au pied des fougères, une goutte reste suspendue entre deux lames de jade. Lorsque le rover coupe ses phares, elle remonte vers la tige.',
    effect:'Chaque serre vivante en service condense 2 eaux supplémentaires par cycle de 12 secondes.',salvage:{water:36,food:24}},
  strata:{name:'Cœur de la faille',art:'relic-core',story:'Dans la coupe de basalte, des engrenages tournent encore. Leurs dents épousent exactement les veines de minerai de la falaise.',
    effect:'Chaque prélèvement achevé par le rover rapporte 6 minerais supplémentaires, ou 12 avec la benne.',salvage:{ore:40,energy:12}},
  prism:{name:'Œil des deux soleils',art:'relic-eye',story:'Deux ombres traversent la lentille violette alors qu’un seul soleil est levé. Le second dessin est une carte des environs.',
    effect:'Le radar du rover fonctionne gratuitement et sa portée augmente de 3 cases pendant un balayage.',salvage:{crystal:32,energy:16}},
};

export function recoverRelic(s,kind,choice){
  const c=s.campaign;
  if(s.result||!Object.hasOwn(RELICS,kind)||!c.specimens.includes(kind)||!['restore','salvage'].includes(choice)||c.relics?.[kind]?.choice)
    return {ok:false,message:'Cette décision est indisponible.'};
  const records=(c.relics??={});
  const record=(records[kind]??={cell:null});
  record.choice=choice;
  const relic=RELICS[kind];
  if(choice==='salvage')for(const [key,n] of Object.entries(relic.salvage))gain(s,0,key,n);
  const message=relic.name+(choice==='restore'?' · restauration achevée.':' · matériaux récupérés · '+costText(relic.salvage)+'.');
  notify(s,message);return {ok:true,message};
}

export function validRelics(s){
  const records=s.campaign.relics;
  if(records===undefined)return true;
  if(!records||typeof records!=='object'||Array.isArray(records))return false;
  return Object.entries(records).every(([key,r])=>Object.hasOwn(RELICS,key)&&s.campaign.specimens.includes(key)&&
    r&&typeof r==='object'&&!Array.isArray(r)&&[null,'restore','salvage'].includes(r.choice)&&
    (r.cell===null||Number.isInteger(r.cell)&&r.cell>=0&&r.cell<s.size*s.size&&s.teams[0].explored[r.cell]===1));
}
