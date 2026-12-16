/* TaskFlow shared core: data layer, helpers, user views, motion. Used by user/ and admin/. */

const CH='ABCDEFGHJKLMNPQRSTUVWXYZ23456789',
 COLS=[['todo','To Do'],['in_progress','In Progress'],['done','Done']],
 PRI=[['low','Low'],['medium','Medium'],['high','High']],
 MQ=['Kanban boards','Invite codes','Due dates','Team Leads','Activity timeline','File sharing'],
 AI={task:'📝',status:'🔀',comment:'💬',workspace:'🏠',account:'👤',admin:'🛡'},
 notify=(u,text)=>{if(u&&u!==db.session)db.notifs.push({id:uid(),user_id:u,text,at:now(),read:false})},
 addDays=n=>{const d=new Date();d.setDate(d.getDate()+n);return d.toLocaleDateString('en-CA')};
const $=s=>document.querySelector(s),now=()=>new Date().toISOString(),today=()=>new Date().toLocaleDateString('en-CA'),
 uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,10),
 esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),
 fmt=d=>new Date(d+'T00:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric'});

/* ---------- data layer ---------- */
/* ---------- data layer: PHP + MySQL (/api/taskflow) ---------- */
const API='/api/taskflow?a=',TB=['users','workspaces','members','tasks','checklist','comments','activity','notifs'];
const X=(m,a,b)=>{const x=new XMLHttpRequest();let r;x.open(m,API+a,false);x.setRequestHeader('Content-Type','application/json');x.setRequestHeader('X-TaskFlow-Request','1');
 try{x.send(b?JSON.stringify(b):null);r=JSON.parse(x.responseText)}catch(e){throw Error('Cannot reach TaskFlow server. Check configuration.')}
 if(r.error)throw Error(r.error);return r};
const flat=d=>{const o={users:d.users.map(({password,...u})=>u),workspaces:d.workspaces,members:d.members,tasks:d.tasks.map(({checklist,comments,...t})=>t),
 checklist:d.tasks.flatMap(t=>(t.checklist||[]).map((c,i)=>({id:c.id,task_id:t.id,text:c.text,done:c.done?1:0,position:i}))),
 comments:d.tasks.flatMap(t=>(t.comments||[]).map(c=>({id:c.id,task_id:t.id,user_id:c.user_id,text:c.text,created_at:c.at}))),
 activity:d.activity,notifs:d.notifs.map(n=>({id:n.id,user_id:n.user_id,text:n.text,created_at:n.at,is_read:n.read?1:0}))};
 TB.forEach(k=>o[k]=o[k].slice().sort((x,y)=>x.id<y.id?-1:1));return JSON.parse(JSON.stringify(o))};
const diff=(a,b)=>{const c={};let any=0;TB.forEach(k=>{const m=new Map(a[k].map(r=>[r.id,JSON.stringify(r)])),ids=new Set(b[k].map(r=>r.id)),
 up=b[k].filter(r=>m.get(r.id)!==JSON.stringify(r)),del=[...m.keys()].filter(i=>!ids.has(i));if(up.length||del.length){c[k]={up,del};any=1}});return any&&c};
let db,prev,pend=0,q=Promise.resolve();
function load(){db=X('GET','load');prev=flat(db)}
try{load()}catch(e){db={users:[],workspaces:[],members:[],tasks:[],activity:[],notifs:[],session:null};prev=flat(db);setTimeout(()=>alert(e.message),300)}
/* Only changed rows are sent to MySQL, so teammates' edits are never overwritten wholesale. */
const save=()=>{const n=flat(db),c=diff(prev,n);prev=n;if(!c)return;pend++;
 q=q.then(()=>fetch(API+'save',{method:'POST',headers:{'Content-Type':'application/json','X-TaskFlow-Request':'1'},body:JSON.stringify(c)}).then(r=>r.json())).then(r=>{if(r.error)throw Error(r.error)})
  .catch(e=>{alert('Could not save: '+e.message);try{load();render()}catch(_){}}).then(()=>{pend--})};
let S={mode:'login',wsId:null,tab:'board',modal:null,admin:false,shut:{},filters:{q:'',priority:'all',assignee:'all'}};
function logActivity(type,message,taskId=null,ws=S.wsId){db.activity.unshift({id:uid(),workspace_id:ws,user_id:db.session,type,message,task_id:taskId,created_at:now()});db.activity=db.activity.slice(0,250);}

