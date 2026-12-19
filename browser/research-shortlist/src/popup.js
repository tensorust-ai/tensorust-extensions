"use strict";
const {api,job,link,same,list,save,update,destination}=globalThis.Shortlist;
const $=id=>document.getElementById(id);
function notify(message){$("status").textContent=message;}
function ask(title,detail,label,action){
  $("prompt").textContent=title;
  $("detail").textContent=detail;
  $("accept").textContent=label;
  $("accept").onclick=async()=>{
    $("confirm").close();
    try{await action();}catch(error){notify(error.message);}
  };
  $("confirm").showModal();
}
$("cancel").onclick=()=>$("confirm").close();
function render(items){
  $("count").textContent=items.length+" / 100";
  $("export").disabled=$("clear").disabled=!items.length;
  $("entries").replaceChildren();
  for(const item of items){
    const row=document.createElement("article");
    const name=document.createElement("b");
    const label=item.kind==="job"?item.keywords:item.target;
    name.textContent=label;row.append(name);
    let location;
    if(item.kind==="job"){
      location=document.createElement("input");location.placeholder="Add a location";location.maxLength=100;
      location.value=item.location;location.setAttribute("aria-label","Location for "+item.keywords);
      row.append(location);
      const change=document.createElement("button");change.textContent="Save location";
      change.onclick=async()=>{
        const next=job(item.keywords,location.value);
        const rest=(await list()).filter(x=>!same(x,item)&&!same(x,next));
        await update([next,...rest]);notify("Location saved.");
      };
      row.append(change);
    }
    const open=document.createElement("button");open.textContent="Review & open";
    open.onclick=()=>{
      try{
        const chosen=location?job(item.keywords,location.value):item;
        const url=destination(chosen);
        const fields=location?chosen.keywords+" · "+chosen.location:chosen.target;
        ask("Open a free preview?", "Share only this selection with tools.tensorust.com: "+fields+
          ". Check that it is public and contains no sensitive information. The search runs only after you start it on the site.",
          "Open Tensorust",()=>api.tabs.create({url}));
      }catch(error){notify(error.message);location?.focus();}
    };
    const remove=document.createElement("button");remove.textContent="Remove";
    remove.onclick=async()=>{await update((await list()).filter(x=>!same(x,item)));notify("Removed.");};
    row.append(open,remove);$("entries").append(row);
  }
}
$("kind").onchange=()=>{
  const isJob=$("kind").value==="job";
  $("where").hidden=!isJob;
  $("input").value="";
  $("input").maxLength=isJob?100:2000;
  $("input").placeholder=isJob?"Data analyst":"@handle or https://…";
  $("item-label").textContent=isJob?"Role or keywords":"Public link or Instagram handle";
};
$("capture").onsubmit=async event=>{
  event.preventDefault();
  try{
    const item=$("kind").value==="job"?job($("input").value,$("location").value):link($("input").value);
    notify(await save(item));$("input").value="";
  }catch(error){notify(error.message);}
};
$("clear").onclick=()=>ask("Clear your shortlist?","This removes saved entries from this browser.","Clear entries",async()=>{await update([]);notify("Shortlist cleared.");});
$("export").onclick=async()=>{
  const rows=[["type","keywords","location","target"],...(await list()).map(x=>[x.kind,x.keywords,x.location,x.target])];
  function quote(value){
    const v=value||"";
    return '"'+(/^[=+@-]/.test(v)?"'":"")+v.replaceAll('"','""')+'"';
  }
  const csv=rows.map(row=>row.map(quote).join(",")).join("\r\n");
  const a=document.createElement("a");
  a.download="research-shortlist.csv";
  a.href=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500);
};
api.storage.onChanged.addListener((changes,area)=>{if(area==="local" && changes.items)render(changes.items.newValue || []);});
api.storage.local.get(["items","message"]).then(({items=[],message})=>{
  render(items);
  if(message){notify(message);api.storage.local.remove("message");}
  api.action.setBadgeText({text:items.length?String(items.length):""});
});
