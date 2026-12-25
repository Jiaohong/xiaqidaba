// Public brokers carry discovery and encrypted per-seat messages only.
// Each tab creates a fresh ephemeral key. The room number is an invitation,
// not authentication. Only play with trusted friends.
const brokers=['wss://broker.emqx.io:8084/mqtt','wss://broker.hivemq.com:8884/mqtt']
const encode64=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes)))
const decode64=str=>Uint8Array.from(atob(str),c=>c.charCodeAt(0))
async function relay(url,code,isHost,onReady,onLink){
 const algo={name:'ECDH',namedCurve:'P-256'}
 const pair=await crypto.subtle.generateKey(algo,true,['deriveKey'])
 const pub=encode64(await crypto.subtle.exportKey('raw',pair.publicKey))
 const self=crypto.randomUUID(),prefix='xqdb-jo/3/',inbox=prefix+self,table=prefix+'table/'+code
 const client=mqtt.connect(url,{protocolVersion:4,connectTimeout:7500,reconnectPeriod:3500,keepalive:20,resubscribe:false})
 const links=new Map()
 let joined=false,subscribed=false
 const publish=(topic,obj)=>{
  if(client.connected)client.publish(topic,JSON.stringify({from:self,...obj}),{qos:1,retain:false})
 }
 function discover(){if(!isHost&&subscribed&&!joined)publish(table,{pub})}
 client.on('error',()=>{})
 client.on('offline',()=>{subscribed=false})
 client.on('connect',()=>{
  client.subscribe(isHost?[inbox,table]:[inbox],{qos:1},(err,res)=>{
   if(err||!res?.length||res.some(r=>r.qos>2))return
   subscribed=true
   onReady()
   if(!isHost)discover()
  })
 })
 async function makeLink(id,remote){
  const key=await crypto.subtle.importKey('raw',decode64(remote),algo,false,[])
  const aes=await crypto.subtle.deriveKey({name:'ECDH',public:key},pair.privateKey,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
  const handlers={},topic=prefix+id
  let tx=0,rx=0,last=Date.now(),out=Promise.resolve(),incoming=Promise.resolve()
  const link={
   open:true,on(k,f){handlers[k]=f},
   close(){if(!link.open)return;link.open=false;links.delete(id);handlers.close?.()},
   send(message){
    out=out.then(async()=>{
     if(!link.open)return
     const iv=crypto.getRandomValues(new Uint8Array(12))
     const data=new TextEncoder().encode(JSON.stringify({seq:++tx,from:self,message}))
     const box=await crypto.subtle.encrypt({name:'AES-GCM',iv},aes,data)
     publish(topic,{iv:encode64(iv),box:encode64(box)})
    }).catch(()=>link.close())
   },
   read(m){
    incoming=incoming.then(async()=>{
     const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:decode64(m.iv)},aes,decode64(m.box))
     const {seq,from,message}=JSON.parse(new TextDecoder().decode(plain))
     if(!link.open||from!==id||seq<=rx)return
     rx=seq;last=Date.now()
     if(message===null){
      if(!isHost&&!joined){joined=true;onLink(link)}
     }else if(message.bye)link.close()
     else handlers.data?.(message)
    }).catch(()=>{})
   },
   tick(){
    if(Date.now()-last>40000)link.close()
    else link.send(null)
   }
  }
  return link
 }
 client.on('message',async(topic,buffer,packet)=>{
  if(packet.retain||buffer.length>32768)return
  try{
   const m=JSON.parse(buffer.toString()),id=m.from
   if(isHost&&topic===table&&typeof m.candidate==='string'){
    publish(table,{occupied:true})
    return
   }
   if(typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id)||id===self)return
   if(m.box&&topic===inbox){links.get(id)?.read(m);return}
   if(!m.pub||m.pub.length!==88||topic!==(isHost?table:inbox)||joined)return
   if(!links.has(id)){
    if(links.size>=16)return
    const link=await makeLink(id,m.pub)
    if(!links.has(id)){
     links.set(id,link)
     if(isHost)onLink(link)
    }
   }
   if(isHost){
    publish(prefix+id,{pub})
    links.get(id).send(null)
   }else links.get(id).send(null)
  }catch{}
 })
 const search=setInterval(discover,2500)
 const heartbeat=setInterval(()=>{for(const l of links.values())l.tick()},9000)
 return ()=>{clearInterval(search);clearInterval(heartbeat);client.end(true)}
}

// Listen before opening a table. Concurrent arrivals elect one candidate;
// an existing host always takes priority. No retained presence after leaving.
function findTable(code,done){
 const candidate=crypto.randomUUID(),topic='xqdb-jo/3/table/'+code
 const clients=[]
 let active=true,delay,repeat
 function finish(create){
  if(!active)return
  active=false
  clearTimeout(delay);clearTimeout(limit);clearInterval(repeat)
  clients.forEach(c=>c.end(true))
  done(create)
 }
 const limit=setTimeout(()=>finish(true),5200)
 function announce(c,reply=false){
  if(active&&c.connected)c.publish(topic,JSON.stringify({candidate,reply}),{qos:1})
 }
 for(const url of brokers){
  const c=mqtt.connect(url,{connectTimeout:4000,reconnectPeriod:0})
  clients.push(c)
  c.on('error',()=>{})
  c.on('connect',()=>c.subscribe(topic,{qos:1},(err,grants)=>{
   if(err||!active||grants?.[0]?.qos>2)return
   announce(c)
   if(!delay){
    delay=setTimeout(()=>finish(true),2300)
    repeat=setInterval(()=>clients.forEach(client=>announce(client)),650)
   }
  }))
  c.on('message',(_,buf,packet)=>{
   if(!active||packet.retain||buf.length>512)return
   try{
    const m=JSON.parse(buf.toString())
    if(m.occupied===true)return finish(false)
    if(typeof m.candidate!=='string'||m.candidate===candidate)return
    if(m.candidate<candidate)finish(false)
    else if(!m.reply)announce(c,true)
   }catch{}
  })
 }
}