const api={
 me:()=>db.users.find(u=>u.id===db.session&&u.status!=='deactivated'),
 signUp(name,email,pw){X('POST','register',{name:name.trim(),email,password:pw});load()},
 signIn(email,pw){X('POST','login',{email,password:pw});load()},
 signOut(){X('POST','logout');load()},
 setSystemRole(id,role){const u=db.users.find(x=>x.id===id);if(!u||!['admin','member'].includes(role))return;if(u.system_role==='admin'&&role==='member'&&db.users.filter(x=>x.system_role==='admin').length<=1)throw Error('At least one System Admin must remain.');u.system_role=role;logActivity('admin','Changed '+u.full_name+' to '+(role==='admin'?'System Admin':'User'),null,null);save()},
 setStatus(id,st){const u=db.users.find(x=>x.id===id);if(!u)return;if(u.id===db.session)throw Error('You cannot deactivate your own account.');if(st==='deactivated'&&u.system_role==='admin'&&db.users.filter(x=>x.system_role==='admin'&&x.status!=='deactivated').length<=1)throw Error('At least one active System Admin must remain.');u.status=st;logActivity('admin',(st==='active'?'Reactivated ':'Deactivated ')+u.full_name+' account',null,null);save()},
 renameWs(id,name){const w=db.workspaces.find(x=>x.id===id);if(!w)return;logActivity('admin','Renamed workspace '+w.name+' to '+name,null,id);w.name=name;save()},
 delWs(id){const w=db.workspaces.find(x=>x.id===id);if(!w)return;db.workspaces=db.workspaces.filter(x=>x.id!==id);db.members=db.members.filter(m=>m.workspace_id!==id);db.tasks=db.tasks.filter(t=>t.workspace_id!==id);db.activity=db.activity.filter(x=>x.workspace_id!==id);logActivity('admin','Deleted workspace '+w.name,null,null);save()},
 editWorkspace(id,name,desc){const w=db.workspaces.find(x=>x.id===id);if(!w)return;if(!name.trim())throw Error('Workspace name is required.');w.name=name.trim();w.description=(desc||'').trim()||null;logActivity('workspace','Updated workspace details',null,id);save()},
 editComment(tid,cid,text){const c=db.tasks.find(x=>x.id===tid).comments.find(x=>x.id===cid);if(c&&c.user_id===db.session){c.text=text;save()}},
 delComment(tid,cid){const t=db.tasks.find(x=>x.id===tid),c=t.comments.find(x=>x.id===cid);if(c&&(c.user_id===db.session||isLead())){t.comments=t.comments.filter(x=>x.id!==cid);save()}},
 addItem(tid,text){const t=db.tasks.find(x=>x.id===tid);(t.checklist=t.checklist||[]).push({id:uid(),text,done:false});logActivity('task','Added checklist step to '+t.title,tid,t.workspace_id);save()},
 toggleItem(tid,iid){const t=db.tasks.find(x=>x.id===tid),i=t.checklist.find(x=>x.id===iid);i.done=!i.done;if(i.done)logActivity('task','Completed step "'+i.text+'" on '+t.title,tid,t.workspace_id);save()},
 delItem(tid,iid){const t=db.tasks.find(x=>x.id===tid);t.checklist=t.checklist.filter(x=>x.id!==iid);save()},
 addComment(tid,text){const t=db.tasks.find(x=>x.id===tid);(t.comments=t.comments||[]).push({id:uid(),user_id:db.session,text,at:now()});logActivity('comment','Commented on '+t.title,tid,t.workspace_id);[t.assigned_to,t.created_by].filter((v,i,a)=>a.indexOf(v)===i).forEach(u=>notify(u,nm(db.session)+' commented on "'+t.title+'"'));save()},
 deleteUser(id){const u=db.users.find(x=>x.id===id);if(!u) return;if(u.id===db.session)throw Error('You cannot delete your own account while signed in.');if(u.system_role==='admin'&&db.users.filter(x=>x.system_role==='admin').length<=1)throw Error('You cannot delete the last System Admin.');logActivity('admin','Deleted account '+u.full_name,null,null);db.users=db.users.filter(x=>x.id!==id);db.members=db.members.filter(m=>m.user_id!==id);db.tasks.forEach(t=>{if(t.assigned_to===id)t.assigned_to=null});save()},
 myWorkspaces:()=>db.members.filter(m=>m.user_id===db.session).map(m=>({...db.workspaces.find(w=>w.id===m.workspace_id),role:m.role,count:db.members.filter(x=>x.workspace_id===m.workspace_id).length})),
 ws:id=>db.members.some(m=>m.workspace_id===id&&m.user_id===db.session)?db.workspaces.find(w=>w.id===id):null,
 createWorkspace(name,desc){let code;
  do{code=Array.from({length:6},()=>CH[Math.random()*CH.length|0]).join('')}while(db.workspaces.some(w=>w.invite_code===code));
  const w={id:uid(),name:name.trim(),description:(desc||'').trim()||null,invite_code:code,created_by:db.session,created_at:now()};
  db.workspaces.push(w);db.members.push({id:uid(),workspace_id:w.id,user_id:db.session,role:'lead',joined_at:now()});S.wsId=w.id;logActivity('workspace','Created workspace '+w.name);save();return w.id},
 joinWorkspace(code){const r=X('POST','join',{code});load();return r.id},
 removeMember(id){const m=db.members.find(m=>m.id===id);
  if(!m||!isLead()||m.user_id===db.session)return;
  db.members=db.members.filter(x=>x.id!==id);
  db.tasks.forEach(t=>{if(t.workspace_id===m.workspace_id&&t.assigned_to===m.user_id)t.assigned_to=null});save()},
 saveTask(id,d){if(id){const t0=db.tasks.find(t=>t.id===id),was=t0.assigned_to;Object.assign(t0,d);logActivity('task','Updated task: '+d.title,id);if(d.assigned_to&&d.assigned_to!==was)notify(d.assigned_to,'You were assigned: '+d.title)}
  else {const task={id:uid(),workspace_id:S.wsId,created_by:db.session,created_at:now(),position:db.tasks.filter(t=>t.workspace_id===S.wsId).length,...d};db.tasks.push(task);logActivity('task','Created task: '+d.title,task.id);if(d.assigned_to)notify(d.assigned_to,'You were assigned: '+d.title)}save()},
 deleteTask(id){const t=db.tasks.find(x=>x.id===id);if(t)logActivity('task','Deleted task: '+t.title,id);db.tasks=db.tasks.filter(t=>t.id!==id);save()},
 moveTask(id,status){const t=db.tasks.find(t=>t.id===id);if(t&&t.status!==status){if(status==='done'&&(t.checklist||[]).some(i=>!i.done)&&!confirm('This task still has unchecked checklist steps. Mark it Done anyway?'))return;const old=COLS.find(x=>x[0]===t.status)?.[1]||t.status;t.status=status;logActivity('status','Moved '+t.title+' from '+old+' to '+(COLS.find(x=>x[0]===status)?.[1]||status),id);save()}}
};

/* ---------- helpers ---------- */
const members=()=>db.members.filter(m=>m.workspace_id===S.wsId),
 tasks=()=>db.tasks.filter(t=>t.workspace_id===S.wsId).sort((a,b)=>a.position-b.position),
 isLead=()=>members().some(m=>m.user_id===db.session&&m.role==='lead'),
 nm=id=>(db.users.find(u=>u.id===id)||{}).full_name||'Unknown',
 ini=id=>(nm(id)||'?').charAt(0).toUpperCase(),
 isOd=t=>t.due_date&&t.status!=='done'&&t.due_date<today(),
 err='<div class="err" hidden></div>',
 logo=c=>`<span class="logo ${c||''}"><i>▦</i> TaskFlow Web</span>`,
 field=(l,n,t,p,v,x)=>`<div><label>${l}</label><input class="inp" name="${n}" type="${t||'text'}" placeholder="${p||''}" value="${esc(v||'')}" ${x||''}></div>`,
 opts=(l,v)=>l.map(([k,n])=>`<option value="${k}" ${k===v?'selected':''}>${n}</option>`).join(''),
 modal=(title,body,w)=>`<div class="bg" data-a="bg"><div class="mod ${w?'w':''}"><div class="row"><h3>${title}</h3><span class="x" data-a="close">✕</span></div>${body}</div></div>`,
 drawer=(title,body)=>`<div class="bg dw" data-a="bg"><aside class="drawer"><div class="row"><h3>${title}</h3><span class="x" data-a="close">✕</span></div>${body}</aside></div>`;

/* ---------- views ---------- */
function vAuth(){const su=S.mode==='signup';
 return `<div class="auth"><div class="brand"><i class="orb" data-d="30" style="width:320px;height:320px;background:#3b82f6;top:-90px;right:-70px"></i><i class="orb" data-d="-50" style="width:240px;height:240px;background:#7c3aed;bottom:90px;left:-60px"></i><span class="hc" style="--i:0">${logo()}</span><div><h1>${'Project management built for student groups.'.split(' ').map((w,i)=>`<span class="hw hc" style="--i:${i+1}">${w}</span>`).join(' ')}</h1><p class="hc" style="--i:7">Create workspaces, invite your team with a code, and track tasks on a shared Kanban board.</p><ul class="hc" style="--i:8"><li>Team Leads and Members</li><li>Invite codes for instant onboarding</li><li>Kanban boards with priorities and due dates</li><li>Progress tracking for project leaders</li></ul></div></div>
 <div class="formside"><form data-f="auth" class="fbox"><div><h2>${su?'Create your account':'Welcome back'}</h2><p class="mu sm" style="margin-top:6px">${su?'Start managing your group projects today.':'Sign in to access your workspaces.'}</p></div>
 ${su?field('Full name','name','text','Alex Johnson','','required'):''}${field('Email','email','email','you@university.edu','','required')}${field('Password','pw','password','••••••••','','minlength="6" required')}${err}
 <button class="btn pri full hc" style="--i:4">${su?'Create account':'Sign in'}</button>
 <p class="c mu sm">${su?'Already have an account? ':"Don't have an account? "}<a href="#" data-a="mode">${su?'Sign in':'Sign up'}</a></p></form></div></div>`}

