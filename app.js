const INDUSTRIES = [
  "Healthcare & Clinics","Education & Coaching","Manufacturing & Distributors","Real Estate & Property",
  "Architecture & Interior Design","Automobile & Vehicle Services","CA Firms & Professional Services",
  "Recruitment & HR Consultancies","Fitness & Sports Businesses","Event Management & Weddings",
  "Travel & Tourism","Logistics & Transportation","Retail & Wholesale","Digital Marketing & Media"
];
const STATUSES = ["Not contacted","Contacted","Follow-up due","Replied","Interested","Meeting scheduled","Proposal sent","Won","Lost","Bounced","Not a fit"];
const KEY = "outreachOS_v1";
let db = loadDB(), pendingImport = null, dialogMode = null, editingId = null;

function loadDB(){try{return JSON.parse(localStorage.getItem(KEY))||{prospects:[],activities:[]}}catch{return{prospects:[],activities:[]}}}
function saveDB(){localStorage.setItem(KEY,JSON.stringify(db));renderAll()}
function uid(){return crypto.randomUUID?crypto.randomUUID():String(Date.now())+Math.random().toString(16).slice(2)}
function esc(v=""){return String(v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function fmtDate(v){if(!v)return "—";const d=new Date(v+"T00:00:00");return isNaN(d)?v:d.toLocaleDateString("en-IN",{day:"2-digit",month:"short",year:"numeric"})}
function today(){return new Date().toISOString().slice(0,10)}
function toast(msg){const el=document.getElementById("toast");el.textContent=msg;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),2600)}
function selectedRange(items,dateKey){const n=document.getElementById("dateRange").value;if(n==="all")return items;const cutoff=new Date();cutoff.setDate(cutoff.getDate()-Number(n));return items.filter(x=>new Date(x[dateKey]||0)>=cutoff)}
function sentActivities(){return db.activities.filter(a=>a.type==="sent")}
function industryStats(industry){
 const p=db.prospects.filter(x=>x.industry===industry), ids=new Set(p.map(x=>x.id));
 const acts=db.activities.filter(a=>a.industry===industry);
 const sent=acts.filter(a=>a.type==="sent").length, replies=acts.filter(a=>a.type==="reply").length, bounces=acts.filter(a=>a.type==="bounce").length;
 const interested=p.filter(x=>["Interested","Meeting scheduled","Proposal sent","Won"].includes(x.status)).length;
 return {sent,prospects:p.length,replies,bounces,interested,rate:sent?Math.round(replies/sent*100):0};
}
function renderAll(){renderStats();renderCampaigns();renderProspects();renderActivity();renderPipeline();drawChart()}
function renderStats(){
 const rangeActivities=selectedRange(db.activities,"date");
 const sent=rangeActivities.filter(a=>a.type==="sent").length, replies=rangeActivities.filter(a=>a.type==="reply").length;
 const contacted=new Set(db.activities.filter(a=>a.type==="sent").map(a=>a.prospectId||a.email?.toLowerCase()).filter(Boolean));
 const interested=db.prospects.filter(p=>["Interested","Meeting scheduled","Proposal sent","Won"].includes(p.status)).length;
 document.getElementById("statSent").textContent=sent.toLocaleString("en-IN");
 document.getElementById("statProspects").textContent=contacted.size.toLocaleString("en-IN");
 document.getElementById("statReplies").textContent=replies.toLocaleString("en-IN");
 document.getElementById("statInterested").textContent=interested.toLocaleString("en-IN");
}
function campaignRows(){return INDUSTRIES.map(i=>({industry:i,...industryStats(i)}))}
function renderCampaigns(){
 const rows=campaignRows();
 document.getElementById("overviewCampaigns").innerHTML=rows.slice().sort((a,b)=>b.sent-a.sent).slice(0,7).map(r=>`<tr><td class="industry-name"><i class="industry-dot"></i>${esc(r.industry)}</td><td>${r.sent}</td><td>${r.prospects}</td><td>${r.replies}</td><td>${r.interested}</td><td>${r.rate}%</td></tr>`).join("");
 document.getElementById("campaignTable").innerHTML=rows.map(r=>`<tr><td class="industry-name"><i class="industry-dot"></i>${esc(r.industry)}</td><td>${r.sent}</td><td>${r.prospects}</td><td>${r.replies}</td><td>${r.bounces}</td><td>${r.interested}</td><td>${r.rate}%</td></tr>`).join("");
 const totalSent=sentActivities().length,totalProspects=db.prospects.length,totalReplies=db.activities.filter(a=>a.type==="reply").length;
 document.getElementById("campaignTotals").innerHTML=[["Emails sent",totalSent],["Prospects in CRM",totalProspects],["Replies logged",totalReplies]].map(([l,v])=>`<div class="stat-card"><div class="stat-top">${l}</div><div class="stat-value">${v}</div></div>`).join("");
}
function renderPipeline(){
 const counts=STATUSES.filter(s=>db.prospects.some(p=>p.status===s)).map(s=>[s,db.prospects.filter(p=>p.status===s).length]);
 if(!counts.length){document.getElementById("pipeline").innerHTML='<div class="empty-state compact">Add prospects to see your pipeline.</div>';return}
 const max=Math.max(...counts.map(x=>x[1]),1);
 document.getElementById("pipeline").innerHTML=counts.map(([s,n])=>`<div class="pipeline-row"><span>${esc(s)}</span><div class="pipeline-track"><div class="pipeline-fill" style="width:${n/max*100}%"></div></div><strong>${n}</strong></div>`).join("");
}
function renderProspects(){
 const q=(document.getElementById("prospectSearch")?.value||"").toLowerCase(),ind=document.getElementById("industryFilter")?.value||"",st=document.getElementById("statusFilter")?.value||"";
 const rows=db.prospects.filter(p=>(!ind||p.industry===ind)&&(!st||p.status===st)&&[p.company,p.email,p.contact,p.phone].some(v=>(v||"").toLowerCase().includes(q)));
 document.getElementById("prospectTable").innerHTML=rows.length?rows.map(p=>{
 const count=db.activities.filter(a=>a.prospectId===p.id&&a.type==="sent").length;
 return `<tr><td><b class="industry-name">${esc(p.company)}</b><div class="muted">${esc(p.contact||"")}</div></td><td>${esc(p.industry)}</td><td>${esc(p.email||"—")}</td><td>${statusTag(p.status)}</td><td>${count}</td><td>${fmtDate(p.followup)}</td><td><div class="row-actions"><button class="icon-button" title="Edit" data-edit-prospect="${p.id}">✎</button><button class="icon-button" title="Delete" data-delete-prospect="${p.id}">×</button></div></td></tr>`}).join(""):'<tr><td colspan="7"><div class="empty-state">No prospects found. Add a prospect or import your tracker.</div></td></tr>';
 document.getElementById("prospectCount").textContent=`${rows.length} of ${db.prospects.length} prospects`;
}
function statusTag(s){let c=["Interested","Won","Meeting scheduled"].includes(s)?"green":["Follow-up due","Proposal sent"].includes(s)?"amber":["Bounced","Lost","Not a fit"].includes(s)?"red":s==="Replied"?"blue":"";return `<span class="tag ${c}">${esc(s||"Not contacted")}</span>`}
function renderActivity(){
 const q=(document.getElementById("activitySearch")?.value||"").toLowerCase(),type=document.getElementById("activityTypeFilter")?.value||"";
 const rows=db.activities.filter(a=>(!type||a.type===type)&&[a.company,a.email,a.subject,a.notes].some(v=>(v||"").toLowerCase().includes(q))).sort((a,b)=>(b.date||"").localeCompare(a.date||""));
 document.getElementById("activityTable").innerHTML=rows.length?rows.map(a=>`<tr><td>${fmtDate(a.date)}</td><td><b class="industry-name">${esc(a.company||"—")}</b><div class="muted">${esc(a.email||"")}</div></td><td>${esc(a.industry||"—")}</td><td>${a.type==="sent"?'<span class="tag blue">Outbound</span>':a.type==="reply"?'<span class="tag green">Reply</span>':'<span class="tag red">Bounce</span>'}</td><td>${esc(a.subject||a.notes||"—")}</td><td>${esc(a.delivery||"unknown")}</td><td><button class="icon-button" title="Delete" data-delete-activity="${a.id}">×</button></td></tr>`).join(""):'<tr><td colspan="7"><div class="empty-state">No activity logged yet. Add the emails you have sent or replies you have received.</div></td></tr>';
 document.getElementById("activityCount").textContent=`${rows.length} activity records`;
}
function drawChart(){
 const canvas=document.getElementById("activityChart"),empty=document.getElementById("chartEmpty"),ctx=canvas.getContext("2d"),items=selectedRange(sentActivities(),"date");
 const rect=canvas.getBoundingClientRect(),dpr=window.devicePixelRatio||1;canvas.width=rect.width*dpr;canvas.height=rect.height*dpr;ctx.scale(dpr,dpr);
 const w=rect.width,h=rect.height;ctx.clearRect(0,0,w,h);
 if(!items.length){empty.style.display="grid";return}empty.style.display="none";
 const days=Number(document.getElementById("dateRange").value)||30, span=document.getElementById("dateRange").value==="all"?30:Math.min(days,90);
 const labels=[],values=[];for(let i=span-1;i>=0;i--){const d=new Date();d.setDate(d.getDate()-i);const key=d.toISOString().slice(0,10);labels.push(key);values.push(items.filter(a=>a.date===key).length)}
 const max=Math.max(...values,1),left=32,right=12,top=16,bottom=30,cw=w-left-right,ch=h-top-bottom;
 ctx.font="10px DM Sans";ctx.strokeStyle="#edf0f5";ctx.fillStyle="#9aa4b2";ctx.lineWidth=1;
 for(let j=0;j<=4;j++){const y=top+ch*j/4;ctx.beginPath();ctx.moveTo(left,y);ctx.lineTo(w-right,y);ctx.stroke();ctx.fillText(String(Math.round(max*(4-j)/4)),4,y+3)}
 const pts=values.map((v,i)=>({x:left+(labels.length===1?cw/2:i*cw/(labels.length-1)),y:top+ch-(v/max*ch)}));
 ctx.beginPath();pts.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.strokeStyle="#786df0";ctx.lineWidth=2.5;ctx.stroke();
 ctx.lineTo(pts[pts.length-1].x,top+ch);ctx.lineTo(pts[0].x,top+ch);ctx.closePath();const grad=ctx.createLinearGradient(0,top,0,h);grad.addColorStop(0,"rgba(120,109,240,.20)");grad.addColorStop(1,"rgba(120,109,240,0)");ctx.fillStyle=grad;ctx.fill();
 ctx.fillStyle="#929cac";ctx.textAlign="center";const step=Math.max(1,Math.floor(labels.length/6));labels.forEach((l,i)=>{if(i%step===0||i===labels.length-1){const d=new Date(l+"T00:00:00");ctx.fillText(d.toLocaleDateString("en-IN",{day:"numeric",month:"short"}),pts[i].x,h-8)}});ctx.textAlign="left";
}
function openDialog(mode,id=null){
 dialogMode=mode;editingId=id;const wrap=document.getElementById("dialogFields");wrap.innerHTML="";
 const p=id?db.prospects.find(x=>x.id===id):{},a=id?db.activities.find(x=>x.id===id):{};
 document.getElementById("dialogTitle").textContent=mode==="prospect"?(id?"Edit prospect":"Add prospect"):"Log email activity";
 document.getElementById("dialogEyebrow").textContent=mode==="prospect"?"PROSPECT DETAILS":"EMAIL RECORD";
 const field=(label,name,type="text",value="",opts=[],full=false,required=false)=>{let control=type==="select"?`<select name="${name}" ${required?"required":""}>${opts.map(o=>`<option ${o===value?"selected":""}>${esc(o)}</option>`).join("")}</select>`:type==="textarea"?`<textarea name="${name}">${esc(value)}</textarea>`:`<input name="${name}" type="${type}" value="${esc(value)}" ${required?"required":""}>`;return `<div class="field ${full?"full":""}"><label>${label}${required?" *":""}</label>${control}</div>`};
 if(mode==="prospect"){
 wrap.innerHTML=field("Company name","company","text",p.company||"",[],false,true)+field("Industry","industry","select",p.industry||INDUSTRIES[0],INDUSTRIES,false,true)+field("Contact person","contact","text",p.contact||"")+field("Email","email","email",p.email||"")+field("Phone","phone","tel",p.phone||"")+field("Website","website","url",p.website||"")+field("LinkedIn","linkedin","url",p.linkedin||"")+field("Status","status","select",p.status||"Not contacted",STATUSES)+field("First contacted","firstContacted","date",p.firstContacted||"")+field("Next follow-up","followup","date",p.followup||"")+field("Notes","notes","textarea",p.notes||"",[],true);
 }else{
 const prospectOpts=db.prospects.map(x=>x.company);
 wrap.innerHTML=field("Activity type","type","select",a.type||"sent",["sent","reply","bounce"],false,true)+field("Date","date","date",a.date||today(),[],false,true)+field("Company","company","text",a.company||"",[],false,true)+field("Industry","industry","select",a.industry||INDUSTRIES[0],INDUSTRIES,false,true)+field("Email address","email","email",a.email||"")+field("Subject","subject","text",a.subject||"")+field("Delivery status","delivery","select",a.delivery||"sent",["sent","delivered","bounced","unknown"])+field("Notes","notes","textarea",a.notes||"",[],true);
 if(prospectOpts.length)wrap.innerHTML+=field("Link to prospect (optional)","prospectCompany","select",p.company||"",["",...prospectOpts],true);
 }
 document.getElementById("recordDialog").showModal();
}
function closeDialog(){document.getElementById("recordDialog").close()}
document.getElementById("recordForm").addEventListener("submit",e=>{
 e.preventDefault();const data=Object.fromEntries(new FormData(e.currentTarget).entries());
 if(dialogMode==="prospect"){
 const old=editingId?db.prospects.find(x=>x.id===editingId):null;const obj={...old,...data,id:old?.id||uid(),status:data.status||"Not contacted"};if(old)db.prospects=db.prospects.map(x=>x.id===old.id?obj:x);else db.prospects.push(obj);
 }else{
 const linked=db.prospects.find(p=>p.company===data.prospectCompany);const obj={...data,id:editingId||uid(),prospectId:linked?.id||null};if(editingId)db.activities=db.activities.map(x=>x.id===editingId?obj:x);else db.activities.push(obj);
 if(data.type==="reply"&&linked)linked.status="Replied";if(data.type==="bounce"&&linked)linked.status="Bounced";if(data.type==="sent"&&linked&&linked.status==="Not contacted")linked.status="Contacted";
 }
 closeDialog();saveDB();toast("Record saved successfully.");
});
function csvEscape(v){return `"${String(v??"").replace(/"/g,'""')}"`}
function downloadCSV(filename,rows,columns){const csv=[columns.join(","),...rows.map(r=>columns.map(c=>csvEscape(r[c])).join(","))].join("\r\n");download(filename,"\ufeff"+csv,"text/csv;charset=utf-8")}
function download(name,content,type){const blob=new Blob([content],{type}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;a.click();URL.revokeObjectURL(url)}
function prospectColumns(){return ["company","industry","contact","email","phone","website","linkedin","status","firstContacted","followup","notes"]}
function activityColumns(){return ["date","type","company","industry","email","subject","delivery","notes"]}
function parseCSV(text){const rows=[];let row=[],cell="",quoted=false;for(let i=0;i<text.length;i++){const c=text[i],n=text[i+1];if(c==='"'&&quoted&&n==='"'){cell+='"';i++}else if(c==='"'){quoted=!quoted}else if(c===","&&!quoted){row.push(cell);cell=""}else if((c==="\n"||c==="\r")&&!quoted){if(c==="\r"&&n==="\n")i++;row.push(cell);if(row.some(x=>x.trim()))rows.push(row);row=[];cell=""}else cell+=c}row.push(cell);if(row.some(x=>x.trim()))rows.push(row);const headers=(rows.shift()||[]).map(x=>x.trim());return rows.map(r=>Object.fromEntries(headers.map((h,i)=>[h,(r[i]||"").trim()]))).filter(r=>Object.values(r).some(Boolean))}
document.getElementById("csvImport").addEventListener("change",async e=>{const file=e.target.files[0];if(!file)return;const records=parseCSV(await file.text());if(!records.length){toast("No data found in this CSV.");return}const keys=Object.keys(records[0]);const isActivity=keys.includes("type")&&keys.includes("date");pendingImport={type:isActivity?"activity":"prospect",records};document.getElementById("importSummary").textContent=`Detected ${records.length} ${isActivity?"activity":"prospect"} records. Check the first rows before importing.`;document.getElementById("importHead").innerHTML=`<tr>${keys.slice(0,6).map(k=>`<th>${esc(k)}</th>`).join("")}</tr>`;document.getElementById("importBody").innerHTML=records.slice(0,5).map(r=>`<tr>${keys.slice(0,6).map(k=>`<td>${esc(r[k])}</td>`).join("")}</tr>`).join("");document.getElementById("importDialog").showModal();e.target.value=""});
function confirmImport(){if(!pendingImport)return;const {type,records}=pendingImport;if(type==="prospect"){records.forEach(r=>{if(!r.company)return;const exists=db.prospects.some(p=>p.email&&r.email&&p.email.toLowerCase()===r.email.toLowerCase());if(!exists)db.prospects.push({...r,id:uid(),status:r.status||"Not contacted"})})}else{records.forEach(r=>{if(!r.date||!r.type||!r.company)return;db.activities.push({...r,id:uid(),prospectId:null})})}pendingImport=null;document.getElementById("importDialog").close();saveDB();toast("CSV import completed.");}
function exportAll(){download("outreachOS-backup.json",JSON.stringify(db,null,2),"application/json")}
function initFilters(){document.getElementById("industryFilter").innerHTML='<option value="">All industries</option>'+INDUSTRIES.map(i=>`<option>${esc(i)}</option>`).join("");document.getElementById("statusFilter").innerHTML='<option value="">All statuses</option>'+STATUSES.map(i=>`<option>${esc(i)}</option>`).join("")}
function go(page){document.querySelectorAll(".page").forEach(p=>p.classList.toggle("active",p.id==="page-"+page));document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.page===page));document.getElementById("pageCrumb").textContent=({overview:"Overview",campaigns:"Campaigns",prospects:"Prospects",leads:"Leads",activity:"Email activity",settings:"Import & settings"})[page];document.getElementById("sidebar").classList.remove("open")}
document.querySelectorAll(".nav-item").forEach(b=>b.addEventListener("click",()=>go(b.dataset.page)));
document.querySelectorAll("[data-goto]").forEach(b=>b.addEventListener("click",()=>go(b.dataset.goto)));
document.getElementById("mobileMenu").onclick=()=>document.getElementById("sidebar").classList.toggle("open");
document.getElementById("quickAdd").onclick=()=>{go("activity");openDialog("activity")};
document.getElementById("addProspect").onclick=()=>openDialog("prospect");
document.getElementById("addActivity").onclick=()=>openDialog("activity");
document.getElementById("closeDialog").onclick=closeDialog;document.getElementById("cancelDialog").onclick=closeDialog;
document.getElementById("closeImport").onclick=()=>document.getElementById("importDialog").close();document.getElementById("cancelImport").onclick=()=>document.getElementById("importDialog").close();document.getElementById("confirmImport").onclick=confirmImport;
document.getElementById("prospectSearch").addEventListener("input",renderProspects);document.getElementById("industryFilter").addEventListener("change",renderProspects);document.getElementById("statusFilter").addEventListener("change",renderProspects);document.getElementById("activitySearch").addEventListener("input",renderActivity);document.getElementById("activityTypeFilter").addEventListener("change",renderActivity);document.getElementById("dateRange").addEventListener("change",renderAll);
document.getElementById("prospectTable").addEventListener("click",e=>{const edit=e.target.closest("[data-edit-prospect]"),del=e.target.closest("[data-delete-prospect]");if(edit)openDialog("prospect",edit.dataset.editProspect);if(del&&confirm("Delete this prospect? Related activity records will remain in the activity log.")){db.prospects=db.prospects.filter(p=>p.id!==del.dataset.deleteProspect);saveDB();toast("Prospect deleted.")}});
document.getElementById("activityTable").addEventListener("click",e=>{const del=e.target.closest("[data-delete-activity]");if(del&&confirm("Delete this activity record?")){db.activities=db.activities.filter(a=>a.id!==del.dataset.deleteActivity);saveDB();toast("Activity deleted.")}});
document.getElementById("exportProspects").onclick=()=>downloadCSV("prospects.csv",db.prospects,prospectColumns());document.getElementById("exportActivity").onclick=()=>downloadCSV("email-activity.csv",db.activities,activityColumns());
document.getElementById("prospectTemplate").onclick=()=>downloadCSV("prospects-template.csv",[],prospectColumns());document.getElementById("activityTemplate").onclick=()=>downloadCSV("activity-template.csv",[],activityColumns());document.getElementById("backupAll").onclick=exportAll;
document.getElementById("resetData").onclick=()=>{if(confirm("This permanently clears all OutreachOS data saved in this browser. Export a backup first. Continue?")){db={prospects:[],activities:[]};saveDB();toast("Dashboard data reset.")}};
document.getElementById("todayLabel").textContent=new Date().toLocaleDateString("en-IN",{weekday:"long",day:"numeric",month:"long",year:"numeric"});
window.addEventListener("resize",()=>{if(document.getElementById("page-overview").classList.contains("active"))drawChart()});
initFilters();renderAll();
