import {RELICS,recoverRelic} from './relics.js?v=8.8.0';
import {manageWorkforce} from './workforce.js?v=8.8.0';
import {charter,knownPost,recallCaravan,scoutPost} from './trade.js?v=8.8.0';
import { randomSeed } from './world.js?v=6.0.0';
import { AGES, DT, RES, STRUCTURES, UNITS, isMilitary, costText, fmtTime, grid, mapKey, mapPoint, mapDistance } from './strategy-rules.js?v=8.8.0';
import { atlas, buildReason, cancelJob, cancelSite, construct, enqueue, nearestSource, orderUnits, populationInfo, ready, setRally, unitCell, unitsOf, vision } from './strategy-engine.js?v=8.8.0';
import {createCampaign, districtRates, reviseDistrict, tickCampaign} from './campaign.js?v=8.8.0';
import {campaignKey, importProgress, loadProgress} from './campaign-save.js?v=8.8.0';
import {MAX_SAVE_LENGTH} from './strategy-save.js?v=8.8.0';
import {launchRover, recallRover, scanRover, vote} from './campaign-rover.js?v=8.8.0';
import {architecturePanel, cityPanel, roverPanel} from './campaign-panel.js?v=9.0.0';
import { BattleView } from './strategy-view.js?v=9.0.0';
import { arenaMarkup, button, commands, describe, helpMarkup, queueMarkup, setupMarkup } from './strategy-hud.js?v=9.0.0';