function vDash(){const u=api.me(),ws=api.myWorkspaces();
 return `<header class="hdr"><div class="hin">${logo()}<div class="row">${bell()}${u.system_role==='admin'?'<a class="btn sec" href="../admin/">⚙ System Admin</a>':''}<button class="btn" data-a="m" data-m="prof"><span class="av">${ini(u.id)}</span> ${esc(u.full_name)}</button><button class="btn" data-a="out">Sign out</button></div></div></header>
 <main class="wrap">${vMine()}<div class="row top"><div><h1>Your Workspaces</h1><p class="mu sm" style="margin-top:6px">Create a project room or join one with an invite code.</p></div><div class="row"><button class="btn sec" data-a="m" data-m="join">Join with code</button><button class="btn pri" data-a="m" data-m="cws">+ New workspace</button></div></div>
 ${ws.length?`<div class="grid3">${ws.map(w=>`<div class="card ws" data-a="open" data-id="${w.id}"><div class="row"><div class="ico">▦</div><span class="tag ${w.role==='lead'?'lead':''}">${w.role==='lead'?'Team Lead':'Member'}</span></div><h3>${esc(w.name)}</h3><p class="mu sm" style="min-height:36px">${esc(w.description||'No description')}</p><div class="row sm mu"><span>👥 ${w.count} ${w.count===1?'member':'members'}</span><b class="blue">Open →</b></div></div>`).join('')}</div>`
 :`<div class="card empty"><h3>No workspaces yet</h3><p class="mu sm">Create your first project workspace, or join one with an invite code.</p><button class="btn pri" data-a="m" data-m="cws">+ Create workspace</button></div>`}</main>`}

function card(t){const od=isOd(t),as=t.assignees|| (t.assigned_to?[t.assigned_to]:[]),lead=isLead(),assigned=as.includes(db.session);
 return `<div class="tc" draggable="true" data-a="edit" data-id="${t.id}" data-title="${esc(t.title.toLowerCase())}" data-priority="${t.priority}" data-assignee="${as.join(',')}"> <div class="row"><b>${esc(t.title)}</b>${lead?`<span class="x" data-a="deltask" data-id="${t.id}" title="Delete">✕</span>`:''}</div>
 ${t.description?`<p class="mu sm">${esc(t.description)}</p>`:''}${(t.checklist||[]).length||(t.comments||[]).length?`<div class="sm mu">${(t.checklist||[]).length?`☑ ${t.checklist.filter(i=>i.done).length}/${t.checklist.length} `:''}${(t.comments||[]).length?`💬 ${t.comments.length}`:''}</div>`:''}
 <div class="row"><span><span class="tag p-${t.priority}">⚑ ${t.priority}</span>${t.due_date?`<small class="${od?'red':'mu'}">${od?'<i class="pdot"></i>':''}📅 ${fmt(t.due_date)}</small>`:''}</span><small class="mu">${as.length?as.map(id=>esc(nm(id).split(' ')[0])).join(', '):'Unassigned'}</small></div>
 <div class="mv">${(lead||assigned)?COLS.filter(c=>c[0]!==t.status).map(c=>`<button class="btn sec" data-a="move" data-id="${t.id}" data-s="${c[0]}">→ ${c[1]}</button>`).join(''):''}</div></div>`}

function vBoard(T){return `<div class="board-tools card pad"><div class="filter-search"><input class="inp" id="taskSearch" placeholder="Search tasks by title..." value="${esc(S.filters.q)}"><select class="inp" id="priorityFilter"><option value="all">All priorities</option>${PRI.map(([v,l])=>`<option value="${v}" ${S.filters.priority===v?'selected':''}>${l} priority</option>`).join('')}</select><select class="inp" id="assigneeFilter"><option value="all">All members</option>${members().map(m=>`<option value="${m.user_id}" ${S.filters.assignee===m.user_id?'selected':''}>${esc(nm(m.user_id))}</option>`).join('')}</select><button class="btn sec" data-a="clearfilters">Clear</button></div><p class="mu sm" id="filterCount">Showing ${T.length} tasks</p></div><div class="cols">${COLS.map(([id,label])=>{const ts=T.filter(t=>t.status===id);
 return `<div class="col" data-s="${id}"><div class="row ch"><span><i class="dot ${id}"></i> <b>${label}</b> <span class="cnt">${ts.length}</span></span><span class="x" data-a="add" data-s="${id}" title="Add task">＋</span></div><div class="cl">${ts.map(card).join('')||'<p class="mu c sm" style="padding:28px 0">No tasks</p>'}</div></div>`}).join('')}</div>`}

function vOv(T,ms){const n=s=>T.filter(t=>t.status===s).length,done=n('done'),pct=T.length?Math.round(done/T.length*100):0,od=T.filter(isOd),
 hi=T.filter(t=>t.priority==='high'&&t.status!=='done').length;
 return `<div class="stack"><div class="card pad"><div class="row"><div><h3>Project Progress</h3><p class="mu sm">Overall completion across all tasks</p></div><div class="big">${pct}%</div></div><div class="bar"><i style="width:${pct}%"></i></div><p class="mu sm">${done} of ${T.length} tasks completed</p></div>
 <div class="stats">${[['To Do',n('todo'),'s'],['In Progress',n('in_progress'),'a'],['Completed',done,'g'],['High Priority',hi,'r']].map(([l,v,c])=>`<div class="stat ${c}"><b>${v}</b><span>${l}</span></div>`).join('')}</div>
 ${od.length?`<div class="card pad" style="border-color:#fecaca"><h3>Overdue Tasks (${od.length})</h3>${od.map(t=>`<div class="row od"><b class="sm">${esc(t.title)}</b><span class="red sm">Due ${fmt(t.due_date)}</span></div>`).join('')}</div>`:''}
 <div class="card pad"><h3>Member Workload</h3>${ms.map(m=>{const as=T.filter(t=>(t.assignees||[t.assigned_to]).includes(m.user_id)),d=as.filter(t=>t.status==='done').length,p=as.filter(t=>t.status==='in_progress').length;
 return `<div class="wl"><span class="av">${ini(m.user_id)}</span><div class="grow"><div class="row sm"><b>${esc(nm(m.user_id))}</b><span class="mu">${d}/${as.length} done</span></div><div class="bar s">${as.length?`<i class="g" style="width:${d/as.length*100}%"></i><i class="a" style="width:${p/as.length*100}%"></i>`:''}</div></div></div>`}).join('')}</div></div>`}

