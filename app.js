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
 if(watching)return connect(false)
 findTable(room,connect)
}
function home(){
 app.innerHTML='<div class="hero"><img class="ink" alt="" src="tea.svg"><div class="logo">'+[...'瞎七搭八'].map(c=>'<i>'+c+'</i>').join('')+'</div><div class="tag">瞎七搭八，句句是胡。</div></div>'+
 '<section class="panel"><div class="row"><h2>好友牌桌</h2><small>2–4 人 · 先到当房主</small></div>'+
 '<label for="code">房间号</label><input id="code" type="text" placeholder="四位数字" autocomplete="off" inputmode="numeric" maxlength="4" value="'+invite+'">'+
 '<div class="row"><div style="flex:1"><label for="nick">你的昵称</label><input id="nick" placeholder="牌友" maxlength="8" value="'+esc(name)+'"></div><div style="flex:1"><label for="pack">房主选牌包</label><select id="pack">'+Object.keys(packs).map(k=>'<option value="'+k+'" '+(pack===k?'selected':'')+'>'+(k==='基础'&&mode===2?'随机主题':k)+'</option>').join('')+'</select></div></div>'+
 '<label>房主选玩法</label><div class="modes">'+modes.map((m,i)=>btn(m,'mode'+i,i===mode?'active':'')).join('')+'</div>'+
 btn('进入房间　→','enter','primary')+'<small class="explain">和朋友输入相同房号，自动开桌或加入</small><div class="sortbar">'+btn('只观战，不入座','watch','watch')+'</div></section>'+btn('同屏轮流玩　›','local','ghost')
}
function resetChoice(){selected=[];target=-1;front=true;note=''}
function broadcast(){
 const names=roster.map(p=>({name:p.name,online:p.online}))
 audience=observers.length
 const state=i=>({type:'state',chatVersion:1,i,audience,mode,pack,names,game:server?view(server,i):null})
 if(!local)roster.forEach((p,i)=>{if(i&&p.link?.open)p.link.send(state(i))})
 for(const p of observers)if(p.link.open)p.link.send(state(-1))
 receive(state(me))
}
function receive(m){
 // Keep the current voter's buttons mounted while other votes arrive.
 const liveBallot=!local&&screen?.vote&&m.game?.vote&&screen.rev===m.game.rev&&
  !m.game.vote.votes.includes(me)&&me!==screen.turn&&
  m.names.every(p=>p.online)&&roster.every(p=>p.online)&&app.querySelector('[data-do=yes]')
 chatAvailable=m.chatVersion===1
 audience=m.audience||0
 if(!host){mode=m.mode;pack=m.pack;roster=m.names;me=m.i}
 if(restored?.order)orders.set(me,restored.order)
 restored=null;resuming=false;retries=0
 if(!m.game)orders.clear()
 if(!screen||screen.rev!==m.game?.rev){resetChoice();endSort()}
 screen=m.game
 saveTable()
 if(liveBallot&&!pending)return
 pending=false
 render()
}
function send(a){
 if(me<0)return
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
    if(a?.type==='say')publishPhrase(player,a.phrase)
    else if(a?.type==='sync')broadcast()
    else if(roster.includes(player))handle(roster.indexOf(player),a)
   }
   return
  }
  if(a?.type!=='hello'||typeof a.key!=='string'||a.key.length!==36)return
  if(a.watch!==true)player=roster.slice(1).find(p=>p.key===a.key)
  if(!player&&(a.watch===true||server||roster.length>=4)){
   player=observers.find(p=>p.key===a.key)
   if(!player){
    if(observers.length>=8){c.send({type:'error',msg:'观战席已满',stop:true});return}
    player={key:a.key}
    observers.push(player)
   }
  }
  if(!player){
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
   if(observers.includes(player))observers.splice(observers.indexOf(player),1)
   else if(!server&&roster.includes(player))roster.splice(roster.indexOf(player),1)
   else player.online=false
   broadcast()
  }
 })
 c.on('error',()=>c.close())
}
let wait
let reconnectTimer
function reconnect(){
 clearTimeout(reconnectTimer)
 up=null;pending=false;resuming=true
 retries++
 app.innerHTML='<h2>正在重连 · '+room+'</h2><p>第 '+retries+' 次尝试 · 保留原座位</p>'+btn('返回大厅','back')
 reconnectTimer=setTimeout(()=>connect(host),Math.min(5000,1200*retries))
}
function connect(create){
 updateChat(false)
 host=create
 room=invite
 if(!/^\d{4}$/.test(room))return tip('请输入 4 位房间号')
 app.innerHTML='<h2>'+(resuming?'正在恢复牌桌 '+room:host?'正在创建房间…':'正在联系房主…')+'</h2><p>正在尝试直连和两条备用线路</p>'+btn('取消','back')
 const id='xqdb-jo-v4-'+room
 let ready=false,stopped=false,reachable=false
 const stops=[]
 function fail(msg,auto=false){
  if(stopped)return
  updateChat(false)
  stopped=true
  clearTimeout(wait)
  for(const stop of stops)stop()
  peer?.destroy()
  if(auto&&retries<6)return reconnect()
  app.innerHTML='<div class="panel"><h2>'+esc(msg)+'</h2><p>'+(host?'房间未创建，请重试或改用同屏。':'房号 '+room+' · 让房主刷新页面重新开房。若只是掉线，可用原标签页重连。')+'</p>'+btn('重试','retry','primary')+btn('返回大厅','back')+'</div>'
 }
 function startHost(){
  if(stopped||ready)return
  ready=true;clearTimeout(wait)
  if(restored?.host){
   server=restored.server
   roster=restored.seats.map((p,i)=>({...p,online:i===0}))
   if(!server)roster=roster.slice(0,1)
  }else roster=[{name,online:true}]
  broadcast()
 }
 function link(c){
  if(stopped)return
  if(host)return accept(c)
  if(up)return
  up=c
  c.on('data',m=>{
   if(stopped||up!==c)return
   if(m.type==='error'){pending=false;return m.stop?fail(m.msg):tip(m.msg)}
   if(m.type==='chat'&&ready)showPhrase(m)
   if(m.type==='state'){clearTimeout(wait);ready=true;watching=m.i<0;remember();receive(m)}
  })
  const lost=()=>{if(up===c)fail('与房主断开',ready||resuming)}
  c.on('close',lost);c.on('error',lost)
  c.send({type:'hello',key,name,watch:watching})
 }
 if(!host)try{key=sessionStorage.getItem('xq'+room)||key}catch{}
 wait=setTimeout(()=>fail(host?'无法连接开房服务':up?'房主未确认入座':reachable?'房间未响应':'联机服务不可达',resuming),resuming?9000:20000)
 for(const url of brokers){
  relay(url,room,host,()=>{reachable=true;if(host)startHost()},link)
   .then(stop=>{if(stopped)stop();else stops.push(stop)}).catch(()=>{})
 }
 if(typeof Peer==='undefined')return
 peer=new Peer(create?id:undefined,{debug:1})
 peer.on('error',e=>{
  if(!stopped&&host&&e.type==='unavailable-id'&&resuming)return fail('等待原房号释放',true)
  if(!stopped&&host&&e.type==='unavailable-id'&&!server&&roster.length<2&&!ready){
   stopped=true;clearTimeout(wait);stops.forEach(stop=>stop());peer.destroy()
   roster=[];connect(false)
  }
 })
 peer.on('disconnected',()=>{if(host&&!stopped)setTimeout(()=>{if(!stopped&&peer.disconnected&&!peer.destroyed)peer.reconnect()},2000)})
 peer.on('connection',c=>host&&!stopped?link(c):c.close())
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
 updateChat(!hidden)
 cancelDrag()
 const s=screen,owner=host||local
 if(!s){
  app.innerHTML='<section class="panel"><div class="row"><b>'+modes[mode]+' · '+(mode===2&&pack==='基础'?'随机主题':pack)+'</b>'+btn('离开','leave')+'</div>'+
   (local?'<h2>同屏轮流玩</h2><p>每次交接前自动盖住手牌。</p>':'<label>房间号 · '+(host?'发给朋友':'已入座')+'</label><div class="row"><span class="room">'+room+'</span>'+btn('复制邀请','copy')+'</div>')+
   '<hr><h3>已入座 '+roster.length+' / 4</h3><small>'+(me<0?'你在观战 · ':'')+'观战 '+audience+' 人</small>'+roster.map((p,i)=>'<p>'+(i+1)+'　'+esc(p.name)+(i===me?'（你）':'')+(!i?' · 房主':'')+'</p>').join('')+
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
 if(!local)html+='<small>'+(me<0?'你正在观战 · 仅显示公开牌 · ':'')+'观战 '+audience+' 人</small>'
 const paused=roster.some(p=>!p.online)
 if(paused)html+='<p>等掉线玩家用原标签页重连</p>'+(owner?btn('结束本局，回房间','abort'):'')
 html+='<div class="table"><small>'+esc(s.event)+'</small>'
 if(s.over){
  app.innerHTML=html+'<h2>'+esc(s.over)+'</h2>'+(owner?btn('回房间再玩','again','primary'):'等待房主')+'</div>';return
 }
 if(q){
  app.innerHTML=html+'<p>请看 '+esc(s.players[s.turn].name)+' 的'+(run?'词语':'句子')+'</p><div class="preview">'+esc(q.word)+'</div><p>'+esc(q.note)+'</p>'+
   (me<0||own||q.votes.includes(me)?'等待投票 '+q.votes.length+' / '+(roster.length-1):'<div class="ops">'+btn('不通过','no')+btn('通过','yes','primary')+'</div>')+'</div>';return
 }
 html+='<h3>'+(own?'轮到你了':'轮到 '+esc(s.players[s.turn].name))+'</h3>'
 if(run)html+='<div class="words">'+(s.words.map((w,i)=>btn(esc(w),'w'+i,i===target?'on':'',!own)).join('')||'<small>桌上还没有词</small>')+'</div>'
 else if(s.discard)html+='<p>弃牌　<b>'+s.discard.c+'</b></p>'
 html+='</div>'
 if(me<0){app.innerHTML=html;return}
 const hand=ordered(mine.hand)
 html+='<div class="sortbar">'+btn(sorting?'完成理牌':'理牌','sort','ghost')+'<small>'+(sorting?'点两张牌交换位置':'拖动手牌调整顺序')+'</small></div>'
 let str=selected.map(id=>hand.find(t=>t.id===id)?.c).join('')
 if(target>=0)str=front?str+s.words[target]:s.words[target]+str
 if(own)html+='<div class="preview">'+(esc(str)||(run?'点手牌组词，点桌上的词搭牌':s.drawn&&mode!==1?'选一张打出':'按顺序点牌造句'))+'</div>'
 html+='<div class="cards">'+hand.map(t=>{
  const j=selected.indexOf(t.id)
  return btn(t.c+(j>=0?'<b>'+(j+1)+'</b>':t.lock?'<b>明</b>':''),'t'+t.id,'tile '+(j>=0?'on ':'')+(t.lock?'lock ':'')+(t.id===swapFrom?'swap':''))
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
 if((cmd==='enter'||cmd==='watch')&&!/^\d{4}$/.test($('code').value.trim()))return tip('请输入 4 位房间号')
 if($('nick')){name=$('nick').value.trim();pack=$('pack').value;invite=$('code').value.trim()}
 if($('note'))note=$('note').value
 if(cmd.startsWith('mode')){mode=+cmd.slice(-1);return home()}
 if(cmd.startsWith('swap')&&host&&!server){mode=+cmd.slice(-1);return broadcast()}
 if(!name)name='牌友'+randomCode().slice(-2)
 switch(cmd){
  case 'retry':up=null;pending=false;retries=0;resetChoice();invite=room;return resuming?connect(host):enterRoom()
  case 'sort':sorting=!sorting;swapFrom=null;return render()
  case 'watch':watching=true;return enterRoom()
  case 'back':forget();location.hash='';return location.reload()
  case 'leave':if(confirm(host?'离开会解散整桌，确定吗？':'确定离开？')){forget();location.reload()}return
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
  if(suppressTile){suppressTile=false;return}
  const id=+cmd.slice(1)
  if(sorting)return swapTile(id)
  if(me!==screen.turn)return
  if(selected.includes(id))selected=selected.filter(n=>n!==id)
  else{if(screen.drawn&&mode!==1&&!running(screen))selected=[];selected.push(id)}
  return render()
 }
 send({type:cmd,rev:screen.rev,ids:selected,target,front,note})
}
// Chat never advances the turn or redraws the player's hand.
const phrases=[
 '我准备好了！','人齐就开吧！','等我一下哦','让我想想…',
 '快出牌呀！','这也能胡？','这句太绝了！','你可真会搭！',
 '瞎七搭八！','笑得我肚子疼','侬真有腔调！','厉害得一比！',
 '手下留情啊','这把我服了','再来一局！','先撤啦，拜拜！'
]
let chatAvailable=false,lastSent=-Infinity
const chatTimes=new WeakMap()
function validPhrase(n){return Number.isInteger(n)&&n>=0&&n<phrases.length}
function publishPhrase(player,phrase){
 if(!validPhrase(phrase)||!roster.includes(player)||!player.online)return
 const now=performance.now()
 if(now-(chatTimes.get(player)??-Infinity)<800)return
 chatTimes.set(player,now)
 const message={type:'chat',phrase,sender:player.name}
 showPhrase(message)
 for(const p of [...roster.slice(1),...observers]){
  if(p.link?.open)p.link.send(message)
 }
}
function showPhrase(m){
 if(!validPhrase(m.phrase)||typeof m.sender!=='string')return
 const line=m.sender.slice(0,8)+'：'+phrases[m.phrase]
 $('chatLine').textContent=line
 const item=document.createElement('div')
 item.textContent=line
 const log=$('chatLog')
 log.append(item)
 if(log.children.length>12)log.firstChild.remove()
 log.scrollTop=log.scrollHeight
 $('chatBar').animate?.([{backgroundColor:'#f1cb69',color:'#101b16'},{backgroundColor:'#002e28',color:'#fffef7'}],1100)
}
function updateChat(visible){
 $('chatBar').hidden=!visible||!chatAvailable
 if($('chatBar').hidden){$('chat').close();return}
 $('chatLabel').textContent=me<0?'聊天记录 ›':'快捷聊天 ›'
 $('chatHint').textContent=me<0?'观战时可以查看消息':'点一句，整桌都能看到'
 $('phrases').hidden=me<0
}
$('phrases').innerHTML=phrases.map((line,i)=>btn(line,i)).join('')
$('chatBar').onclick=()=>{
 updateChat(true);$("chat").showModal()
 $('chatLog').scrollTop=$('chatLog').scrollHeight
}
$('phrases').onclick=e=>{
 const choice=e.target.closest('button')
 if(!choice||me<0||hidden)return
 const phrase=Number(choice.dataset.do)
 if(performance.now()-lastSent<1000){$('chatHint').textContent='稍等一秒再发吧';return}
 if(!host&&!up?.open){$('chatHint').textContent='连接中断，请稍后重试';return}
 lastSent=performance.now()
 $('chat').close()
 if(host)publishPhrase(roster[me],phrase)
 else up.send({type:'say',phrase})
}
setupDrag()
restoreTable()
