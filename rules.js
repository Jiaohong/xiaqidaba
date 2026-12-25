'use strict';
const modes=['快胡麻将','整手麻将','主题麻将','跑得快']
const packs={基础:'',南京:'一一一比比比吊吊糟帅帅烦呆逼蛮啊热搞个鸭',上海:'侬侬侬伐伐勿勿阿阿拉拉伊嗲灵脑子瓦特晓得',情话:'亲吻抱摸牵手婚嫁娶恋分前任渣绿宝贝甜醋疼',职场:'工作加班老板开会摸鱼牛马辞职工资累卷躺平',雪山:'雪雪滑滑板双单摔跤冷冰坡缆车山顶粉飞卡刃',发疯:'癫狂魔仙炸裂崩溃躺平摆烂爆笑滚啊啊吧呀啦',熟人:'妈妈妈爸爸比比吊吊逼逼操屁屎傻狗滚蛋靠爷'}
const base='我我我我你你你你他他他她人人人们的的的了了了是是是在在有有没没把被给让吗吗呢不不不不想想想很很又又也也都都真真太还好爱爱爱吃吃吃看看睡睡说说打打要要去去来来上上走笑哭找猫猫狗狗钱钱钱饭饭家家天天老老板班班今男女事月雪风海山梦花酒夜雨心火疯疯死鬼佛神病傻滚屁懒烂妈妈妈爸爸比比绝美美猛男女帅帅丑'
const punctuation='。。。。。。。。？？？？！！'
const running=s=>s.mode===3
function deal(mode,pack,names){
 const run=mode===3
 if(mode===2&&pack==='基础')pack=['情话','职场','雪山','发疯'][Math.floor(Math.random()*4)]
 const pool=[...base+packs[pack]+(run?'个个一一好大大小小子子会会回家人多多出开头心生水鱼飞车山上下':'')]
 if(!run)pool.push(...punctuation)
 for(let i=pool.length-1;i;i--){
  const j=Math.floor(Math.random()*(i+1));[pool[i],pool[j]]=[pool[j],pool[i]]
 }
 const deck=pool.map((c,id)=>({c,id}))
 return {mode,pack,deck,players:names.map(name=>({name,hand:deck.splice(0,mode===1||run?13:8)})),turn:0,words:[],passes:0,event:'开局了！',drawn:false,rev:0}
}
function advance(s,discard=null){
 s.turn=(s.turn+1)%s.players.length
 s.drawn=s.rejected=false
 s.discard=discard
 if(!s.deck.length&&(!running(s)||s.passes>=s.players.length)){
  const min=Math.min(...s.players.map(p=>p.hand.length))
  s.over=running(s)?'牌山已空 · '+s.players.filter(p=>p.hand.length===min).map(p=>p.name).join('、')+' 获胜':'牌山已空 · 流局'
 }
}
function resolveVote(s){
 const q=s.vote,p=s.players[s.turn],yes=Object.values(q.votes).filter(Boolean).length
 s.vote=null
 if(yes*2<=s.players.length-1){
  s.rejected=true
  s.event='「'+q.word+'」未通过，保留手牌'
  if(!running(s)&&s.mode!==1)advance(s,s.discard)
  return
 }
 p.hand=p.hand.filter(t=>!q.ids.includes(t.id))
 s.event=p.name+' 出了「'+q.word+'」'
 if(!running(s)){
  const pts=q.ids.length-1+'。？！'.indexOf(q.word.slice(-1))+1-p.hand.length+(s.mode===1&&yes===s.players.length-1?2:0)
  s.over=p.name+' 胡了 · '+pts+' 分'
 }else{
  if(q.target===-1)s.words.push(q.word)
  else s.words[q.target]=q.word
  s.passes=0
  if(!p.hand.length)s.over=p.name+' 跑了！'
  else advance(s)
 }
}
function act(s,i,a){
 if(!s||s.over||!a||a.rev!==s.rev||!s.players[i])return '牌局已更新'
 if(s.vote){
  if(i===s.turn||a.type!=='vote'||i in s.vote.votes)return '请等其他人投票'
  s.vote.votes[i]=a.yes===true
  if(Object.keys(s.vote.votes).length===s.players.length-1)resolveVote(s)
  return
 }
 if(i!==s.turn)return '还没轮到你'
 const p=s.players[i],run=running(s),full=s.mode===1
 const ids=a.ids||[]
 if(!Array.isArray(ids)||new Set(ids).size!==ids.length)return '选牌无效'
 const cards=ids.map(id=>p.hand.find(t=>t.id===id))
 if(cards.some(t=>!t))return '请重新选牌'
 const str=cards.map(t=>t.c).join('')
 if(a.type==='draw'||a.type==='eat'){
  if(s.drawn||s.after||!s.deck.length)return '不能再摸'
  const eat=a.type==='eat'
  if(eat&&(run||!s.discard||p.hand.filter(t=>t.lock).length>=3))return '不能再吃'
  p.hand.push(eat?{...s.discard,lock:true}:s.deck.pop())
  s.event=p.name+(eat?' 吃了「'+s.discard.c+'」':' 摸了一张')
  s.discard=null;s.drawn=true
 }else if(a.type==='pass'&&run&&(s.drawn||!s.deck.length)){
  s.event=p.name+' 过牌';s.passes++;advance(s)
 }else if(a.type==='drop'&&!run&&s.drawn){
  if(cards.length!==1||cards[0].lock)return '请选择一张未亮明的牌'
  p.hand.splice(p.hand.indexOf(cards[0]),1)
  s.event=p.name+' 打出「'+str+'」'
  if(full)advance(s,cards[0])
  else {s.discard=cards[0];s.after=true;s.drawn=false}
 }else if(a.type==='next'&&s.after){
  s.after=false;advance(s,s.discard)
 }else if(a.type==='play'&&!s.rejected){
  let word=str,target=-1
  if(run){
   target=a.target
   if(!Number.isInteger(target)||target< -1||target>=s.words.length)return '请重选桌上的词'
   if(!str||target===-1&&str.length<2)return '组词至少两字，搭牌至少一字'
   if(target>=0)word=a.front?str+s.words[target]:s.words[target]+str
  }else{
   if(full?!s.drawn:s.drawn)return full?'请先摸牌':'请先打出一张'
   if(full?str.length!==14:str.length<6||str.length>8)return full?'整手需选满 14 张':'需要 5–7 字和 1 张标点'
   if(!/^[^。？！]+[。？！]$/.test(str))return '最后选一张标点，句中不能有标点'
   if(p.hand.some(t=>t.lock&&!ids.includes(t.id)))return '必须使用全部明牌'
   s.after=false
  }
  s.vote={ids,word,target,note:String(a.note||'').slice(0,40),votes:{}}
 }else return '当前不能这样操作'
}
function view(s,i){
 return {...s,deck:s.deck.length,players:s.players.map((p,j)=>({name:p.name,count:p.hand.length,hand:j===i?p.hand:p.hand.filter(t=>t.lock)})),vote:s.vote&&{...s.vote,ids:[],votes:Object.keys(s.vote.votes).map(Number)}}
}
