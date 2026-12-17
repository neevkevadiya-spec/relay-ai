const $=id=>document.getElementById(id);
const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e};
let history=[],lessons=[],ctl=null,busy=false,pending=[],lastMedia=[],reading=false;
const say=t=>{$("status").textContent=t;$("status").hidden=!t};
const load=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch(e){return d}};
const store=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch(e){$("info").textContent="Browser storage is full or blocked, so this chat may not be saved."}};
lessons=load("lessons",[]);
let chats=load("chats",[]),projects=load("projects",[]),chat=null,project=null,view="Chats";
let plug=Object.assign({check:false,simple:false,teacher:false,hindi:false},load("plugins",{}));
let left=null;
function drawLeft(){$("left").textContent=left===null?"":left+" questions left for you today";if(left!==null&&left<=3)$("info").textContent=left+" questions left today"}
const persist=()=>{const keep=[...chats.filter(c=>c.pinned),...chats.filter(c=>!c.pinned).slice(0,40)];chats=chats.filter(c=>keep.includes(c));store("chats",chats)};
function hello(){$("log").replaceChildren(el("div","hello",project?project.name:"What can I help with?"));$("box").placeholder=project?"Ask in "+project.name+"...":"Ask a question..."}
function menu(open){$("side").hidden=!open;$("shade").hidden=!open;$("menu").setAttribute("aria-expanded",open);if(open){drawPanel();drawLeft()}}
$("menu").onclick=()=>menu(true);$("close").onclick=$("shade").onclick=()=>menu(false);
document.addEventListener("keydown",e=>{if(e.key==="Escape")menu(false)});
$("search").oninput=()=>drawPanel();
["Chats","Projects","Library","Explore","Plugins"].forEach(n=>{const b=el("button","",n);b.onclick=()=>{view=n;drawPanel()};$("tabs").append(b)});
const stopRun=()=>{ctl&&ctl.abort();ctl=null;busy=false;$("stop").hidden=true;$("send").disabled=reading};
function openChat(c){
  stopRun();chat=c;if(c)project=projects.find(p=>p.id===c.project)||null;
  history=[];lastMedia=[];pending=[];drawTray();say("");
  if(!c||!c.msgs.length){hello()}else{
    $("log").replaceChildren();$("box").placeholder="Ask a question...";
    for(let i=0;i<c.msgs.length;i+=2){
      const u=c.msgs[i],a=c.msgs[i+1];const turn=el("article","turn"),ans=el("div","a"),extra=el("div");
      turn.append(el("div","q",u.show),ans,extra);render(ans,a.text);tools(ans);$("log").append(turn);
      history.push({role:"User",content:u.text},{role:"Assistant",content:a.text});feedback(turn,u.text,a.text);
    }
  }
  menu(false);
}
$("clear").onclick=()=>openChat(null);
function sourceList(node,list){
  const ok=(list||[]).filter(s=>/^https?:\/\//i.test(s.url));if(!ok.length)return;
  const d=el("div","src","Sources: "),ul=el("ul");ok.forEach(s=>{const li=el("li"),a=el("a","",s.title||s.url);a.href=s.url;a.target="_blank";a.rel="noopener";li.append(a);ul.append(li)});d.append(ul);node.append(d);
}
function chatRow(c){
  const row=el("div","item"),open=el("button","name"+(c===chat?" on":""),(c.pinned?"📌 ":"")+c.title),pin=el("button","",c.pinned?"Unpin":"Pin"),del=el("button","","Delete");
  open.onclick=()=>openChat(c);
  pin.onclick=()=>{c.pinned=!c.pinned;persist();drawPanel()};
  del.onclick=()=>{if(del.textContent==="Delete"){del.textContent="Sure?";setTimeout(()=>del.textContent="Delete",3000);return}chats=chats.filter(x=>x!==c);persist();if(chat===c){openChat(null);menu(true)}else drawPanel()};
  row.append(open,pin,del);return row;
}
const ideas=[["Make a game","Make a snake game for my phone"],["Build a website","Build a one-page website for my shop with a contact section"],["Study help","Explain photosynthesis simply, then give me 5 practice questions"],["Write","Write a polite leave application to my manager"],["Fix code","Find and fix the bug in this code: "]];
const switches=[["check","Double-check","A second agent reviews answers. Uses more of the shared daily allowance"],["simple","Simple words","Short, easy explanations"],["teacher","Teacher mode","Explains step by step"],["hindi","Hindi replies","Answers in Hindi"]];
function drawPanel(){
  const q=$("search").value.trim().toLowerCase(),has=t=>!q||String(t).toLowerCase().includes(q),p=$("panel"),out=[];
  [...$("tabs").children].forEach(b=>b.setAttribute("aria-pressed",b.textContent===view));
  const found=c=>has(c.title+" "+c.msgs.map(m=>m.text).join(" "));
  if(view==="Chats"){
    const list=chats.filter(found).sort((a,b)=>(b.pinned?1:0)-(a.pinned?1:0));
    out.push(...list.map(chatRow));if(!list.length)out.push(el("p","small",q?"Nothing matches.":"No chats yet. Ask your first question."));
  }else if(view==="Projects"){
    const name=el("input"),how=el("textarea"),add=el("button","card","Create project");name.type="text";name.placeholder="Project name";how.placeholder="Instructions for this project (optional)";how.rows=2;
    add.onclick=()=>{const n=name.value.trim();if(!n)return;project={id:"p"+Date.now(),name:n.slice(0,60),how:how.value.slice(0,1500)};projects.unshift(project);store("projects",projects);const keep=project;openChat(null);project=keep;hello()};
    out.push(name,how,add);
    projects.filter(x=>has(x.name)).forEach(x=>{
      const row=el("div","item"),go=el("button","name"+(project===x?" on":""),x.name),del=el("button","","Delete");
      go.onclick=()=>{const next=project===x?null:x;openChat(null);project=next;hello()};
      del.onclick=()=>{if(del.textContent==="Delete"){del.textContent="Sure?";return}projects=projects.filter(y=>y!==x);store("projects",projects);if(project===x){project=null;if(!chat)hello()}drawPanel()};
      row.append(go,del);out.push(row,...chats.filter(c=>c.project===x.id).map(chatRow));
    });
  }else if(view==="Library"){
    chats.forEach(c=>c.msgs.forEach(m=>{if(m.role==="assistant"&&/```html/i.test(m.text)&&found(c)){const b=el("button","card","🧩 "+c.title);b.onclick=()=>openChat(c);out.push(b)}}));
    if(!out.length)out.push(el("p","small","Websites and games you make appear here."));
  }else if(view==="Explore"){
    ideas.filter(i=>has(i.join(" "))).forEach(([n,t])=>{const b=el("button","card",n);b.onclick=()=>{openChat(null);$("box").value=t;$("box").focus()};out.push(b)});
  }else{
    switches.forEach(([k,n,d])=>{const l=el("label","sw"),c=el("input"),t=el("div","",n);c.type="checkbox";c.checked=plug[k];c.onchange=()=>{plug[k]=c.checked;store("plugins",plug)};t.append(el("div","small",d));l.append(c,t);out.push(l)});
    out.push(el("h3","","Learned from your feedback"),...(lessons.length?lessons:["Nothing yet."]).map(t=>el("p","small",t)));
    if(lessons.length){const f=el("button","card","Forget these");f.onclick=()=>{lessons=[];store("lessons",lessons);drawPanel()};out.push(f)}
    const d=el("details","small");d.append(el("summary","","How it works"),el("p","","The server checks limits and files. The Solver writes the answer. With Double-check on, a Checker reviews it and returns a corrected version once. If the check cannot run, the answer is marked unchecked. Your Not helpful notes shape later answers in this browser."));out.push(d);
  }
  p.replaceChildren(...out);
}

const downloads={save:async({filename,data})=>{const a=el("a");a.href=URL.createObjectURL(new Blob([data],{type:"text/html"}));a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}};
// Copy, preview and download for code the Solver writes
function tools(node){
  node.querySelectorAll("pre > code").forEach(code=>{
    const src=code.textContent,row=el("div","row"),copy=el("button","","Copy code");
    copy.onclick=()=>navigator.clipboard.writeText(src).then(()=>copy.textContent="Copied").catch(()=>copy.textContent="Select the code to copy");
    row.append(copy);
    if(code.className.includes("html")){
      const run=el("button","go","Run preview");let frame=null;
      run.onclick=()=>{if(frame){frame.remove();frame=null;run.textContent="Run preview";return}frame=el("iframe");frame.title="Preview";frame.setAttribute("sandbox","allow-scripts allow-pointer-lock");frame.srcdoc=src;row.after(frame);run.textContent="Close preview"};
      row.append(run);
      if(downloads){const d=el("button","","Download");d.onclick=()=>downloads.save({filename:"website.html",data:src}).catch(()=>{});row.append(d)}
    }
    code.parentElement.before(row);
  });
}

function render(node,md){
  if(window.marked&&window.DOMPurify){
    node.innerHTML=DOMPurify.sanitize(marked.parse(md),{FORBID_TAGS:["style","form","input","button","textarea","select","img"],FORBID_ATTR:["style"]});
  }else{node.textContent=md}
}

// ---------- files ----------
const b64=blob=>new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result.split(",")[1]);r.onerror=no;r.readAsDataURL(blob)});
const mediaSize=()=>pending.reduce((n,p)=>n+(p.media?p.media.data.length:0),0);
async function prepare(f){
  if(f.type.startsWith("image/")){
    const bmp=await createImageBitmap(f),k=Math.min(1,1400/Math.max(bmp.width,bmp.height)),c=el("canvas");
    c.width=Math.round(bmp.width*k);c.height=Math.round(bmp.height*k);const g=c.getContext("2d");g.fillStyle="#fff";g.fillRect(0,0,c.width,c.height);g.drawImage(bmp,0,0,c.width,c.height);
    return{media:{mime:"image/jpeg",data:c.toDataURL("image/jpeg",.85).split(",")[1]}};
  }
  if(["video/mp4","video/webm","video/quicktime","application/pdf"].includes(f.type)){
    if(f.size>10e6)throw new Error("videos and PDFs must be under 10 MB");
    return{media:{mime:f.type,data:await b64(f)}};
  }
  if(f.type.startsWith("video/"))throw new Error("use an MP4, WebM or MOV video");
  if(f.size>100000)throw new Error("text files must be under 100 KB");
  return{note:`Attached file "${f.name}":\n${await f.text()}`};
}
function drawTray(){$("tray").replaceChildren(...pending.map((p,i)=>{const b=el("button","",p.name+" ✕");b.onclick=()=>{pending.splice(i,1);drawTray()};return b}));$("tray").hidden=!pending.length}
$("file").onchange=async e=>{
  const files=[...e.target.files];e.target.value="";reading=true;$("send").disabled=true;
  for(const f of files){
    $("info").textContent="Reading "+f.name+"...";
    try{
      if(pending.length>=4)throw new Error("add at most 4 files");
      const p=await prepare(f);
      if(p.media&&mediaSize()+p.media.data.length>14e6)throw new Error("these files are too large together");
      pending.push({name:f.name,...p});$("info").textContent="";
    }catch(err){$("info").textContent=f.name+": "+err.message}
    drawTray();
  }
  reading=false;$("send").disabled=busy;
};

// ---------- asking ----------
async function run(q){
  if(!q&&pending.length)q="What is in this?";
  if(busy||reading||!q)return;
  busy=true;ctl=new AbortController();const mine=ctl,here=chat,inProject=project;
  $("send").disabled=true;$("stop").hidden=false;say("");
  if(!history.length)$("log").replaceChildren();
  const files=pending;pending=[];drawTray();
  if(files.length)lastMedia=files.filter(p=>p.media).map(p=>p.media); // follow-ups can still see them
  const notes=files.map(p=>p.note).filter(Boolean).join("\n\n"),full=notes?q+"\n\n"+notes:q;
  const shown=q+(files.length?"\n📎 "+files.map(p=>p.name).join(", "):"");
  const turn=el("article","turn"),step=el("div","small","Answering..."),ans=el("div","a"),extra=el("div");
  turn.append(el("div","q",shown),step,ans,extra);$("log").append(turn);turn.scrollIntoView({block:"start"});
  let answer="",done=false,failure="",paint=0;
  try{
    const res=await fetch("/api/chat",{method:"POST",signal:mine.signal,headers:{"content-type":"application/json","x-adult":"yes"},
      body:JSON.stringify({history:history.slice(-8).map(m=>({role:m.role==="User"?"user":"model",text:m.content.slice(0,20000)})),text:full,media:lastMedia,plugins:plug,lessons,project:inProject?.how||""})});
    if(!res.ok){const j=await res.json().catch(()=>({}));throw new Error(j.error||"Request failed.")}
    const reader=res.body.getReader(),dec=new TextDecoder();let buf="";
    for(;;){
      const{value,done:end}=await reader.read();if(end)break;
      buf+=dec.decode(value,{stream:true});const parts=buf.split("\n\n");buf=parts.pop();
      for(const p of parts){
        if(!p.startsWith("data: "))continue;const ev=JSON.parse(p.slice(6));
        if(ev.type==="text"){answer+=ev.delta;if(Date.now()-paint>120){render(ans,answer);paint=Date.now()}}
        else if(ev.type==="step")step.textContent=ev.text;
        else if(ev.type==="replace")answer=ev.text;
        else if(ev.type==="note")extra.append(el("p","note",ev.text));
        else if(ev.type==="left"){left=ev.left;drawLeft()}
        else if(ev.type==="error")failure=ev.text;
        else if(ev.type==="done")done=true;
      }
    }
    if(!done)throw new Error(failure||"The connection dropped. Please try again.");
  }catch(e){failure=e.name==="AbortError"?"Stopped.":e.message}
  step.remove();if(answer)render(ans,answer);
  if(done){
    tools(ans);feedback(turn,q,answer);$("box").value===q&&($("box").value="");
    const c=here||{id:"c"+Date.now(),title:q.slice(0,60),pinned:false,project:inProject?.id||null,msgs:[]};
    c.msgs.push({role:"user",text:full.slice(0,6000),show:shown},{role:"assistant",text:answer});
    chats=[c,...chats.filter(x=>x!==c)];persist();
    if(ctl===mine){chat=c;history.push({role:"User",content:full},{role:"Assistant",content:answer})}
  }else{
    extra.append(el("p","note",failure));
    if(ctl===mine){pending=files;drawTray()}
  }
  if(ctl===mine){busy=false;$("send").disabled=reading;$("stop").hidden=true}
}
function feedback(turn,q,a){
  const row=el("div","row"),good=el("button","","Helpful"),bad=el("button","","Not helpful"),copy=el("button","","Copy");
  copy.onclick=()=>navigator.clipboard.writeText(a).then(()=>copy.textContent="Copied").catch(()=>copy.textContent="Select the text to copy");
  good.onclick=()=>row.replaceChildren(el("span","small","Thanks."),copy);
  bad.onclick=()=>{
    const i=el("input"),b=el("button","go","Remember");i.type="text";i.placeholder="What should Relay do differently?";i.maxLength=200;
    b.onclick=()=>{const why=i.value.trim();if(!why)return;lessons=[...lessons,why].slice(-8);store("lessons",lessons);row.replaceChildren(el("span","small","Remembered for your next questions."),copy)};
    row.replaceChildren(i,b);i.focus();
  };
  row.append(good,bad,copy);turn.append(row);
}
$("send").onclick=()=>run($("box").value.trim());
$("box").onkeydown=e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.isComposing){e.preventDefault();run($("box").value.trim())}};
$("stop").onclick=()=>ctl&&ctl.abort();
if(!load("adult",false))$("gate").hidden=false;
$("agree").onclick=()=>{store("adult",true);$("gate").hidden=true};
drawTray();hello();