function vActivity(){const items=db.activity.filter(x=>x.workspace_id===S.wsId);return `<div class="card pad"><div class="row"><div><h3>Activity timeline</h3><p class="mu sm">Recent changes made in this workspace</p></div><span class="tag">${items.length} events</span></div>${items.length?items.slice(0,60).map(x=>`<div class="activity-item"><span class="av">${ini(x.user_id)}</span><div class="grow"><b class="sm">${esc(nm(x.user_id))}</b><p class="sm">${AI[x.type]||"•"} ${esc(x.message)}</p><small class="mu">${new Date(x.created_at).toLocaleString()}</small></div></div>`).join(''):'<p class="mu sm" style="padding:28px 0">No activity yet. Create or update a task to start the timeline.</p>'}</div>`}

function vWs(){const w=api.ws(S.wsId),ms=members(),T=tasks();
 return `<header class="hdr"><div class="hin"><div class="row"><button class="btn" data-a="back">←</button><div><b>${esc(w.name)}</b><div class="sm mu">${ms.length} ${ms.length===1?'member':'members'} · Code: <b class="mono">${w.invite_code}</b></div></div></div>
 <div class="row"><span class="tabs"><i class="pill"></i><button class="${S.tab==='board'?'on':''}" data-a="tab" data-t="board">Board</button><button class="${S.tab==='overview'?'on':''}" data-a="tab" data-t="overview">Overview</button><button class="${S.tab==='activity'?'on':''}" data-a="tab" data-t="activity">Activity</button><button class="${S.tab==='reports'?'on':''}" data-a="tab" data-t="reports">Reports</button></span>${isLead()?'<button class="btn sec" data-a="m" data-m="wsedit">⚙ Settings</button>':''}<button class="btn sec" data-a="m" data-m="members">Members</button>${bell()}</div></div></header>
 <main class="wrap"><p><a class="btn sec" href="advanced.html?workspace=${encodeURIComponent(S.wsId)}">Project tools · Gantt, calendar, analytics & subtasks</a></p>${S.tab==='board'?vBoard(T):S.tab==='reports'?vRep(T,ms):S.tab==='activity'?vActivity():vOv(T,ms)}</main>`}

function vModal(){const m=S.modal,foot=(b)=>`${err}<div class="foot"><button type="button" class="btn sec" data-a="close">Cancel</button><button class="btn pri">${b}</button></div>`;
 if(m.type==='notif'){const ns=db.notifs.filter(n=>n.user_id===db.session).slice().reverse().slice(0,30),al=alerts();
  return drawer('Notifications',`${al.map(t=>`<div class="nt-i warn"><b class="sm">${isOd(t)?'Overdue':'Due soon'}</b><p class="sm">${esc(t.title)} · ${fmt(t.due_date)}</p></div>`).join('')}${ns.map(n=>`<div class="nt-i ${n.read?'':'new'}"><p class="sm">${esc(n.text)}</p><small class="mu">${new Date(n.at).toLocaleString()}</small></div>`).join('')||(al.length?'':'<p class="mu sm">All caught up.</p>')}`)}
 if(m.type==='wsedit'){const w=api.ws(S.wsId);return modal('Workspace settings',`<form data-f="wsedit" class="stack"><div><label>Workspace name</label><input class="inp" name="name" value="${esc(w.name)}" required autofocus></div><div><label>Description</label><textarea class="inp" name="description" rows="3">${esc(w.description||'')}</textarea></div>${err}<div class="foot"><button type="button" class="btn dan" data-a="delmyws" style="margin-right:auto">Delete workspace</button><button type="button" class="btn sec" data-a="close">Cancel</button><button class="btn pri">Save changes</button></div></form>`)}
 if(m.type==='cws')return modal('Create a new workspace',`<form data-f="cws" class="stack">${field('Workspace name','name','text','CS 101 Final Project','','required autofocus')}<div><label>Description (optional)</label><textarea class="inp" name="description" rows="3" placeholder="A short description of your project"></textarea></div>${foot('Create workspace')}</form>`);
 if(m.type==='join')return modal('Join a workspace',`<form data-f="join" class="stack"><div><label>Invite code</label><input class="inp" name="code" maxlength="6" placeholder="ABC123" autofocus required style="text-align:center;font-size:18px;font-weight:700;letter-spacing:.3em;text-transform:uppercase"></div>${foot('Join workspace')}</form>`);
 if(m.type==='prof'){const u=api.me();return modal('Your profile',`<form data-f="prof" class="stack"><p class="mu sm">${esc(u.email)}</p>${field('Full name','name','text','Your name',u.full_name,'required autofocus')}${foot('Save changes')}</form>`)}
 if(m.type==='members'){const w=api.ws(S.wsId),lead=isLead();
  return drawer('Members',`<div class="code"><small class="mu">Invite code</small><div class="row"><code>${w.invite_code}</code><button class="btn sec" data-a="copy" data-c="${w.invite_code}">Copy</button></div><small class="mu">Share this code with your team so they can join this workspace.</small></div>
  ${members().map((x,i)=>`<div class="row mem" style="--i:${i}"><span class="row"><span class="av">${ini(x.user_id)}</span><span><b class="sm">${esc(nm(x.user_id))}</b>${x.role==='lead'?' 👑':''}<br><small class="mu">${x.role==='lead'?'Team Lead':'Group Member'}${x.user_id===db.session?' (You)':''}</small></span></span>${lead&&x.user_id!==db.session?`<span class="x" data-a="rm" data-id="${x.id}" title="Remove">✕</span>`:''}</div>`).join('')}`)}
 const t=m.task||{},ms=members();
 return modal(t.id?'Edit task':'New task',`<form data-f="task" class="stack">${field('Title','title','text','Task title',t.title,'required autofocus')}
 <div><label>Description (optional)</label><textarea class="inp" name="description" rows="3" placeholder="Add more detail...">${esc(t.description||'')}</textarea></div>
 <div class="g2"><div><label>Status</label><select class="inp" name="status">${opts(COLS,t.status||m.status||'todo')}</select></div><div><label>Priority</label><select class="inp" name="priority">${opts(PRI,t.priority||'medium')}</select></div></div>
 <div class="g2"><div><label>Assign people</label><div class="assignee-picker" role="group" aria-label="Assign task to workspace members">${ms.length?ms.map(x=>`<label class="assignee-option"><input type="checkbox" name="assignees[]" value="${x.user_id}" ${(t.assignees|| (t.assigned_to?[t.assigned_to]:[])).includes(x.user_id)?'checked':''}><span>${esc(nm(x.user_id))}${x.role==='lead'?' <span class="mu">(Lead)</span>':''}</span></label>`).join(''):'<p class="mu sm">No workspace members available.</p>'}</div><small class="mu" id="assigneeHelp">Select one or more members to assign this task.</small></div>
 <div><label>Due date</label><input type="date" class="inp" name="due_date" value="${t.due_date||''}"></div></div>${err}
 <div class="row">${t.id?`<button type="button" class="btn dan" data-a="deltask" data-id="${t.id}">Delete</button>`:'<span></span>'}<span class="row"><button type="button" class="btn sec" data-a="close">Cancel</button><button class="btn pri">${t.id?'Save changes':'Create task'}</button></span></div></form>${t.id?`<div id="tk-extra">${vExtra(t)}</div>`:'<p class="mu sm" style="margin-top:14px">Save the task to add a checklist and comments.</p>'}`,1)}

