import {grid,mapDistance} from './strategy-rules.js?v=8.6.0';

// Search explored ground only. Score observation points by new terrain in sight
// and walking distance. Row totals keep scoring affordable on the largest map.
export function scoutingRoute(size,from,known,blocked,sight,otherTargets){
  const {count,neighbors}=grid(size);
  const stride=size+1,rows=new Uint16Array(size*stride);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=y*stride+x;rows[i+1]=rows[i]+(known[y*size+x]?0:1);
  }
  const spans=Array.from({length:2*sight+1},(_,i)=>Math.floor(Math.sqrt(sight*sight-(i-sight)**2)));
  function unseen(cell){
    const x=cell%size,y=Math.floor(cell/size);
    let total=0;
    for(let dy=Math.max(-sight,-y);dy<=Math.min(sight,size-1-y);dy++){
      const row=(y+dy)*stride,span=spans[dy+sight];
      total+=rows[row+Math.min(size,x+span+1)]-rows[row+Math.max(0,x-span)];
    }
    return total;
  }
  const queue=new Uint16Array(count),previous=new Int16Array(count).fill(-1),distance=new Uint16Array(count);
  let best=-1,score=0,limit=count;
  queue[0]=from;previous[from]=from;
  for(let i=0,end=1;i<end;i++){
    const cell=queue[i],steps=distance[cell];
    if(steps>limit)break;
    if(steps){
      const gain=unseen(cell);
      if(gain){
        limit=Math.min(limit,steps+sight);
        const overlap=otherTargets.some(target=>mapDistance(size,cell,target)<=sight);
        const value=gain/((steps+2)*(overlap?3:1));
        if(value>score){best=cell;score=value;}
      }
    }
    for(const next of neighbors[cell]){
      if(!known[next]||blocked[next]||previous[next]!==-1)continue;
      previous[next]=cell;distance[next]=steps+1;queue[end++]=next;
    }
  }
  const path=[];
  if(best!==-1)for(let cell=best;cell!==from;cell=previous[cell])path.push(cell);
  return path.reverse();
}
