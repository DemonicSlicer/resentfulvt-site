const $ = id => document.getElementById(id);
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const isWeb = url => /^https:\/\//.test(url);

// Channel links
const live = (window.SITE_LINKS || []).filter(l => isWeb(l.url));
for (const { name, url } of live) {
  const a = document.createElement("a");
  a.href = url;
  a.textContent = name;
  a.rel = "me noopener";
  a.target = "_blank";
  $("links").append(a);
}
$("links").hidden = live.length === 0;

// Vault — opens the browser-leaks scanner (see vault.js)
$("open-vault").addEventListener("click", () => { $("vault").showModal(); window.runVault?.(); });
$("close-vault").addEventListener("click", () => $("vault").close());

// Visitor stats: GoatCounter totals only (visits, country, device, clicks). No cookies, no IPs kept here.
const statsCode = window.STATS_CODE || "";
let waiting = [];
function track(name) {
  if (!statsCode) return;
  if (window.goatcounter?.count) window.goatcounter.count({ path: name, title: name, event: true });
  else waiting.push(name);
}
if (statsCode) {
  const s = document.createElement("script");
  s.async = true;
  s.dataset.goatcounter = `https://${statsCode}.goatcounter.com/count`;
  s.src = "https://gc.zgo.at/count.js";
  s.onload = () => { const names = waiting; waiting = []; names.forEach(track); };
  document.head.append(s);
  $("privacy").hidden = false;
  const ua = navigator.userAgent;
  track("device-" + (/iPad|Tablet/i.test(ua) ? "tablet" : /Mobi|Android/i.test(ua) ? "phone" : "computer"));
}
$("open-vault").addEventListener("click", () => track("vault-opened"));

// Entry screen. Browsers only allow sound after a click.
$("page").inert = true;
function enter(withMusic) {
  document.body.classList.remove("waiting");
  $("gate").inert = true;
  $("page").inert = false;
  $("open-vault").focus({ preventScroll: true });
  track(withMusic ? "entered-with-music" : "entered-without-music");
  if (withMusic) startMusic();
}
$("gate").addEventListener("click", () => enter(true)); // anywhere on the screen
$("enter-quiet").addEventListener("click", e => { e.stopPropagation(); enter(false); });

// The official YouTube upload, looped.
function startMusic() {
  $("music").hidden = false;
  window.onYouTubeIframeAPIReady = () => new YT.Player("player", {
    videoId: "mj9av_hGxPc",
    host: "https://www.youtube-nocookie.com",
    width: 240, height: 200,
    playerVars: { autoplay: 1, loop: 1, playlist: "mj9av_hGxPc", playsinline: 1, origin: location.origin },
    events: { onReady: e => { e.target.setVolume(45); e.target.playVideo(); } }
  });
  const s = document.createElement("script");
  s.src = "https://www.youtube.com/iframe_api";
  document.head.append(s);
}

// Rain
const canvas = $("rain"), ctx = canvas.getContext("2d");
let w, h, drops = [], splashes = [];
const newDrop = top => {
  const z = Math.random();                       // 0 far, 1 near
  return { x: Math.random() * (w + 200), y: top ? -60 : Math.random() * h, z, len: 10 + z * 26, v: 620 + z * 820 };
};
function resize() {
  const r = Math.min(devicePixelRatio || 1, 2);
  w = innerWidth; h = innerHeight;
  canvas.width = w * r; canvas.height = h * r;
  ctx.setTransform(r, 0, 0, r, 0, 0);
  drops = Array.from({ length: Math.min(420, Math.round(w * h / 3600)) }, () => newDrop(false));
}
const SLANT = 0.16;
function draw(dt) {
  ctx.clearRect(0, 0, w, h);
  ctx.lineCap = "round";
  drops.forEach((d, i) => {
    d.y += d.v * dt; d.x -= d.v * SLANT * dt;
    if (d.y > h) {
      if (d.z > 0.55) splashes.push({ x: d.x, y: h - Math.random() * 26, t: 0 });
      drops[i] = d = newDrop(true);
    }
    ctx.strokeStyle = `rgba(176,186,214,${0.16 + d.z * 0.42})`;
    ctx.lineWidth = 0.6 + d.z;
    ctx.beginPath(); ctx.moveTo(d.x, d.y); ctx.lineTo(d.x + d.len * SLANT, d.y - d.len); ctx.stroke();
  });
  splashes = splashes.filter(s => (s.t += dt) < 0.28);
  for (const s of splashes) {
    const k = s.t / 0.28;
    ctx.strokeStyle = `rgba(176,186,214,${0.4 * (1 - k)})`;
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.ellipse(s.x, s.y, 2 + k * 11, 1 + k * 3, 0, 0, Math.PI * 2); ctx.stroke();
  }
}
addEventListener("resize", resize);
resize();
{
  let last = performance.now();
  requestAnimationFrame(function loop(now) {
    draw(Math.min(0.05, (now - last) / 1000));
    last = now;
    requestAnimationFrame(loop);
  });
  // One soft lightning glow every 9 to 20 seconds, skipped for people who turn animations off
  if (!calm) (function storm() {
    setTimeout(() => {
      $("flash").animate([{ opacity: 0 }, { opacity: 0.5, offset: 0.15 }, { opacity: 0 }], { duration: 1100, easing: "ease-out" });
      storm();
    }, 9000 + Math.random() * 11000);
  })();
}