const alerts=()=>db.tasks.filter(t=>(t.assignees||[t.assigned_to]).includes(db.session)&&t.due_date&&t.status!=='done'&&t.due_date<=addDays(1)&&api.ws(t.workspace_id)),
 unread=()=>db.notifs.filter(n=>n.user_id===db.session&&!n.read).length+alerts().length,
 bell=()=>`<button class="btn bell" data-a="m" data-m="notif" title="Notifications">🔔${unread()?`<b class="badge">${unread()}</b>`:''}</button>`;
function vMine(){const mine=db.tasks.filter(t=>(t.assignees||[t.assigned_to]).includes(db.session)&&api.ws(t.workspace_id)),n=s=>mine.filter(t=>t.status===s).length,pct=mine.length?Math.round(n('done')/mine.length*100):0,od=mine.filter(isOd),
 soon=mine.filter(t=>t.due_date&&t.status!=='done'&&!isOd(t)&&t.due_date<=addDays(7)).sort((a,b)=>a.due_date.localeCompare(b.due_date)),rec=db.activity.filter(x=>api.ws(x.workspace_id)).slice(0,5),
 wn=id=>esc(db.workspaces.find(w=>w.id===id)?.name||''),
 row=t=>`<div class="row sm mine" data-a="gotask" data-id="${t.id}"><span>${esc(t.title)} <span class="tag p-${t.priority}">${t.priority}</span></span><span class="${isOd(t)?'red':'mu'}">${wn(t.workspace_id)} · ${fmt(t.due_date)}</span></div>`,
 list=(h,a,e)=>`<div><b class="sm">${h} (${a.length})</b>${a.slice(0,5).map(row).join('')||`<p class="mu sm" style="padding:8px 0">${e}</p>`}</div>`;
 return `<div class="card pad acc-c" style="margin-bottom:18px"><h2>My Tasks</h2><p class="mu sm">Everything assigned to you across your workspaces.</p><div class="stats" style="margin-top:12px"><div class="stat s"><b>${n('todo')}</b><span>To Do</span></div><div class="stat a"><b>${n('in_progress')}</b><span>In Progress</span></div><div class="stat g"><b>${n('done')}</b><span>Completed</span></div><div class="stat r"><b>${od.length}</b><span>Overdue</span></div></div><div class="bar"><i style="width:${pct}%"></i></div><p class="mu sm">${pct}% of your tasks completed</p><div class="g2" style="margin-top:14px">${list('Overdue',od,'Nothing overdue.')}${list('Due this week',soon,'No upcoming deadlines.')}</div><div style="margin-top:14px"><b class="sm">Recent activity</b>${rec.map(x=>`<div class="row sm" style="padding:6px 0"><span>${AI[x.type]||'•'} ${esc(x.message)}</span><span class="mu">${wn(x.workspace_id)}</span></div>`).join('')||'<p class="mu sm">No activity yet.</p>'}</div></div>`}
function vExtra(t){const cl=t.checklist||[],cm=t.comments||[],files=(db.attachments||[]).filter(f=>f.task_id===t.id),d=cl.filter(i=>i.done).length,fmtSize=n=>n<1024? n+' B':n<1048576?(n/1024).toFixed(1)+' KB':(n/1048576).toFixed(1)+' MB';
 const fileKind=f=>{const m=(f.mime_type||'').toLowerCase(),e=(f.original_name||'').split('.').pop().toLowerCase();if(m.startsWith('image/')||['png','jpg','jpeg','gif','webp'].includes(e))return 'image';if(m.startsWith('video/')||['mp4','webm','mov'].includes(e))return 'video';if(e==='pdf'||m==='application/pdf')return 'pdf';if(['doc','docx'].includes(e))return 'word';if(['xls','xlsx','csv'].includes(e))return 'sheet';if(['ppt','pptx'].includes(e))return 'slides';if(e==='zip')return 'archive';if(['txt'].includes(e))return 'text';return 'file'};
 const fileIcon=k=>({pdf:'📕',word:'📘',sheet:'📗',slides:'📙',archive:'🗜️',text:'📝',file:'📄'}[k]||'📄');
 const fileCards=files.map(f=>{const k=fileKind(f),url='/api/taskflow?a=preview&id='+encodeURIComponent(f.id),thumb=k==='image'?`<a class="file-thumb" href="${url}" target="_blank" rel="noopener"><img src="${url}" alt="Preview of ${esc(f.original_name)}" loading="lazy"></a>`:k==='video'?`<a class="file-thumb video-thumb" href="${url}" target="_blank" rel="noopener"><video src="${url}" muted playsinline preload="metadata" aria-label="Video preview: ${esc(f.original_name)}"></video><span class="play-mark">▶</span></a>`:`<span class="file-type-icon" aria-hidden="true">${fileIcon(k)}</span>`;return `<div class="file-card">${thumb}<div class="file-meta grow"><b class="sm file-name" title="${esc(f.original_name)}">${esc(f.original_name)}</b><small class="mu">${k.toUpperCase()} · ${fmtSize(+f.file_size)}</small></div><div class="row file-actions"><a class="btn sec sm" href="/api/taskflow?a=download&id=${encodeURIComponent(f.id)}">Download</a>${(f.user_id===db.session||isLead())&&!S.admin?`<button type="button" class="btn dan sm" data-a="filedel" data-id="${f.id}" data-t="${t.id}">Delete</button>`:''}</div></div>`}).join('');
 return `<div class="xsec"><div class="row"><h3>Attachments (${files.length})</h3><span class="mu sm">Max 10 MB each</span></div><div class="file-grid">${fileCards||'<p class="mu sm">No files attached yet.</p>'}</div>${!S.admin?`<div class="file-upload"><label class="sm" for="taskFile">Upload a file</label><input class="inp" id="taskFile" type="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.png,.jpg,.jpeg,.gif,.webp,.zip,.mp4,.webm,.mov"><small class="mu">Documents, PDFs, spreadsheets, presentations, images, videos or ZIP files.</small><p id="fileStatus" class="sm mu"></p></div>`:''}</div><div class="xsec"><div class="row"><h3>Checklist</h3><span class="mu sm">${d}/${cl.length}</span></div><div class="bar s"><i style="width:${cl.length?d/cl.length*100:0}%"></i></div>${cl.map(i=>`<div class="row ck ${i.done?'dn':''}"><label class="grow"><input type="checkbox" data-a="ck" data-t="${t.id}" data-id="${i.id}" ${i.done?'checked':''}> ${esc(i.text)}</label><span class="x" data-a="ckdel" data-t="${t.id}" data-id="${i.id}">✕</span></div>`).join('')}<div class="row"><input class="inp" id="ckNew" placeholder="Add a step..."><button type="button" class="btn sec" data-a="ckadd" data-t="${t.id}">Add</button></div></div>
 <div class="xsec"><h3>Comments (${cm.length})</h3>${cm.map(c=>`<div class="cm"><span class="av">${ini(c.user_id)}</span><div class="grow"><b class="sm">${esc(nm(c.user_id))}</b> <small class="mu">${new Date(c.at).toLocaleString()}</small>${cmEdit===c.id?`<div class="row"><input class="inp" id="cmEditIn" value="${esc(c.text)}"><button type="button" class="btn pri" data-a="cmsave" data-t="${t.id}" data-id="${c.id}">Save</button><button type="button" class="btn sec" data-a="cmcancel" data-t="${t.id}">Cancel</button></div>`:`<p class="sm">${esc(c.text)}</p>${c.user_id===db.session||isLead()?`<small class="mu">${c.user_id===db.session?`<a href="#" data-a="cmedit" data-t="${t.id}" data-id="${c.id}">Edit</a> · `:''}<a href="#" data-a="cmdel" data-t="${t.id}" data-id="${c.id}">Delete</a></small>`:''}`}</div></div>`).join('')||'<p class="mu sm">No comments yet.</p>'}<div class="row"><input class="inp" id="cmNew" placeholder="Write a comment..."><button type="button" class="btn pri" data-a="cmadd" data-t="${t.id}">Send</button></div></div>`}
