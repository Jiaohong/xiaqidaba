'use strict';
const $=id=>document.getElementById(id),app=$('app')
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
const btn=(text,cmd,cls='',off=false)=>'<button data-do="'+cmd+'" class="'+cls+'" '+(off?'disabled':'')+'>'+text+'</button>'
let timer
function tip(msg){$('toast').textContent=msg;clearTimeout(timer);timer=setTimeout(()=>$('toast').textContent='',3200)}
$('help').onclick=()=>$('rules').showModal()
let mode=0,pack='基础',name='',room='',peer,up,server,screen,roster=[],local=false,host=false,me=0,hidden=false
let selected=[],target=-1,front=true,note='',pending=false
let key=crypto.randomUUID()
const randomCode=()=>String(100000+crypto.getRandomValues(new Uint32Array(1))[0]%900000)
let invite=/^#\d{4}$/.test(location.hash)?location.hash.slice(1):''
app.addEventListener('input',e=>{
 if(e.target.id==='code')e.target.value=e.target.value.normalize('NFKC').replace(/\D/g,'').slice(0,4)
})
app.addEventListener('keydown',e=>{
 if(e.key==='Enter'&&!e.isComposing&&$('code'))app.querySelector('[data-do=enter]').click()
})
function enterRoom(){
 room=invite
 if(!/^\d{4}$/.test(room))return tip('请输入四位数字房间号')
 app.innerHTML='<h2>寻找牌桌 · '+room+'</h2><p>已有牌桌就加入，空桌由你开局。</p>'+btn('取消','back')
 findTable(room,connect)
}
function home(){
 app.innerHTML='<div class="hero"><img class="ink" alt="" src="tea.svg"><div class="logo">'+[...'瞎七搭八'].map(c=>'<i>'+c+'</i>').join('')+'</div><div class="tag">瞎七搭八，句句是胡。</div></div>'+
 '<section class="panel"><div class="row"><h2>好友牌桌</h2><small>2–4 人 · 先到当房主</small></div>'+
 '<label for="code">房间号</label><input id="code" type="text" placeholder="四位数字" autocomplete="off" inputmode="numeric" maxlength="4" value="'+invite+'">'+
 '<div class="row"><div style="flex:1"><label for="nick">你的昵称</label><input id="nick" placeholder="牌友" maxlength="8" value="'+esc(name)+'"></div><div style="flex:1"><label for="pack">房主选牌包</label><select id="pack">'+Object.keys(packs).map(k=>'<option value="'+k+'" '+(pack===k?'selected':'')+'>'+(k==='基础'&&mode===2?'随机主题':k)+'</option>').join('')+'</select></div></div>'+
 '<label>房主选玩法</label><div class="modes">'+modes.map((m,i)=>btn(m,'mode'+i,i===mode?'active':'')).join('')+'</div>'+
 btn('进入房间　→','enter','primary')+'<small class="explain">和朋友输入相同房号，自动开桌或加入</small></section>'+btn('同屏轮流玩　›','local','ghost')
}
function resetChoice(){selected=[];target=-1;front=true;note=''}
function broadcast(){
 const names=roster.map(p=>({name:p.name,online:p.online}))
 const state=i=>({type:'state',i,mode,pack,names,game:server?view(server,i):null})
 if(!local)roster.forEach((p,i)=>{if(i&&p.link?.open)p.link.send(state(i))})
 receive(state(me))
}
function receive(m){
 // Keep the current voter's buttons mounted while other votes arrive.
 const liveBallot=!local&&screen?.vote&&m.game?.vote&&screen.rev===m.game.rev&&
  !m.game.vote.votes.includes(me)&&me!==screen.turn&&
  m.names.every(p=>p.online)&&roster.every(p=>p.online)&&app.querySelector('[data-do=yes]')
 if(!host){mode=m.mode;pack=m.pack;roster=m.names;me=m.i}
 if(!screen||screen.rev!==m.game?.rev)resetChoice()
 screen=m.game
 if(liveBallot&&!pending)return
 pending=false
 render()
}
function send(a){
 if(host)return handle(me,a)
 if(!up?.open)return tip('已断开，请重新加入')
 if(!pending){
  pending=true;up.send(a)
  setTimeout(()=>{
   if(pending&&up?.open&&screen?.rev===a.rev)up.send({type:'sync'})
  },4500)
 }
}
function handle(i,a){
 if(!a||typeof a!=='object'||!server)return
 const voting=!!server.vote
 const err=roster.some(p=>!p.online)?'等待朋友重连':act(server,i,a)
 if(err){
  if(i&&!local)roster[i].link?.send({type:'error',msg:err})
  else tip(err)
  return
 }
 if(!voting||!server.vote)server.rev++
 if(local&&!server.over){
  const next=server.vote?roster.findIndex((_,j)=>j!==server.turn&&!(j in server.vote.votes)):server.turn
  if(next!==me){me=next;hidden=true}
 }
 broadcast()
}
function remember(){try{sessionStorage.setItem('xq'+room,key)}catch{}}
function accept(c){
 let player
 c.on('data',a=>{
  if(player){
   if(player.link===c){
    if(a?.type==='sync')broadcast()
    else handle(roster.indexOf(player),a)
   }
   return
  }
  if(a?.type!=='hello'||typeof a.key!=='string'||a.key.length!==36)return
  player=roster.slice(1).find(p=>p.key===a.key)
  if(!player){
   if(server||roster.length>=4){c.send({type:'error',msg:server?'已经开局':'房间已满',stop:true});return}
   player={key:a.key,name:String(a.name||'牌友').slice(0,8)}
   roster.push(player)
  }
  const old=player.link
  player.link=c;player.online=true
  if(old&&old!==c)old.close()
  broadcast()
 })
 c.on('close',()=>{
  if(player&&player.link===c){
   if(!server&&roster.includes(player))roster.splice(roster.indexOf(player),1)
   else player.online=false
   broadcast()
  }
 })
 c.on('error',()=>c.close())
}
let wait
function connect(create){
 host=create
 room=invite
 if(!/^\d{4}$/.test(room))return tip('请输入 4 位房间号')
 app.innerHTML='<h2>'+(host?'正在创建房间…':'正在联系房主…')+'</h2><p>正在尝试直连和两条备用线路</p>'+btn('取消','back')
 const id='xqdb-jo-v3-'+room
 let ready=false,stopped=false,reachable=false
 const stops=[]
 function fail(msg){
  if(stopped)return
  stopped=true
  clearTimeout(wait)
  for(const stop of stops)stop()
  peer?.destroy()
  app.innerHTML='<div class="panel"><h2>'+esc(msg)+'</h2><p>'+(host?'房间未创建，请重试或改用同屏。':'房号 '+room+' · 让房主刷新页面重新开房。若只是掉线，可用原标签页重连。')+'</p>'+btn('重试','retry','primary')+btn('返回大厅','back')+'</div>'
 }
 function startHost(){
  if(stopped||ready)return
  ready=true;clearTimeout(wait);roster=[{name,online:true}];broadcast()
 }
 function link(c){
  if(stopped)return
  if(host)return accept(c)
  if(up)return
  up=c
  c.on('data',m=>{
   if(stopped||up!==c)return
   if(m.type==='error'){pending=false;return m.stop?fail(m.msg):tip(m.msg)}
   if(m.type==='state'){clearTimeout(wait);ready=true;remember();receive(m)}
  })
  const lost=()=>{if(up===c)fail('与房主断开')}
  c.on('close',lost);c.on('error',lost)
  c.send({type:'hello',key,name})
 }
 if(!host)try{key=sessionStorage.getItem('xq'+room)||key}catch{}
 wait=setTimeout(()=>fail(host?'无法连接开房服务':up?'房主未确认入座':reachable?'房间未响应':'联机服务不可达'),20000)
 for(const url of brokers){
  relay(url,room,host,()=>{reachable=true;if(host)startHost()},link)
   .then(stop=>{if(stopped)stop();else stops.push(stop)}).catch(()=>{})
 }
 if(typeof Peer==='undefined')return
 peer=new Peer(create?id:undefined,{debug:1})
 peer.on('error',e=>{
  if(!stopped&&host&&e.type==='unavailable-id'&&!server&&roster.length<2){
   stopped=true;clearTimeout(wait);stops.forEach(stop=>stop());peer.destroy()
   roster=[];connect(false)
  }
 })
 peer.on('disconnected',()=>{if(host&&!stopped)setTimeout(()=>{if(!stopped&&peer.disconnected&&!peer.destroyed)peer.reconnect()},2000)})
 peer.on('connection',c=>host?link(c):c.close())
 peer.on('open',()=>{
  reachable=true
  if(host)return startHost()
  if(stopped||up)return
  const c=peer.connect(id,{reliable:true})
  c.on('open',()=>link(c))
  c.on('error',()=>{})
 })
}
function render(){
 const s=screen,owner=host||local
 if(!s){
  app.innerHTML='<section class="panel"><div class="row"><b>'+modes[mode]+' · '+(mode===2&&pack==='基础'?'随机主题':pack)+'</b>'+btn('离开','leave')+'</div>'+
   (local?'<h2>同屏轮流玩</h2><p>每次交接前自动盖住手牌。</p>':'<label>房间号 · '+(host?'发给朋友':'已入座')+'</label><div class="row"><span class="room">'+room+'</span>'+btn('复制邀请','copy')+'</div>')+
   '<hr><h3>已入座 '+roster.length+' / 4</h3>'+roster.map((p,i)=>'<p>'+(i+1)+'　'+esc(p.name)+(i===me?'（你）':'')+(!i?' · 房主':'')+'</p>').join('')+
   (local?'<div class="row">'+btn('− 减人','minus','',roster.length<=2)+btn('＋ 加人','plus','',roster.length>=4)+'</div>':'')+
   (owner?'<label>切换模式</label><div class="modes">'+modes.map((m,i)=>btn(m,'swap'+i,mode===i?'active':'')).join('')+'</div>'+btn(roster.length<2?'等待朋友加入…':'开局','start','primary',roster.length<2):'<p>等房主开局…</p>')+'</section>'
  return
 }
 const mine=s.players[me],own=me===s.turn,run=running(s),q=s.vote
 if(hidden){
  app.innerHTML='<div class="panel"><small>手牌已盖住</small><h2>请交给 '+esc(mine.name)+'</h2>'+btn(q?'查看待审内容':'查看手牌','reveal','primary')+'</div>';return
 }
 let html='<div class="row"><b>'+modes[mode]+' · '+s.pack+'</b><small>'+(local?'同屏':'房号 '+room)+' · 余 '+s.deck+' 张</small>'+btn('退出','leave','ghost')+'</div>'+
 '<div class="seats">'+s.players.map((p,i)=>'<div class="'+(i===s.turn?'turn':'')+'">'+esc(p.name)+(i===me?' · 我':'')+'<small>'+(!roster[i].online?'掉线':p.count+' 张')+' '+(i===me?'':p.hand.map(t=>t.c).join(''))+'</small></div>').join('')+'</div>'
 const paused=roster.some(p=>!p.online)
 if(paused)html+='<p>等掉线玩家用原标签页重连</p>'+(owner?btn('结束本局，回房间','abort'):'')
 html+='<div class="table"><small>'+esc(s.event)+'</small>'
 if(s.over){
  app.innerHTML=html+'<h2>'+esc(s.over)+'</h2>'+(owner?btn('回房间再玩','again','primary'):'等待房主')+'</div>';return
 }
 if(q){
  app.innerHTML=html+'<p>请看 '+esc(s.players[s.turn].name)+' 的'+(run?'词语':'句子')+'</p><div class="preview">'+esc(q.word)+'</div><p>'+esc(q.note)+'</p>'+
   (own||q.votes.includes(me)?'等待投票 '+q.votes.length+' / '+(roster.length-1):'<div class="ops">'+btn('不通过','no')+btn('通过','yes','primary')+'</div>')+'</div>';return
 }
 html+='<h3>'+(own?'轮到你了':'轮到 '+esc(s.players[s.turn].name))+'</h3>'
 if(run)html+='<div class="words">'+(s.words.map((w,i)=>btn(esc(w),'w'+i,i===target?'on':'',!own)).join('')||'<small>桌上还没有词</small>')+'</div>'
 else if(s.discard)html+='<p>弃牌　<b>'+s.discard.c+'</b></p>'
 html+='</div>'
 const hand=mine.hand
 let str=selected.map(id=>hand.find(t=>t.id===id)?.c).join('')
 if(target>=0)str=front?str+s.words[target]:s.words[target]+str
 if(own)html+='<div class="preview">'+(esc(str)||(run?'点手牌组词，点桌上的词搭牌':s.drawn&&mode!==1?'选一张打出':'按顺序点牌造句'))+'</div>'
 html+='<div class="cards">'+hand.map(t=>{
  const j=selected.indexOf(t.id)
  return btn(t.c+(j>=0?'<b>'+(j+1)+'</b>':t.lock?'<b>明</b>':''),'t'+t.id,'tile '+(j>=0?'on ':'')+(t.lock?'lock':''),!own)
 }).join('')+'</div>'
 if(own){
  const play=!s.rejected&&(run||(mode===1?s.drawn:!s.drawn))
  if(target>=0)html+=btn(front?'加在词前 ⇄':'加在词后 ⇄','side')
  if(play&&selected.length)html+='<div class="ops"><input id="note" maxlength="40" placeholder="选填 · 解释谐音、断句或方言" value="'+esc(note)+'"></div>'
  html+='<div class="ops">'
  if(!s.drawn&&!s.after&&s.deck)html+=btn('摸一张','draw',selected.length?'':'primary')
  if(run){
   if(s.drawn||!s.deck)html+=btn('过牌','pass')
  }else{
   if(s.discard&&!s.after)html+=btn('吃 '+s.discard.c,'eat')
   if(s.drawn)html+=btn('打出','drop','primary',selected.length!==1)
   if(s.after)html+=btn('结束回合','next','primary')
  }
  if(selected.length||target>=0)html+=btn('清空','clear')
  if(play)html+=btn(run?(target>=0?'搭牌':'出词'):'胡牌','play',selected.length?'primary':'',!selected.length)
  html+='</div>'
 }
 app.innerHTML=html
}
function lobbyAgain(){
 server=null;me=0;hidden=false;roster=roster.filter(p=>p.online);broadcast()
}
app.onclick=async e=>{
 const cmd=e.target.closest('button')?.dataset.do
 if(!cmd)return
 if(cmd==='enter'&&!/^\d{4}$/.test($('code').value.trim()))return tip('请输入 4 位房间号')
 if($('nick')){name=$('nick').value.trim();pack=$('pack').value;invite=$('code').value.trim()}
 if($('note'))note=$('note').value
 if(cmd.startsWith('mode')){mode=+cmd.slice(-1);return home()}
 if(cmd.startsWith('swap')&&host&&!server){mode=+cmd.slice(-1);return broadcast()}
 if(!name)name='牌友'+randomCode().slice(-2)
 switch(cmd){
  case 'retry':up=null;pending=false;screen=null;resetChoice();invite=room;return enterRoom()
  case 'back':location.hash='';return location.reload()
  case 'leave':if(confirm(host?'离开会解散整桌，确定吗？':'确定离开？'))location.reload();return
  case 'enter':return enterRoom()
  case 'local':local=host=true;roster=[{name,online:true},{name:'牌友2',online:true}];return broadcast()
  case 'plus':roster.push({name:'牌友'+(roster.length+1),online:true});return broadcast()
  case 'minus':roster.pop();return broadcast()
  case 'copy':{
   const url=location.href.split('#')[0]+'#'+room
   try{await navigator.clipboard.writeText(url);tip('邀请链接已复制')}catch{prompt('复制邀请链接',url)}
   return
  }
  case 'start':server=deal(mode,pack,roster.map(p=>p.name));return broadcast()
  case 'abort':if(!confirm('结束当前对局并移除掉线座位？'))return
  case 'again':return lobbyAgain()
  case 'reveal':hidden=false;return render()
  case 'clear':resetChoice();return render()
  case 'side':front=!front;return render()
  case 'yes':case 'no':return send({type:'vote',yes:cmd==='yes',rev:screen.rev})
 }
 if(/^w\d+$/.test(cmd)){const i=+cmd.slice(1);target=i===target?-1:i;return render()}
 if(/^t\d+$/.test(cmd)){
  const id=+cmd.slice(1)
  if(selected.includes(id))selected=selected.filter(n=>n!==id)
  else{if(screen.drawn&&mode!==1&&!running(screen))selected=[];selected.push(id)}
  return render()
 }
 send({type:cmd,rev:screen.rev,ids:selected,target,front,note})
}
home()
