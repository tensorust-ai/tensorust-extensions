"use strict";
if(typeof importScripts==="function") importScripts("format.js");
const {api,job,link,save}=globalThis.Shortlist;
api.runtime.onInstalled.addListener(()=>{
  api.contextMenus.create({id:"job",title:"Save selected role to Research Shortlist",contexts:["selection"]});
  api.contextMenus.create({
    id:"public",title:"Save link to Research Shortlist",contexts:["link"],
    targetUrlPatterns:["https://*.instagram.com/*","https://*.linkedin.com/jobs/search*"]
  });
});
api.contextMenus.onClicked.addListener(async info=>{
  if(info.menuItemId!=="job" && info.menuItemId!=="public") return;
  try {
    const item=info.menuItemId==="job"?job(info.selectionText,""):link(info.linkUrl);
    const message=await save(item);
    await api.storage.local.set({message});
  } catch(error) {
    await api.storage.local.set({message:error.message});
    await api.action.setBadgeText({text:"!"});
  }
});