const xr=(tid,f)=>{$('#tk-extra').innerHTML=vExtra(db.tasks.find(t=>t.id===tid));if(f)$(f).focus()};
let cmEdit=null;
const stl=s=>COLS.find(c=>c[0]===s)?.[1]||s;
function vRep(T,ms){const w=api.ws(S.wsId),n=s=>T.filter(t=>t.status===s).length,pct=T.length?Math.round(n('done')/T.length*100):0,od=T.filter(isOd).length,
 rows=a=>a.map(([l,v])=>`<tr><td>${l}</td><td><b>${v}</b></td></tr>`).join('');
 return `<div class="stack"><div class="row top"><div><h2>Project Report</h2><p class="mu sm">${esc(w.name)} · generated ${new Date().toLocaleDateString()}</p></div><div class="row no-print"><button class="btn sec" data-a="csv">⬇ Export CSV</button><button class="btn pri" data-a="print">🖨 Print report</button></div></div>
 <div class="stats">${[['Total tasks',T.length,'s'],['Completed',pct+'%','g'],['In progress',n('in_progress'),'a'],['Overdue',od,'r']].map(([l,v,c])=>`<div class="stat ${c}"><b>${v}</b><span>${l}</span></div>`).join('')}</div>
 <div class="g2"><div class="card pad"><h3>Tasks by status</h3><table class="tbl"><tbody>${rows(COLS.map(c=>[c[1],n(c[0])]))}</tbody></table></div><div class="card pad"><h3>Tasks by priority</h3><table class="tbl"><tbody>${rows(PRI.map(([k,l])=>[l,T.filter(t=>t.priority===k).length]))}</tbody></table></div></div>
 <div class="card pad"><h3>Member performance</h3><div style="overflow-x:auto"><table class="tbl"><thead><tr><th>Member</th><th>Role</th><th>Assigned</th><th>In progress</th><th>Done</th><th>Overdue</th><th>Completion</th></tr></thead><tbody>${ms.map(m=>{const as=T.filter(t=>(t.assignees||[t.assigned_to]).includes(m.user_id)),d=as.filter(t=>t.status==='done').length;return `<tr><td>${esc(nm(m.user_id))}</td><td>${m.role==='lead'?'Team Lead':'Member'}</td><td>${as.length}</td><td>${as.filter(t=>t.status==='in_progress').length}</td><td>${d}</td><td>${as.filter(isOd).length}</td><td>${as.length?Math.round(d/as.length*100):0}%</td></tr>`}).join('')}</tbody></table></div></div>
 <div class="card pad"><h3>All tasks</h3><div style="overflow-x:auto"><table class="tbl"><thead><tr><th>Task</th><th>Status</th><th>Priority</th><th>Assigned to</th><th>Due</th></tr></thead><tbody>${T.map(t=>`<tr><td>${esc(t.title)}</td><td>${stl(t.status)}</td><td>${t.priority}</td><td>${(t.assignees||[t.assigned_to]).filter(Boolean).map(id=>esc(nm(id))).join(', ')||'Unassigned'}</td><td>${t.due_date?fmt(t.due_date):'-'}</td></tr>`).join('')||'<tr><td colspan="5" class="mu">No tasks yet.</td></tr>'}</tbody></table></div></div></div>`}
let lastTop=null,lastKey=null,lastModal=null,loadT=null,pill=null;
const RM=matchMedia('(prefers-reduced-motion:reduce)').matches,
 topKey=()=>!api.me()?'auth':S.admin&&api.me().system_role==='admin'?'admin':S.wsId&&api.ws(S.wsId)?'ws'+S.wsId:'dash',
 vSkel=t=>`<header class="hdr"><div class="hin"><div class="sk" style="width:150px;height:32px"></div><div class="sk" style="width:200px;height:34px"></div></div></header><main class="wrap"><div class="sk" style="height:34px;width:260px;margin-bottom:24px"></div>${t.startsWith('ws')?'<div class="cols">'+'<div class="sk" style="height:320px"></div>'.repeat(3)+'</div>':'<div class="skg">'+'<div class="sk" style="height:150px"></div>'.repeat(t==='admin'?4:3)+'</div>'}</main>`,
 snapshot=()=>{const r={};document.querySelectorAll('.tc:not([hidden])').forEach(c=>r[c.dataset.id]=c.getBoundingClientRect());return r},
 flip=snap=>{if(RM||!snap)return;document.querySelectorAll('.tc:not([hidden])').forEach(c=>{const o=snap[c.dataset.id];if(o){const n=c.getBoundingClientRect(),dx=o.left-n.left,dy=o.top-n.top;if(Math.abs(dx)+Math.abs(dy)>1)c.animate([{transform:`translate(${dx}px,${dy}px)`},{transform:'none'}],{duration:450,easing:'cubic-bezier(.2,.8,.2,1)'})}else c.animate([{opacity:0,transform:'scale(.9)'},{opacity:1,transform:'none'}],{duration:350,easing:'ease-out'})})};
function syncModal(){const m=$('#modal'),k=S.modal?JSON.stringify([S.modal.type,S.modal.task&&S.modal.task.id,S.modal.status]):null;
 if(!S.modal){const o=m.firstElementChild;if(o&&!RM){o.classList.add('out');setTimeout(()=>{if(!S.modal)m.innerHTML=''},220)}else m.innerHTML=''}
 else{m.innerHTML=vModal();if(k===lastModal)m.firstElementChild.classList.add('still')}
 lastModal=k}
function render(){
 const top=topKey();if(loadT)return;
 if(top!==lastTop){const first=lastTop===null;lastTop=top;scrollTo(0,0);
  if(top!=='auth'&&!RM){$('#app').innerHTML=vSkel(top);lastKey=null;syncModal();loadT=setTimeout(()=>{loadT=null;safePaint()},first?700:400);return}}
 safePaint()}
