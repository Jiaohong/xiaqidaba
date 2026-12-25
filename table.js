// Hand order is a per-seat display preference, independent of the draw pile.
const orders=new Map()
let sorting=false,swapFrom=null,drag=null,suppressTile=false
function ordered(hand){
 const available=new Map(hand.map(t=>[t.id,t]))
 const ids=(orders.get(me)||[]).filter(id=>available.has(id))
 for(const t of hand)if(!ids.includes(t.id))ids.push(t.id)
 orders.set(me,ids)
 return ids.map(id=>available.get(id))
}
function endSort(){sorting=false;swapFrom=null;cancelDrag()}
function swapTile(id){
 if(swapFrom===null)swapFrom=id
 else{
  const ids=orders.get(me),a=ids.indexOf(swapFrom),b=ids.indexOf(id)
  if(a>=0&&b>=0)[ids[a],ids[b]]=[ids[b],ids[a]]
  swapFrom=null
 }
 saveTable();render()
}
function cancelDrag(){
 drag?.copy?.remove()
 drag?.node.classList.remove('moving')
 drag?.over?.classList.remove('landing')
 drag=null
}
function setupDrag(){
 app.addEventListener('pointerdown',e=>{
  const node=e.target.closest('.tile')
  if(!node||!e.isPrimary||e.button!==0)return
  suppressTile=false
  drag={node,x:e.clientX,y:e.clientY,id:e.pointerId}
 })
 app.addEventListener('pointermove',e=>{
  if(!drag||drag.id!==e.pointerId)return
  const d=drag
  if(!d.copy){
   if(Math.hypot(d.x-e.clientX,d.y-e.clientY)<8)return
   d.node.setPointerCapture(e.pointerId)
   d.copy=d.node.cloneNode(true)
   d.copy.classList.add('floating')
   document.body.append(d.copy)
   d.node.classList.add('moving')
  }
  d.copy.style.left=e.clientX+'px';d.copy.style.top=e.clientY+'px'
  d.over?.classList.remove('landing')
  d.over=document.elementFromPoint(e.clientX,e.clientY)?.closest('.tile')
  if(d.over!==d.node)d.over?.classList.add('landing')
 })
 app.addEventListener('pointerup',e=>{
  if(!drag||drag.id!==e.pointerId)return
  const {copy,node,over}=drag
  cancelDrag()
  if(!copy)return
  suppressTile=true
  if(!over||over===node)return
  const ids=orders.get(me),from=ids.indexOf(+node.dataset.do.slice(1)),to=ids.indexOf(+over.dataset.do.slice(1))
  if(from<0||to<0)return
  ids.splice(to,0,ids.splice(from,1)[0])
  swapFrom=null
  saveTable();render()
 })
 app.addEventListener('pointercancel',cancelDrag)
}

// Store one active table per tab. Only the host saves authoritative state.
let watching=false,observers=[],audience=0,retries=0,resuming=false,restored=null
const sessionKey='xq-active-v4'
function forget(){try{sessionStorage.removeItem(sessionKey)}catch{}}
function saveTable(){
 if(local||!room||!roster.length)return
 const snap={room,name,mode,pack,key,host,watching:me<0,order:orders.get(me),at:Date.now()}
 if(host){snap.server=server;snap.seats=roster.map(({name,key})=>({name,key}))}
 try{sessionStorage.setItem(sessionKey,JSON.stringify(snap))}catch{}
}
function restoreTable(){
 let snap
 try{snap=JSON.parse(sessionStorage.getItem(sessionKey))}catch{}
 if(!snap||Date.now()-snap.at>3600000||!/^\d{4}$/.test(snap.room)||invite&&invite!==snap.room||
    performance.getEntriesByType('navigation')[0]?.type!=='reload')return home()
 room=invite=snap.room;name=snap.name;key=snap.key;mode=snap.mode;pack=snap.pack
 watching=snap.watching;restored=snap;resuming=true
 connect(snap.host)
}