export function mountCampaign(root,baseKey) {
  const saveKey=campaignKey(baseKey);
  const one=q=>root.querySelector(q),byId=id=>document.getElementById(id);
  const options={seed:randomSeed(),size:45,region:'delta',level:'even'};
  let state=null,view=null,screen='setup',paused=true,speed=1,mode='',buildMenu=false,sheet='',beforeSheet=true;
  let repeatingBuild=false,citySection='overview';
  let selection=[],groups={},cursor=null,lastIdle=0,dragMode='select',pointer=null,resizeObserver=null,cameraFrame=0,frame=0,lastFrame=0,carry=0;
  let storage=true,radio='',radioAt=0,dirty=false,panel="orders",filter="base",rig="scout",surge=false,pending=null,audio=null;
  try{state=loadProgress(localStorage,baseKey);}catch{storage=false;}
  function save(){if(!state||!dirty)return;if(view)state.command={groups,selection,center:{...view.center},zoom:view.zoom,speed,panel,rig,surge};try{localStorage.setItem(saveKey,JSON.stringify(state));storage=true;dirty=false;}catch{storage=false;}}
  function speak(text){radio=text;radioAt=performance.now();if(byId('rts-radio'))byId('rts-radio').textContent=text;}
  function describeKey(key){if(!key||!state)return null;
    if(key==='rover'){const e=state.campaign.rover;return e?{key,kind:'rover',e,cell:unitCell(e,state.size)}:null;}
    if(/^post[01]$/.test(key)){const index=Number(key.at(-1)),cell=state.campaign.trade.posts[index];return knownPost(state,0,index)?{key,kind:'post',cell,e:{index,cell}}:null;}
    if(key==='relay')return {key,kind:'relay',e:state.relay,cell:atlas(state).relay};
    const id=Number(key.slice(1));if(key[0]==='n'){const e=state.nodes.find(n=>n.cell===id&&n.left>0);return e&&state.teams[0].explored[id]?{key,e,cell:id,kind:'node',visible:vision(state,0)[id]}:null;}
    const unit=state.units.find(u=>u.id===id),e=unit||state.buildings.find(b=>b.id===id);if(!e)return null;
    const cell=unit?unitCell(e,state.size):e.cell;return !e.side||vision(state,0)[cell]?{key,e,cell,kind:unit?'unit':'building'}:null;
  }
  const selected=()=>selection.map(describeKey).filter(Boolean);
  const group=()=>selected().filter(o=>o.kind==='unit'&&!o.e.side).map(o=>o.e);
  const ids=()=>group().map(u=>u.id);
  function setHtml(el,html){
    if(el.dataset.last===html)return;
    const focused=el.contains(document.activeElement)?document.activeElement.closest('[data-rts-act]'):null;
    el.dataset.last=html;el.innerHTML=html;
    if(focused){const same=[...el.querySelectorAll('button:enabled')].find(b=>b.dataset.rtsAct===focused.dataset.rtsAct&&b.dataset.key===focused.dataset.key);same?.focus({preventScroll:true});}
  }
  function setText(el,value){if(el&&el.textContent!==String(value))el.textContent=value;}
  function report(team) {
    for(const type of Object.keys(UNITS)) {
      const count=unitsOf(state,0,type).length;
      const tag=one(`[data-roster="${type}"]`);
      setText(tag,count);
      tag.closest('button').disabled=count===0;
    }
    const ageJob=ready(state,0,'forum')[0]?.queue.find(j=>j.kind==='age');
    const built=new Set(ready(state,0).map(b=>b.type));
    const header=ageJob?'Transition engagée':team.age===3?(state.level==='solo'?'Développement de la colonie':'Objectif orbital'):'Prochain âge · '+AGES[team.age];
    let next;
    if(ageJob)next=ageJob===ready(state,0,'forum')[0].queue[0]?`Passage dans ${Math.ceil(ageJob.left)} secondes.`:'Le passage attend son tour au forum.';
    else if(team.age===1)next=`${Math.min(2,[...built].filter(type=>type!=='forum').length)} / 2 types de bâtiments achevés en plus du forum.`;
    else if(team.age===2)next=`Atelier ${built.has('workshop')?'en service':'à construire'} · ${team.tech.length?'recherche acquise':'une recherche à achever'}.`;
    else if(state.level==='solo')next='Poursuivez les objectifs de la cité, développez le port et explorez en rover.';
    else next=built.has('spire')?'Défendez la Flèche jusqu’à la synchronisation.':'Construisez une Flèche ou menez l’assaut sur le forum.';
    setText(byId('rts-next-title'),state.campaign.peace?'Bassin pacifié':header);
    setText(byId('rts-next'),state.campaign.peace?'Les équipes poursuivent les projets de la cité et les missions du rover.':next);
    const log=byId('rts-log'),events=state.log.slice(-4).reverse();
    const signature=events.map(e=>e.tick+' '+e.text).join('\n');
    if(log.dataset.last===signature)return;
    log.dataset.last=signature;
    const rows=events.map(e=>{
      const row=document.createElement('li'),time=document.createElement('time');
      time.textContent=fmtTime(e.tick*DT);
      row.append(time,document.createTextNode(e.text));
      return row;
    });
    log.replaceChildren(...rows);
  }
  function hud(){if(screen!=='match')return;const entries=selected();selection=entries.map(o=>o.key);const t=state.teams[0],pop=populationInfo(state,0);
    const rates=districtRates(state);
    for(const key of Object.keys(RES)){
      setText(one(`[data-stock="${key}"]`),t.bank[key]);
      const count=state.units.filter(u=>!u.side&&u.order.kind==='gather'&&!u.order.release&&u.order.resource===key).length;
      const industrial=key==='water'||key==='energy',label=one(`[data-gatherers="${key}"]`);
      setText(label,industrial?'+'+rates[key]:count);
      label.closest('[aria-label]').title=`${RES[key].name} · ${industrial?'':count+' pionnier(s) à la récolte · '}+${rates[key]} par cycle de 12 s`;
    }
    setText(one('[data-rts-act="idle"]'),`Pionnier libre (${unitsOf(state,0,'worker').filter(u=>u.order.kind==='idle').length})`);
    setText(byId('rts-pop'),`${pop.used}${pop.reserved?'+'+pop.reserved:''}/${pop.cap}`);setText(byId('rts-age'),`Âge ${['I','II','III'][t.age-1]}`);setText(byId('rts-time'),fmtTime(state.tick*DT));
    const pause=one('[data-rts-act="pause"]');setText(pause,paused?'▶':'Ⅱ');pause.setAttribute('aria-label',paused?'Reprendre la simulation':'Mettre en pause');pause.setAttribute('aria-pressed',String(paused));setText(one('[data-rts-act="speed"]'),speed+'×');
    setText(one('[data-rts-act="drag"]'),dragMode==='select'?'Cadre':'Caméra');one('[data-rts-act="drag"]').setAttribute('aria-label',dragMode==='select'?'Glisser pour sélectionner. Passer en caméra.':'Glisser pour déplacer la caméra. Passer en sélection.');
    const ownSpire=ready(state,0,'spire')[0],enemySpire=ready(state,1,'spire')[0];
    const task=state.level==='solo'?'Colonie libre · explorez et développez les deux rives.':state.campaign.peace?'Bassin pacifié · développez la cité et son port.':ownSpire?`Défendre la Flèche · ${Math.max(0,Math.ceil(90-ownSpire.hold))} s`:enemySpire?`Flèche adverse · ${Math.max(0,Math.ceil(90-enemySpire.hold))} s`:state.tick<200?'Développez votre forum et explorez les rives.':state.relay.owner===0?'Relais sous votre contrôle · +2 cristaux / 8 s':'Contrôlez le relais ou avancez vers Cendre.';
    setText(byId('rts-mission'),task);one('[data-rts-act="locate-spire"]').hidden=!enemySpire;
    one('[data-rts-act="locate-contact"]').hidden=!state.alarm||state.tick-state.alarm.tick>88;report(t);
    const alert=byId('rts-alert');const danger=ready(state,0,'forum')[0]?.hp<STRUCTURES.forum.hp*.7;const alertText=paused?'Pause tactique · ▶ pour reprendre':state.campaign.peace&&state.tick-state.campaign.peace.tick<100?'Victoire d’Aurore · bassin pacifié':danger?'Votre forum est endommagé':enemySpire?'Flèche adverse en service':'';
    alert.hidden=!alertText;setText(alert,alertText);
    setHtml(byId('rts-info'),describe(state,entries));setHtml(byId('rts-commands'),commands(state,entries,buildMenu,filter));setHtml(byId('rts-queue'),queueMarkup(entries[0]?.kind==='building'&&!entries[0].e.side?entries[0].e:null));
    const constructing=buildMenu||mode.startsWith('build:');
    for(const btn of root.querySelectorAll('.civic-nav button')){
      btn.setAttribute('aria-pressed',String(constructing?btn.dataset.rtsAct==='open-build':btn.dataset.key===panel));
    }
    byId('command-drawer').hidden=panel==='orders';
    if(panel!=='orders'){
      setText(byId('drawer-heading'),panel==='city'?'Cité d’Aurore':'Expéditions du rover');
      byId('city-sections').hidden=panel!=='city';
      for(const tab of byId('city-sections').children)tab.setAttribute('aria-pressed',String(tab.dataset.key===citySection));
      setHtml(byId('civic-panel'),panel==='city'?cityPanel(state,citySection):roverPanel(state,rig,surge));
    }
    const band=byId('rts-mode');
    band.hidden=!mode;setText(band.querySelector('span'),mode.startsWith('build:')?STRUCTURES[mode.slice(6)].name:mode==='relocate'?'Choisir le nouvel emplacement':mode==='rally'?'Choisir le point de ralliement':mode==='patrol'?'Choisir la fin de la patrouille':mode==='escort'?'Désigner une unité à protéger':mode==='advance'?'Choisir une destination':'Choisir la cible de l’ordre');
    placementHint();
    const last=state.log.at(-1)?.text||'';setText(byId('rts-radio'),!storage?'Sauvegarde indisponible · session en cours':radio&&performance.now()-radioAt<5000?radio:last);
    view.svg.dataset.tick=state.tick;view.svg.dataset.paused=String(paused);
  }
  function placementHint(){
    const hint=byId('placement-hint'),building=mode.startsWith('build:')?mode.slice(6):null;
    hint.hidden=!building;
    if(building){
      const reason=cursor===null?'':buildReason(state,0,building,cursor);
      setText(hint,reason||'Clic pour poser · Maj pour enchaîner');
      hint.classList.toggle('blocked',Boolean(reason));
    }
  }
  function paint(){if(!view)return;hud();view.draw(selection,mode,cursor,speed);}
  function select(keys,center=false){one('.command-actions').scrollTop=0;one('.command-selection').scrollTop=0;panel='orders';dirty=true;selection=[...new Set(keys)].filter(k=>describeKey(k));mode='';buildMenu=false;if(center&&selection.length)view.focus(describeKey(selection[0]).cell);paint();}
  function apply(result,clear=true){if(result.ok){dirty=true;save();if(clear){mode='';buildMenu=false;}}speak(result.message);paint();return result;}
  function openSetup(){
    closeRenderer();screen='setup';sheet='';root.innerHTML=setupMarkup(options,state);
    root.setAttribute('aria-label','Fondation d’Aurore');one('[data-rts-act="start"]').focus({preventScroll:true});
  }
  function closeRenderer(){cancelAnimationFrame(frame);cancelAnimationFrame(cameraFrame);cameraFrame=0;resizeObserver?.disconnect();resizeObserver=null;view=null;pointer=null;carry=0;}
  function play(fresh=false){
    closeRenderer();
    if(fresh||!state){state=createCampaign(options.seed,options.region,options.level,options.size);dirty=true;}
    const kept=!fresh&&state.command;
    citySection='overview';screen='match';mode='';sheet='';buildMenu=false;cursor=null;speed=kept?.speed||1;groups=kept?.groups||{};paused=!fresh;
    selection=kept?.selection||['e'+(ready(state,0,'forum')[0]?.id||0)];radio='';
    panel=['city','rover'].includes(kept?.panel)?kept.panel:'orders';rig=['scout','hauler','crawler'].includes(kept?.rig)?kept.rig:'scout';surge=kept?.surge===true;
    root.innerHTML=arenaMarkup(state);root.setAttribute('aria-label','Aurore · colonie de Kepler');
    dragMode='select';
    view=new BattleView(byId('rts-map'),byId('rts-mini'),state);
    if(kept?.center){view.center={...kept.center};view.zoom=kept.zoom;view.camera();}
    view.onCamera=()=>{
      dirty=true;
      if(cameraFrame)return;
      cameraFrame=requestAnimationFrame(()=>{
        cameraFrame=0;
        view?.draw(selection,mode,cursor,speed,true);
      });
    };
    resizeObserver=new ResizeObserver(()=>view?.resize());resizeObserver.observe(view.svg);
    bindMap();paint();save();lastFrame=performance.now();frame=requestAnimationFrame(loop);
    if(state.result)displaySheet('result');else view.svg.focus({preventScroll:true});
  }
  function loop(now){if(!view||!root.isConnected)return;const elapsed=Math.min(.5,Math.max(0,(now-lastFrame)/1000));lastFrame=now;
    if(!paused&&!sheet&&!pending&&!document.hidden&&!state.result){carry+=elapsed*speed;let advanced=false;while(carry>=DT&&!state.result){tickCampaign(state);carry-=DT;advanced=true;dirty=true;}
      if(advanced){paint();if(state.tick%16<speed)save();if(state.result){save();displaySheet('result');}}}
    frame=requestAnimationFrame(loop);
  }
  function displaySheet(kind){if(!sheet)beforeSheet=paused;sheet=kind;paused=true;carry=0;let content='';
    if(kind==='architecture')content=architecturePanel(state);
    if(kind==='help')content=helpMarkup(state);
    if(kind==='menu')content=`<h2>Colonie d’Aurore</h2><p>${fmtTime(state.tick*DT)} · ${AGES[state.teams[0].age-1]} · carte ${state.seed}</p><div class="rts-menu-actions">${button('back','Reprendre la partie')}${button('help','Commandes et objectifs')}${button('export','Exporter la sauvegarde')}${button('import','Importer une sauvegarde')}${button('sound',state.campaign.sound?'Couper l’ambiance sonore':'Activer l’ambiance sonore')}${button('setup','Fonder une nouvelle colonie')}</div>`;
    if(kind==='result'){const r=state.result,t=state.teams[0];content=`<h2>${r.winner===-1?'Égalité':'Victoire de Cendre'}</h2><p>${r.winner===-1?'Les deux cités ont atteint leur objectif au même instant.':r.reason==='spire'?'La Flèche de Cendre a terminé sa synchronisation.':'Le forum d’Aurore est tombé.'}</p><div class="rts-results"><span><b>${fmtTime(state.tick*DT)}</b>Durée</span><span><b>${t.age}</b>Âge atteint</span><span><b>${t.trained}</b>Unités formées</span></div>${button('setup','Fonder une nouvelle colonie')}${button('import','Importer une sauvegarde')}`;}
    const el=byId('rts-sheet');el.hidden=false;el.innerHTML=`<div class="rts-sheet-card${kind==='architecture'?' architecture-sheet':''}" role="dialog" aria-modal="true" aria-label="${kind==='architecture'?'Catalogue des bâtiments':'Conseil de commandement'}">${content}</div>`;
    one('.rts-bar').inert=true;one('.rts-layout').inert=true;el.querySelector('button')?.focus();
  }
  function closeSheet(){sheet='';const el=byId('rts-sheet');if(el)el.hidden=true;one('.rts-bar').inert=false;one('.rts-layout').inert=false;paused=beforeSheet;lastFrame=performance.now();paint();view?.svg.focus({preventScroll:true});}
  function confirmAction(title,detail,label,callback) {
    if(pending)return;
    const previous=document.activeElement,background=root.firstElementChild,el=document.createElement('div');
    el.className='rts-confirm';el.innerHTML=`<div role="alertdialog" aria-modal="true" aria-label="${title}"><h2>${title}</h2><p></p>${button('confirm',label)}${button('keep','Annuler')}</div>`;
    el.querySelector('p').textContent=detail;background.inert=true;root.append(el);
    pending={el,background,previous,callback};el.querySelector('[data-rts-act="keep"]').focus();
  }
  function dismiss(accepted){
    if(!pending)return;
    const {el,background,previous,callback}=pending;pending=null;el.remove();background.inert=false;
    if(accepted)callback();else previous?.focus({preventScroll:true});
  }
  function startNew(){
    const input=byId('rts-seed');if(!input?.reportValidity()||input.value==='')return;
    options.seed=Number(input.value)>>>0;
    if(!state){play(true);return;}
    confirmAction('Remplacer la colonie actuelle ?','La nouvelle colonie prendra la place de la partie sauvegardée sur cet appareil.','Fonder la colonie',()=>play(true));
  }
  function exportGame(){
    dirty=true;save();const url=URL.createObjectURL(new Blob([JSON.stringify(state)],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download='neon-aurore.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function importGame(){
    const input=document.createElement('input');input.type='file';input.accept='.json,application/json';input.multiple=true;
    input.onchange=async()=>{
      try{
        const files=[...input.files];if(!files.length)return;if(files.length>2||files.some(f=>f.size>MAX_SAVE_LENGTH))throw Error('Choisissez au plus deux fichiers JSON de 3 Mo maximum.');
        const next=importProgress(await Promise.all(files.map(f=>f.text())));
        const restore=()=>{state=next;dirty=true;play();};
        if(state)confirmAction('Charger cette sauvegarde ?','La partie importée remplacera la colonie en cours sur cet appareil.','Charger',restore);else restore();
      }catch(error){confirmAction('Import impossible',error.message,'Fermer',()=>{});}
    };
    input.click();
  }
  function syncSound(){
    try {
      if(!state?.campaign.sound&&!audio)return;
      if(!audio){const Context=window.AudioContext||window.webkitAudioContext;audio=new Context();const master=audio.createGain();master.gain.value=.024;master.connect(audio.destination);
        for(const hz of [130.81,196,261.63]){const osc=audio.createOscillator();osc.frequency.value=hz;osc.connect(master);osc.start();}}
      if(state.campaign.sound)audio.resume();else audio.suspend();
    }catch{speak('Ambiance sonore indisponible.');}
  }
  function toggleSound(){state.campaign.sound=!state.campaign.sound;syncSound();dirty=true;save();displaySheet('menu');}
  root.addEventListener('pointerdown',()=>{if(state?.campaign.sound&&!audio)syncSound();});
  root.addEventListener('keydown',()=>{if(state?.campaign.sound&&!audio)syncSound();});
  function idle(){const free=unitsOf(state,0,'worker').filter(u=>u.order.kind==='idle');if(!free.length){speak('Tous les pionniers sont occupés.');return;}const i=free.findIndex(u=>u.id===lastIdle),u=free[(i+1)%free.length];lastIdle=u.id;select(['e'+u.id],true);}
  function rapid(kind){if(kind==='forum'){const b=ready(state,0,'forum')[0];if(b)select(['e'+b.id],true);return;}
    const us=unitsOf(state,0).filter(u=>kind==='army'?isMilitary(u.type):u.type==='worker');if(us.length)select(us.map(u=>'e'+u.id),true);else speak('Aucune unité de ce type.');}
  function sendWorker(item,job){if(!item)return;const workers=unitsOf(state,0,'worker').filter(u=>job!=='staff'||u.order.kind!=='staff'||u.order.target!==item.e.id).sort((a,b)=>Number(a.order.kind!=='idle')-Number(b.order.kind!=='idle')||mapDistance(state.size,unitCell(a,state.size),item.cell)-mapDistance(state.size,unitCell(b,state.size),item.cell));
    for(const w of workers){const r=orderUnits(state,0,[w.id],job,item.cell,item.e.id);if(r.ok){select(['e'+w.id]);apply(r);return;}}speak('Aucun pionnier disponible pour cet ordre.');}
  function assignEscort(ward){
    const guards=unitsOf(state,0).filter(u=>isMilitary(u.type)&&u.order.kind==='idle');
    guards.sort((a,b)=>mapDistance(state.size,unitCell(a,state.size),ward.cell)-mapDistance(state.size,unitCell(b,state.size),ward.cell));
    for(const guard of guards){const r=orderUnits(state,0,[guard.id],'escort',ward.cell,ward.e.id);if(r.ok){apply(r);return;}}
    speak('Aucun soldat disponible à portée de cette escorte.');
  }
  function act(action,key){
    if(pending){if(action==='confirm'||action==='keep')dismiss(action==='confirm');return;}
    if(action==='import'){importGame();return;}
    if(screen==='setup'){
      if(action==='start')startNew();else if(action==='resume')play();
      else if(['map','size','level','reroll'].includes(action)){const el=byId('rts-seed');if(el.value&&el.checkValidity())options.seed=Number(el.value);if(action==='map')options.region=key;if(action==='level')options.level=key;if(action==='size')options.size=Number(key);if(action==='reroll')options.seed=randomSeed();openSetup();one(`[data-rts-act="${action}"]${key?`[data-key="${key}"]`:''}`)?.focus();}return;
    }
    if(action==='export'){exportGame();return;}if(action==='sound'){toggleSound();return;}
    if(action==='architecture-site'&&sheet==='architecture'&&Object.hasOwn(STRUCTURES,key)){
      const owned=state.buildings.some(b=>!b.side&&b.type===key);
      closeSheet();act(owned?'inspect-type':'plan-district',key);return;
    }
    if(action==='back'){closeSheet();return;}if(action==='help'||action==='menu'||action==='architecture'){displaySheet(action);return;}if(action==='setup'){save();openSetup();return;}if(sheet||state.result)return;
    const item=selected()[0],b=item?.kind==='building'?item.e:null;
    if(action==='panel'||action==='close-panel'){
      const next=action==='close-panel'?'orders':key;
      if(!['orders','city','rover'].includes(next))return;
      panel=next;mode='';buildMenu=false;dirty=true;paint();
      byId('civic-panel').scrollTop=0;
      if(panel==='orders')view.svg.focus({preventScroll:true});
      else one('[data-rts-act="close-panel"]').focus({preventScroll:true});
      return;
    }
    if(action==='trade-office'){citySection='territory';act('panel','city');return;}
    if(action==='city-section'&&['overview','economy','territory'].includes(key)){
      citySection=key;hud();byId('civic-panel').scrollTop=0;return;
    }
    if(action==='balance'||action==='hire'||action==='release'){apply(manageWorkforce(state,action,key));return;}
    if(action==='filter'){if(['base','industry','army','science'].includes(key))filter=key;paint();return;}
    if(action==='inspect-site'){
      const site=state.buildings.find(b=>b.id===Number(key)&&!b.side&&!b.ready);
      if(site)select(['e'+site.id],true);return;
    }
    if(action==='inspect-type'){const matches=state.buildings.filter(site=>!site.side&&site.type===key);const known=matches.findIndex(p=>selection.includes('e'+p.id));const next=matches[(known+1)%matches.length];if(next)select(['e'+next.id],true);return;}
    if(action==='open-build'||action==='plan-district'){
      const builders=group().filter(u=>u.type==='worker');
      if(!builders.length){
        const workers=unitsOf(state,0,'worker'),worker=workers.find(u=>u.order.kind==='idle')||workers[0];
        if(!worker){speak('Formez un pionnier au forum.');return;}
        builders.push(worker);
      }
      select(builders.map(u=>'e'+u.id));
      if(action==='open-build')act('build-menu');else act('build',key);return;
    }
    if(action==='next-caravan'){
      const convoys=unitsOf(state,0,'caravan').sort((a,b)=>Number(a.order.kind==='trade')-Number(b.order.kind==='trade')||a.id-b.id);
      const i=convoys.findIndex(u=>selection.includes('e'+u.id)),u=convoys[(i+1)%convoys.length];
      if(u)select(['e'+u.id],true);return;
    }
    if(action==='show-post'){if(knownPost(state,0,Number(key)))select(['post'+key],true);return;}
    if(action==='scout-post'){const r=scoutPost(state,0,Number(key));if(r.ok)select(['e'+r.id]);apply(r);return;}
    if(action==='charter'&&item?.e.type==='caravan'){const [post,good]=key.split('-');apply(charter(state,0,item.e.id,Number(post),good));return;}
    if(action==='recall-trade'&&item?.e.type==='caravan'){apply(recallCaravan(state,0,item.e.id));return;}
    if(action==='auto-escort'&&item?.e.type==='caravan'){assignEscort(item);return;}
    if(action==='escort-rover'&&state.campaign.rover){assignEscort(describeKey('rover'));return;}
    if(action==='rig'){if(['scout','crawler','hauler'].includes(key))rig=key;dirty=true;paint();return;}
    if(action==='surge'){surge=!surge;dirty=true;paint();return;}
    if(action==='dispatch'){const result=launchRover(state,key,rig,surge&&key==='signal');if(result.ok)view.focus(unitCell(state.campaign.rover,state.size));apply(result);return;}
    if(action==='scan-rover'){apply(scanRover(state));return;}
    if(action==='recall-rover'){apply(recallRover(state));return;}
    if(action==='relic-site'){
      const cell=state.campaign.relics?.[key]?.cell;
      if(Number.isInteger(cell)){cursor=cell;view.focus(cell);paint();}
      return;
    }
    if((action==='restore-relic'||action==='salvage-relic')&&Object.hasOwn(RELICS,key)){
      const restore=action==='restore-relic',d=RELICS[key];
      const detail=restore?d.effect:'La cité reçoit immédiatement '+costText(d.salvage)+'.';
      confirmAction(d.name,detail+' Ce choix est définitif.',restore?'Restaurer':'Recycler',()=>apply(recoverRelic(state,key,restore?'restore':'salvage')));
      return;
    }
    if(action==='vote'){apply(vote(state,key));return;}
    if(action==='locate-rover'||action==='locate-target'){const r=state.campaign.rover;if(r)view.focus(action==='locate-target'?r.target:unitCell(r,state.size));return;}
    if(action==='level-up'&&b){apply(enqueue(state,0,b.id,'level',key));return;}
    if(action==='staff-site'&&b){sendWorker(item,'staff');return;}
    if(action==='relocate'&&b){panel='orders';mode='relocate';cursor=b.cell;paint();view.svg.focus();return;}
    if(action==='salvage'&&b){confirmAction('Démonter cette installation ?',STRUCTURES[b.type].name+' sera retiré de la carte. La cité récupérera la moitié des matériaux.','Démonter',()=>apply(reviseDistrict(state,b.id)));return;}
    if(action==='pause'){paused=!paused;carry=0;lastFrame=performance.now();save();paint();return;}
    if(action==='speed'){dirty=true;speed=speed===3?1:speed+1;hud();return;}
    if(action==='cohort'&&Object.hasOwn(UNITS,key)){select(unitsOf(state,0,key).map(u=>'e'+u.id),true);return;}
    if(action==='locate-contact'){if(state.alarm)view.focus(state.alarm.cell);return;}
    if(action==='locate-spire'){const spire=ready(state,1,'spire')[0];if(spire)select(['e'+spire.id],true);return;}
    if(action==='idle'){idle();return;}if(['workers','army','forum'].includes(action)){rapid(action);return;}
    if(action==='drag'){dragMode=dragMode==='pan'?'select':'pan';hud();return;}if(action==='home'){view.zoom=Math.max(view.zoom,.77);view.focus(atlas(state).home);return;}
    if(action==='overview'){view.overview();return;}
    if(action==='zoom-in'||action==='zoom-out'){view.scale(action==='zoom-in'?1.2:1/1.2);return;}
    if(action==='cancel'||action==='back-orders'){mode='';buildMenu=false;cursor=null;speak('Ordre annulé.');paint();view.svg.focus({preventScroll:true});return;}
    if(action==='build-menu'){mode='';panel='orders';if(group().some(u=>u.type==='worker')){filter='base';buildMenu=true;paint();}return;}
    if(['patrol','escort'].includes(action)&&!group().some(u=>isMilitary(u.type))){speak('Sélectionnez une unité militaire.');return;}
    if(action==='build')repeatingBuild=false;
    if(action==='build'||['advance','rally','target','escort','patrol'].includes(action)){panel='orders';mode=action==='build'?'build:'+key:action;cursor=item?.cell??atlas(state).home;buildMenu=false;paint();view.svg.focus({preventScroll:true});return;}
    if(action==='locate-deposit'){
      const home=atlas(state).home,known=state.teams[0].explored;
      const sites=state.nodes.filter(n=>n.kind===key&&known[n.cell]).sort((a,b)=>mapDistance(state.size,home,a.cell)-mapDistance(state.size,home,b.cell));
      if(!sites.length)return;
      const index=(sites.findIndex(n=>n.cell===cursor)+1)%sites.length,site=sites[index];
      cursor=site.cell;view.focus(cursor);
      const stock=vision(state,0)[cursor]?(site.left?site.left+' unités disponibles':'gisement épuisé'):'dernière position connue';
      speak(RES[key].name+' · site '+(index+1)+' sur '+sites.length+' · '+stock);paint();return;
    }
    if(action==='send-scout'){
      const scout=unitsOf(state,0,'skimmer').find(u=>u.order.kind==='idle');
      if(scout)apply(orderUnits(state,0,[scout.id],'explore'));return;
    }
    if(action==='locate-scout'){
      const scout=unitsOf(state,0,'skimmer').find(u=>u.id===Number(key));
      if(scout)select(['e'+scout.id],true);return;
    }
    if(action==='explore'||action==='scout-home'){apply(orderUnits(state,0,ids(),action));return;}
    if(action==='stop'){apply(orderUnits(state,0,ids(),'stop'));return;}
    if(action==='harvest'){let given=0;for(const u of group().filter(u=>u.type==='worker')){const c=nearestSource(state,0,unitCell(u,state.size),key);if(c!==null&&orderUnits(state,0,[u.id],'gather',c).ok)given++;}apply(given?{ok:true,message:`${given} pionnier(s) affecté(s) aux ${RES[key].name.toLowerCase()}.`}:{ok:false,message:'Explorez la carte pour repérer cette ressource.'});return;}
    if(['age','unit','tech'].includes(action)&&b){apply(enqueue(state,0,b.id,action,key));return;}
    if(action==='cancel-job'&&b){apply(cancelJob(state,0,b.id,Number(key)));return;}
    if(action==='cancel-site'&&b){apply(cancelSite(state,0,b.id));return;}
    if(['send-worker','assist-site','repair-site'].includes(action)){sendWorker(item,action==='send-worker'?'gather':action==='assist-site'?'assist':'repair');return;}
    if(action==='send-army'){const army=unitsOf(state,0).filter(u=>isMilitary(u.type));select(army.map(u=>'e'+u.id));apply(orderUnits(state,0,army.map(u=>u.id),'advance',atlas(state).relay));}
  }
  function contextOrder(target,units,first){
    const owned=target?.e.side===0,workers=units.some(u=>u.type==='worker'),military=units.some(u=>isMilitary(u.type));
    if(!units.length)return first?.kind==='building'&&!first.e.side&&first.e.ready&&['forum','barracks','workshop','market'].includes(first.e.type)?'rally':'';
    if(target?.kind==='post'&&units.length===1&&units[0].type==='caravan')return 'trade';
    if(military&&(target?.kind==='rover'||owned&&target.kind==='unit'&&!isMilitary(target.e.type)))return 'escort';
    if(workers&&(target?.kind==='node'||owned&&target.e.type==='farm'&&target.e.ready))return 'gather';
    if(military&&target?.e.side===1)return 'attack';
    if(workers&&owned&&target.kind==='building'){
      if(!target.e.ready)return 'assist';
      if(target.e.hp<STRUCTURES[target.e.type].hp)return 'repair';
      if(Object.keys(STRUCTURES[target.e.type].output||{}).length)return 'staff';
    }
    return military&&target?.kind==='relay'?'advance':'move';
  }
  function terrainAction(cell,key,force=false,extend=false){if(sheet||state.result)return;const target=describeKey(key),us=group(),idList=us.map(u=>u.id);
    const issue=(result,clear=true)=>{apply(result,clear);view.markOrder(cell,result.ok);};
    if(mode==='relocate'){const b=selected()[0]?.e;if(b)issue(reviseDistrict(state,b.id,cell));return;}
    if(target?.kind==='rover'&&!mode&&!force){select(['rover']);act('panel','rover');return;}
    if(mode.startsWith('build:')){
      const keepPlacing=extend&&!force;
      const r=construct(state,0,idList,mode.slice(6),cell,keepPlacing||repeatingBuild);
      if(r.ok){
        repeatingBuild=keepPlacing;
        if(!keepPlacing)selection=['e'+r.id];
      }
      issue(r,!keepPlacing);return;
    }
    if(mode==='rally'){const b=selected()[0]?.e;if(b)issue(setRally(state,0,b.id,cell));return;}
    if(mode==='advance'||mode==='patrol'){issue(orderUnits(state,0,idList,mode,cell));return;}
    if(mode==='escort'){issue(orderUnits(state,0,idList,'escort',cell,target?.e.id));return;}
    const owned=target&&['unit','building'].includes(target.kind)&&target.e.side===0;
    if(!force&&!mode){
      if(extend&&owned&&target.kind==='unit'){
        const keys=us.map(u=>'e'+u.id);select(keys.includes(key)?keys.filter(k=>k!==key):[...keys,key]);
      }else select(target?[key]:[]);
      return;
    }
    const first=selected()[0],order=contextOrder(target,us,first);
    if(order==='rally')issue(setRally(state,0,first.e.id,cell));
    else if(order==='trade')issue(charter(state,0,us[0].id,target.e.index,'ore'));
    else if(order)issue(orderUnits(state,0,idList,order,cell,target?.e.id));
    else speak('Sélectionnez une unité pour donner cet ordre.');
  }
  function bindMap(){const svg=view.svg,stage=svg.parentElement,box=byId('rts-marquee');
    const hit=e=>{const k=mode.startsWith('build:')||mode==='relocate'||mode==='advance'||mode==='patrol'?null:e.target.closest?.('[data-rts-object]')?.dataset.rtsObject;const obj=describeKey(k);return {key:k,cell:obj?.cell??view.cellAt(view.worldPoint(e.clientX,e.clientY))};};
    const hover=byId('order-hint');
    const verbs={rally:'Fixer le ralliement',trade:'Ouvrir une route de minerai',escort:'Escorter',gather:'Récolter',attack:'Attaquer',assist:'Rejoindre le chantier',repair:'Réparer',staff:'Renforcer la production',advance:'Prendre le relais',move:'Se déplacer'};
    svg.addEventListener('pointerover',e=>{
      const key=e.target.closest?.('[data-rts-object]')?.dataset.rtsObject;
      const target=describeKey(key),first=selected()[0];
      const order=target&&!pointer&&!mode?contextOrder(target,group(),first):'';
      hover.hidden=!order;
      if(order)setText(hover,'Clic droit · '+verbs[order]);
    });
    svg.addEventListener('pointerleave',()=>{hover.hidden=true;});
    svg.addEventListener('contextmenu',e=>{e.preventDefault();if(mode){act('cancel');return;}const h=hit(e);terrainAction(h.cell,h.key,true);});
    svg.addEventListener('wheel',e=>{e.preventDefault();view.scale(e.deltaY<0?1.12:1/1.12,e.clientX,e.clientY);},{passive:false});
    svg.addEventListener('pointerdown',e=>{if(e.button!==0&&e.button!==1||sheet)return;const h=hit(e);hover.hidden=true;pointer={x:e.clientX,y:e.clientY,lastX:e.clientX,lastY:e.clientY,key:h.key,cell:h.cell,pan:e.button===1||dragMode==='pan',drag:false,id:e.pointerId,shift:e.shiftKey};});
    svg.addEventListener('pointermove',e=>{if(!pointer){if(mode){const cell=view.cellAt(view.worldPoint(e.clientX,e.clientY));if(cell!==cursor){cursor=cell;view.cursor(cursor,mode);placementHint();}}return;}if(pointer.id!==e.pointerId)return;
      const dx=e.clientX-pointer.x,dy=e.clientY-pointer.y;if(!pointer.drag&&Math.hypot(dx,dy)<7)return;
      if(!pointer.drag){pointer.drag=true;svg.setPointerCapture(e.pointerId);}if(pointer.pan)view.pan(pointer.lastX-e.clientX,pointer.lastY-e.clientY);
      else{const r=stage.getBoundingClientRect();box.hidden=false;Object.assign(box.style,{left:Math.min(pointer.x,e.clientX)-r.left+'px',top:Math.min(pointer.y,e.clientY)-r.top+'px',width:Math.abs(dx)+'px',height:Math.abs(dy)+'px'});}
      pointer.lastX=e.clientX;pointer.lastY=e.clientY;});
    svg.addEventListener('pointerup',e=>{if(!pointer||pointer.id!==e.pointerId)return;const p=pointer;pointer=null;box.hidden=true;
      if(p.drag&&!p.pan){const x1=Math.min(p.x,e.clientX),x2=Math.max(p.x,e.clientX),y1=Math.min(p.y,e.clientY),y2=Math.max(p.y,e.clientY);
        const keys=unitsOf(state,0).filter(u=>{const g=view.pieces.get('e'+u.id);const rect=g?.getBoundingClientRect();if(!rect)return false;const x=rect.left+rect.width/2,y=rect.top+rect.height*.65;return x>=x1&&x<=x2&&y>=y1&&y<=y2;}).map(u=>'e'+u.id);select(p.shift?[...group().map(u=>'e'+u.id),...keys]:keys);}
      else if(!p.drag&&e.button===0){cursor=p.cell;terrainAction(p.cell,p.key,false,p.shift);}});
    svg.addEventListener('pointercancel',()=>{pointer=null;box.hidden=true;});
    svg.addEventListener('dblclick',e=>{const o=describeKey(hit(e).key);if(o?.kind!=='unit'||o.e.side)return;const r=svg.getBoundingClientRect();select(unitsOf(state,0,o.e.type).filter(u=>{const p=view.screenPoint(view.point(u.x,u.y));return p.x>=r.left&&p.x<=r.right&&p.y>=r.top&&p.y<=r.bottom;}).map(u=>'e'+u.id));});
    const mini=one('[data-rts-minimap]');mini.onpointerdown=e=>{view.miniTravel(e.clientX,e.clientY);mini.setPointerCapture(e.pointerId);};mini.onpointermove=e=>{if(mini.hasPointerCapture(e.pointerId))view.miniTravel(e.clientX,e.clientY);};mini.onclick=e=>{if(!e.detail)view.focus(atlas(state).relay);};
  }
  root.addEventListener('click',e=>{const btn=e.target.closest('[data-rts-act]');if(btn&&!btn.disabled)act(btn.dataset.rtsAct,btn.dataset.key);});
  root.addEventListener('keydown',e=>{
    if(e.key==='Escape'){e.preventDefault();
      if(pending)dismiss(false);else if(screen==='setup'&&state)play();else if(screen==='match'){
        if(sheet==='result')act('setup');else if(sheet)closeSheet();else if(mode||buildMenu)act('cancel');else if(panel!=='orders')act('close-panel');else displaySheet('menu');
      }return;
    }
    if(screen!=='match'||sheet||pending||e.target.matches('input,select,textarea'))return;
    const k=e.key.toLowerCase();
    const number=e.code.match(/^(?:Digit|Numpad)([1-5])$/)?.[1]||(/^[1-5]$/.test(k)?k:null);
    if(number){e.preventDefault();if(e.ctrlKey||e.metaKey){groups[number]=group().map(u=>'e'+u.id);dirty=true;save();speak(`Groupe ${number} mémorisé.`);}else if(groups[number]?.length)select(groups[number],true);return;}
    if(e.ctrlKey||e.metaKey||e.altKey)return;
    const panelKey={f1:'orders',f2:'city',f3:'rover'}[k];
    if(panelKey){e.preventDefault();act('panel',panelKey);return;}
    const shortcuts={p:'pause',h:'forum',v:'workers',m:'army',o:'overview',q:'idle',t:'patrol',e:'escort',a:'advance',b:'open-build','+':'zoom-in','-':'zoom-out'};
    if(shortcuts[k]){e.preventDefault();act(shortcuts[k]);return;}
    const arrow={ArrowLeft:[-1,1],ArrowRight:[1,-1],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];if(arrow){e.preventDefault();const {size,home}=grid(state.size),p=mapPoint(size,cursor??selected()[0]?.cell??home);
      cursor=mapKey(size,Math.max(0,Math.min(size-1,p.x+arrow[0])),Math.max(0,Math.min(size-1,p.y+arrow[1])));view.focus(cursor);view.cursor(cursor,mode);placementHint();view.svg.focus();return;}
    if((k==='enter'||k===' ')&&e.target===view.svg){e.preventDefault();const c=cursor??atlas(state).home;const unit=state.units.find(u=>unitCell(u,state.size)===c&&(!u.side||vision(state,0)[c])),b=state.buildings.find(b=>b.cell===c&&(!b.side||vision(state,0)[c]));const key=unit?'e'+unit.id:b?'e'+b.id:state.nodes.some(n=>n.cell===c&&n.left>0)?'n'+c:atlas(state).relay===c?'relay':state.campaign.trade.posts.includes(c)?'post'+state.campaign.trade.posts.indexOf(c):state.campaign.rover&&unitCell(state.campaign.rover,state.size)===c?'rover':null;terrainAction(c,key,k===' '&&!mode,e.shiftKey);}
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&audio)audio.suspend();else if(audio&&state?.campaign.sound)audio.resume();if(document.hidden&&view){paused=true;carry=0;dirty=true;save();hud();}});window.addEventListener('pagehide',()=>{if(view)dirty=true;save();});
  if(state)play();else openSetup();
}