function safePaint(){try{paint()}catch(e){console.error('TaskFlow render error:',e);const app=$('#app');if(app)app.innerHTML=`<main class="wrap"><div class="card pad" style="margin-top:48px"><h2>TaskFlow could not finish loading</h2><p class="mu">${esc(e&&e.message||'An unexpected error occurred.')}</p><p class="mu sm">Check that the latest project files are installed and that the database connection is working.</p><button class="btn pri" onclick="location.reload()">Reload TaskFlow</button></div></main>`}}
function paint(){
 const top=topKey(),key=top+(top.startsWith('ws')?S.tab:''),enter=key!==lastKey,snap=!enter&&S.tab==='board'&&S.wsId?snapshot():null,old=pill;lastKey=key;
 if(!api.me()){$('#app').innerHTML=vAuth();$('#modal').innerHTML='';lastModal=null}
 else if(S.admin && api.me().system_role==='admin'){S.wsId=null;$('#app').innerHTML=vAdmin();$('#modal').innerHTML='';lastModal=null}
 else{S.admin=false;$('#app').innerHTML=S.wsId&&api.ws(S.wsId)?vWs():(S.wsId=null,vDash());syncModal()}
 $('#app').classList.toggle('enter',enter);
 const f=$('#modal [autofocus]')||$('#app [autofocus]');if(f)f.focus();applyTaskFilters(false);
 document.querySelectorAll('#app .acc-c').forEach(c=>{const t=c.querySelector('h2,h3');let h=t;while(h.parentElement!==c)h=h.parentElement;
  const rest=[...c.children].slice([...c.children].indexOf(h)+1),b=document.createElement('div');b.className='acc-b';b.innerHTML='<div class="acc-i"></div>';rest.forEach(r=>b.firstChild.appendChild(r));c.appendChild(b);
  h.classList.add('acc-h');h.dataset.a='acc';h.dataset.k=t.textContent;c.classList.toggle('shut',!!S.shut[t.textContent])});
 const rv=[...document.querySelectorAll('#app .card,#app .stat,#app .col,#app .tc,#app .activity-item,#app .top,#app .wl')];
 rv.forEach(e=>e.classList.add('rv'));
 if(!enter||RM)rv.forEach(e=>e.classList.add('in','nt'));
 else{const io=new IntersectionObserver(es=>{es.filter(x=>x.isIntersecting).forEach((x,i)=>{x.target.style.setProperty('--d',Math.min(i,12)*60+'ms');x.target.classList.add('in');io.unobserve(x.target)})},{threshold:.05});rv.forEach(e=>e.hidden?e.classList.add('in','nt'):io.observe(e))}
 flip(snap);
 const tb=$('.tabs'),on=tb&&tb.querySelector('.on'),p=tb&&tb.querySelector('.pill');
 if(p&&on){const go=()=>{p.style.width=on.offsetWidth+'px';p.style.transform=`translateX(${on.offsetLeft}px)`};
  if(old&&!RM){p.style.transition='none';p.style.width=old.w+'px';p.style.transform=`translateX(${old.x}px)`;p.offsetWidth;p.style.transition='';go()}
  else{p.style.transition='none';go();p.offsetWidth;p.style.transition=''}
  pill={w:on.offsetWidth,x:on.offsetLeft}}
 onScroll()}

/* ---------- ambient motion: scroll progress, parallax orbs ---------- */
document.body.insertAdjacentHTML('afterbegin','<div id="sp"></div><div class="bgfx"><i style="width:420px;height:420px;background:#bfdbfe;top:-120px;right:-100px" data-s="-.12"></i><i style="width:360px;height:360px;background:#ddd6fe;bottom:-140px;left:-120px" data-s=".18"></i></div>');
let tick=0;function onScroll(){if(tick)return;tick=requestAnimationFrame(()=>{tick=0;const y=scrollY,h=document.documentElement.scrollHeight-innerHeight;$('#sp').style.setProperty('--sp',h>0?y/h:0);if(!RM)document.querySelectorAll('.bgfx i').forEach(o=>o.style.setProperty('--sy',y*o.dataset.s+'px'));const hd=$('.hdr');if(hd)hd.classList.toggle('stuck',y>4)})}
addEventListener('scroll',onScroll,{passive:true});addEventListener('resize',onScroll);
document.addEventListener('pointermove',e=>{const b=!RM&&e.target.closest&&e.target.closest('.brand');if(!b)return;const r=b.getBoundingClientRect(),x=(e.clientX-r.left)/r.width-.5,y=(e.clientY-r.top)/r.height-.5;b.querySelectorAll('.orb').forEach(o=>{const d=+o.dataset.d;o.style.setProperty('--px',x*d+'px');o.style.setProperty('--py',y*d+'px')})});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&S.modal){S.modal=null;render()}const K={ckNew:'ckadd',cmNew:'cmadd',cmEditIn:'cmsave'};if(e.key==='Enter'&&K[e.target.id]){e.preventDefault();$('[data-a="'+K[e.target.id]+'"]').click()}});

