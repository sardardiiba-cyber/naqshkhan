import fs from "node:fs";
import vm from "node:vm";

const app = fs.readFileSync("app.js", "utf8");
const html = fs.readFileSync("index.html", "utf8");
const sw = fs.readFileSync("sw.js", "utf8");
const manifest = JSON.parse(fs.readFileSync("manifest.webmanifest", "utf8"));

new vm.Script(app, { filename: "app.js" });

const ids = [...html.matchAll(/\bid=["']([^"']+)["']/g)].map((m) => m[1]);
const duplicateIds = [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
if (duplicateIds.length) throw new Error("Duplicate HTML IDs: " + duplicateIds.join(", "));

const idSet = new Set(ids);
const references = [...app.matchAll(/\$\(["']([^"']+)["']\)/g)].map((m) => m[1]);
const missingIds = [...new Set(references.filter((id) => !idSet.has(id)))];
if (missingIds.length) throw new Error("Missing HTML IDs: " + missingIds.join(", "));

if (!manifest.name || !manifest.start_url || !Array.isArray(manifest.icons) || !manifest.icons.length) {
  throw new Error("Web app manifest is incomplete.");
}

const assetMatch = sw.match(/const ASSETS=\[([^\]]*)\]/);
if (!assetMatch) throw new Error("Service worker asset list was not found.");
const assets = [...assetMatch[1].matchAll(/["']([^"']+)["']/g)].map((m) => m[1]);
for (const asset of assets) {
  const localPath = asset === "./" ? "." : asset.startsWith("./") ? asset.slice(2) : asset;
  if (!fs.existsSync(localPath)) throw new Error("Missing offline asset: " + asset);
}

console.log("Smoke checks passed: JavaScript syntax, HTML IDs, manifest, and offline assets.");

if (!app.includes("commandEpoch!==voiceCommandEpoch")) throw new Error("Queued voice commands are not invalidated after a command starts.");
if (!app.includes("voiceCommandEpoch++")) throw new Error("Voice command epoch is not advanced to invalidate stale commands.");

if (!html.includes('id="accessGate"') || !html.includes('id="licenseKey"')) throw new Error("License gate UI is missing.");
if (!app.includes("ACCESS_TRIAL_MS=72*60*60*1000")) throw new Error("72-hour trial is not configured.");
if (!app.includes("crypto.subtle.verify")) throw new Error("Signed license verification is missing.");
if (!app.includes("backupBeforeLock")) throw new Error("Backup access after trial expiry is missing.");
if (!app.includes('main.inert=false;$("export").click();main.inert=accessLocked')) throw new Error("Backup export must remain available after trial expiry.");
if (!sw.includes("naqshkhan-v86.016")) throw new Error("Service worker cache version is not 86.016.");


// Regression tests for Persian voice-command parsing.
function extractFunction(source, name, nextName) {
  const start = source.indexOf("function " + name + "(");
  const end = source.indexOf("async function " + nextName + "(", start);
  if (start < 0 || end < 0) throw new Error("Could not extract " + name + " for testing.");
  return source.slice(start, end);
}
const voiceSource = extractFunction(app, "normalizeVoiceText", "executeVoiceCommand");
function voiceParser(customWord = "") {
  const context = { $: () => ({ value: customWord }) };
  vm.runInNewContext(voiceSource, context);
  return context;
}
const parser = voiceParser();
const voiceCases = [
  ["ردیف بعدی", "nextRow"],
  ["ردیف قبلی", "prevRow"],
  ["خانه بعدی", "next"],
  ["خانه قبلی", "prev"],
  ["دوباره بخوان", "repeat"],
  ["مکث کن", "pause"],
  ["ادامه بده", "resume"],
  ["برو ردیف قبل", "prevRow"]
];
for (const [phrase, expected] of voiceCases) {
  const actual = parser.commandMatches(phrase)[0]?.type;
  if (actual !== expected) throw new Error("Voice command mismatch for «" + phrase + "»: " + actual);
}
if (parser.commandMatches("سلام، حالت چطوره؟").length) throw new Error("Unrelated speech must not trigger a voice command.");
if (parser.normalizeVoiceText("ك ي ۱۲") !== "ک ی 12") throw new Error("Persian/Arabic character normalization failed.");
if (voiceParser("حرکت").commandMatches("حرکت").at(0)?.type !== "next") throw new Error("Custom next-word command failed.");
const multiParser = voiceParser();
const multi = multiParser.commandMatches("بعدی، بعدی، تکرار، توقف").map((hit) => hit.type);
if (multi.join(",") !== "next,next,repeat,pause") throw new Error("Multiple voice commands in one phrase were not preserved: " + multi.join(","));
const overlap = multiParser.commandMatches("خانه بعدی، ردیف بعدی، خانه قبلی").map((hit) => hit.type);
if (overlap.join(",") !== "next,nextRow,prev") throw new Error("Overlapping voice-command phrases were duplicated: " + overlap.join(","));


// Regression tests for mirrored half-row sequence boundaries.
const sequenceSource = app.slice(app.indexOf("function fullSequence("), app.indexOf("function colorByCode("));
function mirrored(half, mode) {
  const context = { firstHalf: () => half, $: () => ({ value: mode }) };
  vm.runInNewContext(sequenceSource, context);
  return Array.from(context.fullSequence());
}
const oddHalf = ["A", "B", "C"];
const evenHalf = ["A", "B"];
if (mirrored(oddHalf, "mirror").join("") !== "ABCBA") throw new Error("Odd-length mirror sequence duplicated its center cell.");
if (mirrored(evenHalf, "mirror").join("") !== "ABBA") throw new Error("Even-length mirror sequence boundary is incorrect.");
if (mirrored(oddHalf, "once").join("") !== "ABC") throw new Error("Single-half reading mode changed the sequence.");
console.log("Regression checks passed: Persian voice commands and mirrored row sequences.");

