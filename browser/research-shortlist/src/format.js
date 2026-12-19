"use strict";
globalThis.Shortlist = (() => {
  const api = globalThis.browser ?? chrome;
  function field(value) {
    return String(value || "").trim().replace(/\s+/g, " ").slice(0, 100);
  }
  function job(keywords, location) {
    const words=field(keywords);
    if (!words) throw Error("Enter a role or keyword.");
    return {kind:"job",keywords:words,location:field(location)};
  }
  function link(raw) {
    const source=String(raw || "").trim();
    if (/^@?[a-z0-9._]{1,30}$/i.test(source)) return account(source.replace(/^@/,""));
    let url;
    try { url=new URL(source); } catch { throw Error("Use a public Instagram handle or HTTPS link."); }
    if(url.protocol!=="https:" || url.username || url.password || url.port) throw Error("Use a public HTTPS link.");
    if (/^(www\.)?linkedin\.com$/.test(url.hostname) && /^\/jobs\/search\/?$/.test(url.pathname)) {
      return job(url.searchParams.get("keywords"),url.searchParams.get("location"));
    }
    if (!/^(www\.)?instagram\.com$/.test(url.hostname)) throw Error("Choose a public Instagram or LinkedIn job search link.");
    const path=url.pathname.replace(/^\/|\/$/g,"");
    if (/^(p|reel)\/[a-z0-9_-]{5,32}$/i.test(path)) {
      return {kind:"post",target:"https://www.instagram.com/"+path+"/"};
    }
    return account(path);
  }
  function account(value) {
    if (!/^(?!\.)(?!.*\.\.)[a-z0-9._]{1,30}(?<!\.)$/i.test(value) ||
        /^(p|reel|reels|stories|explore|direct|accounts|about|developer|api|embed|tv|legal|web|challenge|graphql|oauth|privacy)$/i.test(value)) {
      throw Error("Choose a public profile, post or reel.");
    }
    return {kind:"profile",target:"@"+value.toLowerCase()};
  }
  const same=(a,b)=>a.kind===b.kind && (a.kind==="job"
    ? a.keywords.toLowerCase()===b.keywords.toLowerCase() && a.location.toLowerCase()===b.location.toLowerCase()
    : a.target===b.target);
  const list=async()=> (await api.storage.local.get("items")).items || [];
  async function update(items) {
    await api.storage.local.set({items});
    await api.action.setBadgeText({text:items.length?String(items.length):""});
  }
  async function save(item) {
    const items=await list();
    if(items.some(current=>same(current,item))) return "Already on your shortlist.";
    if(items.length>=100) throw Error("Shortlist full. Export and remove a few entries first.");
    await update([item,...items]);
    return "Saved on this device.";
  }
  function destination(item) {
    const isJob=item.kind==="job";
    if(isJob && !item.location) throw Error("Add a location before opening a job search.");
    const fields=isJob ? {keywords:item.keywords,location:item.location} : {target:item.target};
    return "https://tools.tensorust.com/"+(isJob?"linkedin-jobs":"instagram-posts")+
      "?channel=browser-extension#"+new URLSearchParams(fields);
  }
  return {api,job,link,same,list,save,update,destination};
})();
