import {GATHERED,RES} from './strategy-rules.js?v=8.7.0';
import {nearestSource,orderUnits,unitCell,unitsOf} from './strategy-engine.js?v=8.7.0';

export function workforce(s) {
  const workers=unitsOf(s,0,'worker'),idle=[],teams=Object.fromEntries(GATHERED.map(k=>[k,[]]));
  let returning=0;
  for(const u of workers){
    if(u.order.kind==='idle')idle.push(u);
    else if(u.order.kind==='gather'){
      if(u.order.release)returning++;
      else if(teams[u.order.resource])teams[u.order.resource].push(u);
    }
  }
  return {workers,idle,teams,returning};
}
function assign(s,u,key){
  const cell=nearestSource(s,0,unitCell(u,s.size),key);
  return cell!==null&&orderUnits(s,0,[u.id],'gather',cell).ok;
}
export function manageWorkforce(s,action,key) {
  if(s.result)return {ok:false,message:'La partie est terminée.'};
  const {idle,teams}=workforce(s);
  if(action==='balance'){
    let count=0;
    for(const u of idle){
      const ranked=[...GATHERED].sort((a,b)=>teams[a].length-teams[b].length);
      const picked=ranked.find(k=>assign(s,u,k));
      if(picked){teams[picked].push(u);count++;}
    }
    return {ok:count>0,message:count?count+(count===1?' pionnier affecté':' pionniers affectés')+' à la récolte.':'Aucun pionnier libre avec un gisement accessible.'};
  }
  if(!GATHERED.includes(key))return {ok:false,message:'Ressource inconnue.'};
  if(action==='hire'){
    const ok=idle.some(u=>assign(s,u,key));
    return {ok,message:ok?'Un pionnier rejoint l’équipe « '+RES[key].name+' ».':'Il faut un pionnier libre et une source explorée accessible.'};
  }
  const u=teams[key].find(w=>!w.cargo)||teams[key][0];
  if(action!=='release'||!u)return {ok:false,message:'Aucun pionnier affecté à cette récolte.'};
  if(!u.cargo)return orderUnits(s,0,[u.id],'stop');
  u.order.release=true;u.order.delivering=true;
  return {ok:true,message:'Le pionnier livrera sa cargaison avant de se libérer.'};
}