if (!html.includes('id="smartSetup"') || !html.includes('id="smartSetupStatus"')) throw new Error("One-tap smart setup UI is missing.");
if (/<button[^>]*id="smartSetup"[^>]*disabled/i.test(html)) throw new Error("Automatic setup button must not be disabled in the initial HTML.");
if (!html.includes("نسخه ۸۶.۰۱۶")) throw new Error("Visible app version must be bumped.");
if (!app.includes('register("./sw.js?v=86.016",{updateViaCache:"none"})')) throw new Error("Service worker update URL must be cache-busted.");
const vision = fs.readFileSync("vision-engine.js", "utf8");
if (!html.includes('src="vision-engine.js"') || !vision.includes("NaqshKhanVision") || !vision.includes("requiresManual")) throw new Error("Offline vision engine is not wired into the app.");
if (!app.includes("NaqshKhanVision.analyze")) throw new Error("Automatic setup does not invoke offline vision analysis.");
new vm.Script(vision, { filename: "vision-engine.js" });
if (!vision.includes("extractGridPalette") || !app.includes("NaqshKhanVision.extractGridPalette")) throw new Error("Automatic perceptual palette extraction is missing.");
if (!vision.includes("estimateGridSpacing") || !app.includes("NaqshKhanVision.estimateGridSpacing")) throw new Error("Automatic grid spacing estimation is missing.");
if (!vision.includes("local:strips") || !vision.includes("consistency") || !app.includes("result.confidence<.12")) throw new Error("Multi-region grid consensus or confidence gating is missing.");
if (!html.includes('id="autoDetectGridSize"')) throw new Error("Automatic grid sizing UI is missing.");
if (!html.includes('id="autoDetectColors"') || !html.includes('id="autoColorPreview"')) throw new Error("Automatic color detection UI is missing.");
if (!html.includes('id="colorChartCanvas"') || !html.includes('id="exportColorChart"')) throw new Error("Flat color chart preview/export UI is missing.");
if (!app.includes("renderAutoColorChart") || !app.includes("canvas.toBlob")) throw new Error("Color chart rendering or export is missing.");
if (!app.includes("previous.autoCell") || !app.includes("auto.cells[cellIndex]=paletteIndex")) throw new Error("Manual cell corrections are not synchronized with the detected chart.");
if (!app.includes("state.autoColorGrid") || !app.includes("applyAutoGridRow")) throw new Error("Detected cell colors are not connected to reader rows.");
if (!sw.includes("./vision-engine.js")) throw new Error("Offline vision engine is missing from service-worker cache.");
if (html.indexOf('id="smartSetup"') > html.indexOf('id="rectifyImage"')) throw new Error("The automatic setup action must appear before manual perspective controls.");
if (!html.includes("اصلاح دستی عکس، کجی و برش (فقط در صورت نیاز)")) throw new Error("Manual image controls should be collapsed under an optional section.");
if (!app.includes("async function analyzeGridEdges()") || !app.includes("await yieldToUi()")) throw new Error("Grid analysis must yield to the UI on slower phones.");
if (!app.includes("async function runSmartSetup()") || !app.includes("await saveCurrentMap()") || !app.includes("await analyzeGridEdges()") || !app.includes("const detected=await runAutoGridSizeDetection()")) throw new Error("Smart setup must save the image, estimate grid dimensions and prepare grid lines.");
if (!html.includes("تشخیص هوشمند واقعی چهار گوشه فرش و اصلاح خودکار پرسپکتیو هنوز در حال توسعه است")) throw new Error("Current automatic setup limitations must be disclosed.");
console.log("Smart setup checks passed: one-tap proposal, editable manual tools, and transparent experimental status.");

if (!html.includes('class="advanced-tools dimension-settings"')) throw new Error("Optional dimension controls should be collapsed by default.");

 // Exercise the real grid detector against a synthetic, evenly spaced chart.
 const testWidth=400,testHeight=200,pitch=8,pixels=new Uint8ClampedArray(testWidth*testHeight*4);
 for(let y=0;y<testHeight;y++)for(let x=0;x<testWidth;x++){
  const line=x%pitch===0||y%pitch===0,gray=line?35:205,i=(y*testWidth+x)*4;
  pixels[i]=gray;pixels[i+1]=gray;pixels[i+2]=gray;pixels[i+3]=255;
 }
 const fakeDocument={createElement:()=>({width:0,height:0,getContext:()=>({drawImage(){},getImageData:()=>({data:pixels})})})};
 const visionContext={document:fakeDocument,setTimeout,console};visionContext.window=visionContext;
 vm.runInNewContext(vision,visionContext);
 const estimate=await visionContext.NaqshKhanVision.estimateGridSpacing({naturalWidth:testWidth,naturalHeight:testHeight},{corners:[{x:0,y:0},{x:testWidth-1,y:0},{x:testWidth-1,y:testHeight-1},{x:0,y:testHeight-1}],maxSide:1400});
 if(Math.abs(estimate.cols-50)>3||Math.abs(estimate.rows-25)>3)throw new Error("Grid detector failed synthetic chart: "+JSON.stringify({rows:estimate.rows,cols:estimate.cols,pitchX:estimate.pitchX,pitchY:estimate.pitchY,confidence:estimate.confidence}));
 console.log("Vision regression passed: synthetic 50×25 grid detected within ±3 cells.");
