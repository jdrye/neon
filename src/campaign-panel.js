import {RELICS} from './relics.js?v=8.8.0';
import {workforce} from './workforce.js?v=8.8.0';
import {tradeOffice} from './trade-panel.js?v=8.8.0';
import {GOALS} from './engine.js?v=6.0.0';
import {CHAPTERS,RIGS} from './frontier.js?v=6.0.0';
import {SURVEYS} from './survey.js?v=6.0.0';
import {sharedCost} from './colony-rules.js?v=8.8.0';
import {GATHERED,RES,STRUCTURES,canPay,costText} from './strategy-rules.js?v=8.8.0';
import {buildReason,ready,unitsOf} from './strategy-engine.js?v=8.8.0';
import {districtRates,goalTexts} from './campaign.js?v=8.8.0';
import {MISSIONS,contested,councilEffects,departureCost,scanCost} from './campaign-rover.js?v=8.8.0';
import {button,picture} from './strategy-hud.js?v=9.0.0';

function decisions(s) {
  const c=s.campaign,chapter=CHAPTERS[c.decisions.length];
  if(!chapter||c.decisions.length>=c.signals)return '';
  return `<section class="civic-block"><h3>Conseil · ${chapter.title}</h3><p>${chapter.story}</p><div class="civic-list">${Object.entries(chapter.options).map(([key,o])=>{
    const cost=sharedCost(o.cost);
    return button('vote',`<b>${o.name}</b><span>${councilEffects[key]}</span><small>${costText(cost)}</small>`,key,!canPay(s.teams[0].bank,cost));
  }).join('')}</div></section>`;
}
function workforcePanel(s){
  const {workers,idle,teams,returning}=workforce(s);
  const occupied=workers.length-idle.length-returning-Object.values(teams).reduce((n,group)=>n+group.length,0);
  const rows=Object.entries(teams).map(([key,group])=>{
    const name=RES[key].name;
    return '<div class="work-row">'+picture(RES[key].art)+'<span>'+name+'</span>'+
      '<button data-rts-act="release" data-key="'+key+'" aria-label="Retirer un pionnier · '+name+'" '+(group.length?'':'disabled')+'>−</button>'+
      '<b>'+group.length+'</b><button data-rts-act="hire" data-key="'+key+'" aria-label="Ajouter un pionnier · '+name+'" '+(idle.length?'':'disabled')+'>+</button></div>';
  }).join('');
  return '<section class="civic-block"><h3>Intendance des pionniers</h3><p>'+idle.length+' '+(idle.length===1?'libre':'libres')+' sur '+workers.length+(occupied?' · '+occupied+' à d’autres tâches':'')+(returning?' · '+returning+' en dernière livraison':'')+'</p>'+rows+
    button('balance','Répartir les libres','',!idle.length,'Renforcer en priorité les récoltes les moins dotées')+'</section>';
}
function constructionPanel(s){
  const sites=s.buildings.filter(b=>!b.side&&!b.ready);
  if(!sites.length)return '';
  const crews=new Map(sites.map(b=>[b.id,{active:0,waiting:0}]));
  for(const u of s.units){
    if(u.side||u.order.kind!=='assist')continue;
    const current=crews.get(u.order.target);
    if(current)current.active++;
    for(const id of u.order.nextSites||[]){const crew=crews.get(id);if(crew)crew.waiting++;}
  }
  const rows=sites.map(b=>{
    const d=STRUCTURES[b.type],crew=crews.get(b.id),percent=Math.floor(100*b.work/d.time);
    const status=crew.active?crew.active+(crew.active===1?' pionnier affecté':' pionniers affectés'):crew.waiting?'Équipe attendue':'Sans équipe';
    return button('inspect-site',picture(d.art)+'<span><b>'+d.name+'</b><small>'+status+'</small></span><strong>'+percent+' %</strong>',String(b.id),false,'Voir ce chantier sur la carte');
  });
  return '<section class="civic-block"><h3>Suivi des chantiers</h3><div class="site-list">'+rows.join('')+'</div></section>';
}
function scoutingPanel(s){
  const known=s.teams[0].explored,percent=Math.floor(100*known.reduce((n,cell)=>n+cell,0)/known.length);
  const scouts=unitsOf(s,0,'skimmer'),active=scouts.filter(u=>['explore','scout-home'].includes(u.order.kind));
  const posts=s.campaign.trade.posts.filter(cell=>known[cell]).length;
  const deposits=s.nodes.filter(n=>known[n.cell]);
  const markers=GATHERED.map(key=>{
    const count=deposits.filter(n=>n.kind===key).length,d=RES[key];
    return button('locate-deposit',picture(d.art)+' '+d.name+' · '+count,key,!count,'Centrer la carte sur le prochain site de '+d.name.toLowerCase());
  }).join('');
  return `<section class="civic-block survey-office"><h3>Reconnaissance</h3>
    <div class="survey-coverage"><span>Bassin cartographié</span><strong>${percent} %</strong></div>
    <progress max="100" value="${percent}" aria-label="Part du bassin cartographiée"></progress>
    <p>${posts} / ${s.campaign.trade.posts.length} comptoirs reconnus</p>
    <h4>Gisements cartographiés</h4><div class="survey-deposits">${markers}</div>
    <div class="rts-buttons">${button('send-scout','Envoyer un Voltigeur libre','',!scouts.some(u=>u.order.kind==='idle'))}
    ${active.map(u=>button('locate-scout','Voir le Voltigeur '+u.id+(u.order.kind==='scout-home'?' · retour':' · exploration'),String(u.id))).join('')}</div></section>`;
}
export function architecturePanel(s){
  const built=new Set(s.buildings.filter(b=>!b.side).map(b=>b.type));
  const hasWorkers=unitsOf(s,0,'worker').length>0;
  const cards=Object.entries(STRUCTURES).sort(([,a],[,b])=>a.age-b.age||a.name.localeCompare(b.name,'fr'));
  const sections=[1,2,3].map(age=>{
    const tiles=cards.filter(([,d])=>d.age===age).map(([key,d])=>{
      const owned=built.has(key),reason=owned?'':buildReason(s,0,key)||(!hasWorkers?'Pionnier requis':'');
      const command=owned?'Voir sur la carte':'Placer';
      const note=key==='spire'&&s.level==='solo'?'Monument orbital de votre colonie.':d.note;
      const body=picture(d.art)+'<b>'+d.name+'</b><small>'+(reason||command)+'</small>';
      return '<button type="button" class="architecture-tile" data-rts-act="architecture-site" data-key="'+key+'" title="'+note+'" '+(reason?'disabled':'')+'>'+body+'</button>';
    }).join('');
    return '<section><h3>Âge '+['I','II','III'][age-1]+'</h3><div class="architecture-grid">'+tiles+'</div></section>';
  }).join('');
  return '<header><h2>Catalogue des bâtiments</h2>'+button('back','Fermer')+'</header>'+sections;
}
export function cityPanel(s,section='overview') {
  if(section==='territory')return scoutingPanel(s)+tradeOffice(s);
  if(section==='overview') {
    const c=s.campaign,goal=GOALS.findIndex((_,i)=>!c.claimed.includes(i));
    return `<section class="civic-block"><h3>${c.peace?'Le bassin pacifié':'Objectif de la colonie'}</h3>
    ${goal<0?'<p>Les sept objectifs de la métropole sont accomplis.</p>':`<p><strong>${GOALS[goal].name}</strong><br>${goalTexts[goal]}<br><small>Prime · ${costText(sharedCost(GOALS[goal].reward))}</small></p>`}
    <div class="rts-buttons">${button('architecture','Catalogue des bâtiments')}</div>
    ${c.charters.length?`<p>${c.charters.length} installation(s) issue(s) des archives attendent un emplacement gratuit dans les chantiers.</p>`:''}</section>${constructionPanel(s)}${decisions(s)}`;
  }
  const rate=districtRates(s),counts=new Map();
  for(const building of ready(s,0))counts.set(building.type,1+(counts.get(building.type)||0));
  return `${workforcePanel(s)}<section class="civic-block"><h3>Production des installations</h3><p>${Object.values(rate).some(n=>n)?'Versement toutes les 12 secondes dans les réserves communes.':'Une centrale fournit l’énergie et un collecteur fournit l’eau. Les pionniers peuvent renforcer leur rendement.'}</p>
    <div class="civic-rates">${Object.entries(rate).filter(([,n])=>n).map(([k,n])=>`<span>${picture(RES[k].art)} +${n} ${RES[k].name.toLowerCase()}</span>`).join('')}</div></section>
    <section class="civic-block"><h3>Installations en service</h3><div class="civic-facilities">${[...counts].map(([type,count])=>button('inspect-type',`${picture(STRUCTURES[type].art)}<span>${STRUCTURES[type].name}</span><b>${count}</b>`,type)).join('')}</div></section>`;
}
function relicJournal(c){
  if(!c.specimens.length)return '<p class="civic-note">Les trois missions de prélèvement peuvent révéler un vestige. Rapportez le premier spécimen au hangar.</p>';
  const entries=c.specimens.map(kind=>{
    const d=RELICS[kind],record=c.relics?.[kind],choice=record?.choice;
    const site=Number.isInteger(record?.cell)?button('relic-site','Voir le site',kind):'';
    const actions=choice?'':button('restore-relic','Restaurer',kind)+button('salvage-relic','Recycler',kind);
    const detail=choice==='restore'?d.effect:choice==='salvage'?'Matériaux récupérés · '+costText(d.salvage):d.effect+' Recyclage · '+costText(d.salvage)+'.';
    return `<article class="relic-entry"><div class="relic-heading">${picture(d.art)}<div><small>${choice==='restore'?'Restauré':choice==='salvage'?'Recyclé':'Vestige à examiner'}</small><h4>${d.name}</h4></div></div><p>${d.story}</p><p>${detail}</p><div class="rts-buttons">${actions}${site}</div></article>`;
  }).join('');
  return '<section class="civic-block"><h3>Vestiges de Kepler · '+c.specimens.length+' / 3</h3>'+entries+'</section>';
}
export function roverPanel(s,rig,surge) {
  const c=s.campaign,r=c.rover,hangar=ready(s,0,'hangar')[0],site=s.buildings.find(b=>!b.side&&b.type==='hangar');
  let body='';
  if(r) {
    const status=r.stage==='home'?'Retour à la cité':r.stage==='out'?'En route vers le site':contested(s,r)?'Prélèvement suspendu · envoyez une escorte':'Prélèvement en cours';
    body=`<div class="civic-portrait">${picture('rover')}<div><small>${RIGS[r.rig].name}</small><h3>${MISSIONS[r.kind].name}</h3><p>${status}${r.loaded?' · soute chargée':''}</p></div></div>
    <div class="rts-buttons">${button('locate-rover','Suivre le rover')+button('escort-rover','Affecter une escorte')}${button('locate-target','Voir le site')}${button('scan-rover',r.scanUntil>s.tick?'Radar actif':'Balayer au radar','',r.scanUntil>s.tick||!canPay(s.teams[0].bank,{energy:scanCost(s,r)}))}${button('recall-rover','Rappeler le rover','',r.stage==='home')}</div>`;
  }else if(!hangar) {
    body=`<div class="civic-portrait">${picture('hangar')}<div><small>EXPÉDITIONS</small><h3>Hangar à rover</h3><p>${site?'Chantier en cours dans la cité.':'Les pionniers construisent le hangar sur votre carte. Le rover partage les réserves et la visibilité des troupes.'}</p></div></div>
    ${site?button('inspect-type','Voir le chantier','hangar'):button('plan-district','Placer le hangar','hangar',!!buildReason(s,0,'hangar'),costText(STRUCTURES.hangar.cost))}`;
  }else{
    body=`<div class="civic-portrait">${picture('rover')}<div><small>EXPÉDITIONS</small><h3>Rover au hangar</h3><p>La cargaison rejoint le stock au retour. Une escorte peut sécuriser le prélèvement.</p></div></div>
    <div class="civic-pills" aria-label="Équipement du rover">${Object.entries(RIGS).map(([k,d])=>`<button data-rts-act="rig" data-key="${k}" aria-pressed="${rig===k}">${d.name}</button>`).join('')}</div>
    <p class="civic-note">${{scout:'Rapide, révèle quatre cases autour du véhicule.',crawler:'Conserve sa vitesse aux gués à marée haute.',hauler:'Double le minerai et les cristaux rapportés.'}[rig]}</p>
    ${c.signals?button('surge',surge?'Vives-eaux activées · désactiver':'Activer les vives-eaux pour le signal'):''}
    <div class="civic-list">${Object.entries(MISSIONS).map(([key,m])=>{
      const done=c.specimens.includes(key),cost=departureCost(key,rig);
      return button('dispatch',`<b>${m.name}</b><span>${done?'Spécimen dans le carnet':key==='signal'?'Rapporter un fragment pour le conseil':SURVEYS[key].specimen}</span><small>${costText(cost)}</small>`,key,done||!canPay(s.teams[0].bank,cost));
    }).join('')}</div>`;
  }
  return `${body}${relicJournal(c)}<p class="civic-logbook">Carnet · ${c.specimens.length}/3 spécimens · ${c.signals} fragment(s) · ${c.decisions.length}/3 décisions</p>${decisions(s)}`;
}
