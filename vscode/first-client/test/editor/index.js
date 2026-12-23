// Runs inside a real editor on a virtual screen: installs nothing itself, uses the packaged extension that is already there.
"use strict";
const vscode = require("vscode"), assert = require("node:assert/strict"), { execFileSync } = require("node:child_process");
const out = process.env.SHOTS, wait = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = (name) => { try { execFileSync("import", ["-window", "root", `${out}/${name}.png`]); } catch (e) { console.log("no screenshot:", e.message); } };
const press = (...keys) => execFileSync("xdotool", ["key", "--clearmodifiers", ...keys]);
const run = (id, ...a) => vscode.commands.executeCommand(id, ...a);

exports.run = async () => {
  console.log(vscode.env.appName, vscode.version);
  const ext = vscode.extensions.getExtension("tensorust.first-client"); assert(ext, "the extension is installed");
  await ext.activate();
  const known = await vscode.commands.getCommands(true); for (const c of ["firstClient.find", "firstClient.connect"]) assert(known.includes(c), c);
  await run("workbench.action.closeAuxiliaryBar").then(() => {}, () => {});
  await run("workbench.action.openWalkthrough", "tensorust.first-client#start", false).then(() => {}, (e) => console.log(e.message));
  await run("firstClient.search.focus"); await wait(4000); shot("1-start");

  const found = await run("firstClient.find", "Dayton, OH", "barbers"), s = ext.exports.state();
  console.log(JSON.stringify({ ...s, cards: s.cards.map((c) => [c.title, c.problems.length, c.price, c.reach, c.left]) }));
  assert(!s.running && !s.error, s.error); assert(found > 0 && found === s.cards.length, "it found businesses");
  for (const c of s.cards) { assert(c.url.startsWith("https://firstclient.tensorust.com/?loc=Dayton%2C%20OH&industry=barbers&go=1&ch="), c.url); assert(!("name" in c)); }
  await wait(2500); shot("2-cards");
  for (let i = 0; i < 5; i++) await run("workbench.action.increaseViewWidth").then(() => {}, () => {});
  await wait(1500); shot("3-wide");

  const nowhere = await run("firstClient.find", "Zzyzxqville, OH", "any"); assert.equal(nowhere, 0); assert(ext.exports.state().error, "a place nobody knows gives a reason");
  console.log(ext.exports.state().error); await wait(1000); shot("4-unknown-place");

  if (process.env.CONNECT) {
    const done = run("firstClient.connect"); await wait(2500); shot("5-ask"); press("Return");
    const how = await Promise.race([done, wait(15000).then(() => "no answer")]); console.log("connect:", how);
    await wait(2000); shot("6-connected"); assert.equal(how, process.env.CONNECT);
  }
};
