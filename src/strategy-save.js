import { GATHERED, LEVELS, MAPS, RES, SIDE, STRUCTURES, STUDIES, UNITS, isMilitary, populationLimit, validSize } from './strategy-rules.js?v=8.8.0';
import { atlas, jobDef, refreshVision } from './strategy-engine.js?v=8.8.0';

export const MAX_SAVE_LENGTH = 3_000_000;
const finite = (n,lo,hi) => Number.isFinite(n)&&n>=lo&&n<=hi;
const owns = (obj,key) => typeof key==='string'&&Object.hasOwn(obj,key);
const side = n => n===0||n===1;
export function readMatch(raw) {
  try {
    if(typeof raw!=='string'||raw.length>MAX_SAVE_LENGTH)return null;
    const s=JSON.parse(raw);
    if(s?.version!==1||!Number.isSafeInteger(s.seed)||s.seed<0||s.seed>0xffffffff||!owns(MAPS,s.region)||!owns(LEVELS,s.level)||!Number.isSafeInteger(s.tick)||s.tick<0)return null;
    const size=Object.hasOwn(s,'size')?s.size:SIDE;
    if(!validSize(size))return null;
    const count=size*size, maxUnits=2*populationLimit(size);
    const cell=n=>Number.isInteger(n)&&n>=0&&n<count;
    if(s.teams?.length!==2||!Array.isArray(s.units)||s.units.length>maxUnits||!Array.isArray(s.buildings)||s.buildings.length>count||!Array.isArray(s.nodes)||s.nodes.length>count)return null;
    for(const t of s.teams){if(!s.campaign&&t.bank){t.bank.water??=14;t.bank.energy??=16;}if(![1,2,3].includes(t.age)||!Array.isArray(t.explored)||t.explored.length!==count||!Array.isArray(t.tech)||!t.tech.every(k=>owns(STUDIES,k))||!Object.keys(RES).every(k=>finite(t.bank?.[k],0,9999))||!(t.enemyForum===null||cell(t.enemyForum)))return null;
      t.explored=t.explored.map(v=>v===1?1:0);if(!finite(t.trained,0,1e9)||!finite(t.lost,0,1e9))return null;}
    const ids=new Set(),homes=new Set();
    for(const e of [...s.units,...s.buildings]){if(!Number.isSafeInteger(e.id)||e.id<1||ids.has(e.id)||!side(e.side)||!Number.isFinite(e.hp)||e.hp<=0||!finite(e.cool,0,10))return null;ids.add(e.id);}
    for(const b of s.buildings){if(!owns(STRUCTURES,b.type)||!cell(b.cell)||homes.has(b.cell)||typeof b.ready!=='boolean'||b.hp>STRUCTURES[b.type].hp+.01||!finite(b.work,0,100)||!finite(b.hold,0,1e9)||!Array.isArray(b.queue)||b.queue.length>5||!(b.rally===null||cell(b.rally)))return null;
      if(b.rallyResource!==undefined&&(b.type!=='forum'||b.rally===null||!GATHERED.includes(b.rallyResource)))return null;
      b.level??=1;if(!Number.isInteger(b.level)||b.level<1||b.level>(STRUCTURES[b.type].max||1))return null;
      homes.add(b.cell);for(const j of b.queue){const d=jobDef(j.kind,j.key);if(!d||d.at!==b.type||!finite(j.left,0,d.time))return null;
        if(j.paid){const choices=[d.cost];if(j.kind==='tech'&&d.civil)choices.push(Object.fromEntries(Object.entries(d.cost).map(([k,n])=>[k,Math.ceil(n*.75)])));
          if(!choices.some(cost=>Object.keys(j.paid).length===Object.keys(cost).length&&Object.entries(cost).every(([k,n])=>j.paid[k]===n)))return null;}}}
    const foundations=new Map(s.buildings.filter(b=>!b.ready).map(b=>[b.id,b]));
    for(const u of s.units){if(!owns(UNITS,u.type)||!finite(u.x,0,size-1)||!finite(u.y,0,size-1)||u.hp>UNITS[u.type].hp+.01||!cell(u.anchor)||!finite(u.work,0,1e9)||!Array.isArray(u.path)||u.path.length>count||!u.path.every(cell))return null;
      const o=u.order;if(!o||!['idle','move','advance','attack','gather','repair','assist','staff','trade','escort','patrol','explore','scout-home'].includes(o.kind)||o.kind!=='idle'&&!cell(o.cell)||o.kind==='gather'&&!owns(RES,o.resource))return null;
      if(o.nextSites!==undefined){
        const queue=o.nextSites,current=foundations.get(o.target);
        if(u.type!=='worker'||o.kind!=='assist'||current?.side!==u.side||current.cell!==o.cell||
           !Array.isArray(queue)||queue.length>foundations.size||new Set(queue).size!==queue.length||
           queue.some(id=>id===o.target||foundations.get(id)?.side!==u.side))return null;
      }
      if(o.release!==undefined&&(o.kind!=='gather'||o.release!==true||!o.delivering||!u.cargo||u.type!=='worker'))return null;
      if(o.kind==='trade'&&(!s.campaign||u.type!=='caravan'))return null;
      if((o.kind==='explore'||o.kind==='scout-home')&&u.type!=='skimmer')return null;
      if(o.kind==='patrol'&&(!isMilitary(u.type)||!cell(o.other)))return null;
      if(o.kind==='escort'&&(!isMilitary(u.type)||!Number.isSafeInteger(o.target)||o.target<0))return null;
      if(typeof u.goal!=='string'||u.goal.length>75||u.cargo&&(!owns(RES,u.cargo.kind)||!finite(u.cargo.n,0,14)))return null;
      if(o.kind==='explore'){u.path=[];u.goal='';}
    }
    const deposits=atlas(s).deposits;if(s.nodes.length!==deposits.length||!s.nodes.every((n,i)=>n.cell===deposits[i].cell&&n.kind===deposits[i].kind&&finite(n.left,0,deposits[i].amount)))return null;
    if(!Number.isSafeInteger(s.nextId)||s.nextId<=Math.max(0,...ids)||!Number.isSafeInteger(s.rev)||s.rev<0||!finite(s.ai?.lastRaid,0,s.tick/4)||![-1,0,1].includes(s.relay?.owner)||![-1,0,1].includes(s.relay.contender)||!finite(s.relay.progress,0,12))return null;
    if(s.result!==null&&(![-1,0,1].includes(s.result?.winner)||!['forum','spire'].includes(s.result?.reason)))return null;
    if(s.level==='solo'&&(s.result||s.campaign?.peace||s.campaign?.siege!=null||[...s.units,...s.buildings].some(e=>e.side===1)))return null;
    if(!s.result&&!(s.level==='solo'||s.campaign?.peace?[0]:[0,1]).every(n=>s.buildings.filter(b=>b.side===n&&b.type==='forum'&&b.ready).length===1))return null;
    // Imported text is never inserted into game markup. The log is shown as text.
    s.log=Array.isArray(s.log)?s.log.filter(l=>Number.isInteger(l?.tick)&&typeof l.text==='string').slice(-12).map(l=>({tick:l.tick,text:l.text.slice(0,180)})):[];
    if(s.scenario!=='siege')delete s.scenario;
    if(!s.alarm||!cell(s.alarm.cell)||!Number.isSafeInteger(s.alarm.tick)||!finite(s.alarm.tick,0,s.tick))s.alarm=null;
    const c=s.command;
    const list=v=>Array.isArray(v)&&v.length<=maxUnits&&v.every(k=>typeof k==='string'&&
      (/^(?:e[0-9]{1,12}|relay|rover|post[01])$/.test(k)||/^n[0-9]{1,4}$/.test(k)&&cell(Number(k.slice(1)))));
    const cameraRange=size*80;
    if(c && !(finite(c.center?.x,-cameraRange,cameraRange)&&finite(c.center?.y,-cameraRange,cameraRange)&&finite(c.zoom,.08,1.8)&&[1,2,3].includes(c.speed)&&list(c.selection)&&c.groups&&Object.entries(c.groups).every(([k,v])=>/^[1-5]$/.test(k)&&list(v))))delete s.command;
    s.size=size;s.effects=[];refreshVision(s);return s;
  } catch {return null;}
}