/* ---------- events ---------- */
const act={
 mode(){S.mode=S.mode==='signup'?'login':'signup';render()},
 m(a){S.modal={type:a.dataset.m};render();if(a.dataset.m==='notif')setTimeout(()=>{db.notifs.forEach(n=>{if(n.user_id===db.session)n.read=true});save();document.querySelectorAll('.badge').forEach(b=>b.remove())},400)},
 close(){cmEdit=null;S.modal=null;render()},
 bg(a,e){if(e.target===a){S.modal=null;render()}},
 open(a){S.wsId=a.dataset.id;S.tab='board';S.filters={q:'',priority:'all',assignee:'all'};render()},
 back(){S.wsId=null;render()},
 out(){api.signOut();S.wsId=null;S.modal=null;S.admin=false;render()},
 tab(a){S.tab=a.dataset.t;render()},
 clearfilters(){S.filters={q:'',priority:'all',assignee:'all'};render()},
 add(a){S.modal={type:'task',status:a.dataset.s};render()},
 edit(a){S.modal={type:'task',task:db.tasks.find(t=>t.id===a.dataset.id)};render()},
 deltask(a){api.deleteTask(a.dataset.id);S.modal=null;render()},
 filedel:async a=>{if(!confirm('Delete this attachment?'))return;try{const r=await fetch(API+'delete-file',{method:'POST',headers:{'Content-Type':'application/json','X-TaskFlow-Request':'1'},body:JSON.stringify({id:a.dataset.id})});const j=await r.json();if(j.error)throw Error(j.error);db=X('GET','load');prev=flat(db);xr(a.dataset.t)}catch(e){alert('Could not delete file: '+e.message)}},
 move(a){api.moveTask(a.dataset.id,a.dataset.s);render()},
 rm(a){api.removeMember(a.dataset.id);render()},
 gotask(a){const t=db.tasks.find(x=>x.id===a.dataset.id);if(!t)return;S.wsId=t.workspace_id;S.tab='board';S.filters={q:'',priority:'all',assignee:'all'};S.modal={type:'task',task:t};render()},
 ck(a){api.toggleItem(a.dataset.t,a.dataset.id);xr(a.dataset.t)},
 ckdel(a){api.delItem(a.dataset.t,a.dataset.id);xr(a.dataset.t)},
 ckadd(a){const v=$('#ckNew').value.trim();if(v){api.addItem(a.dataset.t,v);xr(a.dataset.t,'#ckNew')}},
 cmadd(a){const v=$('#cmNew').value.trim();if(v){api.addComment(a.dataset.t,v);xr(a.dataset.t,'#cmNew')}},
 delmyws(){const w=api.ws(S.wsId);if(w&&confirm('Delete "'+w.name+'" with all its tasks, comments and members? This cannot be undone.')){const id=w.id;S.modal=null;S.wsId=null;api.delWs(id);render()}},
 cmedit(a){cmEdit=a.dataset.id;xr(a.dataset.t,'#cmEditIn')},
 cmsave(a){const v=$('#cmEditIn').value.trim();if(v)api.editComment(a.dataset.t,a.dataset.id,v);cmEdit=null;xr(a.dataset.t)},
 cmcancel(a){cmEdit=null;xr(a.dataset.t)},
 cmdel(a){if(confirm('Delete this comment?')){api.delComment(a.dataset.t,a.dataset.id);xr(a.dataset.t)}},
 print(){window.print()},
 csv(){const w=api.ws(S.wsId),Q=v=>'"'+String(v??'').replace(/"/g,'""')+'"',
  rows=[['Task','Status','Priority','Assigned to','Due date','Checklist','Comments','Created'],...tasks().map(t=>[t.title,stl(t.status),t.priority,t.assigned_to?nm(t.assigned_to):'Unassigned',t.due_date||'',(t.checklist||[]).filter(i=>i.done).length+'/'+(t.checklist||[]).length,(t.comments||[]).length,(t.created_at||'').slice(0,10)])],
  l=document.createElement('a');l.href=URL.createObjectURL(new Blob(['\ufeff'+rows.map(r=>r.map(Q).join(',')).join('\r\n')],{type:'text/csv'}));l.download=w.name.replace(/[^\w-]+/g,'_')+'_report.csv';l.click();URL.revokeObjectURL(l.href)},
 acc(a){const c=a.closest('.acc-c'),k=a.dataset.k;S.shut[k]=!S.shut[k];c.classList.toggle('shut',S.shut[k])},
 copy(a){try{navigator.clipboard.writeText(a.dataset.c)}catch(e){}a.textContent='Copied ✓';setTimeout(()=>{a.textContent='Copy'},1500)}
};
const forms={
 auth(d){if(S.mode==='signup'){if(!d.name.trim())throw Error('Please enter your full name.');api.signUp(d.name.trim(),d.email,d.pw)}else api.signIn(d.email,d.pw);render()},
 wsedit(d){api.editWorkspace(S.wsId,d.name,d.description);S.modal=null;render()},
 cws(d){S.wsId=api.createWorkspace(d.name,d.description);S.tab='board';S.modal=null;render()},
 join(d){S.wsId=api.joinWorkspace(d.code);S.tab='board';S.modal=null;render()},
 prof(d){api.me().full_name=d.name.trim();save();S.modal=null;render()},
 task(d){const existing=S.modal.task;if(existing&&!isLead()){const assigned=(existing.assignees|| (existing.assigned_to?[existing.assigned_to]:[])).includes(db.session);if(assigned&&d.status&&d.status!==existing.status)api.moveTask(existing.id,d.status);S.modal=null;render();return;}if(!d.title.trim())throw Error('Title is required.');
  api.saveTask(existing&&existing.id,{title:d.title.trim(),description:d.description.trim()||null,status:d.status,priority:d.priority,assignees:Array.from(document.querySelectorAll('input[name="assignees[]"]:checked')).map(o=>o.value),assigned_to:Array.from(document.querySelectorAll('input[name="assignees[]"]:checked')).map(o=>o.value)[0]||null,due_date:d.due_date||null});
  S.modal=null;render()}
};
document.addEventListener('click',e=>{const a=e.target.closest('[data-a]');if(!a)return;if(a.tagName==='A')e.preventDefault();const f=act[a.dataset.a];if(f)f(a,e)});
function applyTaskFilters(an=true){const snap=an?snapshot():null;const q=(S.filters.q||'').toLowerCase().trim(),p=S.filters.priority||'all',a=S.filters.assignee||'all';let shown=0;document.querySelectorAll('.tc').forEach(c=>{const ok=(!q||c.dataset.title.includes(q))&&(p==='all'||c.dataset.priority===p)&&(a==='all'||c.dataset.assignee.split(',').includes(a));c.hidden=!ok;if(ok)shown++});const count=$('#filterCount');if(count)count.textContent=`Showing ${shown} matching tasks`;flip(snap);}
document.addEventListener('input',e=>{if(!['taskSearch','priorityFilter','assigneeFilter'].includes(e.target.id))return;S.filters={q:($('#taskSearch')?.value||'').toLowerCase().trim(),priority:$('#priorityFilter')?.value||'all',assignee:$('#assigneeFilter')?.value||'all'};applyTaskFilters();});
document.addEventListener('change',async e=>{if(e.target.id!=='taskFile'||!e.target.files.length)return;const file=e.target.files[0],task=S.modal&&S.modal.task;if(!task||!task.id)return;const status=$('#fileStatus');if(file.size>10*1024*1024){status.textContent='File is too large. Maximum size is 10 MB.';e.target.value='';return;}const fd=new FormData();fd.append('task_id',task.id);fd.append('file',file);status.textContent='Uploading '+file.name+'...';e.target.disabled=true;try{const r=await fetch(API+'upload',{method:'POST',headers:{'X-TaskFlow-Request':'1'},body:fd}),j=await r.json();if(j.error)throw Error(j.error);db=X('GET','load');prev=flat(db);xr(task.id);const st=$('#fileStatus');if(st)st.textContent='Upload complete.';}catch(x){status.textContent='Upload failed: '+x.message;}finally{const input=$('#taskFile');if(input)input.disabled=false;}});
document.addEventListener('submit',e=>{e.preventDefault();const f=e.target,box=f.querySelector('.err');
 try{forms[f.dataset.f](Object.fromEntries(new FormData(f)))}catch(x){if(box){box.hidden=true;box.offsetWidth;box.textContent=x.message;box.hidden=false}}});

/* drag and drop between columns */
let drag=null;
document.addEventListener('dragstart',e=>{const c=e.target.closest&&e.target.closest('.tc');if(c){drag=c.dataset.id;c.classList.add('dragging');e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',drag)}});
document.addEventListener('dragend',()=>{drag=null;document.querySelectorAll('.dragging,.over').forEach(x=>x.classList.remove('dragging','over'))});
document.addEventListener('dragover',e=>{const c=e.target.closest('.col');if(c&&drag){e.preventDefault();document.querySelectorAll('.over').forEach(x=>x.classList.remove('over'));c.classList.add('over')}});
document.addEventListener('drop',e=>{const c=e.target.closest('.col');if(c&&drag){e.preventDefault();api.moveTask(drag,c.dataset.s);drag=null;render()}});

/* pick up teammates' changes every 15s while idle */
setInterval(()=>{if(!db.session||pend||S.modal||loadT||/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName))return;
 try{const r=X('GET','load'),n=flat(r);if(JSON.stringify(n)!==JSON.stringify(prev)){db=r;prev=n;render()}}catch(e){}},15000);
if(!window.TF_ADMIN)render();
